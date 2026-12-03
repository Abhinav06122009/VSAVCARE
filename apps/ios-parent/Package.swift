// swift-tools-version: 5.10
import PackageDescription

let package = Package(
    name: "VSAVCAREParent",
    platforms: [.iOS(.v16)],
    products: [
        .library(name: "VSAVCAREParentApp", targets: ["VSAVCAREParentApp"]),
    ],
    targets: [
        .target(
            name: "VSAVCAREParentApp",
            path: "App"
        ),
    ]
)
