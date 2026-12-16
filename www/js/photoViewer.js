/* global app, $ */

// Full screen view of the photos of the report, opened by tapping a photo, to check them in detail before sending,
// in the same quality as they are sent: swipe between photos, pinch or double tap to zoom, drag to move a zoomed photo.
// A photo is cropped from here, see js/photoCropper.js.
// It also shows the photos of a past report, from the History, which cannot be removed
app.photoViewer = (function (thisModule) {
  const MAX_ZOOM = 5
  const DOUBLE_TAP_ZOOM = 2.5
  const DOUBLE_TAP_MS = 300

  let modal, slides, title
  let urls = null // the photos shown, when they are not the ones of the report being made
  let indexToShow = null // the photo to show once the viewer is on screen
  let pinch = null // the pinch being made: its slide, and the distance between the fingers and the zoom when it started
  let lastTap = { time: 0, x: 0, y: 0 }

  function init () {
    modal = document.getElementById('photo_viewer')
    slides = document.getElementById('photo_viewer_slides')
    title = document.getElementById('photo_viewer_title')

    slides.addEventListener('scroll', updateTitle, { passive: true })
    slides.addEventListener('touchstart', onTouchStart, { passive: true })
    slides.addEventListener('touchmove', onTouchMove, { passive: false })
    slides.addEventListener('touchend', onTouchEnd, { passive: true })
    slides.addEventListener('click', onClick)
    // the viewer has no size while it is closed: the photos are fitted to the screen once it is open
    new window.ResizeObserver(onResize).observe(slides)

    document.getElementById('photo_viewer_remove').addEventListener('click', removeShownPhoto)
    document.getElementById('photo_viewer_crop').addEventListener('click', cropShownPhoto)
  }

  // the numbers of the photo slots that have a photo, for example [1, 3]
  function getPhotoNumbers () {
    return [1, 2, 3, 4].filter(num => document.getElementById('myImg_' + num).getAttribute('src'))
  }

  // opens the viewer showing the photo of the slot num of the report being made
  function open (num) {
    if (!modal) {
      init()
    }

    urls = null
    indexToShow = Math.max(0, build().indexOf(num))
    present()
  }

  // opens the viewer showing the photo urls[index], ex: of a past report
  function openUrls (photoUrls, index = 0) {
    if (!modal) {
      init()
    }

    urls = photoUrls
    build()
    indexToShow = index
    present()
  }

  function present () {
    document.getElementById('photo_viewer_remove').classList.toggle('d-none', Boolean(urls))
    document.getElementById('photo_viewer_crop').classList.toggle('d-none', Boolean(urls))
    modal.present()
  }

  function onResize () {
    if (!slides.clientWidth) {
      return
    }
    if (indexToShow !== null) {
      slides.scrollLeft = indexToShow * slides.clientWidth
      indexToShow = null
    }
    slides.querySelectorAll('.viewer-slide').forEach(fitPhoto)
    updateTitle()
  }

  // returns the numbers of the photo slots shown, when they are the ones of the report being made
  function build () {
    const numbers = urls ? urls.map((url, i) => i + 1) : getPhotoNumbers()
    slides.replaceChildren(...numbers.map((num, i) => {
      const slide = document.createElement('div')
      slide.className = 'viewer-slide'
      slide.dataset.num = num

      const img = document.createElement('img')
      img.alt = 'Foto ' + num
      img.src = urls ? urls[i] : document.getElementById('myImg_' + num).getAttribute('src')
      img.addEventListener('load', () => fitPhoto(slide))

      slide.appendChild(img)
      return slide
    }))
    return numbers
  }

  function getShownIndex () {
    return Math.round(slides.scrollLeft / slides.clientWidth) || 0
  }

  function updateTitle () {
    const count = slides.children.length
    title.textContent = count > 1 ? `Foto ${getShownIndex() + 1} de ${count}` : 'Foto'
  }

  // sizes the photo to fit the screen, without zoom
  function fitPhoto (slide) {
    const img = slide.firstElementChild
    if (!img.naturalWidth || !slide.clientWidth) {
      return
    }
    const scale = Math.min(slide.clientWidth / img.naturalWidth, slide.clientHeight / img.naturalHeight)
    slide.dataset.fitWidth = img.naturalWidth * scale
    slide.dataset.fitHeight = img.naturalHeight * scale
    setZoom(slide, 1)
  }

  // zooms the photo, keeping still the point of the photo at (x, y), in pixels from the slide's top left corner
  function setZoom (slide, zoom, x = slide.clientWidth / 2, y = slide.clientHeight / 2) {
    const img = slide.firstElementChild
    zoom = Math.min(MAX_ZOOM, Math.max(1, zoom))

    const slideRect = slide.getBoundingClientRect()
    const before = img.getBoundingClientRect()
    // where the point is in the photo, from 0 to 1
    const fractionX = before.width ? (slideRect.left + x - before.left) / before.width : 0.5
    const fractionY = before.height ? (slideRect.top + y - before.top) / before.height : 0.5

    img.style.width = slide.dataset.fitWidth * zoom + 'px'
    img.style.height = slide.dataset.fitHeight * zoom + 'px'
    slide.dataset.zoom = zoom
    slide.classList.toggle('zoomed', zoom > 1)

    const after = img.getBoundingClientRect()
    slide.scrollLeft += after.left + fractionX * after.width - (slideRect.left + x)
    slide.scrollTop += after.top + fractionY * after.height - (slideRect.top + y)
  }

  function getZoom (slide) {
    return Number(slide.dataset.zoom) || 1
  }

  // position of a touch, or of the middle of two touches, in pixels from the slide's top left corner
  function getPoint (slide, touches) {
    const rect = slide.getBoundingClientRect()
    const list = Array.from(touches)
    return {
      x: list.reduce((sum, touch) => sum + touch.clientX, 0) / list.length - rect.left,
      y: list.reduce((sum, touch) => sum + touch.clientY, 0) / list.length - rect.top
    }
  }

  function getDistance (touches) {
    return Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)
  }

  function onTouchStart (event) {
    const slide = event.target.closest('.viewer-slide')
    if (slide && event.touches.length === 2) {
      pinch = { slide, distance: getDistance(event.touches), zoom: getZoom(slide) }
    }
  }

  function onTouchMove (event) {
    if (!pinch || event.touches.length !== 2) {
      return
    }
    if (event.cancelable) {
      event.preventDefault()
    }
    const point = getPoint(pinch.slide, event.touches)
    setZoom(pinch.slide, pinch.zoom * getDistance(event.touches) / pinch.distance, point.x, point.y)
  }

  function onTouchEnd (event) {
    if (event.touches.length < 2) {
      pinch = null
    }
  }

  // a double tap zooms in on the point tapped, or back out
  function onClick (event) {
    const slide = event.target.closest('.viewer-slide')
    if (!slide) {
      return
    }
    const now = Date.now()
    const isDoubleTap = now - lastTap.time < DOUBLE_TAP_MS &&
      Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 40
    lastTap = isDoubleTap ? { time: 0, x: 0, y: 0 } : { time: now, x: event.clientX, y: event.clientY }

    if (isDoubleTap) {
      const rect = slide.getBoundingClientRect()
      setZoom(slide, getZoom(slide) > 1 ? 1 : DOUBLE_TAP_ZOOM, event.clientX - rect.left, event.clientY - rect.top)
    }
  }

  function removeShownPhoto () {
    const index = getShownIndex()
    const slide = slides.children[index]
    if (!slide) {
      return
    }
    $('#remImg_' + slide.dataset.num).trigger('click')

    if (getPhotoNumbers().length === 0) {
      modal.dismiss()
    } else {
      build()
      slides.scrollLeft = Math.min(index, slides.children.length - 1) * slides.clientWidth
      updateTitle()
    }
  }

  function cropShownPhoto () {
    const index = getShownIndex()
    const slide = slides.children[index]
    if (!slide) {
      return
    }
    app.photoCropper.open(Number(slide.dataset.num), function () {
      build()
      slides.scrollLeft = index * slides.clientWidth
      updateTitle()
    })
  }

  /* === Public methods to be returned === */
  thisModule.open = open
  thisModule.openUrls = openUrls

  return thisModule
})(app.photoViewer || {})
