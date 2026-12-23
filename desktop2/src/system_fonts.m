#import <Foundation/Foundation.h>
#import <CoreText/CoreText.h>
#include <stdlib.h>
#include <string.h>

char *pitu_copy_system_fonts(void) {
    @autoreleasepool {
        NSArray<NSString *> *names = CFBridgingRelease(CTFontManagerCopyAvailablePostScriptNames());
        NSMutableArray *fonts = [NSMutableArray arrayWithCapacity:names.count];
        for (NSString *name in names) {
            CTFontRef font = CTFontCreateWithName((__bridge CFStringRef)name, 12, NULL);
            if (!font) continue;
            NSString *family = CFBridgingRelease(CTFontCopyFamilyName(font));
            NSString *fullName = CFBridgingRelease(CTFontCopyFullName(font));
            NSString *style = CFBridgingRelease(CTFontCopyName(font, kCTFontStyleNameKey));
            CFRelease(font);
            [fonts addObject:@{
                @"postscriptName": name,
                @"family": family ?: name,
                @"fullName": fullName ?: name,
                @"style": style ?: @""
            }];
        }
        NSData *json = [NSJSONSerialization dataWithJSONObject:fonts options:0 error:nil];
        NSString *text = [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
        return text ? strdup(text.UTF8String) : NULL;
    }
}

void pitu_free_system_fonts(char *json) {
    free(json);
}
