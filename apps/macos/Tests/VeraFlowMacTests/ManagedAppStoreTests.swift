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

    @Test func allocatesAcrossStaleStoresAndKeepsClaimedReferencesAfterRemoval() async throws {
        let (engine, originalPackage) = try fixture()
        var package = originalPackage
        package["recordReference"] = ["prefix": "FD", "minimumWidth": 4]
        let source = try json(package)
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: directory) }
        let first = ManagedAppStore(directory: directory, engine: engine)
        let app = try first.install(source)
        let second = ManagedAppStore(directory: directory, engine: engine)
        let firstPortable = try newPortable(engine, source: source)
        let secondPortable = try newPortable(engine, source: source)
        let firstTask = Task { @MainActor in
            try first.addRecord(appID: app.id, workspaceID: "outbound", portable: firstPortable, title: "Manual")
        }
        let secondTask = Task { @MainActor in
            try second.addRecord(appID: app.id, workspaceID: "outbound", portable: secondPortable, title: "Manual")
        }
        let firstRecord = try await firstTask.value
        let secondRecord = try await secondTask.value
        let namespace = try self.namespace(of: firstRecord)
        let references = [firstRecord, secondRecord].compactMap(\.reference)
        #expect(Set(references) == ["FD-\(namespace)-000001", "FD-\(namespace)-000002"])
        #expect(firstRecord.title == firstRecord.reference)
        #expect(secondRecord.title == secondRecord.reference)

        try first.reload()
        try second.reload()
        let lockURL = directory.appendingPathComponent("store.lock")
        let lockDescriptor = open(lockURL.path, O_RDWR)
        try #require(lockDescriptor >= 0)
        defer { close(lockDescriptor) }
        try #require(flock(lockDescriptor, LOCK_EX | LOCK_NB) == 0)
        let pending = try newPortable(engine, source: source)
        #expect(throws: ManagedAppStoreError.busy) {
            try second.addRecord(appID: app.id, workspaceID: "outbound", portable: pending, title: "")
        }
        #expect(flock(lockDescriptor, LOCK_UN) == 0)
        let third = try first.addRecord(appID: app.id, workspaceID: "outbound", portable: pending, title: "")
        #expect(third.reference == "FD-\(namespace)-000003")

        let imported = try assignedPortable(engine, source: source, namespace: namespace, number: 42)
        let incoming = try second.addRecord(appID: app.id, workspaceID: "outbound", portable: imported, title: "Exported")
        #expect(incoming.reference == "FD-\(namespace)-000042")
        #expect(incoming.portable == imported)
        let reopen = ManagedAppStore(directory: directory, engine: engine)
        let duplicate = try assignedPortable(engine, source: source, namespace: namespace, number: 42)
        #expect(throws: ManagedAppStoreError.duplicateReference) {
            try reopen.addRecord(appID: app.id, workspaceID: "outbound", portable: duplicate, title: "Collision")
        }
        try reopen.removeRecord(appID: app.id, recordID: incoming.id)

        let restored = ManagedAppStore(directory: directory, engine: engine)
        #expect(restored.apps.first?.records.contains(where: { $0.id == incoming.id }) == false)
        #expect(throws: ManagedAppStoreError.duplicateReference) {
            try restored.addRecord(appID: app.id, workspaceID: "outbound", portable: duplicate, title: "Collision")
        }
        let next = try restored.addRecord(
            appID: app.id, workspaceID: "outbound", portable: newPortable(engine, source: source), title: ""
        )
        #expect(next.reference == "FD-\(namespace)-000043")
        let edited = try restored.updateRecord(
            appID: app.id, workspaceID: "outbound", portable: next.portable, title: "FD-\(namespace)-000043",
            drafts: ["destination": "Pending destination"]
        )
        #expect(edited.reference == next.reference)
        #expect(edited.drafts == ["destination": "Pending destination"])

        let destination = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: destination) }
        let emptyInstall = ManagedAppStore(directory: destination, engine: engine)
        _ = try emptyInstall.install(source)
        let importedOriginal = try emptyInstall.addRecord(
            appID: app.id, workspaceID: "outbound", portable: incoming.portable, title: "Exported"
        )
        #expect(importedOriginal.id == incoming.id)
        #expect(importedOriginal.reference == incoming.reference)
        let nextOnEmptyInstall = try emptyInstall.addRecord(
            appID: app.id, workspaceID: "outbound", portable: newPortable(engine, source: source), title: ""
        )
        let independentNamespace = try self.namespace(of: nextOnEmptyInstall)
        #expect(independentNamespace != namespace)
        #expect(nextOnEmptyInstall.reference == "FD-\(independentNamespace)-000001")
    }

    @Test func adoptsNumberingForVersionOneArchivesAndRetainsTheLedgerOnUpgrade() throws {
        let (engine, package) = try fixture()
        let source = try json(package)
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: directory) }
        let initial = ManagedAppStore(directory: directory, engine: engine)
        let app = try initial.install(source)
        let before = try ["MANUAL-02", "MANUAL-01"].map { title in
            try initial.addRecord(
                appID: app.id, workspaceID: "outbound", portable: newPortable(engine, source: source, reference: title),
                title: title, drafts: ["notes": "Working\nnotes"]
            )
        }
        let archive = directory.appendingPathComponent("store.json")
        let archiveData = try Data(contentsOf: archive)
        var legacy = try #require(JSONSerialization.jsonObject(with: archiveData) as? [String: Any])
        legacy["version"] = 1
        legacy.removeValue(forKey: "allocator")
        legacy.removeValue(forKey: "generation")
        try Data(json(legacy).utf8).write(to: archive)
        let store = ManagedAppStore(directory: directory, engine: engine)
        #expect(store.loadError == nil)
        #expect(store.apps.first?.records == before)

        var numbered = package
        numbered["release"] = "1.1.0"
        numbered["recordReference"] = ["prefix": "FD", "minimumWidth": 4]
        let adopted = try store.install(json(numbered))
        #expect(adopted.records.map(\.id) == before.map(\.id))
        let first = try #require(adopted.records.first)
        let namespace = try self.namespace(of: first)
        let expected = ["FD-\(namespace)-000001", "FD-\(namespace)-000002"]
        #expect(adopted.records.compactMap(\.reference) == expected)
        #expect(adopted.records.map(\.title) == expected)
        for (original, migrated) in zip(before, adopted.records) {
            #expect(migrated.drafts == original.drafts)
            #expect(migrated.updatedAt == original.updatedAt)
            let opened = try engine.request("open-app-record", [
                "app": adopted.source, "record": migrated.portable, "workspace": migrated.workspaceID,
            ])
            #expect(opened.form?.fields.first(where: { $0.id == "reference" })?.value == original.title)
        }
        try store.removeRecord(appID: app.id, recordID: before[1].id)

        var incompatible = numbered
        incompatible["release"] = "1.2.0"
        incompatible["recordReference"] = ["prefix": "OTHER", "minimumWidth": 4]
        let saved = try Data(contentsOf: archive)
        #expect(throws: ManagedAppStoreError.incompatibleUpdate) { try store.install(json(incompatible)) }
        #expect(try Data(contentsOf: archive) == saved)

        numbered["release"] = "1.2.0"
        let samePolicy = try store.install(json(numbered))
        #expect(samePolicy.records.map(\.id) == [before[0].id])
        #expect(samePolicy.records.first?.reference == "FD-\(namespace)-000001")
        let reloaded = ManagedAppStore(directory: directory, engine: engine)
        let next = try reloaded.addRecord(
            appID: app.id, workspaceID: "outbound", portable: newPortable(engine, source: samePolicy.source), title: ""
        )
        #expect(next.reference == "FD-\(namespace)-000003")
    }

    @Test func sharesSequenceAcrossAppsAndRotatesForClonesAndRestoredArchives() async throws {
        let (engine, package) = try fixture()
        var firstPackage = package
        firstPackage["recordReference"] = ["prefix": "FD", "minimumWidth": 4]
        var secondPackage = firstPackage
        secondPackage["id"] = "example.second-dispatch"
        secondPackage["recordReference"] = ["prefix": "OTHER", "minimumWidth": 4]
        let firstSource = try json(firstPackage)
        let secondSource = try json(secondPackage)
        let base = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: base) }
        let directory = base.appendingPathComponent("original")
        let store = ManagedAppStore(directory: directory, engine: engine)
        let first = try store.install(firstSource)
        let second = try store.install(secondSource)
        let other = ManagedAppStore(directory: directory, engine: engine)

        let firstPortable = try newPortable(engine, source: firstSource)
        let secondPortable = try newPortable(engine, source: secondSource)
        let firstTask = Task { @MainActor in
            try store.addRecord(appID: first.id, workspaceID: "outbound", portable: firstPortable, title: "")
        }
        let secondTask = Task { @MainActor in
            try other.addRecord(appID: second.id, workspaceID: "outbound", portable: secondPortable, title: "")
        }
        let firstRecord = try await firstTask.value
        let secondRecord = try await secondTask.value
        let namespace = try self.namespace(of: firstRecord)
        #expect(try self.namespace(of: secondRecord) == namespace)
        let suffixes = try [firstRecord, secondRecord].map { try #require($0.reference?.split(separator: "-").last) }
        #expect(Set(suffixes.map { String($0) }) == ["000001", "000002"])

        let file = directory.appendingPathComponent("store.json")
        let oldArchive = try Data(contentsOf: file)
        let clone = base.appendingPathComponent("clone")
        try FileManager.default.copyItem(at: directory, to: clone)
        let copied = ManagedAppStore(directory: clone, engine: engine)
        #expect(copied.apps.flatMap(\.records).contains(firstRecord))
        let copiedRecord = try copied.addRecord(
            appID: first.id, workspaceID: "outbound", portable: newPortable(engine, source: firstSource), title: ""
        )
        let cloneNamespace = try self.namespace(of: copiedRecord)
        #expect(cloneNamespace != namespace)
        #expect(copiedRecord.reference == "FD-\(cloneNamespace)-000001")

        let original = ManagedAppStore(directory: directory, engine: engine)
        let originalRecord = try original.addRecord(
            appID: first.id, workspaceID: "outbound", portable: newPortable(engine, source: firstSource), title: ""
        )
        #expect(originalRecord.reference == "FD-\(namespace)-000003")
        try oldArchive.write(to: file)
        let recovered = ManagedAppStore(directory: directory, engine: engine)
        let fresh = try recovered.addRecord(
            appID: first.id, workspaceID: "outbound", portable: newPortable(engine, source: firstSource), title: ""
        )
        let recoveryNamespace = try self.namespace(of: fresh)
        #expect(recoveryNamespace != namespace)
        #expect(fresh.reference == "FD-\(recoveryNamespace)-000001")
        let imported = try recovered.addRecord(
            appID: first.id, workspaceID: "outbound", portable: originalRecord.portable, title: ""
        )
        #expect(imported.reference == originalRecord.reference)
        let next = try recovered.addRecord(
            appID: second.id, workspaceID: "outbound", portable: newPortable(engine, source: secondSource), title: ""
        )
        #expect(next.reference == "OTHER-\(recoveryNamespace)-000002")

        try recovered.rotateRecordReferenceNamespace()
        let explicitlyRotated = try recovered.addRecord(
            appID: first.id, workspaceID: "outbound", portable: newPortable(engine, source: firstSource), title: ""
        )
        let explicitNamespace = try self.namespace(of: explicitlyRotated)
        #expect(explicitNamespace != namespace)
        #expect(explicitNamespace != recoveryNamespace)
        #expect(explicitlyRotated.reference == "FD-\(explicitNamespace)-000001")
    }

    @Test func carriesLegacyV2ReferencesAndTheirClaimsIntoNamespacedArchive() throws {
        let (engine, old) = try fixture()
        var package = old
        package["recordReference"] = ["prefix": "FD", "minimumWidth": 4]
        let source = try json(package)
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: directory) }
        let initial = ManagedAppStore(directory: directory, engine: engine)
        let app = try initial.install(source)
        let raw = try newPortable(engine, source: source)
        var envelope = try #require(JSONSerialization.jsonObject(with: Data(raw.utf8)) as? [String: Any])
        envelope["reference"] = "FD-0080"
        let legacy = try initial.addRecord(appID: app.id, workspaceID: "outbound", portable: json(envelope), title: "Legacy")
        let file = directory.appendingPathComponent("store.json")
        var archive = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [String: Any])
        archive["version"] = 2
        archive.removeValue(forKey: "allocator")
        archive.removeValue(forKey: "generation")
        try Data(json(archive).utf8).write(to: file)

        let recovered = ManagedAppStore(directory: directory, engine: engine)
        #expect(recovered.apps.first?.records == [legacy])
        let next = try recovered.addRecord(
            appID: app.id, workspaceID: "outbound", portable: newPortable(engine, source: source), title: ""
        )
        let namespace = try self.namespace(of: next)
        #expect(next.reference == "FD-\(namespace)-000001")
        #expect(recovered.apps.first?.records.first?.reference == "FD-0080")
    }

    private func newPortable(_ engine: FormEngine, source: String, reference: String? = nil) throws -> String {
        _ = try engine.request("create-app-record", ["app": source, "workspace": "outbound"])
        if let reference {
            _ = try engine.request("edit", ["field": "reference", "value": reference])
        }
        return try #require(engine.request("save").content)
    }

    private func namespace(of record: ManagedAppRecord) throws -> String {
        let reference = try #require(record.reference)
        let parts = reference.split(separator: "-")
        try #require(parts.count >= 3)
        let namespace = parts[parts.count - 2]
        try #require(namespace.count == 8)
        return String(namespace)
    }

    private func assignedPortable(_ engine: FormEngine, source: String, namespace: String, number: Int) throws -> String {
        let portable = try newPortable(engine, source: source)
        return try #require(engine.request("assign-app-record-reference", [
            "app": source, "record": portable, "namespace": namespace, "number": number,
        ]).content)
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
