import AppKit
import SwiftUI

@main
@MainActor
struct VeraFlowMacApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var model = FormModel()

    var body: some Scene {
        Window("VeraFlow Swift", id: "forms") {
            FormsView(model: model)
                .frame(minWidth: 560, minHeight: 420)
                .tint(.blue)
                .onAppear { delegate.model = model }
                .onOpenURL { model.open($0) }
        }
        .defaultSize(width: 990, height: 700)
        .commands {
            CommandGroup(replacing: .newItem) {
                Button("Open Form…", action: model.chooseForm)
                    .keyboardShortcut("o")
                Button("Open App Record…", action: model.chooseAppRecord)
                Divider()
                Button("Import Desktop Library…", action: model.chooseDesktopLibraryToImport)
                    .disabled(model.hasDesktopImport)
                Button("Open Imported Template…") { model.chooseImportedDesktopItem(.template) }
                    .disabled(!model.hasDesktopImport)
                Button("Open Imported Record…") { model.chooseImportedDesktopItem(.record) }
                    .disabled(!model.hasDesktopImport)
                Button("Copy Imported Snippet…", action: model.chooseImportedDesktopSnippet)
                    .disabled(!model.hasDesktopImport)
                Button("Roll Back Desktop Import…", action: model.confirmDesktopImportRollback)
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
        }
    }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    weak var model: FormModel?

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        model?.resolveEdits() == false ? .terminateCancel : .terminateNow
    }
}
