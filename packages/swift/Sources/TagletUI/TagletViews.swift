import SwiftUI
import TagletKit
import WebKit
#if canImport(UIKit)
import UIKit
import UIKit.UIGestureRecognizerSubclass
#endif

public struct TagletStyle: Sendable {
    public var confirmBackgroundLight: Color
    public var confirmBackgroundDark: Color
    public var confirmForegroundLight: Color
    public var confirmForegroundDark: Color
    public var doneForeground: Color

    public init(
        confirmBackgroundLight: Color = Color(red: 0.29, green: 0.28, blue: 0.27).opacity(0.10),
        confirmBackgroundDark: Color = Color(red: 0.84, green: 0.83, blue: 0.81).opacity(0.18),
        confirmForegroundLight: Color = Color(red: 0.15, green: 0.15, blue: 0.14),
        confirmForegroundDark: Color = Color(red: 0.93, green: 0.92, blue: 0.90),
        doneForeground: Color = Color(red: 0.30, green: 0.56, blue: 0.42)
    ) {
        self.confirmBackgroundLight = confirmBackgroundLight
        self.confirmBackgroundDark = confirmBackgroundDark
        self.confirmForegroundLight = confirmForegroundLight
        self.confirmForegroundDark = confirmForegroundDark
        self.doneForeground = doneForeground
    }

    public static let `default` = TagletStyle()
}

private struct TagletStyleKey: EnvironmentKey {
    static let defaultValue = TagletStyle.default
}

public extension EnvironmentValues {
    var tagletStyle: TagletStyle {
        get { self[TagletStyleKey.self] }
        set { self[TagletStyleKey.self] = newValue }
    }
}

public struct TagletOptionCard: View {
    public let block: TagletOptionBlock
    public let onSelect: (Int, String) -> Void

    @Environment(\.colorScheme) private var colorScheme

    public init(block: TagletOptionBlock, onSelect: @escaping (Int, String) -> Void) {
        self.block = block
        self.onSelect = onSelect
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("CHOICE")
                    .font(.system(size: 10, weight: .semibold, design: .monospaced))
                    .tracking(1.1)
                Spacer()
                Text(block.state == "open" ? "Choose an option" : "Answered")
                    .font(.system(size: 11))
            }
            .foregroundStyle(.secondary)

            if !block.question.isEmpty {
                Text(block.question)
                    .font(.system(size: 15.5, weight: .medium))
            }

            VStack(spacing: 8) {
                ForEach(Array(block.choices.enumerated()), id: \.offset) { index, choice in
                    let selected = block.chosenIndex == index
                    Button {
                        onSelect(index, choice)
                    } label: {
                        HStack(spacing: 8) {
                            Text(String(UnicodeScalar(65 + index)!))
                                .font(.system(size: 11, design: .monospaced))
                                .foregroundStyle(.secondary)
                                .frame(width: 16, alignment: .leading)
                            Text(choice)
                                .font(.system(size: 14))
                                .foregroundStyle(.primary)
                                .multilineTextAlignment(.leading)
                            Spacer(minLength: 0)
                            if selected {
                                Image(systemName: "checkmark")
                                    .font(.system(size: 12, weight: .semibold))
                                    .foregroundStyle(.primary)
                            }
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 10)
                        .background(
                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                .fill(colorScheme == .dark ? Color.white.opacity(selected ? 0.1 : 0.04) : Color.black.opacity(selected ? 0.06 : 0.025))
                        )
                    }
                    .buttonStyle(.plain)
                    .disabled(block.state != "open")
                }
            }
        }
        .padding(16)
        .background(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .fill(colorScheme == .dark ? Color(red: 0.12, green: 0.12, blue: 0.13) : Color.white)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Color.primary.opacity(0.09), lineWidth: 1)
        )
    }
}

public struct TagletActionCard: View {
    public let block: TagletActionBlock
    public let onConfirm: () -> Void

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.tagletStyle) private var style

    public init(block: TagletActionBlock, onConfirm: @escaping () -> Void) {
        self.block = block
        self.onConfirm = onConfirm
    }

    private var isExpired: Bool { block.state == "expired" }
    private var isDone: Bool { block.state == "done" }
    private var isPending: Bool { block.state == "pending" }

    public var body: some View {
        if block.isPrompt {
            Button(action: onConfirm) {
                HStack(spacing: 6) {
                    Image(systemName: "arrow.turn.down.right")
                        .font(.system(size: 10.5, weight: .medium))
                        .foregroundStyle(.secondary)
                    Text(block.title)
                        .font(.system(size: 13.5))
                        .foregroundStyle(.primary)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 8)
                .background(.ultraThinMaterial, in: Capsule())
                .overlay(Capsule().stroke(Color.primary.opacity(0.12), lineWidth: 0.85))
            }
            .buttonStyle(.plain)
            .disabled(isExpired)
            .opacity(isExpired ? 0.55 : 1)
        } else {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(block.title)
                        .font(.system(size: 13.5))
                        .strikethrough(isDone)
                        .foregroundStyle(isDone || isExpired ? .secondary : .primary)
                        .lineLimit(2)
                    if block.dueAt != nil || block.tag != nil {
                        HStack(spacing: 6) {
                            if let due = block.dueAt { Text(due) }
                            if let tag = block.tag {
                                Text(tag)
                                    .padding(.horizontal, 6)
                                    .padding(.vertical, 1.5)
                                    .background(Color.primary.opacity(0.07), in: Capsule())
                            }
                        }
                        .font(.system(size: 11))
                        .foregroundStyle(.secondary)
                    }
                }
                Spacer(minLength: 0)
                if isPending {
                    Button("Confirm", action: onConfirm)
                        .font(.system(size: 12.5, weight: .medium))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(
                            colorScheme == .dark ? style.confirmBackgroundDark : style.confirmBackgroundLight,
                            in: Capsule()
                        )
                        .foregroundStyle(colorScheme == .dark ? style.confirmForegroundDark : style.confirmForegroundLight)
                        .buttonStyle(.plain)
                } else if isExpired {
                    Text("Expired")
                        .font(.system(size: 11.5))
                        .foregroundStyle(.secondary)
                } else {
                    Image(systemName: "checkmark.circle.fill")
                        .foregroundStyle(style.doneForeground)
                }
            }
            .padding(.horizontal, 13)
            .padding(.vertical, 10)
            .background(
                RoundedRectangle(cornerRadius: 15, style: .continuous)
                    .fill(colorScheme == .dark ? Color(red: 0.12, green: 0.12, blue: 0.13) : Color.white)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 15, style: .continuous)
                    .stroke(
                        Color.primary.opacity(0.14),
                        style: isPending ? StrokeStyle(lineWidth: 1, dash: [4, 3]) : StrokeStyle(lineWidth: 0.8)
                    )
            )
            .opacity(isExpired ? 0.6 : 1)
        }
    }
}

public struct TagletFlowLayout: Layout {
    public var spacing: CGFloat

    public init(spacing: CGFloat = 8) {
        self.spacing = spacing
    }

    public func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxWidth = proposal.width ?? .infinity
        var x: CGFloat = 0
        var y: CGFloat = 0
        var rowHeight: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > maxWidth {
                x = 0
                y += rowHeight + spacing
                rowHeight = 0
            }
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
        }
        return CGSize(width: maxWidth.isFinite ? maxWidth : max(0, x - spacing), height: y + rowHeight)
    }

    public func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX
        var y = bounds.minY
        var rowHeight: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > bounds.minX && x + size.width > bounds.maxX {
                x = bounds.minX
                y += rowHeight + spacing
                rowHeight = 0
            }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
        }
    }
}

public struct TagletActionGroup: View {
    public let actions: [TagletActionBlock]
    public let onConfirm: (TagletActionBlock) -> Void

    public init(actions: [TagletActionBlock], onConfirm: @escaping (TagletActionBlock) -> Void) {
        self.actions = actions
        self.onConfirm = onConfirm
    }

    public var body: some View {
        let prompts = actions.filter(\.isPrompt)
        let confirms = actions.filter { !$0.isPrompt }

        VStack(alignment: .leading, spacing: 8) {
            if !prompts.isEmpty {
                TagletFlowLayout(spacing: 8) {
                    ForEach(prompts) { action in
                        TagletActionCard(block: action) { onConfirm(action) }
                    }
                }
            }
            ForEach(confirms) { action in
                TagletActionCard(block: action) { onConfirm(action) }
            }
        }
    }
}

public struct TagletWidgetView: View {
    public let block: TagletWidgetBlock
    public let stateStore: TagletStateStoring?
    public let allowedImageSources: [String]
    public let bridgeAlias: String
    public let onSendPrompt: ((String, String) -> Void)?
    public let onSendImage: ((String, String, String) -> Void)?
    public let onCopyText: ((String) -> Void)?
    public let onCallAction: ((String, String) -> Void)?

    @Environment(\.colorScheme) private var colorScheme
    @State private var height: CGFloat = 220
    @State private var runtimeError: String?
    @State private var reloadNonce: Int = 0

    public init(
        block: TagletWidgetBlock,
        stateStore: TagletStateStoring? = nil,
        allowedImageSources: [String] = [],
        bridgeAlias: String = "",
        onSendPrompt: ((String, String) -> Void)? = nil,
        onSendImage: ((String, String, String) -> Void)? = nil,
        onCopyText: ((String) -> Void)? = nil,
        onCallAction: ((String, String) -> Void)? = nil
    ) {
        self.block = block
        self.stateStore = stateStore
        self.allowedImageSources = allowedImageSources
        self.bridgeAlias = bridgeAlias
        self.onSendPrompt = onSendPrompt
        self.onSendImage = onSendImage
        self.onCopyText = onCopyText
        self.onCallAction = onCallAction
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if !block.title.isEmpty {
                HStack {
                    Text(block.title)
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(.secondary)
                    Spacer()
                }
                .padding(.horizontal, 14)
                .padding(.top, 12)
                .padding(.bottom, 6)
            }

            if block.pending {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Rendering \(block.title.isEmpty ? "widget" : block.title)…")
                        .font(.system(size: 13))
                        .foregroundStyle(.secondary)
                    RoundedRectangle(cornerRadius: 6).fill(Color.primary.opacity(0.08)).frame(height: 12)
                    RoundedRectangle(cornerRadius: 6).fill(Color.primary.opacity(0.06)).frame(width: 180, height: 12)
                }
                .padding(14)
            } else if let err = block.error ?? runtimeError {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text(err == "widget_too_large" ? "Widget exceeds size limit" : "Widget failed to render")
                            .font(.system(size: 13, weight: .medium))
                        Spacer()
                        if block.error == nil {
                            Button("Retry") {
                                runtimeError = nil
                                reloadNonce += 1
                            }
                            .font(.system(size: 12, weight: .medium))
                            .buttonStyle(.bordered)
                        }
                    }
                    let summary = TagletWidgetDocumentBuilder.fallbackSummary(from: block.html)
                    if !summary.isEmpty {
                        Text(summary)
                            .font(.system(size: 12.5))
                            .foregroundStyle(.secondary)
                    }
                }
                .padding(14)
            } else {
                let doc = TagletWidgetDocumentBuilder.buildDocument(
                    html: block.html,
                    widgetID: block.id,
                    dark: colorScheme == .dark,
                    allowedImageSources: allowedImageSources,
                    stateJSON: stateStore?.loadState(widgetID: block.id),
                    submitted: stateStore?.isSubmitted(widgetID: block.id) ?? false,
                    selectedLabel: stateStore?.submittedLabel(widgetID: block.id),
                    bridgeAlias: bridgeAlias
                )
                TagletWebView(
                    documentHTML: doc,
                    allowedImageSources: allowedImageSources,
                    reloadNonce: reloadNonce
                ) { message in
                    handleBridgeMessage(message)
                }
                .frame(height: height)
            }
        }
        .background(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .fill(colorScheme == .dark ? Color(red: 0.13, green: 0.13, blue: 0.14) : Color.white)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Color.primary.opacity(0.09), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private func handleBridgeMessage(_ message: TagletBridgeMessage) {
        switch message {
        case .ready:
            break
        case .resize(let nextHeight):
            height = CGFloat(nextHeight)
        case .saveState(let json):
            _ = stateStore?.saveState(widgetID: block.id, json: json)
        case .reportError(let err):
            runtimeError = err
        case .sendPrompt(let text, let detail):
            stateStore?.markSubmitted(widgetID: block.id, label: text)
            onSendPrompt?(text, detail)
        case .sendImage(let dataURL, let caption, let detail):
            stateStore?.markSubmitted(widgetID: block.id, label: caption)
            onSendImage?(dataURL, caption, detail)
        case .copyText(let text):
            onCopyText?(text)
        case .callAction(let name, let payloadJSON):
            onCallAction?(name, payloadJSON)
        }
    }
}

/// Compiles and caches the network-blocking `WKContentRuleList` for a set of
/// allowed image sources. Widgets never load until their rules are installed.
@MainActor
private enum TagletContentRules {
    private static var compiled: [String: WKContentRuleList] = [:]
    private static var waiters: [String: [(WKContentRuleList?) -> Void]] = [:]

    static func ruleList(allowedImageSources: [String], completion: @escaping (WKContentRuleList?) -> Void) {
        let json = TagletWidgetPolicy.networkBlockingRules(allowedImageSources: allowedImageSources)
        let identifier = TagletWidgetPolicy.ruleListIdentifier(for: json)
        if let rules = compiled[identifier] {
            completion(rules)
            return
        }
        if waiters[identifier] != nil {
            waiters[identifier]?.append(completion)
            return
        }
        waiters[identifier] = [completion]
        WKContentRuleListStore.default().compileContentRuleList(
            forIdentifier: identifier,
            encodedContentRuleList: json
        ) { rules, _ in
            Task { @MainActor in
                if let rules { compiled[identifier] = rules }
                let pending = waiters.removeValue(forKey: identifier) ?? []
                pending.forEach { $0(rules) }
            }
        }
    }
}

private final class TagletWebViewCoordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    var onMessage: (TagletBridgeMessage) -> Void
    var lastLoadedKey: String = ""
    var gestureGate = TagletGestureGate()
    var isActive = true
    private var awaitingInitialLoad = true
    private var installedRulesIdentifier: String?

    init(onMessage: @escaping (TagletBridgeMessage) -> Void) {
        self.onMessage = onMessage
    }

    func recordUserInteraction() {
        gestureGate.recordInteraction()
    }

    /// Installs the network-blocking rules first and only then loads the
    /// document; if the rules can't be compiled the widget fails closed.
    @MainActor
    func load(_ html: String, allowedImageSources: [String], into webView: WKWebView) {
        TagletContentRules.ruleList(allowedImageSources: allowedImageSources) { [weak self, weak webView] rules in
            guard let self, let webView, self.isActive else { return }
            guard let rules else {
                self.onMessage(.reportError("isolation_unavailable"))
                return
            }
            let controller = webView.configuration.userContentController
            if self.installedRulesIdentifier != rules.identifier {
                controller.removeAllContentRuleLists()
                controller.add(rules)
                self.installedRulesIdentifier = rules.identifier
            }
            self.awaitingInitialLoad = true
            webView.loadHTMLString(html, baseURL: nil)
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard isActive,
              TagletWidgetPolicy.acceptsMessage(
                  isMainFrame: message.frameInfo.isMainFrame,
                  frameURL: message.frameInfo.request.url
              ),
              let parsed = TagletBridgeMessage.parse(body: message.body) else {
            return
        }
        // Sending, copying and host actions act for the user: one real tap
        // within the last 1.5 s authorizes one of them.
        if TagletWidgetPolicy.requiresUserGesture(parsed), !gestureGate.consume() {
            return
        }
        onMessage(parsed)
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        let allowed = TagletWidgetPolicy.allowsNavigation(
            url: navigationAction.request.url,
            isMainFrame: navigationAction.targetFrame?.isMainFrame == true,
            isInitialLoad: awaitingInitialLoad
        )
        if allowed { awaitingInitialLoad = false }
        decisionHandler(allowed ? .allow : .cancel)
    }

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        nil
    }
}

/// Isolated configuration: nothing persists between widgets or launches, and
/// scripts can't open windows.
private func makeTagletWebViewConfiguration(coordinator: TagletWebViewCoordinator) -> WKWebViewConfiguration {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.preferences.javaScriptCanOpenWindowsAutomatically = false
    config.userContentController.add(coordinator, name: "taglet")
    return config
}

private func dismantleTagletWebView(_ webView: WKWebView, coordinator: TagletWebViewCoordinator) {
    coordinator.isActive = false
    webView.stopLoading()
    webView.navigationDelegate = nil
    webView.uiDelegate = nil
    webView.configuration.userContentController.removeScriptMessageHandler(forName: "taglet")
    webView.configuration.userContentController.removeAllContentRuleLists()
}

#if canImport(UIKit)
/// Records real touches on the web view without interfering with them.
private final class TagletTouchTracker: UIGestureRecognizer, UIGestureRecognizerDelegate {
    var onTouch: () -> Void = {}

    override init(target: Any?, action: Selector?) {
        super.init(target: target, action: action)
        cancelsTouchesInView = false
        delaysTouchesBegan = false
        delaysTouchesEnded = false
        delegate = self
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        super.touchesBegan(touches, with: event)
        onTouch()
        state = .possible
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        super.touchesEnded(touches, with: event)
        onTouch()
        state = .failed
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        super.touchesCancelled(touches, with: event)
        state = .failed
    }

    func gestureRecognizer(
        _ gestureRecognizer: UIGestureRecognizer,
        shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
    ) -> Bool {
        true
    }
}

private struct TagletWebView: UIViewRepresentable {
    let documentHTML: String
    let allowedImageSources: [String]
    let reloadNonce: Int
    let onMessage: (TagletBridgeMessage) -> Void

    func makeCoordinator() -> TagletWebViewCoordinator {
        TagletWebViewCoordinator(onMessage: onMessage)
    }

    func makeUIView(context: Context) -> WKWebView {
        let coordinator = context.coordinator
        let webView = WKWebView(frame: .zero, configuration: makeTagletWebViewConfiguration(coordinator: coordinator))
        webView.navigationDelegate = coordinator
        webView.uiDelegate = coordinator
        webView.allowsLinkPreview = false
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.isScrollEnabled = false
        let tracker = TagletTouchTracker(target: nil, action: nil)
        tracker.onTouch = { [weak coordinator] in coordinator?.recordUserInteraction() }
        webView.addGestureRecognizer(tracker)
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        context.coordinator.onMessage = onMessage
        let key = "\(reloadNonce)::\(allowedImageSources)::\(documentHTML)"
        if context.coordinator.lastLoadedKey != key {
            context.coordinator.lastLoadedKey = key
            context.coordinator.load(documentHTML, allowedImageSources: allowedImageSources, into: webView)
        }
    }

    static func dismantleUIView(_ webView: WKWebView, coordinator: TagletWebViewCoordinator) {
        dismantleTagletWebView(webView, coordinator: coordinator)
    }
}
#elseif canImport(AppKit)
/// Records real clicks and key presses on the web view.
private final class TagletMacWebView: WKWebView {
    var onInteraction: () -> Void = {}

    override func mouseDown(with event: NSEvent) {
        onInteraction()
        super.mouseDown(with: event)
    }

    override func keyDown(with event: NSEvent) {
        onInteraction()
        super.keyDown(with: event)
    }
}

private struct TagletWebView: NSViewRepresentable {
    let documentHTML: String
    let allowedImageSources: [String]
    let reloadNonce: Int
    let onMessage: (TagletBridgeMessage) -> Void

    func makeCoordinator() -> TagletWebViewCoordinator {
        TagletWebViewCoordinator(onMessage: onMessage)
    }

    func makeNSView(context: Context) -> WKWebView {
        let coordinator = context.coordinator
        let webView = TagletMacWebView(frame: .zero, configuration: makeTagletWebViewConfiguration(coordinator: coordinator))
        webView.onInteraction = { [weak coordinator] in coordinator?.recordUserInteraction() }
        webView.navigationDelegate = coordinator
        webView.uiDelegate = coordinator
        webView.allowsLinkPreview = false
        webView.setValue(false, forKey: "drawsBackground")
        return webView
    }

    func updateNSView(_ webView: WKWebView, context: Context) {
        context.coordinator.onMessage = onMessage
        let key = "\(reloadNonce)::\(allowedImageSources)::\(documentHTML)"
        if context.coordinator.lastLoadedKey != key {
            context.coordinator.lastLoadedKey = key
            context.coordinator.load(documentHTML, allowedImageSources: allowedImageSources, into: webView)
        }
    }

    static func dismantleNSView(_ webView: WKWebView, coordinator: TagletWebViewCoordinator) {
        dismantleTagletWebView(webView, coordinator: coordinator)
    }
}
#endif
