import Foundation
import JavaScriptCore

enum FormError: LocalizedError {
    case engineUnavailable
    case invalidReply
    case unsupportedFile
    case unreadableFile
    case copyFailed
    case saveFailed
    case message(String)

    var errorDescription: String? {
        switch self {
        case .engineUnavailable: return String(localized: "The bundled VeraFlow engine could not be loaded.")
        case .invalidReply: return String(localized: "VeraFlow could not read the engine response.")
        case .unsupportedFile: return String(localized: "Choose a .vf or .veraflow form.")
        case .unreadableFile: return String(localized: "Choose a UTF-8 form under 4 MiB.")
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

        context.evaluateScript(engine, withSourceURL: url)
        guard context.exception == nil,
              let module = context.objectForKeyedSubscript("VeraFlowNative"),
              let bridge = module.invokeMethod("createBridge", withArguments: [chinese]),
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
