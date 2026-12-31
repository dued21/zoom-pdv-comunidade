import AppKit
for (suffix,size) in [("2x",120),("3x",180)] {
    let n=CGFloat(size)
    let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:size,pixelsHigh:size,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:rep)!
    NSGradient(starting:NSColor.systemBlue,ending:NSColor.systemIndigo)!.draw(in:NSRect(x:0,y:0,width:n,height:n),angle:-55)
    let z=NSBezierPath()
    z.move(to:NSPoint(x:n*0.3,y:n*0.72))
    z.line(to:NSPoint(x:n*0.7,y:n*0.72))
    z.line(to:NSPoint(x:n*0.3,y:n*0.28))
    z.line(to:NSPoint(x:n*0.7,y:n*0.28))
    z.lineWidth=n*0.09
    z.lineCapStyle = .round
    z.lineJoinStyle = .round
    NSColor.white.setStroke()
    z.stroke()
    NSGraphicsContext.restoreGraphicsState()
    try rep.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:CommandLine.arguments[1]+"/Icon60@"+suffix+".png"))
}
