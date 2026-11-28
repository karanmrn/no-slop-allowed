import SwiftUI
import AVKit
import AppKit

@main
struct Cut36App: App {
    @StateObject private var studio = Studio()
    @StateObject private var service = FilmService()
    @AppStorage("studio.theme") private var theme = "system"
    var body: some Scene {
        WindowGroup("Cut36") {
            FilmHome(studio: studio, service: service)
                .preferredColorScheme(theme == "dark" ? .dark : theme == "light" ? .light : nil)
                .frame(minWidth: 800, minHeight: 540)
                .onAppear { NSApp.setActivationPolicy(.regular); NSApp.activate(ignoringOtherApps: true) }
        }.defaultSize(width: 1100, height: 720)
    }
}

private let signal = Color(red: 0.72, green: 0.21, blue: 0.08)
private let paper = Color(red: 0.99, green: 0.975, blue: 0.93)
private let pine = Color(red: 0.045, green: 0.18, blue: 0.16)

private enum Desk: String, CaseIterable {
    case director = "Director", scout = "Scout", editor = "Editor"

    var symbol: String {
        switch self {
        case .director: "camera.aperture"
        case .scout: "binoculars.fill"
        case .editor: "scissors"
        }
    }
    var color: Color {
        switch self {
        case .director: Color(red: 1, green: 0.67, blue: 0.38)
        case .scout: Color(red: 0.59, green: 0.87, blue: 0.76)
        case .editor: Color(red: 0.78, green: 0.70, blue: 1)
        }
    }
}

final class Composer: ObservableObject {
    @Published fileprivate var desk = Desk.director
    private let defaults: UserDefaults
    @Published private(set) var revisionID: UUID?
    @Published var brief = "" {
        didSet { defaults.set(brief, forKey: key("brief")) }
    }
    @Published var format = "Auto" {
        didSet { defaults.set(format, forKey: key("format")) }
    }
    @Published var music = "" {
        didSet { defaults.set(music, forKey: key("music")) }
    }
    @Published var keepPin = true {
        didSet { defaults.set(keepPin, forKey: key("keepPin")) }
    }
    @Published var options = false

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        revisionID = defaults.string(forKey: "draft.activeRevision").flatMap(UUID.init(uuidString:))
        restore()
    }

    private func key(_ field: String) -> String {
        if let revisionID { return "revision.\(revisionID.uuidString).\(field)" }
        return "draft.\(field)"
    }

    private func restore(from film: FilmRun? = nil) {
        brief = defaults.string(forKey: key("brief")) ?? film?.brief ?? ""
        format = defaults.string(forKey: key("format")) ?? film?.format ?? "Auto"
        music = defaults.string(forKey: key("music")) ?? film?.music ?? ""
        keepPin = defaults.object(forKey: key("keepPin")) as? Bool ?? true
        options = format != "Auto" || !music.isEmpty
    }

    var hasDraft: Bool { revisionID != nil || !brief.isEmpty }

    func startRevision(_ film: FilmRun) {
        revisionID = film.id
        restore(from: film)
        defaults.set(film.id.uuidString, forKey: "draft.activeRevision")
    }

    func endRevision() {
        defaults.removeObject(forKey: "draft.activeRevision")
        revisionID = nil
        restore()
    }

    func load(_ film: FilmRun?) {
        if let film {
            startRevision(film)
        } else {
            for field in ["brief", "format", "music", "keepPin"] {
                defaults.removeObject(forKey: key(field))
            }
            endRevision()
        }
    }
}

struct Workspace: View {
    @ObservedObject var studio: Studio
    @Environment(\.colorScheme) private var scheme
    @StateObject private var composer = Composer()
    private var desk: Desk { composer.desk }
    @FocusState private var editingBrief: Bool
    private var film: FilmRun? { studio.runs.first { $0.id == studio.currentID } }

    private var original: FilmRun? { studio.runs.first { $0.id == composer.revisionID } }

    var body: some View {
        NavigationSplitView {
            VStack(alignment: .leading, spacing: 20) {
                HStack(spacing: 8) {
                    Image(systemName: "viewfinder").foregroundStyle(Desk.director.color)
                    Text("Cut36").font(.system(size: 28, weight: .bold)).tracking(-1.4)
                }
                HStack(spacing: 8) {
                    ForEach(Desk.allCases, id: \.self) { role in
                        Button { composer.desk = role } label: {
                            VStack(spacing: 5) {
                                Image(systemName: role.symbol).font(.title3.bold())
                                    .frame(width: 42, height: 38).foregroundStyle(pine)
                                    .background(role.color, in: RoundedRectangle(cornerRadius: 11))
                                Text(role.rawValue).font(.caption)
                                Capsule().fill(desk == role ? role.color : .clear).frame(width: 20, height: 2)
                            }
                        }.buttonStyle(.plain).accessibilityAddTraits(desk == role ? .isSelected : [])
                    }
                }
                Button {
                    composer.desk = .director
                    studio.currentID = nil
                } label: {
                    Label(composer.hasDraft ? "Resume draft" : "New brief", systemImage: "square.and.pencil")
                }.keyboardShortcut("n")
                Divider()
                Text("Saved briefs").font(.headline)
                if studio.runs.isEmpty {
                    Text("Your references and revisions will appear here.").font(.callout).foregroundStyle(.secondary)
                }
                ScrollView {
                    VStack(alignment: .leading, spacing: 2) {
                        ForEach(studio.runs) { run in
                            Button { studio.currentID = run.id; composer.desk = (run.requestedRender == true || DeliveryView.hasFinishedCut(run)) ? .editor : .director } label: {
                                HStack(spacing: 10) {
                                    Rectangle().fill(studio.currentID == run.id ? signal : .clear).frame(width: 3)
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(run.title).lineLimit(2)
                                        Text("Pass \(run.pass ?? 1) · \(run.reference.title)").lineLimit(2).font(.caption).foregroundStyle(.secondary)
                                    }.padding(.vertical, 8)
                                    Spacer(minLength: 0)
                                }.contentShape(Rectangle())
                            }.buttonStyle(.plain)
                            .accessibilityAddTraits(studio.currentID == run.id ? .isSelected : [])
                        }
                    }
                }
                Divider()
                PhonePairingButton(studio: studio)
            }.padding(16).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).background(pine).environment(\.colorScheme, .dark).navigationSplitViewColumnWidth(min: 180, ideal: 216)
        } detail: {
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Label(desk == .director ? "Creative director" : desk.rawValue, systemImage: desk.symbol).font(.headline)
                    Spacer()
                    Text(desk == .director ? (film == nil ? "Brief" : "Reference") : "Local workspace").font(.caption.monospaced()).foregroundStyle(.secondary)
                }.padding(.horizontal, 28).padding(.vertical, 14)
                Divider()
                if desk != .director {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 18) {
                            Text(desk == .scout ? "Reference library" : "Screening room")
                                .font(.system(size: 38, weight: .bold)).tracking(-1.5)
                            if desk == .scout {
                                ForEach(studio.references) { reference in
                                    Divider()
                                    Text(reference.category).font(.caption.monospaced()).foregroundStyle(signal)
                                    Text(reference.title).font(.title3.bold())
                                    Text(reference.essence)
                                    if let url = URL(string: reference.source) { Link("View original Reel ↗", destination: url) }
                                }
                            } else if let film {
                                Text(film.title).font(.title2.bold())
                                Button("Revise this cut") { composer.startRevision(film); composer.desk = .director; studio.currentID = nil }
                                DeliveryView(studio: studio, film: film, autoGenerate: film.requestedRender == true).id(film.id)
                                DisclosureGroup("Reference and editing notes") {
                                    VStack(alignment: .leading, spacing: 10) {
                                        Text(film.reference.title).font(.headline)
                                        Text(film.reference.recipe).textSelection(.enabled)
                                        Button("Open reference player") { composer.desk = .director }
                                    }.padding(.vertical, 8)
                                }
                            } else {
                                Text("Choose a saved brief to see its edit notes, or find a reference with the director.")
                                Button("Open director") { composer.desk = .director }
                            }
                        }.frame(maxWidth: .infinity, alignment: .leading).padding(28)
                    }
                } else if let film {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 20) {
                            Text(film.reference.category).font(.caption.monospaced()).foregroundStyle(.secondary)
                            Text(film.reference.title).font(.system(size: 32, weight: .bold)).tracking(-1)
                            ViewThatFits(in: .horizontal) {
                                HStack(alignment: .top, spacing: 24) {
                                    ReferencePlayer(url: studio.referenceURL(film.reference)).frame(minWidth: 240)
                                    dossier(film).frame(width: 280)
                                }
                                VStack(alignment: .leading, spacing: 20) {
                                    ReferencePlayer(url: studio.referenceURL(film.reference))
                                    dossier(film)
                                }
                            }.id(film.id)
                            Divider()
                            Text("Director’s edit notes").font(.title3.bold())
                            Text(film.reference.recipe).textSelection(.enabled)
                            Text("Original brief").font(.headline)
                            Text(film.brief).textSelection(.enabled)
                            if let error = studio.status { Text(error).foregroundStyle(signal) }
                        }.padding(28).frame(maxWidth: 960, alignment: .leading)
                    }
                    Divider()
                    HStack {
                        Menu("Change reference") {
                            ForEach(studio.references) { reference in
                                Button(reference.title) { studio.switchReference(for: film, to: reference) }
                                    .disabled(reference.id == film.reference.id)
                            }
                        }.fixedSize()
                        Spacer()
                        Button("Open screening room") { composer.desk = .editor }
                        Button("Revise brief") { composer.startRevision(film); studio.currentID = nil }
                            .buttonStyle(.borderedProminent)
                    }.controlSize(.large).padding(16)
                } else {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 22) {
                            Text("Film studio  /  Local production").font(.caption.monospaced()).foregroundStyle(.secondary)
                            Text(composer.revisionID == nil ? "What are we making?" : "Revise your brief").font(.system(size: 44, weight: .bold)).tracking(-2)
                            if composer.revisionID == nil {
                                Text("Turn a line of copy into an eight-second, silent motion poster. Your words become the titles on screen.")
                                    .font(.body).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                            }
                            if composer.revisionID != nil {
                                Button("Switch to new brief") { composer.endRevision() }
                            }
                            TextField("Write the words you want on screen…", text: $composer.brief, axis: .vertical)
                                .focused($editingBrief)
                                .lineLimit(3...8).textFieldStyle(.plain).font(.title3).padding(16)
                                .background(Color(nsColor: .textBackgroundColor), in: RoundedRectangle(cornerRadius: 4))
                            Text("Poster copy · \(composer.brief.utf16.count)/220").font(.caption.monospacedDigit()).foregroundStyle(composer.brief.utf16.count > 220 ? signal : .secondary)
                            if let original, original.usesPinnedReference {
                                Toggle("Keep pinned Reel · \(original.reference.title)", isOn: $composer.keepPin)
                            }
                            if composer.options {
                                TextField("Song title or artist", text: $composer.music)
                                Picker("Format", selection: $composer.format) {
                                    ForEach(["Auto","Human-led","Motion graphics","Launch"], id: \.self) { Text($0) }
                                }
                            }
                            if !composer.music.isEmpty || composer.format != "Auto" {
                                HStack {
                                    if !composer.music.isEmpty {
                                        Button { composer.music = "" } label: { Label(composer.music, systemImage: "xmark.circle") }
                                            .accessibilityLabel("Remove music: \(composer.music)")
                                    }
                                    if composer.format != "Auto" {
                                        Button { composer.format = "Auto" } label: { Label(composer.format, systemImage: "xmark.circle") }
                                            .accessibilityLabel("Remove format: \(composer.format)")
                                    }
                                }.controlSize(.small)
                            }
                            HStack {
                                Button(composer.options ? "Hide options" : "Music or format…") { composer.options.toggle() }
                                Spacer()
                                Button("Preview reference") { submit(render: false) }
                                    .buttonStyle(.link)
                                    .disabled(composer.brief.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                                Button { submit(render: true) } label: {
                                    Label("Make first cut", systemImage: "play.fill")
                                }.buttonStyle(.borderedProminent).buttonBorderShape(.capsule).controlSize(.large)
                                    .keyboardShortcut(.return, modifiers: .command)
                                    .disabled(composer.brief.utf16.count > 220)
                                    .disabled(composer.brief.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                            }
                            if let error = studio.status { Text(error).foregroundStyle(signal) }
                            if !studio.historyIsReadable {
                                Button("Back up history and recover") { studio.recoverHistory() }
                            }
                            if composer.revisionID == nil && composer.brief.isEmpty {
                                Divider()
                                HStack(alignment: .center, spacing: 16) {
                                    HStack(spacing: 2) {
                                        ForEach(0..<3) { index in
                                            if let url = Bundle.module.url(forResource: "launch-\(index)", withExtension: "jpg"),
                                               let frame = NSImage(contentsOf: url) {
                                                Image(nsImage: frame).resizable().scaledToFit().frame(height: 116)
                                            }
                                        }
                                    }.accessibilityHidden(true)
                                    VStack(alignment: .leading, spacing: 8) {
                                        Text("After-hours bakery launch").font(.headline)
                                        Text("After hours. Fresh bread. Doors open at eight.")
                                            .fixedSize(horizontal: false, vertical: true)
                                        Button("Use this brief") {
                                            composer.brief = "After hours. Fresh bread. Doors open at eight."
                                            composer.format = "Launch"
                                            editingBrief = true
                                        }
                                    }
                                }
                            }
                        }.padding(32).frame(maxWidth: 780, alignment: .leading)
                    }
                }
            }.frame(maxWidth: .infinity,maxHeight: .infinity,alignment: .topLeading)
            .background(scheme == .dark ? Color(nsColor: .windowBackgroundColor) : paper)
        }.tint(signal)
        .onAppear {
            if composer.hasDraft { studio.currentID = nil; composer.desk = .director }
            else if let film, film.requestedRender == true || DeliveryView.hasFinishedCut(film) { composer.desk = .editor }
        }
    }
    private func submit(render: Bool) {
        studio.create(composer.brief, format: composer.format, music: composer.music, revising: original, keepPin: composer.keepPin, render: render)
        guard studio.currentID != nil else { return }
        composer.load(nil)
        composer.desk = render ? .editor : .director
    }

    private func dossier(_ film: FilmRun) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Curated reference").font(.caption.monospaced()).foregroundStyle(.secondary)
            Text(film.reference.essence).font(.title3.weight(.medium)).fixedSize(horizontal: false, vertical: true)
            if let reason = film.matchReason { Text(reason).font(.callout).foregroundStyle(.secondary) }
            if let url = URL(string: film.reference.source) { Link("Original Reel ↗", destination: url) }
        }
    }
}

final class Playback: ObservableObject {
    @Published var player: AVPlayer?
}

struct ReferencePlayer: View {
    let url: URL?
    var autoPlay = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @StateObject private var playback = Playback()
    var body: some View {
        Group {
            if let player = playback.player { MovieView(player: player) }
            else { Text("Reference video unavailable in this checkout.") }
        }
        .frame(maxWidth: .infinity).containerRelativeFrame(.vertical) { available, _ in max(300, min(720, available * 0.72)) }.background(.black, in: RoundedRectangle(cornerRadius: 3))
        .onAppear {
            if playback.player == nil, let url {
                let player = AVPlayer(url: url)
                playback.player = player
                if autoPlay && !reduceMotion { player.play() }
            }
        }
        .onDisappear { playback.player?.pause() }
    }
}

/// Host the native macOS player directly so opening a saved film also works
/// on systems where the AVKit SwiftUI overlay fails during view creation.
private struct MovieView: NSViewRepresentable {
    let player: AVPlayer

    func makeNSView(context: Context) -> AVPlayerView {
        let view = AVPlayerView()
        view.controlsStyle = .inline
        view.player = player
        return view
    }

    func updateNSView(_ view: AVPlayerView, context: Context) {
        if view.player !== player { view.player = player }
    }

    static func dismantleNSView(_ view: AVPlayerView, coordinator: ()) {
        view.player?.pause()
        view.player = nil
    }
}
