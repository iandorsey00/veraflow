import AppKit
import Combine
import Foundation
import UniformTypeIdentifiers

let managedAppFileType = UTType(exportedAs: "com.veraflow.application-package", conformingTo: .json)

@MainActor
final class ManagedAppsModel: ObservableObject {
    enum Route: Hashable {
        case launcher
        case home
        case workspace(String)
        case record(workspace: String, id: String)

        var workspaceID: String? {
            switch self {
            case .workspace(let id), .record(let id, _): return id
            case .launcher, .home: return nil
            }
        }
    }

    struct DefaultsEditor: Identifiable {
        let id = UUID()
        let appID: String
        let workspaceID: String
        let fields: [ManagedAppExperience.DefaultField]
        let values: [String: String]
    }

    struct ExistingTicketReview: Identifiable {
        let appID: String
        let workspaceID: String
        let expected: ManagedAppRecord
        let readbackText: String
        let readback: ManagedExistingTicketReadback

        var id: String { readback.id }
    }

    enum TicketLookupIntent: Equatable {
        case link, synchronize, replace
    }

    struct TicketLookup {
        let request: ManagedTicketLookupRequest
        let appID: String
        let workspaceID: String
        let expected: ManagedAppRecord
        let intent: TicketLookupIntent
    }

    @Published private(set) var appID: String?
    @Published private(set) var route: Route = .launcher
    @Published private(set) var form: FormSnapshot?
    @Published private(set) var drafts: [String: String] = [:]
    @Published private(set) var fieldErrors: [String: String] = [:]
    @Published private(set) var output: PreparedOutput?
    @Published private(set) var actionProblem: String?
    @Published private(set) var saveProblem: String?
    @Published var problem: String?
    @Published var notice: String?
    @Published var defaultsEditor: DefaultsEditor?
    @Published var existingTicketReview: ExistingTicketReview?
    @Published private(set) var ticketLookup: TicketLookup?
    @Published private(set) var ticketLookupNeedsTabSelection = false
    @Published private(set) var startingTicketLookup = false

    private let store: ManagedAppStore
    private let preferences: UserDefaults
    private let makeEngine: () throws -> FormEngine
    private let ticketTransport: (any TicketBridgeTransport)?
    private var activeEngine: FormEngine?
    private var storeChanges: AnyCancellable?
    private var ticketChanges: AnyCancellable?
    private var pendingDraft: (entry: ManagedAppRecord, initialValues: [String: String])?
    let ticketExchange: ManagedTicketExchange
    private static let lastAppKey = "lastManagedApp"

    init(
        store: ManagedAppStore = ManagedAppStore(),
        preferences: UserDefaults = .standard,
        makeEngine: @escaping () throws -> FormEngine = { try FormEngine() },
        ticketTransport: (any TicketBridgeTransport)? = TicketBridgeClient.bundled()
    ) {
        self.store = store
        self.preferences = preferences
        self.makeEngine = makeEngine
        self.ticketTransport = ticketTransport
        ticketExchange = ManagedTicketExchange(transport: ticketTransport)
        storeChanges = store.objectWillChange.sink { [weak self] _ in self?.objectWillChange.send() }
        ticketChanges = ticketExchange.objectWillChange.sink { [weak self] _ in self?.objectWillChange.send() }
        if let id = preferences.string(forKey: Self.lastAppKey),
           store.apps.contains(where: { $0.id == id }) {
            appID = id
            route = .home
        }
    }

    var apps: [ManagedAppEntry] { store.apps }
    var app: ManagedAppEntry? { apps.first { $0.id == appID } }
    var libraryError: String? { store.loadError }

    var record: ManagedAppRecord? {
        guard case .record(_, let id) = route else { return nil }
        if let pendingDraft, pendingDraft.entry.id == id { return pendingDraft.entry }
        return app?.records.first { $0.id == id }
    }

    var isPendingDraft: Bool { pendingDraft != nil }
    var canExportRecord: Bool { record != nil && !isPendingDraft }
    var canRemoveRecord: Bool {
        canExportRecord && saveProblem == nil && !ticketExchange.locked &&
            ticketLookup == nil && !startingTicketLookup
    }
    var ticketOfferBlocker: String? {
        if !canExportRecord || saveProblem != nil {
            return String(localized: "Save this case before offering it to Chrome.")
        }
        if !drafts.isEmpty {
            return String(localized: "Resolve the marked fields before offering this case to Chrome.")
        }
        if startingTicketLookup || ticketLookup != nil {
            return String(localized: "Finish or cancel the ticket lookup before offering this case.")
        }
        if record?.pendingTicket != nil {
            return String(localized: "This case is waiting for a ticket link.")
        }
        return nil
    }

    var canResumeTicketPreparation: Bool {
        guard let record, record.ticketLink == nil, let pending = record.pendingTicket,
              pending.accessNumber == nil, !isPendingDraft, !ticketExchange.locked else { return false }
        return ticketLookup == nil && !startingTicketLookup && saveProblem == nil
    }
    var canLinkExistingTicket: Bool {
        guard let record, let workspaceID = route.workspaceID else { return false }
        return record.ticketLink == nil && !isPendingDraft && !ticketExchange.locked &&
            saveProblem == nil && drafts.isEmpty && layout(workspaceID)?.ticketProfile != nil
    }
    var canChangeTicketLink: Bool {
        guard let workspaceID = route.workspaceID, layout(workspaceID)?.ticketProfile != nil else { return false }
        return record?.ticketLink != nil && ticketLookup == nil && !startingTicketLookup &&
            !ticketExchange.locked && drafts.isEmpty && saveProblem == nil
    }
    var ticketEntryWorkspace: String? {
        guard ticketExchange.available else { return nil }
        return app?.manifest.experience.workspaces.first { $0.ticketProfile != nil }?.id
    }
    var hasNumberedApps: Bool { apps.contains { $0.manifest.recordReference != nil } }
    var hasLibraryDefaults: Bool { defaultWorkspace != nil }

    private var defaultWorkspace: ManagedAppExperience.Workspace? {
        let configured = app?.manifest.experience.workspaces.filter { $0.libraryDefaults?.isEmpty == false }
        return configured?.first(where: { $0.id == route.workspaceID }) ?? configured?.first
    }

    func editLibraryDefaults() {
        guard let app, let workspace = defaultWorkspace, let fields = workspace.libraryDefaults else { return }
        let stored = app.recordDefaults?[workspace.id] ?? [:]
        let values = fields.reduce(into: [String: String]()) { values, field in
            if let value = stored[field.id], field.accepts(value) {
                values[field.id] = value
            }
        }
        defaultsEditor = DefaultsEditor(appID: app.id, workspaceID: workspace.id, fields: fields,
                                        values: values)
    }

    func saveLibraryDefaults(_ values: [String: String], editor: DefaultsEditor) {
        let cleaned = values.mapValues { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.value.isEmpty }
        do {
            try store.saveRecordDefaults(cleaned, appID: editor.appID, workspaceID: editor.workspaceID)
            defaultsEditor = nil
        } catch {
            defaultsEditor = nil
            problem = error.localizedDescription
        }
    }

    func workspace(_ id: String) -> ManagedAppWorkspace? {
        app?.manifest.workspaces.first { $0.id == id }
    }

    func layout(_ id: String) -> ManagedAppExperience.Workspace? {
        app?.manifest.experience.workspaces.first { $0.id == id }
    }

    func records(in workspaceID: String, matching search: String = "") -> [ManagedAppRecord] {
        guard let app, let destination = workspace(workspaceID) else { return [] }
        let query = search.trimmingCharacters(in: .whitespacesAndNewlines)
        return app.records.filter { record in
            workspace(record.workspaceID)?.record == destination.record &&
                (query.isEmpty || [record.title, record.subtitle, record.reference, record.reference.map(Self.abbreviate)]
                    .compactMap { $0 }.contains { $0.localizedStandardContains(query) })
        }.sorted { $0.updatedAt > $1.updatedAt }
    }

    var ambiguousReferences: Set<String> {
        var seen: Set<String> = []
        var ambiguous: Set<String> = []
        let records = apps.flatMap(\.records) + [pendingDraft?.entry].compactMap { $0 }
        for reference in records.compactMap(\.reference) {
            let short = Self.abbreviate(reference)
            if !seen.insert(short).inserted { ambiguous.insert(short) }
        }
        return ambiguous
    }

    func displayTitle(for record: ManagedAppRecord, disambiguating ambiguous: Set<String>? = nil) -> String {
        guard let reference = record.reference, record.title == reference else { return record.title }
        let short = Self.abbreviate(reference)
        return (ambiguous ?? ambiguousReferences).contains(short) ? reference : short
    }

    nonisolated private static func abbreviate(_ reference: String) -> String {
        let parts = reference.split(separator: "-")
        guard parts.count == 3 else { return reference }
        return "\(parts[0])-\(parts[2])"
    }

    func choosePackage() -> Bool {
        let panel = NSOpenPanel()
        panel.title = String(localized: "Open VeraFlow App Package")
        panel.allowedContentTypes = [managedAppFileType, .json]
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        guard panel.runModal() == .OK, let url = panel.url else { return false }
        return installPackage(at: url)
    }

    @discardableResult
    func installPackage(at url: URL) -> Bool {
        do {
            try install(Self.readFile(url))
            if url.pathExtension.lowercased() == "vfa",
               let icon = managedAppArtwork(app?.manifest.experience.iconPNG, maxPixelSize: 512) {
                let access = url.startAccessingSecurityScopedResource()
                defer { if access { url.stopAccessingSecurityScopedResource() } }
                if FileManager.default.isWritableFile(atPath: url.path) {
                    _ = NSWorkspace.shared.setIcon(icon, forFile: url.path, options: [])
                }
            }
            return true
        } catch {
            problem = error.localizedDescription
            return false
        }
    }

    func install(_ source: String) throws {
        guard canLeave() else { throw FormError.message(String(localized: "Save the current draft before opening another App.")) }
        let entry = try store.install(source)
        openApp(entry.id)
        notice = String(localized: "\(entry.manifest.experience.name) is ready.")
    }

    func confirmRecordReferenceRecovery() {
        guard canLeave() else { return }
        let dialog = NSAlert()
        dialog.messageText = String(localized: "Start a new Record reference namespace?")
        dialog.informativeText = String(localized: "This applies to the entire managed App library. Existing Records keep their references. Future Records start at one in a new namespace.")
        dialog.addButton(withTitle: String(localized: "Cancel"))
        dialog.addButton(withTitle: String(localized: "Start New Namespace"))
        guard dialog.runModal() == .alertSecondButtonReturn else { return }
        do {
            let namespace = try store.rotateRecordReferenceNamespace()
            let confirmation = NSAlert()
            confirmation.messageText = String(localized: "New namespace \(namespace) is ready")
            confirmation.informativeText = String(localized: "The next new Record will start at sequence 1. Existing Records keep their references.")
            confirmation.runModal()
        } catch {
            problem = error.localizedDescription
        }
    }

    func openApp(_ id: String) {
        guard apps.contains(where: { $0.id == id }), canLeave() else { return }
        preferences.set(id, forKey: Self.lastAppKey)
        appID = id
        leaveRecord(for: .home)
    }

    func showLauncher() {
        guard canLeave() else { return }
        appID = nil
        preferences.removeObject(forKey: Self.lastAppKey)
        leaveRecord(for: .launcher)
    }

    func showHome() {
        guard appID != nil, canLeave() else { return }
        leaveRecord(for: .home)
    }

    func showWorkspace(_ id: String) {
        guard workspace(id) != nil, canLeave() else { return }
        leaveRecord(for: .workspace(id))
    }

    func createRecord(in workspaceID: String) {
        guard let app, canLeave() else { return }
        do {
            let engine = try makeEngine()
            let reply = try engine.request("create-app-record", ["app": app.source, "workspace": workspaceID])
            guard let initial = reply.form else { throw FormError.invalidReply }
            let snapshot = try applyingLibraryDefaults(to: initial, in: workspaceID, using: engine)
            guard let content = try engine.request("save").content else { throw FormError.invalidReply }
            let entry = try store.beginDraft(
                appID: app.id, workspaceID: workspaceID, portable: content, title: snapshot.title
            )
            let saved = try Self.open(app.source, entry.portable, workspaceID, using: engine)
            activate(saved, engine: engine, entry: entry, workspaceID: workspaceID, pending: true)
        } catch { problem = error.localizedDescription }
    }

    func openRecord(_ entry: ManagedAppRecord, in workspaceID: String) {
        guard canLeave(), let app else { return }
        let pending = pendingDraft?.entry.id == entry.id
        guard let current = pending ? pendingDraft?.entry : app.records.first(where: { $0.id == entry.id }) else { return }
        do {
            let engine = try makeEngine()
            let snapshot = try Self.open(app.source, current.portable, workspaceID, using: engine)
            activate(snapshot, engine: engine, entry: current, workspaceID: workspaceID, pending: pending)
        } catch { problem = error.localizedDescription }
    }

    func navigateRecord(to workspaceID: String) {
        guard let record else { return }
        openRecord(record, in: workspaceID)
    }

    func value(for field: FormField) -> String {
        drafts[field.id] ?? field.value ?? ""
    }

    func edit(_ value: String, field: FormField) {
        guard !ticketExchange.locked, let activeEngine, let current = form?.fields.first(where: { $0.id == field.id }),
              value != self.value(for: current) else { return }
        let previous = form
        output = nil
        notice = nil
        actionProblem = nil
        let input: Any = value.isEmpty && (!field.optional || !field.options.isEmpty) ? NSNull() : value
        do {
            guard let snapshot = try activeEngine.request("edit", ["field": field.id, "value": input]).form else {
                throw FormError.invalidReply
            }
            form = snapshot
            drafts.removeValue(forKey: field.id)
            fieldErrors.removeValue(forKey: field.id)
            if let previous, let workspaceID = route.workspaceID {
                do {
                    form = try applyingLibraryDefaults(to: snapshot, in: workspaceID, using: activeEngine, after: previous)
                } catch { problem = error.localizedDescription }
            }
        } catch {
            drafts[field.id] = value
            fieldErrors[field.id] = error.localizedDescription
        }
        persistDraft()
    }

    private func applyingLibraryDefaults(
        to snapshot: FormSnapshot, in workspaceID: String, using engine: FormEngine, after previous: FormSnapshot? = nil
    ) throws -> FormSnapshot {
        guard let defaults = app?.recordDefaults?[workspaceID],
              let defaultFields = layout(workspaceID)?.libraryDefaults else { return snapshot }
        let previouslyVisible = Set(previous?.fields.map(\.id) ?? [])
        var updated = snapshot
        for field in defaultFields {
            guard let value = defaults[field.id], field.accepts(value),
                  let visible = updated.fields.first(where: { $0.id == field.id }) else { continue }
            if previous != nil && (previouslyVisible.contains(field.id) || !(visible.value ?? "").isEmpty || drafts[field.id] != nil) {
                continue
            }
            guard visible.value != value else { continue }
            guard let next = try engine.request("edit", ["field": field.id, "value": value]).form else {
                throw FormError.invalidReply
            }
            updated = next
        }
        return updated
    }

    func selectOutput(_ id: String) {
        guard let activeEngine else { return }
        do {
            guard let snapshot = try activeEngine.request("output", ["id": id]).form else {
                throw FormError.invalidReply
            }
            form = snapshot
            output = nil
            actionProblem = nil
        } catch { actionProblem = error.localizedDescription }
    }

    func prepareOutput() {
        guard let activeEngine else { return }
        output = nil
        notice = nil
        guard !hasVisibleInvalidInputs else {
            actionProblem = String(localized: "Correct the marked fields before preparing an output.")
            return
        }
        do {
            guard let result = try activeEngine.request("prepare-output").output else { throw FormError.invalidReply }
            output = result
            actionProblem = nil
        } catch { actionProblem = error.localizedDescription }
    }

    func copyOutput() {
        guard let output else { return }
        let pasteboard = NSPasteboard.general
        pasteboard.clearContents()
        if pasteboard.setString(output.clipboardText, forType: .string) {
            notice = String(localized: "Copied to clipboard.")
        } else {
            actionProblem = String(localized: "The clipboard could not be updated.")
        }
    }

    func verify(_ value: String, fieldID: String) {
        guard !ticketExchange.locked, let activeEngine else { return }
        do {
            let reply = try activeEngine.request("verify", ["field": fieldID, "value": value])
            guard let snapshot = reply.form else { throw FormError.invalidReply }
            form = snapshot
            output = nil
            actionProblem = nil
            notice = reply.matched == true ? String(localized: "Value verified.") :
                String(localized: "The values differ. The existing answer was kept.")
            persistDraft()
        } catch { actionProblem = error.localizedDescription }
    }

    func canLeave() -> Bool {
        guard !startingTicketLookup, ticketLookup == nil else {
            problem = String(localized: "Cancel the ticket lookup before switching cases. Your case and Access number are saved.")
            return false
        }
        guard !ticketExchange.locked else {
            problem = String(localized: "Withdraw the Chrome offer or review its result before changing cases.")
            return false
        }
        return canQuit()
    }

    func canQuit() -> Bool {
        if saveProblem != nil { persistDraft() }
        return saveProblem == nil
    }

    func offerTicketDraft() async {
        guard !ticketExchange.locked, canQuit(), ticketOfferBlocker == nil, let record, let form,
              record.ticketLink == nil, let workspaceID = route.workspaceID,
              let profile = layout(workspaceID)?.ticketProfile else { return }
        do {
            try store.reload()
            guard self.record == record else { throw ManagedAppStoreError.changed }
            let draft = try profile.draft(for: record.id, fields: form.fields)
            await ticketExchange.publish(.init(draft: draft, record: record, profile: profile,
                previousModel: form.fields.first(where: { $0.id == profile.salesModelField })?.value))
        } catch { ticketExchange.show(error) }
    }

    func resumeTicketPreparation() {
        guard canResumeTicketPreparation, let appID, let record else { return }
        do {
            _ = try store.updatePendingTicket(appID: appID, expected: record, pending: nil)
            notice = String(localized: "Case ready to offer to Chrome again.")
        } catch {
            problem = error.localizedDescription
        }
    }

    func confirmTicketModel() async {
        await ticketExchange.confirm { publication, observation in
            try store.reload()
            guard record == publication.record, let activeEngine,
                  let workspaceID = route.workspaceID, layout(workspaceID)?.ticketProfile == publication.profile else {
                throw ManagedAppStoreError.changed
            }
            let reply = try activeEngine.request("accept-ticket-model", [
                "value": observation.salesModel, "requestId": observation.binding.requestID, "operationId": observation.operationID,
            ])
            guard let snapshot = reply.form else { throw FormError.invalidReply }
            form = snapshot
            output = nil
            actionProblem = nil
            persistDraft()
            if let saveProblem { throw FormError.message(saveProblem) }
            notice = String(localized: "Sales Model saved from Chrome.")
        }
    }

    func retrySave() { persistDraft() }

    func startTicketLookup(
        accessNumber: String, submitted: Bool = false, waitForNumber: Bool = false, intent: TicketLookupIntent = .link,
        openInBrowser: (URL) throws -> Void = ManagedExistingTicketBrowser.open
    ) async {
        guard !startingTicketLookup, ticketLookup == nil, !ticketExchange.locked, canQuit(), drafts.isEmpty,
              let ticketTransport, let app, let current = record, let workspaceID = route.workspaceID,
              let profile = layout(workspaceID)?.ticketProfile, let activeEngine,
              (intent != .link) == (current.ticketLink != nil) else { return }
        startingTicketLookup = true
        defer { startingTicketLookup = false }
        let entered = accessNumber.trimmingCharacters(in: .whitespacesAndNewlines)
        let number = entered.uppercased()
        do {
            guard entered.unicodeScalars.allSatisfy({ $0.isASCII }),
                  number.isEmpty || ManagedAppStore.isAccessNumber(number) else {
                throw FormError.message(String(localized: "Enter the full Access number shown on the ticket."))
            }
            guard !submitted || !number.isEmpty || waitForNumber else {
                throw FormError.message(String(localized: "Enter the Access number or choose Link Later."))
            }
            if intent == .replace {
                guard !number.isEmpty, number != current.ticketLink?.readback.ticketNumber else {
                    throw FormError.message(String(localized: "Enter a different Access number to change this link."))
                }
            }
            if intent != .synchronize, !number.isEmpty, !waitForNumber {
                try store.checkTicketNumberAvailable(number, target: profile.target, appID: app.id, recordID: current.id)
            }
            let expected: ManagedAppRecord
            if intent != .link {
                expected = current
            } else {
                let pending = ManagedPendingTicket(accessNumber: number.isEmpty ? nil : number,
                                                   submitted: submitted || current.pendingTicket?.submitted == true)
                if isPendingDraft {
                    expected = try store.addRecord(appID: app.id, workspaceID: workspaceID, portable: current.portable,
                                                   title: current.title, pendingTicket: pending)
                    let snapshot = try Self.open(app.source, expected.portable, workspaceID, using: activeEngine)
                    activate(snapshot, engine: activeEngine, entry: expected, workspaceID: workspaceID)
                } else {
                    expected = try store.updatePendingTicket(appID: app.id, expected: current, pending: pending)
                }
                if waitForNumber {
                    notice = String(localized: "Case saved. You can enter the Access number when you have it.")
                    return
                }
            }
            let syncTicket = intent == .synchronize ? expected.ticketLink?.readback : nil
            let request = ManagedTicketLookupRequest(
                requestId: UUID().uuidString.lowercased(), caseId: expected.id, targetId: profile.target,
                issuedAt: UInt64(Date().timeIntervalSince1970 * 1000),
                ticketNumber: syncTicket?.ticketNumber ?? (number.isEmpty ? nil : number),
                pathId: syncTicket?.pathId,
                reuseTab: syncTicket != nil || !number.isEmpty ? true : nil
            )
            try await ticketTransport.publishLookup(request)
            ticketLookup = TicketLookup(request: request, appID: app.id, workspaceID: workspaceID, expected: expected, intent: intent)
            if request.reuseTab == true {
                let handled = await waitForReviewTab(request, transport: ticketTransport)
                guard !Task.isCancelled, ticketLookup?.request == request, !handled else { return }
                if intent == .synchronize {
                    try openLinkedTicket(using: openInBrowser)
                } else {
                    try openInBrowser(ManagedExistingTicketBrowser.fixtureListURL)
                }
                ticketLookupNeedsTabSelection = true
            }
        } catch {
            if ticketLookup != nil { await cancelTicketLookup() }
            problem = error.localizedDescription
        }
    }

    private func waitForReviewTab(_ request: ManagedTicketLookupRequest, transport: any TicketBridgeTransport) async -> Bool {
        let clock = ContinuousClock()
        let deadline = clock.now.advanced(by: .seconds(2))
        while !Task.isCancelled, clock.now < deadline, ticketLookup?.request == request {
            if let view = try? await transport.status(), view.lookup == request,
               view.lookupTabReady == true || view.linkedReadback != nil {
                return true
            }
            do { try await Task.sleep(for: .milliseconds(150)) } catch { return false }
        }
        return false
    }

    func cancelTicketLookup() async {
        guard let lookup = ticketLookup, let ticketTransport else { return }
        startingTicketLookup = true
        defer { startingTicketLookup = false }
        ticketLookup = nil
        ticketLookupNeedsTabSelection = false
        do { try await ticketTransport.revoke(lookup.request.requestId) }
        catch { problem = error.localizedDescription }
    }

    func monitorTicketLookup(_ requestID: String) async {
        guard let ticketTransport else { return }
        while !Task.isCancelled, let lookup = ticketLookup, lookup.request.requestId == requestID {
            do {
                let view = try await ticketTransport.status()
                guard !Task.isCancelled, ticketLookup?.request == lookup.request else { return }
                guard view.lookup == lookup.request else {
                    throw FormError.message(String(localized: "The Chrome lookup expired. Your case is saved. Start the link again when ready."))
                }
                if view.lookupTabReady == true, ticketLookupNeedsTabSelection {
                    ticketLookupNeedsTabSelection = false
                }
                if let readback = view.linkedReadback {
                    guard readback.lookup?.request == lookup.request, let app, app.id == lookup.appID else {
                        throw ManagedAppStoreError.changed
                    }
                    let data = try JSONEncoder().encode(readback)
                    let engine = try makeEngine()
                    let linked = try store.linkExistingTicket(appID: lookup.appID, workspaceID: lookup.workspaceID,
                                                               expected: lookup.expected, readback: String(decoding: data, as: UTF8.self),
                                                               replacing: lookup.intent == .replace)
                    let snapshot = try Self.open(app.source, linked.portable, lookup.workspaceID, using: engine)
                    activate(snapshot, engine: engine, entry: linked, workspaceID: lookup.workspaceID)
                    switch lookup.intent {
                    case .link: notice = String(localized: "Ticket linked.")
                    case .synchronize: notice = String(localized: "Ticket synchronized.")
                    case .replace: notice = String(localized: "Ticket link changed.")
                    }
                    await cancelTicketLookup()
                    return
                }
                try await Task.sleep(nanoseconds: 400_000_000)
            } catch is CancellationError {
                return
            } catch {
                await cancelTicketLookup()
                problem = error.localizedDescription
                return
            }
        }
    }

    func chooseExistingTicketReadback() {
        guard canLinkExistingTicket else { return }
        let panel = NSOpenPanel()
        panel.title = String(localized: "Review Ticket Link")
        panel.message = String(localized: "Choose the readback saved in the VeraFlow Chrome panel for this case.")
        panel.allowedContentTypes = [.json]
        panel.canChooseDirectories = false
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do { try reviewExistingTicket(Self.readFile(url, maxBytes: 128 * 1024)) }
        catch { problem = error.localizedDescription }
    }

    func reviewExistingTicket(_ readback: String) throws {
        existingTicketReview = nil
        guard canLinkExistingTicket, let app, let record, let workspaceID = route.workspaceID,
              let activeEngine else { throw ManagedAppStoreError.invalidRecord }
        try store.reload()
        guard self.record == record else { throw ManagedAppStoreError.changed }
        let reply = try activeEngine.request("review-existing-ticket", [
            "app": app.source, "record": record.portable, "workspace": workspaceID, "readback": readback,
        ])
        guard let preview = reply.ticketReadback else { throw FormError.invalidReply }
        existingTicketReview = ExistingTicketReview(appID: app.id, workspaceID: workspaceID,
                                                     expected: record, readbackText: readback, readback: preview)
    }

    func confirmExistingTicket(_ review: ExistingTicketReview) throws {
        guard existingTicketReview?.id == review.id, canLinkExistingTicket, appID == review.appID,
              route.workspaceID == review.workspaceID, record == review.expected else {
            throw ManagedAppStoreError.changed
        }
        existingTicketReview = nil
        guard let app else { throw ManagedAppStoreError.missingApp }
        let engine = try makeEngine()
        let linked = try store.linkExistingTicket(appID: review.appID, workspaceID: review.workspaceID,
                                                   expected: review.expected, readback: review.readbackText)
        let snapshot = try Self.open(app.source, linked.portable, review.workspaceID, using: engine)
        activate(snapshot, engine: engine, entry: linked, workspaceID: review.workspaceID)
        notice = String(localized: "Ticket linked.")
    }

    func openLinkedTicket(using open: (URL) throws -> Void = ManagedExistingTicketBrowser.open) throws {
        guard let record, record.ticketLink != nil, let app, let activeEngine else { throw ManagedAppStoreError.invalidRecord }
        try store.reload()
        guard self.record == record else { throw ManagedAppStoreError.changed }
        let reply = try activeEngine.request("open-linked-ticket", ["app": app.source, "record": record.portable])
        guard let url = reply.ticketURL else { throw FormError.invalidReply }
        try open(url)
    }

    func unlinkTicket() {
        guard canChangeTicketLink, let app, let record, let workspaceID = route.workspaceID else { return }
        do {
            let engine = try makeEngine()
            let unlinked = try store.unlinkExistingTicket(appID: app.id, workspaceID: workspaceID, expected: record)
            let snapshot = try Self.open(app.source, unlinked.portable, workspaceID, using: engine)
            activate(snapshot, engine: engine, entry: unlinked, workspaceID: workspaceID)
            notice = String(localized: "Ticket link removed from this case.")
        } catch { problem = error.localizedDescription }
    }

    func chooseRecordToImport(in workspaceID: String? = nil) {
        guard app != nil, canLeave() else { return }
        let panel = NSOpenPanel()
        panel.title = String(localized: "Import Portable Record")
        panel.message = String(localized: "Choose a Record JSON file exported from this App.")
        panel.allowedContentTypes = [.json]
        panel.canChooseDirectories = false
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do { try importRecord(Self.readFile(url), in: workspaceID) }
        catch { problem = error.localizedDescription }
    }

    func importRecord(_ portable: String, in workspaceID: String? = nil) throws {
        guard let app, canLeave() else { return }
        let engine = try makeEngine()
        let destination: String
        if let workspaceID {
            destination = workspaceID
        } else {
            let inspection = try engine.request("inspect-app-record", ["app": app.source, "record": portable])
            let compatible = inspection.appWorkspaces?.filter { layout($0.id) != nil } ?? []
            guard let first = compatible.first else {
                throw FormError.message(String(localized: "This App has no configured Workspace for that Record."))
            }
            let ids = Set(compatible.map(\.id))
            let preferred = app.manifest.experience.home.cards.first { $0.kind == .create && ids.contains($0.workspace) }
            destination = route.workspaceID.flatMap { ids.contains($0) ? $0 : nil } ?? preferred?.workspace ?? first.id
        }
        let snapshot = try Self.open(app.source, portable, destination, using: engine)
        let entry = try store.addRecord(
            appID: app.id, workspaceID: destination, portable: portable, title: snapshot.title
        )
        let saved = try Self.open(app.source, entry.portable, destination, using: engine)
        activate(saved, engine: engine, entry: entry, workspaceID: destination)
        persistDraft()
    }

    func removeRecord(_ expected: ManagedAppRecord) {
        guard canRemoveRecord, record == expected, let appID, let workspaceID = route.workspaceID else { return }
        do {
            try store.removeRecord(appID: appID, recordID: expected.id)
            leaveRecord(for: .workspace(workspaceID))
            notice = String(localized: "Case removed from VeraFlow.")
        } catch {
            problem = error.localizedDescription
        }
    }

    func exportRecord() {
        guard canLeave(), let record, let filename = exportFilename(at: Date()) else { return }
        guard drafts.isEmpty else {
            problem = String(localized: "Correct the unfinished fields before exporting this Record. Your draft is saved in VeraFlow.")
            return
        }
        let panel = NSSavePanel()
        panel.title = String(localized: "Export Portable Record")
        panel.allowedContentTypes = [.json]
        panel.nameFieldStringValue = filename
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do {
            try Data(record.portable.utf8).write(to: url, options: .withoutOverwriting)
            notice = String(localized: "Record exported.")
        } catch { problem = String(localized: "Choose a new filename for this export.") }
    }

    func exportFilename(at date: Date) -> String? {
        guard canExportRecord, let record else { return nil }
        let titleField = route.workspaceID.flatMap { layout($0)?.titleField } ?? layout(record.workspaceID)?.titleField
        let preferredTitle = titleField.flatMap { id in
            if let field = form?.fields.first(where: { $0.id == id }) { return field.value }
            return record.title == form?.title ? nil : record.title
        }
        let stem = [record.ticketLink?.readback.ticketNumber, preferredTitle, record.reference]
            .compactMap { $0 }.compactMap(Self.filenameStem).first
            ?? "veraflow-record-\(record.id)"
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "yyyyMMdd-HHmmss'Z'"
        return "\(stem)-\(formatter.string(from: date)).json"
    }

    nonisolated private static func filenameStem(_ value: String) -> String? {
        let punctuation = CharacterSet(charactersIn: "-_")
        let allowed = CharacterSet.alphanumerics.union(punctuation)
        let cleaned = value.components(separatedBy: allowed.inverted).filter { !$0.isEmpty }.joined(separator: "-")
        let limited = String(cleaned.unicodeScalars.prefix(48)).trimmingCharacters(in: punctuation)
        return limited.isEmpty ? nil : limited
    }

    private var hasVisibleInvalidInputs: Bool {
        guard let form, let workspaceID = route.workspaceID,
              let layout = layout(workspaceID) else { return false }
        let configured = Set(layout.sections.flatMap(\.fields))
        return form.fields.contains { (configured.isEmpty || configured.contains($0.id)) && drafts[$0.id] != nil }
    }

    private func persistDraft() {
        guard let engine = activeEngine, let appID, let record, let form,
              let workspaceID = route.workspaceID else { return }
        if let pendingDraft, !form.fields.contains(where: { field in
            let value = self.value(for: field).trimmingCharacters(in: .whitespacesAndNewlines)
            return !value.isEmpty && value != (pendingDraft.initialValues[field.id] ?? "")
        }) {
            saveProblem = nil
            return
        }
        do {
            guard let content = try engine.request("save").content else { throw FormError.invalidReply }
            let design = layout(workspaceID)
            let titleFallback = design?.titleField == nil ? (record.reference ?? record.title) : record.title
            func textField(_ id: String?, fallback: String?) -> String? {
                guard let id, let field = form.fields.first(where: { $0.id == id }) else { return fallback }
                return field.value.flatMap { $0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : $0 }
            }
            let title = textField(design?.titleField, fallback: titleFallback) ?? record.reference ?? form.title
            let subtitle = textField(design?.subtitleField, fallback: record.subtitle)
            if isPendingDraft {
                try store.addRecord(appID: appID, workspaceID: workspaceID, portable: content,
                                    title: title, subtitle: subtitle, drafts: drafts)
                pendingDraft = nil
            } else {
                try store.updateRecord(appID: appID, workspaceID: workspaceID, portable: content,
                                       title: title, subtitle: subtitle, drafts: drafts)
            }
            saveProblem = nil
        } catch { saveProblem = error.localizedDescription }
    }

    private func activate(
        _ snapshot: FormSnapshot, engine: FormEngine, entry: ManagedAppRecord, workspaceID: String, pending: Bool = false
    ) {
        existingTicketReview = nil
        pendingDraft = pending ? (entry, Dictionary(uniqueKeysWithValues: snapshot.fields.map { field in
            (field.id, field.value?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "")
        })) : nil
        activeEngine = engine
        form = snapshot
        drafts = entry.drafts
        fieldErrors = entry.drafts.mapValues { _ in
            String(localized: "Check this answer before preparing output.")
        }
        route = .record(workspace: workspaceID, id: entry.id)
        output = nil
        notice = nil
        actionProblem = nil
        saveProblem = nil
    }

    private func leaveRecord(for route: Route) {
        existingTicketReview = nil
        pendingDraft = nil
        activeEngine = nil
        form = nil
        drafts = [:]
        fieldErrors = [:]
        output = nil
        actionProblem = nil
        notice = nil
        self.route = route
    }

    private static func open(_ app: String, _ record: String, _ workspace: String, using engine: FormEngine) throws -> FormSnapshot {
        guard let form = try engine.request("open-app-record", [
            "app": app, "record": record, "workspace": workspace,
        ]).form else { throw FormError.invalidReply }
        return form
    }

    private static func readFile(_ url: URL, maxBytes: Int = 4 * 1024 * 1024) throws -> String {
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        guard url.isFileURL,
              try url.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true else {
            throw FormError.unsupportedAppFile
        }
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        let data = try handle.read(upToCount: maxBytes + 1) ?? Data()
        guard data.count <= maxBytes, let text = String(data: data, encoding: .utf8) else {
            throw FormError.unreadableAppFile
        }
        return text
    }
}
