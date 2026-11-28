import AVFoundation
import CoreText

/// A local portrait motion study. The brief supplies the copy; the reference
/// category sets the graphic treatment. No reference footage enters the export.
enum OriginalCut {
    private static let width = 720
    private static let height = 1280
    private static let fps: Int32 = 24
    private static let frames = 192

    private struct Failure: LocalizedError {
        let message: String
        var errorDescription: String? { message }
        init(_ message: String) { self.message = message }
    }

    static func render(brief: String, format: String, to destination: URL) async throws {
        let text = brief.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { throw Failure("Enter a brief before creating a cut.") }
        guard text.utf16.count <= 220 else { throw Failure("Poster copy must fit in 220 characters. Revise the brief to shorten it.") }
        try FileManager.default.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
        let staging = destination.deletingLastPathComponent().appendingPathComponent(".\(UUID()).mp4")
        defer { try? FileManager.default.removeItem(at: staging) }
        let writer = try AVAssetWriter(outputURL: staging, fileType: .mp4)
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height,
            AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 3_000_000]
        ])
        let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height
        ])
        guard writer.canAdd(input) else { throw Failure("The H.264 encoder is unavailable.") }
        writer.add(input)
        guard writer.startWriting() else { throw writer.error ?? Failure("Could not start the movie writer.") }
        writer.startSession(atSourceTime: .zero)
        let design = Design(text: text, format: format)
        do {
            for frame in 0..<frames {
                try Task.checkCancellation()
                let deadline = Date().addingTimeInterval(20)
                while !input.isReadyForMoreMediaData {
                    guard writer.status == .writing, Date() < deadline else { throw writer.error ?? Failure("The encoder stalled.") }
                    try await Task.sleep(nanoseconds: 5_000_000)
                }
                try autoreleasepool {
                    var buffer: CVPixelBuffer?
                    guard let pool = adaptor.pixelBufferPool,
                          CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer) == kCVReturnSuccess,
                          let buffer else { throw Failure("Could not allocate a video frame.") }
                    CVPixelBufferLockBaseAddress(buffer, [])
                    defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
                    let flags = CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.noneSkipFirst.rawValue
                    guard let ctx = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: width, height: height,
                        bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
                        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: flags) else { throw Failure("Could not draw a video frame.") }
                    design.draw(ctx, frame: frame)
                    ctx.flush()
                    guard adaptor.append(buffer, withPresentationTime: CMTime(value: Int64(frame), timescale: fps)) else {
                        throw writer.error ?? Failure("Could not write the next frame.")
                    }
                }
            }
            writer.endSession(atSourceTime: CMTime(value: Int64(frames), timescale: fps))
            input.markAsFinished()
            await writer.finishWriting()
            guard writer.status == .completed else { throw writer.error ?? Failure("Could not finish the movie.") }
            try FileManager.default.moveItem(at: staging, to: destination)
        } catch {
            if writer.status == .writing { writer.cancelWriting() }
            throw error
        }
    }

    private struct Design {
        let phrases: [String]
        let phase: CGFloat
        let mode: Int
        let accent: CGColor
        let ink = CGColor(red: 0.045, green: 0.15, blue: 0.13, alpha: 1)
        let paper = CGColor(red: 0.98, green: 0.96, blue: 0.89, alpha: 1)

        init(text: String, format: String) {
            let copy = text
            // Keep clauses together, so a reveal never opens on half a phrase.
            let segmented = copy.replacingOccurrences(
                of: #"(?i)\s+(?=from\s|then\s|with\s|into\s)|[,;.!?]+\s+"#,
                with: "\n", options: .regularExpression
            )
            let clauses = segmented.split(separator: "\n").map(String.init)
            if clauses.count > 3 {
                phrases = [clauses[0], clauses[1], clauses.dropFirst(2).joined(separator: " ")]
            } else {
                phrases = clauses.isEmpty ? [copy] : clauses
            }
            let seed = text.utf8.reduce(0) { ($0 * 31 + Int($1)) % 65521 }
            phase = CGFloat(seed % 1000) / 1000 * .pi
            let label = format.lowercased()
            mode = label.contains("launch") ? 0 : label.contains("human") ? 1 : 2
            accent = [CGColor(red: 1, green: 0.49, blue: 0.28, alpha: 1),
                      CGColor(red: 0.78, green: 0.68, blue: 1, alpha: 1),
                      CGColor(red: 0.68, green: 0.88, blue: 0.46, alpha: 1)][mode]
        }

        func draw(_ ctx: CGContext, frame: Int) {
            let part = frame * phrases.count / frames
            let progress = CGFloat(frame) / CGFloat(frames)
            let beat = (progress * CGFloat(phrases.count)).truncatingRemainder(dividingBy: 1)
            let dark = part == 1
            let foreground = dark ? paper : ink
            ctx.setFillColor(dark ? ink : paper)
            ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
            ctx.saveGState()
            ctx.clip(to: CGRect(x: 0, y: 540, width: width, height: 660))
            ctx.translateBy(x: 360 + 28 * sin(progress * 6), y: 862)
            ctx.rotate(by: phase + progress * 1.2)
            for index in (0..<12).reversed() {
                let r = CGFloat(32 + index * 24) * (0.92 + 0.12 * sin(beat * .pi))
                ctx.setFillColor(index.isMultiple(of: 2) ? accent : (dark ? ink : paper))
                switch mode {
                case 0: ctx.fill(CGRect(x: -r, y: -r, width: 2*r, height: 2*r))
                case 1: ctx.fillEllipse(in: CGRect(x: -r, y: -r * 0.72, width: 2*r, height: 1.44*r))
                default:
                    ctx.saveGState()
                    ctx.rotate(by: CGFloat(index) * 0.12)
                    ctx.fill(CGRect(x: -r, y: -r * 0.60, width: 2*r, height: 1.2*r))
                    ctx.restoreGState()
                }
            }
            ctx.restoreGState()
            let offset = 18 * pow(max(0, 1 - beat * 6), 2)
            drawText(phrases[part], ctx: ctx, x: 54, top: 504 - offset, width: 612, height: 380, size: 84, color: foreground)
            ctx.setFillColor(foreground)
            ctx.fill(CGRect(x: 54, y: 107, width: 612, height: 1))
            ctx.fill(CGRect(x: 54, y: 103, width: max(3, 612 * progress), height: 5))
            drawText("CUT36", ctx: ctx, x: 54, top: 85, width: 240, height: 40, size: 22, color: foreground)
            drawText(String(format: "%02d  /  %02d", part + 1, phrases.count), ctx: ctx, x: 548, top: 85, width: 145, height: 40, size: 22, color: foreground)
        }

        func drawText(_ text: String, ctx: CGContext, x: CGFloat, top: CGFloat, width: CGFloat, height: CGFloat, size: CGFloat, color: CGColor) {
            for fontSize in stride(from: size, through: min(22, size), by: -4) {
                let attrs: [NSAttributedString.Key: Any] = [
                    NSAttributedString.Key(kCTFontAttributeName as String): CTFontCreateWithName("HelveticaNeue-Bold" as CFString, fontSize, nil),
                    NSAttributedString.Key(kCTForegroundColorAttributeName as String): color
                ]
                let attributed = NSAttributedString(string: text, attributes: attrs)
                let setter = CTFramesetterCreateWithAttributedString(attributed)
                let rect = CGRect(x: x, y: top - height, width: width, height: height)
                let frame = CTFramesetterCreateFrame(setter, CFRange(), CGPath(rect: rect, transform: nil), nil)
                if CTFrameGetVisibleStringRange(frame).length == attributed.length || fontSize <= 26 {
                    ctx.textMatrix = .identity
                    CTFrameDraw(frame, ctx)
                    return
                }
            }
        }
    }
}
