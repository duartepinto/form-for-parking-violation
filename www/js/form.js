/* eslint camelcase: off */
/* eslint prefer-regex-literals: off */

/* global app, $, CAR_LIST, DEBUG */

app.form = (function (thisModule) {
  // JSON data from file js/json/municipalities.json
  let listOfMunicipalities = []

  function init () {
    if (app.functions.isThis_iOS()) {
      $('#plate').removeClass('mandatory')
      $('#plateDiv, #free_plate_item').remove()
    } else {
      $('#plate').on('input', plateOnInput)
    }

    // preload prepositions of municípios: "de", "do" or "da" for each municipality
    app.file.getFileContent(app.file.getAppFileUrl('json/municipalities.json'), 'text', function (err, res) {
      if (err) {
        console.error(err)
      } else {
        listOfMunicipalities = JSON.parse(res)
      }
    })

    initPullToRefresh()
  }

  /* ********************************************************************** */
  /* ******************* FORM FIELDS FETCHING FUNCTIONS ******************* */
  // get carplate
  function getCarPlate () {
    if (app.functions.isThis_iOS()) {
      return ''
    }

    let plate_str = $('#plate').val()
    plate_str = plate_str.toUpperCase() // force place upcase
    plate_str = plate_str.replace(/\u2013|\u2014/g, '-') // it replaces all &ndash; (–) and &mdash; (—) symbols with simple dashes (-)

    return plate_str
  }

  function getCarMake () {
    return $('#carmake').val()
  }

  function getCarModel () {
    return $('#carmodel').val()
  }

  function getDateYYYY_MM_DD () {
    // returns format YYYY-MM-DD
    return $('#date').val()
  }

  function getTimeHH_MM () {
    return $('#time').val()
  }

  // returns one of ["de", "da", "do"] according to the municipality,
  // ex: "do" Porto, "de" Lisboa, "da" Guarda
  function getPrepositionOfMunicipality (municipality) {
    if (!municipality || typeof municipality !== 'string') {
      return ''
    }
    const municipality_ = municipality.toLowerCase().trim()
    for (const i of listOfMunicipalities) {
      if (i.municipio.toLowerCase().trim() === municipality_) {
        return i.prep
      }
    }
    return ''
  }

  function getFullAddress () {
    const local = getStreetName() // rua, praceta, largo, travessa, etc.
    const streetNumber = getStreetNumber()
    const locality = getLocality() // freguesia, bairro, etc.
    const municipality = getMunicipality()
    const prepositionOfMunicipality = getPrepositionOfMunicipality(municipality) // "de", "da" or "do"

    const streetNumberString = streetNumber ? ` n. ${streetNumber}` : ''
    const localityString = locality ? `${locality}, ` : ''
    const municipalityString = prepositionOfMunicipality ? `município ${prepositionOfMunicipality} ` : ''

    return `${local}${streetNumberString}, ${localityString}${municipalityString}${municipality}`
  }

  function getMunicipality () {
    return $('#municipality').val() || ''
  }

  function getLocality () {
    return $('#locality').val() || ''
  }

  function getStreetName () {
    return $('#street').val() || ''
  }

  function getStreetNumber () {
    return $('#street_number').val() || ''
  }

  function getAuthority () {
    return $('#authority option:selected').text() || ''
  }

  /* ********************************************************************** */
  /* ******************* IS FORM CORRECTLY FILLED  ************************ */
  // returns true if all the fields and inputs in the form are filled in and ready to write the message
  function isMessageReady () {
    if (DEBUG) {
      return true
    }

    // the mandatory fields left empty, those of the form and those of Perfil
    const missing = { form: [], profile: [] }

    // loops through mandatory fields
    $('.mandatory').each(function () {
      const val = $(this).val()
      // a multiple select, ex: the penalties, has an array
      if (String(Array.isArray(val) ? val.join() : val ?? '').trim() === '') {
        console.log('Error on #' + $(this).attr('id'))
        missing[$(this).closest('#personal_data').length ? 'profile' : 'form'].push($(this).attr('name'))
      }
    })

    if (missing.form.length || missing.profile.length) {
      app.fieldStates.showMissing()
      showMissingFields(missing)
      return false
    }

    // detects if the tipo de ocorrência is correctly filled in
    if ($('#penalties').val().length === 0) {
      app.dialogs.alert({
        title: 'Erro na Base Legal',
        content: 'Insira pelo menos um tipo de ocorrência'
      })
      return false
    } else if ($('#penalties').val().length > 4) {
      app.dialogs.alert({
        title: 'Erro na Base Legal',
        content: 'Insira no máximo 4 tipos de ocorrência'
      })
      return false
    }

    // detects if the name is correctly filled in
    const Name = $('#name').val()
    if (!app.personalInfo.isFullNameOK(Name)) {
      app.dialogs.alert({
        title: 'Nome incompleto',
        content: 'Insira o nome completo, em Perfil.',
        buttons: [{ text: 'OK', role: 'cancel' }, goToProfileButton]
      })
      return false
    }

    /* if (!app.personalInfo.isPostalCodeOK()) {
      app.dialogs.alert({
        title: 'Erro no Código Postal!',
        content: 'Insira o Código Postal no formato XXXX-XXX'
      })
      return false
    } */

    // detects if the Portuguese car plate is correctly filled
    if (!app.functions.isThis_iOS() && !isFreePlate() && !isCarPlateOK() && !DEBUG) {
      app.dialogs.alert({
        title: 'Erro na matrícula!',
        content: 'A matrícula que introduziu não é válida'
      })
      return false
    }

    // from here the inputs are correctly written

    if (app.photos.getPhotosUriOnFileSystem().length === 0) {
      app.dialogs.alert({
        title: 'Erro nas fotos!',
        content: 'Adicione pelo menos uma foto do veículo em causa'
      })
      return false
    }

    return true
  }

  // the personal data is in Perfil, which the user may not have visited yet
  const goToProfileButton = {
    text: 'Ir para Perfil',
    onClick: function () {
      document.getElementById('review_modal').dismiss()
      app.tabs.select('profile')
    }
  }

  // lists the mandatory fields left empty, those of Perfil apart, with a button to go there
  function showMissingFields ({ form, profile }) {
    const list = (fields) => fields.map(field => '- ' + field).join('<br>')
    let content = list(form)
    if (profile.length) {
      content += (form.length ? '<br><br>' : '') + '<b>Em Perfil:</b><br>' + list(profile)
    }
    app.dialogs.alert({
      title: form.length + profile.length === 1 ? 'Falta preencher um campo' : 'Faltam preencher alguns campos',
      content,
      buttons: profile.length ? [{ text: 'OK', role: 'cancel' }, goToProfileButton] : undefined
    })
  }

  /* ************** GENERAL FORM HANDLERS ******************* */
  // removes leading and trailing spaces on every text field "on focus out"
  $('input[type=text]').on('focusout', function () {
    const text = $(this).val()
      .trim()
      .replace(/\s\s+/g, ' ') // removes consecutive spaces in-between
    $(this).val(text)
  })

  /* *************************************************************************** */
  /* ********************* MAIN FORM HANDLERS ********************************** */

  /* ********************************************************************** */
  /* *********************** IMAGES/PHOTOS ******************************** */
  // buttons "Add Photo"
  $('#addImg_1, #addImg_2, #addImg_3, #addImg_4').on('click', function () {
    // get id, for example #remImg_2
    const id = $(this).attr('id')
    console.log('photo id: ' + id)
    // gets the number of the element, by obtaining the last character of the id
    const num = parseInt(id[id.length - 1])

    // once it has a photo, the button covers it and shows it in full screen
    if (this.closest('.img-container').classList.contains('has-photo')) {
      app.photoViewer.open(num)
      return
    }

    const callback = function (imgNmbr) {
      console.log(`Photo ${imgNmbr} added`)
    }

    app.dialogs.choose({
      title: `Foto ${num}`,
      options: [
        { text: 'Tirar foto', onClick: () => { app.photos.getPhoto(num, 'camera', callback) } },
        { text: 'Escolher da galeria', onClick: () => { app.photos.getPhoto(num, 'library', callback) } }
      ]
    })
  })

  // buttons "Remove Image"
  $('#remImg_1, #remImg_2, #remImg_3, #remImg_4').on('click', function () {
    // get id, for example #remImg_2
    const id = $(this).attr('id')
    // gets the number of the element, by obtaining the last character of the id
    const num = parseInt(id[id.length - 1])

    const imgId = 'myImg_' + num.toString()
    const imgElem = document.getElementById(imgId)
    imgElem.src = ''
    imgElem.parentNode.classList.remove('has-photo')
    $('#addImg_' + num).attr('aria-label', `Adicionar foto ${num}`)

    app.photos.removeImage(num)

    updateImgContainers()
  })

  function displayImage (imgUri, imgNmbr) {
    const imgId = 'myImg_' + imgNmbr.toString()
    const imgElem = document.getElementById(imgId)
    // shows the image, with the button to remove it, the button to add a photo now replaces it
    imgElem.src = imgUri
    imgElem.parentNode.classList.add('has-photo')
    $('#addImg_' + imgNmbr).attr('aria-label', `Ver foto ${imgNmbr}`)
    // show also parent div
    const parentNode = imgElem.parentNode
    parentNode.style.display = 'block'

    updateImgContainers()
  }

  // function to add the [+] button on the next empty container
  function updateImgContainers () {
    const numberOfContainers = $('#image_selector .img-container').length
    // button to add photo for the next empty container
    let hasShownButton = false
    for (let i = 0; i < numberOfContainers; i++) {
      const $this = $('#image_selector .img-container').eq(i)
      if (!$this.find('img').attr('src')) {
        if (!hasShownButton) {
          console.log('show image container ' + (i + 1).toString())
          $this.show()
          hasShownButton = true
        } else {
          console.log('hide image container ' + (i + 1).toString())
          $this.hide()
        }
      } else {
        $this.show()
      }
    }
  }

  /* ********************************************************************** */
  /* *********************** VEHICLE PLATE ******************************** */
  $('#free_plate').on('ionChange', function () {
    if (this.checked) {
      setAnyPlateFormat()
    } else {
      setPortuguesePlateInput()
    }
    $('#plate').trigger('input') // the plate is checked in its new format
  })

  function isFreePlate () {
    const toggle = document.getElementById('free_plate')
    return Boolean(toggle && toggle.checked)
  }

  // matrícula estrangeira, matrículas da GNR, etc.
  function setAnyPlateFormat () {
    $('#plate').off('input', plateOnInput)
    $('#plate').on('input', freePlateOnInput)
    $('#plate').attr('placeholder', '')
    $('#plate').removeClass('mandatory')
    $('#plate').attr('maxlength', '')
  }

  function setPortuguesePlateInput () {
    $('#plate').off('input', freePlateOnInput)
    $('#plate').on('input', plateOnInput)
    $('#plate').attr('placeholder', 'XX\u2013XX\u2013XX')
    $('#plate').addClass('mandatory')
    $('#plate').attr('maxlength', '8')
  }

  // XX–XX–XX, with a dash only between two pairs so that it can be deleted
  function plateOnInput () {
    const value = this.value
    const caret = this.selectionStart
    const charsBeforeCaret = Math.min(6, value.slice(0, caret).replace(/[^a-zA-Z0-9]/g, '').length)

    const chars = value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
    const formatted = (chars.match(/.{1,2}/g) || []).join('\u2013')
    if (formatted !== value) {
      this.value = formatted
      const newCaret = charsBeforeCaret + Math.max(0, Math.floor((charsBeforeCaret - 1) / 2))
      this.setSelectionRange(newCaret, newCaret)
    }

    app.vehicles.plateChanged(isCarPlateOK() ? this.value.replace(/\u2013/g, '-') : null)
  }

  // detects if the car plate is correctly filled in
  function freePlateOnInput () {
    app.vehicles.plateChanged(this.value.trim() || null, true)
  }

  function isCarPlateOK () {
    const plateArray = $('#plate').val().split(/[-–—]/)
    return isArrayAValidPlate(plateArray)
  }

  // check if array is valid, p.e. ['AA','99','DD']
  function isArrayAValidPlate (arrayPlate) {
    const plateString = arrayPlate.join('-')
    // four valid plate types: AA-00-00, 00-00-AA, 00-AA-00, AA-00-AA
    // see: https://pt.stackoverflow.com/a/431398/101186
    const expr = RegExp(/(([A-Z]{2}-[0-9]{2}-[0-9]{2})|([0-9]{2}-[0-9]{2}-[A-Z]{2})|([0-9]{2}-[A-Z]{2}-[0-9]{2})|([A-Z]{2}-[0-9]{2}-[A-Z]{2}))$/)

    return expr.test(plateString)
  }

  /* ********************************************************************** */
  /* ******************** CAR MAKE AND MODEL ****************************** */
  // Car Make and Car Model dealing with input
  // Car List and Models are got from www/js/res/car-list.js
  (function () {
    let prevValueCarmake = ''
    $('#carmake').on('input', function () {
      $(this).val(function (index, value) {
        if (!prevValueCarmake) {
          prevValueCarmake = value
        } else if (value.length < prevValueCarmake.length) { // backspace key
          prevValueCarmake = value
          return value
        }

        let brand
        for (let found = false, i = 0; i < CAR_LIST.length; i++) {
          // if 'value' is on the begining of the 'brand'
          if (CAR_LIST[i].brand.indexOf(value) === 0) {
            if (found) {
              prevValueCarmake = value
              return value
            }
            brand = CAR_LIST[i].brand
            found = true
          }
        }
        // just found one
        const strToReturn = prevValueCarmake = brand || value
        return strToReturn
      })
    })

    let prevValueCarmodel = ''
    $('#carmodel').on('input', function () {
      $(this).val(function (index, value) {
        if (!prevValueCarmodel) {
          prevValueCarmodel = value
        } else if (value.length < prevValueCarmodel.length) { // backspace key
          prevValueCarmodel = value
          return value
        }

        let i; let models = []
        let found = false

        // is the brand on #carmake valid?
        for (i = 0; i < CAR_LIST.length; i++) {
          if (CAR_LIST[i].brand.toLowerCase().trim() === $('#carmake').val().toLowerCase().trim()) {
            models = CAR_LIST[i].models
            found = true
            break
          }
        }

        if (!found) {
          prevValueCarmodel = value
          return value
        }

        // finding carmodel
        // user input may be "As" which matches "Astra", "Astra cabrio" or "Astra caravan"
        // therefore gets common string, it should return "Astra"
        const foundModels = []
        for (i = 0; i < models.length; i++) {
          // if 'value' is on the begining of the 'model'
          if (models[i].indexOf(value) === 0) {
            foundModels.push(models[i])
          }
        }
        if (foundModels.length === 0) {
          prevValueCarmodel = value
          return value
        } else {
          // longest common starting substring in the array models
          // with ["Astra", "Astra cabrio", "Astra caravan"] returns "Astra"
          const A = foundModels.concat().sort()

          const a1 = A[0]; const a2 = A[A.length - 1]; const L = a1.length; i = 0
          while (i < L && a1.charAt(i) === a2.charAt(i)) i++

          const strToReturn = prevValueCarmodel = a1.substring(0, i)
          return strToReturn
        }
      })
    })
  }())

  /* ********************************************************************** */
  /* ********************* LOCAL OF OCCURRENCE **************************** */
  $('#locality, #municipality').on('focusout', function () {
    app.localization.getAuthoritiesFromAddress()
  })

  $('#street, #street_number, #locality, #municipality').on('focusout', function () {
    app.localization.geocodeTypedAddress()
  })

  /* Pull to refresh: pulling down from the top of the form updates its date, time and place */
  function initPullToRefresh () {
    $('#form_refresher').on('ionRefresh', function (event) {
      app.localization.useCurrentDateAndPosition()
      event.target.complete()
    })
  }

  /* spinner */
  function startSpinner () {
    $('#getCurrentAddresBtn').prop('disabled', true).addClass('spinning')
  }
  function stopSpinner () {
    $('#getCurrentAddresBtn').prop('disabled', false).removeClass('spinning')
  }

  thisModule.init = init
  /* === Public methods to be returned === */
  /* === Form field fetching functions === */
  thisModule.getCarPlate = getCarPlate
  thisModule.getCarMake = getCarMake
  thisModule.getCarModel = getCarModel
  thisModule.getDateYYYY_MM_DD = getDateYYYY_MM_DD
  thisModule.getTimeHH_MM = getTimeHH_MM
  thisModule.getPrepositionOfMunicipality = getPrepositionOfMunicipality
  thisModule.getFullAddress = getFullAddress
  thisModule.getMunicipality = getMunicipality
  thisModule.getLocality = getLocality
  thisModule.getStreetName = getStreetName
  thisModule.getStreetNumber = getStreetNumber
  thisModule.getAuthority = getAuthority
  /* ======================================== */
  thisModule.isMessageReady = isMessageReady
  thisModule.setPortuguesePlateInput = setPortuguesePlateInput
  thisModule.isArrayAValidPlate = isArrayAValidPlate
  thisModule.isCarPlateOK = isCarPlateOK
  thisModule.isFreePlate = isFreePlate
  /* ======================================== */
  thisModule.startSpinner = startSpinner
  thisModule.stopSpinner = stopSpinner
  thisModule.displayImage = displayImage

  return thisModule
})(app.form || {})
