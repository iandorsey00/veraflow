import AppKit
import Combine
import Darwin
import Foundation
import UniformTypeIdentifiers

private let veraFlowForm = UTType(importedAs: "com.veraflow.desktop.template", conformingTo: .plainText)

struct FieldDraft {
    let text: String
    var error: String? = nil
}

@MainActor
final class FormModel: ObservableObject {
    typealias SaveDestinationPicker = @MainActor (String, UTType) -> URL?

    @Published private(set) var form: FormSnapshot?
    @Published private(set) var preparedOutput: PreparedOutput?
    @Published private(set) var outputPreview: OutputPreview?
    @Published private(set) var previewProblem: String?
    @Published private(set) var document: URL?
    @Published private(set) var recent: [URL]
    @Published private var recentTitles: [String: String]
    @Published private(set) var hasDesktopImport = false
    @Published private(set) var importedDesktopPreferences = DesktopMigrationPreferences()
    @Published private(set) var importedDesktopItemID: String?
    @Published private(set) var dirty = false
    @Published private(set) var drafts: [String: FieldDraft] = [:]
    @Published var verifying: FormField?
    @Published var problem: String?
    @Published var notice: String?
    @Published private var nativeTheme = NativeTheme.system
    @Published private var nativeHideLivePreview = true

    var effectiveTheme: NativeTheme { importedDesktopPreferences.theme ?? nativeTheme }
    var effectiveHideLivePreview: Bool { importedDesktopPreferences.hideLivePreview ?? nativeHideLivePreview }

    private let preferences: UserDefaults
    private let pickSaveDestination: SaveDestinationPicker
    private let desktopImportURL: URL?
    private static let desktopLibraryLimit = 16 * 1024 * 1024
    private static let recentKey = "recentFormPaths"
    private static let recentTitleKey = "recentFormTitles"
    private static let recentLimit = 12
    private static let themeKey = "nativeTheme"
    private static let hideLivePreviewKey = "nativeHideLivePreview"
    @Published private(set) var assistance: AssistanceReview?
    @Published private(set) var asking = false
    @Published private(set) var assistantFailed = false
    private var assistantID: String?
    private(set) var assistantTask: Task<Void, Never>?
    private var engine: FormEngine?
    private var outputPreviewVisible = false

    static var standardDesktopImportURL: URL? {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
        return support?.appendingPathComponent("com.veraflow.swift-preview", isDirectory: true)
            .appendingPathComponent("desktop-template-import.json")
    }

    init(
        preferences: UserDefaults = .standard,
        engine: FormEngine? = nil,
        desktopImportURL: URL? = nil,
        pickSaveDestination: SaveDestinationPicker? = nil
    ) {
        self.preferences = preferences
        self.engine = engine
        self.pickSaveDestination = pickSaveDestination ?? Self.showSavePanel
        self.desktopImportURL = desktopImportURL
        let paths = preferences.stringArray(forKey: Self.recentKey) ?? []
        var seen = Set<String>()
        var files: [URL] = []
        for path in paths {
            let file = Self.canonicalFile(URL(fileURLWithPath: path))
            if seen.insert(file.path).inserted { files.append(file) }
            if files.count == Self.recentLimit { break }
        }
        recent = files
        let titles = preferences.dictionary(forKey: Self.recentTitleKey) as? [String: String] ?? [:]
        recentTitles = titles.filter { seen.contains($0.key) }
        refreshAppearanceSettings()
    }

    func refreshAppearanceSettings() {
        let theme = preferences.string(forKey: Self.themeKey).flatMap(NativeTheme.init(rawValue:)) ?? .system
        let hidesPreview = preferences.object(forKey: Self.hideLivePreviewKey) as? Bool ?? true
        if nativeTheme != theme { nativeTheme = theme }
        if nativeHideLivePreview != hidesPreview { nativeHideLivePreview = hidesPreview }

        let exists = desktopImportURL.map { FileManager.default.fileExists(atPath: $0.path) } ?? false
        if hasDesktopImport != exists { hasDesktopImport = exists }
        let overrides = (exists ? (try? importedDesktopMigration().preferences) : nil) ?? DesktopMigrationPreferences()
        if importedDesktopPreferences != overrides { importedDesktopPreferences = overrides }
    }

    func setNativeTheme(_ theme: NativeTheme) {
        guard importedDesktopPreferences.theme == nil, nativeTheme != theme else { return }
        preferences.set(theme.rawValue, forKey: Self.themeKey)
        nativeTheme = theme
    }

    func setNativeHideLivePreview(_ hidesPreview: Bool) {
        guard importedDesktopPreferences.hideLivePreview == nil, nativeHideLivePreview != hidesPreview else { return }
        preferences.set(hidesPreview, forKey: Self.hideLivePreviewKey)
        nativeHideLivePreview = hidesPreview
    }

    private static func canonicalFile(_ url: URL) -> URL {
        let directory = url.standardizedFileURL.deletingLastPathComponent().resolvingSymlinksInPath()
        return directory.appendingPathComponent(url.lastPathComponent, isDirectory: false)
    }

    private func request(_ action: String, _ parameters: [String: Any] = [:]) throws -> EngineReply {
        if engine == nil { engine = try FormEngine() }
        guard let engine else { throw FormError.engineUnavailable }
        return try engine.request(action, parameters)
    }

    func recentTitle(for url: URL) -> String {
        recentTitles[url.path] ?? url.deletingPathExtension().lastPathComponent
    }

    private func remember(_ url: URL, title: String?) {
        recent = Array(([url] + recent.filter { $0.path != url.path }).prefix(Self.recentLimit))
        recentTitles[url.path] = title
        let paths = Set(recent.map(\.path))
        recentTitles = recentTitles.filter { paths.contains($0.key) }
        preferences.set(recent.map(\.path), forKey: Self.recentKey)
        preferences.set(recentTitles, forKey: Self.recentTitleKey)
    }

    func chooseForm() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        panel.allowedContentTypes = [veraFlowForm]
        guard panel.runModal() == .OK, let url = panel.url else { return }
        open(url)
    }

    func open(_ url: URL) {
        do {
            guard url.isFileURL, ["vft", "veraflow", "vf"].contains(url.pathExtension.lowercased()) else {
                throw FormError.unsupportedFile
            }
            let file = Self.canonicalFile(url)
            guard file != document, resolveEdits() else { return }
            let content = try readFile(url, asAppJSON: false)
            try finishOpen(request("open", [
                "content": content,
                "name": file.deletingPathExtension().lastPathComponent,
            ]), file: file)
            remember(file, title: form?.title)
        } catch { problem = error.localizedDescription }
    }

    func chooseAppRecord() {
        guard let app = chooseJSON(
            title: String(localized: "Choose a VeraFlow App Package")
        ), let record = chooseJSON(
            title: String(localized: "Choose a VeraFlow App Record"),
            directory: app.deletingLastPathComponent()
        ) else { return }
        openAppRecord(app, record: record, selectWorkspace: chooseWorkspace)
    }

    func chooseNewAppRecord() {
        guard let app = chooseJSON(title: String(localized: "Choose a VeraFlow App Package")) else { return }
        createAppRecord(app) { workspaces in
            chooseItem(workspaces, title: String(localized: "Choose a Workspace"),
                       label: String(localized: "Workspace"), confirmTitle: String(localized: "Create Record"))
        }
    }

    func createAppRecord(_ app: URL, selectWorkspace: ([FormChoice]) -> String?) {
        do {
            let source = try readFile(app, asAppJSON: true)
            let inspection = try request("inspect-app-package", ["app": source])
            guard let selection = try selectAppWorkspace(inspection, using: selectWorkspace),
                  resolveEdits() else { return }
            let reply = try request("create-app-record", ["app": source, "workspace": selection])
            try finishOpen(reply, file: nil)
        } catch { problem = error.localizedDescription }
    }

    func openAppRecord(
        _ app: URL, record: URL, selectWorkspace: ([FormChoice]) -> String?
    ) {
        do {
            let parameters = ["app": try readFile(app, asAppJSON: true),
                              "record": try readFile(record, asAppJSON: true)]
            let inspection = try request("inspect-app-record", parameters)
            guard let selection = try selectAppWorkspace(inspection, using: selectWorkspace),
                  resolveEdits() else { return }
            var opening = parameters
            opening["workspace"] = selection
            let reply = try request("open-app-record", opening)
            try finishOpen(reply, file: Self.canonicalFile(record))
        } catch { problem = error.localizedDescription }
    }

    private func selectAppWorkspace(
        _ inspection: EngineReply, using selectWorkspace: ([FormChoice]) -> String?
    ) throws -> String? {
        guard let workspaces = inspection.appWorkspaces, let first = workspaces.first else {
            throw FormError.invalidReply
        }
        return workspaces.count == 1 ? first.id : selectWorkspace(workspaces)
    }

    private func chooseJSON(title: String, directory: URL? = nil) -> URL? {
        let panel = NSOpenPanel()
        panel.title = title
        panel.directoryURL = directory
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        panel.allowedContentTypes = [.json]
        return panel.runModal() == .OK ? panel.url : nil
    }

    private func chooseWorkspace(_ workspaces: [FormChoice]) -> String? {
        chooseItem(workspaces, title: String(localized: "Choose a Workspace"), label: String(localized: "Workspace"))
    }

    private func chooseItem(
        _ choices: [FormChoice], title: String, label: String, confirmTitle: String? = nil
    ) -> String? {
        let dialog = NSAlert()
        dialog.messageText = title
        let picker = NSPopUpButton(frame: NSRect(x: 0, y: 0, width: 360, height: 28), pullsDown: false)
        picker.setAccessibilityLabel(label)
        picker.addItems(withTitles: choices.map { "\($0.label) [\($0.id)]" })
        picker.selectItem(at: 0)
        dialog.accessoryView = picker
        dialog.addButton(withTitle: confirmTitle ?? String(localized: "Open"))
        dialog.addButton(withTitle: String(localized: "Cancel"))
        dialog.buttons.last?.keyEquivalent = "\u{1b}"
        guard dialog.runModal() == .alertFirstButtonReturn,
              choices.indices.contains(picker.indexOfSelectedItem) else { return nil }
        return choices[picker.indexOfSelectedItem].id
    }

    private func readFile(_ url: URL, asAppJSON: Bool) throws -> String {
        let unsupported = asAppJSON ? FormError.unsupportedAppFile : .unsupportedFile
        let unreadable = asAppJSON ? FormError.unreadableAppFile : .unreadableFile
        guard !asAppJSON || url.pathExtension.lowercased() == "json" else {
            throw unsupported
        }
        return try readUTF8File(url, limit: 4 * 1024 * 1024, unsupported: unsupported, unreadable: unreadable)
    }

    private func readUTF8File(_ url: URL, limit: Int, unsupported: FormError, unreadable: FormError) throws -> String {
        guard url.isFileURL else { throw unsupported }
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        let file = Self.canonicalFile(url)
        guard try file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true else {
            throw unsupported
        }
        let handle = try FileHandle(forReadingFrom: file)
        defer { try? handle.close() }
        let data = try handle.read(upToCount: limit + 1) ?? Data()
        guard !data.isEmpty, data.count <= limit, let text = String(data: data, encoding: .utf8) else {
            throw unreadable
        }
        return text
    }

    private func finishOpen(_ reply: EngineReply, file: URL?, importedDesktopItem: String? = nil) throws {
        try update(reply)
        document = file
        importedDesktopItemID = importedDesktopItem
        dirty = false
        drafts = [:]
        verifying = nil
        notice = nil
        refreshOutputPreview()
    }

    func closeForm() {
        guard resolveEdits() else { return }
        cancelAssistance()
        if engine != nil { _ = try? request("close") }
        engine = nil
        form = nil
        preparedOutput = nil
        outputPreview = nil
        previewProblem = nil
        document = nil
        importedDesktopItemID = nil
        dirty = false
        drafts = [:]
        verifying = nil
        notice = nil
    }

    func clearRecent() {
        recent = []
        recentTitles = [:]
        preferences.removeObject(forKey: Self.recentKey)
        preferences.removeObject(forKey: Self.recentTitleKey)
    }

    func selectOutput(_ id: String) {
        guard id != form?.outputId else { return }
        do {
            try update(request("output", ["id": id]))
            notice = nil
            refreshOutputPreview()
        } catch { problem = error.localizedDescription }
    }

    func moveStep(_ offset: Int) {
        guard commitDrafts() else { return }
        do {
            try update(request("step", ["offset": offset]))
            notice = nil
            refreshOutputPreview()
        } catch { problem = error.localizedDescription }
    }

    func setOutputPreviewVisible(_ visible: Bool) {
        outputPreviewVisible = visible
        if visible { refreshOutputPreview() }
        else {
            outputPreview = nil
            previewProblem = nil
        }
    }

    private func refreshOutputPreview() {
        guard outputPreviewVisible, let form, let outputID = form.outputId else {
            outputPreview = nil
            previewProblem = nil
            return
        }
        guard preparedOutput?.id != outputID || !drafts.isEmpty else { return }
        let values: [[Any]] = form.fields.compactMap { field in
            guard let draft = drafts[field.id] else { return nil }
            return [field.id, engineValue(for: draft, field: field)]
        }
        do {
            let reply = try request("preview-output", ["drafts": values])
            preparedOutput = drafts.isEmpty ? reply.output : nil
            outputPreview = reply.outputPreview
            previewProblem = nil
        } catch {
            outputPreview = nil
            previewProblem = error.localizedDescription
        }
    }

    func prepareOutput() {
        guard let id = form?.outputId else { return }
        preparedOutput = nil
        notice = nil
        guard commitDrafts() else {
            problem = String(localized: "Correct the highlighted answers before preparing output.")
            return
        }
        do {
            let reply = try request("prepare-output")
            guard let output = reply.output, output.id == id else { throw FormError.invalidReply }
            preparedOutput = output
            outputPreview = nil
            previewProblem = nil
        } catch { problem = error.localizedDescription }
    }

    func copyOutput(sectionID: String? = nil, to clipboard: NSPasteboard = .general) {
        guard let output = preparedOutput, output.hasText else { return }
        let text: String
        let label: String
        if let sectionID {
            guard let section = output.sections.first(where: { $0.id == sectionID }),
                  section.hasText else { return }
            text = section.text
            label = section.label
        } else {
            text = output.clipboardText
            label = output.label
        }
        do {
            try copyToClipboard(text, to: clipboard)
            notice = String(localized: "Copied to clipboard · \(label)")
        } catch { problem = error.localizedDescription }
    }

    func copyCurrentOutput(to clipboard: NSPasteboard = .general) {
        prepareOutput()
        copyOutput(to: clipboard)
    }

    func saveOutput(forIPhone: Bool) {
        guard let output = preparedOutput, output.hasText,
              let file = forIPhone ? output.iphoneFile : output.textFile else { return }
        do {
            guard try saveFile(text: file.text, filename: file.filename, type: .plainText) != nil else { return }
            notice = forIPhone ? String(localized: "Text file saved for iPhone.") :
                String(localized: "Saved output as text.")
        } catch { problem = error.localizedDescription }
    }

    func value(for field: FormField) -> String {
        drafts[field.id]?.text ?? field.value ?? ""
    }

    func selectChoice(_ value: String, in field: FormField) {
        guard commitDrafts() else { return }
        draftValue(value, for: field)
        commitDraft(field.id)
    }

    func cancelAssistance() {
        guard assistantID != nil || assistantFailed else { return }
        assistantTask?.cancel()
        assistantTask = nil
        if let id = assistantID { _ = try? engine?.request("assistant-cancel", ["requestId": id]) }
        assistantID = nil
        asking = false
        assistance = nil
        assistantFailed = false
    }

    func askAssistant() {
        cancelAssistance()
        guard commitDrafts(), form?.assistantEnabled == true else { return }
        let id = UUID().uuidString
        do {
            _ = try request("assistant-start", ["requestId": id])
            assistantID = id
            asking = true
            assistantTask = Task { [weak self] in
                try? await Task.sleep(nanoseconds: 350_000_000)
                guard let self, !Task.isCancelled, self.assistantID == id else { return }
                self.asking = false
                guard let result = try? self.request("assistant-answer", ["requestId": id]).assistance,
                      result.requestId == id else {
                    self.assistantFailed = true
                    return
                }
                self.assistance = result
            }
        } catch { assistantFailed = true }
    }

    func acceptAssistance(_ id: String) {
        guard assistantID == id, assistance?.edit != nil, drafts.isEmpty else { return }
        do {
            let reply = try request("assistant-accept", ["requestId": id])
            try update(reply)
            dirty = dirty || reply.changed == true
            if outputPreviewVisible { refreshOutputPreview() }
        } catch {
            cancelAssistance()
            assistantFailed = true
        }
    }

    func draftValue(_ value: String, for field: FormField) {
        cancelAssistance()
        if drafts.keys.contains(where: { $0 != field.id }), !commitDrafts() { return }
        guard let current = form?.fields.first(where: { $0.id == field.id }) else { return }
        drafts[field.id] = value == (current.value ?? "") ? nil : FieldDraft(text: value)
        if drafts[field.id] != nil, preparedOutput != nil {
            preparedOutput = nil
            notice = nil
        }
        if outputPreviewVisible { refreshOutputPreview() }
    }

    private func engineValue(for draft: FieldDraft, field: FormField) -> Any {
        draft.text.isEmpty && (!field.optional || !field.options.isEmpty) ? NSNull() : draft.text
    }

    @discardableResult
    func commitDraft(_ id: String) -> Bool {
        guard var draft = drafts[id] else { return true }
        guard let field = form?.fields.first(where: { $0.id == id }) else { return false }
        let value = engineValue(for: draft, field: field)
        do {
            let reply = try request("edit", ["field": id, "value": value])
            try update(reply)
            drafts.removeValue(forKey: id)
            dirty = dirty || reply.changed == true
            if reply.changed == true { notice = nil }
            if outputPreviewVisible { refreshOutputPreview() }
            return true
        } catch {
            draft.error = error.localizedDescription
            drafts[id] = draft
            return false
        }
    }

    func commitDrafts() -> Bool {
        for field in form?.fields ?? [] where drafts[field.id] != nil {
            guard commitDraft(field.id) else { return false }
        }
        return drafts.isEmpty
    }

    func startVerification(_ id: String) {
        guard commitDrafts(), let field = form?.fields.first(where: { $0.id == id }),
              field.value?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false else { return }
        verifying = field
    }

    func verify(_ field: FormField, candidate: String) throws {
        let reply = try request("verify", ["field": field.id, "value": candidate])
        try update(reply)
        dirty = dirty || reply.changed == true
        notice = reply.matched.map {
            $0 ? String(localized: "Source independently verified.") :
                String(localized: "The source differed. The current value was kept.")
        }
        if outputPreviewVisible { refreshOutputPreview() }
    }

    @discardableResult
    func saveCopy() -> Bool {
        guard let form else { return false }
        guard commitDrafts() else {
            problem = String(localized: "Correct the highlighted answers before saving a copy.")
            return false
        }
        do {
            let reply = try request("save")
            guard let content = reply.content, let filename = reply.filename else {
                throw FormError.invalidReply
            }
            let isRecord = form.appRecord != nil
            guard let file = try saveFile(text: content, filename: filename,
                                          type: isRecord ? .json : veraFlowForm) else { return false }
            let saved = Self.canonicalFile(file)
            document = saved
            dirty = false
            if !isRecord && importedDesktopItemID == nil { remember(saved, title: form.title) }
            notice = isRecord ? String(localized: "Saved an App Record copy.") :
                String(localized: "Saved a prefilled copy.")
            return true
        } catch {
            problem = error.localizedDescription
            return false
        }
    }

    func resolveEdits() -> Bool {
        guard dirty || !drafts.isEmpty else { return true }
        let dialog = NSAlert()
        if form?.appRecord != nil {
            dialog.messageText = String(localized: "Save changes to this App Record?")
            dialog.informativeText = String(localized: "Save an App Record copy to keep the current responses and checks.")
        } else {
            dialog.messageText = String(localized: "Save changes to this form?")
            dialog.informativeText = String(localized: "Save a prefilled copy to keep the current responses and checks.")
        }
        dialog.addButton(withTitle: String(localized: "Save Copy…"))
        dialog.addButton(withTitle: String(localized: "Discard Changes"))
        dialog.addButton(withTitle: String(localized: "Cancel"))
        dialog.buttons.last?.keyEquivalent = "\u{1b}"
        switch dialog.runModal() {
        case .alertFirstButtonReturn: return saveCopy()
        case .alertSecondButtonReturn: return true
        default: return false
        }
    }

    private func update(_ reply: EngineReply) throws {
        guard let snapshot = reply.form else { throw FormError.invalidReply }
        cancelAssistance()
        if reply.changed != false { preparedOutput = nil }
        form = snapshot
    }

    private static func showSavePanel(filename: String, type: UTType) -> URL? {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = filename
        panel.allowedContentTypes = [type]
        panel.canCreateDirectories = true
        return panel.runModal() == .OK ? panel.url : nil
    }

    private func saveFile(text: String, filename: String, type: UTType) throws -> URL? {
        guard let url = pickSaveDestination(filename, type) else { return nil }
        let file = url.standardizedFileURL
        guard file.pathExtension.lowercased() == (filename as NSString).pathExtension.lowercased() else {
            throw type == veraFlowForm ? FormError.unsupportedFile : FormError.saveFailed
        }
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        try writePrivateCopy(Data(text.utf8), to: file)
        return file
    }

    private func writePrivateCopy(_ bytes: Data, to url: URL) throws {
        let manager = FileManager.default
        let directory = url.deletingLastPathComponent().appendingPathComponent(
            ".veraflow-save-\(UUID().uuidString)", isDirectory: true
        )
        try manager.createDirectory(
            at: directory, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700]
        )
        defer { try? manager.removeItem(at: directory) }
        let staged = directory.appendingPathComponent("form")
        guard manager.createFile(atPath: staged.path, contents: bytes, attributes: [.posixPermissions: 0o600])
        else { throw FormError.saveFailed }
        // Publish the complete file on the same volume. The link fails if the name is taken.
        do { try manager.linkItem(at: staged, to: url) }
        catch { throw FormError.saveFailed }
    }
}

extension FormModel {
    func chooseDesktopLibraryToImport() {
        guard let file = chooseJSON(title: String(localized: "Choose a VeraFlow Desktop Library")),
              let migration = importDesktopLibrary(file) else { return }
        let dialog = NSAlert()
        dialog.messageText = String(localized: "Desktop Library Imported")
        var displaySettings: [String] = []
        if let theme = migration.preferences.theme {
            displaySettings.append(String(localized: "Theme set to \(theme.label)."))
        }
        if let hidesPreview = migration.preferences.hideLivePreview {
            displaySettings.append(hidesPreview ? String(localized: "Review preview starts hidden.") :
                String(localized: "Review preview starts visible."))
        }
        let counts = String(localized: "\(migration.templates.count) templates imported · \(migration.records.count) records imported · \(migration.snippets.count) snippets imported · \(displaySettings.count) display settings imported · \(migration.skipped) templates skipped")
        let scope = String(localized: "Other settings and unsupported items remain in VeraFlow Desktop.")
        let details = [counts] + displaySettings + [scope]
        dialog.informativeText = details.joined(separator: "\n\n")
        dialog.addButton(withTitle: String(localized: "OK"))
        dialog.runModal()
    }

    @discardableResult
    func importDesktopLibrary(_ source: URL) -> DesktopMigration? {
        do {
            let file = try desktopSnapshotLocation()
            try requireVacantDesktopSnapshot(file)
            let reply = try request("desktop-library-prepare", ["content": try readDesktopJSON(source)])
            guard let content = reply.content, let migration = reply.migration else { throw FormError.invalidReply }
            try FileManager.default.createDirectory(
                at: file.deletingLastPathComponent(), withIntermediateDirectories: true,
                attributes: [.posixPermissions: 0o700]
            )
            try withDesktopImportLock(for: file) {
                try requireVacantDesktopSnapshot(file)
                try writePrivateCopy(Data(content.utf8), to: file)
            }
            hasDesktopImport = true
            importedDesktopPreferences = migration.preferences
            return migration
        } catch {
            problem = error.localizedDescription
            return nil
        }
    }

    func chooseImportedDesktopItem(_ kind: DesktopMigrationItemKind) {
        do {
            let migration = try importedDesktopMigration()
            let isTemplate = kind == .template
            let items = isTemplate ? migration.templates : migration.records
            let title = isTemplate ? String(localized: "Choose an Imported Desktop Template") :
                String(localized: "Choose an Imported Desktop Record")
            let label = isTemplate ? String(localized: "Imported desktop template") :
                String(localized: "Imported desktop record")
            let emptyMessage = isTemplate ? String(localized: "There are no imported Desktop templates.") :
                String(localized: "There are no imported Desktop records.")
            guard let id = chooseDesktopMigrationItem(
                items, title: title, label: label, emptyMessage: emptyMessage
            ) else { return }
            openImportedDesktopItem(kind, id: id)
        } catch { problem = error.localizedDescription }
    }

    func chooseImportedDesktopSnippet() {
        do {
            let snippets = try importedDesktopMigration().snippets
            guard let id = chooseDesktopMigrationItem(
                snippets, title: String(localized: "Choose an Imported Desktop Snippet"),
                label: String(localized: "Imported desktop snippet"),
                emptyMessage: String(localized: "There are no imported Desktop snippets."),
                confirmTitle: String(localized: "Copy")
            ) else { return }
            copyImportedDesktopSnippet(id)
        } catch { problem = error.localizedDescription }
    }

    private func chooseDesktopMigrationItem(
        _ items: [DesktopMigrationItem], title: String, label: String, emptyMessage: String,
        confirmTitle: String? = nil
    ) -> String? {
        guard !items.isEmpty else {
            problem = emptyMessage
            return nil
        }
        let choices = items.map { item in
            FormChoice(
                id: item.id,
                label: item.folder.isEmpty ? item.name : "\(item.folder) / \(item.name)"
            )
        }
        return chooseItem(choices, title: title, label: label, confirmTitle: confirmTitle)
    }

    func importedDesktopMigration() throws -> DesktopMigration {
        let reply = try request("desktop-library-browse", ["content": try readDesktopSnapshot()])
        guard let migration = reply.migration else { throw FormError.invalidReply }
        return migration
    }

    func openImportedDesktopItem(_ kind: DesktopMigrationItemKind, id: String) {
        do {
            let action = "desktop-library-\(kind.rawValue)"
            let reply = try request(action, ["content": try readDesktopSnapshot(), "id": id])
            guard let content = reply.content else { throw FormError.invalidReply }
            guard resolveEdits() else { return }
            try finishOpen(request("open", ["content": content, "name": id]),
                           file: nil, importedDesktopItem: "\(kind.rawValue)/\(id)")
        } catch { problem = error.localizedDescription }
    }

    func copyImportedDesktopSnippet(_ id: String, to clipboard: NSPasteboard = .general) {
        do {
            let reply = try request("desktop-library-snippet", ["content": try readDesktopSnapshot(), "id": id])
            guard let content = reply.content else { throw FormError.invalidReply }
            try copyToClipboard(content, to: clipboard)
            notice = String(localized: "Copied imported Desktop snippet.")
        } catch { problem = error.localizedDescription }
    }

    func confirmDesktopImportRollback(confirm: (() -> Bool)? = nil) {
        do {
            let snapshot = try readDesktopSnapshot()
            guard confirm?() ?? showDesktopRollbackConfirmation() else { return }
            rollbackDesktopImport(expected: snapshot)
        } catch { problem = error.localizedDescription }
    }

    private func showDesktopRollbackConfirmation() -> Bool {
        let dialog = NSAlert()
        dialog.messageText = String(localized: "Remove Desktop Import?")
        dialog.informativeText = String(localized: "The imported items will be removed and your native theme and Review preview settings will resume. The current form and saved copies stay available.")
        dialog.alertStyle = .warning
        dialog.addButton(withTitle: String(localized: "Roll Back"))
        dialog.addButton(withTitle: String(localized: "Cancel"))
        dialog.buttons[0].keyEquivalent = ""
        dialog.buttons[1].keyEquivalent = "\u{1b}"
        return dialog.runModal() == .alertFirstButtonReturn
    }

    @discardableResult
    func rollbackDesktopImport(expected: String? = nil) -> Bool {
        do {
            let file = try desktopSnapshotLocation()
            let confirmed = try expected ?? readDesktopSnapshot()
            try withDesktopImportLock(for: file) {
                let current = try readDesktopSnapshot()
                guard current.utf8.elementsEqual(confirmed.utf8) else { throw FormError.desktopImportChanged }
                let reply = try request("desktop-library-browse", ["content": current])
                guard reply.migration != nil else { throw FormError.invalidReply }
                try FileManager.default.removeItem(at: file)
            }
            hasDesktopImport = false
            importedDesktopPreferences = DesktopMigrationPreferences()
            notice = String(localized: "Removed the Desktop import.")
            return true
        } catch {
            problem = error.localizedDescription
            return false
        }
    }

    private func desktopSnapshotLocation() throws -> URL {
        guard let file = desktopImportURL, file.isFileURL else { throw FormError.desktopImportLocation }
        return file
    }

    private func requireVacantDesktopSnapshot(_ file: URL) throws {
        if FileManager.default.fileExists(atPath: file.path) {
            hasDesktopImport = true
            throw FormError.desktopImportExists
        }
    }

    private func withDesktopImportLock<T>(for file: URL, _ operation: () throws -> T) throws -> T {
        // Keep the sidecar's identity across rollbacks so all preview instances use the same lock.
        let lockFile = file.appendingPathExtension("lock")
        let flags = O_CREAT | O_RDWR | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK
        let descriptor = Darwin.open(lockFile.path, flags, mode_t(0o600))
        guard descriptor >= 0 else { throw FormError.desktopImportLocation }
        defer { _ = Darwin.close(descriptor) }
        var info = stat()
        guard fstat(descriptor, &info) == 0, info.st_mode & mode_t(S_IFMT) == mode_t(S_IFREG),
              info.st_uid == geteuid() else { throw FormError.desktopImportLocation }
        guard flock(descriptor, LOCK_EX | LOCK_NB) == 0 else { throw FormError.desktopImportBusy }
        return try operation()
    }

    private func readDesktopSnapshot() throws -> String {
        let file = try desktopSnapshotLocation()
        guard FileManager.default.fileExists(atPath: file.path) else {
            hasDesktopImport = false
            throw FormError.desktopImportMissing
        }
        let values = try file.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
        guard values.isRegularFile == true, values.isSymbolicLink == false else {
            throw FormError.desktopImportLocation
        }
        return try readDesktopJSON(file)
    }

    private func readDesktopJSON(_ file: URL) throws -> String {
        guard file.pathExtension.lowercased() == "json" else { throw FormError.unsupportedDesktopLibrary }
        return try readUTF8File(
            file, limit: Self.desktopLibraryLimit, unsupported: .unsupportedDesktopLibrary,
            unreadable: .unreadableDesktopLibrary
        )
    }
}

@MainActor
func copyToClipboard(_ text: String, to clipboard: NSPasteboard = .general) throws {
    clipboard.clearContents()
    guard clipboard.setString(text, forType: .string) else { throw FormError.copyFailed }
}
