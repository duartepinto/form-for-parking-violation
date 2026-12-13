const exec = require('cordova/exec')

/* The APP's own server only answers to the user agent set in config.xml (OverrideUserAgent), but the
   Chave Móvel Digital website does not work with it. InAppBrowser windows read that same preference
   when they open, so this plugin changes it only around the opening of the Chave Móvel Digital window.

   It could be removed if the server accepted any user agent containing "APP/com.form.parking.violation":
   config.xml could then use AppendUserAgent, and every window would see a normal browser. */

// the next InAppBrowser window uses the device's default user agent
exports.useDeviceDefault = function (success, error) {
  exec(success, error, 'BrowserUserAgent', 'useDeviceDefault', [])
}

// back to the user agent of config.xml, for the windows opened after that
exports.reset = function (success, error) {
  exec(success, error, 'BrowserUserAgent', 'reset', [])
}
