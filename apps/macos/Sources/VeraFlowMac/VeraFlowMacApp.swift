import AppKit
import SwiftUI

@main
@MainActor
struct VeraFlowMacApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var model = FormModel(desktopImportURL: FormModel.standardDesktopImportURL)
    @StateObject private var managed = ManagedAppsModel()
    @State private var showingFiles = false

    private var dockArtwork: String? {
        showingFiles ? nil : managed.app?.manifest.experience.iconPNG
    }

    private var preferredColorScheme: ColorScheme? {
        switch model.effectiveTheme {
        case .system: return nil
        case .light: return .light
        case .dark: return .dark
        }
    }

    var body: some Scene {
        Window("VeraFlow for Mac", id: "forms") {
            Group {
                if showingFiles {
                    VStack(spacing: 0) {
                        HStack {
                            Button {
                                showingFiles = false
                            } label: {
                                Label(managed.app?.manifest.experience.name ?? "Apps", systemImage: "chevron.backward")
                            }
                            .buttonStyle(.borderless)
                            Spacer()
                        }
                        .padding(.horizontal, 22)
                        .padding(.vertical, 8)
                        Divider()
                        FormsView(model: model)
                    }
                } else {
                    ManagedAppsView(model: managed) { openFiles() }
                }
            }
            .frame(minWidth: 684, minHeight: 470)
            .tint(.blue)
            .preferredColorScheme(preferredColorScheme)
            .onAppear {
                delegate.model = model
                delegate.managed = managed
                delegate.updateDockIcon(dockArtwork)
            }
            .onChange(of: dockArtwork) { delegate.updateDockIcon($0) }
            .onDisappear { delegate.updateDockIcon(nil) }
            .onOpenURL { url in
                if ["vfa", "veraflowapp"].contains(url.pathExtension.lowercased()) {
                    showingFiles = false
                    managed.installPackage(at: url)
                } else if managed.canLeave() {
                    showingFiles = true
                    model.open(url)
                }
            }
        }
        .defaultSize(width: 1_120, height: 760)
        .commands {
            CommandGroup(replacing: .newItem) {
                Button("Open App Package…") {
                    showingFiles = false
                    _ = managed.choosePackage()
                }
                .keyboardShortcut("i", modifiers: [.command, .shift])
                Button("Open Form…") { openFiles { model.chooseForm() } }
                    .keyboardShortcut("o")
                if showingFiles {
                    Button("Open App Record…", action: model.chooseAppRecord)
                    Button("New App Record…", action: model.chooseNewAppRecord)
                    Divider()
                    Button("Import Desktop Library…", action: model.chooseDesktopLibraryToImport)
                        .disabled(model.hasDesktopImport)
                    Button("Open Imported Template…") { model.chooseImportedDesktopItem(.template) }
                        .disabled(!model.hasDesktopImport)
                    Button("Open Imported Record…") { model.chooseImportedDesktopItem(.record) }
                        .disabled(!model.hasDesktopImport)
                    Button("Copy Imported Snippet…", action: model.chooseImportedDesktopSnippet)
                        .disabled(!model.hasDesktopImport)
                    Button("Roll Back Desktop Import…") { model.confirmDesktopImportRollback() }
                        .disabled(!model.hasDesktopImport)
                    Divider()
                    Button(action: model.closeForm) {
                        if model.form?.appRecord == nil { Text("Close Form") }
                        else { Text("Close App Record") }
                    }
                    .disabled(model.form == nil)
                    Button("Show Apps") { showingFiles = false }
                } else {
                    Button("Forms & Files") { openFiles() }
                    if managed.hasLibraryDefaults {
                        Button("Library Defaults…", action: managed.editLibraryDefaults)
                    }
                }
                if managed.hasNumberedApps {
                    Divider()
                    Button("Start New Record Reference Namespace…", action: managed.confirmRecordReferenceRecovery)
                }
            }
            CommandGroup(replacing: .saveItem) {
                if showingFiles {
                    Button("Save Copy…") { model.saveCopy() }
                        .keyboardShortcut("s")
                        .disabled(model.form == nil)
                } else {
                    Button("Import Record…") { managed.chooseRecordToImport() }
                        .disabled(managed.app == nil)
                    Button("Export Record…", action: managed.exportRecord)
                        .disabled(!managed.canExportRecord)
                }
            }
            CommandMenu("Appearance") {
                Picker("Theme", selection: Binding(
                    get: { model.effectiveTheme }, set: { model.setNativeTheme($0) }
                )) {
                    ForEach(NativeTheme.allCases, id: \.self) { theme in
                        Text(theme.label).tag(theme)
                    }
                }
                .disabled(model.importedDesktopPreferences.theme != nil)
                Toggle("Show Review Preview by Default", isOn: Binding(
                    get: { !model.effectiveHideLivePreview }, set: { model.setNativeHideLivePreview(!$0) }
                ))
                .disabled(model.importedDesktopPreferences.hideLivePreview != nil)
            }
        }
    }

    private func openFiles(_ action: () -> Void = {}) {
        guard managed.canLeave() else { return }
        showingFiles = true
        action()
    }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    weak var model: FormModel?
    weak var managed: ManagedAppsModel?
    private lazy var veraFlowDockIcon: NSImage? = Bundle.main.url(forResource: "VeraFlow", withExtension: "icns")
        .flatMap { NSImage(contentsOf: $0) } ?? NSApplication.shared.applicationIconImage

    func dockIcon(for artwork: String?) -> NSImage? {
        let defaultIcon = veraFlowDockIcon
        guard let source = managedAppArtworkImage(artwork, maxPixelSize: 512),
              let canvas = CGContext(data: nil, width: 1024, height: 1024, bitsPerComponent: 8,
                                     bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                     bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
            return defaultIcon
        }
        canvas.clear(CGRect(x: 0, y: 0, width: 1024, height: 1024))
        let tile = CGRect(x: 100, y: 100, width: 824, height: 824)
        canvas.addPath(CGPath(roundedRect: tile, cornerWidth: 185, cornerHeight: 185, transform: nil))
        canvas.clip()
        canvas.interpolationQuality = .high
        let scale = min(tile.width / CGFloat(source.width), tile.height / CGFloat(source.height))
        let width = CGFloat(source.width) * scale
        let height = CGFloat(source.height) * scale
        canvas.draw(source, in: CGRect(x: tile.midX - width / 2, y: tile.midY - height / 2,
                                       width: width, height: height))
        guard let rendered = canvas.makeImage() else { return defaultIcon }
        let representation = NSBitmapImageRep(cgImage: rendered)
        let size = NSSize(width: 512, height: 512)
        representation.size = size
        let icon = NSImage(size: size)
        icon.addRepresentation(representation)
        return icon
    }

    func updateDockIcon(_ artwork: String?) {
        NSApplication.shared.applicationIconImage = dockIcon(for: artwork)
    }

    func applicationDidBecomeActive(_ notification: Notification) {
        model?.refreshAppearanceSettings()
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if managed?.canQuit() == false || model?.resolveEdits() == false { return .terminateCancel }
        return .terminateNow
    }
}
