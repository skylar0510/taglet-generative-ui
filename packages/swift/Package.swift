// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "TagletUI",
    platforms: [
        .iOS(.v17),
        .macOS(.v14),
    ],
    products: [
        .library(name: "TagletKit", targets: ["TagletKit"]),
        .library(name: "TagletUI", targets: ["TagletUI"]),
    ],
    targets: [
        .target(name: "TagletKit"),
        .target(name: "TagletUI", dependencies: ["TagletKit"]),
        .testTarget(name: "TagletKitTests", dependencies: ["TagletKit"]),
    ]
)
