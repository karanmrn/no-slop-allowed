import SwiftUI
import CoreImage
import AppKit

struct PhonePairingButton: View {
    @ObservedObject var studio: Studio
    @StateObject private var companion = PhoneCompanion()

    var body: some View {
        Button {
            companion.showingPanel.toggle()
        } label: {
            Label(companion.link == nil ? "Connect phone" : "Phone access on", systemImage: "iphone")
        }
        .popover(isPresented: $companion.showingPanel) {
            VStack(alignment: .leading, spacing: 14) {
                Text("Create on your phone").font(.title2.bold())
                if let link = companion.link {
                    if let image = qr(link.absoluteString) {
                        Image(nsImage: image).interpolation(.none).resizable().frame(width: 164, height: 164)
                            .padding(12).background(.white).accessibilityLabel("Scan to pair this phone")
                    }
                    Text(companion.status)
                    HStack {
                        Button("Copy pairing link") {
                            NSPasteboard.general.clearContents()
                            NSPasteboard.general.setString(link.absoluteString, forType: .string)
                        }
                        Button("Stop access") { companion.stop() }
                    }
                } else {
                    Text("Use the same trusted Wi-Fi. Your Mac renders the film and sends it back to your phone. Keep Cut36 open while it works.")
                    if !companion.status.isEmpty { Text(companion.status).font(.callout) }
                    Button("Start phone access") { companion.start(studio: studio) }
                        .buttonStyle(.borderedProminent).disabled(companion.starting)
                }
            }.frame(width: 275, alignment: .leading).padding(22)
        }
    }

    private func qr(_ string: String) -> NSImage? {
        guard let filter = CIFilter(name: "CIQRCodeGenerator") else { return nil }
        filter.setValue(Data(string.utf8), forKey: "inputMessage")
        guard let output = filter.outputImage,
              let image = CIContext().createCGImage(output, from: output.extent) else { return nil }
        return NSImage(cgImage: image, size: output.extent.size)
    }
}
