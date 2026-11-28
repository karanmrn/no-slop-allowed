import AppKit
import SwiftUI
import WebKit

@MainActor
final class FilmService: ObservableObject {
    private(set) static var address = URL(string: "http://127.0.0.1:8765")!
    @Published var connected = false
    @Published var busy = false
    @Published var status = ""
    @Published private(set) var keySet = ProcessInfo.processInfo.environment["FAL_KEY"]?.isEmpty == false
    private var server: Process?
    private var control: FileHandle?

    func setKey(_ text: String) throws {
        let key = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !key.isEmpty, key.count < 4096, !key.contains(where: { $0.isNewline }),
              let control, server?.isRunning == true else { throw StudioFailure.key }
        try control.write(contentsOf: Data((key + "\n").utf8))
        keySet = true
    }

    private var environment: [String: String] {
        var env = ProcessInfo.processInfo.environment
        // Finder launches use a minimal PATH, even for tools installed by Homebrew.
        env["PATH"] = [env["PATH"] ?? "", "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"].joined(separator: ":")
        return env
    }

    func existingService() async -> Bool {
        var request = URLRequest(url: Self.address, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 1)
        request.httpMethod = "GET"
        guard let (data, response) = try? await URLSession.shared.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200,
              let page = String(data: data, encoding: .utf8) else { return false }
        if let expected = Bundle.main.resourceURL?.appendingPathComponent("competition/studio_web/index.html"),
           let bundled = try? Data(contentsOf: expected) { return data == bundled }
        return page.contains("brief-form") && page.contains("studio.js")
    }

    private func rootDirectory() async throws -> URL {
        let fm = FileManager.default
        let home = fm.homeDirectoryForCurrentUser
        let resources = Bundle.main.resourceURL
        let bundled = resources?.appendingPathComponent("competition")
        let setup = resources?.appendingPathComponent("prepare-runtime.sh")
        let managed = environment["CUT36_RUNTIME_DIR"].map { URL(fileURLWithPath: $0) }
            ?? home.appendingPathComponent("Library/Application Support/Cut36/competition")
        let current = managed.appendingPathComponent("current")
        let override = environment["CUT36_HARNESS_ROOT"].map { URL(fileURLWithPath: $0) }
        func valid(_ root: URL) -> Bool {
            fm.fileExists(atPath: root.appendingPathComponent("studio.py").path)
            && fm.isExecutableFile(atPath: root.appendingPathComponent(".venv/bin/python").path)
        }
        if let override, valid(override) { return override }
        if let bundled, let setup, fm.fileExists(atPath: setup.path) {
            let revision = try Data(contentsOf: bundled.appendingPathComponent("REVISION"))
            if valid(current), (try? Data(contentsOf: current.appendingPathComponent("REVISION"))) == revision { return current }
            status = "Preparing the studio for this Mac. First setup may take several minutes."
            let env = environment
            try await Task.detached {
                let process = Process()
                process.executableURL = URL(fileURLWithPath: "/bin/sh")
                process.arguments = [setup.path, bundled.path]
                process.environment = env
                try process.run()
                process.waitUntilExit()
                if process.terminationStatus != 0 { throw StudioFailure.setup }
            }.value
            if valid(current) { return current }
        }
        let checkout = home.appendingPathComponent("no-slop-allowed")
        if valid(checkout) { return checkout }
        if valid(current) { return current }
        throw StudioFailure.setup
    }

    func connect() async {
        guard !busy, !connected else { return }
        busy = true
        defer { busy = false }
        do {
            let fm = FileManager.default
            let support = try fm.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                     appropriateFor: nil, create: true)
                .appendingPathComponent("Cut36", isDirectory: true)
            try fm.createDirectory(at: support, withIntermediateDirectories: true)
            let jobs = support.appendingPathComponent("Films", isDirectory: true)
            // Keep the existing library when upgrading an installation with runtime-local jobs.
            let managed = environment["CUT36_RUNTIME_DIR"].map { URL(fileURLWithPath: $0) }
                ?? support.appendingPathComponent("competition")
            let previous = managed.appendingPathComponent("current/outputs/.studio").resolvingSymlinksInPath()
            if environment["CUT36_JOBS_DIR"] == nil, !fm.fileExists(atPath: jobs.path),
               fm.fileExists(atPath: previous.path) {
                try fm.createSymbolicLink(at: jobs, withDestinationURL: previous)
            }
            let root = try await rootDirectory()
            var env = environment
            if env["CUT36_JOBS_DIR"] == nil, Bundle.main.resourceURL.map({
                fm.fileExists(atPath: $0.appendingPathComponent("competition/REVISION").path)
            }) == true {
                env["CUT36_JOBS_DIR"] = jobs.path
            }
            env["PATH"] = root.appendingPathComponent(".venv/bin").path + ":" + (env["PATH"] ?? "")
            let child = Process()
            child.executableURL = root.appendingPathComponent(".venv/bin/python")
            let handshake = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try FileManager.default.createDirectory(at: handshake, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
            defer { try? FileManager.default.removeItem(at: handshake) }
            let portFile = handshake.appendingPathComponent("port")
            // Let the OS choose a private loopback port if another version owns the usual one.
            child.arguments = ["-c", """
            import errno, os, sys, threading
            from pathlib import Path
            from studio import ROOT, StudioServer
            jobs = os.environ.get("CUT36_JOBS_DIR") or ROOT / "outputs" / ".studio"
            try:
                studio = StudioServer(ROOT / "run.py", jobs, port=8765)
            except OSError as error:
                if error.errno != errno.EADDRINUSE:
                    raise
                studio = StudioServer(ROOT / "run.py", jobs, port=0)
            def control():
                for line in sys.stdin:
                    key = line.strip()
                    if key:
                        os.environ["FAL_KEY"] = key
                studio.shutdown()
            with studio:
                threading.Thread(target=control, daemon=True).start()
                Path(sys.argv[1]).write_text(str(studio.server_port))
                studio.serve_forever()
            """, portFile.path]
            child.currentDirectoryURL = root
            if env["FAL_KEY"]?.isEmpty != false {
                // The paired phone submits jobs to this same Mac-owned renderer.
                let savedKey: String? = await Task.detached {
                    let lookup = Process()
                    lookup.executableURL = URL(fileURLWithPath: "/usr/bin/security")
                    lookup.arguments = ["find-generic-password", "-s", "ai.cut36.fal", "-a", "Cut36", "-w"]
                    let output = Pipe()
                    lookup.standardOutput = output
                    lookup.standardError = FileHandle.nullDevice
                    do { try lookup.run() } catch { return nil }
                    let data = output.fileHandleForReading.readDataToEndOfFile()
                    lookup.waitUntilExit()
                    guard lookup.terminationStatus == 0 else { return nil }
                    return String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines)
                }.value
                env["FAL_KEY"] = savedKey
            }
            keySet = env["FAL_KEY"]?.isEmpty == false
            child.environment = env
            let input = Pipe()
            child.standardInput = input
            try child.run()
            control = input.fileHandleForWriting
            server = child
            child.terminationHandler = { [weak self] exited in
                Task { @MainActor in
                    guard let self, self.server === exited else { return }
                    self.control = nil
                    self.server = nil
                    self.connected = false
                    self.status = "The studio stopped. Reconnect to continue."
                }
            }
            status = "Opening your studio…"
            for _ in 0..<45 {
                if let text = try? String(contentsOf: portFile, encoding: .utf8), let port = UInt16(text),
                   port > 0, let url = URL(string: "http://127.0.0.1:\(port)") {
                    Self.address = url
                    if await existingService() {
                        try Data(String(port).utf8).write(to: support.appendingPathComponent("studio-port"),
                                                         options: .atomic)
                        connected = true
                        return
                    }
                }
                if !child.isRunning { break }
                try await Task.sleep(nanoseconds: 200_000_000)
            }
            if child.isRunning { child.terminate() }
            throw StudioFailure.start
        } catch { status = error.localizedDescription }
    }

    func stopOwnedService() {
        if let server, server.isRunning { server.terminate() }
    }
}

private enum StudioFailure: LocalizedError {
    case setup, start, key
    var errorDescription: String? {
        switch self {
        case .setup: return "Studio setup could not finish. Check your internet connection and try again."
        case .key: return "Enter a valid fal key for the current studio session."
        case .start: return "The studio could not start. Reopen Cut36 and try again."
        }
    }
}

private final class HomeState: ObservableObject {
    @Published var credentials = false
    @Published var key = ""
    @Published var keyError = ""
}

struct FilmHome: View {
    @ObservedObject var studio: Studio
    @ObservedObject var service: FilmService
    @StateObject private var state = HomeState()

    var body: some View {
        Group {
            if service.connected {
                StudioBrowser(url: FilmService.address.appendingPathComponent("chat"))
            } else {
                VStack(spacing: 14) {
                    if service.busy || service.status.isEmpty { ProgressView() }
                    Text(service.status.isEmpty ? "Opening your studio…" : service.status)
                        .font(.callout).foregroundStyle(.secondary)
                    if !service.busy && !service.status.isEmpty {
                        Button("Retry studio setup") { Task { await service.connect() } }
                    }
                }.padding(28).frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .toolbar {
            if service.connected {
                Button {
                    state.keyError = ""
                    state.credentials = true
                } label: {
                    Label(service.keySet ? "fal connected" : "Connect fal", systemImage: "key")
                }.popover(isPresented: $state.credentials) {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Connect fal").font(.headline)
                        Text("Use your own fal key to generate original shots. The key stays in memory until you quit Cut36.")
                            .font(.callout).foregroundStyle(.secondary)
                        SecureField("fal API key", text: $state.key).onSubmit(saveKey)
                        if !state.keyError.isEmpty { Text(state.keyError).font(.callout) }
                        Button("Use key for this session", action: saveKey)
                            .buttonStyle(.borderedProminent).disabled(state.key.isEmpty)
                    }.padding(18).frame(width: 300)
                }
            }
            PhonePairingButton(studio: studio)
        }
        .task { await service.connect() }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.willTerminateNotification)) { _ in service.stopOwnedService() }
    }

    private func saveKey() {
        do {
            try service.setKey(state.key)
            state.key = ""
            state.credentials = false
        } catch { state.keyError = error.localizedDescription }
    }
}

private struct StudioBrowser: NSViewRepresentable {
    let url: URL
    func makeCoordinator() -> Coordinator { Coordinator(origin: url) }
    func makeNSView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        config.preferences.isElementFullscreenEnabled = true
        if let stored = UserDefaults.standard.string(forKey: "studio.theme"),
           ["system", "light", "dark"].contains(stored) {
            config.userContentController.addUserScript(WKUserScript(
                source: "window.cut36NativeTheme = '\(stored)'",
                injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        config.userContentController.add(context.coordinator, name: "studioTheme")
        let view = WKWebView(frame: .zero, configuration: config)
        view.uiDelegate = context.coordinator
        view.navigationDelegate = context.coordinator
        view.load(URLRequest(url: url))
        return view
    }
    func updateNSView(_ view: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, WKScriptMessageHandler {
        let origin: URL
        private struct Export {
            let staging: URL
            let destination: URL
        }
        private var exports: [ObjectIdentifier: Export] = [:]

        init(origin: URL) { self.origin = origin }

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.frameInfo.isMainFrame,
                  let source = message.frameInfo.request.url,
                  source.scheme == origin.scheme, source.host == origin.host, source.port == origin.port,
                  let theme = message.body as? String, ["light", "dark", "system"].contains(theme)
            else { return }
            UserDefaults.standard.set(theme, forKey: "studio.theme")
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { decisionHandler(.cancel); return }
            if url.scheme == origin.scheme, url.host == origin.host, url.port == origin.port {
                if action.shouldPerformDownload { decisionHandler(.download); return }
                if action.targetFrame == nil {
                    NSWorkspace.shared.open(url)
                    decisionHandler(.cancel)
                } else { decisionHandler(.allow) }
            } else {
                if url.scheme == "https", action.navigationType == .linkActivated || action.targetFrame == nil {
                    NSWorkspace.shared.open(url)
                }
                decisionHandler(.cancel)
            }
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                     decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
            let response = navigationResponse.response as? HTTPURLResponse
            let disposition = response?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased()
            decisionHandler(disposition?.hasPrefix("attachment") == true ? .download : .allow)
        }

        func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
            download.delegate = self
        }
        func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
            download.delegate = self
        }
        func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                      suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
            guard let url = response.url, url.scheme == origin.scheme, url.host == origin.host,
                  url.port == origin.port, let http = response as? HTTPURLResponse,
                  (200..<300).contains(http.statusCode)
            else { completionHandler(nil); return }
            let panel = NSSavePanel()
            panel.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
            let filename = (suggestedFilename as NSString).lastPathComponent
            if response.mimeType == "video/mp4" && !filename.lowercased().hasSuffix(".mp4") {
                panel.nameFieldStringValue = url.path.contains("storyboard") ? "Cut36-storyboard.mp4" : "Cut36.mp4"
            } else {
                panel.nameFieldStringValue = filename
            }
            let choose: (NSApplication.ModalResponse) -> Void = { result in
                guard result == .OK, let destination = panel.url else { completionHandler(nil); return }
                // WebKit requires a destination that does not already exist, even after
                // the user confirms replacement in the Save panel.
                let staging = destination.deletingLastPathComponent()
                    .appendingPathComponent(".cut36-" + UUID().uuidString + ".download")
                self.exports[ObjectIdentifier(download)] = Export(staging: staging, destination: destination)
                completionHandler(staging)
            }
            if let window = download.webView?.window {
                panel.beginSheetModal(for: window, completionHandler: choose)
            } else {
                panel.begin(completionHandler: choose)
            }
        }

        func downloadDidFinish(_ download: WKDownload) {
            guard let export = exports.removeValue(forKey: ObjectIdentifier(download)) else { return }
            let files = FileManager.default
            do {
                if files.fileExists(atPath: export.destination.path) {
                    _ = try files.replaceItemAt(export.destination, withItemAt: export.staging)
                } else {
                    try files.moveItem(at: export.staging, to: export.destination)
                }
            } catch {
                try? files.removeItem(at: export.staging)
                NSApp.presentError(error)
            }
        }

        func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
            if let export = exports.removeValue(forKey: ObjectIdentifier(download)) {
                try? FileManager.default.removeItem(at: export.staging)
            }
            if (error as NSError).code != NSURLErrorCancelled {
                NSApp.presentError(error)
            }
        }

        func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
            let panel = NSOpenPanel()
            panel.allowsMultipleSelection = parameters.allowsMultipleSelection
            panel.canChooseDirectories = parameters.allowsDirectories
            panel.begin { result in completionHandler(result == .OK ? panel.urls : nil) }
        }
    }
}
