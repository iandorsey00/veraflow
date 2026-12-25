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

    fileprivate func number(in reference: String) -> Int? {
        let stem = prefix + "-"
        guard reference.hasPrefix(stem) else { return nil }
        let suffix = reference.dropFirst(stem.count)
        guard suffix.utf8.allSatisfy({ (48...57).contains($0) }),
              let number = Int(suffix), (1...Self.maximumNumber).contains(number),
              suffix.utf8.count == max(minimumWidth, String(number).count) else { return nil }
        return number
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
        let sections: [Section]
        let links: [Link]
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
        case .duplicateRecord: return String(localized: "An App Record with this identifier already exists.")
        case .missingRecord: return String(localized: "The App Record could not be found.")
        case .duplicateReference: return String(localized: "This managed App already assigned that reference to a different Record.")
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
            apps = try readArchive(in: directory)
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
        return try transact { apps in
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
                referenceLedger: previous.referenceLedger ?? (manifest.recordReference == nil ? nil : ManagedAppReferenceLedger())
            )
            for (saved, portable) in zip(previous.records, migrated) {
                guard let envelope = try? Self.recordEnvelope(portable, in: manifest, workspaceID: saved.workspaceID),
                      envelope.id == saved.id, envelope.reference == saved.reference else {
                    throw ManagedAppStoreError.incompatibleUpdate
                }
                var assigned = (content: portable, reference: saved.reference)
                if saved.reference == nil {
                    assigned = try reserveReference(portable, envelope: envelope, workspaceID: saved.workspaceID, in: &entry)
                }
                entry.records.append(ManagedAppRecord(
                    id: saved.id, workspaceID: saved.workspaceID, portable: assigned.content,
                    reference: assigned.reference, title: saved.reference == nil ? assigned.reference ?? saved.title : saved.title,
                    subtitle: saved.subtitle, drafts: saved.drafts, updatedAt: saved.updatedAt
                ))
            }
            apps[index] = entry
            return entry
        }
    }

    @discardableResult
    func addRecord(
        appID: String, workspaceID: String, portable: String, title: String,
        subtitle: String? = nil, drafts: [String: String] = [:]
    ) throws -> ManagedAppRecord {
        try writeRecord(
            appID: appID, workspaceID: workspaceID, portable: portable, title: title,
            subtitle: subtitle, drafts: drafts, updating: false
        )
    }

    @discardableResult
    func updateRecord(
        appID: String, workspaceID: String, portable: String, title: String,
        subtitle: String? = nil, drafts: [String: String] = [:]
    ) throws -> ManagedAppRecord {
        try writeRecord(
            appID: appID, workspaceID: workspaceID, portable: portable, title: title,
            subtitle: subtitle, drafts: drafts, updating: true
        )
    }

    func removeRecord(appID: String, recordID: String) throws {
        let cached = apps.first(where: { $0.id == appID })?.records.first(where: { $0.id == recordID })
        try transact { apps in
            guard let app = apps.firstIndex(where: { $0.id == appID }) else { throw ManagedAppStoreError.missingApp }
            guard let record = apps[app].records.firstIndex(where: { $0.id == recordID }) else {
                throw ManagedAppStoreError.missingRecord
            }
            guard apps[app].records[record] == cached else { throw ManagedAppStoreError.changed }
            apps[app].records.remove(at: record)
        }
    }

    private func writeRecord(
        appID: String, workspaceID: String, portable: String, title: String,
        subtitle: String?, drafts: [String: String], updating: Bool
    ) throws -> ManagedAppRecord {
        let cached = apps.first(where: { $0.id == appID })
        return try transact(retryLock: !updating) { apps in
            guard let app = apps.firstIndex(where: { $0.id == appID }) else { throw ManagedAppStoreError.missingApp }
            let envelope = try Self.recordEnvelope(portable, in: apps[app].manifest, workspaceID: workspaceID)
            let index = apps[app].records.firstIndex(where: { $0.id == envelope.id })
            let assignment: (content: String, reference: String?)
            if updating {
                guard let index else { throw ManagedAppStoreError.missingRecord }
                let previous = apps[app].records[index]
                guard cached?.records.first(where: { $0.id == envelope.id }) == previous else {
                    throw ManagedAppStoreError.changed
                }
                guard envelope.reference == previous.reference else { throw ManagedAppStoreError.invalidRecord }
                assignment = (portable, envelope.reference)
            } else {
                guard index == nil else { throw ManagedAppStoreError.duplicateRecord }
                assignment = try reserveReference(portable, envelope: envelope, workspaceID: workspaceID, in: &apps[app])
            }

            let record = ManagedAppRecord(
                id: envelope.id, workspaceID: workspaceID, portable: assignment.content,
                reference: assignment.reference,
                title: envelope.reference == nil ? assignment.reference ?? title : title,
                subtitle: subtitle, drafts: drafts, updatedAt: Date()
            )
            if let index { apps[app].records[index] = record }
            else { apps[app].records.append(record) }
            return record
        }
    }

    private func reserveReference(
        _ portable: String, envelope: RecordEnvelope, workspaceID: String, in app: inout ManagedAppEntry
    ) throws -> (content: String, reference: String?) {
        guard let policy = app.manifest.recordReference else { return (portable, nil) }
        guard var ledger = app.referenceLedger else { throw ManagedAppStoreError.unreadable }
        let bridge = try self.bridge()
        let reference: String
        let content: String
        let number: Int
        if let supplied = envelope.reference, let suppliedNumber = policy.number(in: supplied) {
            let inspection = try bridge.request("inspect-app-record", ["app": app.source, "record": portable])
            guard inspection.appWorkspaces?.contains(where: { $0.id == workspaceID }) == true else {
                throw ManagedAppStoreError.invalidRecord
            }
            reference = supplied
            content = portable
            number = suppliedNumber
        } else {
            guard !ledger.claims.values.contains(envelope.id) else { throw ManagedAppStoreError.duplicateReference }
            guard ledger.highWater < ManagedAppReferencePolicy.maximumNumber else {
                throw ManagedAppStoreError.referenceLimit
            }
            number = ledger.highWater + 1
            let assigned = try bridge.request("assign-app-record-reference", [
                "app": app.source, "record": portable, "number": number,
            ])
            guard let assignedContent = assigned.content,
                  let assignedEnvelope = try? Self.recordEnvelope(assignedContent, in: app.manifest, workspaceID: workspaceID),
                  assignedEnvelope.id == envelope.id, let assignedReference = assignedEnvelope.reference,
                  policy.number(in: assignedReference) == number else { throw FormError.invalidReply }
            reference = assignedReference
            content = assignedContent
        }
        if let owner = ledger.claims[reference] {
            guard owner == envelope.id else { throw ManagedAppStoreError.duplicateReference }
        } else {
            guard !ledger.claims.values.contains(envelope.id) else { throw ManagedAppStoreError.duplicateReference }
            ledger.claims[reference] = envelope.id
        }
        ledger.highWater = max(ledger.highWater, number)
        app.referenceLedger = ledger
        return (content, reference)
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

    private func transact<T>(retryLock: Bool = false, _ change: (inout [ManagedAppEntry]) throws -> T) throws -> T {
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
            var entries = previous
            result = try change(&entries)
            if entries != previous { try writeArchive(entries, in: directory) }
            updated = entries
        }
        apps = updated
        loadError = nil
        return result
    }

    private func readArchive(in directory: URL) throws -> [ManagedAppEntry] {
        guard try Self.hasPrivateDirectory(directory) else { return [] }
        let file = directory.appendingPathComponent("store.json")
        let descriptor = open(file.path, O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK)
        if descriptor < 0, errno == ENOENT { return [] }
        guard descriptor >= 0 else { throw ManagedAppStoreError.unreadable }
        let handle = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
        do {
            try Self.checkPrivateFile(descriptor)
            let archive = try JSONDecoder().decode(Archive.self, from: handle.readToEnd() ?? Data())
            guard [1, 2].contains(archive.version), Set(archive.apps.map(\.id)).count == archive.apps.count else {
                throw ManagedAppStoreError.unreadable
            }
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
                    let saved = try Self.recordEnvelope(record.portable, in: app.manifest, workspaceID: record.workspaceID)
                    guard saved.id == record.id, saved.reference == record.reference else { throw ManagedAppStoreError.unreadable }
                    if app.manifest.recordReference != nil {
                        guard let reference = record.reference, app.referenceLedger?.claims[reference] == record.id else {
                            throw ManagedAppStoreError.unreadable
                        }
                    }
                }
            }
            return archive.apps
        } catch {
            throw ManagedAppStoreError.unreadable
        }
    }

    private static func validateLedger(_ app: ManagedAppEntry, archiveVersion: Int) throws {
        guard let policy = app.manifest.recordReference else {
            if app.referenceLedger != nil { throw ManagedAppStoreError.unreadable }
            return
        }
        guard archiveVersion == 2, let ledger = app.referenceLedger, (1...12).contains(policy.minimumWidth),
              Set(ledger.claims.values).count == ledger.claims.count else { throw ManagedAppStoreError.unreadable }
        var highest = 0
        for (reference, owner) in ledger.claims {
            guard UUID(uuidString: owner) != nil, let number = policy.number(in: reference) else {
                throw ManagedAppStoreError.unreadable
            }
            highest = max(highest, number)
        }
        guard ledger.highWater == highest else { throw ManagedAppStoreError.unreadable }
    }

    private func writeArchive(_ apps: [ManagedAppEntry], in directory: URL) throws {
        let data = try JSONEncoder().encode(Archive(version: 2, apps: apps))
        let staging = directory.appendingPathComponent(".store-\(UUID().uuidString).tmp")
        let descriptor = open(staging.path, O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC | O_NOFOLLOW, 0o600)
        guard descriptor >= 0 else { throw ManagedAppStoreError.locationUnavailable }
        defer { unlink(staging.path) }
        let handle = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
        try handle.write(contentsOf: data)
        try handle.synchronize()
        try handle.close()
        let file = directory.appendingPathComponent("store.json")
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
           manifest.recordReference?.number(in: reference) == nil {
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

    private static func checkPrivateFile(_ descriptor: Int32) throws {
        var info = stat()
        guard fstat(descriptor, &info) == 0, info.st_mode & mode_t(S_IFMT) == mode_t(S_IFREG),
              info.st_uid == geteuid(), info.st_mode & 0o077 == 0 else {
            throw ManagedAppStoreError.locationUnavailable
        }
    }
}
