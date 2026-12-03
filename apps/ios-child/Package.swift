// swift-tools-version: 5.10
import PackageDescription

let package = Package(
    name: "VSAVCAREKids",
    platforms: [.iOS(.v16)],
    products: [
        .library(name: "VSAVCAREKidsShared", targets: ["VSAVCAREKidsShared"]),
    ],
    targets: [
        .target(
            name: "VSAVCAREKidsShared",
            path: "Shared"
        ),
        .testTarget(
            name: "VSAVCAREKidsSharedTests",
            dependencies: ["VSAVCAREKidsShared"],
            path: "Tests"
        ),
    ]
)
