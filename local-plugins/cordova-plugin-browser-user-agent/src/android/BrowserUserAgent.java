package org.parkingviolation.browseruseragent;

import org.apache.cordova.CallbackContext;
import org.apache.cordova.CordovaPlugin;
import org.json.JSONArray;

/**
 * Lets the next InAppBrowser window use the device's default user agent (see www/browserUserAgent.js).
 * InAppBrowser reads the OverrideUserAgent preference when it opens a window, and an empty user agent
 * makes the WebView use its default one. The APP's own WebView read it at startup, so it is not affected.
 */
public class BrowserUserAgent extends CordovaPlugin {
    private static final String PREFERENCE = "OverrideUserAgent";

    private String configuredUserAgent;

    @Override
    protected void pluginInitialize() {
        configuredUserAgent = preferences.getString(PREFERENCE, "");
    }

    @Override
    public boolean execute(String action, JSONArray args, CallbackContext callbackContext) {
        if ("useDeviceDefault".equals(action)) {
            preferences.set(PREFERENCE, "");
        } else if ("reset".equals(action)) {
            preferences.set(PREFERENCE, configuredUserAgent);
        } else {
            return false;
        }
        callbackContext.success();
        return true;
    }
}
