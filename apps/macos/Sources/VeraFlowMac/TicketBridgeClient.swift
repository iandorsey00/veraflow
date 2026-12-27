import Darwin
import Foundation

struct TicketBridgeBinding: Codable, Equatable, Sendable {
    static let fixtureTarget = "fixture-native-ticket-v1"

    let caseID: String
    let detailID: String
    let requestID: String
    let targetID: String
    let serial: String
    let issuedAt: UInt64

    private enum CodingKeys: String, CodingKey {
        case caseID = "caseId", detailID = "detailId", requestID = "requestId", targetID = "targetId", serial, issuedAt
    }
}

struct TicketBridgeDraft: Codable, Equatable, Sendable {
    let format: String
    let version: Int
    let binding: TicketBridgeBinding
    let fields: [String: String]

    init(binding: TicketBridgeBinding, fields: [String: String]) {
        self.format = "veraflow-ticket-draft"
        self.version = 1
        self.binding = binding
        self.fields = fields
    }
}

struct TicketBridgeObservation: Codable, Equatable, Sendable {
    let format: String
    let version: Int
    let binding: TicketBridgeBinding
    let operationID: String
    let observedAt: UInt64
    let salesModel: String
    let source: String

    private enum CodingKeys: String, CodingKey {
        case format, version, binding, operationID = "operationId", observedAt, salesModel, source
    }
}

struct TicketBridgeView: Codable, Equatable, Sendable {
    let paired: Bool
    let connected: Bool
    let requestID: String?
    let observation: TicketBridgeObservation?
    let status: String
    var lookup: ManagedTicketLookupRequest? = nil
    var linkedReadback: ManagedExistingTicketReadback? = nil
    var lookupTabReady: Bool? = nil

    private enum CodingKeys: String, CodingKey {
        case paired, connected, requestID = "requestId", observation, status, lookup, linkedReadback, lookupTabReady
    }
}

protocol TicketBridgeTransport: Sendable {
    func status() async throws -> TicketBridgeView
    func pair() async throws -> String
    func publish(_ draft: TicketBridgeDraft) async throws
    func revoke(_ requestID: String) async throws
    func unpair() async throws
    func publishLookup(_ lookup: ManagedTicketLookupRequest) async throws
}

extension TicketBridgeTransport {
    func publishLookup(_ lookup: ManagedTicketLookupRequest) async throws { throw TicketBridgeError.unavailable }
}

enum TicketBridgeError: LocalizedError, Equatable {
    case unavailable
    case disconnected
    case busy
    case invalidExchange

    fileprivate init(status: String) {
        switch status {
        case "ticketBridgeDisconnected": self = .disconnected
        case "ticketBridgeBusy": self = .busy
        case "invalidTicketExchange": self = .invalidExchange
        default: self = .unavailable
        }
    }

    var errorDescription: String? {
        switch self {
        case .unavailable: String(localized: "The Chrome ticket bridge is unavailable.")
        case .disconnected: String(localized: "Connect the fictional ticket in the Chrome side panel first.")
        case .busy: String(localized: "Chrome is still applying the current draft.")
        case .invalidExchange: String(localized: "VeraFlow could not validate the ticket exchange.")
        }
    }
}

actor TicketBridgeClient: TicketBridgeTransport {
    private struct Command: Encodable {
        let type: String
        var draft: TicketBridgeDraft?
        var requestId: String?
        var lookup: ManagedTicketLookupRequest?
    }

    private struct Request: Encodable {
        let version = 1
        let seq: UInt32
        let command: Command
    }

    private struct Reply: Decodable {
        let version: Int
        let seq: UInt32
        let status: String
        let view: TicketBridgeView?
        let code: String?
    }

    private let executableURL: URL
    private let credentialDirectory: URL
    private var connection: Connection?
    private var sequence: UInt32 = 0

    init(executableURL: URL, credentialDirectory: URL) {
        self.executableURL = executableURL
        self.credentialDirectory = credentialDirectory
    }

    static func bundled() -> TicketBridgeClient? {
        guard let executable = Bundle.main.executableURL?.deletingLastPathComponent()
            .appendingPathComponent("veraflow-ticket-broker"),
            FileManager.default.isExecutableFile(atPath: executable.path),
            let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
        else { return nil }
        let credentials = support.appendingPathComponent("com.veraflow.swift-preview/ticket-bridge", isDirectory: true)
        return TicketBridgeClient(executableURL: executable, credentialDirectory: credentials)
    }

    func status() async throws -> TicketBridgeView {
        guard let view = try request(Command(type: "status")).view else { throw TicketBridgeError.unavailable }
        return view
    }

    func pair() async throws -> String {
        guard let code = try request(Command(type: "pair")).code else { throw TicketBridgeError.unavailable }
        return code
    }

    func publish(_ draft: TicketBridgeDraft) async throws {
        _ = try request(Command(type: "publish", draft: draft))
    }

    func publishLookup(_ lookup: ManagedTicketLookupRequest) async throws {
        _ = try request(Command(type: "publishLookup", lookup: lookup))
    }

    func revoke(_ requestID: String) async throws {
        _ = try request(Command(type: "revoke", requestId: requestID))
    }

    func unpair() async throws {
        _ = try request(Command(type: "unpair"))
    }

    func shutdown() {
        connection = nil
    }

    private func request(_ command: Command) throws -> Reply {
        sequence &+= 1
        let body = try JSONEncoder().encode(Request(seq: sequence, command: command))
        let reply: Reply
        do {
            if connection == nil {
                connection = try Connection(executableURL: executableURL, credentialDirectory: credentialDirectory)
            }
            guard let connection else { throw TicketBridgeError.unavailable }
            let response = try connection.exchange(body)
            reply = try JSONDecoder().decode(Reply.self, from: response)
            guard reply.version == 1 && reply.seq == sequence else { throw TicketBridgeError.unavailable }
        } catch {
            connection = nil
            throw TicketBridgeError.unavailable
        }
        guard reply.status == "ok" else { throw TicketBridgeError(status: reply.status) }
        return reply
    }
}

private final class Connection {
    private static let frameLimit = 192 * 1024
    private let process: Process
    private let input: FileHandle
    private let output: FileHandle

    init(executableURL: URL, credentialDirectory: URL) throws {
        let commands = Pipe()
        let replies = Pipe()
        input = commands.fileHandleForWriting
        output = replies.fileHandleForReading
        process = Process()
        process.executableURL = executableURL
        process.arguments = [credentialDirectory.path]
        process.standardInput = commands
        process.standardOutput = replies
        process.standardError = FileHandle.nullDevice
        guard fcntl(input.fileDescriptor, F_SETNOSIGPIPE, 1) == 0,
            fcntl(input.fileDescriptor, F_SETFL, O_NONBLOCK) == 0,
            fcntl(output.fileDescriptor, F_SETFL, O_NONBLOCK) == 0
        else { throw TicketBridgeError.unavailable }
        try process.run()
    }

    deinit {
        // Closing the input pipe ends the broker request loop and withdraws its in-memory offer.
        try? input.close()
        try? output.close()
    }

    func exchange(_ body: Data) throws -> Data {
        guard !body.isEmpty && body.count <= Self.frameLimit else { throw TicketBridgeError.invalidExchange }
        let length = UInt32(body.count)
        var frame = Data((0..<4).map { UInt8(truncatingIfNeeded: length >> ($0 * 8)) })
        frame.append(body)
        let deadline = ProcessInfo.processInfo.systemUptime + 2

        try frame.withUnsafeBytes { (bytes: UnsafeRawBufferPointer) in
            guard let base = bytes.baseAddress else { throw TicketBridgeError.unavailable }
            var sent = 0
            while sent < bytes.count {
                try Self.wait(for: POLLOUT, on: input.fileDescriptor, until: deadline)
                let amount = Darwin.write(input.fileDescriptor, base.advanced(by: sent), bytes.count - sent)
                if amount < 0 && (errno == EINTR || errno == EAGAIN) { continue }
                guard amount > 0 else { throw TicketBridgeError.unavailable }
                sent += amount
            }
        }

        let header = try read(4, until: deadline)
        let count = header.enumerated().reduce(0) { $0 | (Int($1.element) << ($1.offset * 8)) }
        guard count > 0 && count <= Self.frameLimit else { throw TicketBridgeError.unavailable }
        return try read(count, until: deadline)
    }

    private func read(_ count: Int, until deadline: TimeInterval) throws -> Data {
        var data = Data(count: count)
        try data.withUnsafeMutableBytes { (bytes: UnsafeMutableRawBufferPointer) in
            guard let base = bytes.baseAddress else { throw TicketBridgeError.unavailable }
            var received = 0
            while received < count {
                try Self.wait(for: POLLIN, on: output.fileDescriptor, until: deadline)
                let amount = Darwin.read(output.fileDescriptor, base.advanced(by: received), count - received)
                if amount < 0 && (errno == EINTR || errno == EAGAIN) { continue }
                guard amount > 0 else { throw TicketBridgeError.unavailable }
                received += amount
            }
        }
        return data
    }

    private static func wait(for events: Int32, on descriptor: Int32, until deadline: TimeInterval) throws {
        while true {
            let remaining = deadline - ProcessInfo.processInfo.systemUptime
            guard remaining > 0 else { throw TicketBridgeError.unavailable }
            var fd = pollfd(fd: descriptor, events: Int16(events), revents: 0)
            let result = poll(&fd, 1, max(1, Int32(remaining * 1000)))
            if result < 0 && errno == EINTR { continue }
            guard result > 0 && fd.revents & Int16(POLLERR | POLLNVAL) == 0 else {
                throw TicketBridgeError.unavailable
            }
            if fd.revents & Int16(events | POLLHUP) != 0 { return }
        }
    }
}
