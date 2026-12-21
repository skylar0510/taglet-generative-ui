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

    func testNavigationIsLimitedToTheInitialBlankDocument() {
        let blank = URL(string: "about:blank")
        XCTAssertTrue(TagletWidgetPolicy.allowsNavigation(url: blank, isMainFrame: true, isInitialLoad: true))
        // Script-driven location changes after the first load are cancelled.
        XCTAssertFalse(TagletWidgetPolicy.allowsNavigation(url: blank, isMainFrame: true, isInitialLoad: false))
        XCTAssertFalse(TagletWidgetPolicy.allowsNavigation(
            url: URL(string: "https://evil.example/?d=1"), isMainFrame: true, isInitialLoad: true))
        XCTAssertFalse(TagletWidgetPolicy.allowsNavigation(
            url: URL(string: "data:text/html,hi"), isMainFrame: true, isInitialLoad: false))
        XCTAssertFalse(TagletWidgetPolicy.allowsNavigation(url: blank, isMainFrame: false, isInitialLoad: true))
        XCTAssertFalse(TagletWidgetPolicy.allowsNavigation(url: nil, isMainFrame: true, isInitialLoad: true))
        // In-page anchors keep working.
        XCTAssertTrue(TagletWidgetPolicy.allowsNavigation(
            url: URL(string: "about:blank#step-2"), isMainFrame: true, isInitialLoad: false))
    }

    func testBridgeMessagesAreAcceptedOnlyFromTheWidgetDocument() {
        XCTAssertTrue(TagletWidgetPolicy.acceptsMessage(isMainFrame: true, frameURL: URL(string: "about:blank")))
        XCTAssertTrue(TagletWidgetPolicy.acceptsMessage(isMainFrame: true, frameURL: nil))
        XCTAssertFalse(TagletWidgetPolicy.acceptsMessage(isMainFrame: false, frameURL: URL(string: "about:blank")))
        XCTAssertFalse(TagletWidgetPolicy.acceptsMessage(isMainFrame: true, frameURL: URL(string: "https://evil.example/")))
    }

    func testHostActionsNeedAGestureAndEachTapAuthorizesOne() {
        XCTAssertTrue(TagletWidgetPolicy.requiresUserGesture(.sendPrompt(text: "Go", detail: "")))
        XCTAssertTrue(TagletWidgetPolicy.requiresUserGesture(.callAction(name: "order", payloadJSON: "{}")))
        XCTAssertTrue(TagletWidgetPolicy.requiresUserGesture(.copyText("x")))
        XCTAssertTrue(TagletWidgetPolicy.requiresUserGesture(.sendImage(dataURL: "data:image/png;base64,AA", caption: "", detail: "")))
        XCTAssertFalse(TagletWidgetPolicy.requiresUserGesture(.resize(200)))
        XCTAssertFalse(TagletWidgetPolicy.requiresUserGesture(.saveState("{}")))

        let t0 = Date(timeIntervalSince1970: 1_000)
        var gate = TagletGestureGate()
        XCTAssertFalse(gate.consume(at: t0), "no tap yet: an auto-sent prompt is dropped")
        gate.recordInteraction(at: t0)
        XCTAssertTrue(gate.consume(at: t0.addingTimeInterval(0.4)))
        XCTAssertFalse(gate.consume(at: t0.addingTimeInterval(0.5)), "one tap, one action")
        gate.recordInteraction(at: t0)
        XCTAssertFalse(gate.consume(at: t0.addingTimeInterval(1.6)), "tap is too old")
    }

    func testImageSourcesMustBeHTTPURLs() {
        XCTAssertEqual(
            TagletWidgetPolicy.validatedImageSources([
                " https://cdn.example.com/images/ ", "http://img.example.org", "*", "cdn.example.com",
                "https://a.example.com 'unsafe-inline'", "javascript:alert(1)", "https://x.example.com/;script-src *",
            ]),
            ["https://cdn.example.com/images/", "http://img.example.org"]
        )
        let csp = TagletWidgetDocumentBuilder.csp(allowedImageSources: ["*", "https://cdn.example.com/i/"])
        XCTAssertTrue(csp.contains("img-src data: blob: https://cdn.example.com/i/;"))
        XCTAssertTrue(csp.contains("frame-src 'none'; child-src 'none'"))
    }

    func testNetworkRulesBlockEverythingButLocalSchemesAndAllowedImages() throws {
        let json = TagletWidgetPolicy.networkBlockingRules(allowedImageSources: [
            "https://cdn.example.com/images/", "https://img.example.org", "https://x.example.com/a.png", "*",
        ])
        let rules = try XCTUnwrap(
            JSONSerialization.jsonObject(with: Data(json.utf8)) as? [[String: [String: Any]]]
        )
        XCTAssertEqual(rules.first?["action"]?["type"] as? String, "block")
        XCTAssertEqual(rules.first?["trigger"]?["url-filter"] as? String, ".*")
        let exceptions = rules.dropFirst().compactMap { $0["trigger"]?["url-filter"] as? String }
        XCTAssertEqual(exceptions, [
            "^data:", "^blob:", "^about:",
            #"^https://cdn\.example\.com/images/"#,
            #"^https://img\.example\.org/"#,
            #"^https://x\.example\.com/a\.png$"#,
            #"^https://x\.example\.com/a\.png\?"#,
        ])
        for rule in rules.suffix(4) {
            XCTAssertEqual(rule["trigger"]?["resource-type"] as? [String], ["image"])
        }
        XCTAssertEqual(
            TagletWidgetPolicy.ruleListIdentifier(for: json),
            TagletWidgetPolicy.ruleListIdentifier(for: json)
        )
        XCTAssertNotEqual(
            TagletWidgetPolicy.ruleListIdentifier(for: json),
            TagletWidgetPolicy.ruleListIdentifier(for: TagletWidgetPolicy.networkBlockingRules())
        )
    }
}
