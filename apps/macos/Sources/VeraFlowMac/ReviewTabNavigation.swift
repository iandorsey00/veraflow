import AppKit
import SwiftUI

// Limit Tab handling to the Review window and leave the normal key loop available at either end.
@MainActor
struct ReviewTabNavigation: NSViewRepresentable {
    enum Result { case handled, leaveFields, ignored }

    let move: (Bool) -> Result

    func makeNSView(context: Context) -> TabMonitorView {
        TabMonitorView()
    }

    func updateNSView(_ view: TabMonitorView, context: Context) {
        view.move = move
    }

    static func dismantleNSView(_ view: TabMonitorView, coordinator: ()) {
        view.stopMonitoring()
    }

    final class TabMonitorView: NSView {
        var move: ((Bool) -> Result)?
        private var monitor: Any?

        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            stopMonitoring()
            guard window != nil else { return }
            monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
                guard let self, let window, event.window === window, window.attachedSheet == nil, event.keyCode == 48,
                      event.modifierFlags.intersection([.control, .option, .command]).isEmpty,
                      (window.firstResponder as? NSTextInputClient)?.hasMarkedText() != true else { return event }
                let backward = event.modifierFlags.contains(.shift)
                switch move?(backward) ?? .ignored {
                case .handled:
                    return nil
                case .leaveFields:
                    if backward { window.selectPreviousKeyView(nil) }
                    else { window.selectNextKeyView(nil) }
                    return nil
                case .ignored:
                    return event
                }
            }
        }

        func stopMonitoring() {
            if let monitor { NSEvent.removeMonitor(monitor) }
            monitor = nil
        }
    }
}
