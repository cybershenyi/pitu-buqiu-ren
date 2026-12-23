#import <AppKit/AppKit.h>

extern void pitu_drag_ended(void);

@interface PituExportSource : NSObject <NSDraggingSource>
@end
@implementation PituExportSource
- (void)draggingSession:(NSDraggingSession *)session endedAtPoint:(NSPoint)point operation:(NSDragOperation)operation {
    pitu_drag_ended();
}

- (NSDragOperation)draggingSession:(NSDraggingSession *)session
    sourceOperationMaskForDraggingContext:(NSDraggingContext)context {
    // Export cards are outbound only. Finder imports use a different drag source.
    return context == NSDraggingContextWithinApplication ? NSDragOperationNone : NSDragOperationCopy;
}
@end

bool pitu_drag(void *handle, const char *const *paths, size_t count) {
    if (![NSThread isMainThread] || !(NSEvent.pressedMouseButtons & 1)) return false;
    NSWindow *window = (__bridge NSWindow *)handle;
    NSView *view = window.contentView;
    if (!view || !count) return false;
    static PituExportSource *source;
    if (!source) source = [PituExportSource new];
    NSPoint position = window.mouseLocationOutsideOfEventStream;
    NSPoint point = [view convertPoint:position fromView:nil];
    NSMutableArray *items = [NSMutableArray arrayWithCapacity:count];
    for (size_t i = 0; i < count; ++i) {
        NSString *path = [NSString stringWithUTF8String:paths[i]];
        if (!path) return false;
        NSURL *url = [NSURL fileURLWithPath:path isDirectory:NO];
        NSDraggingItem *item = [[NSDraggingItem alloc] initWithPasteboardWriter:url];
        NSImage *icon = [NSWorkspace.sharedWorkspace iconForFile:path];
        [item setDraggingFrame:NSMakeRect(point.x-28,point.y-28,56,56) contents:icon];
        [items addObject:item];
    }
    NSEvent *event = [NSEvent mouseEventWithType:NSEventTypeLeftMouseDragged location:position
        modifierFlags:NSEvent.modifierFlags timestamp:NSProcessInfo.processInfo.systemUptime
        windowNumber:window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
    NSDraggingSession *session = [view beginDraggingSessionWithItems:items event:event source:source];
    session.draggingFormation = NSDraggingFormationPile;
    return session != nil;
}
