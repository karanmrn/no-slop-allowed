import Foundation
import Combine

struct Reference: Identifiable, Codable, Hashable {
    let id: String
    let title: String
    let source: String
    let file: String
    let recipe: String
    let category: String
    let essence: String
    let audio: String?
}

struct FilmRun: Identifiable, Codable, Hashable {
    let id: UUID
    let title: String
    let brief: String
    let format: String
    let createdAt: Date
    let reference: Reference
    let music: String?
    let matchReason: String?
    var familyID: UUID?
    var pass: Int?
    var pinned: Bool?
    var requestedRender: Bool?

    var usesPinnedReference: Bool {
        // Earlier releases recorded manual selection only in the rationale.
        pinned ?? (matchReason == "You selected this reference from the curated catalogue.")
    }
}

@MainActor
final class Studio: ObservableObject {
    @Published private(set) var runs: [FilmRun] = []
    @Published var currentID: UUID?
    @Published private(set) var status: String?
    private let catalogueDirectory: URL
    private let historyFile: URL
    private(set) var references: [Reference] = []
    @Published private(set) var historyIsReadable = true
    var catalogueCount: Int { references.count }

    init(root: URL? = nil, storage: URL? = nil) {
        let manager = FileManager.default
        let configuredRoot = ProcessInfo.processInfo.environment["CUT36_ROOT"].map { URL(fileURLWithPath: $0) }
        let bundledRoot = Bundle.main.url(forResource: "checkout", withExtension: nil)?.resolvingSymlinksInPath()
        var directory = root ?? configuredRoot ?? bundledRoot ?? URL(fileURLWithPath: manager.currentDirectoryPath)
        if root == nil && configuredRoot == nil {
            while directory.path != "/" {
                if manager.fileExists(atPath: directory.appendingPathComponent("references/reel-data.json").path) { break }
                directory.deleteLastPathComponent()
            }
        }
        catalogueDirectory = directory.appendingPathComponent("references", isDirectory: true)
        let support = storage ?? manager.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Cut36", isDirectory: true)
        historyFile = support.appendingPathComponent("runs.json")

        var messages: [String] = []
        do {
            references = try JSONDecoder().decode([Reference].self, from: Data(contentsOf: catalogueDirectory.appendingPathComponent("reel-data.json")))
            if references.isEmpty { messages.append("The reference catalogue is empty.") }
        } catch {
            messages.append("Could not load the catalogue. Set CUT36_ROOT to your Cut36 checkout.")
        }
        if manager.fileExists(atPath: historyFile.path) {
            do {
                runs = try JSONDecoder().decode([FilmRun].self, from: Data(contentsOf: historyFile))
                currentID = runs.first?.id
            } catch {
                historyIsReadable = false
                messages.append("Could not read saved runs at \(historyFile.path). Recover this file to resume saving.")
            }
        } else {
            do {
                let recovered = try projectRuns()
                if !recovered.isEmpty {
                    try JSONEncoder().encode(recovered).write(to: historyFile, options: .atomic)
                    runs = recovered
                    currentID = runs.first?.id
                }
            } catch {
                historyIsReadable = false
                messages.append("Could not rebuild saved runs: \(error.localizedDescription)")
            }
        }
        status = messages.isEmpty ? nil : messages.joined(separator: " ")
    }

    private func projectRuns() throws -> [FilmRun] {
        let manager = FileManager.default
        let projects = historyFile.deletingLastPathComponent().appendingPathComponent("projects")
        var recovered: [FilmRun] = []
        var seen = Set<UUID>()
        if manager.fileExists(atPath: projects.path) {
            for folder in try manager.contentsOfDirectory(at: projects, includingPropertiesForKeys: nil) {
                guard let id = UUID(uuidString: folder.lastPathComponent),
                      let data = try? Data(contentsOf: folder.appendingPathComponent("cut36-brief.json")),
                      let run = try? JSONDecoder().decode(FilmRun.self, from: data),
                      run.id == id, seen.insert(id).inserted else { continue }
                recovered.append(run)
            }
        }
        recovered.sort { $0.createdAt > $1.createdAt }
        return recovered
    }

    func recoverHistory() {
        guard !historyIsReadable else { return }
        do {
            let manager = FileManager.default
            let directory = historyFile.deletingLastPathComponent()
            if let repaired = try? JSONDecoder().decode([FilmRun].self, from: Data(contentsOf: historyFile)) {
                runs = repaired
            } else {
                let recovered = try projectRuns()
                if manager.fileExists(atPath: historyFile.path) {
                    let backup = directory.appendingPathComponent("runs-damaged-\(UUID().uuidString).json")
                    try manager.copyItem(at: historyFile, to: backup)
                }
                try JSONEncoder().encode(recovered).write(to: historyFile, options: .atomic)
                runs = recovered
            }
            currentID = runs.first?.id
            historyIsReadable = true
            status = "Recovered \(runs.count) saved passes."
        } catch {
            status = "Could not preserve the damaged history: \(error.localizedDescription)"
        }
    }

    func requestRender(for id: UUID) throws -> FilmRun {
        guard historyIsReadable, let index = runs.firstIndex(where: { $0.id == id }) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        if runs[index].requestedRender == true { return runs[index] }
        var updated = runs
        updated[index].requestedRender = true
        try persist(updated[index], in: updated)
        runs = updated
        return updated[index]
    }

    func referenceURL(_ reference: Reference) -> URL? {
        let media = catalogueDirectory.appendingPathComponent(reference.file).standardizedFileURL
        guard media.path.hasPrefix(catalogueDirectory.standardizedFileURL.path + "/"),
              FileManager.default.isReadableFile(atPath: media.path) else { return nil }
        return media
    }

    func create(_ brief: String, format: String, music: String = "", revising original: FilmRun? = nil, keepPin: Bool = true, render: Bool = false) {
        let prompt = brief.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !prompt.isEmpty else { status = "Enter a creative brief."; return }
        guard historyIsReadable else { return }
        guard !references.isEmpty else { status = "Load the Cut36 reference catalogue before creating a run."; return }

        let track = music.trimmingCharacters(in: .whitespacesAndNewlines)
        if let original, original.usesPinnedReference, keepPin {
            let run = FilmRun(id: UUID(), title: String(prompt.prefix(64)), brief: prompt, format: format,
                              createdAt: Date(), reference: original.reference, music: track.isEmpty ? nil : track,
                              matchReason: "Kept your pinned reference for this pass.", pinned: true, requestedRender: render)
            save(run, following: original)
            return
        }

        let label = format.lowercased()
        let filter = ["human", "motion", "launch"].first { label.contains($0) }
        var candidates = references.filter { reference in
            filter.map { reference.category.lowercased().contains($0) } ?? true
        }
        guard !candidates.isEmpty else { status = "No catalogue references match this format."; return }

        var notes: [String] = []
        if !track.isEmpty {
            let requested = Self.tokens(track)
            let matches = candidates.filter { reference in
                guard let audio = reference.audio, audio.lowercased() != "original audio", !requested.isEmpty else { return false }
                return requested.isSubset(of: Self.tokens(audio))
            }
            if matches.isEmpty { notes.append("No catalogue audio label matches the requested music.") }
            else { candidates = matches; notes.append("Matched the requested audio label.") }
        }

        var terms = Self.tokens(prompt)
        let concepts = [("toothbrush", ["mechanism", "drill"]), ("bakery", ["launch"]), ("founder", ["launch"]), ("talking", ["presenter"]), ("typography", ["glyph"]), ("animated", ["animation"])]
        for (term, related) in concepts where terms.contains(term) { terms.formUnion(related) }
        func matches(_ item: Reference) -> (heading: Set<String>, description: Set<String>) {
            let heading = terms.intersection(Self.tokens(item.title + " " + item.category))
            let description = terms.intersection(Self.tokens(item.essence + " " + item.recipe))
            return (heading, description)
        }
        func relevance(_ item: Reference) -> Int {
            let matched = matches(item)
            return 3 * matched.heading.count + matched.description.count
        }
        let selected = candidates.sorted { left, right in
            let leftScore = relevance(left), rightScore = relevance(right)
            return leftScore == rightScore ? left.id < right.id : leftScore > rightScore
        }[0]
        if filter != nil { notes.append("Filtered by \(format).") }
        let matched = matches(selected)
        let cues = matched.heading.sorted() + matched.description.subtracting(matched.heading).sorted()
        if cues.isEmpty {
            notes.append("Used a catalogue fallback because none of the brief’s terms matched.")
        } else {
            let labels = cues.prefix(3).map { "“\($0)”" }
            notes.append("This reference matched \(ListFormatter.localizedString(byJoining: labels)) in the catalogue.")
        }

        let run = FilmRun(id: UUID(), title: String(prompt.prefix(64)), brief: prompt, format: format,
                          createdAt: Date(), reference: selected, music: track.isEmpty ? nil : track,
                          matchReason: notes.joined(separator: " "), requestedRender: render)
        save(run, following: original)
    }

    @discardableResult
    func switchReference(for run: FilmRun, to reference: Reference) -> Bool {
        guard historyIsReadable else { return false }
        guard let selected = references.first(where: { $0.id == reference.id }) else {
            status = "This reference is no longer in the catalogue."
            return false
        }
        guard run.reference.id != selected.id else { return true }

        let updated = FilmRun(id: UUID(), title: run.title, brief: run.brief, format: run.format,
                              createdAt: Date(), reference: selected, music: run.music,
                              matchReason: "You selected this reference from the curated catalogue.", pinned: true)
        return save(updated, following: run)
    }

    @discardableResult
    private func save(_ input: FilmRun, following original: FilmRun?) -> Bool {
        var run = input
        run.familyID = original?.familyID ?? original?.id ?? run.id
        let family = runs.filter { ($0.familyID ?? $0.id) == run.familyID }
        run.pass = (family.map { $0.pass ?? 1 }.max() ?? 0) + 1
        do {
            let updated = [run] + runs
            try persist(run, in: updated)
            runs = updated
            currentID = run.id
            status = nil
            return true
        } catch {
            status = "Could not save this run: \(error.localizedDescription)"
            return false
        }
    }

    private func persist(_ run: FilmRun, in updated: [FilmRun]) throws {
        let folder = historyFile.deletingLastPathComponent().appendingPathComponent("projects/\(run.id.uuidString)")
        let manifest = folder.appendingPathComponent("cut36-brief.json")
        let manager = FileManager.default
        try manager.createDirectory(at: folder, withIntermediateDirectories: true)
        let previous = manager.fileExists(atPath: manifest.path) ? try Data(contentsOf: manifest) : nil
        try JSONEncoder().encode(run).write(to: manifest, options: .atomic)
        do {
            try JSONEncoder().encode(updated).write(to: historyFile, options: .atomic)
        } catch {
            if let previous { try previous.write(to: manifest, options: .atomic) }
            else { try manager.removeItem(at: manifest) }
            throw error
        }
    }

    private static func tokens(_ text: String) -> Set<String> {
        let values = text.lowercased().components(separatedBy: CharacterSet.alphanumerics.inverted)
        let stop: Set<String> = ["the", "with", "make", "about", "and", "for", "from", "video", "that", "this", "short"]
        return Set(values.filter { $0.count > 2 }).subtracting(stop)
    }
}
