const exec = require('cordova/exec')

// Opens the gallery and calls success with { uri, name }: uri is a file:// copy of the original photo
// whose EXIF metadata (date and GPS location) is kept when the user allows access to it,
// and name is the original file name (or null)
// error is called with 'cancelled' if the user closes the gallery without choosing a photo.
exports.pickPhoto = function (success, error) {
  exec(success, error, 'PhotoMetadata', 'pickPhoto', [])
}
