// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "VeraFlowMac",
    platforms: [.macOS(.v13)],
    products: [.executable(name: "VeraFlowMac", targets: ["VeraFlowMac"])],
    targets: [
        .executableTarget(name: "VeraFlowMac"),
        .testTarget(name: "VeraFlowMacTests", dependencies: ["VeraFlowMac"]),
    ]
)
