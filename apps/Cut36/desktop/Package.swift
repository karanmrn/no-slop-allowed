// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "Cut36",
    platforms: [.macOS(.v14)],
    targets: [.executableTarget(name: "Cut36", resources: [.process("Resources")])]
)
