#!/usr/bin/env swift
// Draws og.jpg (via og.png), the 1200 by 630 picture shown when a link to saybar.app is shared.
//   swift tools/make-og-image.swift      (run from the site's folder)
import AppKit

let size = NSSize(width: 1200, height: 630)
func colour(_ hex: UInt32, _ alpha: CGFloat = 1) -> NSColor {
    NSColor(srgbRed: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: alpha)
}
func rounded(_ size: CGFloat, _ weight: NSFont.Weight) -> NSFont {
    let base = NSFont.systemFont(ofSize: size, weight: weight)
    return base.fontDescriptor.withDesign(.rounded).flatMap { NSFont(descriptor: $0, size: size) } ?? base
}
func bloom(_ x: CGFloat, _ y: CGFloat, _ radius: CGFloat, _ c: NSColor, _ strength: CGFloat) {
    let centre = NSPoint(x: x, y: size.height - y)
    NSGradient(colors: [c.withAlphaComponent(strength), c.withAlphaComponent(strength * 0.4), c.withAlphaComponent(0)], atLocations: [0, 0.45, 1], colorSpace: .sRGB)!
        .draw(fromCenter: centre, radius: 0, toCenter: centre, radius: radius, options: [])
}

let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 2400, pixelsHigh: 1260, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
rep.size = size
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
NSGraphicsContext.current?.imageInterpolation = .high

colour(0x10131C).setFill()
NSRect(origin: .zero, size: size).fill()
bloom(120, 40, 520, colour(0xED90AD), 0.34)
bloom(1120, 640, 560, colour(0xA598EC), 0.36)
bloom(1220, 260, 300, colour(0xFFB84D), 0.16)
bloom(80, 640, 360, colour(0x74B1E8), 0.14)

// The app icon, with a soft marigold glow behind it.
let icon = NSImage(contentsOfFile: "icon.png")!
let iconRect = NSRect(x: 96, y: size.height - 196 - 246, width: 246, height: 246)
bloom(iconRect.midX, size.height - iconRect.midY, 230, colour(0xFFB84D), 0.22)
NSGraphicsContext.saveGraphicsState()
let shadow = NSShadow()
shadow.shadowColor = NSColor.black.withAlphaComponent(0.5)
shadow.shadowBlurRadius = 40
shadow.shadowOffset = NSSize(width: 0, height: -18)
shadow.set()
NSBezierPath(roundedRect: iconRect, xRadius: 56, yRadius: 56).addClip()
icon.draw(in: iconRect)
NSGraphicsContext.restoreGraphicsState()

let ink = colour(0xF2F3F5)
func text(_ string: String, _ font: NSFont, _ c: NSColor, at point: NSPoint, kern: CGFloat = 0) {
    NSAttributedString(string: string, attributes: [.font: font, .foregroundColor: c, .kern: kern]).draw(at: NSPoint(x: point.x, y: size.height - point.y - font.ascender))
}
let display = rounded(104, .heavy)
text("Say it.", display, ink, at: NSPoint(x: 410, y: 150), kern: -4)
let second = NSMutableAttributedString(string: "It's sorted", attributes: [.font: display, .foregroundColor: ink.withAlphaComponent(0.86), .kern: -4])
second.append(NSAttributedString(string: ".", attributes: [.font: display, .foregroundColor: colour(0xFFB84D)]))
second.draw(at: NSPoint(x: 410, y: size.height - 258 - display.ascender))
text("Voice notes from your Mac's menu bar,", rounded(30, .medium), ink.withAlphaComponent(0.7), at: NSPoint(x: 414, y: 392))
text("sorted and linked on device.", rounded(30, .medium), ink.withAlphaComponent(0.7), at: NSPoint(x: 414, y: 432))
colour(0xFFB84D).setFill()
NSBezierPath(ovalIn: NSRect(x: 416, y: size.height - 520, width: 12, height: 12)).fill()
text("saybar.app  ·  free and open source", rounded(24, .semibold), ink.withAlphaComponent(0.86), at: NSPoint(x: 440, y: 504))

NSGraphicsContext.restoreGraphicsState()
let out = rep.converting(to: .sRGB, renderingIntent: .default)!
out.size = size
try out.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "og.png"))
// Then: sips -s format jpeg -s formatOptions 84 og.png --out og.jpg && rm og.png
print("Wrote og.png")
