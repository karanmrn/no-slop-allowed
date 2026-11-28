import Foundation
import Network
import Darwin

/// A single opt-in, LAN-bound pairing session. Each restart issues a fresh capability URL.
/// All listener, connection and job state is serialized on the main actor.
@MainActor
final class PhoneCompanion: ObservableObject {
    @Published var showingPanel = false
    @Published private(set) var link: URL?
    @Published private(set) var status = ""
    @Published private(set) var starting = false

    private var listener: NWListener?
    private var key = ""
    private var host = ""
    private var connections: [ObjectIdentifier: NWConnection] = [:]
    private var readingRequests: Set<ObjectIdentifier> = []
    private var task: Task<Void, Never>?
    private var jobs: [UUID: Job] = [:]
    private var creativeJobs: [UUID: String] = [:]
    private var submitting = false
    private let relay = URLSession(configuration: .ephemeral, delegate: NoRedirects(), delegateQueue: nil)
    private static var origin: String { FilmService.address.absoluteString }
    private static let setup = "On your Mac, choose Open film studio in Cut36, complete setup and keep the screening room running. Then try again."
    private var studio: Studio?

    private struct Job {
        var state: String
        var file: URL?
        var note = ""
    }

    func start(studio: Studio) {
        guard listener == nil else { return }
        guard let address = Self.lanAddress() else {
            status = "Connect this Mac and your phone to the same private Wi-Fi network."
            return
        }
        do {
            let parameters = NWParameters.tcp
            parameters.requiredLocalEndpoint = .hostPort(host: NWEndpoint.Host(address), port: .any)
            let server = try NWListener(using: parameters)
            self.studio = studio
            key = UUID().uuidString + UUID().uuidString
            listener = server
            starting = true
            status = "Starting phone access…"
            server.stateUpdateHandler = { [weak self, weak server] state in
                MainActor.assumeIsolated {
                    guard let self, let server, self.listener === server else { return }
                    switch state {
                    case .ready:
                        guard let port = server.port else { self.stop(); return }
                        self.host = "\(address):\(port.rawValue)"
                        self.link = URL(string: "http://\(self.host)/\(self.key)/")
                        self.status = "Scan with your phone’s camera on the same trusted Wi-Fi."
                        self.starting = false
                    case .failed(let error):
                        self.stop()
                        self.status = "Phone access failed. Check Local Network permission. \(error.localizedDescription)"
                    default: break
                    }
                }
            }
            server.newConnectionHandler = { [weak self, weak server] connection in
                MainActor.assumeIsolated {
                    guard let self, self.listener === server, self.connections.count < 12 else {
                        connection.cancel()
                        return
                    }
                    self.accept(connection)
                }
            }
            server.start(queue: .main)
        } catch {
            stop()
            status = error.localizedDescription
        }
    }

    func stop() {
        listener?.cancel()
        listener = nil
        connections.values.forEach { $0.cancel() }
        connections.removeAll()
        readingRequests.removeAll()
        task?.cancel()
        task = nil
        jobs.removeAll()
        creativeJobs.removeAll()
        submitting = false
        link = nil
        key = ""
        host = ""
        starting = false
        status = ""
        studio = nil
    }

    private func accept(_ connection: NWConnection) {
        let id = ObjectIdentifier(connection)
        connections[id] = connection
        readingRequests.insert(id)
        connection.stateUpdateHandler = { [weak self] state in
            MainActor.assumeIsolated {
                switch state {
                case .failed, .cancelled:
                    self?.connections[id] = nil
                    self?.readingRequests.remove(id)
                default: break
                }
            }
        }
        connection.start(queue: .main)
        // Only small local requests are accepted, and slow readers release their slot.
        DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self, weak connection] in
            if self?.readingRequests.contains(id) == true { connection?.cancel() }
        }
        receive(connection, accumulated: Data())
    }

    private func receive(_ connection: NWConnection, accumulated: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] chunk, _, complete, error in
            MainActor.assumeIsolated {
                guard let self, error == nil, let chunk, !chunk.isEmpty else { connection.cancel(); return }
                var data = accumulated
                data.append(chunk)
                guard data.count <= 40960 else { self.reply(connection, 413); return }
                let separator = Data("\r\n\r\n".utf8)
                if let range = data.range(of: separator) {
                    guard let headers = String(data: data.prefix(upTo: range.lowerBound), encoding: .utf8) else {
                        self.reply(connection, 400); return
                    }
                    let lines = headers.components(separatedBy: "\r\n")
                    let request = lines[0].split(separator: " ")
                    var fields: [String: String] = [:]
                    for line in lines.dropFirst() {
                        guard let colon = line.firstIndex(of: ":") else { self.reply(connection, 400); return }
                        let name = line[..<colon].lowercased()
                        guard fields[name] == nil else { self.reply(connection, 400); return }
                        fields[name] = line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
                    }
                    guard request.count == 3, fields["transfer-encoding"] == nil,
                          let length = Int(fields["content-length"] ?? "0"), (0...24576).contains(length) else {
                        self.reply(connection, 400); return
                    }
                    let body = data.suffix(from: range.upperBound)
                    if body.count == length {
                        self.readingRequests.remove(ObjectIdentifier(connection))
                        self.route(connection, method: String(request[0]), path: String(request[1]), fields: fields, body: Data(body))
                        return
                    }
                    if body.count > length { self.reply(connection, 400); return }
                }
                if complete { self.reply(connection, 400) } else { self.receive(connection, accumulated: data) }
            }
        }

    }

    private func route(_ connection: NWConnection, method: String, path: String, fields: [String: String], body: Data) {
        let prefix = "/\(key)/"
        guard !key.isEmpty, fields["host"] == host, path.hasPrefix(prefix) else { reply(connection, 404); return }
        if let origin = fields["origin"], origin != "http://\(host)" { reply(connection, 403); return }
        let route = String(path.dropFirst(prefix.count))
        if method == "GET", route.isEmpty {
            guard let url = Bundle.module.url(forResource: "phone", withExtension: "html"),
                  let html = try? Data(contentsOf: url) else { reply(connection, 500); return }
            reply(connection, 200, data: html, type: "text/html; charset=utf-8")
        } else if method == "POST", route == "creative" {
            guard fields["content-type"]?.hasPrefix("application/json") == true,
                  let form = try? JSONDecoder().decode([String: String].self, from: body),
                  let brief = form["brief"]?.trimmingCharacters(in: .whitespacesAndNewlines),
                  !brief.isEmpty, brief.unicodeScalars.count <= 4000 else { reply(connection, 400); return }
            guard creativeJobs.count < 64 else { reply(connection, 429); return }
            guard !submitting else { reply(connection, 409); return }
            submitting = true
            let session = key
            Task {
                defer { if key == session { submitting = false } }
                do {
                    var request = URLRequest(url: URL(string: Self.origin + "/api/jobs")!)
                    request.httpMethod = "POST"
                    request.setValue(Self.origin, forHTTPHeaderField: "Origin")
                    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                    request.httpBody = try JSONEncoder().encode(["brief": brief])
                    let (code, response) = try await smallResponse(request)
                    guard key == session else { return }
                    if code == 409 { reply(connection, 409); return }
                    guard code == 202, let path = response.status,
                          path.range(of: #"\A/api/jobs/[0-9a-f]{32}\z"#, options: .regularExpression) != nil
                    else { throw URLError(.badServerResponse) }
                    let id = UUID()
                    creativeJobs[id] = path
                    json(connection, 202, ["id": id.uuidString])
                } catch { json(connection, 503, ["note": Self.setup]) }
            }
        } else if method == "POST", route == "jobs" {
            guard fields["content-type"]?.hasPrefix("application/json") == true,
                  let form = try? JSONDecoder().decode([String: String].self, from: body),
                  let brief = form["brief"]?.trimmingCharacters(in: .whitespacesAndNewlines),
                  !brief.isEmpty, brief.utf16.count <= 220 else { reply(connection, 400); return }
            guard task == nil else { reply(connection, 409); return }
            guard let studio else { reply(connection, 503); return }
            if jobs.count >= 64 { reply(connection, 429); return }
            let previous = studio.runs.first?.id
            studio.create(brief, format: "Auto")
            guard let film = studio.runs.first, film.id != previous else { reply(connection, 503); return }
            let renders = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
                .appendingPathComponent("Cut36/projects/\(film.id.uuidString)/renders")
            let file = renders.appendingPathComponent("cut36.mp4")
            let session = key
            jobs[film.id] = Job(state: "rendering")
            task = Task {
                do {
                    try FileManager.default.createDirectory(at: renders, withIntermediateDirectories: true)
                    try await OriginalCut.render(brief: film.brief, format: film.reference.category, to: file)
                    guard self.key == session else { return }
                    self.jobs[film.id] = Job(state: "ready", file: file)
                } catch {
                    guard self.key == session else { return }
                    self.jobs[film.id] = Job(state: "failed", note: error.localizedDescription)
                }
                self.task = nil
            }
            json(connection, 202, ["id": film.id.uuidString])
        } else if method == "GET" {
            let parts = route.split(separator: "/")
            guard parts.count >= 2, parts[0] == "jobs", let id = UUID(uuidString: String(parts[1])) else {
                reply(connection, 404); return
            }
            if let path = creativeJobs[id] {
                if parts.count == 2 {
                    Task {
                        do {
                            let (code, data) = try await smallResponse(URLRequest(url: URL(string: Self.origin + path)!))
                            guard code == 200, let state = data.state, ["running", "failed", "ready"].contains(state)
                            else { throw URLError(.badServerResponse) }
                            json(connection, 200, ["state": state, "mode": "creative", "note": state == "failed" ? "Check the creative studio terminal and fal setup on your Mac." : ""])
                        } catch { json(connection, 503, ["note": Self.setup]) }
                    }
                } else if parts.count == 3, parts[2] == "movie" {
                    let range = fields["range"]
                    if let range, range.range(of: #"\Abytes=(?:[0-9]{1,12}-[0-9]{0,12}|-[0-9]{1,12})\z"#, options: .regularExpression) == nil {
                        reply(connection, 416); return
                    }
                    Task { await streamMovie(connection, path: path, range: range) }
                } else { reply(connection, 404) }
                return
            }
            guard let job = jobs[id] else { reply(connection, 404); return }
            if parts.count == 2 {
                json(connection, 200, ["state": job.state, "note": job.note])
            } else if parts.count == 3, parts[2] == "movie", let file = job.file,
                      let data = try? Data(contentsOf: file, options: .mappedIfSafe) {
                reply(connection, 200, data: data, type: "video/mp4")
            } else { reply(connection, 404) }
        } else { reply(connection, 404) }
    }

    private struct StudioReply: Decodable {
        let status: String?
        let state: String?
    }

    private func smallResponse(_ request: URLRequest) async throws -> (Int, StudioReply) {
        let (bytes, response) = try await relay.bytes(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        defer { bytes.task.cancel() }
        var data = Data()
        for try await byte in bytes {
            guard data.count < 64 * 1024 else { throw URLError(.dataLengthExceedsMaximum) }
            data.append(byte)
        }
        return (http.statusCode, try JSONDecoder().decode(StudioReply.self, from: data))
    }

    private func streamMovie(_ connection: NWConnection, path: String, range: String?) async {
        var started = false
        do {
            let url = URL(string: Self.origin + path + "/film")!
            var request = URLRequest(url: url)
            request.setValue(range, forHTTPHeaderField: "Range")
            let (bytes, response) = try await relay.bytes(for: request)
            defer { bytes.task.cancel() }
            let length = response.expectedContentLength
            guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
            if http.statusCode == 416 { reply(connection, 416); return }
            let status: String
            var rangeHeader = ""
            if http.statusCode == 206, range != nil, let value = http.value(forHTTPHeaderField: "Content-Range"),
               value.range(of: #"\Abytes [0-9]{1,12}-[0-9]{1,12}/[0-9]{1,12}\z"#, options: .regularExpression) != nil,
               let total = Int(value.split(separator: "/").last!), total <= 268435456 {
                status = "206 Partial Content"
                rangeHeader = "Content-Range: \(value)\r\n"
            } else if http.statusCode == 200 {
                status = "200 OK"
            } else { throw URLError(.badServerResponse) }
            guard response.mimeType == "video/mp4",
                  (1...268435456).contains(length) else { throw URLError(.badServerResponse) }
            started = true
            try await send(connection, Data("HTTP/1.1 \(status)\r\n\(rangeHeader)Accept-Ranges: bytes\r\nContent-Type: video/mp4\r\nContent-Length: \(length)\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".utf8))
            var chunk = Data()
            var remaining = length
            for try await byte in bytes {
                guard remaining > 0 else { throw URLError(.badServerResponse) }
                remaining -= 1
                chunk.append(byte)
                if chunk.count == 65536 {
                    try await send(connection, chunk)
                    chunk.removeAll(keepingCapacity: true)
                }
            }
            if !chunk.isEmpty { try await send(connection, chunk) }
            connection.cancel()
        } catch {
            if started { connection.cancel() } else { reply(connection, 503) }
        }
    }

    private func send(_ connection: NWConnection, _ data: Data) async throws {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            connection.send(content: data, completion: .contentProcessed { error in
                if let error { continuation.resume(throwing: error) } else { continuation.resume() }
            })
        }
    }

    private func json(_ connection: NWConnection, _ code: Int, _ object: [String: String]) {
        reply(connection, code, data: (try? JSONEncoder().encode(object)) ?? Data(), type: "application/json")
    }

    private func reply(_ connection: NWConnection, _ code: Int, data: Data = Data(), type: String = "text/plain") {
        let reason = HTTPURLResponse.localizedString(forStatusCode: code)
        let headers = "HTTP/1.1 \(code) \(reason)\r\nContent-Type: \(type)\r\nContent-Length: \(data.count)\r\nConnection: close\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nContent-Security-Policy: default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'\r\n\r\n"
        connection.send(content: Data(headers.utf8) + data, completion: .contentProcessed { _ in connection.cancel() })
    }

    /// Prefer a physical Ethernet/Wi-Fi adapter with a private v4 address.
    private static func lanAddress() -> String? {
        var head: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&head) == 0, let first = head else { return nil }
        defer { freeifaddrs(first) }
        for ptr in sequence(first: first, next: { $0.pointee.ifa_next }) {
            let ifa = ptr.pointee
            guard String(cString: ifa.ifa_name).hasPrefix("en"), ifa.ifa_flags & UInt32(IFF_UP) != 0,
                  let address = ifa.ifa_addr, address.pointee.sa_family == AF_INET else { continue }
            var buffer = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            guard getnameinfo(address, socklen_t(address.pointee.sa_len), &buffer, socklen_t(buffer.count), nil, 0, NI_NUMERICHOST) == 0 else { continue }
            let value = String(cString: buffer)
            let p = value.split(separator: ".").compactMap { Int($0) }
            guard p.count == 4 else { continue }
            if p[0] == 10 || (p[0] == 192 && p[1] == 168) || (p[0] == 172 && (16...31).contains(p[1])) { return value }
        }
        return nil
    }
}

private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
