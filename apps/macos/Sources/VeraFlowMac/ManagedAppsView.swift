import AppKit
import ImageIO
import SwiftUI
import UniformTypeIdentifiers

private enum WorkbenchStyle {
    static let canvas = Color(nsColor: .windowBackgroundColor)
    static let card = Color(nsColor: .controlBackgroundColor)
    static let rule = Color.primary.opacity(0.10)
    static let actionGrid = [GridItem(.adaptive(minimum: 208), spacing: 14, alignment: .top)]
}

@MainActor
struct ManagedAppsView: View {
    @ObservedObject var model: ManagedAppsModel
    let openFiles: () -> Void

    @State private var search = ""
    @State private var verificationField: FormField?
    @State private var verificationValue = ""
    @State private var ticketAccessNumber = ""
    @State private var linkingExistingRecordID: String?
    @State private var confirmResumeTicketPreparation = false
    @State private var showChangeTicketLink = false
    @State private var replacementAccessNumber = ""
    @State private var confirmUnlinkTicket = false
    @State private var recordToRemove: ManagedAppRecord?
    @State private var showRemoveRecord = false

    var body: some View {
        HStack(spacing: 0) {
            sidebar
            Divider()
            VStack(spacing: 0) {
                breadcrumb
                Divider()
                ScrollView {
                    page
                        .frame(maxWidth: 1_040, alignment: .leading)
                        .padding(.horizontal, 32)
                        .padding(.vertical, 28)
                        .frame(maxWidth: .infinity)
                        .id(model.route)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(WorkbenchStyle.canvas)
        }
        .onChange(of: model.route) { route in
            search = ""
            ticketAccessNumber = model.record?.pendingTicket?.accessNumber ?? ""
            if case .record = route { return }
            linkingExistingRecordID = nil
        }
        .task(id: model.ticketLookup?.request.requestId) {
            if let request = model.ticketLookup?.request.requestId {
                await model.monitorTicketLookup(request)
            }
        }
        .confirmationDialog("Return to ticket preparation?", isPresented: $confirmResumeTicketPreparation, titleVisibility: .visible) {
            Button("Resume Ticket Preparation") { model.resumeTicketPreparation() }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Continue only if you did not submit this case in Chrome. If you already submitted it, enter its Access number instead.")
        }
        .confirmationDialog("Remove this case?", isPresented: $showRemoveRecord, titleVisibility: .visible, presenting: recordToRemove) { record in
            Button("Remove Case", role: .destructive) { model.removeRecord(record) }
            Button("Cancel", role: .cancel) { }
        } message: { record in
            Text("Remove \(record.reference ?? record.title) from this VeraFlow library?")
        }
        .alert("VeraFlow", isPresented: Binding(
            get: { model.problem != nil },
            set: { if !$0 { model.problem = nil } }
        )) {
            Button("OK", role: .cancel) { model.problem = nil }
        } message: {
            Text(model.problem ?? "")
        }
        .sheet(item: $model.defaultsEditor) { editor in
            LibraryDefaultsSheet(editor: editor) { values in
                model.saveLibraryDefaults(values, editor: editor)
            }
        }
        .sheet(isPresented: $showChangeTicketLink) {
            VStack(alignment: .leading, spacing: 16) {
                Text("Change Ticket Link").font(.title2.weight(.semibold))
                Text("The current ticket stays linked until VeraFlow verifies the replacement in Chrome.")
                    .foregroundStyle(.secondary)
                TextField("Replacement Access number", text: $replacementAccessNumber,
                          prompt: Text("Enter the full Access number"))
                    .textFieldStyle(.roundedBorder)
                HStack {
                    Spacer()
                    Button("Cancel", role: .cancel) { showChangeTicketLink = false }
                        .keyboardShortcut(.cancelAction)
                    Button("Verify Replacement") {
                        let number = replacementAccessNumber
                        showChangeTicketLink = false
                        Task { await model.startTicketLookup(accessNumber: number, intent: .replace) }
                    }
                    .buttonStyle(.borderedProminent)
                    .keyboardShortcut(.defaultAction)
                    .disabled(replacementAccessNumber.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .padding(26)
            .frame(width: 450, alignment: .leading)
        }
        .sheet(item: $model.existingTicketReview) { review in
            VStack(alignment: .leading, spacing: 16) {
                Text(review.readback.creation == nil ? "Link Existing Ticket" : "Link Newly Created Ticket")
                    .font(.title2.weight(.semibold))
                Text("Link \(review.readback.ticketNumber) to \(review.expected.reference ?? review.expected.title)?")
                ScrollView { existingTicketDetails(review.readback) }
                    .frame(maxHeight: 240)
                HStack {
                    Spacer()
                    Button("Cancel", role: .cancel) { model.existingTicketReview = nil }
                        .keyboardShortcut(.cancelAction)
                    Button("Link Ticket") {
                        do { try model.confirmExistingTicket(review) }
                        catch {
                            model.existingTicketReview = nil
                            model.problem = error.localizedDescription
                        }
                    }
                    .buttonStyle(.borderedProminent)
                }
            }
            .padding(26)
            .frame(width: 450, alignment: .leading)
        }
        .sheet(item: $verificationField) { field in
            VStack(alignment: .leading, spacing: 18) {
                Text("Verify \(field.label)").font(.title2.weight(.semibold))
                TextField("Independent value", text: $verificationValue)
                    .textFieldStyle(.roundedBorder)
                HStack {
                    Spacer()
                    Button("Cancel", role: .cancel) { verificationField = nil }
                        .keyboardShortcut(.cancelAction)
                    Button("Verify") {
                        model.verify(verificationValue, fieldID: field.id)
                        verificationField = nil
                    }
                    .buttonStyle(.borderedProminent)
                    .keyboardShortcut(.defaultAction)
                    .disabled(verificationValue.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .padding(26)
            .frame(width: 390)
        }
    }

    private var sidebar: some View {
        VStack(alignment: .leading, spacing: 14) {
            Label {
                Text("VeraFlow").font(.title3.weight(.semibold))
            } icon: {
                Image(systemName: "square.grid.2x2.fill")
                    .foregroundStyle(Color.accentColor)
            }
            .padding(.horizontal, 10)
            .padding(.top, 10)
            ScrollView {
                VStack(alignment: .leading, spacing: 4) {
                    navButton("Apps", icon: "square.grid.2x2", selected: model.route == .launcher) {
                        model.showLauncher()
                    }
                    ForEach(model.apps) { entry in
                        navButton(entry.manifest.experience.name, icon: entry.manifest.experience.icon,
                                  artwork: entry.manifest.experience.iconPNG,
                                  selected: model.appID == entry.id) {
                            model.openApp(entry.id)
                        }
                    }
                    if let app = model.app {
                        Divider().padding(.vertical, 9)
                        Text("Workspaces")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.secondary)
                            .padding(.horizontal, 10)
                            .padding(.bottom, 4)
                        navButton("Home", icon: "house", selected: model.route == .home) { model.showHome() }
                        let browse = app.manifest.experience.home.cards.filter { $0.kind == .browse }
                        ForEach(browse, id: \.id) { card in
                            navButton(card.title, icon: card.icon, selected: model.route.workspaceID == card.workspace) {
                                model.showWorkspace(card.workspace)
                            }
                        }
                    }
                }
            }
            Divider()
            navButton("Open App Package…", icon: "plus.app", selected: false) { _ = model.choosePackage() }
            navButton("Forms & files", icon: "document", selected: false, action: openFiles)
        }
        .padding(12)
        .frame(width: 218)
        .frame(maxHeight: .infinity, alignment: .topLeading)
        .background(.regularMaterial)
    }

    private func navButton(
        _ title: String, icon: String, artwork: String? = nil, selected: Bool, action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 10) {
                if let image = managedAppArtwork(artwork) {
                    Image(nsImage: image)
                        .resizable()
                        .scaledToFit()
                        .frame(width: 18, height: 18)
                        .clipShape(RoundedRectangle(cornerRadius: 4))
                        .accessibilityHidden(true)
                } else {
                    Image(systemName: icon)
                        .frame(width: 18)
                        .foregroundStyle(selected ? Color.accentColor : Color.secondary)
                        .accessibilityHidden(true)
                }
                Text(title).lineLimit(2)
                Spacer(minLength: 0)
            }
            .font(.system(size: 13, weight: selected ? .semibold : .regular))
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(selected ? Color.accentColor.opacity(0.12) : .clear, in: RoundedRectangle(cornerRadius: 8))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isSelected] : [])
    }

    private var breadcrumb: some View {
        HStack(spacing: 8) {
            if let app = model.app {
                Button(app.manifest.experience.name) { model.showHome() }.buttonStyle(.plain)
                    .fontWeight(.semibold)
                if let id = model.route.workspaceID, let workspace = model.workspace(id) {
                    Image(systemName: "chevron.forward").font(.caption2).accessibilityHidden(true)
                    Button(workspace.label) { model.showWorkspace(id) }.buttonStyle(.plain)
                        .foregroundStyle(.secondary)
                } else {
                    Text("App version \(app.manifest.release)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            } else {
                Text("Apps").fontWeight(.semibold)
            }
            Spacer()
            if model.form != nil {
                Menu {
                    Button {
                        model.chooseRecordToImport()
                    } label: {
                        Label("Import Record…", systemImage: "square.and.arrow.down")
                    }
                    Button {
                        model.exportRecord()
                    } label: {
                        Label("Export Record…", systemImage: "square.and.arrow.up")
                    }
                    .disabled(!model.canExportRecord)
                    Divider()
                    Button(role: .destructive) {
                        recordToRemove = model.record
                        showRemoveRecord = recordToRemove != nil
                    } label: {
                        Label("Remove Case…", systemImage: "trash")
                    }
                    .disabled(!model.canRemoveRecord)
                } label: {
                    Image(systemName: "ellipsis.circle")
                        .accessibilityLabel("Record options")
                }
                .menuStyle(.borderlessButton)
                .fixedSize()
            }
        }
        .font(.subheadline)
        .padding(.horizontal, 30)
        .frame(minHeight: 46)
    }

    @ViewBuilder
    private var page: some View {
        switch model.route {
        case .launcher:
            launcher
        case .home:
            if let app = model.app { home(app) }
        case .workspace(let id):
            if let workspace = model.workspace(id) { workspacePage(workspace) }
        case .record(let id, _):
            if let workspace = model.workspace(id), let form = model.form, let design = model.layout(id) {
                recordPage(workspace: workspace, design: design, form: form)
            }
        }
    }

    private var launcher: some View {
        VStack(alignment: .leading, spacing: 24) {
            WorkbenchHeading(title: "Apps", summary: nil, icon: "square.grid.2x2")
            if let error = model.libraryError {
                Label(error, systemImage: "exclamationmark.triangle").foregroundStyle(.red)
            }
            if model.apps.isEmpty {
                WorkbenchCard(title: "Open an App package", summary: "Open a package once to add its Workspaces to VeraFlow.",
                              icon: "plus.app", prominent: true) { _ = model.choosePackage() }
            } else {
                LazyVGrid(columns: WorkbenchStyle.actionGrid, alignment: .leading, spacing: 14) {
                    ForEach(model.apps) { entry in
                        WorkbenchCard(title: entry.manifest.experience.name, summary: entry.manifest.experience.summary,
                                      icon: entry.manifest.experience.icon, artwork: entry.manifest.experience.iconPNG) {
                            model.openApp(entry.id)
                        }
                    }
                }
            }
        }
    }

    private func home(_ app: ManagedAppEntry) -> some View {
        let experience = app.manifest.experience
        let primary = experience.home.cards.first
        let recent = Array(app.records.sorted { $0.updatedAt > $1.updatedAt }.prefix(4))
        return VStack(alignment: .leading, spacing: 22) {
            WorkbenchHeading(title: experience.home.title, summary: experience.home.summary, icon: experience.icon,
                             artwork: experience.iconPNG)
            if let primary {
                card(primary, prominent: primary.kind == .create)
            }
            HStack {
                if let workspace = model.ticketEntryWorkspace {
                    Button {
                        model.createRecord(in: workspace)
                        linkingExistingRecordID = model.record?.id
                    } label: {
                        Label("Link Existing Ticket", systemImage: "link")
                    }
                }
                Button {
                    model.chooseRecordToImport()
                } label: {
                    Label("Import Record…", systemImage: "square.and.arrow.down")
                }
                if model.hasLibraryDefaults {
                    Button("Library Defaults…", action: model.editLibraryDefaults)
                }
            }
            WorkbenchTwoColumnCards {
                ForEach(Array(experience.home.cards.dropFirst()), id: \.id) { action in card(action) }
            }
            if !recent.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    Text("Recent records").font(.title3.weight(.semibold)).accessibilityAddTraits(.isHeader)
                    recordRows(recent) { record in model.openRecord(record, in: record.workspaceID) }
                }
                .padding(.top, 5)
            }
        }
    }

    private func card(_ card: ManagedAppExperience.Card, prominent: Bool = false) -> some View {
        WorkbenchCard(title: card.title, summary: card.summary, icon: card.icon, prominent: prominent) {
            switch card.kind {
            case .create: model.createRecord(in: card.workspace)
            case .browse: model.showWorkspace(card.workspace)
            }
        }
    }

    private func workspacePage(_ workspace: ManagedAppWorkspace) -> some View {
        let records = model.records(in: workspace.id)
        let shown = model.records(in: workspace.id, matching: search)
        return VStack(alignment: .leading, spacing: 22) {
            WorkbenchHeading(title: workspace.label, summary: model.layout(workspace.id)?.summary,
                             icon: model.layout(workspace.id)?.icon ?? "tray")
            if records.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Text("No records yet").font(.title3.weight(.semibold))
                    Text("Start a record from Home or bring in a portable copy.").foregroundStyle(.secondary)
                    HStack {
                        Button("Go to Home") { model.showHome() }.buttonStyle(.borderedProminent)
                        Button("Import Record…") { model.chooseRecordToImport(in: workspace.id) }
                    }
                    .padding(.top, 4)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .workbenchPanel()
            } else {
                HStack(spacing: 12) {
                    TextField("Search records", text: $search).textFieldStyle(.roundedBorder)
                    Button("Import Record…") { model.chooseRecordToImport(in: workspace.id) }
                }
                if shown.isEmpty {
                    Label("No matching records", systemImage: "magnifyingglass")
                        .foregroundStyle(.secondary).padding(.vertical, 10)
                } else {
                    recordRows(shown) { record in model.openRecord(record, in: workspace.id) }
                }
            }
        }
    }

    private func recordRows(
        _ entries: [ManagedAppRecord], open: @escaping (ManagedAppRecord) -> Void
    ) -> some View {
        let ambiguous = model.ambiguousReferences
        return VStack(spacing: 0) {
            ForEach(entries) { entry in
                let title = model.displayTitle(for: entry, disambiguating: ambiguous)
                if entry.id != entries.first?.id { Divider().padding(.leading, 52) }
                Button { open(entry) } label: {
                    HStack(spacing: 12) {
                        WorkbenchIcon(name: "doc.text", tint: .secondary, size: 30)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(title).font(.body.weight(.medium)).lineLimit(1)
                            let detail = [entry.subtitle, entry.reference == title ? nil : entry.reference]
                                .compactMap { $0 }.joined(separator: " · ")
                            if !detail.isEmpty { Text(detail).foregroundStyle(.secondary).lineLimit(1) }
                        }
                        Spacer(minLength: 12)
                        Text(entry.updatedAt, style: .relative)
                            .font(.subheadline).foregroundStyle(.secondary)
                        Image(systemName: "chevron.forward").font(.caption).foregroundStyle(.tertiary)
                            .accessibilityHidden(true)
                    }
                    .padding(.horizontal, 15)
                    .padding(.vertical, 10)
                    .contentShape(Rectangle())
                }
                .buttonStyle(WorkbenchPress())
            }
        }
        .background(WorkbenchStyle.card, in: RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(WorkbenchStyle.rule))
    }

    private func recordPage(
        workspace: ManagedAppWorkspace, design: ManagedAppExperience.Workspace, form: FormSnapshot
    ) -> some View {
        let configured = Set(design.sections.flatMap(\.fields))
        let fields = form.fields.filter { configured.isEmpty || configured.contains($0.id) }
        let actionRequired = Set(form.requiredByAction ?? [])
        let requiredChecks = Set(form.requiredChecksByAction ?? [])
        let required = fields.filter { !$0.optional || actionRequired.contains($0.id) || requiredChecks.contains($0.id) }
        let remaining = required.filter { field in
            field.needsValue || model.fieldErrors[field.id] != nil ||
                (requiredChecks.contains(field.id) && model.value(for: field) != "true") ||
                (actionRequired.contains(field.id) && model.value(for: field).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }.count
        let record = model.record
        let reference = record?.reference
        let title = record?.ticketLink?.readback.ticketNumber ??
            (reference != nil ? (record.map { model.displayTitle(for: $0) } ?? workspace.label) : workspace.label)
        let summary = reference != nil
            ? [workspace.label, record?.subtitle].compactMap { $0 }.joined(separator: " · ")
            : (record?.subtitle ?? design.summary)
        return VStack(alignment: .leading, spacing: 22) {
            VStack(alignment: .leading, spacing: 7) {
                WorkbenchHeading(title: title, summary: summary, icon: design.icon)
                if let reference {
                    Label {
                        VStack(alignment: .leading, spacing: 3) {
                            Text("VeraFlow reference").font(.caption).foregroundStyle(.secondary)
                            Text(reference).font(.subheadline.monospaced().weight(.medium))
                                .textSelection(.enabled)
                        }
                    } icon: {
                        Image(systemName: "number").foregroundStyle(Color.accentColor)
                            .accessibilityHidden(true)
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(WorkbenchStyle.card, in: RoundedRectangle(cornerRadius: 10))
                    .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(WorkbenchStyle.rule))
                }
            }
            recordStatus(remaining: remaining)
            if let link = record?.ticketLink {
                VStack(alignment: .leading, spacing: 12) {
                    Label("Linked Ticket", systemImage: "link").font(.title3.weight(.semibold))
                    existingTicketDetails(link.readback)
                    HStack {
                        Button("Open Ticket") {
                            do { try model.openLinkedTicket() }
                            catch { model.problem = error.localizedDescription }
                        }.buttonStyle(.borderedProminent)
                        if model.ticketExchange.available {
                            Button("Synchronize Ticket") {
                                Task { await model.startTicketLookup(accessNumber: "", intent: .synchronize) }
                            }
                            .disabled(!model.canChangeTicketLink)
                        }
                        if design.ticketProfile != nil {
                            Menu("Manage Link") {
                                if model.ticketExchange.available {
                                    Button("Change Ticket Link…") {
                                        replacementAccessNumber = ""
                                        showChangeTicketLink = true
                                    }
                                }
                                Button("Unlink Ticket…", role: .destructive) { confirmUnlinkTicket = true }
                            }
                            .disabled(!model.canChangeTicketLink)
                        }
                    }
                    .confirmationDialog("Unlink this ticket?", isPresented: $confirmUnlinkTicket, titleVisibility: .visible) {
                        Button("Unlink Ticket", role: .destructive) { model.unlinkTicket() }
                        Button("Cancel", role: .cancel) {}
                    } message: {
                        Text("This removes the connection to (link.readback.ticketNumber) from this case. The VeraFlow case and the ticket in Chrome stay available.")
                    }
                    if model.ticketLookup != nil { ticketLookupProgress }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .workbenchPanel()
            } else if design.ticketProfile != nil {
                VStack(alignment: .leading, spacing: 12) {
                    if model.ticketExchange.available {
                        ManagedTicketCard(exchange: model.ticketExchange,
                                          offerBlocker: model.ticketOfferBlocker,
                                          offer: model.offerTicketDraft, confirm: model.confirmTicketModel)
                        ticketLinkControls
                    } else {
                        Button("Import Ticket Readback…") { model.chooseExistingTicketReadback() }
                            .disabled(!model.canLinkExistingTicket)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .workbenchPanel()
            }
            if !design.links.isEmpty {
                WorkbenchTwoColumnCards {
                    ForEach(design.links, id: \.id) { link in
                        WorkbenchCard(title: link.title, summary: model.layout(link.workspace)?.summary,
                                      icon: link.icon, compact: true) {
                            model.navigateRecord(to: link.workspace)
                        }
                    }
                }
            }
            ForEach(design.sections, id: \.id) { section in
                let visible = section.fields.compactMap { id in fields.first { $0.id == id } }
                if !visible.isEmpty {
                    fieldSection(section.title, summary: section.summary, fields: visible)
                        .disabled(model.ticketExchange.locked)
                }
            }
            if design.sections.isEmpty && !fields.isEmpty {
                fieldSection(form.title, summary: form.instructions, fields: fields)
                    .disabled(model.ticketExchange.locked)
            }
            if !form.outputs.isEmpty { outputSection(form) }
        }
    }

    private var ticketLookupProgress: some View {
        HStack {
            ProgressView().controlSize(.small)
            Text(model.ticketLookupNeedsTabSelection
                 ? "In the Chrome tab VeraFlow opened, click the VeraFlow toolbar icon to connect that tab."
                 : "Waiting for the verified ticket in Chrome.")
                .foregroundStyle(.secondary)
            Spacer()
            Button("Cancel Lookup") { Task { await model.cancelTicketLookup() } }
        }
    }

    private var ticketLinkControls: some View {
        let pending = model.record?.pendingTicket
        let linkingExisting = linkingExistingRecordID == model.record?.id
        let submitted = pending?.submitted == true || (!linkingExisting && pending == nil)
        return VStack(alignment: .leading, spacing: 12) {
            Divider()
            Text(linkingExisting ? "Link an existing ticket" : "Link your ticket")
                .font(.title3.weight(.semibold))
                .accessibilityAddTraits(.isHeader)
            if model.ticketLookup != nil {
                ticketLookupProgress
            } else {
                Text(submitted
                     ? "After you submit in Chrome, enter the Access number to verify and link the ticket."
                     : "Enter the Access number, or select the already open ticket with the VeraFlow toolbar button.")
                    .foregroundStyle(.secondary)
                TextField("Access number", text: $ticketAccessNumber, prompt: Text("Enter the full Access number"))
                    .textFieldStyle(.roundedBorder)
                    .frame(maxWidth: 350)
                HStack {
                    Button("Link Ticket") {
                        Task { await model.startTicketLookup(accessNumber: ticketAccessNumber, submitted: submitted) }
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(ticketAccessNumber.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    if pending?.submitted != true {
                        Button("Use Open Ticket") {
                            linkingExistingRecordID = model.record?.id
                            Task { await model.startTicketLookup(accessNumber: "") }
                        }
                    }
                    if submitted && pending == nil && !model.isPendingDraft {
                        Button("Link Later") {
                            Task { await model.startTicketLookup(accessNumber: "", submitted: true, waitForNumber: true) }
                        }
                    }
                    if model.canResumeTicketPreparation {
                        Button("Resume Ticket Preparation…") { confirmResumeTicketPreparation = true }
                    }
                }
            }
        }
        .disabled(model.ticketExchange.locked || model.startingTicketLookup)
    }

    private func existingTicketDetails(_ ticket: ManagedExistingTicketReadback) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Ticket \(ticket.ticketNumber)").font(.headline).textSelection(.enabled)
            Text("\(ticket.status) · \(ticket.assignee)").foregroundStyle(.secondary)
            ForEach(ticket.details) { detail in
                VStack(alignment: .leading, spacing: 2) {
                    Text(detail.serial).font(.subheadline.weight(.semibold)).textSelection(.enabled)
                    if let model = detail.salesModel { Text(model) }
                    Text(detail.status).font(.caption).foregroundStyle(.secondary)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func recordStatus(remaining: Int) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 14) {
                draftStatus
                Spacer(minLength: 0)
                requirements(remaining)
            }
            VStack(alignment: .leading, spacing: 6) {
                draftStatus
                requirements(remaining)
            }
        }
        .font(.subheadline)
    }

    private var draftStatus: some View {
        HStack(spacing: 8) {
            if model.saveProblem != nil {
                Label("Draft could not be saved", systemImage: "exclamationmark.triangle")
                    .foregroundStyle(.red)
                Button("Retry") { model.retrySave() }.controlSize(.small)
            } else if model.isPendingDraft {
                Label("Add a detail to save this Record", systemImage: "pencil")
                    .foregroundStyle(.secondary)
            } else {
                Label("Saved on this Mac", systemImage: "checkmark.circle")
                    .foregroundStyle(.secondary)
            }
        }
    }

    private func requirements(_ remaining: Int) -> some View {
        Text(remaining == 0 ? "Required fields complete" : "\(remaining) required fields remaining")
            .foregroundStyle(.secondary)
    }

    private func fieldSection(_ title: String, summary: String?, fields: [FormField]) -> some View {
        let rows = fieldRows(fields)
        return VStack(alignment: .leading, spacing: 17) {
            VStack(alignment: .leading, spacing: 5) {
                Text(title).font(.title3.weight(.semibold)).accessibilityAddTraits(.isHeader)
                if let summary { Text(summary).foregroundStyle(.secondary) }
            }
            ForEach(rows.indices, id: \.self) { index in
                if rows[index].count == 2 {
                    ViewThatFits(in: .horizontal) {
                        HStack(alignment: .top, spacing: 16) {
                            field(rows[index][0]).frame(minWidth: 205, maxWidth: .infinity)
                            field(rows[index][1]).frame(minWidth: 205, maxWidth: .infinity)
                        }
                        VStack(alignment: .leading, spacing: 16) {
                            field(rows[index][0])
                            field(rows[index][1])
                        }
                    }
                } else if let first = rows[index].first {
                    field(first)
                }
            }
        }
        .workbenchPanel()
    }

    private func fieldRows(_ fields: [FormField]) -> [[FormField]] {
        var rows: [[FormField]] = []
        var pending: FormField?
        for field in fields {
            if field.multiline || (field.options.count == 2 && field.kind != "boolean") {
                if let previous = pending { rows.append([previous]) }
                rows.append([field])
                pending = nil
            } else if let previous = pending {
                rows.append([previous, field])
                pending = nil
            } else {
                pending = field
            }
        }
        if let pending { rows.append([pending]) }
        return rows
    }

    private func field(_ field: FormField) -> some View {
        ManagedField(
            field: field,
            answer: Binding(get: { model.value(for: field) }, set: { model.edit($0, field: field) }),
            error: model.fieldErrors[field.id],
            requiredForAction: model.form?.requiredByAction?.contains(field.id) == true,
            requiresCheckmark: model.form?.requiredChecksByAction?.contains(field.id) == true,
            verify: field.needsCheck && model.fieldErrors[field.id] == nil ? {
                verificationValue = ""
                verificationField = field
            } : nil
        )
    }

    private func outputSection(_ form: FormSnapshot) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Output").font(.title3.weight(.semibold)).accessibilityAddTraits(.isHeader)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) {
                    outputSelection(form)
                    Spacer(minLength: 8)
                    outputButtons
                }
                VStack(alignment: .leading, spacing: 12) {
                    outputSelection(form)
                    outputButtons
                }
            }
            if let instructions = form.outputInstructions { Text(instructions).foregroundStyle(.secondary) }
            if let problem = model.actionProblem {
                Label(problem, systemImage: "exclamationmark.circle").foregroundStyle(.red)
            }
            if let output = model.output {
                Text(output.clipboardText)
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(14)
                    .background(WorkbenchStyle.canvas, in: RoundedRectangle(cornerRadius: 10))
            }
            if let notice = model.notice { Label(notice, systemImage: "checkmark").foregroundStyle(.secondary) }
        }
        .workbenchPanel()
    }

    @ViewBuilder
    private func outputSelection(_ form: FormSnapshot) -> some View {
        if form.outputs.count > 1 {
            Picker("Output", selection: Binding(
                get: { form.outputId ?? "" },
                set: { value in model.selectOutput(value) }
            )) {
                ForEach(form.outputs) { output in Text(output.label).tag(output.id) }
            }
        } else if let first = form.outputs.first {
            Text(first.label).fontWeight(.medium)
        }
    }

    private var outputButtons: some View {
        HStack(spacing: 10) {
            Button("Prepare Output") { model.prepareOutput() }
                .buttonStyle(.borderedProminent)
            if model.output != nil { Button("Copy") { model.copyOutput() } }
        }
    }
}

private struct LibraryDefaultsSheet: View {
    let editor: ManagedAppsModel.DefaultsEditor
    let save: ([String: String]) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var values: [String: String]

    init(editor: ManagedAppsModel.DefaultsEditor, save: @escaping ([String: String]) -> Void) {
        self.editor = editor
        self.save = save
        _values = State(initialValue: editor.values)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Library Defaults").font(.title2.weight(.semibold))
            Text("Use these values when starting a new Record. You can change them on individual Records.")
                .foregroundStyle(.secondary)
            ForEach(editor.fields) { field in
                let answer = Binding(
                    get: { values[field.id] ?? "" },
                    set: { values[field.id] = $0 }
                )
                if let options = field.options {
                    let fallback = options.first(where: { $0.id == field.templateDefault })?.label
                    Picker(field.label, selection: answer) {
                        if let fallback {
                            Text("Use App default (\(fallback))").tag("")
                        } else {
                            Text("Use App default").tag("")
                        }
                        ForEach(options) { option in Text(option.label).tag(option.id) }
                    }
                } else {
                    TextField(field.label, text: answer)
                }
            }
            HStack {
                Spacer()
                Button("Cancel") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("Save Defaults") { save(values) }.keyboardShortcut(.defaultAction)
            }
        }
        .padding(24)
        .frame(width: 420)
    }
}

private struct WorkbenchHeading: View {
    let title: String
    let summary: String?
    let icon: String
    var artwork: String? = nil

    var body: some View {
        HStack(alignment: .top, spacing: 15) {
            WorkbenchIcon(name: icon, tint: .accentColor, size: artwork == nil ? 48 : 58, artwork: artwork)
            VStack(alignment: .leading, spacing: 6) {
                Text(title)
                    .font(.system(size: 34, weight: .semibold))
                    .accessibilityAddTraits(.isHeader)
                    .fixedSize(horizontal: false, vertical: true)
                if let summary {
                    Text(summary).font(.system(size: 15)).foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.bottom, 4)
    }
}

private struct WorkbenchTwoColumnCards<Content: View>: View {
    let content: Content

    init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }

    var body: some View {
        ViewThatFits(in: .horizontal) {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 14, alignment: .top), count: 2),
                      alignment: .leading, spacing: 14) { content }
                .frame(minWidth: 490)
            VStack(spacing: 14) { content }
        }
    }
}

private struct WorkbenchCard: View {
    let title: String
    let summary: String?
    let icon: String
    var artwork: String? = nil
    var prominent = false
    var compact = false
    let action: () -> Void
    @State private var hovering = false
    @FocusState private var focused: Bool

    private var tint: Color {
        if prominent { return .accentColor }
        switch icon {
        case "checkmark.circle", "checkmark.circle.fill": return .green
        case "arrow.up.right", "arrow.up.right.circle": return .orange
        case "shippingbox", "shippingbox.fill": return .blue
        default: return .secondary
        }
    }

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: compact ? 8 : 11) {
                HStack {
                    WorkbenchIcon(name: icon, tint: tint, size: artwork != nil ? 54 : (prominent ? 42 : 34),
                                  artwork: artwork)
                    Spacer()
                    Image(systemName: prominent ? "arrow.right" : "chevron.forward")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(prominent ? Color.accentColor : Color.secondary)
                        .accessibilityHidden(true)
                }
                Text(title)
                    .font(.system(size: prominent ? 25 : 17, weight: .semibold))
                    .fixedSize(horizontal: false, vertical: true)
                if let summary {
                    Text(summary).font(.subheadline).foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
            }
            .padding(prominent ? 22 : 16)
            .frame(maxWidth: .infinity, minHeight: prominent ? 144 : (compact ? 107 : 124), alignment: .topLeading)
            .background {
                RoundedRectangle(cornerRadius: 16)
                    .fill(prominent ? Color.accentColor.opacity(hovering ? 0.15 : 0.09) : WorkbenchStyle.card)
            }
            .overlay {
                RoundedRectangle(cornerRadius: 16)
                    .strokeBorder(focused ? Color.accentColor : WorkbenchStyle.rule, lineWidth: focused ? 2 : 1)
            }
            .contentShape(RoundedRectangle(cornerRadius: 16))
        }
        .buttonStyle(WorkbenchPress())
        .focused($focused)
        .onHover { hovering = $0 }
        .accessibilityElement(children: .combine)
    }
}

private struct WorkbenchIcon: View {
    let name: String
    let tint: Color
    let size: CGFloat
    var artwork: String? = nil

    var body: some View {
        Group {
            if let image = managedAppArtwork(artwork) {
                Image(nsImage: image)
                    .resizable()
                    .scaledToFit()
                    .frame(width: size, height: size)
                    .clipShape(RoundedRectangle(cornerRadius: size * 0.25))
            } else {
                Image(systemName: name)
                    .font(.system(size: size * 0.48, weight: .medium))
                    .foregroundStyle(tint)
                    .frame(width: size, height: size)
                    .background(tint.opacity(0.10), in: RoundedRectangle(cornerRadius: size * 0.25))
            }
        }
        .accessibilityHidden(true)
    }
}

func managedAppArtwork(_ base64: String?, maxPixelSize: Int = 128) -> NSImage? {
    managedAppArtworkImage(base64, maxPixelSize: maxPixelSize).map { NSImage(cgImage: $0, size: .zero) }
}

func managedAppArtworkImage(_ base64: String?, maxPixelSize: Int) -> CGImage? {
    guard let base64, base64.utf8.count <= 128 * 1024, let data = Data(base64Encoded: base64),
          let source = CGImageSourceCreateWithData(data as CFData, nil),
          CGImageSourceGetType(source) as String? == UTType.png.identifier,
          let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
          let width = properties[kCGImagePropertyPixelWidth] as? Int, (1...512).contains(width),
          let height = properties[kCGImagePropertyPixelHeight] as? Int, (1...512).contains(height),
          let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixelSize
          ] as CFDictionary) else { return nil }
    return image
}

private struct WorkbenchPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.opacity(configuration.isPressed ? 0.66 : 1)
    }
}

private struct ManagedField: View {
    let field: FormField
    @Binding var answer: String
    let error: String?
    let requiredForAction: Bool
    let requiresCheckmark: Bool
    let verify: (() -> Void)?
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack {
                Text(field.label).font(.subheadline.weight(.semibold))
                Spacer(minLength: 4)
                if requiresCheckmark && answer != "true" {
                    Text("Required").font(.caption).foregroundStyle(.secondary)
                }
                if let verify {
                    Button(action: verify) {
                        Label("Verify \(field.label)", systemImage: "checkmark.circle").labelStyle(.iconOnly)
                    }
                    .buttonStyle(.borderless)
                } else if field.status == "verified" {
                    Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.green)
                        .accessibilityLabel("Verified")
                }
            }
            input
            if let error {
                Label(error, systemImage: "exclamationmark.circle")
                    .font(.caption).foregroundStyle(.red)
            } else if let instructions = field.instructions {
                Text(instructions).font(.caption).foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private var input: some View {
        if field.usesCheckbox {
            Toggle(field.label, isOn: Binding(get: { answer == "true" }, set: { answer = $0 ? "true" : "false" }))
                .toggleStyle(.checkbox).labelsHidden().focused($focused)
        } else if field.kind == "dropdown" && field.options.count > 12 {
            SearchableDropdown(label: field.label, options: field.options, allowsClearing: field.optional, selection: $answer)
        } else if !field.options.isEmpty {
            if field.options.count == 2 && !field.optional && !answer.isEmpty {
                Picker(field.label, selection: $answer) { choices }.pickerStyle(.segmented).labelsHidden()
            } else {
                Picker(field.label, selection: $answer) {
                    Text("Choose…").tag("")
                    choices
                }
                .labelsHidden()
                .focused($focused)
            }
        } else if field.multiline {
            TextEditor(text: $answer)
                .scrollContentBackground(.hidden)
                .frame(minHeight: 78)
                .padding(6)
                .accessibilityLabel(field.label)
                .focused($focused)
                .background(inputSurface)
        } else {
            TextField(field.label, text: $answer, prompt: Text(field.optional && !requiredForAction ? "Optional" : "Required"))
                .textFieldStyle(.plain)
                .padding(.horizontal, 11)
                .frame(minHeight: 36)
                .focused($focused)
                .background(inputSurface)
        }
    }

    private var choices: some View {
        ForEach(field.options) { option in Text(option.label).tag(option.id) }
    }

    private var inputSurface: some View {
        RoundedRectangle(cornerRadius: 8)
            .fill(WorkbenchStyle.canvas)
            .overlay {
                RoundedRectangle(cornerRadius: 8)
                    .strokeBorder(error != nil ? Color.red : (focused ? Color.accentColor : WorkbenchStyle.rule),
                                  lineWidth: focused ? 2 : 1)
            }
    }
}

private struct SearchableDropdown: View {
    let label: String
    let options: [FormChoice]
    let allowsClearing: Bool
    @Binding var selection: String
    @State private var isPresented = false
    @State private var query = ""
    @State private var highlighted: String?
    @FocusState private var searchFocused: Bool

    private var selectedLabel: String {
        options.first(where: { $0.id == selection })?.label ?? String(localized: "Choose…")
    }

    private var matching: [FormChoice] {
        let search = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !search.isEmpty else { return options }
        return options.filter { $0.label.localizedStandardContains(search) || $0.id.localizedStandardContains(search) }
    }

    var body: some View {
        Button {
            query = ""
            highlighted = options.contains(where: { $0.id == selection }) ? selection : options.first?.id
            isPresented = true
        } label: {
            HStack {
                Text(selectedLabel).lineLimit(1)
                Spacer(minLength: 8)
                Image(systemName: "chevron.up.chevron.down").font(.caption)
                    .foregroundStyle(.secondary).accessibilityHidden(true)
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .accessibilityLabel(label)
        .accessibilityValue(selectedLabel)
        .popover(isPresented: $isPresented, arrowEdge: .bottom) {
            VStack(alignment: .leading, spacing: 10) {
                TextField("Search choices", text: $query)
                    .textFieldStyle(.roundedBorder)
                    .focused($searchFocused)
                    .onChange(of: query) { _ in highlighted = matching.first?.id }
                    .onMoveCommand { direction in
                        switch direction {
                        case .up: moveHighlight(by: -1)
                        case .down: moveHighlight(by: 1)
                        default: break
                        }
                    }
                    .onSubmit {
                        if let option = matching.first(where: { $0.id == highlighted }) ?? matching.first {
                            choose(option.id)
                        }
                    }
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 3) {
                            if matching.isEmpty {
                                Text("No matching choices").foregroundStyle(.secondary).padding(8)
                            }
                            ForEach(matching) { option in
                                Button { choose(option.id) } label: {
                                    HStack {
                                        Text(option.label)
                                        Spacer()
                                        if selection == option.id {
                                            Image(systemName: "checkmark").accessibilityHidden(true)
                                        }
                                    }
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 5)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .background(highlighted == option.id ? Color.accentColor.opacity(0.14) : Color.clear,
                                                in: RoundedRectangle(cornerRadius: 5))
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                                .accessibilityAddTraits(selection == option.id ? .isSelected : [])
                                .id(option.id)
                            }
                        }
                    }
                    .frame(height: 200)
                    .onAppear { if let highlighted { proxy.scrollTo(highlighted, anchor: .center) } }
                    .onChange(of: highlighted) { id in
                        if let id { proxy.scrollTo(id) }
                    }
                }
                if allowsClearing && !selection.isEmpty {
                    Button("Clear selection") { choose("") }.buttonStyle(.borderless)
                }
            }
            .padding(12)
            .frame(width: 280)
            .onAppear { searchFocused = true }
            .onExitCommand { isPresented = false }
        }
    }

    private func moveHighlight(by offset: Int) {
        let choices = matching
        guard !choices.isEmpty else { return }
        let index = choices.firstIndex(where: { $0.id == highlighted }) ?? 0
        highlighted = choices[min(max(index + offset, 0), choices.count - 1)].id
    }

    private func choose(_ id: String) {
        selection = id
        isPresented = false
    }
}

private extension View {
    func workbenchPanel() -> some View {
        padding(19)
            .background(WorkbenchStyle.card, in: RoundedRectangle(cornerRadius: 15))
            .overlay(RoundedRectangle(cornerRadius: 15).strokeBorder(WorkbenchStyle.rule))
    }
}
