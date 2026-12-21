// The blur behind the main window while your desktop shows through it,
// from Settings, Theme, Glass and shade.
//
// An NSVisualEffectView at the bottom of the window's content view blurs
// what lies behind the window. Every Vosh view draws over it: the Metal
// terminal and the page, each keeping only part of its ground. AppKit
// gives no setting for how far the blur reaches, so Soft and Strong set
// the radius on the blur filter of the view's backdrop layer by key
// path, inside @try. If a later macOS renames that filter, the blur
// stays at the radius AppKit picks.
//
// Compiled without ARC, as the other files of this folder are.

#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>
#import <objc/message.h>
#import <objc/runtime.h>

// The view, while one is up. The main window is the only one with glass.
static NSVisualEffectView *blur_view = nil;
static double blur_radius = 0.0;

// NSWindowStyleMaskFullScreen. A fullscreen window has square corners.
static const NSUInteger full_screen_mask = 1 << 14;

// The window's corner radius, as the Metal surface reads it in
// src-tauri/src/native/surface/macos.rs: the private _cornerRadius when it
// returns a sane double, 10 when it does not, and none in fullscreen.
static double corner_radius(NSWindow *window) {
    if (window.styleMask & full_screen_mask) {
        return 0.0;
    }
    SEL getter = NSSelectorFromString(@"_cornerRadius");
    Method method = class_getInstanceMethod([window class], getter);
    if (method) {
        char kind[8] = {0};
        method_getReturnType(method, kind, sizeof kind);
        if (strcmp(kind, "d") == 0) {
            double (*read)(id, SEL) = (double (*)(id, SEL))(void *)objc_msgSend;
            double radius = read(window, getter);
            if (isfinite(radius) && radius > 0.0 && radius <= 64.0) {
                return radius;
            }
        }
    }
    return 10.0;
}

static CALayer *find_backdrop(CALayer *layer) {
    if ([NSStringFromClass([layer class]) rangeOfString:@"Backdrop"].location != NSNotFound) {
        return layer;
    }
    for (CALayer *sub in layer.sublayers) {
        CALayer *hit = find_backdrop(sub);
        if (hit) {
            return hit;
        }
    }
    return nil;
}

// Set the blur radius on the view's backdrop layer. 1 when it did, 0
// when there is no backdrop layer yet or the key path is gone.
static int apply_radius(void) {
    if (!blur_view || !blur_view.layer) {
        return 0;
    }
    CALayer *backdrop = find_backdrop(blur_view.layer);
    if (!backdrop) {
        return 0;
    }
    @try {
        [backdrop setValue:@(blur_radius) forKeyPath:@"filters.gaussianBlur.inputRadius"];
        return 1;
    } @catch (id thrown) {
        return 0;
    }
}

static void clip_to_window(NSWindow *window) {
    CALayer *layer = blur_view.layer;
    if (!layer) {
        return;
    }
    [CATransaction begin];
    [CATransaction setDisableActions:YES];
    layer.cornerRadius = corner_radius(window);
    layer.masksToBounds = YES;
    [CATransaction commit];
}

// Put the blur under the window at `radius` points, or take it away with
// 0. Main thread only.
void vosh_glass_blur(void *ns_window, double radius) {
    NSWindow *window = (NSWindow *)ns_window;
    if (!window) {
        return;
    }
    if (radius <= 0.0) {
        if (blur_view) {
            [blur_view removeFromSuperview];
            [blur_view release];
            blur_view = nil;
        }
        blur_radius = 0.0;
        return;
    }
    NSView *content = window.contentView;
    if (!content) {
        return;
    }
    if (!blur_view) {
        blur_view = [[NSVisualEffectView alloc] initWithFrame:content.bounds];
        blur_view.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
        blur_view.blendingMode = NSVisualEffectBlendingModeBehindWindow;
        blur_view.state = NSVisualEffectStateActive;
        // Not @available, which calls a helper of the compiler that Rust
        // does not link, so a release build for an older macOS fails.
        NSOperatingSystemVersion mojave = {10, 14, 0};
        if ([[NSProcessInfo processInfo] isOperatingSystemAtLeastVersion:mojave]) {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wunguarded-availability-new"
            blur_view.material = NSVisualEffectMaterialUnderWindowBackground;
#pragma clang diagnostic pop
        }
        blur_view.wantsLayer = YES;
        // Below every other view of the window, the Metal terminal too.
        [content addSubview:blur_view positioned:NSWindowBelow relativeTo:nil];
    }
    blur_radius = radius;
    clip_to_window(window);
    // AppKit builds the backdrop layer as the view first draws, so try
    // now and again once it has.
    if (!apply_radius()) {
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(100 * NSEC_PER_MSEC)),
                       dispatch_get_main_queue(), ^{
                         apply_radius();
                       });
    }
}

// 1 while a blur view is up, for the tests.
int vosh_glass_blur_up(void) {
    return blur_view != nil;
}
