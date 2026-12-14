/* global cordova, module */

// success gets { width, height, texts: [{ text, left, top, right, bottom }] }, the lines and then the blocks of text,
// then the small lines read again enlarged
module.exports = {
  recText: function (imageUri, success, error) {
    cordova.exec(success, error, 'Textocr', 'recText', [imageUri])
  }
}
