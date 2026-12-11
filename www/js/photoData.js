/* global app, $, L */

// Offers to use the date and place a gallery photo was taken, instead of the phone's current ones
app.photoData = (function (thisModule) {
  const MIN_DISTANCE_METERS = 100
  const MIN_TIME_DIFFERENCE_MS = 10 * 60 * 1000

  let current = null // { imgNmbr, date, latitude, longitude, distance, inUse }

  // each of date, latitude and longitude may be null
  function offer (imgNmbr, { date, latitude, longitude }) {
    date = date instanceof Date && !isNaN(date) ? date : null
    const hasLocation = latitude != null && longitude != null
    if (!date && !hasLocation) {
      return
    }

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
      return
    }

    current = { imgNmbr, date, latitude, longitude, distance, inUse: false }
    render()
  }

  function forget (imgNmbr) {
    if (current && current.imgNmbr === imgNmbr) {
      current = null
      render()
    }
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

  function useDeviceData () {
    app.functions.updateDateAndTime()
    if (current.latitude != null) {
      app.localization.getGeolocation()
    }
    current.inUse = false
    app.photos.setPhotoSyncedWithForm(current.imgNmbr, false)
    render()
  }

  function render () {
    if (!current) {
      $('#photo_data_notice').addClass('d-none')
      return
    }

    const what = current.date && current.latitude != null
      ? 'data e local'
      : current.date ? 'data' : 'local'

    if (current.inUse) {
      $('#photo_data_text').text(`A usar ${what} da foto ${current.imgNmbr}.`)
      $('#photo_data_button').text('Repor')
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

  $('#photo_data_button').on('click', function () {
    if (current.inUse) {
      useDeviceData()
    } else {
      usePhotoData()
    }
  })

  $('#photo_data_close').on('click', function () {
    current = null
    render()
  })

  function getFormDate () {
    const date = $('#date').datepicker('getDate') || new Date()
    const [hours, minutes] = ($('#time').val() || '00:00').split(':')
    date.setHours(Number(hours), Number(minutes), 0, 0)
    return date
  }

  function setFormDate (date) {
    $('#date').datepicker('setDate', date).css('border-color', '')
    $('#time').val(app.functions.pad(date.getHours(), 2) + ':' + app.functions.pad(date.getMinutes(), 2))
      .css('border-color', '')
  }

  function formatDistance (meters) {
    return meters < 1000 ? `${Math.round(meters)} m` : `${Math.round(meters / 1000)} km`
  }

  thisModule.offer = offer
  thisModule.forget = forget

  return thisModule
})(app.photoData || {})
