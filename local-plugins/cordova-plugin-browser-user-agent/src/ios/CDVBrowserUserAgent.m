#import <Cordova/CDVPlugin.h>

// Lets the next InAppBrowser window use the device's default user agent (see www/browserUserAgent.js).
// InAppBrowser reads the OverrideUserAgent setting when it opens a window, and an empty user agent makes
// WKWebView use its default one. The APP's own WebView read it at startup, so it is not affected.
@interface CDVBrowserUserAgent : CDVPlugin
@end

static NSString *const kPreference = @"OverrideUserAgent";

@implementation CDVBrowserUserAgent {
    NSString *_configuredUserAgent;
    BOOL _changed;
}

- (void)useDeviceDefault:(CDVInvokedUrlCommand *)command
{
    if (!_changed) {
        _configuredUserAgent = [self.commandDelegate.settings cordovaSettingForKey:kPreference];
        _changed = YES;
    }
    [self.commandDelegate.settings setCordovaSetting:@"" forKey:kPreference];
    [self.commandDelegate sendPluginResult:[CDVPluginResult resultWithStatus:CDVCommandStatus_OK] callbackId:command.callbackId];
}

- (void)reset:(CDVInvokedUrlCommand *)command
{
    if (_changed) {
        // a setting cannot be removed: without one in config.xml, an empty one also means the default
        [self.commandDelegate.settings setCordovaSetting:(_configuredUserAgent ?: @"") forKey:kPreference];
        _changed = NO;
    }
    [self.commandDelegate sendPluginResult:[CDVPluginResult resultWithStatus:CDVCommandStatus_OK] callbackId:command.callbackId];
}

@end
