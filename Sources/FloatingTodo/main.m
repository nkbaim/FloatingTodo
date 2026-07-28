#import <Cocoa/Cocoa.h>
#import <Carbon/Carbon.h>
#import <EventKit/EventKit.h>
#import <WebKit/WebKit.h>

@interface NSObject (FTSMAppServiceCompatibility)
+ (instancetype)mainAppService;
- (BOOL)registerAndReturnError:(NSError **)error;
- (BOOL)unregisterAndReturnError:(NSError **)error;
@end

@interface NSImage (FTSystemSymbolsCompatibility)
+ (NSImage *)imageWithSystemSymbolName:(NSString *)symbolName accessibilityDescription:(NSString *)description;
@end

@interface FTFloatingPanel : NSPanel
@end

@implementation FTFloatingPanel
- (BOOL)canBecomeKeyWindow { return YES; }
- (BOOL)canBecomeMainWindow { return YES; }
@end

@class FTAppDelegate;

static OSStatus FTHotKeyHandler(EventHandlerCallRef nextHandler, EventRef event, void *userData) {
    (void)nextHandler;
    EventHotKeyID hotKeyID = {0};
    OSStatus status = GetEventParameter(
        event,
        kEventParamDirectObject,
        typeEventHotKeyID,
        NULL,
        sizeof(hotKeyID),
        NULL,
        &hotKeyID
    );
    if (status != noErr || userData == NULL) return status;
    id delegate = (__bridge id)userData;
    SEL selector = NSSelectorFromString(@"handleHotKeyID:");
    if ([delegate respondsToSelector:selector]) {
        NSMethodSignature *signature = [delegate methodSignatureForSelector:selector];
        NSInvocation *invocation = [NSInvocation invocationWithMethodSignature:signature];
        UInt32 value = hotKeyID.id;
        invocation.selector = selector;
        invocation.target = delegate;
        [invocation setArgument:&value atIndex:2];
        [invocation invoke];
    }
    return noErr;
}

static CGFloat FTRectArea(NSRect rect) {
    return NSIsEmptyRect(rect) ? 0 : rect.size.width * rect.size.height;
}

static NSString *const FTBackupFolderKey = @"backupFolder";
static NSString *const FTReminderCalendarIdentifierKey = @"reminderCalendarIdentifier";
static NSString *const FTReminderCalendarTitle = @"FloatingTodo";
static NSString *const FTReminderIDPrefix = @"FloatingTodo-ID:";
static NSString *const FTReminderCategoryPrefix = @"FloatingTodo-Category:";

static UInt32 FTKeyCodeForShortcut(NSDictionary *shortcut) {
    NSString *code = [shortcut[@"code"] isKindOfClass:NSString.class] ? shortcut[@"code"] : @"";
    static NSDictionary<NSString *, NSNumber *> *keyCodes;
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        keyCodes = @{
            @"Space": @(kVK_Space), @"Enter": @(kVK_Return), @"Tab": @(kVK_Tab),
            @"Escape": @(kVK_Escape), @"Backspace": @(kVK_Delete), @"Delete": @(kVK_ForwardDelete),
            @"ArrowLeft": @(kVK_LeftArrow), @"ArrowRight": @(kVK_RightArrow),
            @"ArrowUp": @(kVK_UpArrow), @"ArrowDown": @(kVK_DownArrow),
            @"KeyA": @(kVK_ANSI_A), @"KeyB": @(kVK_ANSI_B), @"KeyC": @(kVK_ANSI_C),
            @"KeyD": @(kVK_ANSI_D), @"KeyE": @(kVK_ANSI_E), @"KeyF": @(kVK_ANSI_F),
            @"KeyG": @(kVK_ANSI_G), @"KeyH": @(kVK_ANSI_H), @"KeyI": @(kVK_ANSI_I),
            @"KeyJ": @(kVK_ANSI_J), @"KeyK": @(kVK_ANSI_K), @"KeyL": @(kVK_ANSI_L),
            @"KeyM": @(kVK_ANSI_M), @"KeyN": @(kVK_ANSI_N), @"KeyO": @(kVK_ANSI_O),
            @"KeyP": @(kVK_ANSI_P), @"KeyQ": @(kVK_ANSI_Q), @"KeyR": @(kVK_ANSI_R),
            @"KeyS": @(kVK_ANSI_S), @"KeyT": @(kVK_ANSI_T), @"KeyU": @(kVK_ANSI_U),
            @"KeyV": @(kVK_ANSI_V), @"KeyW": @(kVK_ANSI_W), @"KeyX": @(kVK_ANSI_X),
            @"KeyY": @(kVK_ANSI_Y), @"KeyZ": @(kVK_ANSI_Z),
            @"Digit0": @(kVK_ANSI_0), @"Digit1": @(kVK_ANSI_1), @"Digit2": @(kVK_ANSI_2),
            @"Digit3": @(kVK_ANSI_3), @"Digit4": @(kVK_ANSI_4), @"Digit5": @(kVK_ANSI_5),
            @"Digit6": @(kVK_ANSI_6), @"Digit7": @(kVK_ANSI_7), @"Digit8": @(kVK_ANSI_8),
            @"Digit9": @(kVK_ANSI_9),
            @"F1": @(kVK_F1), @"F2": @(kVK_F2), @"F3": @(kVK_F3), @"F4": @(kVK_F4),
            @"F5": @(kVK_F5), @"F6": @(kVK_F6), @"F7": @(kVK_F7), @"F8": @(kVK_F8),
            @"F9": @(kVK_F9), @"F10": @(kVK_F10), @"F11": @(kVK_F11), @"F12": @(kVK_F12)
        };
    });
    return keyCodes[code] != nil ? keyCodes[code].unsignedIntValue : UINT32_MAX;
}

static UInt32 FTModifiersForShortcut(NSDictionary *shortcut) {
    UInt32 modifiers = 0;
    if ([shortcut[@"meta"] boolValue]) modifiers |= cmdKey;
    if ([shortcut[@"shift"] boolValue]) modifiers |= shiftKey;
    if ([shortcut[@"ctrl"] boolValue]) modifiers |= controlKey;
    if ([shortcut[@"alt"] boolValue]) modifiers |= optionKey;
    return modifiers;
}

static NSString *FTJavaScriptLiteral(NSString *value) {
    NSData *data = [NSJSONSerialization dataWithJSONObject:@[value ?: @""] options:0 error:nil];
    NSString *array = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    return array.length >= 2 ? [array substringWithRange:NSMakeRange(1, array.length - 2)] : @"\"\"";
}

static NSString *FTISODateString(NSDate *date) {
    if (date == nil) return @"";
    static NSISO8601DateFormatter *formatter;
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        formatter = [NSISO8601DateFormatter new];
        formatter.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
    });
    return [formatter stringFromDate:date] ?: @"";
}

static NSDate *FTDateFromISOValue(id value) {
    if (![value isKindOfClass:NSString.class] || [value length] == 0) return nil;
    static NSISO8601DateFormatter *fractionalFormatter;
    static NSISO8601DateFormatter *plainFormatter;
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        fractionalFormatter = [NSISO8601DateFormatter new];
        fractionalFormatter.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
        plainFormatter = [NSISO8601DateFormatter new];
        plainFormatter.formatOptions = NSISO8601DateFormatWithInternetDateTime;
    });
    return [fractionalFormatter dateFromString:value] ?: [plainFormatter dateFromString:value];
}

static NSString *FTReminderMetadataValue(NSString *notes, NSString *prefix) {
    for (NSString *line in [notes ?: @"" componentsSeparatedByCharactersInSet:NSCharacterSet.newlineCharacterSet]) {
        if ([line hasPrefix:prefix]) {
            return [[line substringFromIndex:prefix.length] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
        }
    }
    return @"";
}

static NSString *FTReminderNotesWithMetadata(NSString *notes, NSString *localID, NSString *category) {
    NSMutableArray<NSString *> *contentLines = [NSMutableArray array];
    for (NSString *line in [notes ?: @"" componentsSeparatedByCharactersInSet:NSCharacterSet.newlineCharacterSet]) {
        if ([line hasPrefix:FTReminderIDPrefix] || [line hasPrefix:FTReminderCategoryPrefix]) continue;
        [contentLines addObject:line];
    }
    NSString *content = [[contentLines componentsJoinedByString:@"\n"]
        stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
    NSMutableArray<NSString *> *parts = [NSMutableArray array];
    if (content.length) [parts addObject:content];
    if (localID.length) {
        [parts addObject:[NSString stringWithFormat:@"%@ %@", FTReminderIDPrefix, localID]];
        [parts addObject:[NSString stringWithFormat:@"%@ %@", FTReminderCategoryPrefix,
            [category isEqualToString:@"self"] ? @"self" : @"work"]];
    }
    return [parts componentsJoinedByString:@"\n\n"];
}

@interface FTAppDelegate : NSObject <NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler>
@property(nonatomic, strong) NSStatusItem *statusItem;
@property(nonatomic, strong) FTFloatingPanel *floatingWindow;
@property(nonatomic, strong) WKWebView *webView;
@property(nonatomic, strong) EKEventStore *eventStore;
@property(nonatomic, copy) NSString *layoutMode;
@end

@implementation FTAppDelegate {
    EventHandlerRef _hotKeyHandler;
    EventHotKeyRef _panelHotKey;
    EventHotKeyRef _inspirationHotKey;
}

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    (void)notification;
    [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
    self.layoutMode = @"collapsed";
    self.eventStore = [EKEventStore new];
    [NSNotificationCenter.defaultCenter addObserver:self
        selector:@selector(reminderStoreChanged:)
        name:EKEventStoreChangedNotification
        object:self.eventStore];
    [self configureWebView];
    [self configureWindow];
    [self configureMenuBar];
    [self installHotKeyHandler];
    [self.floatingWindow orderFrontRegardless];
}

- (void)applicationWillTerminate:(NSNotification *)notification {
    (void)notification;
    [self persistWindowAnchor];
    [self unregisterHotKeys];
    [NSNotificationCenter.defaultCenter removeObserver:self];
    if (_hotKeyHandler != NULL) RemoveEventHandler(_hotKeyHandler);
}

- (void)applicationDidBecomeActive:(NSNotification *)notification {
    (void)notification;
    [self reminderStoreChanged:notification];
}

- (void)configureWebView {
    WKWebViewConfiguration *configuration = [WKWebViewConfiguration new];
    configuration.websiteDataStore = WKWebsiteDataStore.defaultDataStore;
    [configuration.userContentController addScriptMessageHandler:self name:@"native"];

    self.webView = [[WKWebView alloc] initWithFrame:NSZeroRect configuration:configuration];
    self.webView.navigationDelegate = self;
    self.webView.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    if ([self.webView respondsToSelector:NSSelectorFromString(@"setUnderPageBackgroundColor:")]) {
        [self.webView setValue:NSColor.clearColor forKey:@"underPageBackgroundColor"];
    }
    self.webView.wantsLayer = YES;
    self.webView.layer.backgroundColor = NSColor.clearColor.CGColor;
    [self.webView setValue:@NO forKey:@"drawsBackground"];

    NSURL *indexURL = [NSBundle.mainBundle URLForResource:@"index" withExtension:@"html"];
    if (indexURL == nil) {
        [NSException raise:@"MissingResource" format:@"Missing index.html resource"];
    }
    NSSet *cacheTypes = [NSSet setWithObjects:WKWebsiteDataTypeDiskCache, WKWebsiteDataTypeMemoryCache, nil];
    [configuration.websiteDataStore removeDataOfTypes:cacheTypes
        modifiedSince:NSDate.distantPast
        completionHandler:^{
            dispatch_async(dispatch_get_main_queue(), ^{
                [self.webView loadFileURL:indexURL allowingReadAccessToURL:indexURL.URLByDeletingLastPathComponent];
            });
        }];
}

- (void)configureWindow {
    NSSize size = [self sizeForMode:@"collapsed"];
    self.floatingWindow = [[FTFloatingPanel alloc]
        initWithContentRect:[self initialFrameForSize:size]
        styleMask:NSWindowStyleMaskBorderless
        backing:NSBackingStoreBuffered
        defer:NO
    ];
    self.floatingWindow.contentView = self.webView;
    self.floatingWindow.opaque = NO;
    self.floatingWindow.backgroundColor = NSColor.clearColor;
    self.floatingWindow.hasShadow = NO;
    self.floatingWindow.level = NSFloatingWindowLevel;
    self.floatingWindow.hidesOnDeactivate = NO;
    self.floatingWindow.releasedWhenClosed = NO;
    self.floatingWindow.acceptsMouseMovedEvents = YES;
    self.floatingWindow.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces |
        NSWindowCollectionBehaviorFullScreenAuxiliary;
}

- (void)configureMenuBar {
    self.statusItem = [NSStatusBar.systemStatusBar statusItemWithLength:NSSquareStatusItemLength];
    NSStatusBarButton *button = self.statusItem.button;
    button.image = [NSImage imageWithSystemSymbolName:@"checklist" accessibilityDescription:@"FloatingTodo"];
    button.image.template = YES;

    NSMenu *menu = [NSMenu new];
    NSMenuItem *toggle = [[NSMenuItem alloc] initWithTitle:@"展开 / 收起" action:@selector(togglePanelFromMenu:) keyEquivalent:@""];
    NSMenuItem *inspiration = [[NSMenuItem alloc] initWithTitle:@"打开灵感库" action:@selector(toggleInspirationFromMenu:) keyEquivalent:@""];
    NSMenuItem *quit = [[NSMenuItem alloc] initWithTitle:@"退出 FloatingTodo" action:@selector(quit:) keyEquivalent:@"q"];
    toggle.target = self;
    inspiration.target = self;
    quit.target = self;
    [menu addItem:toggle];
    [menu addItem:inspiration];
    [menu addItem:NSMenuItem.separatorItem];
    [menu addItem:quit];
    self.statusItem.menu = menu;
}

- (void)togglePanelFromMenu:(id)sender {
    (void)sender;
    [self dispatchShortcut:@"togglePanel"];
}

- (void)toggleInspirationFromMenu:(id)sender {
    (void)sender;
    [self dispatchShortcut:@"toggleInspo"];
}

- (void)quit:(id)sender {
    (void)sender;
    [NSApp terminate:nil];
}

- (void)dispatchShortcut:(NSString *)action {
    NSString *safeAction = [action stringByReplacingOccurrencesOfString:@"'" withString:@"\\'"];
    [self.floatingWindow orderFrontRegardless];
    NSString *script = [NSString stringWithFormat:@"window.__ftNativeShortcut && window.__ftNativeShortcut('%@')", safeAction];
    [self.webView evaluateJavaScript:script completionHandler:nil];
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    (void)webView;
    (void)navigation;
    [self updateJavaScriptPosition];
    [self notifyBackupFolder];
    [self notifyReminderAccessStatusWithRequestID:@""];
}

- (void)userContentController:(WKUserContentController *)userContentController didReceiveScriptMessage:(WKScriptMessage *)message {
    (void)userContentController;
    if (![message.name isEqualToString:@"native"] || ![message.body isKindOfClass:NSDictionary.class]) return;
    NSDictionary *payload = message.body;
    NSString *type = [payload[@"type"] isKindOfClass:NSString.class] ? payload[@"type"] : nil;
    if (type == nil) return;

    if ([type isEqualToString:@"layout"]) {
        NSString *mode = [payload[@"mode"] isKindOfClass:NSString.class] ? payload[@"mode"] : nil;
        if (mode != nil) [self applyLayoutMode:mode];
    } else if ([type isEqualToString:@"moveWindow"]) {
        NSNumber *x = [payload[@"x"] isKindOfClass:NSNumber.class] ? payload[@"x"] : nil;
        NSNumber *y = [payload[@"y"] isKindOfClass:NSNumber.class] ? payload[@"y"] : nil;
        if (x != nil && y != nil) [self moveWindowToWebX:x.doubleValue webY:y.doubleValue];
    } else if ([type isEqualToString:@"moveWindowEnd"]) {
        [self clampWindowToVisibleScreen];
        [self persistWindowAnchor];
        [self updateJavaScriptPosition];
    } else if ([type isEqualToString:@"saveFile"]) {
        NSString *content = [payload[@"content"] isKindOfClass:NSString.class] ? payload[@"content"] : nil;
        NSString *name = [payload[@"name"] isKindOfClass:NSString.class] ? payload[@"name"] : @"FloatingTodo.json";
        if (content != nil) [self saveContent:content suggestedName:name];
    } else if ([type isEqualToString:@"importFile"]) {
        [self chooseImportFile];
    } else if ([type isEqualToString:@"copyText"]) {
        NSString *text = [payload[@"text"] isKindOfClass:NSString.class] ? payload[@"text"] : nil;
        if (text != nil) {
            [NSPasteboard.generalPasteboard clearContents];
            [NSPasteboard.generalPasteboard setString:text forType:NSPasteboardTypeString];
        }
    } else if ([type isEqualToString:@"autoLaunch"]) {
        [self setAutoLaunch:[payload[@"enabled"] boolValue]];
    } else if ([type isEqualToString:@"registerShortcuts"]) {
        NSDictionary *shortcuts = [payload[@"shortcuts"] isKindOfClass:NSDictionary.class] ? payload[@"shortcuts"] : @{};
        [self registerHotKeys:shortcuts];
    } else if ([type isEqualToString:@"chooseBackupFolder"]) {
        [self chooseBackupFolder];
    } else if ([type isEqualToString:@"clearBackupFolder"]) {
        [NSUserDefaults.standardUserDefaults removeObjectForKey:FTBackupFolderKey];
        [self notifyBackupFolder];
    } else if ([type isEqualToString:@"backupData"]) {
        NSString *content = [payload[@"content"] isKindOfClass:NSString.class] ? payload[@"content"] : nil;
        if (content != nil) [self writeBackupContent:content];
    } else if ([type isEqualToString:@"reminderAccessStatus"]) {
        NSString *requestID = [payload[@"requestID"] isKindOfClass:NSString.class] ? payload[@"requestID"] : @"";
        [self notifyReminderAccessStatusWithRequestID:requestID];
    } else if ([type isEqualToString:@"requestReminderAccess"]) {
        NSString *requestID = [payload[@"requestID"] isKindOfClass:NSString.class] ? payload[@"requestID"] : @"";
        [self requestReminderAccessWithRequestID:requestID];
    } else if ([type isEqualToString:@"syncReminders"]) {
        NSString *requestID = [payload[@"requestID"] isKindOfClass:NSString.class] ? payload[@"requestID"] : @"";
        NSArray *todos = [payload[@"todos"] isKindOfClass:NSArray.class] ? payload[@"todos"] : @[];
        NSArray *deletedItems = [payload[@"deletedItems"] isKindOfClass:NSArray.class] ? payload[@"deletedItems"] : @[];
        [self syncRemindersWithRequestID:requestID todos:todos deletedItems:deletedItems];
    } else if ([type isEqualToString:@"callDeepSeek"]) {
        NSString *requestID = [payload[@"requestID"] isKindOfClass:NSString.class] ? payload[@"requestID"] : @"";
        NSArray *messages = [payload[@"messages"] isKindOfClass:NSArray.class] ? payload[@"messages"] : @[];
        NSString *apiKey = [payload[@"apiKey"] isKindOfClass:NSString.class] ? payload[@"apiKey"] : @"";
        [self callDeepSeekWithRequestID:requestID messages:messages apiKey:apiKey];
    }
}

- (NSSize)sizeForMode:(NSString *)mode {
    if (![mode isEqualToString:@"collapsed"]) return NSMakeSize(450, 800);
    return NSMakeSize(76, 76);
}

- (BOOL)isKnownMode:(NSString *)mode {
    return [@[@"collapsed", @"panel", @"inspiration", @"pomodoro", @"calendar", @"settings", @"ai"] containsObject:mode];
}

- (void)applyLayoutMode:(NSString *)mode {
    if (![self isKnownMode:mode] || [mode isEqualToString:self.layoutMode]) return;
    NSRect current = self.floatingWindow.frame;
    NSSize size = [self sizeForMode:mode];
    NSRect frame = NSMakeRect(NSMaxX(current) - size.width, NSMaxY(current) - size.height, size.width, size.height);
    self.layoutMode = mode;
    [self.floatingWindow setFrame:[self clampedFrame:frame] display:YES animate:NO];
    [self.floatingWindow orderFrontRegardless];
    if (![mode isEqualToString:@"collapsed"]) [self.floatingWindow makeKeyWindow];
    [self updateJavaScriptPosition];
}

- (NSRect)initialFrameForSize:(NSSize)size {
    NSScreen *screen = NSScreen.mainScreen ?: NSScreen.screens.firstObject;
    NSRect visible = screen.visibleFrame;
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    CGFloat anchorX = [defaults objectForKey:@"windowAnchorX"] ? [defaults doubleForKey:@"windowAnchorX"] : NSMaxX(visible) - 18;
    CGFloat anchorY = [defaults objectForKey:@"windowAnchorY"] ? [defaults doubleForKey:@"windowAnchorY"] : NSMaxY(visible) - 18;
    return [self clampedFrame:NSMakeRect(anchorX - size.width, anchorY - size.height, size.width, size.height)];
}

- (NSRect)clampedFrame:(NSRect)frame {
    NSScreen *candidate = NSScreen.mainScreen ?: NSScreen.screens.firstObject;
    CGFloat bestArea = -1;
    for (NSScreen *screen in NSScreen.screens) {
        CGFloat area = FTRectArea(NSIntersectionRect(screen.visibleFrame, frame));
        if (area > bestArea) {
            bestArea = area;
            candidate = screen;
        }
    }
    NSRect visible = candidate.visibleFrame;
    NSRect result = frame;
    result.size.width = MIN(result.size.width, visible.size.width);
    result.size.height = MIN(result.size.height, visible.size.height);
    result.origin.x = MIN(MAX(result.origin.x, NSMinX(visible)), NSMaxX(visible) - result.size.width);
    result.origin.y = MIN(MAX(result.origin.y, NSMinY(visible)), NSMaxY(visible) - result.size.height);
    return result;
}

- (void)clampWindowToVisibleScreen {
    [self.floatingWindow setFrame:[self clampedFrame:self.floatingWindow.frame] display:YES animate:NO];
}

- (void)moveWindowToWebX:(CGFloat)x webY:(CGFloat)y {
    NSScreen *main = NSScreen.screens.firstObject ?: NSScreen.mainScreen;
    CGFloat mainTop = NSMaxY(main.frame);
    NSRect frame = self.floatingWindow.frame;
    [self.floatingWindow setFrameOrigin:NSMakePoint(x, mainTop - y - frame.size.height)];
}

- (void)persistWindowAnchor {
    if (self.floatingWindow == nil) return;
    NSRect frame = self.floatingWindow.frame;
    [NSUserDefaults.standardUserDefaults setDouble:NSMaxX(frame) forKey:@"windowAnchorX"];
    [NSUserDefaults.standardUserDefaults setDouble:NSMaxY(frame) forKey:@"windowAnchorY"];
}

- (void)updateJavaScriptPosition {
    if (self.floatingWindow == nil || self.webView == nil) return;
    NSScreen *main = NSScreen.screens.firstObject ?: NSScreen.mainScreen;
    NSRect frame = self.floatingWindow.frame;
    CGFloat x = NSMinX(frame);
    CGFloat y = NSMaxY(main.frame) - NSMaxY(frame);
    NSString *script = [NSString stringWithFormat:@"window.__ftNativeUpdatePosition && window.__ftNativeUpdatePosition(%.3f, %.3f)", x, y];
    [self.webView evaluateJavaScript:script completionHandler:nil];
}

- (BOOL)hasReminderFullAccess {
    EKAuthorizationStatus status = [EKEventStore authorizationStatusForEntityType:EKEntityTypeReminder];
    if (@available(macOS 14.0, *)) return status == EKAuthorizationStatusFullAccess;
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    return status == EKAuthorizationStatusAuthorized;
#pragma clang diagnostic pop
}

- (NSString *)reminderAccessStatusName {
    EKAuthorizationStatus status = [EKEventStore authorizationStatusForEntityType:EKEntityTypeReminder];
    if (status == EKAuthorizationStatusNotDetermined) return @"notDetermined";
    if (status == EKAuthorizationStatusRestricted) return @"restricted";
    if (status == EKAuthorizationStatusDenied) return @"denied";
    return [self hasReminderFullAccess] ? @"fullAccess" : @"denied";
}

- (void)sendReminderResultForRequestID:(NSString *)requestID result:(NSDictionary *)result error:(NSString *)error {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSData *data = [NSJSONSerialization dataWithJSONObject:result ?: @{} options:0 error:nil];
        NSString *json = data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : @"{}";
        NSString *script = [NSString stringWithFormat:
            @"window.__ftNativeReminderResult && window.__ftNativeReminderResult(%@, %@, %@)",
            FTJavaScriptLiteral(requestID ?: @""),
            json ?: @"{}",
            FTJavaScriptLiteral(error ?: @"")
        ];
        [self.webView evaluateJavaScript:script completionHandler:nil];
    });
}

- (void)notifyReminderAccessStatusWithRequestID:(NSString *)requestID {
    NSDictionary *result = @{
        @"kind": @"status",
        @"status": [self reminderAccessStatusName],
        @"granted": @([self hasReminderFullAccess]),
        @"listName": FTReminderCalendarTitle
    };
    [self sendReminderResultForRequestID:requestID result:result error:@""];
}

- (void)requestReminderAccessWithRequestID:(NSString *)requestID {
    void (^completion)(BOOL, NSError *) = ^(BOOL granted, NSError *error) {
        NSDictionary *result = @{
            @"kind": @"status",
            @"status": granted ? @"fullAccess" : [self reminderAccessStatusName],
            @"granted": @(granted),
            @"listName": FTReminderCalendarTitle
        };
        [self sendReminderResultForRequestID:requestID
            result:result
            error:error.localizedDescription ?: @""];
    };
    if (@available(macOS 14.0, *)) {
        [self.eventStore requestFullAccessToRemindersWithCompletion:completion];
    } else {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
        [self.eventStore requestAccessToEntityType:EKEntityTypeReminder completion:completion];
#pragma clang diagnostic pop
    }
}

- (void)reminderStoreChanged:(NSNotification *)notification {
    (void)notification;
    dispatch_async(dispatch_get_main_queue(), ^{
        NSString *script = @"window.__ftNativeReminderStoreChanged && window.__ftNativeReminderStoreChanged()";
        [self.webView evaluateJavaScript:script completionHandler:nil];
    });
}

- (EKCalendar *)floatingTodoReminderCalendarCreatingIfNeeded:(BOOL)create error:(NSError **)error {
    NSArray<EKCalendar *> *calendars = [self.eventStore calendarsForEntityType:EKEntityTypeReminder];
    NSString *savedIdentifier = [NSUserDefaults.standardUserDefaults stringForKey:FTReminderCalendarIdentifierKey];
    for (EKCalendar *calendar in calendars) {
        if ((savedIdentifier.length && [calendar.calendarIdentifier isEqualToString:savedIdentifier])
            || [calendar.title isEqualToString:FTReminderCalendarTitle]) {
            [NSUserDefaults.standardUserDefaults setObject:calendar.calendarIdentifier forKey:FTReminderCalendarIdentifierKey];
            return calendar;
        }
    }
    if (!create) return nil;

    EKCalendar *defaultCalendar = self.eventStore.defaultCalendarForNewReminders;
    if (defaultCalendar.source == nil) {
        if (error != NULL) {
            *error = [NSError errorWithDomain:@"FloatingTodo.Reminders" code:1 userInfo:@{
                NSLocalizedDescriptionKey: @"没有可写入的提醒事项账户，请先在系统“提醒事项”中创建一个列表"
            }];
        }
        return nil;
    }

    EKCalendar *calendar = [EKCalendar calendarForEntityType:EKEntityTypeReminder eventStore:self.eventStore];
    calendar.title = FTReminderCalendarTitle;
    calendar.source = defaultCalendar.source;
    if (![self.eventStore saveCalendar:calendar commit:YES error:error]) return nil;
    [NSUserDefaults.standardUserDefaults setObject:calendar.calendarIdentifier forKey:FTReminderCalendarIdentifierKey];
    return calendar;
}

- (NSDate *)dateFromReminderDueComponents:(NSDateComponents *)components allDay:(BOOL *)allDay {
    if (components == nil) return nil;
    BOOL isAllDay = components.hour == NSDateComponentUndefined;
    if (allDay != NULL) *allDay = isAllDay;
    NSDateComponents *value = [components copy];
    if (isAllDay) {
        value.hour = 18;
        value.minute = 0;
        value.second = 0;
    }
    NSCalendar *calendar = value.calendar ?: [[NSCalendar alloc] initWithCalendarIdentifier:NSCalendarIdentifierGregorian];
    if (value.timeZone == nil) value.timeZone = NSTimeZone.localTimeZone;
    return [calendar dateFromComponents:value];
}

- (NSDictionary *)snapshotForReminder:(EKReminder *)reminder {
    BOOL allDay = NO;
    NSDate *deadline = [self dateFromReminderDueComponents:reminder.dueDateComponents allDay:&allDay];
    NSString *notes = reminder.notes ?: @"";
    NSString *localID = FTReminderMetadataValue(notes, FTReminderIDPrefix);
    NSString *category = FTReminderMetadataValue(notes, FTReminderCategoryPrefix);
    return @{
        @"identifier": reminder.calendarItemIdentifier ?: @"",
        @"localID": localID ?: @"",
        @"title": [reminder.title stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet] ?: @"",
        @"category": [category isEqualToString:@"self"] ? @"self" : @"work",
        @"done": @(reminder.isCompleted),
        @"doneAt": reminder.completionDate ? FTISODateString(reminder.completionDate) : [NSNull null],
        @"deadlineAt": deadline ? FTISODateString(deadline) : [NSNull null],
        @"allDay": @(allDay),
        @"lastModifiedAt": FTISODateString(reminder.lastModifiedDate ?: NSDate.date)
    };
}

- (void)setDueDateForReminder:(EKReminder *)reminder fromTodo:(NSDictionary *)todo isNew:(BOOL)isNew {
    NSDate *deadline = FTDateFromISOValue(todo[@"deadlineAt"]);
    BOOL useCreatedDate = isNew && deadline == nil;
    BOOL useAllDay = useCreatedDate || [todo[@"reminderAllDay"] boolValue];
    NSDate *date = deadline ?: (useCreatedDate ? FTDateFromISOValue(todo[@"createdAt"]) : nil);
    if (date == nil) {
        reminder.dueDateComponents = nil;
        return;
    }

    NSCalendar *calendar = [[NSCalendar alloc] initWithCalendarIdentifier:NSCalendarIdentifierGregorian];
    calendar.timeZone = NSTimeZone.localTimeZone;
    NSCalendarUnit units = useAllDay
        ? (NSCalendarUnitYear | NSCalendarUnitMonth | NSCalendarUnitDay)
        : (NSCalendarUnitYear | NSCalendarUnitMonth | NSCalendarUnitDay | NSCalendarUnitHour | NSCalendarUnitMinute);
    NSDateComponents *components = [calendar components:units fromDate:date];
    components.calendar = calendar;
    components.timeZone = NSTimeZone.localTimeZone;
    reminder.dueDateComponents = components;
}

- (BOOL)applyTodo:(NSDictionary *)todo toReminder:(EKReminder *)reminder isNew:(BOOL)isNew error:(NSError **)error {
    NSString *localID = [todo[@"id"] isKindOfClass:NSString.class] ? todo[@"id"] : @"";
    NSString *title = [todo[@"text"] isKindOfClass:NSString.class] ? todo[@"text"] : @"";
    NSString *category = [todo[@"cat"] isKindOfClass:NSString.class] ? todo[@"cat"] : @"work";
    reminder.title = title.length ? title : @"未命名任务";
    reminder.completed = [todo[@"done"] boolValue];
    if (reminder.completed) {
        NSDate *doneAt = FTDateFromISOValue(todo[@"doneAt"]);
        if (doneAt != nil) reminder.completionDate = doneAt;
    }
    [self setDueDateForReminder:reminder fromTodo:todo isNew:isNew];
    reminder.notes = FTReminderNotesWithMetadata(reminder.notes, localID, category);
    return [self.eventStore saveReminder:reminder commit:NO error:error];
}

- (BOOL)localTodoChangedSinceLastSync:(NSDictionary *)todo {
    NSDate *updated = FTDateFromISOValue(todo[@"updatedAt"]) ?: FTDateFromISOValue(todo[@"createdAt"]);
    NSDate *lastSync = FTDateFromISOValue(todo[@"reminderLastSyncedAt"]);
    return lastSync == nil || (updated != nil && [updated timeIntervalSinceDate:lastSync] > 0.5);
}

- (void)syncRemindersWithRequestID:(NSString *)requestID todos:(NSArray *)todos deletedItems:(NSArray *)deletedItems {
    if (![self hasReminderFullAccess]) {
        [self sendReminderResultForRequestID:requestID result:@{} error:@"尚未获得提醒事项访问权限"];
        return;
    }

    NSError *calendarError = nil;
    EKCalendar *destinationCalendar = [self floatingTodoReminderCalendarCreatingIfNeeded:YES error:&calendarError];
    if (destinationCalendar == nil) {
        [self sendReminderResultForRequestID:requestID result:@{} error:calendarError.localizedDescription ?: @"无法创建提醒事项列表"];
        return;
    }

    NSArray<EKCalendar *> *reminderCalendars = [self.eventStore calendarsForEntityType:EKEntityTypeReminder];
    NSPredicate *predicate = [self.eventStore predicateForRemindersInCalendars:reminderCalendars];
    [self.eventStore fetchRemindersMatchingPredicate:predicate completion:^(NSArray<EKReminder *> *fetched) {
        NSMutableArray<EKReminder *> *reminders = [NSMutableArray arrayWithArray:fetched ?: @[]];
        NSMutableDictionary<NSString *, EKReminder *> *byIdentifier = [NSMutableDictionary dictionary];
        NSMutableDictionary<NSString *, EKReminder *> *byLocalID = [NSMutableDictionary dictionary];
        for (EKReminder *reminder in reminders) {
            if (reminder.calendarItemIdentifier.length) byIdentifier[reminder.calendarItemIdentifier] = reminder;
            NSString *localID = FTReminderMetadataValue(reminder.notes, FTReminderIDPrefix);
            if (localID.length) byLocalID[localID] = reminder;
        }

        NSError *operationError = nil;
        NSMutableArray<NSString *> *clearedDeletedIDs = [NSMutableArray array];
        NSMutableSet<EKReminder *> *removed = [NSMutableSet set];
        for (id value in deletedItems) {
            if (![value isKindOfClass:NSDictionary.class]) continue;
            NSDictionary *item = value;
            NSString *localID = [item[@"localID"] isKindOfClass:NSString.class] ? item[@"localID"] : @"";
            NSString *identifier = [item[@"identifier"] isKindOfClass:NSString.class] ? item[@"identifier"] : @"";
            EKReminder *reminder = identifier.length ? byIdentifier[identifier] : nil;
            if (reminder == nil && localID.length) reminder = byLocalID[localID];
            if (reminder != nil && ![self.eventStore removeReminder:reminder commit:NO error:&operationError]) break;
            if (reminder != nil) [removed addObject:reminder];
            if (localID.length) [clearedDeletedIDs addObject:localID];
        }
        if (operationError != nil) {
            [self sendReminderResultForRequestID:requestID result:@{} error:operationError.localizedDescription];
            return;
        }
        [reminders removeObjectsInArray:removed.allObjects];

        [byIdentifier removeAllObjects];
        [byLocalID removeAllObjects];
        for (EKReminder *reminder in reminders) {
            if (reminder.calendarItemIdentifier.length) byIdentifier[reminder.calendarItemIdentifier] = reminder;
            NSString *localID = FTReminderMetadataValue(reminder.notes, FTReminderIDPrefix);
            if (localID.length) byLocalID[localID] = reminder;
        }

        NSMutableSet<EKReminder *> *matched = [NSMutableSet set];
        NSMutableArray<NSString *> *deletedLocalIDs = [NSMutableArray array];
        for (id value in todos) {
            if (![value isKindOfClass:NSDictionary.class]) continue;
            NSDictionary *todo = value;
            NSString *localID = [todo[@"id"] isKindOfClass:NSString.class] ? todo[@"id"] : @"";
            NSString *identifier = [todo[@"appleReminderIdentifier"] isKindOfClass:NSString.class]
                ? todo[@"appleReminderIdentifier"] : @"";
            if (localID.length == 0) continue;

            EKReminder *reminder = identifier.length ? byIdentifier[identifier] : nil;
            if (reminder == nil) reminder = byLocalID[localID];
            BOOL localChanged = [self localTodoChangedSinceLastSync:todo];
            if (reminder == nil && identifier.length && !localChanged) {
                [deletedLocalIDs addObject:localID];
                continue;
            }

            BOOL isNew = reminder == nil;
            if (isNew) {
                reminder = [EKReminder reminderWithEventStore:self.eventStore];
                reminder.calendar = destinationCalendar;
            }

            NSDate *lastSync = FTDateFromISOValue(todo[@"reminderLastSyncedAt"]);
            NSDate *localUpdated = FTDateFromISOValue(todo[@"updatedAt"]) ?: FTDateFromISOValue(todo[@"createdAt"]);
            NSDate *appleUpdated = reminder.lastModifiedDate;
            BOOL appleChanged = lastSync != nil && appleUpdated != nil
                && [appleUpdated timeIntervalSinceDate:lastSync] > 0.5;
            BOOL localWins = isNew || (localChanged && (!appleChanged || appleUpdated == nil
                || localUpdated == nil || [localUpdated compare:appleUpdated] != NSOrderedAscending));

            if (localWins) {
                if (![self applyTodo:todo toReminder:reminder isNew:isNew error:&operationError]) break;
            } else {
                NSString *currentLocalID = FTReminderMetadataValue(reminder.notes, FTReminderIDPrefix);
                if (![currentLocalID isEqualToString:localID]) {
                    NSString *category = [todo[@"cat"] isKindOfClass:NSString.class] ? todo[@"cat"] : @"work";
                    reminder.notes = FTReminderNotesWithMetadata(reminder.notes, localID, category);
                    if (![self.eventStore saveReminder:reminder commit:NO error:&operationError]) break;
                }
            }
            [matched addObject:reminder];
        }
        if (operationError == nil && ![self.eventStore commit:&operationError]) {
            // operationError is populated by EventKit.
        }
        if (operationError != nil) {
            [self sendReminderResultForRequestID:requestID result:@{} error:operationError.localizedDescription];
            return;
        }

        NSMutableArray *snapshots = [NSMutableArray array];
        for (EKReminder *reminder in reminders) {
            if (![removed containsObject:reminder]) [snapshots addObject:[self snapshotForReminder:reminder]];
        }
        for (EKReminder *reminder in matched) {
            if (![reminders containsObject:reminder]) [snapshots addObject:[self snapshotForReminder:reminder]];
        }

        NSDictionary *result = @{
            @"kind": @"sync",
            @"status": @"fullAccess",
            @"granted": @YES,
            @"listName": FTReminderCalendarTitle,
            @"reminders": snapshots,
            @"deletedLocalIDs": deletedLocalIDs,
            @"clearedDeletedIDs": clearedDeletedIDs,
            @"syncedAt": FTISODateString(NSDate.date)
        };
        [self sendReminderResultForRequestID:requestID result:result error:@""];
    }];
}

- (void)saveContent:(NSString *)content suggestedName:(NSString *)suggestedName {
    NSSavePanel *panel = NSSavePanel.savePanel;
    panel.nameFieldStringValue = suggestedName.lastPathComponent;
    panel.canCreateDirectories = YES;
    panel.allowedFileTypes = @[@"json"];
    [NSApp activateIgnoringOtherApps:YES];
    [panel beginWithCompletionHandler:^(NSModalResponse result) {
        if (result != NSModalResponseOK || panel.URL == nil) return;
        NSError *error = nil;
        [content writeToURL:panel.URL atomically:YES encoding:NSUTF8StringEncoding error:&error];
        if (error != nil) [[NSAlert alertWithError:error] runModal];
    }];
}

- (void)chooseImportFile {
    NSOpenPanel *panel = NSOpenPanel.openPanel;
    panel.canChooseFiles = YES;
    panel.canChooseDirectories = NO;
    panel.allowsMultipleSelection = NO;
    panel.allowedFileTypes = @[@"json"];
    panel.prompt = @"选择";
    panel.level = NSModalPanelWindowLevel;
    [NSApp activateIgnoringOtherApps:YES];
    [self.floatingWindow makeKeyAndOrderFront:nil];
    NSModalResponse result = [panel runModal];
    if (result != NSModalResponseOK || panel.URL == nil) return;

    NSError *error = nil;
    NSString *content = [NSString stringWithContentsOfURL:panel.URL encoding:NSUTF8StringEncoding error:&error];
    if (error != nil || content == nil) {
        NSString *message = error.localizedDescription ?: @"无法读取文件";
        NSString *script = [NSString stringWithFormat:
            @"window.__ftNativeImportData && window.__ftNativeImportData('', %@)",
            FTJavaScriptLiteral(message)
        ];
        [self.webView evaluateJavaScript:script completionHandler:nil];
        return;
    }

    NSAlert *confirmation = [NSAlert new];
    confirmation.messageText = @"导入数据？";
    confirmation.informativeText = @"文件中的任务、灵感或设置将覆盖当前对应数据。";
    [confirmation addButtonWithTitle:@"导入"];
    [confirmation addButtonWithTitle:@"取消"];
    if ([confirmation runModal] != NSAlertFirstButtonReturn) return;

    NSString *script = [NSString stringWithFormat:
        @"window.__ftNativeImportData && window.__ftNativeImportData(%@, '')",
        FTJavaScriptLiteral(content)
    ];
    [self.webView evaluateJavaScript:script completionHandler:nil];
}

- (void)chooseBackupFolder {
    NSOpenPanel *panel = NSOpenPanel.openPanel;
    panel.canChooseFiles = NO;
    panel.canChooseDirectories = YES;
    panel.canCreateDirectories = YES;
    panel.allowsMultipleSelection = NO;
    panel.prompt = @"选择";
    [NSApp activateIgnoringOtherApps:YES];
    [panel beginWithCompletionHandler:^(NSModalResponse result) {
        if (result != NSModalResponseOK || panel.URL == nil) return;
        [NSUserDefaults.standardUserDefaults setObject:panel.URL.path forKey:FTBackupFolderKey];
        [self notifyBackupFolder];
    }];
}

- (void)notifyBackupFolder {
    NSString *path = [NSUserDefaults.standardUserDefaults stringForKey:FTBackupFolderKey] ?: @"";
    NSString *script = [NSString stringWithFormat:
        @"window.__ftNativeBackupFolder && window.__ftNativeBackupFolder(%@)",
        FTJavaScriptLiteral(path)
    ];
    [self.webView evaluateJavaScript:script completionHandler:nil];
}

- (void)writeBackupContent:(NSString *)content {
    NSString *folder = [NSUserDefaults.standardUserDefaults stringForKey:FTBackupFolderKey];
    if (folder.length == 0) return;

    NSURL *fileURL = [[NSURL fileURLWithPath:folder isDirectory:YES] URLByAppendingPathComponent:@"FloatingTodo-backup.json"];
    NSError *error = nil;
    [content writeToURL:fileURL atomically:YES encoding:NSUTF8StringEncoding error:&error];

    NSString *message = error == nil ? @"备份已更新" : [NSString stringWithFormat:@"备份失败：%@", error.localizedDescription ?: @"未知错误"];
    NSString *script = [NSString stringWithFormat:
        @"window.__ftNativeBackupStatus && window.__ftNativeBackupStatus(%@, %@)",
        error == nil ? @"true" : @"false",
        FTJavaScriptLiteral(message)
    ];
    [self.webView evaluateJavaScript:script completionHandler:nil];
}

- (void)sendDeepSeekResultForRequestID:(NSString *)requestID content:(NSString *)content error:(NSString *)error {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSString *script = [NSString stringWithFormat:
            @"window.__ftNativeDeepSeekResult && window.__ftNativeDeepSeekResult(%@, %@, %@)",
            FTJavaScriptLiteral(requestID ?: @""),
            FTJavaScriptLiteral(content ?: @""),
            FTJavaScriptLiteral(error ?: @"")
        ];
        [self.webView evaluateJavaScript:script completionHandler:nil];
    });
}

- (void)callDeepSeekWithRequestID:(NSString *)requestID messages:(NSArray *)messages apiKey:(NSString *)apiKey {
    if (requestID.length == 0) return;
    apiKey = [apiKey stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
    if (apiKey.length == 0) {
        [self sendDeepSeekResultForRequestID:requestID content:@"" error:@"请先在设置中保存 DeepSeek API Key"];
        return;
    }

    NSMutableArray *cleanMessages = [NSMutableArray array];
    NSSet *allowedRoles = [NSSet setWithArray:@[@"system", @"user", @"assistant"]];
    for (id value in messages) {
        if (![value isKindOfClass:NSDictionary.class]) continue;
        NSDictionary *item = value;
        NSString *role = [item[@"role"] isKindOfClass:NSString.class] ? item[@"role"] : @"";
        NSString *content = [item[@"content"] isKindOfClass:NSString.class] ? item[@"content"] : @"";
        if (![allowedRoles containsObject:role] || content.length == 0) continue;
        if (content.length > 20000) content = [content substringToIndex:20000];
        [cleanMessages addObject:@{@"role": role, @"content": content}];
    }
    if (cleanMessages.count == 0) {
        [self sendDeepSeekResultForRequestID:requestID content:@"" error:@"AI 请求内容为空"];
        return;
    }

    NSDictionary *body = @{
        @"model": @"deepseek-v4-flash",
        @"messages": cleanMessages,
        @"thinking": @{@"type": @"disabled"},
        @"response_format": @{@"type": @"json_object"},
        @"temperature": @0.2,
        @"max_tokens": @1600,
        @"stream": @NO
    };
    NSError *serializationError = nil;
    NSData *bodyData = [NSJSONSerialization dataWithJSONObject:body options:0 error:&serializationError];
    if (bodyData == nil) {
        [self sendDeepSeekResultForRequestID:requestID content:@"" error:@"无法生成 AI 请求"];
        return;
    }

    NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:[NSURL URLWithString:@"https://api.deepseek.com/chat/completions"]];
    request.HTTPMethod = @"POST";
    request.HTTPBody = bodyData;
    request.timeoutInterval = 60;
    [request setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
    [request setValue:[NSString stringWithFormat:@"Bearer %@", apiKey] forHTTPHeaderField:@"Authorization"];

    NSURLSessionConfiguration *configuration = NSURLSessionConfiguration.ephemeralSessionConfiguration;
    configuration.timeoutIntervalForRequest = 60;
    configuration.timeoutIntervalForResource = 75;
    NSURLSession *session = [NSURLSession sessionWithConfiguration:configuration];
    NSURLSessionDataTask *task = [session dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *networkError) {
        if (networkError != nil) {
            [self sendDeepSeekResultForRequestID:requestID content:@"" error:[NSString stringWithFormat:@"网络请求失败：%@", networkError.localizedDescription ?: @"未知错误"]];
            return;
        }
        NSError *jsonError = nil;
        NSDictionary *json = data.length ? [NSJSONSerialization JSONObjectWithData:data options:0 error:&jsonError] : nil;
        NSInteger statusCode = [response isKindOfClass:NSHTTPURLResponse.class] ? ((NSHTTPURLResponse *)response).statusCode : 0;
        if (statusCode != 200 || ![json isKindOfClass:NSDictionary.class]) {
            NSString *apiMessage = [json[@"error"] isKindOfClass:NSDictionary.class] && [json[@"error"][@"message"] isKindOfClass:NSString.class]
                ? json[@"error"][@"message"] : @"";
            NSString *fallback = statusCode == 401 ? @"API Key 无效"
                : statusCode == 402 ? @"DeepSeek 账户余额不足"
                : statusCode == 429 ? @"请求过于频繁，请稍后再试"
                : statusCode == 503 ? @"DeepSeek 服务繁忙，请稍后再试"
                : [NSString stringWithFormat:@"DeepSeek 请求失败（%ld）", (long)statusCode];
            [self sendDeepSeekResultForRequestID:requestID content:@"" error:apiMessage.length ? apiMessage : fallback];
            return;
        }
        NSArray *choices = [json[@"choices"] isKindOfClass:NSArray.class] ? json[@"choices"] : @[];
        NSDictionary *choice = choices.count && [choices.firstObject isKindOfClass:NSDictionary.class] ? choices.firstObject : nil;
        NSDictionary *message = [choice[@"message"] isKindOfClass:NSDictionary.class] ? choice[@"message"] : nil;
        NSString *content = [message[@"content"] isKindOfClass:NSString.class] ? message[@"content"] : @"";
        if (content.length == 0) {
            [self sendDeepSeekResultForRequestID:requestID content:@"" error:@"DeepSeek 返回了空结果，请重试"];
            return;
        }
        [self sendDeepSeekResultForRequestID:requestID content:content error:@""];
    }];
    [task resume];
}

- (void)setAutoLaunch:(BOOL)enabled {
    Class serviceClass = NSClassFromString(@"SMAppService");
    id service = [(id)serviceClass mainAppService];
    NSError *error = nil;
    BOOL success = enabled ? [service registerAndReturnError:&error] : [service unregisterAndReturnError:&error];
    if (!success) {
        NSString *message = error.localizedDescription ?: @"未知错误";
        message = [[message stringByReplacingOccurrencesOfString:@"\\" withString:@"\\\\"]
            stringByReplacingOccurrencesOfString:@"'" withString:@"\\'"];
        NSString *script = [NSString stringWithFormat:@"window.__ftNativeAutoLaunch && window.__ftNativeAutoLaunch(false, '%@')", message];
        [self.webView evaluateJavaScript:script completionHandler:nil];
    }
}

- (void)installHotKeyHandler {
    EventTypeSpec eventType = {kEventClassKeyboard, kEventHotKeyPressed};
    InstallEventHandler(
        GetApplicationEventTarget(),
        FTHotKeyHandler,
        1,
        &eventType,
        (__bridge void *)self,
        &_hotKeyHandler
    );
}

- (OSStatus)registerShortcut:(NSDictionary *)shortcut identifier:(UInt32)identifier reference:(EventHotKeyRef *)reference {
    if (![shortcut isKindOfClass:NSDictionary.class] || shortcut.count == 0) return noErr;
    UInt32 keyCode = FTKeyCodeForShortcut(shortcut);
    UInt32 modifiers = FTModifiersForShortcut(shortcut);
    if (keyCode == UINT32_MAX || modifiers == 0) return paramErr;

    EventHotKeyID hotKeyID = {0x46544F44, identifier};
    return RegisterEventHotKey(keyCode, modifiers, hotKeyID, GetApplicationEventTarget(), 0, reference);
}

- (void)registerHotKeys:(NSDictionary *)shortcuts {
    [self unregisterHotKeys];
    NSDictionary *panelShortcut = [shortcuts[@"togglePanel"] isKindOfClass:NSDictionary.class] ? shortcuts[@"togglePanel"] : @{};
    NSDictionary *inspirationShortcut = [shortcuts[@"toggleInspo"] isKindOfClass:NSDictionary.class] ? shortcuts[@"toggleInspo"] : @{};
    OSStatus panelStatus = [self registerShortcut:panelShortcut identifier:1 reference:&_panelHotKey];
    OSStatus inspirationStatus = [self registerShortcut:inspirationShortcut identifier:2 reference:&_inspirationHotKey];
    BOOL success = panelStatus == noErr && inspirationStatus == noErr;
    NSString *message = success ? @"" : @"快捷键注册失败，组合键可能已被其他应用占用";
    NSString *script = [NSString stringWithFormat:
        @"window.__ftNativeShortcutRegistration && window.__ftNativeShortcutRegistration(%@, %@)",
        success ? @"true" : @"false",
        FTJavaScriptLiteral(message)
    ];
    [self.webView evaluateJavaScript:script completionHandler:nil];
}

- (void)unregisterHotKeys {
    if (_panelHotKey != NULL) {
        UnregisterEventHotKey(_panelHotKey);
        _panelHotKey = NULL;
    }
    if (_inspirationHotKey != NULL) {
        UnregisterEventHotKey(_inspirationHotKey);
        _inspirationHotKey = NULL;
    }
}

- (void)handleHotKeyID:(UInt32)hotKeyID {
    dispatch_async(dispatch_get_main_queue(), ^{
        [self dispatchShortcut:hotKeyID == 1 ? @"togglePanel" : @"toggleInspo"];
    });
}

@end

int main(int argc, const char *argv[]) {
    (void)argc;
    (void)argv;
    @autoreleasepool {
        NSApplication *application = NSApplication.sharedApplication;
        FTAppDelegate *delegate = [FTAppDelegate new];
        application.delegate = delegate;
        [application run];
    }
    return 0;
}
