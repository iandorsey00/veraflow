import AppKit
import SwiftUI

@main
@MainActor
struct VeraFlowMacApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var model = FormModel(desktopImportURL: FormModel.standardDesktopImportURL)

    private var preferredColorScheme: ColorScheme? {
        switch model.effectiveTheme {
        case .system: return nil
        case .light: return .light
        case .dark: return .dark
        }
    }

    var body: some Scene {
        Window("VeraFlow Swift", id: "forms") {
            FormsView(model: model)
                .frame(minWidth: 560, minHeight: 420)
                .tint(.blue)
                .preferredColorScheme(preferredColorScheme)
                .onAppear { delegate.model = model }
                .onOpenURL { model.open($0) }
        }
        .defaultSize(width: 990, height: 700)
        .commands {
            CommandGroup(replacing: .newItem) {
                Button("Open Form…", action: model.chooseForm)
                    .keyboardShortcut("o")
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
            }
            CommandGroup(replacing: .saveItem) {
                Button("Save Copy…") { model.saveCopy() }
                    .keyboardShortcut("s")
                    .disabled(model.form == nil)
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
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    weak var model: FormModel?

    func applicationDidBecomeActive(_ notification: Notification) {
        model?.refreshAppearanceSettings()
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        model?.resolveEdits() == false ? .terminateCancel : .terminateNow
    }
}
