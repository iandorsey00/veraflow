import Combine
import Darwin
import Foundation

struct ManagedAppManifest: Codable, Equatable, Identifiable {
    let id: String
    let release: String
    let revision: String
    let experience: ManagedAppExperience
    let workspaces: [ManagedAppWorkspace]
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

struct ManagedAppEntry: Codable, Equatable, Identifiable {
    let source: String
    let manifest: ManagedAppManifest
    fileprivate(set) var records: [ManagedAppRecord]

    var id: String { manifest.id }
}

struct ManagedAppRecord: Codable, Equatable, Identifiable {
    let id: String
    let workspaceID: String
    let portable: String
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
                let entry = ManagedAppEntry(source: source, manifest: manifest, records: [])
                apps.append(entry)
                return entry
            }
            let previous = apps[index]
            if previous.manifest.revision == manifest.revision { return previous }
            let update = try bridge.request("update-managed-app", [
                "previousApp": previous.source,
                "app": source,
                "records": previous.records.map(\.portable),
            ])
            guard update.managedApp == manifest,
                  let migrated = update.migratedRecords, migrated.count == previous.records.count else {
                throw FormError.invalidReply
            }
            let records = try zip(previous.records, migrated).map { saved, portable in
                guard let envelope = try? Self.recordEnvelope(portable, in: manifest, workspaceID: saved.workspaceID),
                      envelope.id == saved.id else { throw ManagedAppStoreError.incompatibleUpdate }
                return ManagedAppRecord(
                    id: saved.id, workspaceID: saved.workspaceID, portable: portable, title: saved.title,
                    subtitle: saved.subtitle, drafts: saved.drafts, updatedAt: saved.updatedAt
                )
            }
            let entry = ManagedAppEntry(source: source, manifest: manifest, records: records)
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

    private func writeRecord(
        appID: String, workspaceID: String, portable: String, title: String,
        subtitle: String?, drafts: [String: String], updating: Bool
    ) throws -> ManagedAppRecord {
        let cached = apps.first(where: { $0.id == appID })
        return try transact { apps in
            guard let app = apps.firstIndex(where: { $0.id == appID }) else { throw ManagedAppStoreError.missingApp }
            let envelope = try Self.recordEnvelope(portable, in: apps[app].manifest, workspaceID: workspaceID)
            let index = apps[app].records.firstIndex(where: { $0.id == envelope.id })
            let record = ManagedAppRecord(
                id: envelope.id, workspaceID: workspaceID, portable: portable, title: title,
                subtitle: subtitle, drafts: drafts, updatedAt: Date()
            )
            if updating {
                guard let index else { throw ManagedAppStoreError.missingRecord }
                guard cached?.records.first(where: { $0.id == envelope.id }) == apps[app].records[index] else {
                    throw ManagedAppStoreError.changed
                }
                apps[app].records[index] = record
            } else {
                guard index == nil else { throw ManagedAppStoreError.duplicateRecord }
                apps[app].records.append(record)
            }
            return record
        }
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

    private func transact<T>(_ change: (inout [ManagedAppEntry]) throws -> T) throws -> T {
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
            guard flock(descriptor, LOCK_EX | LOCK_NB) == 0 else { throw ManagedAppStoreError.busy }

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
            guard archive.version == 1, Set(archive.apps.map(\.id)).count == archive.apps.count else {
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
                for record in app.records {
                    let saved = try Self.recordEnvelope(record.portable, in: app.manifest, workspaceID: record.workspaceID)
                    guard saved.id == record.id else { throw ManagedAppStoreError.unreadable }
                }
            }
            return archive.apps
        } catch {
            throw ManagedAppStoreError.unreadable
        }
    }

    private func writeArchive(_ apps: [ManagedAppEntry], in directory: URL) throws {
        let data = try JSONEncoder().encode(Archive(version: 1, apps: apps))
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
