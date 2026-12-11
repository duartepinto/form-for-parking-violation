/* global app, $, CARROS_MATRICULAS_API */

// Plates detected on the photos, and make and model from the official vehicle database (CARROS_MATRICULAS_API)
app.vehicles = (function (thisModule) {
  // most prominent first, with the score on each photo relative to the best plate of that photo,
  // ex: [{ plate: 'AA-00-00', photos: { 1: 1, 2: 0.4 } }]
  const detected = []
  const lookups = {} // plate -> Promise of { make, model } or null
  const infos = {} // plate -> { make, model } or null, once looked up
  let formPlate = null // valid plate on the form
  let plateAutoFilled = false
  let makeModelPlate = null // plate the make and model on the form belong to
  let makeModelResetTimer = null
  const MAKE_MODEL_RESET_DELAY_MS = 5000

  // plates: found on photo imgNmbr, best first, ex: [{ plate: 'AA-00-00', score: 0.12 }]
  function addDetected (plates, imgNmbr) {
    const bestScore = plates[0].score
    for (const { plate, score } of plates) {
      let vehicle = detected.find(v => v.plate === plate)
      if (!vehicle) {
        vehicle = { plate, photos: {} }
        detected.push(vehicle)
        lookup(plate).then(renderChoices)
      }
      vehicle.photos[imgNmbr] = bestScore > 0 ? score / bestScore : 1
    }
    rank()

    // never replaces a plate typed or chosen by the user
    if ((plateAutoFilled || !$('#plate').val()) && detected[0].plate !== formPlate) {
      select(detected[0].plate)
    }
    renderChoices()
  }

  function rank () {
    const weight = vehicle => Object.values(vehicle.photos).reduce((sum, w) => sum + w, 0)
    detected.sort((a, b) => weight(b) - weight(a))
  }

  function forget (imgNmbr) {
    for (let i = detected.length - 1; i >= 0; i--) {
      delete detected[i].photos[imgNmbr]
      if (!Object.keys(detected[i].photos).length) {
        detected.splice(i, 1)
      }
    }
    rank()
    renderChoices()
  }

  function select (plate, byUser) {
    $('#plate').val(plate.replace(/-/g, '–')).trigger('input') // calls plateChanged
    plateAutoFilled = !byUser
    renderChoices()
  }

  // plate: valid plate on the form, or null
  function plateChanged (plate) {
    plateAutoFilled = false
    formPlate = plate
    resetMakeModelIfOtherVehicle(plate)
    checkMismatch()
    renderChoices()

    if (plate) {
      lookup(plate).then(info => {
        if (plate !== formPlate) {
          return
        }
        if (info) {
          $('#carmake').val(info.make).trigger('input')
          $('#carmodel').val(info.model).trigger('input')
        }
        checkMismatch()
      })
    }
  }

  // at once for another plate, or later for an incomplete one, so that retyping part of the plate keeps them
  function resetMakeModelIfOtherVehicle (plate) {
    clearTimeout(makeModelResetTimer)
    if (!makeModelPlate || plate === makeModelPlate) {
      return
    }
    if (plate) {
      clearMakeModel()
    } else {
      makeModelResetTimer = setTimeout(clearMakeModel, MAKE_MODEL_RESET_DELAY_MS)
    }
  }

  function clearMakeModel () {
    $('#carmake').val('').trigger('input')
    $('#carmodel').val('').trigger('input')
  }

  function lookup (plate) {
    lookups[plate] = lookups[plate] || requestVehicleInfo(plate).then(info => (infos[plate] = info))
    return lookups[plate]
  }

  function requestVehicleInfo (plate) {
    // defined in credentials.js, which is not available in every build
    if (typeof CARROS_MATRICULAS_API === 'undefined' || !CARROS_MATRICULAS_API) {
      return Promise.resolve(null)
    }

    return Promise.resolve($.ajax({
      url: CARROS_MATRICULAS_API.serverUrl + plate,
      dataType: 'json',
      headers: { 'x-api-key': CARROS_MATRICULAS_API['x-api-key'] }
    })).then(carInfo => carInfo && !carInfo.error && carInfo.manufacturer
      ? { make: carInfo.manufacturer, model: carInfo.model || '' }
      : null
    ).catch(() => {
      console.error('error requesting car make/model of ' + plate)
      return null
    })
  }

  // shown when there is more than one plate, or when the plate on the form is not the detected one
  function renderChoices () {
    const $choices = $('#vehicle_choices')
    if (!detected.length || (detected.length === 1 && detected[0].plate === formPlate)) {
      $choices.addClass('d-none')
      return
    }

    const $list = $('#vehicle_choices_list').empty()
    for (const { plate } of detected) {
      const info = infos[plate]
      const $button = $('<button type="button" class="btn btn-sm me-1 mb-1">')
        .addClass(plate === formPlate ? 'btn-primary' : 'btn-outline-secondary')
        .attr('aria-pressed', plate === formPlate)
        .text(plate.replace(/-/g, '–'))
        .on('click', () => select(plate, true))
      if (info) {
        $button.append($('<span class="opacity-75">').text(` · ${info.make} ${info.model}`.trimEnd()))
      }
      $list.append($button)
    }
    $choices.removeClass('d-none')
  }

  function checkMismatch () {
    const official = formPlate && infos[formPlate]
    const make = $('#carmake').val()
    const model = $('#carmodel').val()
    if (!official || (!make && !model) ||
        (isSameName(make, official.make) && isSameName(model, official.model))) {
      $('#vehicle_mismatch').addClass('d-none')
      return
    }
    $('#vehicle_mismatch_text').text(`Registo oficial: ${official.make} ${official.model}.`.replace(' .', '.'))
    $('#vehicle_mismatch').removeClass('d-none')
  }

  // ignoring case, accents and spaces, and when one contains the other, ex: "Corsa" and "Corsa 1.2"
  function isSameName (a, b) {
    const normalize = s => (s || '').normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
    const na = normalize(a)
    const nb = normalize(b)
    return !na || !nb || na.includes(nb) || nb.includes(na)
  }

  $('#carmake, #carmodel').on('input change', function () {
    makeModelPlate = $('#carmake').val() || $('#carmodel').val() ? formPlate : null
    checkMismatch()
  })

  $('#vehicle_mismatch_use').on('click', function () {
    const official = infos[formPlate]
    $('#carmake').val(official.make).trigger('input')
    $('#carmodel').val(official.model).trigger('input')
  })

  thisModule.addDetected = addDetected
  thisModule.forget = forget
  thisModule.plateChanged = plateChanged

  return thisModule
})(app.vehicles || {})
