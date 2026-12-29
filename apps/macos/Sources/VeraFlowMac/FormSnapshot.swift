import Foundation

struct FormSnapshot: Decodable {
    let assistantEnabled: Bool?
    let appRecord: AppRecordBinding?
    let title: String
    let instructions: String?
    let fields: [FormField]
    let outputs: [FormChoice]
    let outputId: String?
    let outputInstructions: String?
    let requiredByAction: [String]?
    let requiredChecksByAction: [String]?
    let items: [GuidedItem]
    let step: FormStep?
}

struct AppRecordBinding: Decodable, Equatable {
    let appId: String
    let recordId: String
    let reference: String?
    let workspaceId: String
    let workspaceLabel: String
}

struct FormChoice: Codable, Equatable, Identifiable {
    let id: String
    let label: String
}

struct DesktopMigration: Decodable {
    let templates: [DesktopMigrationItem]
    let records: [DesktopMigrationItem]
    let snippets: [DesktopMigrationItem]
    let preferences: DesktopMigrationPreferences
    let skipped: Int

    private enum CodingKeys: String, CodingKey { case templates, records, snippets, preferences, skipped }

    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        templates = try values.decode([DesktopMigrationItem].self, forKey: .templates)
        records = try values.decodeIfPresent([DesktopMigrationItem].self, forKey: .records) ?? []
        snippets = try values.decodeIfPresent([DesktopMigrationItem].self, forKey: .snippets) ?? []
        preferences = try values.decodeIfPresent(DesktopMigrationPreferences.self, forKey: .preferences) ??
            DesktopMigrationPreferences()
        skipped = try values.decode(Int.self, forKey: .skipped)
    }
}

enum NativeTheme: String, CaseIterable, Decodable, Hashable {
    case system = "SYSTEM"
    case light = "LIGHT"
    case dark = "DARK"

    var label: String {
        switch self {
        case .system: return String(localized: "System")
        case .light: return String(localized: "Light")
        case .dark: return String(localized: "Dark")
        }
    }
}

struct DesktopMigrationPreferences: Decodable, Equatable {
    var theme: NativeTheme? = nil
    var hideLivePreview: Bool? = nil
}

struct DesktopMigrationItem: Decodable {
    let id: String
    let name: String
    let folder: String
}

enum DesktopMigrationItemKind: String {
    case template
    case record
}

struct FormField: Decodable, Identifiable {
    let id: String
    let label: String
    let instructions: String?
    let kind: String
    let multiline: Bool
    let optional: Bool
    let booleanDefault: String?
    let options: [FormChoice]
    let value: String?
    let status: String
    let needsValue: Bool
    let needsCheck: Bool

    var usesCheckbox: Bool {
        kind == "boolean" && !optional && booleanDefault != nil && (value == "true" || value == "false")
    }
}

struct FormStep: Decodable {
    let title: String
    let index: Int
    let count: Int
    let ready: Bool
}

struct GuidedItem: Decodable, Identifiable {
    let id: String
    let label: String
    let status: String
    let text: String?
    let boolean: Bool?
    let manual: Bool

    var copyableText: String? {
        guard !manual, status == "prepared" || status == "verified" else { return nil }
        return text
    }
}

struct PreparedOutput: Decodable {
    let id: String
    let label: String
    let sections: [PreparedSection]
    let clipboardText: String
    let textFile: OutputFile
    let iphoneFile: OutputFile?

    var hasText: Bool { sections.contains(where: \.hasText) }
}

struct PreparedSection: Decodable, Identifiable {
    let id: String
    let label: String
    let text: String

    var hasText: Bool { !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
}

struct OutputFile: Decodable {
    let text: String
    let filename: String
}

struct OutputPreview: Decodable {
    let id: String
    let notice: String?
    let sections: [OutputPreviewSection]
}

struct OutputPreviewSection: Decodable, Identifiable {
    let id: String
    let label: String
    let tokens: [OutputPreviewToken]
}

struct OutputPreviewToken: Decodable {
    let text: String
    let missing: Bool
}

struct EngineReply: Decodable {
    let assistance: AssistanceReview?
    let version: Int
    let form: FormSnapshot?
    let appWorkspaces: [FormChoice]?
    let managedApp: ManagedAppManifest?
    let migratedRecords: [String]?
    let ticketReadback: ManagedExistingTicketReadback?
    let ticketURL: URL?
    let recordTitle: String?
    let migration: DesktopMigration?
    let changed: Bool?
    let matched: Bool?
    let output: PreparedOutput?
    let outputPreview: OutputPreview?
    let content: String?
    let filename: String?
    let error: String?
}
