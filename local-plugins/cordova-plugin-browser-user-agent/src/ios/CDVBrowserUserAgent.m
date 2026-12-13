#import <Cordova/CDVPlugin.h>

// Lets the next InAppBrowser window use the device's default user agent (see www/browserUserAgent.js).
// InAppBrowser reads the OverrideUserAgent setting when it opens a window, and an empty user agent makes
// WKWebView use its default one. The APP's own WebView read it at startup, so it is not affected.
@interface CDVBrowserUserAgent : CDVPlugin
@end

static NSString *const kPreference = @"OverrideUserAgent";

@implementation CDVBrowserUserAgent {
    NSString *_configuredUserAgent;
}

- (void)pluginInitialize
{
    _configuredUserAgent = [self.commandDelegate.settings cordovaSettingForKey:kPreference] ?: @"";
}

- (void)setUserAgent:(NSString *)userAgent command:(CDVInvokedUrlCommand *)command
{
    [self.commandDelegate.settings setCordovaSetting:userAgent forKey:kPreference];
    [self.commandDelegate sendPluginResult:[CDVPluginResult resultWithStatus:CDVCommandStatus_OK] callbackId:command.callbackId];
}

- (void)useDeviceDefault:(CDVInvokedUrlCommand *)command
{
    [self setUserAgent:@"" command:command];
}

- (void)reset:(CDVInvokedUrlCommand *)command
{
    [self setUserAgent:_configuredUserAgent command:command];
}

@end
