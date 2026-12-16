/* eslint camelcase: off */
/* eslint prefer-regex-literals: off */

/* global app, cordova, Camera, textocr, exifr */

app.photos = (function (thisModule) {
  // get Photo function
  // type depends if the photo is got from camera or the photo library

  let photosUriOnFileSystem = [] // photos URI always on file system (file uri in android and iOS)
  let photosAsBase64 = [] // for email attachement or PDF file
  // tells if each photo has GPS information or if GPS info from the device
  // coincides with the place the photo was taken
  let photoWithGPS = [] // 'synced' or 'unsynced'
  // the photos as taken or picked, before being resized, from which they are cropped, see js/photoCropper.js
  let originalPhotosUri = []
  // the part of the original kept, as fractions of its size { x, y, width, height }, or null for all of it
  let photoCrops = []

  // imgNmbr may only be Number 1, 2, 3 or 4
  function getPhoto (imgNmbr, type, callback) {
    console.log('%c ========== GETTING PHOTO ========== ', 'background: yellow; color: blue')
    if (![1, 2, 3, 4].includes(imgNmbr)) {
      throw Error('imgNmbr must be Number 1, 2, 3 or 4')
    }

    // picking from the library uses the system photo picker, which needs no permission
    if (app.functions.isThisAndroid() && type === 'camera') {
      const permissions = cordova.plugins.permissions
      permissions.checkPermission(permissions.CAMERA, function (status) {
        if (!status.hasPermission) {
          console.log('No permission to access CAMERA. Requesting...')
          permissions.requestPermission(permissions.CAMERA,
            function (status) {
              if (!status.hasPermission) {
                errorGrantingCameraPermission()
              } else {
                startingCamera(imgNmbr, type, callback)
              }
            }, function () {
              errorGrantingCameraPermission()
            })
        } else {
          startingCamera(imgNmbr, type, callback)
        }
      })
    } else if (app.functions.isThisAndroid() && cordova.plugins.photoMetadata) {
      pickPhotoWithMetadata(imgNmbr, callback)
    } else {
      startingCamera(imgNmbr, type, callback)
    }
  }

  // gallery photo on Android: the plugin gives the original file, with the date and place it was taken
  function pickPhotoWithMetadata (imgNmbr, callback) {
    cordova.plugins.photoMetadata.pickPhoto(function (result) {
      cameraSuccess(result.uri, imgNmbr, 'library', callback)
      readPhotoMetadata(result.uri, result.name, imgNmbr)
    }, function (err) {
      if (err !== 'cancelled') {
        console.error('Não foi possível obter fotografia:', err)
      }
    })
  }

  function readPhotoMetadata (imageUri, fileName, imgNmbr) {
    const dateFromFileName = () => (fileName && getDateFromFileName(fileName)) || null

    app.file.getFileContent(imageUri, 'arrayBuffer', (err, buffer) => {
      if (err) {
        console.error(err)
        app.photoData.offer(imgNmbr, { date: dateFromFileName() })
        return
      }

      exifr.parse(buffer, { gps: true })
        .catch(err => console.error('Error reading EXIF of photo', err))
        .then((exif = {}) => {
          const hasLocation = Number.isFinite(exif.latitude) && !(exif.latitude === 0 && exif.longitude === 0)
          app.photoData.offer(imgNmbr, {
            date: exif.DateTimeOriginal || exif.CreateDate || exif.DateTime || dateFromFileName(),
            latitude: hasLocation ? exif.latitude : null,
            longitude: hasLocation ? exif.longitude : null
          })
        })
    })
  }

  function errorGrantingCameraPermission () {
    console.error('Erro na permissão para aceder à Câmera')
    app.dialogs.alert({ title: 'Erro', content: 'Erro na permissão para aceder à câmara' })
  }

  function startingCamera (imgNmbr, type, callback) {
    console.log('Has permission to use CAMERA')

    // store for the case when the app reboots, see function onAppResumeAfterReboot
    window.localStorage.setItem('isUserUsingCamera', JSON.stringify(true))
    window.localStorage.setItem('userCapturingPhotoNumber', imgNmbr.toString())
    window.localStorage.setItem('userCapturingPhotoType', type)

    const options = setCameraOptions(type)

    console.log('starting navigator.camera.getPicture')
    navigator.camera.getPicture(function (result) {
      console.log('%c Camera Success', 'color: green; font-weight:bold')
      window.localStorage.setItem('isUserUsingCamera', JSON.stringify(false))
      cameraSuccess(result, imgNmbr, type, callback)
    },
    function cameraError (error) {
      console.error('Não foi possível obter fotografia:', error)
    }, options)
  }

  function cameraSuccess (imageUri, imgNmbr, type, callback) {
    console.log('imageUri a) ' + imageUri)

    // a new photo may replace another one
    app.photoData.forget(imgNmbr)
    app.vehicles.forget(imgNmbr)

    // adds "file://" at the begining if missing as requested by Android systems
    // see: https://cordova.apache.org/docs/en/latest/reference/cordova-plugin-file/
    if (app.functions.isThisAndroid()) {
      imageUri = app.functions.adaptURItoAndroid(imageUri)
      console.log('imageUri b) ' + imageUri)
    }

    getOCRcarPlate(imageUri, function (plates) {
      console.log('Matrículas detetadas: ' + plates.map(p => `${p.plate} (${p.score.toFixed(3)})`).join(', '))
      app.vehicles.addDetected(plates, imgNmbr)
    }, function (err) {
      console.log('erro no OCR: ' + err)
    })

    photosUriOnFileSystem[imgNmbr - 1] = imageUri
    storePhotosArrays('photosUriOnFileSystem')
    originalPhotosUri[imgNmbr - 1] = imageUri
    photoCrops[imgNmbr - 1] = null
    storePhotosArrays('photoCrops')

    if (app.functions.isThisAndroid()) {
      // this plugin is just working on android
      console.log('Resizing photo...')
      resizeImage(imageUri, function (resizedImgUri, err) {
        console.log('Photo resized')
        const imgToShowUri = !err ? resizedImgUri : imageUri
        // the original is kept only for the OCR, the smaller copy is the one sent
        photosUriOnFileSystem[imgNmbr - 1] = imgToShowUri
        storePhotosArrays('photosUriOnFileSystem')

        console.log('Getting file content of Photo...')
        app.file.getFileContent(imgToShowUri, 'dataURL', (err, res) => {
          if (err) {
            console.error(err)
          } else {
            console.log('Got File content of Photo')
            app.form.displayImage(res, imgNmbr)
            photosAsBase64[imgNmbr - 1] = res
            storePhotosArrays('photosAsBase64')
          }
          callback(imgNmbr)
        })
      })
    } else if (app.functions.isThis_iOS()) {
      // ios is a mess with file location, thus for email attachment convert photo to base64
      app.file.getFileContent(imageUri, 'dataURL', (err, res) => {
        if (err) {
          console.error(err)
        } else {
          app.form.displayImage(res, imgNmbr)
          photosAsBase64[imgNmbr - 1] = res
          storePhotosArrays('photosAsBase64')
        }
        callback(imgNmbr)
      })
    } else {
      console.error('APP just works for Android or iOS')
      app.dialogs.alert({ title: 'Erro', content: 'Esta APP só funciona em Android e iOS' })
    }

    // a gallery photo becomes 'synced' if the user uses its date and place, see app.photoData
    photoWithGPS[imgNmbr - 1] = type === 'camera' ? 'synced' : 'unsynced'
    storePhotosArrays('photoWithGPS')
  }

  // this function is called after app reboots while the user is taking a photo,
  // normally it happens on devices with low memory RAM
  function onAppResumeAfterReboot (imageUri) {
    // restore arrays with photo information
    restorePhotosArrays()
    console.log('photosAsBase64: ', photosAsBase64)

    for (let i = 0; i < photosAsBase64.length; i++) {
      if (photosAsBase64[i]) {
        app.form.displayImage(photosAsBase64[i], i + 1)
      }
    }

    const imgNmbr = parseInt(window.localStorage.getItem('userCapturingPhotoNumber')) || 1
    const type = window.localStorage.getItem('userCapturingPhotoType') || ''

    // add photo that was pending
    cameraSuccess(imageUri, imgNmbr, type, function (imgNmbr) {
      console.log(`Photo ${imgNmbr} added`)
    })
  }

  // camera plugin options
  function setCameraOptions (type) {
    let srcType
    if (type === 'camera') {
      srcType = Camera.PictureSourceType.CAMERA
    } else if (type === 'library') {
      srcType = Camera.PictureSourceType.PHOTOLIBRARY
    } else {
      console.log('getPhoto error')
      return
    }

    const options = {
      // Some common settings are 20, 50, and 100
      quality: 40, // do not increase, otherwise the email plugin cannot attach photo due to photo file size
      destinationType: Camera.DestinationType.FILE_URI,
      targetWidth: 1200,
      targetHeight: 1600,
      // In this app, dynamically set the picture source, Camera or photo gallery
      sourceType: srcType,
      encodingType: Camera.EncodingType.JPEG,
      mediaType: Camera.MediaType.PICTURE,
      allowEdit: false,
      correctOrientation: true // Corrects Android orientation quirks
    }

    if (app.functions.isThisAndroid()) {
      // the original photo, untouched, so that the OCR reads small or distant plates, which compression blurs away;
      // the photo is then resized for the form and to be sent, see resizeImage
      // the OCR and the resizer both rotate the photo upright, as its EXIF orientation says
      Object.assign(options, { quality: 100, targetWidth: -1, targetHeight: -1, correctOrientation: false })
    }
    return options
  }

  function getOCRcarPlate (imageUri, success, error) {
    if (typeof textocr === 'undefined') {
      error('OCR not available')
      return
    }
    textocr.recText(imageUri, function ({ width, height, texts }) {
      // a plate may be read both as a line and as a block, the line comes first and has the tighter box
      const plates = []
      for (const box of texts) {
        const plate = findPlate(box.text)
        if (plate && !plates.some(p => p.plate === plate)) {
          plates.push({ plate, score: scorePlate(box, width, height) })
        }
      }
      if (plates.length) {
        success(plates.sort((a, b) => b.score - a.score))
      } else {
        error('plate not detected')
      }
    }, error)
  }

  // pairs of letters (L) or digits (D): AA-00-00, 00-00-AA, 00-AA-00 or AA-00-AA
  const PLATE_FORMATS = ['LDD', 'DDL', 'DLD', 'LDL']
  // characters the OCR often confuses
  const AS_DIGIT = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', A: '4', S: '5', G: '6', T: '7', B: '8' }
  const AS_LETTER = { 0: 'O', 1: 'I', 2: 'Z', 4: 'A', 5: 'S', 6: 'G', 8: 'B' }

  // ex: 'P AD 42 DG' or '17•BX-45' -> 'AD-42-DG' or '17-BX-45'; allows one character the OCR confused, ex: G for 6
  function findPlate (text) {
    const chars = text.toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (chars.length < 6 || chars.length > 8) {
      return null // a plate's line holds the plate and at most the country letter and a stray mark
    }

    let best = null
    for (let start = 0; start + 6 <= chars.length; start++) {
      for (const format of PLATE_FORMATS) {
        let plate = ''
        let fixes = 0
        for (let i = 0; i < 6 && fixes <= 1; i++) {
          const char = chars[start + i]
          const isDigit = format[Math.floor(i / 2)] === 'D'
          if (isDigit ? /[0-9]/.test(char) : /[A-Z]/.test(char)) {
            plate += char
          } else {
            plate += (isDigit ? AS_DIGIT : AS_LETTER)[char] || ''
            fixes++
          }
        }
        if (plate.length === 6 && fixes <= 1 && (!best || fixes < best.fixes)) {
          best = { plate: plate.match(/../g).join('-'), fixes }
        }
      }
    }
    return best && best.plate
  }

  // the plate aimed at is normally the biggest one and the closest to the centre of the photo
  function scorePlate ({ left, top, right, bottom }, width, height) {
    if (left === undefined) {
      return 0
    }
    const dx = (left + right) / 2 / width - 0.5
    const dy = (top + bottom) / 2 / height - 0.5
    const distance = Math.hypot(dx, dy) / Math.hypot(0.5, 0.5) // 0 at the centre, 1 at a corner
    return Math.sqrt((right - left) * (bottom - top) / (width * height)) * (1 - distance / 2)
  }

  // store arrays with Photo information
  function storePhotosArrays (arrayName) {
    switch (arrayName) {
      case 'photosUriOnFileSystem':
        window.localStorage.setItem(arrayName, JSON.stringify(photosUriOnFileSystem))
        break
      case 'photosAsBase64':
        window.localStorage.setItem(arrayName, JSON.stringify(photosAsBase64))
        break
      case 'photoWithGPS':
        window.localStorage.setItem(arrayName, JSON.stringify(photoWithGPS))
        break
      case 'photoCrops':
        window.localStorage.setItem('originalPhotosUri', JSON.stringify(originalPhotosUri))
        window.localStorage.setItem('photoCrops', JSON.stringify(photoCrops))
        break
      case 'ALL':
        window.localStorage.setItem('photosUriOnFileSystem', JSON.stringify(photosUriOnFileSystem))
        window.localStorage.setItem('photosAsBase64', JSON.stringify(photosAsBase64))
        window.localStorage.setItem('photoWithGPS', JSON.stringify(photoWithGPS))
        window.localStorage.setItem('originalPhotosUri', JSON.stringify(originalPhotosUri))
        window.localStorage.setItem('photoCrops', JSON.stringify(photoCrops))
        break
      default:
        throw Error('Invalid option ' + arrayName)
    }
  }

  function restorePhotosArrays () {
    photosUriOnFileSystem = JSON.parse(window.localStorage.getItem('photosUriOnFileSystem'))
    photosAsBase64 = JSON.parse(window.localStorage.getItem('photosAsBase64'))
    photoWithGPS = JSON.parse(window.localStorage.getItem('photoWithGPS'))
    originalPhotosUri = JSON.parse(window.localStorage.getItem('originalPhotosUri')) || []
    photoCrops = JSON.parse(window.localStorage.getItem('photoCrops')) || []
  }

  // tries to get date from file name
  // some smartphones set the name of the photo using the date and time
  function getDateFromFileName (fileURI) {
    console.log('getDateFromFileName', fileURI)

    // date yearmonthday
    let n = fileURI.search(/[2][0][0-9][0-9](1[0-2]|0[1-9])([0][1-9]|[1,2][0-9]|3[0,1])/)
    const year = fileURI.slice(n, n + 4)
    const month = fileURI.slice(n + 4, n + 6)
    const day = fileURI.slice(n + 6, n + 8)

    // hourminutes
    const newstring = fileURI.substring(0, n) + fileURI.substring(n + 8)
    n = newstring.search(/[0,1,2][0-9][0-5][0-9]/)
    const hour = newstring.slice(n, n + 2)
    const minute = newstring.slice(n + 2, n + 4)

    // checks if photo date (except hour and minutes) is valid
    if (!isValidDate(year, month, day)) {
      return false
    }

    // if valid create date object
    let photoDate = new Date(year, month - 1, day)

    // if hours and minutes are valid, get them also
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      photoDate = new Date(year, month - 1, day, hour, minute)
    }

    const today = new Date()
    // compare if photo date is earlier than today
    if (photoDate.getTime() >= today.getTime()) {
      return false
    }

    return photoDate
  }

  // checks if date is valid, ex: 30 of February is invalid
  function isValidDate (year, month, day) {
    // year, month and day may be strings, ex: from a file name
    const date = new Date(year, month - 1, day)
    return !isNaN(date) && (date.getMonth() + 1) === Number(month)
  }

  function removeImage (num) {
    photosUriOnFileSystem[num - 1] = ''
    photosAsBase64[num - 1] = ''
    photoWithGPS[num - 1] = ''
    originalPhotosUri[num - 1] = ''
    photoCrops[num - 1] = null
    storePhotosArrays('ALL')
    app.photoData.forget(num)
    app.vehicles.forget(num)
  }

  // tells whether the date and place on the form are the ones where the photo was taken
  function setPhotoSyncedWithForm (num, isSynced) {
    if (photoWithGPS[num - 1]) {
      photoWithGPS[num - 1] = isSynced ? 'synced' : 'unsynced'
      storePhotosArrays('photoWithGPS')
    }
  }

  function resizeImage (imageUri, callback) {
    app.file.resizeImage(imageUri, function (resizedImageUri, err) {
      if (err) {
        // could not resize image
        callback(imageUri, Error(err))
        return
      }
      // return resized image
      callback(resizedImageUri)
    })
  }

  function getOriginalPhotoUri (num) {
    return originalPhotosUri[num - 1] || null
  }

  function getPhotoCrop (num) {
    return photoCrops[num - 1] || null
  }

  // the photo num becomes the part crop of its original, see js/photoCropper.js: imageUri and dataUrl are the photo
  // to send, and ocrUri the same part in full resolution, where the plates are read again
  function setCroppedPhoto (num, { crop, imageUri, dataUrl, ocrUri }) {
    photosUriOnFileSystem[num - 1] = imageUri
    photosAsBase64[num - 1] = dataUrl
    photoCrops[num - 1] = crop
    storePhotosArrays('ALL')
    app.form.displayImage(dataUrl, num)

    // the plates cut out of the photo are no longer offered
    app.vehicles.forget(num)
    getOCRcarPlate(ocrUri, function (plates) {
      console.log('Matrículas detetadas na foto recortada: ' + plates.map(p => p.plate).join(', '))
      app.vehicles.addDetected(plates, num)
    }, function (err) {
      console.log('erro no OCR: ' + err)
    })
  }

  function getPhotosForEmailAttachment () {
    // removes empty values from photosAsBase64,
    // concatenating valid indexes, ex: [1, null, 2, null] will be [1, 2]
    return app.functions.cleanArray(photosAsBase64)
  }

  function getPhotosUriOnFileSystem () {
    return app.functions.cleanArray(photosUriOnFileSystem)
  }

  function getPhotosAsBase64 () {
    return app.functions.cleanArray(photosAsBase64)
  }

  function getPhotoWithGPS () {
    return app.functions.cleanArray(photoWithGPS)
  }

  /* === Public methods to be returned === */
  thisModule.getPhoto = getPhoto
  thisModule.onAppResumeAfterReboot = onAppResumeAfterReboot
  thisModule.removeImage = removeImage
  thisModule.setPhotoSyncedWithForm = setPhotoSyncedWithForm
  thisModule.getPhotosForEmailAttachment = getPhotosForEmailAttachment
  thisModule.getPhotosUriOnFileSystem = getPhotosUriOnFileSystem
  thisModule.getPhotosAsBase64 = getPhotosAsBase64
  thisModule.getPhotoWithGPS = getPhotoWithGPS
  thisModule.getOriginalPhotoUri = getOriginalPhotoUri
  thisModule.getPhotoCrop = getPhotoCrop
  thisModule.setCroppedPhoto = setCroppedPhoto

  return thisModule
})(app.photos || {})
