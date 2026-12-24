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

// Match the name in each file. The system's PostScript-name lookup can collapse
// two installed versions into one face before WebKit sees them.
static NSDictionary<NSString *, NSArray<NSURL *> *> *pitu_installed_font_files(void) {
    static NSDictionary *catalog;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        NSMutableOrderedSet<NSURL *> *urls = [NSMutableOrderedSet orderedSet];
        NSArray<NSURL *> *registered = CFBridgingRelease(CTFontManagerCopyAvailableFontURLs());
        if (registered) [urls addObjectsFromArray:registered];
        NSArray<NSString *> *directories = @[
            [NSHomeDirectory() stringByAppendingPathComponent:@"Library/Fonts"], @"/Library/Fonts"
        ];
        for (NSString *directory in directories) {
            NSURL *root = [NSURL fileURLWithPath:directory isDirectory:YES];
            for (NSURL *url in [[NSFileManager defaultManager] enumeratorAtURL:root
                    includingPropertiesForKeys:nil options:NSDirectoryEnumerationSkipsHiddenFiles
                    errorHandler:nil]) {
                [urls addObject:url];
            }
        }
        NSMutableDictionary<NSString *, NSMutableArray<NSURL *> *> *byName = [NSMutableDictionary dictionary];
        for (NSURL *url in urls) {
            NSString *extension = url.pathExtension.lowercaseString;
            if (!url.isFileURL || ![@[@"ttf", @"otf"] containsObject:extension]) continue;
            CGDataProviderRef provider = CGDataProviderCreateWithURL((__bridge CFURLRef)url);
            if (!provider) continue;
            CGFontRef font = CGFontCreateWithDataProvider(provider);
            CGDataProviderRelease(provider);
            if (!font) continue;
            NSString *full = CFBridgingRelease(CGFontCopyFullName(font));
            NSString *postScript = CFBridgingRelease(CGFontCopyPostScriptName(font));
            CGFontRelease(font);
            NSMutableSet<NSString *> *names = [NSMutableSet set];
            if (full.length) [names addObject:full.lowercaseString];
            if (postScript.length) [names addObject:postScript.lowercaseString];
            for (NSString *name in names) {
                if (!byName[name]) byName[name] = [NSMutableArray array];
                [byName[name] addObject:url];
            }
        }
        catalog = [byName copy];
    });
    return catalog;
}

unsigned char *pitu_copy_installed_font(const char *lookup, const char *preferred_file, size_t *length) {
    @autoreleasepool {
        NSArray<NSString *> *names = [NSJSONSerialization JSONObjectWithData:
            [NSData dataWithBytes:lookup length:strlen(lookup)] options:0 error:nil];
        NSDictionary *catalog = pitu_installed_font_files();
        const NSUInteger maxSize = 24 * 1024 * 1024;
        NSString *preferred = preferred_file ? [NSString stringWithUTF8String:preferred_file] : nil;
        NSString *userFonts = [[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Fonts"] stringByAppendingString:@"/"];
        for (NSString *name in names) {
            NSArray<NSURL *> *candidates = catalog[name.lowercaseString];
            if (preferred) {
                NSMutableArray<NSURL *> *named = [NSMutableArray array];
                NSMutableArray<NSURL *> *userNamed = [NSMutableArray array];
                for (NSURL *url in candidates) {
                    if ([url.lastPathComponent caseInsensitiveCompare:preferred] != NSOrderedSame) continue;
                    [named addObject:url];
                    if ([url.path hasPrefix:userFonts]) [userNamed addObject:url];
                }
                if (userNamed.count) candidates = userNamed;
                else if (named.count) candidates = named;
            }
            NSData *selected = nil;
            for (NSURL *url in candidates) {
                NSNumber *size = nil;
                [url getResourceValue:&size forKey:NSURLFileSizeKey error:nil];
                if (!size || size.unsignedLongLongValue > maxSize) continue;
                NSData *data = [NSData dataWithContentsOfURL:url options:NSDataReadingMappedIfSafe error:nil];
                if (!data.length || data.length > maxSize) continue;
                if (selected && ![data isEqualToData:selected]) return NULL;
                selected = data;
            }
            if (!selected) continue;
            unsigned char *copy = malloc(selected.length);
            if (!copy) return NULL;
            memcpy(copy, selected.bytes, selected.length);
            *length = selected.length;
            return copy;
        }
        return NULL;
    }
}

void pitu_free_font_data(unsigned char *data) {
    free(data);
}
