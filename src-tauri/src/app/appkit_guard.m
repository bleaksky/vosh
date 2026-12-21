// Keeps an Objective-C exception that AppKit throws while it handles an
// event from aborting Vosh. See appkit_guard.rs for why it is needed.
//
// tao overrides sendEvent: on the application and on its windows with Rust
// functions that call AppKit's own sendEvent: as their super method. The
// guard wraps those two AppKit methods, on NSApplication and on NSWindow, in
// @try. An exception thrown while AppKit handles an event then stops inside
// the wrapper, a C frame, before it reaches the Rust frames above it, and
// AppKit reports it the way a plain Cocoa app reports one. The wrappers cost
// nothing while no exception is thrown.

#import <AppKit/AppKit.h>
#import <objc/runtime.h>
#import <stdatomic.h>

typedef void (*SendEventImp)(id, SEL, NSEvent *);

static SendEventImp app_send_event;
static SendEventImp window_send_event;
static atomic_long stopped;

// What -[NSApplication run] does with an exception it catches around an
// event. AppKit writes it to the system log and the event loop goes on.
static void report(id thrown) {
    atomic_fetch_add(&stopped, 1);
    if ([thrown isKindOfClass:[NSException class]]) {
        [NSApp reportException:(NSException *)thrown];
    } else {
        NSLog(@"Vosh stopped an exception while AppKit handled an event: %@", thrown);
    }
}

static void call_guarded(SendEventImp imp, id self, SEL cmd, NSEvent *event) {
    @try {
        imp(self, cmd, event);
    } @catch (id thrown) {
        report(thrown);
    }
}

static void guarded_app_send_event(id self, SEL cmd, NSEvent *event) {
    call_guarded(app_send_event, self, cmd, event);
}

static void guarded_window_send_event(id self, SEL cmd, NSEvent *event) {
    call_guarded(window_send_event, self, cmd, event);
}

// Reads the method before it swaps it, so a wrapper never runs without the
// method it calls.
static void wrap(Class cls, SendEventImp *original, IMP guarded) {
    Method method = class_getInstanceMethod(cls, @selector(sendEvent:));
    if (method == NULL) {
        return;
    }
    *original = (SendEventImp)method_getImplementation(method);
    method_setImplementation(method, guarded);
}

void vosh_appkit_guard_install(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
      wrap([NSApplication class], &app_send_event, (IMP)guarded_app_send_event);
      wrap([NSWindow class], &window_send_event, (IMP)guarded_window_send_event);
    });
}

// 1 when AppKit's sendEvent: on NSApplication and on NSWindow both run
// through the guard. The tests read it.
int vosh_appkit_guard_installed(void) {
    Method app = class_getInstanceMethod([NSApplication class], @selector(sendEvent:));
    Method window = class_getInstanceMethod([NSWindow class], @selector(sendEvent:));
    return app != NULL && window != NULL &&
           method_getImplementation(app) == (IMP)guarded_app_send_event &&
           method_getImplementation(window) == (IMP)guarded_window_send_event;
}

static void throw_for_test(id self, SEL cmd, NSEvent *event) {
    (void)self;
    (void)cmd;
    (void)event;
    [NSException raise:NSInternalInconsistencyException format:@"Vosh guard test"];
}

// Runs the guard around a sendEvent: that throws, as the Writing Tools
// button did. Returns how many exceptions the guard stopped, which is 1.
// The tests call it.
long vosh_appkit_guard_self_test(void) {
    long before = atomic_load(&stopped);
    call_guarded(throw_for_test, nil, @selector(sendEvent:), nil);
    return atomic_load(&stopped) - before;
}
