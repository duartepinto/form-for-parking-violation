/* global app, cordova, Blob, FileReader */

// Crops a photo of the report, opened from the photo viewer. It is cropped from the photo as taken, in full resolution,
// and not from the smaller copy that is sent, which is then replaced by the part kept, resized as the other photos.
// A corner or an edge of the box is dragged to resize it, and its inside to move it
app.photoCropper = (function (thisModule) {
  const MAX_SIDE = 1200 // of the photo sent, as the resized photos, see app.file.resizeImage
  const JPEG_QUALITY = 0.9
  const MAX_OCR_SIDE = 4000 // of the copy where the plates are read again, enough for distant plates
  const EDGE_REACH = 24 // a touch this close to an edge of the box, in pixels on screen, drags that edge
  const MIN_SIZE = 48 // of the box, in pixels on screen
  // room left beside the photo, as on Android a drag from the sides of the screen goes back, which closes the cropper
  const SIDE_MARGIN = 48
  const WHOLE = { x: 0, y: 0, width: 1, height: 1 }

  let modal, stage, frame, img, box, doneButton, resetButton
  let num = null // the photo slot being cropped
  let onDone = null
  let objectUrl = null
  let opening = 0 // tells apart each time it is opened, as the photo loads asynchronously
  let isBusy = false
  // the part kept, as fractions of the size of the photo
  let crop = WHOLE
  let drag = null

  function init () {
    modal = document.getElementById('photo_cropper')
    stage = document.getElementById('photo_cropper_stage')
    frame = stage.querySelector('.cropper-frame')
    img = frame.querySelector('img')
    box = frame.querySelector('.crop-box')
    doneButton = document.getElementById('photo_cropper_done')
    resetButton = document.getElementById('photo_cropper_reset')

    stage.addEventListener('pointerdown', onPointerDown)
    stage.addEventListener('pointermove', onPointerMove)
    stage.addEventListener('pointerup', onPointerUp)
    stage.addEventListener('pointercancel', onPointerUp)
    // the stage has no size while it is closed: the photo is fitted to the screen once it is open
    new window.ResizeObserver(layout).observe(stage)

    doneButton.addEventListener('click', save)
    resetButton.addEventListener('click', function () {
      crop = WHOLE
      drawBox()
    })
    modal.addEventListener('ionModalDidDismiss', unload)
  }

  // crops the photo of the slot num of the report; callback is called once it is cropped
  function open (photoNum, callback) {
    if (!modal) {
      init()
    }

    const uri = app.photos.getOriginalPhotoUri(photoNum)
    if (!uri) {
      app.dialogs.alert({ title: 'Erro', content: 'A foto original já não está disponível' })
      return
    }

    num = photoNum
    onDone = callback
    crop = app.photos.getPhotoCrop(photoNum) || WHOLE
    const thisOpening = ++opening
    stage.classList.remove('loaded')
    setBusy(true)
    modal.present()

    app.file.getFileContent(uri, 'arrayBuffer', function (err, buffer) {
      if (thisOpening !== opening) {
        return
      }
      if (err) {
        failToOpen(err)
        return
      }
      objectUrl = URL.createObjectURL(new Blob([buffer]))
      img.onload = function () {
        stage.classList.add('loaded')
        setBusy(false)
        layout()
      }
      img.onerror = failToOpen
      img.src = objectUrl
    })
  }

  function failToOpen (err) {
    console.error('Could not open the original photo', err)
    modal.dismiss()
    app.dialogs.alert({ title: 'Erro', content: 'Não foi possível abrir a foto original' })
  }

  // frees the photo, which may be big
  function unload () {
    opening++
    drag = null
    img.onload = img.onerror = null
    img.removeAttribute('src')
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl)
      objectUrl = null
    }
  }

  function setBusy (busy) {
    isBusy = busy
    stage.classList.toggle('busy', busy)
    doneButton.disabled = busy
    resetButton.disabled = busy
  }

  // sizes the photo to fit the screen, leaving room around it to reach the edges of the box
  function layout () {
    if (!img.naturalWidth || !stage.clientWidth) {
      return
    }
    const scale = Math.min(
      (stage.clientWidth - 2 * SIDE_MARGIN) / img.naturalWidth,
      (stage.clientHeight - 2 * EDGE_REACH) / img.naturalHeight
    )
    frame.style.width = img.naturalWidth * scale + 'px'
    frame.style.height = img.naturalHeight * scale + 'px'
    drawBox()
  }

  function drawBox () {
    box.style.left = crop.x * 100 + '%'
    box.style.top = crop.y * 100 + '%'
    box.style.width = crop.width * 100 + '%'
    box.style.height = crop.height * 100 + '%'
  }

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

  function onPointerDown (event) {
    if (drag || isBusy || !event.isPrimary) {
      return
    }
    const rect = frame.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const left = crop.x * rect.width
    const right = (crop.x + crop.width) * rect.width
    const top = crop.y * rect.height
    const bottom = (crop.y + crop.height) * rect.height

    const isBesideX = x > left - EDGE_REACH && x < right + EDGE_REACH
    const isBesideY = y > top - EDGE_REACH && y < bottom + EDGE_REACH
    // in a small box both edges are within reach: the closer one is taken
    const edges = {
      left: isBesideY && Math.abs(x - left) < EDGE_REACH && Math.abs(x - left) <= Math.abs(x - right),
      right: isBesideY && Math.abs(x - right) < EDGE_REACH && Math.abs(x - right) < Math.abs(x - left),
      top: isBesideX && Math.abs(y - top) < EDGE_REACH && Math.abs(y - top) <= Math.abs(y - bottom),
      bottom: isBesideX && Math.abs(y - bottom) < EDGE_REACH && Math.abs(y - bottom) < Math.abs(y - top)
    }
    const isOnEdge = Object.values(edges).some(Boolean)
    const isInside = x > left && x < right && y > top && y < bottom
    if (!isOnEdge && !isInside) {
      return
    }

    drag = {
      pointerId: event.pointerId,
      edges: isOnEdge ? edges : null,
      startX: event.clientX,
      startY: event.clientY,
      start: crop,
      width: rect.width,
      height: rect.height
    }
    stage.setPointerCapture(event.pointerId)
  }

  function onPointerMove (event) {
    if (!drag || event.pointerId !== drag.pointerId) {
      return
    }
    const dx = (event.clientX - drag.startX) / drag.width
    const dy = (event.clientY - drag.startY) / drag.height
    const start = drag.start
    let left = start.x
    let top = start.y
    let right = start.x + start.width
    let bottom = start.y + start.height

    if (!drag.edges) {
      const moveX = clamp(dx, -left, 1 - right)
      const moveY = clamp(dy, -top, 1 - bottom)
      left += moveX
      right += moveX
      top += moveY
      bottom += moveY
    } else {
      const minWidth = Math.min(1, MIN_SIZE / drag.width)
      const minHeight = Math.min(1, MIN_SIZE / drag.height)
      if (drag.edges.left) left = clamp(left + dx, 0, right - minWidth)
      if (drag.edges.right) right = clamp(right + dx, left + minWidth, 1)
      if (drag.edges.top) top = clamp(top + dy, 0, bottom - minHeight)
      if (drag.edges.bottom) bottom = clamp(bottom + dy, top + minHeight, 1)
    }

    crop = { x: left, y: top, width: right - left, height: bottom - top }
    drawBox()
  }

  function onPointerUp (event) {
    if (drag && event.pointerId === drag.pointerId) {
      drag = null
    }
  }

  function isSameCrop (a, b) {
    return ['x', 'y', 'width', 'height'].every(key => Math.abs(a[key] - b[key]) < 1e-4)
  }

  // the part of the photo source from (x, y), of size width x height, shrunk to fit in maxSide
  function drawPart (source, x, y, width, height, maxSide) {
    const scale = Math.min(1, maxSide / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    context.imageSmoothingQuality = 'high'
    context.drawImage(source, x, y, width, height, 0, 0, canvas.width, canvas.height)
    return canvas
  }

  function toJpeg (canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('Could not encode the cropped photo')), 'image/jpeg', JPEG_QUALITY)
    })
  }

  function toDataUrl (blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader()
      reader.onloadend = () => resolve(reader.result)
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  }

  function save () {
    if (isBusy) {
      return
    }
    const photoNum = num
    const previous = app.photos.getPhotoCrop(photoNum) || WHOLE
    if (isSameCrop(crop, previous)) {
      modal.dismiss()
      return
    }
    setBusy(true)

    const keptCrop = isSameCrop(crop, WHOLE) ? null : crop
    // the photo's size is the one shown, upright as its EXIF orientation says, which the canvas follows too
    const x = Math.round(crop.x * img.naturalWidth)
    const y = Math.round(crop.y * img.naturalHeight)
    const width = Math.max(1, Math.round(crop.width * img.naturalWidth))
    const height = Math.max(1, Math.round(crop.height * img.naturalHeight))
    const ocrCanvas = drawPart(img, x, y, width, height, MAX_OCR_SIDE)
    const photoCanvas = drawPart(ocrCanvas, 0, 0, ocrCanvas.width, ocrCanvas.height, MAX_SIDE)

    const dir = cordova.file.cacheDirectory
    Promise.all([toJpeg(photoCanvas), toJpeg(ocrCanvas)])
      .then(([photoBlob, ocrBlob]) => Promise.all([
        app.file.writeFile(dir, `cropped_photo_${photoNum}.jpg`, photoBlob),
        app.file.writeFile(dir, `cropped_photo_${photoNum}_ocr.jpg`, ocrBlob),
        toDataUrl(photoBlob)
      ]))
      .then(function ([imageUri, ocrUri, dataUrl]) {
        app.photos.setCroppedPhoto(photoNum, { crop: keptCrop, imageUri, dataUrl, ocrUri })
        const callback = onDone
        setBusy(false)
        modal.dismiss()
        if (callback) {
          callback()
        }
      })
      .catch(function (err) {
        console.error(err)
        setBusy(false)
        app.dialogs.alert({ title: 'Erro', content: 'Não foi possível recortar a foto' })
      })
      .finally(function () {
        // frees the memory of the canvases at once
        ocrCanvas.width = ocrCanvas.height = photoCanvas.width = photoCanvas.height = 0
      })
  }

  /* === Public methods to be returned === */
  thisModule.open = open

  return thisModule
})(app.photoCropper || {})
