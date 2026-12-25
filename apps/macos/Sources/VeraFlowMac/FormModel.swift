import AppKit
import Combine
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
    @Published private(set) var dirty = false
    @Published private(set) var drafts: [String: FieldDraft] = [:]
    @Published var verifying: FormField?
    @Published var problem: String?
    @Published var notice: String?

    private let preferences: UserDefaults
    private let pickSaveDestination: SaveDestinationPicker
    private static let recentKey = "recentFormPaths"
    private static let recentTitleKey = "recentFormTitles"
    private static let recentLimit = 12
    private var engine: FormEngine?
    private var outputPreviewVisible = false

    init(
        preferences: UserDefaults = .standard,
        engine: FormEngine? = nil,
        pickSaveDestination: SaveDestinationPicker? = nil
    ) {
        self.preferences = preferences
        self.engine = engine
        self.pickSaveDestination = pickSaveDestination ?? Self.showSavePanel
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
            guard url.isFileURL, ["veraflow", "vf"].contains(url.pathExtension.lowercased()) else {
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
        guard let app = chooseAppJSON(
            title: String(localized: "Choose a VeraFlow App Package")
        ), let record = chooseAppJSON(
            title: String(localized: "Choose a VeraFlow App Record"),
            directory: app.deletingLastPathComponent()
        ) else { return }
        openAppRecord(app, record: record, selectWorkspace: chooseWorkspace)
    }

    func openAppRecord(
        _ app: URL, record: URL, selectWorkspace: ([FormChoice]) -> String?
    ) {
        do {
            let parameters = ["app": try readFile(app, asAppJSON: true),
                              "record": try readFile(record, asAppJSON: true)]
            let inspection = try request("inspect-app-record", parameters)
            guard let workspaces = inspection.appWorkspaces, !workspaces.isEmpty else {
                throw FormError.invalidReply
            }
            let selection = workspaces.count == 1 ? workspaces[0].id : selectWorkspace(workspaces)
            guard let selection, resolveEdits() else { return }
            var opening = parameters
            opening["workspace"] = selection
            let reply = try request("open-app-record", opening)
            try finishOpen(reply, file: Self.canonicalFile(record))
        } catch { problem = error.localizedDescription }
    }

    private func chooseAppJSON(title: String, directory: URL? = nil) -> URL? {
        let panel = NSOpenPanel()
        panel.title = title
        panel.directoryURL = directory
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        panel.allowedContentTypes = [.json]
        return panel.runModal() == .OK ? panel.url : nil
    }

    private func chooseWorkspace(_ workspaces: [FormChoice]) -> String? {
        let dialog = NSAlert()
        dialog.messageText = String(localized: "Choose a Workspace")
        let picker = NSPopUpButton(frame: NSRect(x: 0, y: 0, width: 360, height: 28), pullsDown: false)
        picker.setAccessibilityLabel(String(localized: "Workspace"))
        picker.addItems(withTitles: workspaces.map { "\($0.label) [\($0.id)]" })
        picker.selectItem(at: 0)
        dialog.accessoryView = picker
        dialog.addButton(withTitle: String(localized: "Open"))
        dialog.addButton(withTitle: String(localized: "Cancel"))
        dialog.buttons.last?.keyEquivalent = "\u{1b}"
        guard dialog.runModal() == .alertFirstButtonReturn,
              workspaces.indices.contains(picker.indexOfSelectedItem) else { return nil }
        return workspaces[picker.indexOfSelectedItem].id
    }

    private func readFile(_ url: URL, asAppJSON: Bool) throws -> String {
        let unsupported = asAppJSON ? FormError.unsupportedAppFile : .unsupportedFile
        let unreadable = asAppJSON ? FormError.unreadableAppFile : .unreadableFile
        guard url.isFileURL, !asAppJSON || url.pathExtension.lowercased() == "json" else {
            throw unsupported
        }
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        let file = Self.canonicalFile(url)
        guard try file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true else {
            throw unsupported
        }
        let handle = try FileHandle(forReadingFrom: file)
        defer { try? handle.close() }
        let limit = 4 * 1024 * 1024
        let data = try handle.read(upToCount: limit + 1) ?? Data()
        guard !data.isEmpty, data.count <= limit, let text = String(data: data, encoding: .utf8) else {
            throw unreadable
        }
        return text
    }

    private func finishOpen(_ reply: EngineReply, file: URL) throws {
        try update(reply)
        document = file
        dirty = false
        drafts = [:]
        verifying = nil
        notice = nil
        refreshOutputPreview()
    }

    func closeForm() {
        guard resolveEdits() else { return }
        if engine != nil { _ = try? request("close") }
        engine = nil
        form = nil
        preparedOutput = nil
        outputPreview = nil
        previewProblem = nil
        document = nil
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

    func draftValue(_ value: String, for field: FormField) {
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
            if !isRecord { remember(saved, title: form.title) }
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

@MainActor
func copyToClipboard(_ text: String, to clipboard: NSPasteboard = .general) throws {
    clipboard.clearContents()
    guard clipboard.setString(text, forType: .string) else { throw FormError.copyFailed }
}
