// Turns Writing Tools off in every web view of Vosh. See writing_tools.rs.

#import <WebKit/WebKit.h>
#import <objc/message.h>
#import <objc/runtime.h>

typedef id (*InitImp)(id, SEL, NSRect, WKWebViewConfiguration *);

static InitImp web_view_init;

// NSWritingToolsBehaviorNone. The WebKit header declares the setter only
// for a deployment target of macOS 15 and up, and Vosh runs on older
// systems too, so the call goes through objc_msgSend once the object says
// it has the setter. On an older macOS there is no Writing Tools to turn
// off.
static const NSInteger writing_tools_none = -1;

static void configure(id config) {
    SEL set = sel_registerName("setWritingToolsBehavior:");
    if (config != nil && [config respondsToSelector:set]) {
        ((void (*)(id, SEL, NSInteger))objc_msgSend)(config, set, writing_tools_none);
    }
}

static id off_web_view_init(id self, SEL cmd, NSRect frame, WKWebViewConfiguration *config) {
    configure(config);
    return web_view_init(self, cmd, frame, config);
}

// Reads the method before it swaps it, so the wrapper never runs without
// the method it calls.
void vosh_writing_tools_off(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
      Method method =
          class_getInstanceMethod([WKWebView class], @selector(initWithFrame:configuration:));
      if (method == NULL) {
          return;
      }
      web_view_init = (InitImp)method_getImplementation(method);
      method_setImplementation(method, (IMP)off_web_view_init);
    });
}

// 1 when WKWebView sets Writing Tools off as it is created. The tests read
// it.
int vosh_writing_tools_installed(void) {
    Method method =
        class_getInstanceMethod([WKWebView class], @selector(initWithFrame:configuration:));
    return method != NULL && method_getImplementation(method) == (IMP)off_web_view_init;
}

static NSInteger probe_value;

static void probe_set(id self, SEL cmd, NSInteger value) {
    (void)self;
    (void)cmd;
    probe_value = value;
}

// Runs configure on an object that keeps what it is set to, in place of a
// web view configuration, which WebKit builds only on the main thread.
// Returns the value it was set to, -1 for none. The tests call it.
long vosh_writing_tools_probe(void) {
    static Class probe_class;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
      probe_class = objc_allocateClassPair([NSObject class], "VoshWritingToolsProbe", 0);
      class_addMethod(probe_class, sel_registerName("setWritingToolsBehavior:"), (IMP)probe_set,
                      "v@:q");
      objc_registerClassPair(probe_class);
    });
    probe_value = 0;
    id probe = [[probe_class alloc] init];
    configure(probe);
    [probe release];
    return probe_value;
}
