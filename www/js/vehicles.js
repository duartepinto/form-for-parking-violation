/* global app, $, CAR_LIST, CARROS_MATRICULAS_API */

// Plates detected on the photos, and make and model from the official vehicle database (CARROS_MATRICULAS_API)
app.vehicles = (function (thisModule) {
  // most prominent first, with the score on each photo relative to the best plate of that photo,
  // ex: [{ plate: 'AA-00-00', photos: { 1: 1, 2: 0.4 } }]
  const detected = []
  const lookups = {} // plate -> Promise of { make, model } or null
  const infos = {} // plate -> { make, model } or null, once looked up
  let formPlate = null // valid plate on the form, or the plate in free format
  let isFormPlateFree = false // in free format (foreign, old...): not looked up in the official database
  let plateAutoFilled = false
  let makeModelPlate = null // plate the make and model on the form belong to, see plateKey
  let isMakeModelOfficial = false // filled in from the official database, not by the user
  let isFillingOfficial = false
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

  // plate: valid plate on the form, or null; isFree: the plate is in free format, as typed
  function plateChanged (plate, isFree = false) {
    plateAutoFilled = false
    formPlate = plate
    isFormPlateFree = isFree
    resetMakeModelIfOtherVehicle(plate, isFree)
    renderChoices()
    app.fieldStates.refresh()

    if (plate && !isFree) {
      lookup(plate).then(info => {
        if (plate !== formPlate || isFormPlateFree) {
          return
        }
        if (info) {
          isFillingOfficial = true
          $('#carmake').val(info.make).trigger('input')
          $('#carmodel').val(info.model).trigger('input')
          isFillingOfficial = false
        }
        app.fieldStates.refresh()
      })
    }
  }

  // at once for another plate, or later for an incomplete one, so that retyping part of the plate keeps them.
  // A plate in free format is never complete, and is not looked up: only a make and model from the official
  // database, which belong to another vehicle, are reset, and the ones typed by the user are kept
  function resetMakeModelIfOtherVehicle (plate, isFree) {
    clearTimeout(makeModelResetTimer)
    if (!makeModelPlate || plateKey(plate) === makeModelPlate || (isFree && !isMakeModelOfficial)) {
      return
    }
    if (plate) {
      clearMakeModel()
    } else {
      makeModelResetTimer = setTimeout(clearMakeModel, MAKE_MODEL_RESET_DELAY_MS)
    }
  }

  // the same plate in both formats has the same key, ex: "AA–00–BB" and "aa 00 bb" are AA00BB
  function plateKey (plate) {
    return (plate || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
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

  // why the plate, make or model may be wrong, or null, see app.fieldStates
  // when the plate is not in the official database only the plate warns, and the make and model must be in CAR_LIST
  function getWarning (fieldId, value) {
    const official = getOfficialInfo()
    switch (fieldId) {
      case 'plate':
        if (app.form.isFreePlate()) {
          return 'Formato livre, não confirmada no registo oficial'
        }
        return formPlate && official === null ? 'Não confirmada no registo oficial' : null
      case 'carmake':
        if (official) {
          return isSameName(value, official.make) ? null : `Diferente do registo oficial: ${official.make}`
        }
        return findBrand(value) ? null : 'Marca desconhecida'
      case 'carmodel': {
        if (official) {
          return isSameName(value, official.model) ? null : `Diferente do registo oficial: ${official.model}`
        }
        // the model may be more detailed than the list, ex: "Corsa 1.2"
        const brand = findBrand($('#carmake').val())
        return brand && !brand.models.some(model => startsWithName(value, model))
          ? 'Modelo desconhecido para esta marca'
          : null
      }
    }
    return null
  }

  // the make and model of the plate on the form in the official database: undefined if not looked up, null if not
  // found. A plate in free format is not looked up, but may be one that was, ex: when changed to free format
  function getOfficialInfo () {
    if (!formPlate) {
      return undefined
    }
    if (!isFormPlateFree) {
      return infos[formPlate]
    }
    const plate = Object.keys(infos).find(plate => plateKey(plate) === plateKey(formPlate))
    return plate ? infos[plate] : undefined
  }

  // ex: "Mercedes" -> { brand: 'Mercedes-Benz', models: [...] }
  function findBrand (make) {
    if (typeof CAR_LIST === 'undefined' || !nameWords(make).length) {
      return undefined
    }
    return CAR_LIST.find(car => nameWords(car.brand).join(' ') === nameWords(make).join(' ')) ||
      CAR_LIST.find(car => isSameName(car.brand, make))
  }

  // ex: "Corsa" and "Corsa 1.2" match, "Golf" and "Golfo" do not; an empty name matches any
  function isSameName (a, b) {
    return !nameWords(a).length || !nameWords(b).length || startsWithName(a, b) || startsWithName(b, a)
  }

  function startsWithName (name, start) {
    const words = nameWords(name)
    const startWords = nameWords(start)
    return startWords.length > 0 && startWords.every((word, i) => word === words[i])
  }

  // ex: "Mercedes-Benz Classe A" -> ['mercedes', 'benz', 'classe', 'a']
  function nameWords (name) {
    return (name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  }

  $('#carmake, #carmodel').on('input change', function () {
    makeModelPlate = $('#carmake').val() || $('#carmodel').val() ? plateKey(formPlate) || null : null
    isMakeModelOfficial = isFillingOfficial
    app.fieldStates.refresh() // the model is checked against the make
  })

  thisModule.addDetected = addDetected
  thisModule.forget = forget
  thisModule.plateChanged = plateChanged
  thisModule.getWarning = getWarning

  return thisModule
})(app.vehicles || {})
