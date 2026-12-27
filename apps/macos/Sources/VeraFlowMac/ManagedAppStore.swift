import Combine
import Darwin
import Foundation

struct ManagedAppManifest: Codable, Equatable, Identifiable {
    let id: String
    let release: String
    let revision: String
    let experience: ManagedAppExperience
    let workspaces: [ManagedAppWorkspace]
    let recordReference: ManagedAppReferencePolicy?
}

struct ManagedAppReferencePolicy: Codable, Equatable {
    let prefix: String
    let minimumWidth: Int

    fileprivate static let maximumNumber = 9_007_199_254_740_991

    fileprivate static let namespaceAlphabet = Array("0123456789ABCDEFGHJKMNPQRSTVWXYZ")

    fileprivate static func isNamespace(_ value: String) -> Bool {
        value.utf8.count == 8 && value.allSatisfy(namespaceAlphabet.contains)
    }

    fileprivate func components(of reference: String) -> (namespace: String?, number: Int)? {
        let stem = prefix + "-"
        guard reference.hasPrefix(stem) else { return nil }
        let pieces = reference.dropFirst(stem.count).split(separator: "-", omittingEmptySubsequences: false)
        guard (1...2).contains(pieces.count), let suffix = pieces.last else { return nil }
        let namespace = pieces.count == 2 ? String(pieces[0]) : nil
        if let namespace, !Self.isNamespace(namespace) { return nil }
        let width = namespace == nil ? minimumWidth : max(6, minimumWidth)
        guard suffix.utf8.allSatisfy({ (48...57).contains($0) }),
              let number = Int(suffix), (1...Self.maximumNumber).contains(number),
              suffix.utf8.count == max(width, String(number).count) else { return nil }
        return (namespace, number)
    }
}

struct ManagedAppWorkspace: Codable, Equatable, Identifiable {
    let id: String
    let label: String
    let record: String
}

struct ManagedAppExperience: Codable, Equatable {
    let name: String
    let summary: String
    let icon: String
    let iconPNG: String?
    let home: Home
    let workspaces: [Workspace]

    struct Home: Codable, Equatable, Identifiable {
        let id: String
        let title: String
        let summary: String
        let cards: [Card]
    }

    struct Card: Codable, Equatable, Identifiable {
        enum Kind: String, Codable {
            case create
            case browse
        }

        let id: String
        let title: String
        let summary: String
        let icon: String
        let kind: Kind
        let workspace: String
    }

    struct Workspace: Codable, Equatable, Identifiable {
        let id: String
        let icon: String
        let summary: String
        let titleField: String?
        let subtitleField: String?
        let libraryDefaults: [DefaultField]?
        let ticketProfile: ManagedTicketProfile?
        let sections: [Section]
        let links: [Link]
    }

    struct DefaultField: Codable, Equatable, Identifiable {
        let id: String
        let label: String
        let options: [FormChoice]?
        let templateDefault: String?

        func accepts(_ value: String) -> Bool {
            options?.contains(where: { $0.id == value }) ?? true
        }
    }

    struct Section: Codable, Equatable, Identifiable {
        let id: String
        let title: String
        let summary: String?
        let fields: [String]
    }

    struct Link: Codable, Equatable, Identifiable {
        let id: String
        let title: String
        let icon: String
        let workspace: String
    }
}

fileprivate struct ManagedAppReferenceLedger: Codable, Equatable {
    var highWater = 0
    var claims: [String: String] = [:]
}

struct ManagedAppEntry: Codable, Equatable, Identifiable {
    let source: String
    let manifest: ManagedAppManifest
    fileprivate(set) var records: [ManagedAppRecord]
    fileprivate var referenceLedger: ManagedAppReferenceLedger?
    fileprivate(set) var recordDefaults: [String: [String: String]]? = nil

    var id: String { manifest.id }
}

struct ManagedAppRecord: Codable, Equatable, Identifiable {
    let id: String
    let workspaceID: String
    let portable: String
    let reference: String?
    let title: String
    let subtitle: String?
    let drafts: [String: String]
    let updatedAt: Date
    var ticketLink: ManagedExistingTicketLink? = nil
    var pendingTicket: ManagedPendingTicket? = nil
}

enum ManagedAppStoreError: LocalizedError, Equatable {
    case locationUnavailable
    case unreadable
    case busy
    case changed
    case missingApp
    case incompatibleUpdate
    case invalidRecord
    case duplicateRecord
    case missingRecord
    case duplicateReference
    case duplicateTicketLink
    case referenceLimit

    var errorDescription: String? {
        switch self {
        case .locationUnavailable: return String(localized: "VeraFlow could not access its managed App storage.")
        case .unreadable: return String(localized: "VeraFlow could not read its managed App storage. The file was kept for recovery.")
        case .busy: return String(localized: "VeraFlow is saving another App change. Try again.")
        case .changed: return String(localized: "This App Record changed in another VeraFlow session. Reopen it before editing.")
        case .missingApp: return String(localized: "This App is no longer installed.")
        case .incompatibleUpdate: return String(localized: "This App update cannot retain all existing App Records and Workspaces.")
        case .invalidRecord: return String(localized: "The App Record does not match the installed App and Workspace.")
        case .duplicateRecord: return String(localized: "This Record is already in the App. Open it from a Workspace list.")
        case .missingRecord: return String(localized: "The App Record could not be found.")
        case .duplicateReference: return String(localized: "This managed App already assigned that reference to a different Record.")
        case .duplicateTicketLink: return String(localized: "This ticket is already linked to another VeraFlow Record.")
        case .referenceLimit: return String(localized: "This managed App has reached its reference number limit.")
        }
    }
}

@MainActor
final class ManagedAppStore: ObservableObject {
    @Published private(set) var apps: [ManagedAppEntry] = []
    @Published private(set) var loadError: String?

    static var standardDirectory: URL? {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
            .appendingPathComponent("com.veraflow.swift-preview", isDirectory: true)
            .appendingPathComponent("managed-apps", isDirectory: true)
    }

    private struct Archive: Codable {
        let version: Int
        let apps: [ManagedAppEntry]
        var allocator: Allocator? = nil
        var generation: UUID? = nil
    }

    private struct DirectoryIdentity: Codable, Equatable {
        let volume: String
        let inode: UInt64
    }

    private struct Allocator: Codable, Equatable {
        let directory: DirectoryIdentity
        let namespace: String
        var highWater: Int
    }

    private struct Checkpoint: Codable, Equatable {
        let generation: UUID
        let archiveInode: UInt64
    }

    private struct ArchiveRead {
        let archive: Archive
        let inode: UInt64?
    }

    private struct PackageHeader: Decodable {
        let format: String
        let version: Int
        let id: String
        let release: String
    }

    private struct RecordEnvelope: Decodable {
        let format: String
        let version: Int
        let id: String
        let app: String
        let appRevision: String
        let definition: String
        let reference: String?
        let ticketLink: ManagedExistingTicketLink?
    }

    private let directory: URL?
    private var engine: FormEngine?

    init(directory: URL? = ManagedAppStore.standardDirectory, engine: FormEngine? = nil) {
        self.directory = directory
        self.engine = engine
        try? reload()
    }

    func reload() throws {
        do {
            let directory = try storageDirectory()
            apps = try readArchive(in: directory).archive.apps
            loadError = nil
        } catch {
            loadError = error.localizedDescription
            throw error
        }
    }

    @discardableResult
    func install(_ source: String) throws -> ManagedAppEntry {
        let bridge = try self.bridge()
        let manifest = try bridge.request("inspect-managed-app", ["app": source]).managedApp
        guard let manifest else { throw FormError.invalidReply }
        return try transact { apps, allocator in
            guard let index = apps.firstIndex(where: { $0.id == manifest.id }) else {
                let entry = ManagedAppEntry(
                    source: source, manifest: manifest, records: [],
                    referenceLedger: manifest.recordReference == nil ? nil : ManagedAppReferenceLedger()
                )
                apps.append(entry)
                return entry
            }
            let previous = apps[index]
            if previous.manifest.revision == manifest.revision { return previous }
            if let installedPolicy = previous.manifest.recordReference, installedPolicy != manifest.recordReference {
                throw ManagedAppStoreError.incompatibleUpdate
            }
            let update = try bridge.request("update-managed-app", [
                "previousApp": previous.source,
                "app": source,
                "records": previous.records.map(\.portable),
            ])
            guard update.managedApp == manifest,
                  let migrated = update.migratedRecords, migrated.count == previous.records.count else {
                throw FormError.invalidReply
            }
            var entry = ManagedAppEntry(
                source: source, manifest: manifest, records: [],
                referenceLedger: previous.referenceLedger ?? (manifest.recordReference == nil ? nil : ManagedAppReferenceLedger()),
                recordDefaults: previous.recordDefaults
            )
            let otherClaims = Self.claims(in: apps, excluding: manifest.id)
            for (saved, portable) in zip(previous.records, migrated) {
                guard let envelope = try? Self.recordEnvelope(portable, in: manifest, workspaceID: saved.workspaceID),
                      envelope.id == saved.id, envelope.reference == saved.reference,
                      envelope.ticketLink == saved.ticketLink else {
                    throw ManagedAppStoreError.incompatibleUpdate
                }
                var assigned = (content: portable, reference: saved.reference)
                if saved.reference == nil {
                    assigned = try reserveReference(
                        portable, envelope: envelope, workspaceID: saved.workspaceID,
                        in: &entry, allocator: &allocator, otherClaims: otherClaims
                    )
                }
                entry.records.append(ManagedAppRecord(
                    id: saved.id, workspaceID: saved.workspaceID, portable: assigned.content,
                    reference: assigned.reference,
                    title: saved.ticketLink?.readback.ticketNumber ?? (saved.reference == nil ? assigned.reference ?? saved.title : saved.title),
                    subtitle: saved.subtitle, drafts: saved.drafts, updatedAt: saved.updatedAt,
                    ticketLink: saved.ticketLink, pendingTicket: saved.pendingTicket
                ))
            }
            apps[index] = entry
            return entry
        }
    }

    func saveRecordDefaults(_ values: [String: String], appID: String, workspaceID: String) throws {
        try transact { apps, _ in
            guard let index = apps.firstIndex(where: { $0.id == appID }) else { throw ManagedAppStoreError.missingApp }
            guard let fields = apps[index].manifest.experience.workspaces.first(where: { $0.id == workspaceID })?.libraryDefaults,
                  Set(values.keys).isSubset(of: Set(fields.map(\.id))) else { throw ManagedAppStoreError.invalidRecord }
            guard values.values.allSatisfy({ $0.utf8.count <= 1024 && $0.rangeOfCharacter(from: .controlCharacters) == nil }) else {
                throw FormError.message(String(localized: "Use single-line defaults under 1,024 bytes."))
            }
            guard fields.allSatisfy({ field in values[field.id].map(field.accepts) ?? true }) else {
                throw ManagedAppStoreError.invalidRecord
            }
            var stored = apps[index].recordDefaults ?? [:]
            stored[workspaceID] = values.isEmpty ? nil : values
            apps[index].recordDefaults = stored.isEmpty ? nil : stored
        }
    }

    @discardableResult
    func addRecord(
        appID: String, workspaceID: String, portable: String, title: String,
        subtitle: String? = nil, drafts: [String: String] = [:], pendingTicket: ManagedPendingTicket? = nil
    ) throws -> ManagedAppRecord {
        try writeRecord(
            appID: appID, workspaceID: workspaceID, portable: portable, title: title,
            subtitle: subtitle, drafts: drafts, mode: .insert, pendingTicket: pendingTicket
        )
    }

    func beginDraft(appID: String, workspaceID: String, portable: String, title: String) throws -> ManagedAppRecord {
        try writeRecord(appID: appID, workspaceID: workspaceID, portable: portable, title: title,
                        subtitle: nil, drafts: [:], mode: .reserveDraft)
    }

    @discardableResult
    func updateRecord(
        appID: String, workspaceID: String, portable: String, title: String,
        subtitle: String? = nil, drafts: [String: String] = [:]
    ) throws -> ManagedAppRecord {
        try writeRecord(
            appID: appID, workspaceID: workspaceID, portable: portable, title: title,
            subtitle: subtitle, drafts: drafts, mode: .update
        )
    }

    func removeRecord(appID: String, recordID: String) throws {
        let cached = apps.first(where: { $0.id == appID })?.records.first(where: { $0.id == recordID })
        try transact { apps, _ in
            guard let app = apps.firstIndex(where: { $0.id == appID }) else { throw ManagedAppStoreError.missingApp }
            guard let record = apps[app].records.firstIndex(where: { $0.id == recordID }) else {
                throw ManagedAppStoreError.missingRecord
            }
            guard apps[app].records[record] == cached else { throw ManagedAppStoreError.changed }
            apps[app].records.remove(at: record)
        }
    }

    @discardableResult
    func updatePendingTicket(appID: String, expected: ManagedAppRecord, pending: ManagedPendingTicket?) throws -> ManagedAppRecord {
        try transact { apps, _ in
            guard let app = apps.firstIndex(where: { $0.id == appID }),
                  let index = apps[app].records.firstIndex(where: { $0.id == expected.id }),
                  apps[app].records[index] == expected, expected.ticketLink == nil else {
                throw ManagedAppStoreError.changed
            }
            if pending == nil {
                guard let previous = expected.pendingTicket, previous.accessNumber == nil else {
                    throw ManagedAppStoreError.invalidRecord
                }
            }
            var record = expected
            record.pendingTicket = pending
            apps[app].records[index] = record
            return record
        }
    }

    @discardableResult
    func linkExistingTicket(appID: String, workspaceID: String, expected: ManagedAppRecord, readback: String, replacing: Bool = false) throws -> ManagedAppRecord {
        try transact { apps, _ in
            guard let app = apps.firstIndex(where: { $0.id == appID }),
                  let index = apps[app].records.firstIndex(where: { $0.id == expected.id }),
                  apps[app].records[index] == expected else { throw ManagedAppStoreError.changed }
            let reply = try bridge().request(replacing ? "replace-existing-ticket" : "link-existing-ticket", [
                "app": apps[app].source, "record": expected.portable, "workspace": workspaceID,
                "readback": readback,
            ])
            guard let portable = reply.content else { throw FormError.invalidReply }
            let envelope = try Self.recordEnvelope(portable, in: apps[app].manifest, workspaceID: workspaceID)
            guard envelope.id == expected.id, envelope.reference == expected.reference,
                  let link = envelope.ticketLink else { throw FormError.invalidReply }
            if let number = expected.pendingTicket?.accessNumber, number != link.readback.ticketNumber {
                throw ManagedAppStoreError.invalidRecord
            }
            try Self.checkTicketClaim(link, in: apps, excluding: (appID, expected.id))
            let record = ManagedAppRecord(
                id: expected.id, workspaceID: workspaceID, portable: portable, reference: expected.reference,
                title: link.readback.ticketNumber, subtitle: expected.subtitle,
                drafts: expected.drafts, updatedAt: Date(), ticketLink: link
            )
            apps[app].records[index] = record
            return record
        }
    }

    @discardableResult
    func unlinkExistingTicket(appID: String, workspaceID: String, expected: ManagedAppRecord) throws -> ManagedAppRecord {
        try transact { apps, _ in
            guard let app = apps.firstIndex(where: { $0.id == appID }),
                  let index = apps[app].records.firstIndex(where: { $0.id == expected.id }),
                  apps[app].records[index] == expected, expected.ticketLink != nil else {
                throw ManagedAppStoreError.changed
            }
            let reply = try bridge().request("unlink-existing-ticket", [
                "app": apps[app].source, "record": expected.portable, "workspace": workspaceID,
            ])
            guard let portable = reply.content, let title = reply.recordTitle else { throw FormError.invalidReply }
            let envelope = try Self.recordEnvelope(portable, in: apps[app].manifest, workspaceID: workspaceID)
            guard envelope.id == expected.id, envelope.reference == expected.reference,
                  envelope.ticketLink == nil else { throw FormError.invalidReply }
            let record = ManagedAppRecord(
                id: expected.id, workspaceID: workspaceID, portable: portable, reference: expected.reference,
                title: title, subtitle: expected.subtitle, drafts: expected.drafts, updatedAt: Date()
            )
            apps[app].records[index] = record
            return record
        }
    }

    func checkTicketNumberAvailable(_ number: String, target: String, appID: String, recordID: String) throws {
        try reload()
        try Self.checkTicketClaims(["\(target)/number/\(number)"], in: apps, excluding: (appID, recordID))
    }

    private static func checkTicketClaim(_ link: ManagedExistingTicketLink, in apps: [ManagedAppEntry], excluding excluded: (appID: String, recordID: String)? = nil) throws {
        try checkTicketClaims(Set(link.claimKeys), in: apps, excluding: excluded)
    }

    private static func checkTicketClaims(_ keys: Set<String>, in apps: [ManagedAppEntry], excluding excluded: (appID: String, recordID: String)?) throws {
        let duplicate = apps.contains { app in
            app.records.contains { record in
                if let excluded, app.id == excluded.appID, record.id == excluded.recordID { return false }
                return record.ticketLink.map { !keys.isDisjoint(with: $0.claimKeys) } ?? false
            }
        }
        if duplicate { throw ManagedAppStoreError.duplicateTicketLink }
    }

    private enum RecordWrite { case reserveDraft, insert, update }

    private func writeRecord(
        appID: String, workspaceID: String, portable: String, title: String,
        subtitle: String?, drafts: [String: String], mode: RecordWrite, pendingTicket: ManagedPendingTicket? = nil
    ) throws -> ManagedAppRecord {
        let cached = apps.first(where: { $0.id == appID })
        return try transact(retryLock: mode != .update) { apps, allocator in
            guard let app = apps.firstIndex(where: { $0.id == appID }) else { throw ManagedAppStoreError.missingApp }
            let envelope = try Self.recordEnvelope(portable, in: apps[app].manifest, workspaceID: workspaceID)
            let index = apps[app].records.firstIndex(where: { $0.id == envelope.id })
            let assignment: (content: String, reference: String?)
            if mode == .update {
                guard let index else { throw ManagedAppStoreError.missingRecord }
                let previous = apps[app].records[index]
                guard cached?.records.first(where: { $0.id == envelope.id }) == previous else {
                    throw ManagedAppStoreError.changed
                }
                guard envelope.reference == previous.reference, envelope.ticketLink == previous.ticketLink else {
                    throw ManagedAppStoreError.invalidRecord
                }
                assignment = (portable, envelope.reference)
            } else {
                guard index == nil else { throw ManagedAppStoreError.duplicateRecord }
                if let link = envelope.ticketLink {
                    guard mode == .insert else { throw ManagedAppStoreError.invalidRecord }
                    try Self.checkTicketClaim(link, in: apps)
                }
                let otherClaims = Self.claims(in: apps, excluding: appID)
                assignment = try reserveReference(
                    portable, envelope: envelope, workspaceID: workspaceID,
                    in: &apps[app], allocator: &allocator, otherClaims: otherClaims
                )
            }

            let record = ManagedAppRecord(
                id: envelope.id, workspaceID: workspaceID, portable: assignment.content,
                reference: assignment.reference,
                title: envelope.ticketLink?.readback.ticketNumber ?? (envelope.reference == nil ? assignment.reference ?? title : title),
                subtitle: subtitle, drafts: drafts, updatedAt: Date(), ticketLink: envelope.ticketLink,
                pendingTicket: index.flatMap { apps[app].records[$0].pendingTicket } ?? pendingTicket
            )
            if let index { apps[app].records[index] = record }
            else if mode == .insert { apps[app].records.append(record) }
            return record
        }
    }

    private static func claims(in apps: [ManagedAppEntry], excluding appID: String) -> [(reference: String, id: String)] {
        apps.filter { $0.id != appID }.flatMap { app in
            (app.referenceLedger?.claims ?? [:]).map { (reference: $0.key, id: $0.value) }
        }
    }

    private func reserveReference(
        _ portable: String, envelope: RecordEnvelope, workspaceID: String, in app: inout ManagedAppEntry,
        allocator: inout Allocator, otherClaims: [(reference: String, id: String)]
    ) throws -> (content: String, reference: String?) {
        guard let policy = app.manifest.recordReference else { return (portable, nil) }
        guard var ledger = app.referenceLedger else { throw ManagedAppStoreError.unreadable }
        guard !otherClaims.contains(where: { $0.id == envelope.id }) else {
            throw ManagedAppStoreError.duplicateReference
        }

        let bridge = try self.bridge()
        let reference: String
        let content: String
        if let supplied = envelope.reference {
            let inspection = try bridge.request("inspect-app-record", ["app": app.source, "record": portable])
            guard inspection.appWorkspaces?.contains(where: { $0.id == workspaceID }) == true else {
                throw ManagedAppStoreError.invalidRecord
            }
            reference = supplied
            content = portable
        } else {
            guard !ledger.claims.values.contains(envelope.id) else { throw ManagedAppStoreError.duplicateReference }
            guard allocator.highWater < ManagedAppReferencePolicy.maximumNumber else {
                throw ManagedAppStoreError.referenceLimit
            }
            let number = allocator.highWater + 1
            let assigned = try bridge.request("assign-app-record-reference", [
                "app": app.source, "record": portable, "namespace": allocator.namespace, "number": number,
            ])
            guard let assignedContent = assigned.content,
                  let assignedEnvelope = try? Self.recordEnvelope(assignedContent, in: app.manifest, workspaceID: workspaceID),
                  assignedEnvelope.id == envelope.id, let assignedReference = assignedEnvelope.reference,
                  let components = policy.components(of: assignedReference),
                  components.namespace == allocator.namespace, components.number == number else {
                throw FormError.invalidReply
            }
            reference = assignedReference
            content = assignedContent
        }

        guard let components = policy.components(of: reference) else { throw ManagedAppStoreError.invalidRecord }
        guard !otherClaims.contains(where: { $0.reference == reference }) else { throw ManagedAppStoreError.duplicateReference }
        if let owner = ledger.claims[reference] {
            guard owner == envelope.id else { throw ManagedAppStoreError.duplicateReference }
        } else {
            guard !ledger.claims.values.contains(envelope.id) else { throw ManagedAppStoreError.duplicateReference }
            ledger.claims[reference] = envelope.id
        }

        if components.namespace == allocator.namespace {
            allocator.highWater = max(allocator.highWater, components.number)
        } else if components.namespace == nil {
            ledger.highWater = max(ledger.highWater, components.number)
        }
        app.referenceLedger = ledger
        return (content, reference)
    }

    @discardableResult
    func rotateRecordReferenceNamespace() throws -> String {
        try transact(forceRotation: true) { _, allocator in allocator.namespace }
    }

    private func bridge() throws -> FormEngine {
        if let engine { return engine }
        let engine = try FormEngine()
        self.engine = engine
        return engine
    }

    private func storageDirectory() throws -> URL {
        guard let directory, directory.isFileURL else { throw ManagedAppStoreError.locationUnavailable }
        return directory
    }

    private func transact<T>(
        retryLock: Bool = false, forceRotation: Bool = false,
        _ change: (inout [ManagedAppEntry], inout Allocator) throws -> T
    ) throws -> T {
        let directory = try storageDirectory()
        if try !Self.hasPrivateDirectory(directory) {
            try FileManager.default.createDirectory(
                at: directory, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700]
            )
        }
        guard try Self.hasPrivateDirectory(directory) else { throw ManagedAppStoreError.locationUnavailable }
        let updated: [ManagedAppEntry]
        let result: T
        do {
            let lock = directory.appendingPathComponent("store.lock")
            let descriptor = open(lock.path, O_CREAT | O_RDWR | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK, 0o600)
            guard descriptor >= 0 else { throw ManagedAppStoreError.locationUnavailable }
            defer { close(descriptor) }
            try Self.checkPrivateFile(descriptor)
            var retries = retryLock ? 4 : 0
            while flock(descriptor, LOCK_EX | LOCK_NB) != 0 {
                guard errno == EWOULDBLOCK, retries > 0 else { throw ManagedAppStoreError.busy }
                retries -= 1
                usleep(25_000)
            }

            let previous = try readArchive(in: directory)
            let identity = try Self.directoryIdentity(directory)
            var allocator = try currentAllocator(previous, directory: directory, identity: identity, forceRotation: forceRotation)
            var entries = previous.archive.apps
            result = try change(&entries, &allocator)
            if entries != previous.archive.apps || forceRotation {
                // Older runtimes must stop before rewriting claims or creation evidence they cannot retain.
                let linkVersion = entries.lazy.flatMap(\.records).map { record -> Int in
                    if record.pendingTicket != nil || record.ticketLink?.readback.lookup != nil { return 6 }
                    if record.ticketLink?.readback.creation != nil { return 5 }
                    return record.ticketLink == nil ? 3 : 4
                }.max() ?? 3
                let version = max(previous.archive.version, linkVersion)
                try writeArchive(Archive(version: version, apps: entries, allocator: allocator, generation: UUID()), in: directory)
            }
            updated = entries
        }
        apps = updated
        loadError = nil
        return result
    }

    private func readArchive(in directory: URL) throws -> ArchiveRead {
        let empty = ArchiveRead(archive: Archive(version: 1, apps: []), inode: nil)
        guard try Self.hasPrivateDirectory(directory) else { return empty }
        let file = directory.appendingPathComponent("store.json")
        let descriptor = open(file.path, O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK)
        if descriptor < 0, errno == ENOENT { return empty }
        guard descriptor >= 0 else { throw ManagedAppStoreError.unreadable }
        let handle = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
        do {
            let fileInfo = try Self.checkPrivateFile(descriptor)
            let archive = try JSONDecoder().decode(Archive.self, from: handle.readToEnd() ?? Data())
            guard (1...6).contains(archive.version), Set(archive.apps.map(\.id)).count == archive.apps.count else {
                throw ManagedAppStoreError.unreadable
            }
            var ticketClaims = Set<String>()
            for app in archive.apps {
                let package = try JSONDecoder().decode(PackageHeader.self, from: Data(app.source.utf8))
                guard package.format == "veraflow-app", package.version == 1, package.id == app.id,
                      package.release == app.manifest.release,
                      !app.manifest.workspaces.isEmpty,
                      Set(app.manifest.workspaces.map(\.id)).count == app.manifest.workspaces.count,
                      Set(app.records.map(\.id)).count == app.records.count else {
                    throw ManagedAppStoreError.unreadable
                }
                try Self.validateLedger(app, archiveVersion: archive.version)
                for record in app.records {
                    if let pending = record.pendingTicket {
                        guard archive.version >= 6, record.ticketLink == nil,
                              pending.accessNumber.map(Self.isAccessNumber) ?? true else {
                            throw ManagedAppStoreError.unreadable
                        }
                    }
                    let saved = try Self.recordEnvelope(record.portable, in: app.manifest, workspaceID: record.workspaceID)
                    guard saved.id == record.id, saved.reference == record.reference,
                          saved.ticketLink == record.ticketLink else { throw ManagedAppStoreError.unreadable }
                    if let link = record.ticketLink {
                        if let lookup = link.readback.lookup {
                            guard archive.version >= 6, lookup.request.caseId == record.id else {
                                throw ManagedAppStoreError.unreadable
                            }
                        }
                        if let creation = link.readback.creation {
                            guard archive.version >= 5, creation.binding.caseID == record.id else {
                                throw ManagedAppStoreError.unreadable
                            }
                        }
                        for key in link.claimKeys where !ticketClaims.insert(key).inserted {
                            throw ManagedAppStoreError.unreadable
                        }
                    }
                    if app.manifest.recordReference != nil {
                        guard let reference = record.reference, app.referenceLedger?.claims[reference] == record.id else {
                            throw ManagedAppStoreError.unreadable
                        }
                    }
                }
            }
            try Self.validateAllocator(archive)
            return ArchiveRead(archive: archive, inode: UInt64(fileInfo.st_ino))
        } catch {
            throw ManagedAppStoreError.unreadable
        }
    }

    static func isAccessNumber(_ value: String) -> Bool {
        value.utf8.count <= 64 && value.range(of: #"^[A-Z0-9]+(-[A-Z0-9]+)*$"#, options: .regularExpression) == value.startIndex..<value.endIndex
    }

    private static func validateLedger(_ app: ManagedAppEntry, archiveVersion: Int) throws {
        guard let policy = app.manifest.recordReference else {
            if app.referenceLedger != nil { throw ManagedAppStoreError.unreadable }
            return
        }
        guard archiveVersion >= 2, let ledger = app.referenceLedger, (1...12).contains(policy.minimumWidth),
              Set(ledger.claims.values).count == ledger.claims.count else { throw ManagedAppStoreError.unreadable }
        var highest = 0
        for (reference, owner) in ledger.claims {
            guard UUID(uuidString: owner) != nil, let components = policy.components(of: reference),
                  archiveVersion >= 3 || components.namespace == nil else { throw ManagedAppStoreError.unreadable }
            if components.namespace == nil { highest = max(highest, components.number) }
        }
        guard ledger.highWater == highest else { throw ManagedAppStoreError.unreadable }
    }

    private static func validateAllocator(_ archive: Archive) throws {
        guard archive.version >= 3 else {
            guard archive.allocator == nil, archive.generation == nil else { throw ManagedAppStoreError.unreadable }
            return
        }
        guard let allocator = archive.allocator, archive.generation != nil,
              ManagedAppReferencePolicy.isNamespace(allocator.namespace) else {
            throw ManagedAppStoreError.unreadable
        }

        var highest = 0
        var namespacedReferences = Set<String>()
        var namespacedOwners = Set<String>()
        var legacyOwners = Set<String>()
        for app in archive.apps {
            guard let policy = app.manifest.recordReference, let ledger = app.referenceLedger else { continue }
            for (reference, owner) in ledger.claims {
                guard let components = policy.components(of: reference) else { throw ManagedAppStoreError.unreadable }
                if let namespace = components.namespace {
                    guard namespacedReferences.insert(reference).inserted, namespacedOwners.insert(owner).inserted else {
                        throw ManagedAppStoreError.unreadable
                    }
                    if namespace == allocator.namespace { highest = max(highest, components.number) }
                } else {
                    // Legacy Apps could independently issue the same short reference.
                    legacyOwners.insert(owner)
                }
            }
        }
        guard allocator.highWater == highest, namespacedOwners.isDisjoint(with: legacyOwners) else {
            throw ManagedAppStoreError.unreadable
        }
    }

    private func currentAllocator(
        _ previous: ArchiveRead, directory: URL, identity: DirectoryIdentity, forceRotation: Bool
    ) throws -> Allocator {
        if !forceRotation, let allocator = previous.archive.allocator, allocator.directory == identity,
           let generation = previous.archive.generation, let archiveInode = previous.inode,
           readCheckpoint(in: directory) == Checkpoint(generation: generation, archiveInode: archiveInode) {
            return allocator
        }
        var known = Set<String>()
        if let previous = previous.archive.allocator { known.insert(previous.namespace) }
        for app in previous.archive.apps {
            guard let policy = app.manifest.recordReference, let ledger = app.referenceLedger else { continue }
            for reference in ledger.claims.keys {
                if let namespace = policy.components(of: reference)?.namespace { known.insert(namespace) }
            }
        }
        var generator = SystemRandomNumberGenerator()
        var namespace: String
        repeat {
            namespace = String((0..<8).map { _ in
                ManagedAppReferencePolicy.namespaceAlphabet[
                    Int.random(in: ManagedAppReferencePolicy.namespaceAlphabet.indices, using: &generator)
                ]
            })
        } while known.contains(namespace)
        return Allocator(directory: identity, namespace: namespace, highWater: 0)
    }

    private func readCheckpoint(in directory: URL) -> Checkpoint? {
        let file = directory.appendingPathComponent("reference-checkpoint.json")
        let descriptor = open(file.path, O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK)
        guard descriptor >= 0 else { return nil }
        let handle = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
        guard (try? Self.checkPrivateFile(descriptor)) != nil, let data = try? handle.read(upToCount: 1024) else {
            return nil
        }
        return try? JSONDecoder().decode(Checkpoint.self, from: data)
    }

    private func writeArchive(_ archive: Archive, in directory: URL) throws {
        let data = try JSONEncoder().encode(archive)
        try writePrivate(data, named: "store.json", in: directory) { inode in
            guard let generation = archive.generation else { throw ManagedAppStoreError.unreadable }
            // If the archive rename is interrupted, this checkpoint will fail to match and the next writer rotates.
            let checkpoint = try JSONEncoder().encode(Checkpoint(generation: generation, archiveInode: inode))
            try writePrivate(checkpoint, named: "reference-checkpoint.json", in: directory)
        }
    }

    private func writePrivate(
        _ data: Data, named name: String, in directory: URL, beforeRename: (UInt64) throws -> Void = { _ in }
    ) throws {
        let staging = directory.appendingPathComponent(".store-\(UUID().uuidString).tmp")
        let descriptor = open(staging.path, O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC | O_NOFOLLOW, 0o600)
        guard descriptor >= 0 else { throw ManagedAppStoreError.locationUnavailable }
        defer { unlink(staging.path) }
        let handle = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
        try handle.write(contentsOf: data)
        try handle.synchronize()
        let inode = UInt64(try Self.checkPrivateFile(descriptor).st_ino)
        try handle.close()
        try beforeRename(inode)
        let file = directory.appendingPathComponent(name)
        guard rename(staging.path, file.path) == 0 else { throw ManagedAppStoreError.locationUnavailable }
    }

    private static func recordEnvelope(
        _ portable: String, in manifest: ManagedAppManifest, workspaceID: String
    ) throws -> RecordEnvelope {
        let envelope = try? JSONDecoder().decode(RecordEnvelope.self, from: Data(portable.utf8))
        guard let envelope, envelope.format == "veraflow-app-record", envelope.version == 1,
              UUID(uuidString: envelope.id) != nil, envelope.app == manifest.id,
              envelope.appRevision == manifest.revision,
              manifest.workspaces.contains(where: { $0.id == workspaceID && $0.record == envelope.definition }) else {
            throw ManagedAppStoreError.invalidRecord
        }
        if let reference = envelope.reference,
           manifest.recordReference?.components(of: reference) == nil {
            throw ManagedAppStoreError.invalidRecord
        }
        return envelope
    }

    private static func hasPrivateDirectory(_ directory: URL) throws -> Bool {
        var info = stat()
        let result = lstat(directory.path, &info)
        if result < 0, errno == ENOENT { return false }
        guard result == 0, info.st_mode & mode_t(S_IFMT) == mode_t(S_IFDIR),
              info.st_uid == geteuid(), info.st_mode & 0o077 == 0 else {
            throw ManagedAppStoreError.locationUnavailable
        }
        return true
    }

    private static func directoryIdentity(_ directory: URL) throws -> DirectoryIdentity {
        var info = stat()
        let values = try directory.resourceValues(forKeys: [.volumeUUIDStringKey])
        guard let volume = values.volumeUUIDString, lstat(directory.path, &info) == 0 else {
            throw ManagedAppStoreError.locationUnavailable
        }
        return DirectoryIdentity(volume: volume, inode: UInt64(info.st_ino))
    }

    @discardableResult
    private static func checkPrivateFile(_ descriptor: Int32) throws -> stat {
        var info = stat()
        guard fstat(descriptor, &info) == 0, info.st_mode & mode_t(S_IFMT) == mode_t(S_IFREG),
              info.st_uid == geteuid(), info.st_mode & 0o077 == 0 else {
            throw ManagedAppStoreError.locationUnavailable
        }
        return info
    }
}
