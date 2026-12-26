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
        for y in 0..<12 {
            for x in 0..<12 { bitmap.setColor(.red, atX: x, y: y) }
        }
        let png = try #require(bitmap.representation(using: .png, properties: [:]))
        let delegate = AppDelegate()
        let fallback = delegate.dockIcon(for: nil)
        let artwork = png.base64EncodedString()
        let icon = try #require(delegate.dockIcon(for: artwork))
        let image = try #require(icon.cgImage(forProposedRect: nil, context: nil, hints: nil))
        let pixels = NSBitmapImageRep(cgImage: image)
        let center = pixels.pixelsWide / 2
        let nearTileCorner = pixels.pixelsWide / 9

        #expect(icon.representations.first?.pixelsWide == 1024)
        #expect(pixels.colorAt(x: center, y: center)?.alphaComponent == 1)
        #expect(pixels.colorAt(x: nearTileCorner, y: nearTileCorner)?.alphaComponent == 0)
        #expect(pixels.colorAt(x: center, y: nearTileCorner)?.alphaComponent == 1)
        #expect(pixels.colorAt(x: center, y: 1)?.alphaComponent == 0)

        delegate.updateDockIcon(artwork)
        #expect(application.applicationIconImage?.size == NSSize(width: 512, height: 512))

        #expect(delegate.dockIcon(for: nil) === fallback)
    }
}
