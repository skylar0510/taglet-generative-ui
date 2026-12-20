import XCTest
@testable import TagletKit

final class TagletKitTests: XCTestCase {
    func testDocumentBuilderInjectsStrictCSPBridgeAndCharcoalTheme() {
        let doc = TagletWidgetDocumentBuilder.buildDocument(
            html: "<button>Tap</button>",
            widgetID: "w-1",
            dark: true,
            allowedImageSources: ["https://cdn.example.com/images/"],
            stateJSON: "{\"step\":2}",
            submitted: false,
            bridgeAlias: "MyHost"
        )
        XCTAssertTrue(doc.contains("connect-src 'none'"))
        XCTAssertTrue(doc.contains("img-src data: blob: https://cdn.example.com/images/"))
        XCTAssertFalse(doc.contains("/api/widget-img"))
        XCTAssertTrue(doc.contains("--tl-bg:#18181A"))
        XCTAssertTrue(doc.contains(":where(button)"))
        XCTAssertTrue(doc.contains("window.Taglet=api"))
        XCTAssertTrue(doc.contains("window[\"MyHost\"]=api"))
        XCTAssertTrue(doc.contains("setState:function(patch)"))
        XCTAssertTrue(doc.contains("utf8Bytes(serialized)<=4096"))
        XCTAssertTrue(doc.contains("if(_submitted) return;"))
        XCTAssertTrue(doc.contains("window.open=function(){return null;}"))
    }

    func testFallbackSummaryStripsScriptsAndDecodesEntitiesSafely() {
        let summary = TagletWidgetDocumentBuilder.fallbackSummary(
            from: "<style>body{}</style><script>alert(1)</script><div>24 C &amp; sunny &amp;lt;ok&amp;gt;</div>"
        )
        XCTAssertEqual(summary, "24 C & sunny &lt;ok&gt;")
    }

    func testBridgeMessageParsingValidatesPayloads() {
        XCTAssertNil(TagletBridgeMessage.parse(body: ["tl": 0, "type": "ready"]))
        XCTAssertEqual(
            TagletBridgeMessage.parse(body: ["tl": 1, "type": "ready"]),
            .ready
        )
        XCTAssertEqual(
            TagletBridgeMessage.parse(body: ["tl": 1, "type": "resize", "height": 420]),
            .resize(420)
        )
        XCTAssertEqual(
            TagletBridgeMessage.parse(body: ["tl": 1, "action": "sendPrompt", "text": "Go", "detail": "extra"]),
            .sendPrompt(text: "Go", detail: "extra")
        )
        XCTAssertEqual(
            TagletBridgeMessage.parse(body: ["tl": 1, "action": "callAction", "name": "save", "payload": ["id": 1]]),
            .callAction(name: "save", payloadJSON: "{\"id\":1}")
        )
        XCTAssertNil(
            TagletBridgeMessage.parse(body: ["tl": 1, "action": "sendImage", "dataUrl": "https://evil.test/x.png"])
        )
    }

    func testInMemoryStateStoreValidatesJSONAndSizeLimit() {
        let store = InMemoryTagletStateStore()
        XCTAssertTrue(store.saveState(widgetID: "w-1", json: "{\"step\":1}"))
        XCTAssertEqual(store.loadState(widgetID: "w-1"), "{\"step\":1}")
        XCTAssertFalse(store.saveState(widgetID: "w-1", json: "not-json"))
        let huge = "{\"x\":\"" + String(repeating: "a", count: 5000) + "\"}"
        XCTAssertFalse(store.saveState(widgetID: "w-1", json: huge))
        store.markSubmitted(widgetID: "w-1", label: "Done")
        XCTAssertTrue(store.isSubmitted(widgetID: "w-1"))
        XCTAssertEqual(store.submittedLabel(widgetID: "w-1"), "Done")
    }
}
