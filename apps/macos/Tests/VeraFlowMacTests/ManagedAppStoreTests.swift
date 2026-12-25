import Darwin
import Foundation
import Testing
@testable import VeraFlowMac

@MainActor
struct ManagedAppStoreTests {
    @Test func launchesHomeAndRestoresTheSameCaseAndInvalidDraftAfterRelaunch() throws {
        let (_, fixturePackage) = try fixture()
        var package = fixturePackage
        var templates = try #require(package["templates"] as? [[String: Any]])
        let template = try #require(templates.first?["source"] as? String)
        templates[0]["source"] = template.replacingOccurrences(of: "packages: {type: 'text'}", with: "packages: {type: 'number'}")
        package["templates"] = templates
        let enginePath = try #require(ProcessInfo.processInfo.environment["VERAFLOW_MACOS_ENGINE"])
        func engine() throws -> FormEngine { try FormEngine(engineURL: URL(fileURLWithPath: enginePath)) }

        let suite = "managed-lifecycle-\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suite))
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(suite)
        defer {
            preferences.removePersistentDomain(forName: suite)
            try? FileManager.default.removeItem(at: directory)
        }
        let model = ManagedAppsModel(store: ManagedAppStore(directory: directory, engine: try engine()),
                                     preferences: preferences, makeEngine: engine)
        #expect(model.route == .launcher)
        try model.install(json(package))
        #expect(model.route == .home)
        model.createRecord(in: "outbound")
        let binding = try #require(model.form?.appRecord)
        #expect(model.route == .record(workspace: "outbound", id: binding.recordId))
        let reference = try #require(model.form?.fields.first { $0.id == "reference" })
        let packages = try #require(model.form?.fields.first { $0.id == "packages" })
        #expect(packages.kind == "number")
        model.edit("DEMO-0042", field: reference)
        model.edit("12kg", field: packages)
        #expect(model.saveProblem == nil)
        #expect(model.drafts["packages"] == "12kg")
        model.navigateRecord(to: "front-desk")
        #expect(model.form?.appRecord?.recordId == binding.recordId)
        #expect(model.form?.outputs.map(\.id) == ["desk"])

        let relaunched = ManagedAppsModel(store: ManagedAppStore(directory: directory, engine: try engine()),
                                          preferences: preferences, makeEngine: engine)
        #expect(relaunched.route == .home)
        let restored = try #require(relaunched.app?.records.first)
        #expect(restored.id == binding.recordId)
        #expect(restored.title == "DEMO-0042")
        relaunched.openRecord(restored, in: "outbound")
        let restoredPackages = try #require(relaunched.form?.fields.first { $0.id == "packages" })
        #expect(relaunched.value(for: restoredPackages) == "12kg")
        relaunched.edit("12", field: restoredPackages)
        #expect(relaunched.drafts.isEmpty)
        #expect(relaunched.record?.id == binding.recordId)
    }

    @Test func installsReloadsAndUpdatesRecordDraftsAtomically() throws {
        let (engine, package) = try fixture()
        let source = try json(package)
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = ManagedAppStore(directory: directory, engine: engine)
        #expect(store.apps.isEmpty)
        #expect(store.loadError == nil)

        let installed = try store.install(source)
        #expect(installed.manifest.experience.home.cards.first?.kind == .create)
        #expect(installed.manifest.experience.workspaces.first?.sections.first?.fields == ["reference", "destination"])
        #expect(installed.records.isEmpty)
        _ = try engine.request("create-app-record", ["app": source, "workspace": "outbound"])
        _ = try engine.request("edit", ["field": "reference", "value": "000184"])
        let portable = try #require(engine.request("save").content)
        let record = try store.addRecord(
            appID: installed.id, workspaceID: "outbound", portable: portable, title: "000184",
            subtitle: "North Depot", drafts: ["destination": "  "]
        )

        let archive = directory.appendingPathComponent("store.json")
        let original = try Data(contentsOf: archive)
        for (file, mode) in [(directory, 0o700), (archive, 0o600)] {
            let attributes = try FileManager.default.attributesOfItem(atPath: file.path)
            #expect(attributes[.posixPermissions] as? Int == mode)
        }
        let reopened = ManagedAppStore(directory: directory, engine: engine)
        #expect(reopened.loadError == nil)
        #expect(reopened.apps == store.apps)
        #expect(reopened.apps.first?.records.first == record)
        #expect(throws: ManagedAppStoreError.duplicateRecord) {
            try reopened.addRecord(appID: installed.id, workspaceID: "outbound", portable: portable, title: "Duplicate")
        }
        #expect(try Data(contentsOf: archive) == original)

        var upgrade = package
        upgrade["release"] = "1.1.0"
        var experience = try #require(upgrade["experience"] as? [String: Any])
        experience["name"] = "Fictional dispatch desk"
        upgrade["experience"] = experience
        let updated = try reopened.install(json(upgrade))
        let migrated = try #require(updated.records.first)
        #expect(updated.manifest.release == "1.1.0")
        #expect(updated.manifest.experience.name == "Fictional dispatch desk")
        #expect(migrated.id == record.id)
        #expect(migrated.workspaceID == record.workspaceID)
        #expect(migrated.title == record.title)
        #expect(migrated.subtitle == record.subtitle)
        #expect(migrated.drafts == record.drafts)
        #expect(migrated.updatedAt == record.updatedAt)
        let restored = try engine.request("open-app-record", [
            "app": updated.source, "record": migrated.portable, "workspace": migrated.workspaceID,
        ])
        #expect(restored.form?.fields.first(where: { $0.id == "reference" })?.value == "000184")

        let upgradedArchive = try Data(contentsOf: archive)
        var incompatible = upgrade
        incompatible["release"] = "2.0.0"
        var templates = try #require(incompatible["templates"] as? [[String: Any]])
        let template = try #require(templates.first?["source"] as? String)
        templates[0]["source"] = template.replacingOccurrences(of: "Dispatch {{reference}}", with: "Ship {{reference}}")
        incompatible["templates"] = templates
        #expect(throws: FormError.self) { try reopened.install(json(incompatible)) }
        #expect(reopened.apps == [updated])
        #expect(try Data(contentsOf: archive) == upgradedArchive)
        #expect(ManagedAppStore(directory: directory).apps == [updated])
    }

    @Test func blocksConcurrentAndCorruptWritesWithoutLosingTheLastSavedRecord() throws {
        let (engine, package) = try fixture()
        let source = try json(package)
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = ManagedAppStore(directory: directory, engine: engine)
        let app = try store.install(source)
        _ = try engine.request("create-app-record", ["app": source, "workspace": "outbound"])
        let portable = try #require(engine.request("save").content)
        _ = try store.addRecord(appID: app.id, workspaceID: "outbound", portable: portable, title: "Original")
        let stale = ManagedAppStore(directory: directory, engine: engine)
        _ = try store.updateRecord(
            appID: app.id, workspaceID: "outbound", portable: portable, title: "Current", drafts: ["notes": "A\nB"]
        )
        let archive = directory.appendingPathComponent("store.json")
        let saved = try Data(contentsOf: archive)
        #expect(throws: ManagedAppStoreError.changed) {
            try stale.updateRecord(appID: app.id, workspaceID: "outbound", portable: portable, title: "Stale")
        }
        #expect(try Data(contentsOf: archive) == saved)

        let lock = directory.appendingPathComponent("store.lock")
        let descriptor = open(lock.path, O_RDWR)
        try #require(descriptor >= 0)
        defer { close(descriptor) }
        try #require(flock(descriptor, LOCK_EX | LOCK_NB) == 0)
        #expect(throws: ManagedAppStoreError.busy) {
            try store.updateRecord(appID: app.id, workspaceID: "outbound", portable: portable, title: "Locked")
        }
        #expect(flock(descriptor, LOCK_UN) == 0)
        #expect(try Data(contentsOf: archive) == saved)

        let corrupt = Data("not a managed App archive".utf8)
        try corrupt.write(to: archive)
        #expect(throws: ManagedAppStoreError.unreadable) { try store.reload() }
        #expect(store.apps.first?.records.first?.title == "Current")
        #expect(store.loadError != nil)
        #expect(throws: ManagedAppStoreError.unreadable) {
            try store.updateRecord(appID: app.id, workspaceID: "outbound", portable: portable, title: "Corrupt")
        }
        #expect(try Data(contentsOf: archive) == corrupt)
        let fresh = ManagedAppStore(directory: directory)
        #expect(fresh.apps.isEmpty)
        #expect(fresh.loadError != nil)
    }

    private func fixture() throws -> (FormEngine, [String: Any]) {
        let environment = ProcessInfo.processInfo.environment
        let enginePath = try #require(environment["VERAFLOW_MACOS_ENGINE"])
        let appPath = try #require(environment["VERAFLOW_MACOS_APP"])
        let engine = try FormEngine(engineURL: URL(fileURLWithPath: enginePath))
        let data = try Data(contentsOf: URL(fileURLWithPath: appPath))
        var package = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
        package["experience"] = [
            "name": "Dispatch desk",
            "summary": "Prepare fictional dispatch notes.",
            "icon": "shippingbox.fill",
            "home": [
                "id": "start",
                "title": "Dispatch desk",
                "summary": "Choose a Workspace.",
                "cards": [[
                    "id": "new-dispatch", "title": "New dispatch", "summary": "Start a Record.",
                    "icon": "plus.circle", "kind": "create", "workspace": "outbound",
                ]],
            ],
            "workspaces": [
                [
                    "id": "outbound", "icon": "shippingbox", "summary": "Prepare a dispatch note.",
                    "titleField": "reference", "subtitleField": "destination",
                    "sections": [["id": "details", "title": "Shipment", "fields": ["reference", "destination"]]],
                    "links": [["id": "desk", "title": "Open the front desk", "icon": "tray", "workspace": "front-desk"]],
                ],
                [
                    "id": "front-desk", "icon": "tray", "summary": "Prepare a desk copy.",
                    "sections": [["id": "recipient", "title": "Recipient", "fields": ["contact"]]],
                    "links": [],
                ],
            ],
        ] as [String: Any]
        return (engine, package)
    }

    private func json(_ value: [String: Any]) throws -> String {
        String(decoding: try JSONSerialization.data(withJSONObject: value), as: UTF8.self)
    }
}
