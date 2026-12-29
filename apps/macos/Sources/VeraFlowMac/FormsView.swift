import AppKit
import SwiftUI

// Use SwiftUI's property wrapper on toolchains that lack its State macro plug-in.
private typealias ViewState<Value> = State<Value>

@MainActor
struct FormsView: View {
    private enum Page: Hashable {
        case review, output, guided
    }
    private enum ReviewAnchor: Hashable {
        case output
    }

    @ObservedObject var model: FormModel
    @ViewState private var page: Page = .review
    @ViewState private var reviewPreviewOverride: Bool? = nil
    @FocusState private var focusedField: String?

    private var paneBackground: Color { Color(nsColor: .controlBackgroundColor) }
    private var showsPreview: Bool { reviewPreviewOverride ?? !model.effectiveHideLivePreview }
    private var showsOutputContent: Bool {
        model.form?.outputId != nil && (page == .output || (page == .review && showsPreview))
    }

    var body: some View {
        Group {
            if let form = model.form {
                document(form)
            } else {
                welcome
            }
        }
        .background(paneBackground)
        .buttonStyle(.bordered)
        .onChange(of: model.document) { _ in
            page = .review
            reviewPreviewOverride = nil
        }
        .onChange(of: model.form?.appRecord) { _ in
            page = .review
            reviewPreviewOverride = nil
            focusedField = nil
        }
        .onChange(of: model.importedDesktopItemID) { _ in
            page = .review
            reviewPreviewOverride = nil
            focusedField = nil
        }
        .onChange(of: model.form?.outputId) { outputID in
            if outputID == nil { page = .review }
        }
        .onChange(of: showsOutputContent) { model.setOutputPreviewVisible($0) }
        .sheet(item: $model.verifying) { field in
            FieldVerification(field: field) { try model.verify(field, candidate: $0) }
        }
        .alert("VeraFlow", isPresented: Binding(
            get: { model.problem != nil },
            set: { if !$0 { model.problem = nil } }
        )) {
            Button("OK", role: .cancel) { model.problem = nil }
        } message: {
            Text(model.problem ?? "")
        }
    }

    private func fileAction(_ title: String, _ detail: String, icon: String,
                            action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 14) {
                Image(systemName: icon)
                    .font(.title2).foregroundStyle(Color.accentColor)
                    .frame(width: 42, height: 42)
                    .background(Color.accentColor.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
                VStack(alignment: .leading, spacing: 4) {
                    Text(title).font(.headline)
                    Text(detail).font(.callout).foregroundStyle(.secondary).lineLimit(2)
                }
                Spacer()
                Image(systemName: "chevron.right").foregroundStyle(.secondary)
            }
            .padding(16)
            .background(paneBackground, in: RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.secondary.opacity(0.2)))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private var welcome: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text("Forms & files").font(.largeTitle.bold()).accessibilityAddTraits(.isHeader)
                Text("Open a form or continue work on a record.").foregroundStyle(.secondary)
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 270), spacing: 12)], spacing: 12) {
                    fileAction("Open Form", "Fill out an existing form", icon: "doc.text", action: model.chooseForm)
                    fileAction("Open App Record", "Continue a saved record", icon: "folder", action: model.chooseAppRecord)
                    fileAction("New App Record", "Choose an App to start a record", icon: "plus", action: model.chooseNewAppRecord)
                }
                HStack {
                    Text("Recent forms").font(.title2.weight(.semibold)).accessibilityAddTraits(.isHeader)
                    Spacer()
                    if !model.recent.isEmpty {
                        Button("Clear Recent Forms", action: model.clearRecent).buttonStyle(.borderless)
                    }
                }.padding(.top, 12)
                if model.recent.isEmpty {
                    Text("Forms you open will appear here.").foregroundStyle(.secondary)
                }
                ForEach(model.recent, id: \.self) { file in
                    fileAction(model.recentTitle(for: file), file.deletingLastPathComponent().path, icon: "clock") {
                        model.open(file)
                    }.help(file.path)
                }
            }
            .frame(maxWidth: 980, alignment: .leading)
            .padding(30)
            .frame(maxWidth: .infinity)
        }
        .background(Color(nsColor: .windowBackgroundColor))
    }

    private var sidebar: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("VeraFlow")
                .font(.custom("Helvetica Neue", size: 27, relativeTo: .title).weight(.bold))
                .tracking(-1.1)
                .accessibilityAddTraits(.isHeader)
                .padding([.top, .horizontal], 16)
            List {
                Section("Recently opened forms") {
                    if model.recent.isEmpty {
                        Text("Forms you open appear here.")
                            .foregroundStyle(.secondary)
                    }
                    ForEach(model.recent, id: \.self) { file in
                        let selected = file == model.document
                        Button { model.open(file) } label: {
                            VStack(alignment: .leading, spacing: 3) {
                                Text(model.recentTitle(for: file))
                                    .lineLimit(2)
                                Text(file.deletingLastPathComponent().lastPathComponent)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(1)
                            }
                            .padding(.vertical, 3)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .help(file.path)
                        .accessibilityAddTraits(selected ? .isSelected : [])
                        .listRowBackground(
                            RoundedRectangle(cornerRadius: 8)
                                .fill(Color.primary.opacity(selected ? 0.09 : 0))
                                .padding(.horizontal, 8)
                        )
                    }
                }
            }
            .listStyle(.sidebar)
            .scrollContentBackground(.hidden)
            HStack {
                Button(action: model.chooseForm) {
                    Label("Open Form…", systemImage: "doc")
                }
                Spacer()
                if !model.recent.isEmpty {
                    Menu {
                        Button("Clear Recent Forms", action: model.clearRecent)
                    } label: {
                        Label("Recent Forms Options", systemImage: "ellipsis.circle")
                            .labelStyle(.iconOnly)
                    }
                    .menuStyle(.borderlessButton)
                    .menuIndicator(.hidden)
                    .help("Recent Forms Options")
                    .fixedSize()
                }
            }
            .padding([.bottom, .horizontal], 16)
        }
        .background(paneBackground)
    }

    private func document(_ form: FormSnapshot) -> some View {
        GeometryReader { geometry in
            let reviewPreview = page == .review && showsPreview && form.outputId != nil
            let docked = reviewPreview && geometry.size.width >= 900
            HStack(spacing: 0) {
                documentContents(form, inlinePreview: reviewPreview && !docked)
                if docked {
                    Divider()
                    ScrollView {
                        PreparedOutputView(model: model, form: form, inReview: true)
                            .padding(20)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .frame(width: min(410, geometry.size.width * 0.39))
                }
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            let reviewActions = page == .review && form.outputId != nil
            let hasEdits = model.dirty || !model.drafts.isEmpty
            if reviewActions || model.notice != nil || hasEdits {
                VStack(spacing: 8) {
                    Divider()
                    if reviewActions {
                        HStack {
                            Spacer()
                            Button(action: { reviewPreviewOverride = !showsPreview }) {
                                if showsPreview { Text("Hide Preview") }
                                else { Text("Preview Output") }
                            }
                            Button("Copy Output") { model.copyCurrentOutput() }
                                .buttonStyle(.borderedProminent)
                                .keyboardShortcut(.return, modifiers: .command)
                        }
                    }
                    if model.notice != nil || hasEdits {
                        HStack {
                            if let notice = model.notice { Text(notice) }
                            Spacer()
                            if hasEdits { Text("Unsaved changes") }
                        }
                        .font(.callout)
                        .foregroundStyle(.secondary)
                    }
                }
                .padding(.horizontal, 28)
                .padding(.bottom, 10)
                .background(paneBackground)
            }
        }
    }

    private func documentContents(_ form: FormSnapshot, inlinePreview: Bool) -> some View {
        ScrollViewReader { scroll in
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text(form.title)
                        .font(.system(size: 32, weight: .semibold))
                        .accessibilityAddTraits(.isHeader)
                    if let workspace = form.appRecord?.workspaceLabel {
                        Text(workspace).foregroundStyle(.secondary)
                    }
                    if let instructions = form.instructions {
                        Text(instructions).foregroundStyle(.secondary)
                    }
                    HStack {
                        Button("Open Form…", action: model.chooseForm)
                        Menu("Open Recent") {
                            ForEach(model.recent, id: \.self) { file in
                                Button { model.open(file) } label: {
                                    Text(model.recentTitle(for: file))
                                }
                                .help(file.path)
                            }
                        }
                        .disabled(model.recent.isEmpty)
                        Button("Save Copy…") { model.saveCopy() }
                        Button(action: model.closeForm) {
                            if form.appRecord == nil { Text("Close Form") }
                            else { Text("Close App Record") }
                        }
                    }

                    if let step = form.step {
                        stepControls(step)
                    }
                    if form.outputs.count > 1 {
                        Picker("Output", selection: Binding(
                            get: { form.outputId ?? "" },
                            set: { model.selectOutput($0) }
                        )) {
                            ForEach(form.outputs) { output in
                                Text(output.label).tag(output.id)
                            }
                        }
                        .pickerStyle(.menu)
                    }
                    if form.outputId != nil {
                        Picker("View", selection: Binding(
                            get: { page },
                            set: { nextPage in
                                guard nextPage == .review || model.commitDrafts() else { return }
                                page = nextPage
                            }
                        )) {
                            Text("Review").tag(Page.review)
                            Text("Output").tag(Page.output)
                            Text("Guided Entry").tag(Page.guided)
                        }
                        .pickerStyle(.segmented)
                        .labelsHidden()
                        .accessibilityLabel("View")
                    }
                    Divider()
                    if page == .output && form.outputId != nil {
                        PreparedOutputView(model: model, form: form)
                    } else if page == .guided && form.outputId != nil {
                        GuidedEntryView(form: form) { model.problem = $0.localizedDescription }
                            .id(form.outputId)
                    } else {
                        if form.assistantEnabled == true { AssistantPanel(model: model) }
                        VStack(spacing: 0) {
                            ForEach(form.fields) { field in
                                fieldRow(field)
                                    .id(field.id)
                                Divider()
                            }
                        }
                        .background(ReviewTabNavigation(move: moveField))
                        .onAppear { focusFirstField() }
                        .onChange(of: form.step?.index) { _ in focusFirstField() }
                        .onChange(of: model.document) { _ in focusFirstField() }
                        if form.fields.isEmpty {
                            Text("No fields to review.").foregroundStyle(.secondary)
                        }
                        if inlinePreview && form.outputId != nil {
                            Divider()
                            PreparedOutputView(model: model, form: form, inReview: true)
                                .id(ReviewAnchor.output)
                        }
                    }
                }
                .padding(28)
                .frame(maxWidth: 850, alignment: .leading)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .onChange(of: focusedField) { [focusedField] next in
                if let previous = focusedField, next != previous {
                    model.commitDraft(previous)
                }
                if let next { scroll.scrollTo(next) }
            }
            .onChange(of: inlinePreview) { visible in
                if visible { scroll.scrollTo(ReviewAnchor.output, anchor: .top) }
            }
        }
    }

    private func stepControls(_ step: FormStep) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(step.title).font(.headline)
            HStack {
                Button("Previous Step") { model.moveStep(-1) }.disabled(step.index == 0)
                Button("Next Step") { model.moveStep(1) }
                    .disabled(step.index + 1 == step.count || (!step.ready && model.drafts.isEmpty))
                Text("Step \(step.index + 1) of \(step.count)")
                    .foregroundStyle(.secondary)
            }
        }
    }

    private func fieldRow(_ field: FormField) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(field.label)
                .font(.subheadline.weight(.medium))
                .foregroundStyle(.secondary)
                .accessibilityAddTraits(.isHeader)
            if let instructions = field.instructions {
                Text(instructions).foregroundStyle(.secondary)
            }
            HStack(alignment: field.multiline ? .top : .center, spacing: 16) {
                fieldInput(field)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Button {
                    model.startVerification(field.id)
                } label: {
                    Label("Verify…", systemImage: "checkmark.circle").labelStyle(.iconOnly)
                }
                .help(Text("Verify \(field.label)"))
                .accessibilityLabel(Text("Verify \(field.label)"))
                .disabled(model.value(for: field).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            if let error = model.drafts[field.id]?.error {
                Label(error, systemImage: "exclamationmark.circle")
                    .font(.caption).foregroundStyle(.red)
            } else if model.drafts[field.id] == nil, let status = fieldStatus(field) {
                Text(status).font(.caption).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 13)
    }

    @ViewBuilder
    private func fieldInput(_ field: FormField) -> some View {
        let answer = Binding(
            get: { model.value(for: field) },
            set: { model.draftValue($0, for: field) }
        )
        if field.usesCheckbox {
            Toggle(field.label, isOn: Binding(
                get: { answer.wrappedValue == "true" },
                set: { model.selectChoice($0 ? "true" : "false", in: field) }
            ))
            .toggleStyle(.checkbox)
            .labelsHidden()
            .focusable()
            .focused($focusedField, equals: field.id)
        } else if !field.options.isEmpty {
            let selection = Binding(
                get: { answer.wrappedValue },
                set: { model.selectChoice($0, in: field) }
            )
            let choices = ForEach(field.options) { choice in
                Text(displayValue(choice.id, field: field)).tag(choice.id)
            }
            if field.kind == "radio" {
                Picker(field.label, selection: selection) {
                    choices
                    Text("Unanswered").tag("")
                }
                .pickerStyle(.radioGroup)
                .labelsHidden()
                .focusable()
                .focused($focusedField, equals: field.id)
            } else {
                Picker(field.label, selection: selection) {
                    Text("Choose an answer").tag("")
                    choices
                }
                .labelsHidden()
                .focusable()
                .focused($focusedField, equals: field.id)
                .onMoveCommand { direction in
                    guard direction == .up || direction == .down else { return }
                    let ids = [""] + field.options.map(\.id)
                    let index = (ids.firstIndex(of: answer.wrappedValue) ?? 0) + (direction == .up ? -1 : 1)
                    if ids.indices.contains(index) { model.selectChoice(ids[index], in: field) }
                }
                .help("Use the Up and Down arrow keys to choose an answer.")
            }
        } else if field.multiline {
            TextEditor(text: answer)
                .font(.body)
                .frame(minHeight: 72)
                .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(.quaternary))
                .accessibilityLabel(Text(field.label))
                .focused($focusedField, equals: field.id)
        } else {
            TextField(field.label, text: answer)
                .textFieldStyle(.roundedBorder)
                .focused($focusedField, equals: field.id)
                .onSubmit { model.commitDraft(field.id) }
        }
    }

    private func moveField(backward: Bool) -> ReviewTabNavigation.Result {
        guard let id = focusedField, let fields = model.form?.fields,
              let index = fields.firstIndex(where: { $0.id == id }) else { return .ignored }
        guard model.commitDraft(id) else { return .handled }
        let current = model.form?.fields ?? []
        let remaining = backward ? Array(fields[..<index].reversed()) : Array(fields.dropFirst(index + 1))
        let nextIndex = current.firstIndex { $0.id == id }.map { $0 + (backward ? -1 : 1) }
        let next = nextIndex.flatMap { current.indices.contains($0) ? current[$0] : nil }
            ?? remaining.first { field in current.contains { $0.id == field.id } }
        guard let next else { return .leaveFields }
        Task { @MainActor in focusedField = next.id }
        return .handled
    }

    private func focusFirstField() {
        Task { @MainActor in focusedField = model.form?.fields.first?.id }
    }
}

@MainActor
private struct GuidedEntryView: View {
    let form: FormSnapshot
    let report: (Error) -> Void
    @ViewState private var selected = ""
    @ViewState private var copied: String?

    private var index: Int { form.items.firstIndex { $0.id == selected } ?? 0 }
    private var item: GuidedItem? { form.items.indices.contains(index) ? form.items[index] : nil }
    private var hasNext: Bool { index + 1 < form.items.count }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let instructions = form.outputInstructions {
                Text(instructions).foregroundStyle(.secondary)
            }
            if let item {
                Picker("Answer sheet", selection: Binding(
                    get: { item.id },
                    set: { selected = $0; copied = nil }
                )) {
                    ForEach(form.items) { choice in Text(choice.label).tag(choice.id) }
                }
                .pickerStyle(.menu)
                HStack {
                    Text(item.label).font(.title2.weight(.semibold))
                    Spacer()
                    Text("\(index + 1) of \(form.items.count)").foregroundStyle(.secondary)
                        .monospacedDigit()
                }
                Text(guidedStatus(item.status)).foregroundStyle(.secondary)
                if let text = item.text {
                    if item.manual { Text("Enter or select this manually.").foregroundStyle(.secondary) }
                    Text(item.boolean.map { booleanLabel($0) } ?? text)
                        .font(.body)
                        .textSelection(.enabled)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.vertical, 8)
                }
                HStack {
                    if item.copyableText != nil {
                        if hasNext {
                            Button("Copy", action: { copy(item, advancing: false) })
                            Button("Copy & Advance", action: { copy(item, advancing: true) })
                                .buttonStyle(.borderedProminent)
                                .keyboardShortcut(.return, modifiers: .command)
                        } else {
                            Button("Copy", action: { copy(item, advancing: false) })
                                .buttonStyle(.borderedProminent)
                                .keyboardShortcut(.return, modifiers: .command)
                        }
                    }
                    Spacer()
                    Button("Previous") { move(-1) }.disabled(index == 0)
                    Button("Next") { move(1) }.disabled(!hasNext)
                }
                if let copied { Text("Copied to clipboard · \(copied)").foregroundStyle(.secondary) }
            } else {
                Text("No answers in this output.").foregroundStyle(.secondary)
            }
        }
    }

    private func move(_ offset: Int) {
        let next = index + offset
        guard form.items.indices.contains(next) else { return }
        selected = form.items[next].id
        copied = nil
    }

    private func copy(_ item: GuidedItem, advancing: Bool) {
        guard let value = item.copyableText else { return }
        do { try copyToClipboard(value) }
        catch {
            report(error)
            return
        }
        if advancing { move(1) }
        copied = item.label
    }
}

@MainActor
private struct FieldVerification: View {
    let field: FormField
    let save: (String) throws -> Void
    @Environment(\.dismiss) private var dismiss
    @ViewState private var value = ""
    @ViewState private var problem: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Verify \(field.label)")
                .font(.title2.weight(.semibold))
            Text("Enter the value from an independent source.")
                .foregroundStyle(.secondary)
            if !field.options.isEmpty {
                Picker("Answer", selection: $value) {
                    Text("Choose an answer").tag("")
                    ForEach(field.options) { choice in
                        Text(displayValue(choice.id, field: field)).tag(choice.id)
                    }
                }
            } else if field.multiline {
                TextEditor(text: $value)
                    .accessibilityLabel("Answer")
                    .frame(minHeight: 105)
            } else {
                TextField("Answer", text: $value)
            }
            if let problem { Text(problem).foregroundStyle(.red) }
            HStack {
                Spacer()
                Button("Cancel", role: .cancel) { dismiss() }.keyboardShortcut(.cancelAction)
                Button("Compare") {
                    do { try save(value); dismiss() }
                    catch { problem = error.localizedDescription }
                }
                .disabled(value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .keyboardShortcut(.defaultAction)
            }
        }
        .padding(24)
        .frame(width: 440)
    }
}

private func booleanLabel(_ value: Bool) -> String {
    value ? String(localized: "Yes") : String(localized: "No")
}

private func displayValue(_ value: String, field: FormField) -> String {
    if field.kind == "boolean", ["true", "false"].contains(value) {
        return booleanLabel(value == "true")
    }
    return field.options.first { $0.id == value }?.label ?? value
}

private func fieldStatus(_ field: FormField) -> String? {
    if field.status == "mismatch" { return String(localized: "Source differs") }
    if field.status == "verified" { return String(localized: "Source independently verified") }
    if field.needsCheck { return String(localized: "Needs verification") }
    if field.needsValue { return String(localized: "Required value is missing") }
    if field.value == nil {
        return field.optional ? String(localized: "Optional") : String(localized: "Unanswered")
    }
    return nil
}

private func guidedStatus(_ status: String) -> String {
    switch status {
    case "verified": return String(localized: "Source independently verified")
    case "prepared": return String(localized: "Ready")
    case "missing": return String(localized: "Required value is missing")
    case "optional": return String(localized: "Optional · no value supplied")
    case "unverified": return String(localized: "Needs verification")
    case "invalid": return String(localized: "Check the field value")
    case "stepBlocked": return String(localized: "Complete required fields and checks for this step")
    default: return String(localized: "Review this answer")
    }
}
