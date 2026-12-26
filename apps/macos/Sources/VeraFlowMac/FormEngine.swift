import CryptoKit
import Foundation
import JavaScriptCore

enum FormError: LocalizedError {
    case engineUnavailable
    case invalidReply
    case unsupportedFile
    case unreadableFile
    case unsupportedAppFile
    case unreadableAppFile
    case unsupportedDesktopLibrary
    case unreadableDesktopLibrary
    case desktopImportLocation
    case desktopImportExists
    case desktopImportMissing
    case desktopImportBusy
    case desktopImportChanged
    case copyFailed
    case saveFailed
    case message(String)

    var errorDescription: String? {
        switch self {
        case .engineUnavailable: return String(localized: "The bundled VeraFlow engine could not be loaded.")
        case .invalidReply: return String(localized: "VeraFlow could not read the engine response.")
        case .unsupportedFile: return String(localized: "Choose a .vft, .vf, or .veraflow form.")
        case .unreadableFile: return String(localized: "Choose a UTF-8 form under 4 MiB.")
        case .unsupportedAppFile: return String(localized: "Choose a VeraFlow App or App Record JSON file.")
        case .unreadableAppFile: return String(localized: "Choose a UTF-8 JSON file up to 4 MiB.")
        case .unsupportedDesktopLibrary: return String(localized: "Choose a VeraFlow Desktop library JSON file.")
        case .unreadableDesktopLibrary: return String(localized: "Choose a UTF-8 Desktop library JSON file up to 16 MiB.")
        case .desktopImportLocation: return String(localized: "VeraFlow could not access its Desktop import file.")
        case .desktopImportExists: return String(localized: "A Desktop import already exists. Roll it back before importing again.")
        case .desktopImportMissing: return String(localized: "There is no Desktop import.")
        case .desktopImportBusy: return String(localized: "VeraFlow is changing the Desktop import. Try again.")
        case .desktopImportChanged: return String(localized: "The Desktop import changed. Review it again before rolling back.")
        case .copyFailed: return String(localized: "The clipboard could not be updated.")
        case .saveFailed: return String(localized: "Choose a new filename at a location you can write to.")
        case let .message(text): return text
        }
    }
}

@MainActor
final class FormEngine {
    private let context: JSContext
    private let bridge: JSValue

    init(
        engineURL: URL? = Bundle.main.url(forResource: "VeraFlowNative", withExtension: "js"),
        chinese: Bool = Bundle.main.preferredLocalizations.first == "zh-Hans"
    ) throws {
        guard let url = engineURL,
              let engine = try? String(contentsOf: url, encoding: .utf8),
              let context = JSContext() else { throw FormError.engineUnavailable }

        let utf8Length: @convention(block) (String) -> Int = { $0.utf8.count }
        let digest: @convention(block) (String) -> String = { text in
            SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined()
        }
        let randomUUID: @convention(block) () -> String = { UUID().uuidString.lowercased() }
        context.setObject(utf8Length, forKeyedSubscript: "veraFlowUTF8Length" as NSString)
        context.setObject(digest, forKeyedSubscript: "veraFlowSHA256" as NSString)
        context.setObject(randomUUID, forKeyedSubscript: "veraFlowRandomUUID" as NSString)
        // The bundled synchronous App Record path needs only the UTF-8 byte count.
        context.evaluateScript("""
            if (typeof globalThis.TextEncoder === "undefined") {
                const utf8Length = globalThis.veraFlowUTF8Length;
                globalThis.TextEncoder = class {
                    encode(text) { return { length: utf8Length(String(text)) }; }
                };
            }
            """)
        guard context.exception == nil else { throw FormError.engineUnavailable }
        context.evaluateScript(engine, withSourceURL: url)
        guard context.exception == nil,
              let module = context.objectForKeyedSubscript("VeraFlowNative"),
              let nativeDigest = context.objectForKeyedSubscript("veraFlowSHA256"),
              let nativeRandomUUID = context.objectForKeyedSubscript("veraFlowRandomUUID"),
              let bridge = module.invokeMethod(
                "createBridge", withArguments: [chinese, nativeDigest, nativeRandomUUID]
              ),
              context.exception == nil, !bridge.isUndefined else {
            throw FormError.engineUnavailable
        }
        self.context = context
        self.bridge = bridge
    }

    func request(_ action: String, _ parameters: [String: Any] = [:]) throws -> EngineReply {
        var payload = parameters
        payload["action"] = action
        let input = try JSONSerialization.data(withJSONObject: payload)
        context.exception = nil
        guard let json = bridge.call(withArguments: [String(decoding: input, as: UTF8.self)])?.toString(),
              context.exception == nil,
              let reply = try? JSONDecoder().decode(EngineReply.self, from: Data(json.utf8)),
              reply.version == 1 else { throw FormError.invalidReply }
        if let error = reply.error { throw FormError.message(error) }
        return reply
    }
}
