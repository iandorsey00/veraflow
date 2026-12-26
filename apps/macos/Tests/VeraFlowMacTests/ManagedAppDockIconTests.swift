import AppKit
import Testing
@testable import VeraFlowMac

@MainActor
struct ManagedAppDockIconTests {
    @Test func replacesTheDockIconAndRestoresTheVeraFlowIcon() throws {
        let application = NSApplication.shared
        let original = application.applicationIconImage
        defer { application.applicationIconImage = original }

        // A solid, opaque red 12×12 PNG.
        let artwork = "iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAIAAADZF8uwAAAAFUlEQVR4nGP4z8BAEBFWMapoABQBAPuQj3FCf3VbAAAAAElFTkSuQmCC"
        let delegate = AppDelegate()
        let fallback = delegate.dockIcon(for: nil)
        let icon = try #require(delegate.dockIcon(for: artwork))
        let pixels = try #require(icon.representations.first as? NSBitmapImageRep)
        let center = pixels.pixelsWide / 2
        let nearTileCorner = pixels.pixelsWide / 9

        #expect(pixels.pixelsWide == 1024)
        #expect(pixels.colorAt(x: center, y: center)?.alphaComponent == 1)
        #expect(pixels.colorAt(x: nearTileCorner, y: nearTileCorner)?.alphaComponent == 0)
        #expect(pixels.colorAt(x: center, y: nearTileCorner)?.alphaComponent == 1)
        #expect(pixels.colorAt(x: center, y: 1)?.alphaComponent == 0)

        delegate.updateDockIcon(artwork)
        #expect(application.applicationIconImage?.size == NSSize(width: 512, height: 512))

        #expect(delegate.dockIcon(for: nil) === fallback)
    }
}
