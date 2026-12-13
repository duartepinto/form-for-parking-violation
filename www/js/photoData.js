/* global app, $, L */

// Offers to use the date and place a gallery photo was taken, instead of the phone's current ones
app.photoData = (function (thisModule) {
  const MIN_DISTANCE_METERS = 100
  const MIN_TIME_DIFFERENCE_MS = 10 * 60 * 1000

  // the date and place of each photo that has them, by photo number, oldest first
  const photos = new Map()
  let current = null // the one offered: { imgNmbr, date, latitude, longitude, distance, inUse, closed }

  // each of date, latitude and longitude may be null
  function offer (imgNmbr, { date, latitude, longitude }) {
    date = date instanceof Date && !isNaN(date) ? date : null
    const hasLocation = latitude != null && longitude != null
    photos.delete(imgNmbr) // so that it becomes the newest
    if (!date && !hasLocation) {
      return
    }
    photos.set(imgNmbr, { date, latitude: hasLocation ? latitude : null, longitude: hasLocation ? longitude : null })

    if (tryToOffer(imgNmbr)) {
      render()
    }
  }

  // offers the date and place of the photo if they differ from the ones on the form
  function tryToOffer (imgNmbr) {
    const { date, latitude, longitude } = photos.get(imgNmbr)
    const hasLocation = latitude != null

    const form = app.localization.getCoordinates()
    const distance = hasLocation && form.latitude != null
      ? L.latLng(latitude, longitude).distanceTo([form.latitude, form.longitude])
      : null
    const dateDiffers = date && Math.abs(date - getFormDate()) > MIN_TIME_DIFFERENCE_MS
    const placeDiffers = hasLocation && !(distance <= MIN_DISTANCE_METERS)

    if (!dateDiffers && !placeDiffers) {
      if (hasLocation) {
        app.photos.setPhotoSyncedWithForm(imgNmbr, true)
      }
      return false
    }

    current = { imgNmbr, date, latitude, longitude, distance, inUse: false, closed: false }
    return true
  }

  // the photo was removed or replaced: the date and place of another photo, if any, are offered instead
  function forget (imgNmbr) {
    photos.delete(imgNmbr)
    if (!current || current.imgNmbr !== imgNmbr) {
      return
    }

    current = null
    const others = [...photos.keys()].reverse() // newest first
    others.find(tryToOffer)
    render()
  }

  function usePhotoData () {
    if (current.date) {
      setFormDate(current.date)
    }
    if (current.latitude != null) {
      app.localization.useCoordinates(current.latitude, current.longitude)
    }
    current.inUse = true
    app.photos.setPhotoSyncedWithForm(current.imgNmbr, current.latitude != null)
    render()
  }

  // the form went back to the current date and position: the photo's ones are offered again
  function stopUsing () {
    if (!current || !current.inUse) {
      return
    }
    current.inUse = false
    app.photos.setPhotoSyncedWithForm(current.imgNmbr, false)
    render()
  }

  function render () {
    // once closed, the notice is brought back with a button next to "Posição atual"
    $('#photo_data_show').toggleClass('d-none', !current || !current.closed)
    if (!current || current.closed) {
      $('#photo_data_notice').addClass('d-none')
      return
    }

    const what = current.date && current.latitude != null
      ? 'data e local'
      : current.date ? 'data' : 'local'

    // once in use, "Posição atual" goes back to the current date and position
    $('#photo_data_button').toggleClass('d-none', current.inUse)
    if (current.inUse) {
      $('#photo_data_text').text(`A usar ${what} da foto ${current.imgNmbr}.`)
    } else {
      // ex: "Foto 1: 20/11/2026, 09:15, a 280 km."
      const details = []
      if (current.date) {
        details.push(current.date.toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }))
      }
      if (current.latitude != null) {
        details.push(current.distance != null ? `a ${formatDistance(current.distance)}` : 'com localização')
      }
      $('#photo_data_text').text(`Foto ${current.imgNmbr}: ${details.join(', ')}.`)
      $('#photo_data_button').text(`Usar ${what} da foto`)
    }
    $('#photo_data_notice').removeClass('d-none')
  }

  $('#photo_data_button').on('click', usePhotoData)

  $('#photo_data_close').on('click', function () {
    current.closed = true
    render()
  })

  $('#photo_data_show').on('click', function () {
    current.closed = false
    render()
  })

  function getFormDate () {
    const date = app.functions.getFormDate() || new Date()
    const [hours, minutes] = ($('#time').val() || '00:00').split(':')
    date.setHours(Number(hours), Number(minutes), 0, 0)
    return date
  }

  function setFormDate (date) {
    app.functions.setFormDate(date)
    $('#time').val(app.functions.pad(date.getHours(), 2) + ':' + app.functions.pad(date.getMinutes(), 2))
    app.fieldStates.refresh()
  }

  function formatDistance (meters) {
    return meters < 1000 ? `${Math.round(meters)} m` : `${Math.round(meters / 1000)} km`
  }

  thisModule.offer = offer
  thisModule.forget = forget
  thisModule.stopUsing = stopUsing

  return thisModule
})(app.photoData || {})
