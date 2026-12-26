import AppKit
import Testing
@testable import VeraFlowMac

@MainActor
struct ManagedAppDockIconTests {
    @Test func replacesTheDockIconAndRestoresTheVeraFlowIcon() throws {
        let application = NSApplication.shared
        let original = application.applicationIconImage
        defer { application.applicationIconImage = original }

        let bitmap = try #require(NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: 12, pixelsHigh: 12,
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
        ))
        bitmap.setColor(.red, atX: 0, y: 0)
        let png = try #require(bitmap.representation(using: .png, properties: [:]))
        let defaultIcon = NSImage(size: NSSize(width: 40, height: 40))
        defaultIcon.addRepresentation(bitmap)
        application.applicationIconImage = defaultIcon
        let delegate = AppDelegate()

        delegate.updateDockIcon(png.base64EncodedString())
        #expect(application.applicationIconImage?.size == NSSize(width: 12, height: 12))

        delegate.updateDockIcon(nil)
        #expect(application.applicationIconImage?.size == defaultIcon.size)
    }
}
