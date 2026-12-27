import Foundation
import Testing
@testable import VeraFlowMac

@MainActor
struct ManagedTicketExchangeTests {
    @Test(.enabled(if: ProcessInfo.processInfo.environment["VERAFLOW_TICKET_TEST_BIN_DIR"] != nil))
    func sendsBothCasesThroughTheBundledNativeMessagingRelay() async throws {
        let environment = ProcessInfo.processInfo.environment
        let enginePath = try #require(environment["VERAFLOW_MACOS_ENGINE"])
        let appPath = try #require(environment["VERAFLOW_MACOS_APP"])
        let binaries = URL(fileURLWithPath: try #require(environment["VERAFLOW_TICKET_TEST_BIN_DIR"]))
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let suite = "managed-ticket-relay-\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suite))
        defer {
            preferences.removePersistentDomain(forName: suite)
            try? FileManager.default.removeItem(at: directory)
        }
        let source = try fixture(at: appPath)
        func engine() throws -> FormEngine { try FormEngine(engineURL: URL(fileURLWithPath: enginePath)) }
        let client = TicketBridgeClient(executableURL: binaries.appendingPathComponent("veraflow-ticket-broker"),
                                        credentialDirectory: directory.appendingPathComponent("credentials"))
        let relay = binaries.appendingPathComponent("veraflow-ticket-host")
        let model = ManagedAppsModel(store: ManagedAppStore(directory: directory.appendingPathComponent("library"),
                                                             engine: try engine()),
                                     preferences: preferences, makeEngine: engine, ticketTransport: client)
        try model.install(source)
        let code = try await client.pair()
        let paired = try callRelay(relay, command: ["type": "pair", "code": code])
        guard paired["status"] as? String == "paired", let credential = paired["credential"] as? String else {
            throw FormError.invalidReply
        }
        let cases = [("US", "DEMO-0147", "Juniper J-42"), ("CA", "DEMO-CA-0228", "Juniper C-28")]
        for (country, serial, salesModel) in cases {
            let document = UUID().uuidString.lowercased()
            let handshake: [String: Any] = ["type": "poll", "credential": credential,
                                            "targetId": TicketBridgeBinding.fixtureTarget, "document": document]
            let connected = try callRelay(relay, command: handshake)
            #expect(connected["status"] as? String == "connected")
            model.createRecord(in: "outbound")
            let serialInput = try #require(model.form?.fields.first(where: { $0.id == "serial" }))
            let countryInput = try #require(model.form?.fields.first(where: { $0.id == "country" }))
            model.edit(serial, field: serialInput)
            model.edit(country, field: countryInput)
            await model.offerTicketDraft()
            let delivered = try callRelay(relay, command: handshake)
            let data = try JSONSerialization.data(withJSONObject: try #require(delivered["draft"] as? [String: Any]))
            let draft = try JSONDecoder().decode(TicketBridgeDraft.self, from: data)
            #expect(draft.binding.caseID == model.record?.id)
            #expect(draft.binding.serial == serial)
            #expect(draft.fields["customerState"] == (country == "US" ? "California (CA)" : nil))
            #expect(draft.fields["assignee"] == (country == "US" ? "Robin.Example" : nil))

            let operationID = UUID().uuidString.lowercased()
            let claimed = try callRelay(relay, command: ["type": "claim", "credential": credential, "document": document,
                                                                       "requestId": draft.binding.requestID,
                                                                       "operationId": operationID, "readOnly": false])
            #expect(claimed["status"] as? String == "claimed")
            let observation = TicketBridgeObservation(format: "veraflow-ticket-observation", version: 1,
                                                       binding: draft.binding, operationID: operationID,
                                                       observedAt: draft.binding.issuedAt, salesModel: salesModel,
                                                       source: "visible-ticket-field")
            let payload = try JSONSerialization.jsonObject(with: JSONEncoder().encode(observation))
            let received = try callRelay(relay, command: ["type": "return", "credential": credential,
                                                        "document": document, "observation": payload])
            #expect(received["status"] as? String == "received")
            await model.ticketExchange.refresh()
            #expect(model.ticketExchange.candidate?.salesModel == salesModel)
            await model.confirmTicketModel()
            #expect(model.saveProblem == nil)
            #expect(model.form?.fields.first(where: { $0.id == "sales" })?.value == salesModel)
            let status = try await client.status()
            #expect(status.observation == nil)
            model.showHome()
        }
        await client.shutdown()
    }

    private func callRelay(_ executable: URL, command: [String: Any]) throws -> [String: Any] {
        let process = Process()
        let input = Pipe()
        let output = Pipe()
        process.executableURL = executable
        process.arguments = ["chrome-extension://hpihlckcmllenepeloickcbcmpkmggel/"]
        process.standardInput = input
        process.standardOutput = output
        process.standardError = FileHandle.nullDevice
        let json = try JSONSerialization.data(withJSONObject: ["version": 1, "seq": 1, "command": command])
        var size = UInt32(json.count).littleEndian
        var frame = withUnsafeBytes(of: &size) { Data($0) }
        frame.append(json)
        try process.run()
        try input.fileHandleForWriting.write(contentsOf: frame)
        try input.fileHandleForWriting.close()
        let result = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        guard process.terminationStatus == 0, result.count > 4,
              let payload = try JSONSerialization.jsonObject(with: result.dropFirst(4)) as? [String: Any] else {
            throw FormError.invalidReply
        }
        return payload
    }

    @Test func offersFictionalCasesAndAcceptsOnlyTheirReviewedSalesModel() async throws {
        let enginePath = try #require(ProcessInfo.processInfo.environment["VERAFLOW_MACOS_ENGINE"])
        let appPath = try #require(ProcessInfo.processInfo.environment["VERAFLOW_MACOS_APP"])
        let suite = "managed-ticket-test-\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suite))
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(suite)
        defer {
            preferences.removePersistentDomain(forName: suite)
            try? FileManager.default.removeItem(at: directory)
        }
        let source = try fixture(at: appPath)
        func engine() throws -> FormEngine {
            try FormEngine(engineURL: URL(fileURLWithPath: enginePath))
        }
        let bridge = TestTicketTransport()
        let model = ManagedAppsModel(store: ManagedAppStore(directory: directory, engine: try engine()),
                                     preferences: preferences, makeEngine: engine, ticketTransport: bridge)
        try model.install(source)
        let cases = [
            ("US", "DEMO-0147", "Fictional United States", "Juniper J-42"),
            ("CA", "DEMO-CA-0228", "Fictional Canada", "Juniper C-28")
        ]
        for (country, serial, label, salesModel) in cases {
            model.createRecord(in: "outbound")
            let serialInput = try #require(model.form?.fields.first(where: { $0.id == "serial" }))
            let countryInput = try #require(model.form?.fields.first(where: { $0.id == "country" }))
            model.edit(serial, field: serialInput)
            model.edit(country, field: countryInput)
            let original = try #require(model.record)
            await model.offerTicketDraft()
            #expect(model.ticketExchange.problem == nil)
            let offered = await bridge.offered()
            let draft = try #require(offered)
            #expect(draft.binding.caseID == original.id)
            #expect(draft.binding.serial == serial)
            #expect(draft.fields == (country == "US" ? [
                "country": label, "customerState": "California (CA)", "assignee": "Robin.Example",
            ] : ["country": label]))

            model.edit("DEMO-UNRELATED", field: serialInput)
            #expect(model.form?.fields.first(where: { $0.id == "serial" })?.value == serial)
            await bridge.respond(with: "Wrong case", matching: false)
            await model.ticketExchange.refresh()
            #expect(model.ticketExchange.candidate == nil)
            await model.confirmTicketModel()
            #expect(model.form?.fields.first(where: { $0.id == "sales" })?.value == nil)

            await bridge.respond(with: salesModel, matching: true)
            await model.ticketExchange.refresh()
            #expect(model.ticketExchange.candidate?.salesModel == salesModel)
            await model.confirmTicketModel()
            let remaining = await bridge.offered()
            #expect(remaining == nil)
            #expect(model.ticketExchange.publication == nil)
            #expect(model.saveProblem == nil)
            #expect(model.form?.fields.first(where: { $0.id == "sales" })?.value == salesModel)
            #expect(model.record?.id == original.id)
            let saved = try #require(model.record)
            let reopened = ManagedAppsModel(store: ManagedAppStore(directory: directory, engine: try engine()),
                                           preferences: preferences, makeEngine: engine, ticketTransport: bridge)
            reopened.openRecord(saved, in: "outbound")
            #expect(reopened.form?.fields.first(where: { $0.id == "sales" })?.value == salesModel)
            model.showHome()
        }
    }

    @Test func linksReviewedFictionalTicketAndRejectsStaleWrongAndDuplicateReadbacks() async throws {
        let environment = ProcessInfo.processInfo.environment
        let enginePath = try #require(environment["VERAFLOW_MACOS_ENGINE"])
        let appPath = try #require(environment["VERAFLOW_MACOS_APP"])
        let source = try fixture(at: appPath)
        let suite = "managed-ticket-link-\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suite))
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(suite)
        defer {
            preferences.removePersistentDomain(forName: suite)
            try? FileManager.default.removeItem(at: directory)
        }
        func engine() throws -> FormEngine { try FormEngine(engineURL: URL(fileURLWithPath: enginePath)) }
        let store = ManagedAppStore(directory: directory, engine: try engine())
        let model = ManagedAppsModel(store: store, preferences: preferences, makeEngine: engine, ticketTransport: nil)
        try model.install(source)
        func create(_ model: ManagedAppsModel, serial: String = "DEMO-0147") throws {
            model.createRecord(in: "outbound")
            let serialInput = try #require(model.form?.fields.first(where: { $0.id == "serial" }))
            model.edit(serial, field: serialInput)
            #expect(model.canExportRecord)
        }
        func readback(age: TimeInterval = 0, canada: Bool = false) throws -> String {
            let row = canada ? "0228" : "0147"
            let detail = canada ? "DEMO-CA-0228" : "DEMO-0147"
            let packet: [String: Any] = [
                "format": "veraflow-existing-ticket-readback", "version": 1,
                "observationId": UUID().uuidString.lowercased(),
                "observedAt": Int(Date().addingTimeInterval(-age).timeIntervalSince1970 * 1000),
                "targetId": TicketBridgeBinding.fixtureTarget, "pathId": canada ? "fixture-ca-0228" : "fixture-us-0147",
                "ticketNumber": "DEMO-TK-\(row)", "status": "Open", "assignee": "Robin.Example",
                "details": [["serial": detail, "salesModel": "Juniper J-42", "status": "Under review"],
                            ["serial": "DEMO-0148", "salesModel": "Cedar Q-19", "status": "Awaiting details"]],
            ]
            return String(decoding: try JSONSerialization.data(withJSONObject: packet), as: UTF8.self)
        }
        try create(model)
        let original = try #require(model.record)
        #expect(throws: (any Error).self) { try model.reviewExistingTicket(readback(age: 86_401)) }
        #expect(throws: (any Error).self) { try model.reviewExistingTicket(readback(canada: true)) }
        #expect(model.record?.ticketLink == nil)

        let ticket = try readback()
        try model.reviewExistingTicket(ticket)
        let obsolete = try #require(model.existingTicketReview)
        let country = try #require(model.form?.fields.first(where: { $0.id == "country" }))
        model.edit("US", field: country)
        #expect(throws: ManagedAppStoreError.changed) { try model.confirmExistingTicket(obsolete) }
        try model.reviewExistingTicket(ticket)
        try model.confirmExistingTicket(#require(model.existingTicketReview))
        let linked = try #require(model.record)
        let details = try #require(linked.ticketLink?.detailIds)
        #expect(linked.id == original.id)
        #expect(linked.reference == original.reference)
        #expect(linked.title == "DEMO-TK-0147")
        let archive = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: directory.appendingPathComponent("store.json"))) as? [String: Any])
        #expect(archive["version"] as? Int == 4)
        #expect(details.map(\.serial) == ["DEMO-0147", "DEMO-0148"])
        #expect(Set(details.map(\.id)).count == 2)

        let reloaded = ManagedAppStore(directory: directory, engine: try engine())
        let transport = TestTicketTransport()
        let reopened = ManagedAppsModel(store: reloaded, preferences: preferences, makeEngine: engine, ticketTransport: transport)
        let savedApp = try #require(reloaded.apps.first)
        let savedRecord = try #require(savedApp.records.first)
        reopened.openRecord(savedRecord, in: "outbound")
        #expect(reopened.record?.ticketLink?.detailIds == details)
        var opened: URL?
        try reopened.openLinkedTicket { opened = $0 }
        #expect(opened?.absoluteString == "http://127.0.0.1:4176/service-access/fixture-us-0147")
        let sales = try #require(reopened.form?.fields.first(where: { $0.id == "sales" }))
        reopened.edit("Reviewed locally", field: sales)
        #expect(reopened.record?.ticketLink?.detailIds == details)

        try create(reopened)
        let prior = try #require(reopened.record)
        var openedDuplicate = false
        await reopened.startTicketLookup(accessNumber: "DEMO-TK-0147") { _ in openedDuplicate = true }
        #expect(!openedDuplicate)
        #expect(reopened.ticketLookup == nil)
        #expect(try await transport.status().lookup == nil)
        #expect(reopened.record == prior)
        #expect(reopened.problem == ManagedAppStoreError.duplicateTicketLink.errorDescription)
        try reopened.reviewExistingTicket(readback())
        let duplicate = try #require(reopened.existingTicketReview)
        #expect(throws: ManagedAppStoreError.duplicateTicketLink) { try reopened.confirmExistingTicket(duplicate) }
        #expect(reopened.record?.ticketLink == nil)
        let records = try #require(reloaded.apps.first?.records)
        #expect(records.filter { $0.ticketLink != nil }.map(\.id) == [original.id])

        let candidate = try #require(reopened.record)
        let time = Int(Date().timeIntervalSince1970 * 1000)
        let number = "DEMO-TK-7401"
        let path = "fixture-created-k6p8d"
        var created = try #require(JSONSerialization.jsonObject(with: Data(ticket.utf8)) as? [String: Any])
        created["observationId"] = UUID().uuidString.lowercased()
        created["observedAt"] = time
        created["ticketNumber"] = number
        created["pathId"] = path
        func packet() throws -> String {
            String(decoding: try JSONSerialization.data(withJSONObject: created), as: UTF8.self)
        }
        #expect(throws: (any Error).self) { try reopened.reviewExistingTicket(packet()) }
        created["creation"] = [
            "binding": [
                "caseId": candidate.id, "detailId": UUID().uuidString.lowercased(),
                "requestId": UUID().uuidString.lowercased(), "targetId": TicketBridgeBinding.fixtureTarget,
                "serial": "DEMO-0147", "issuedAt": time - 3000,
            ],
            "operationId": UUID().uuidString.lowercased(),
            "notice": ["ticketNumber": number, "observedAt": time - 2000],
            "list": ["ticketNumber": number, "pathId": path, "observedAt": time - 1000],
        ] as [String: Any]
        let createdReadback = try packet()
        try create(reopened)
        #expect(throws: (any Error).self) { try reopened.reviewExistingTicket(createdReadback) }
        reopened.openRecord(candidate, in: "outbound")
        try reopened.reviewExistingTicket(createdReadback)
        let createdReview = try #require(reopened.existingTicketReview)
        #expect(createdReview.readback.creation?.binding.caseID == candidate.id)
        try reopened.confirmExistingTicket(createdReview)
        let createdStore = ManagedAppStore(directory: directory, engine: try engine())
        let createdModel = ManagedAppsModel(store: createdStore, preferences: preferences, makeEngine: engine, ticketTransport: nil)
        let savedCreated = try #require(createdStore.apps.first?.records.first { $0.id == candidate.id })
        createdModel.openRecord(savedCreated, in: "outbound")
        #expect(createdModel.record?.title == number)
        #expect(createdModel.record?.reference == candidate.reference)
        #expect(createdModel.record?.ticketLink?.readback.creation == createdReview.readback.creation)
        let upgradedArchive = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: directory.appendingPathComponent("store.json"))) as? [String: Any])
        #expect(upgradedArchive["version"] as? Int == 5)
        try createdModel.openLinkedTicket { opened = $0 }
        #expect(opened?.absoluteString == "http://127.0.0.1:4176/service-access/\(path)")

        let appID = try #require(createdModel.appID)
        let originalLink = try #require(createdStore.apps.first?.records.first { $0.id == original.id })
        created.removeValue(forKey: "creation")
        created["observationId"] = UUID().uuidString.lowercased()
        created["lookup"] = [
            "request": [
                "caseId": original.id, "requestId": UUID().uuidString.lowercased(),
                "targetId": TicketBridgeBinding.fixtureTarget, "issuedAt": time - 3000,
                "ticketNumber": number,
            ],
            "list": ["ticketNumber": number, "pathId": path, "observedAt": time - 1000],
        ] as [String: Any]
        let replacement = try packet()
        #expect(throws: ManagedAppStoreError.duplicateTicketLink) {
            try createdStore.linkExistingTicket(appID: appID, workspaceID: "outbound", expected: originalLink,
                                                readback: replacement, replacing: true)
        }
        try createdStore.reload()
        #expect(createdStore.apps.first?.records.first { $0.id == original.id } == originalLink)
        createdModel.unlinkTicket()
        #expect(createdModel.record?.id == candidate.id)
        #expect(createdModel.record?.reference == candidate.reference)
        #expect(createdModel.record?.ticketLink == nil)
        #expect(createdModel.form?.fields.first { $0.id == "serial" }?.value == "DEMO-0147")
        let replaced = try createdStore.linkExistingTicket(appID: appID, workspaceID: "outbound", expected: originalLink,
                                                          readback: replacement, replacing: true)
        #expect(replaced.id == original.id)
        #expect(replaced.reference == original.reference)
        #expect(replaced.title == number)
        let recovered = ManagedAppStore(directory: directory, engine: try engine())
        let originalAgain = try #require(recovered.apps.first?.records.first { $0.id == original.id })
        let removedAgain = try #require(recovered.apps.first?.records.first { $0.id == candidate.id })
        #expect(originalAgain.ticketLink?.readback.pathId == path)
        #expect(removedAgain.ticketLink == nil)
        createdModel.openRecord(originalAgain, in: "outbound")
        #expect(createdModel.form?.fields.first { $0.id == "sales" }?.value == "Reviewed locally")
        try createdModel.openLinkedTicket { opened = $0 }
        #expect(opened?.lastPathComponent == path)

        let unaffected = try #require(recovered.apps.first?.records).filter { $0.id != candidate.id }
        createdModel.openRecord(removedAgain, in: "outbound")
        createdModel.removeRecord(originalAgain)
        #expect(createdModel.record?.id == candidate.id)
        createdModel.removeRecord(removedAgain)
        #expect(createdModel.route == .workspace("outbound"))
        try recovered.reload()
        #expect(recovered.apps.first?.records == unaffected)
        try create(createdModel)
        #expect(createdModel.record?.id != candidate.id)
    }

    @Test func retainsPendingAccessNumberAcrossReopenAndLinksVerifiedLookup() throws {
        let environment = ProcessInfo.processInfo.environment
        let enginePath = try #require(environment["VERAFLOW_MACOS_ENGINE"])
        let appPath = try #require(environment["VERAFLOW_MACOS_APP"])
        let suite = "managed-ticket-lookup-\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suite))
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(suite)
        defer {
            preferences.removePersistentDomain(forName: suite)
            try? FileManager.default.removeItem(at: directory)
        }
        func engine() throws -> FormEngine { try FormEngine(engineURL: URL(fileURLWithPath: enginePath)) }
        let store = ManagedAppStore(directory: directory, engine: try engine())
        let model = ManagedAppsModel(store: store, preferences: preferences, makeEngine: engine, ticketTransport: nil)
        try model.install(fixture(at: appPath))
        model.createRecord(in: "outbound")
        model.edit("DEMO-CA-0228", field: try #require(model.form?.fields.first { $0.id == "serial" }))
        let original = try #require(model.record)
        let appID = try #require(model.appID)
        _ = try store.updatePendingTicket(appID: appID, expected: original,
                                          pending: ManagedPendingTicket(accessNumber: nil, submitted: true))

        let reopenedBeforeSubmission = ManagedAppStore(directory: directory, engine: try engine())
        let preparing = ManagedAppsModel(store: reopenedBeforeSubmission, preferences: preferences,
                                         makeEngine: engine, ticketTransport: nil)
        let awaitingNumber = try #require(reopenedBeforeSubmission.apps.first?.records.first)
        preparing.openRecord(awaitingNumber, in: "outbound")
        #expect(preparing.ticketOfferBlocker != nil)
        #expect(preparing.canResumeTicketPreparation)
        preparing.resumeTicketPreparation()
        let resumed = try #require(preparing.record)
        #expect(resumed.pendingTicket == nil)
        #expect(resumed.id == original.id)
        #expect(resumed.reference == original.reference)
        #expect(resumed.portable == original.portable)
        #expect(preparing.ticketOfferBlocker == nil)
        #expect(!preparing.canResumeTicketPreparation)
        _ = try reopenedBeforeSubmission.updatePendingTicket(appID: appID, expected: resumed,
                                                              pending: ManagedPendingTicket(accessNumber: "DEMO-TK-7402", submitted: true))

        let restored = ManagedAppStore(directory: directory, engine: try engine())
        let pending = try #require(restored.apps.first?.records.first)
        #expect(pending.pendingTicket?.accessNumber == "DEMO-TK-7402")
        #expect(pending.pendingTicket?.submitted == true)
        #expect(pending.id == original.id)
        #expect(pending.reference == original.reference)
        #expect(throws: ManagedAppStoreError.invalidRecord) {
            try restored.updatePendingTicket(appID: appID, expected: pending, pending: nil)
        }
        let time = Int(Date().timeIntervalSince1970 * 1000)
        let number = "DEMO-TK-7402"
        let path = "fixture-created-v3m2q"
        let readback: [String: Any] = [
            "format": "veraflow-existing-ticket-readback", "version": 1,
            "observationId": UUID().uuidString.lowercased(), "observedAt": time,
            "targetId": TicketBridgeBinding.fixtureTarget, "ticketNumber": number, "pathId": path,
            "status": "Open", "assignee": "Taylor.Example",
            "details": [["serial": "DEMO-CA-0228", "salesModel": "Juniper C-28", "status": "Under review"]],
            "lookup": [
                "request": [
                    "requestId": UUID().uuidString.lowercased(), "caseId": pending.id,
                    "targetId": TicketBridgeBinding.fixtureTarget, "issuedAt": time - 2000, "ticketNumber": number,
                ],
                "list": ["ticketNumber": number, "pathId": path, "observedAt": time - 1000],
            ],
        ]
        let encoded = String(decoding: try JSONSerialization.data(withJSONObject: readback), as: UTF8.self)
        let linked = try restored.linkExistingTicket(appID: appID, workspaceID: "outbound", expected: pending, readback: encoded)
        #expect(linked.id == original.id)
        #expect(linked.reference == original.reference)
        #expect(linked.title == number)
        #expect(linked.pendingTicket == nil)
        let reopenedStore = ManagedAppStore(directory: directory, engine: try engine())
        let reopened = ManagedAppsModel(store: reopenedStore, preferences: preferences, makeEngine: engine, ticketTransport: nil)
        reopened.openRecord(try #require(reopenedStore.apps.first?.records.first), in: "outbound")
        #expect(reopened.form?.fields.first { $0.id == "sales" }?.value == "Juniper C-28")
        var opened: URL?
        try reopened.openLinkedTicket { opened = $0 }
        #expect(opened?.lastPathComponent == path)
    }

    @Test func lookupReusesAnAcknowledgedTabAndOpensChromeOnlyAsFallback() async throws {
        let environment = ProcessInfo.processInfo.environment
        let enginePath = try #require(environment["VERAFLOW_MACOS_ENGINE"])
        let appPath = try #require(environment["VERAFLOW_MACOS_APP"])
        let source = try fixture(at: appPath)
        func engine() throws -> FormEngine { try FormEngine(engineURL: URL(fileURLWithPath: enginePath)) }
        for ready in [true, false] {
            let suite = "managed-ticket-tab-\(UUID().uuidString)"
            let preferences = try #require(UserDefaults(suiteName: suite))
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent(suite)
            defer {
                preferences.removePersistentDomain(forName: suite)
                try? FileManager.default.removeItem(at: directory)
            }
            let transport = TestTicketTransport(lookupTabReady: ready)
            let store = ManagedAppStore(directory: directory, engine: try engine())
            let model = ManagedAppsModel(store: store, preferences: preferences, makeEngine: engine,
                                         ticketTransport: transport)
            try model.install(source)
            model.createRecord(in: "outbound")
            var opened: [URL] = []
            await model.startTicketLookup(accessNumber: "DEMO-TK-0147") { opened.append($0) }
            #expect(model.ticketLookup?.request.reuseTab == true)
            #expect(model.record?.pendingTicket?.accessNumber == "DEMO-TK-0147")
            #expect(opened == (ready ? [] : [ManagedExistingTicketBrowser.fixtureListURL]))
            #expect(model.ticketLookupNeedsTabSelection == !ready)
            await model.cancelTicketLookup()
            #expect(!model.ticketLookupNeedsTabSelection)
            #expect(model.record?.pendingTicket?.accessNumber == "DEMO-TK-0147")
        }
    }

    private func fixture(at path: String) throws -> String {
        let data = try Data(contentsOf: URL(fileURLWithPath: path))
        var package = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
        var templates = try #require(package["templates"] as? [[String: Any]])
        let template = try #require(templates.first?["source"] as? String)
        templates[0]["source"] = template.replacingOccurrences(
            of: "fields: {reference:",
            with: "fields: {serial: {type: 'text', optional: true}, sales: {type: 'text', optional: true}, country: {type: 'text', optional: true}, reference:"
        )
        package["templates"] = templates
        package["experience"] = [
            "name": "Fictional ticket exchange",
            "summary": "Verify fictional bridge cases.",
            "icon": "link",
            "home": ["id": "home", "title": "Fictional cases", "summary": "Prepare a case.", "cards": []],
            "workspaces": [[
                "id": "outbound", "icon": "link", "summary": "Prepare the case.",
                "sections": [["id": "fields", "title": "Case fields", "fields": ["serial", "sales", "country"]]],
                "links": [],
                "ticketProfile": [
                    "target": TicketBridgeBinding.fixtureTarget, "serialField": "serial", "salesModelField": "sales",
                    "serials": ["DEMO-0147", "DEMO-CA-0228"],
                    "writes": [
                        ["key": "country", "field": "country", "required": true,
                         "labels": ["US": "Fictional United States", "CA": "Fictional Canada"]],
                        ["key": "customerState", "constant": "California (CA)", "when": ["field": "country", "equals": "US"]],
                        ["key": "assignee", "constant": "Robin.Example", "when": ["field": "country", "equals": "US"]],
                    ],
                ],
            ]],
        ] as [String: Any]
        return String(decoding: try JSONSerialization.data(withJSONObject: package), as: UTF8.self)
    }
}

private actor TestTicketTransport: TicketBridgeTransport {
    private var draft: TicketBridgeDraft?
    private var observation: TicketBridgeObservation?
    private var lookup: ManagedTicketLookupRequest?
    private let lookupTabReady: Bool

    init(lookupTabReady: Bool = false) { self.lookupTabReady = lookupTabReady }

    func status() async throws -> TicketBridgeView {
        TicketBridgeView(paired: true, connected: true, requestID: draft?.binding.requestID,
                         observation: observation, status: observation == nil ? "available" : "received",
                         lookup: lookup, lookupTabReady: lookup != nil && lookupTabReady)
    }

    func pair() async throws -> String { "123456abcdef" }
    func publish(_ draft: TicketBridgeDraft) async throws { self.draft = draft; observation = nil }
    func publishLookup(_ lookup: ManagedTicketLookupRequest) async throws { self.lookup = lookup }
    func revoke(_ requestID: String) async throws {
        if draft?.binding.requestID == requestID { draft = nil; observation = nil }
        if lookup?.requestId == requestID { lookup = nil }
    }
    func unpair() async throws { draft = nil; observation = nil; lookup = nil }
    func offered() -> TicketBridgeDraft? { draft }

    func respond(with model: String, matching: Bool) {
        guard let binding = draft?.binding else { return }
        let different = TicketBridgeBinding(caseID: UUID().uuidString, detailID: binding.detailID,
                                            requestID: binding.requestID, targetID: binding.targetID,
                                            serial: binding.serial, issuedAt: binding.issuedAt)
        observation = TicketBridgeObservation(format: "veraflow-ticket-observation", version: 1,
                                               binding: matching ? binding : different, operationID: UUID().uuidString,
                                               observedAt: binding.issuedAt, salesModel: model, source: "visible-ticket-field")
    }
}
