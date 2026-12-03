import XCTest
@testable import VSAVCAREKidsShared

final class SharedPolicyStoreTests: XCTestCase {
    func testInstantBlockFlagPersists() {
        SharedPolicyStore.saveInstantBlock(active: true)
        XCTAssertTrue(SharedPolicyStore.isInstantBlockActive())
        SharedPolicyStore.saveInstantBlock(active: false)
        XCTAssertFalse(SharedPolicyStore.isInstantBlockActive())
    }
}
