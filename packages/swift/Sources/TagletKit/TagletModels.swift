import Foundation

public struct TagletOptionBlock: Identifiable, Codable, Equatable, Sendable {
    public let id: String
    public let question: String
    public let choices: [String]
    public var state: String
    public var chosenIndex: Int?

    public init(
        id: String = UUID().uuidString,
        question: String,
        choices: [String],
        state: String = "open",
        chosenIndex: Int? = nil
    ) {
        self.id = id
        self.question = question
        self.choices = choices
        self.state = state
        self.chosenIndex = chosenIndex
    }
}

public struct TagletActionBlock: Identifiable, Codable, Equatable, Sendable {
    public let id: String
    public let kind: String
    public let title: String
    public let prompt: String?
    public let detail: String?
    public let dueAt: String?
    public let tag: String?
    public var state: String

    public var isPrompt: Bool { kind == "prompt" }

    public init(
        id: String = UUID().uuidString,
        kind: String = "confirm",
        title: String,
        prompt: String? = nil,
        detail: String? = nil,
        dueAt: String? = nil,
        tag: String? = nil,
        state: String = "pending"
    ) {
        self.id = id
        self.kind = kind
        self.title = title
        self.prompt = prompt
        self.detail = detail
        self.dueAt = dueAt
        self.tag = tag
        self.state = state
    }
}

public struct TagletWidgetBlock: Identifiable, Codable, Equatable, Sendable {
    public let id: String
    public let title: String
    public let html: String
    public let pending: Bool
    public let error: String?

    public init(
        id: String,
        title: String,
        html: String = "",
        pending: Bool = false,
        error: String? = nil
    ) {
        self.id = id
        self.title = title
        self.html = html
        self.pending = pending
        self.error = error
    }
}

public protocol TagletStateStoring: AnyObject {
    func loadState(widgetID: String) -> String?
    @discardableResult
    func saveState(widgetID: String, json: String) -> Bool
    func isSubmitted(widgetID: String) -> Bool
    func markSubmitted(widgetID: String, label: String?)
    func submittedLabel(widgetID: String) -> String?
}

public extension TagletStateStoring {
    func submittedLabel(widgetID: String) -> String? { nil }
}

public final class InMemoryTagletStateStore: TagletStateStoring {
    public static let maxStateBytes = 4096
    private var states: [String: String] = [:]
    private var submitted: Set<String> = []
    private var labels: [String: String] = [:]

    public init() {}

    public func loadState(widgetID: String) -> String? { states[widgetID] }

    @discardableResult
    public func saveState(widgetID: String, json: String) -> Bool {
        guard !widgetID.isEmpty, json.utf8.count <= Self.maxStateBytes,
              let data = json.data(using: .utf8),
              (try? JSONSerialization.jsonObject(with: data)) != nil else {
            return false
        }
        states[widgetID] = json
        return true
    }

    public func isSubmitted(widgetID: String) -> Bool { submitted.contains(widgetID) }

    public func markSubmitted(widgetID: String, label: String?) {
        submitted.insert(widgetID)
        if let label, !label.isEmpty { labels[widgetID] = label }
    }

    public func submittedLabel(widgetID: String) -> String? { labels[widgetID] }
}

public enum TagletBridgeMessage: Equatable, Sendable {
    case ready
    case resize(Double)
    case saveState(String)
    case reportError(String)
    case sendPrompt(text: String, detail: String)
    case sendImage(dataURL: String, caption: String, detail: String)
    case copyText(String)
    case callAction(name: String, payloadJSON: String)

    public static func parse(body: Any) -> TagletBridgeMessage? {
        guard let dict = body as? [String: Any],
              (dict["tl"] as? Int) == 1 else {
            return nil
        }

        if let type = dict["type"] as? String {
            switch type {
            case "ready":
                return .ready
            case "resize":
                if let h = dict["height"] as? Double {
                    return .resize(min(max(h, 80), 1200))
                }
                if let h = dict["height"] as? Int {
                    return .resize(min(max(Double(h), 80), 1200))
                }
                return nil
            case "saveState":
                if let json = dict["state"] as? String {
                    return .saveState(json)
                }
                return nil
            case "error":
                let message = String((dict["message"] as? String ?? "Widget runtime error").prefix(240))
                return .reportError(message)
            default:
                break
            }
        }

        guard let action = dict["action"] as? String else { return nil }
        switch action {
        case "sendPrompt":
            let text = ((dict["text"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard !text.isEmpty else { return nil }
            let detail: String
            if let d = dict["detail"] as? String {
                detail = String(d.prefix(4000))
            } else if let obj = dict["detail"], JSONSerialization.isValidJSONObject(obj),
                      let data = try? JSONSerialization.data(withJSONObject: obj),
                      let str = String(data: data, encoding: .utf8) {
                detail = String(str.prefix(4000))
            } else {
                detail = ""
            }
            return .sendPrompt(text: String(text.prefix(500)), detail: detail)
        case "sendImage":
            guard let dataURL = dict["dataUrl"] as? String,
                  dataURL.hasPrefix("data:image/"),
                  dataURL.utf8.count <= 6 * 1024 * 1024 else {
                return nil
            }
            let caption = String(((dict["caption"] as? String) ?? "").prefix(500))
            let detail = String(((dict["detail"] as? String) ?? "").prefix(4000))
            return .sendImage(dataURL: dataURL, caption: caption, detail: detail)
        case "copyText":
            let text = ((dict["text"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard !text.isEmpty else { return nil }
            return .copyText(String(text.prefix(4000)))
        case "callAction":
            let name = ((dict["name"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard !name.isEmpty, name.count <= 64 else { return nil }
            var payloadJSON = "{}"
            if let payload = dict["payload"], JSONSerialization.isValidJSONObject(payload),
               let data = try? JSONSerialization.data(withJSONObject: payload),
               let str = String(data: data, encoding: .utf8) {
                payloadJSON = String(str.prefix(4000))
            }
            return .callAction(name: name, payloadJSON: payloadJSON)
        default:
            return nil
        }
    }
}

public enum TagletWidgetDocumentBuilder {
    public static func csp(allowedImageSources: [String] = []) -> String {
        let img = ["data:", "blob:"] + TagletWidgetPolicy.validatedImageSources(allowedImageSources)
        return "default-src data: blob:; script-src 'unsafe-inline' 'unsafe-eval' data: blob:; style-src 'unsafe-inline' data: blob:; img-src \(img.joined(separator: " ")); font-src data: blob:; media-src data: blob:; connect-src 'none'; frame-src 'none'; child-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
    }

    public static func themeCSS(dark: Bool = false) -> String {
        let vars = dark
            ? "--tl-bg:#18181A;--tl-card:#222224;--tl-ink:#ECEAE6;--tl-muted:#9B9A97;--tl-accent:#D6D3CE;--tl-line:rgba(255,255,255,0.11);--tl-soft:#2C2C2F;--tl-tint-1:rgba(136,166,198,0.15);--tl-tint-2:rgba(138,176,132,0.15);--tl-tint-3:rgba(214,178,120,0.15);--tl-tint-4:rgba(214,148,140,0.15);--tl-tint-5:rgba(176,154,196,0.15);color-scheme:dark;"
            : "--tl-bg:#F8F7F4;--tl-card:#FFFFFF;--tl-ink:#262523;--tl-muted:#73716C;--tl-accent:#4A4845;--tl-line:#E8E6E1;--tl-soft:#F1F0EC;--tl-tint-1:#EAF0FA;--tl-tint-2:#EAF3EE;--tl-tint-3:#FAF4E8;--tl-tint-4:#F7EAEC;--tl-tint-5:#F1EFF7;color-scheme:light;"
        return """
        <style id="tl-theme">
        :root{\(vars)}
        *{box-sizing:border-box;-webkit-tap-highlight-color:transparent;}
        html,body{margin:0;padding:0;background:transparent;color:var(--tl-ink);font-family:system-ui,-apple-system,BlinkMacSystemFont,sans-serif;font-size:15px;line-height:1.65;overflow-x:hidden;}
        body{padding:10px 16px 16px;}
        :where(button){-webkit-appearance:none;appearance:none;border:1px solid var(--tl-line);border-radius:12px;padding:8px 14px;font-size:14px;font-weight:500;background:var(--tl-soft);color:var(--tl-ink);}
        .tl-btn{display:inline-flex;align-items:center;justify-content:center;width:100%;border:0;border-radius:13px;padding:11px 14px;font-size:14px;font-weight:500;background:var(--tl-ink);color:var(--tl-card);margin-top:10px;}
        .tl-card{background:var(--tl-card);border:1px solid var(--tl-line);border-radius:14px;padding:12px 14px;}
        .tl-chip{display:inline-flex;align-items:center;border:1px solid var(--tl-line);border-radius:999px;padding:5px 11px;font-size:12.5px;background:var(--tl-soft);color:var(--tl-ink);}
        .tl-chip.active{background:var(--tl-accent);border-color:var(--tl-accent);color:var(--tl-card);}
        .tl-stack{display:flex;flex-direction:column;gap:8px;}
        .tl-row{display:flex;align-items:center;gap:8px;}
        .tl-grid-2{display:grid;gap:8px;grid-template-columns:repeat(2,minmax(0,1fr));}
        .tl-muted{font-size:13px;color:var(--tl-muted);}
        .tl-submitted button,.tl-submitted input,.tl-submitted select,.tl-submitted textarea{pointer-events:none;opacity:.7;}
        </style>
        """
    }

    private static func jsStringLiteral(_ value: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [value]),
              let raw = String(data: data, encoding: .utf8),
              raw.count >= 2 else {
            return "\"\""
        }
        return String(raw.dropFirst().dropLast())
            .replacingOccurrences(of: "</", with: "<\\/")
    }

    public static func bridgeScript(
        widgetID: String,
        stateJSON: String? = nil,
        submitted: Bool = false,
        selectedLabel: String? = nil,
        bridgeAlias: String = ""
    ) -> String {
        let safeID = jsStringLiteral(widgetID)
        let safeState = stateJSON.map(jsStringLiteral) ?? "null"
        let safeLabel = selectedLabel.map(jsStringLiteral) ?? "null"
        let aliasLine = bridgeAlias.isEmpty
            ? ""
            : "window[\(jsStringLiteral(bridgeAlias))]=api;"
        return """
        <script id="tl-bridge">
        (function(){
          var WID=\(safeID);
          var _state=null;
          try{var raw=\(safeState);if(raw) _state=JSON.parse(raw);}catch(e){}
          var _submitted=\(submitted ? "true" : "false");
          var _selectedLabel=\(safeLabel);
          function post(msg){
            try{
              var payload=Object.assign({tl:1,widget_id:WID},msg);
              if(window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.taglet){
                window.webkit.messageHandlers.taglet.postMessage(payload);
              }
            }catch(e){}
          }
          function measure(){
            try{
              var h=Math.max(document.documentElement.scrollHeight||0,document.body?document.body.scrollHeight:0);
              if(h>0) post({type:"resize",height:h});
            }catch(e){}
          }
          window.addEventListener("error",function(ev){
            post({type:"error",message:String((ev&&ev.message)||"Script error").slice(0,240)});
          });
          window.addEventListener("unhandledrejection",function(ev){
            var reason=ev&&ev.reason;
            post({type:"error",message:String((reason&&reason.message)||reason||"Unhandled rejection").slice(0,240)});
          });
          document.addEventListener("click",function(ev){
            var a=ev.target&&ev.target.closest?ev.target.closest("a[href]"):null;
            if(!a) return;
            var href=a.getAttribute("href")||"";
            if(!href.startsWith("#")){ev.preventDefault();}
          },true);
          window.open=function(){return null;};
          function utf8Bytes(str){
            try{return new TextEncoder().encode(str).length;}catch(e){return unescape(encodeURIComponent(str)).length;}
          }
          function persistState(next){
            _state=next;
            try{
              var serialized=JSON.stringify(next);
              if(serialized&&utf8Bytes(serialized)<=4096) post({type:"saveState",state:serialized});
            }catch(e){}
          }
          var api={
            getState:function(){return _state;},
            saveState:function(next){persistState(next);},
            setState:function(patch){
              var base=_state&&typeof _state==="object"&&!Array.isArray(_state)?_state:{};
              var next=patch&&typeof patch==="object"&&!Array.isArray(patch)?Object.assign({},base,patch):patch;
              persistState(next);
            },
            isSubmitted:function(){return _submitted;},
            getSelectedLabel:function(){return _selectedLabel;},
            sendPrompt:function(text,detail){
              if(_submitted) return;
              _submitted=true;
              _selectedLabel=String(text||"");
              if(document.body) document.body.classList.add("tl-submitted");
              post({action:"sendPrompt",text:String(text||""),detail:detail==null?"":detail});
            },
            sendImage:function(dataUrl,caption,detail){post({action:"sendImage",dataUrl:String(dataUrl||""),caption:String(caption||""),detail:String(detail||"")});},
            copyText:function(text){post({action:"copyText",text:String(text||"")});},
            callAction:function(name,payload){post({action:"callAction",name:String(name||""),payload:payload||{}});},
            resize:measure
          };
          window.Taglet=api;
          \(aliasLine)
          function boot(){
            if(_submitted&&document.body) document.body.classList.add("tl-submitted");
            post({type:"ready"});
            measure();
            if(typeof ResizeObserver!=="undefined"&&document.body){
              try{new ResizeObserver(measure).observe(document.body);}catch(e){}
            }
          }
          if(document.readyState==="loading"){document.addEventListener("DOMContentLoaded",boot);}else{boot();}
        })();
        </script>
        """
    }

    public static func buildDocument(
        html: String,
        widgetID: String,
        dark: Bool = false,
        allowedImageSources: [String] = [],
        stateJSON: String? = nil,
        submitted: Bool = false,
        selectedLabel: String? = nil,
        bridgeAlias: String = ""
    ) -> String {
        let head = """
        <meta http-equiv="Content-Security-Policy" content="\(csp(allowedImageSources: allowedImageSources))">
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
        \(themeCSS(dark: dark))
        \(bridgeScript(widgetID: widgetID, stateJSON: stateJSON, submitted: submitted, selectedLabel: selectedLabel, bridgeAlias: bridgeAlias))
        """
        return "<!doctype html>\(head)\(html)"
    }

    public static func fallbackSummary(from html: String, maxChars: Int = 180) -> String {
        var text = html
        let patterns = [
            "(?is)<script\\b[^>]*>.*?</script\\s*>",
            "(?is)<style\\b[^>]*>.*?</style\\s*>",
            "(?is)<svg\\b[^>]*>.*?</svg\\s*>",
            "<[^>]+>",
        ]
        for pattern in patterns {
            text = text.replacingOccurrences(of: pattern, with: " ", options: .regularExpression)
        }
        // Decode entities with &amp; LAST to avoid double-unescaping (&amp;lt; -> &lt;).
        text = text
            .replacingOccurrences(of: "&nbsp;", with: " ")
            .replacingOccurrences(of: "&lt;", with: "<")
            .replacingOccurrences(of: "&gt;", with: ">")
            .replacingOccurrences(of: "&quot;", with: "\"")
            .replacingOccurrences(of: "&#39;", with: "'")
            .replacingOccurrences(of: "&amp;", with: "&")
        text = text.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count > maxChars else { return text }
        return String(text.prefix(maxChars)).trimmingCharacters(in: .whitespaces) + "…"
    }
}

/// Isolation rules for widget web views, kept free of WebKit so they can be
/// unit-tested. `TagletUI` applies them: navigation is limited to the initial
/// `about:blank` document, bridge messages are accepted only from that main
/// frame, network requests are blocked by a content rule list, and actions
/// that reach the host need a recent real tap.
public enum TagletWidgetPolicy {
    /// How long a tap or click authorizes one host-impacting bridge action.
    public static let gestureWindow: TimeInterval = 1.5

    /// Image sources accepted into the CSP and the content rules: only
    /// `http(s)://` sources with no whitespace, quotes, `;` or backslash.
    public static func validatedImageSources(_ sources: [String]) -> [String] {
        sources.compactMap { raw in
            let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            guard trimmed.range(
                of: #"^https?://[^\s;"'\\]+$"#,
                options: [.regularExpression, .caseInsensitive]
            ) != nil else { return nil }
            return trimmed
        }
    }

    /// The widget document is loaded with `loadHTMLString(_:baseURL: nil)`, so
    /// the only page it may show is `about:blank` in the main frame: the
    /// initial load, then same-document fragment jumps. Everything else,
    /// including script-driven `location` changes, is cancelled.
    public static func allowsNavigation(url: URL?, isMainFrame: Bool, isInitialLoad: Bool) -> Bool {
        guard isMainFrame, let url else { return false }
        let (base, fragment) = splitFragment(url.absoluteString)
        guard base == "about:blank" else { return false }
        return isInitialLoad ? fragment == nil : fragment != nil
    }

    /// Bridge messages count only from the widget document itself.
    public static func acceptsMessage(isMainFrame: Bool, frameURL: URL?) -> Bool {
        guard isMainFrame else { return false }
        guard let frameURL else { return true }
        return splitFragment(frameURL.absoluteString).base == "about:blank"
    }

    /// Messages that act for the user and so need a recent real tap or click.
    public static func requiresUserGesture(_ message: TagletBridgeMessage) -> Bool {
        switch message {
        case .sendPrompt, .sendImage, .copyText, .callAction:
            return true
        case .ready, .resize, .saveState, .reportError:
            return false
        }
    }

    /// `WKContentRuleList` JSON: block every request except `data:`, `blob:`,
    /// `about:` and images from the validated `allowedImageSources`.
    public static func networkBlockingRules(allowedImageSources: [String] = []) -> String {
        var rules: [[String: Any]] = [
            ["trigger": ["url-filter": ".*"], "action": ["type": "block"]],
            ["trigger": ["url-filter": "^data:"], "action": ["type": "ignore-previous-rules"]],
            ["trigger": ["url-filter": "^blob:"], "action": ["type": "ignore-previous-rules"]],
            ["trigger": ["url-filter": "^about:"], "action": ["type": "ignore-previous-rules"]],
        ]
        for filter in validatedImageSources(allowedImageSources).flatMap(imageURLFilters) {
            rules.append([
                "trigger": ["url-filter": filter, "resource-type": ["image"]],
                "action": ["type": "ignore-previous-rules"],
            ])
        }
        guard let data = try? JSONSerialization.data(withJSONObject: rules, options: [.sortedKeys, .withoutEscapingSlashes]),
              let json = String(data: data, encoding: .utf8) else {
            // Fail closed: without the image exceptions, everything stays blocked.
            return #"[{"action":{"type":"block"},"trigger":{"url-filter":".*"}}]"#
        }
        return json
    }

    /// Stable identifier for a compiled rule list (64-bit FNV-1a of the JSON).
    public static func ruleListIdentifier(for rulesJSON: String) -> String {
        var hash: UInt64 = 0xCBF2_9CE4_8422_2325
        for byte in rulesJSON.utf8 {
            hash ^= UInt64(byte)
            hash = hash &* 0x0000_0100_0000_01B3
        }
        return "taglet-widget-" + String(hash, radix: 16)
    }

    /// Mirrors CSP source matching closely enough for an extra layer: a bare
    /// origin allows any path on it, a path ending in `/` is a prefix, any
    /// other path is one exact resource. `*` becomes a wildcard.
    static func imageURLFilters(_ source: String) -> [String] {
        let schemeEnd = source.range(of: "://")!.upperBound
        let afterScheme = source[schemeEnd...]
        let pattern = escapeRegex(source).replacingOccurrences(of: "\\*", with: ".*")
        if !afterScheme.contains("/") {
            return ["^\(pattern)/"]
        }
        if source.hasSuffix("/") {
            return ["^\(pattern)"]
        }
        return ["^\(pattern)$", "^\(pattern)\\?"]
    }

    private static func escapeRegex(_ literal: String) -> String {
        let specials = Set(#"\.+*?^$()[]{}|"#.unicodeScalars)
        var result = ""
        for scalar in literal.unicodeScalars {
            if specials.contains(scalar) { result.append("\\") }
            result.unicodeScalars.append(scalar)
        }
        return result
    }

    private static func splitFragment(_ string: String) -> (base: String, fragment: String?) {
        guard let hash = string.firstIndex(of: "#") else { return (string, nil) }
        return (String(string[..<hash]), String(string[string.index(after: hash)...]))
    }
}

/// One real tap or click authorizes one host-impacting bridge action within
/// `TagletWidgetPolicy.gestureWindow`. Without this, a widget could call
/// `sendPrompt` or `callAction` on load and act in the user's name.
public struct TagletGestureGate: Sendable {
    public private(set) var lastInteraction: Date?
    public let window: TimeInterval

    public init(window: TimeInterval = TagletWidgetPolicy.gestureWindow) {
        self.window = window
    }

    public mutating func recordInteraction(at date: Date = Date()) {
        lastInteraction = date
    }

    /// True if a tap happened within the window; the tap is then used up.
    public mutating func consume(at now: Date = Date()) -> Bool {
        guard let last = lastInteraction else { return false }
        let elapsed = now.timeIntervalSince(last)
        guard elapsed >= 0, elapsed <= window else { return false }
        lastInteraction = nil
        return true
    }
}
