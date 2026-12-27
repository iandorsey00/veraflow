import Foundation

struct ManagedPendingTicket: Codable, Equatable {
    let accessNumber: String?
    let submitted: Bool
}

struct ManagedTicketLookupRequest: Codable, Equatable, Sendable {
    let requestId: String
    let caseId: String
    let targetId: String
    let issuedAt: UInt64
    let ticketNumber: String?
    let pathId: String?
    var reuseTab: Bool? = nil
}

struct ManagedExistingTicketReadback: Codable, Equatable, Identifiable, Sendable {
    struct Creation: Codable, Equatable, Sendable {
        struct Notice: Codable, Equatable, Sendable {
            let ticketNumber: String
            let observedAt: UInt64
        }

        struct ListMatch: Codable, Equatable, Sendable {
            let ticketNumber: String
            let pathId: String
            let observedAt: UInt64
        }

        let binding: TicketBridgeBinding
        let operationId: String
        let notice: Notice
        let list: ListMatch
    }

    struct Lookup: Codable, Equatable, Sendable {
        let request: ManagedTicketLookupRequest
        let list: Creation.ListMatch?
    }

    struct Detail: Codable, Equatable, Identifiable, Sendable {
        let serial: String
        let salesModel: String?
        let status: String

        var id: String { serial }
    }

    let format: String
    let version: Int
    let observationId: String
    let observedAt: UInt64
    let targetId: String
    let pathId: String
    let ticketNumber: String
    let status: String
    let assignee: String
    let details: [Detail]
    let creation: Creation?
    let lookup: Lookup?

    var id: String { observationId }
}

struct ManagedExistingTicketLink: Codable, Equatable {
    struct DetailID: Codable, Equatable {
        let serial: String
        let id: String
    }

    let readback: ManagedExistingTicketReadback
    let detailIds: [DetailID]

    var claimKeys: [String] {
        let target = readback.targetId
        return [
            "\(target)/path/\(readback.pathId)",
            "\(target)/number/\(readback.ticketNumber)",
            "\(target)/observation/\(readback.observationId)",
        ]
    }
}

enum ManagedExistingTicketBrowser {
    static let fixtureListURL = URL(string: "http://127.0.0.1:4176/ticket-list.html")!

    private struct ReviewSettings: Decodable {
        let workspace: String
    }

    static func open(_ url: URL) throws {
        let home = FileManager.default.homeDirectoryForCurrentUser
        let settings = home.appendingPathComponent("Library/Application Support/VeraFlow Review/workspace.json")
        let profile: URL
        do {
            let configuration = try JSONDecoder().decode(ReviewSettings.self, from: Data(contentsOf: settings))
            guard configuration.workspace.hasPrefix("/") else { throw FormError.invalidReply }
            profile = URL(fileURLWithPath: configuration.workspace, isDirectory: true)
                .appendingPathComponent("Work/chrome-native-swift-review", isDirectory: true)
            guard try profile.resourceValues(forKeys: [.isDirectoryKey]).isDirectory == true else {
                throw FormError.invalidReply
            }
        } catch {
            throw FormError.message(String(localized: "Start VeraFlow Review to open this ticket in its isolated Chrome profile."))
        }
        let chromePath = "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
        let choices = [URL(fileURLWithPath: "/" + chromePath), home.appendingPathComponent(chromePath)]
        guard let chrome = choices.first(where: { FileManager.default.isExecutableFile(atPath: $0.path) }) else {
            throw FormError.message(String(localized: "Google Chrome could not be found."))
        }
        let process = Process()
        process.executableURL = chrome
        process.arguments = [
            "--user-data-dir=\(profile.path)", "--no-first-run", "--no-default-browser-check", "--disable-sync",
            "--disable-background-networking", "--disable-background-mode", url.absoluteString,
        ]
        try process.run()
    }
}
