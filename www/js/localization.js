// LOCALIZATION/GPS/Contacts
// OSM stands for Open Street Maps

/* global app, $, L */

app.localization = (function (thisModule) {
  let Latitude, Longitude

  // "Posição atual" button, and pulling down the form
  function useCurrentDateAndPosition () {
    app.functions.updateDateAndTime()
    getGeolocation()
    app.photoData.stopUsing()
  }

  $('#getCurrentAddresBtn').on('click', useCurrentDateAndPosition)

  /* Geo location functions */
  // so that a late answer from the GPS does not replace a newer location, ex: from a photo
  let locationRequestId = 0

  function getGeolocation () {
    const requestId = ++locationRequestId
    app.form.startSpinner()

    // detect if has Internet AND if the GoogleMaps API is loaded
    if (navigator.onLine) {
      GPSLoadingOnFields(true) // truns on loading icon on the fields
      const options = { timeout: 30000, enableHighAccuracy: true }
      const ifLatest = callback => arg => requestId === locationRequestId && callback(arg)
      navigator.geolocation.getCurrentPosition(ifLatest(setCoordinates), ifLatest(PositionError), options)
    } else {
      console.error('Device Navigator not online')
      app.form.stopSpinner()
      PositionError()
    }
  }

  function setCoordinates (position) {
    const latitude = position.coords.latitude
    Latitude = latitude
    const longitude = position.coords.longitude
    Longitude = longitude
    console.log('latitude, longitude: ', latitude, longitude)
    getAddressFromGPS(latitude, longitude) // Pass the latitude and longitude to get address.
  }

  function useCoordinates (latitude, longitude) {
    ++locationRequestId
    app.form.startSpinner()
    GPSLoadingOnFields(true)
    setCoordinates({ coords: { latitude, longitude } })
  }

  // an address typed by the user has no coordinates, needed for the map of complaints: they are looked up from it,
  // leaving the fields as typed. Coordinates from the position or from a photo are kept
  let geocodedAddress = null
  function geocodeTypedAddress () {
    const street = $('#street').val().trim()
    const municipality = $('#municipality').val().trim()
    const address = [$('#street_number').val().trim(), street, $('#locality').val().trim(), municipality].join('|')
    if (Latitude != null || !street || !municipality || address === geocodedAddress || !navigator.onLine) {
      return
    }
    geocodedAddress = address
    const requestId = locationRequestId

    $.ajax({
      url: app.main.urls.geoApi.nominatimSearch,
      data: {
        street: [$('#street_number').val().trim(), street].filter(Boolean).join(' '),
        city: municipality,
        country: 'Portugal',
        format: 'json',
        limit: 1
      },
      dataType: 'json',
      crossDomain: true
    }).then(function (results) {
      // a position or a photo may have been used meanwhile
      if (requestId !== locationRequestId || Latitude != null || !results || !results.length) {
        return
      }
      Latitude = Number(results[0].lat)
      Longitude = Number(results[0].lon)
      console.log('typed address at', Latitude, Longitude)
    }, function (err) {
      console.error('Could not find the typed address', err)
      geocodedAddress = null
    })
  }

  // to be used from outside of this module
  function getCoordinates () {
    const coordinates = {
      latitude: Latitude,
      longitude: Longitude
    }
    return coordinates
  }

  // error is undefined when the failure did not come from navigator.geolocation (ex: device offline)
  function PositionError (error) {
    if (error) {
      console.error(`code: ${error.code}; message: ${error.message}`)
    }
    app.form.stopSpinner()

    app.dialogs.alert({
      title: 'Erro na obtenção do local da ocorrência!',
      content: 'Confirme se tem o GPS ligado e autorizado, e se tem acesso à Internet. Caso contrário pode introduzir manualmente a Localidade, Concelho, Local (rua, travessa, etc.) e número de porta da ocorrência.'
    })
    GPSLoadingOnFields(false)
  }

  /* Get address by coordinates */
  thisModule.AUTHORITIES = [] // array of possible authorities applicable for that area

  function getAddressFromGPS (latitude, longitude) {
    const requestId = locationRequestId
    // makes two parallel async GET requests
    Promise.allSettled([
      $.ajax({
        url: app.main.urls.geoApi.nominatimReverse,
        data: {
          lat: latitude,
          lon: longitude,
          format: 'json',
          namedetails: 1,
          layer: 'address', // the nearest address rather than shop or other place, more often with a house number
          'accept-language': 'pt'
        },
        dataType: 'json',
        type: 'GET',
        async: true,
        crossDomain: true
      }),
      $.ajax({
        url: app.main.urls.geoApi.ptApi + `/gps/${latitude},${longitude}/base`,
        dataType: 'json',
        type: 'GET',
        async: true,
        crossDomain: true
      })
    ]).then(function (res) {
      if (requestId !== locationRequestId) {
        return // a newer location was requested meanwhile
      }
      // from app.main.urls.geoApi.nominatimReverse
      if (res[0].status !== 'fulfilled') {
        console.error(app.main.urls.geoApi.nominatimReverse + ' returns empty')
        GPSLoadingOnFields(false)
        PositionError()
      } else {
        const placeFromOSM = res[0].value
        const addressFromOSM = placeFromOSM.address
        // a house number far from the location would be wrong
        if (L.latLng(latitude, longitude).distanceTo([placeFromOSM.lat, placeFromOSM.lon]) > HOUSE_NUMBER_MAX_DISTANCE_M) {
          delete addressFromOSM.house_number
        }
        let addressFromGeoPtApi
        // from app.main.urls.geoApi.ptApi
        if (res[1].status !== 'fulfilled') {
          // this happens when user is not in Portugal
          console.warn(app.main.urls.geoApi.ptApi + ' returns empty')
        } else {
          addressFromGeoPtApi = res[1].value
        }

        console.log('getLocale: ', addressFromOSM, addressFromGeoPtApi)
        getAuthoritiesFromAddress(addressFromOSM, addressFromGeoPtApi)
      }
    }).finally(() => {
      if (requestId === locationRequestId) {
        app.form.stopSpinner()
      }
    })
  }

  const HOUSE_NUMBER_MAX_DISTANCE_M = 60

  function getAuthoritiesFromAddress (addressFromOSM, addressFromGeoPtApi) {
    thisModule.AUTHORITIES = []

    // array of possible names for the locale, for example ["Lisboa", "Odivelas"]
    // to be used for searching possible corresponding authorities
    let geoNames = []

    if (addressFromGeoPtApi) {
      if (addressFromGeoPtApi.freguesia) {
        geoNames.push(addressFromGeoPtApi.freguesia)
      }
      if (addressFromGeoPtApi.concelho) {
        geoNames.push(addressFromGeoPtApi.concelho)
      }
      if (addressFromGeoPtApi.distrito) {
        geoNames.push(addressFromGeoPtApi.distrito)
      }
    }

    if (addressFromOSM) {
      // nome da rua/avenida/praça/etc.; cleared when missing, not to keep the one of a previous location
      const street = ['road', 'pedestrian', 'square', 'footway', 'place']
        .map(key => addressFromOSM[key]).find(Boolean)
      $('#street').val(street || '')
      $('#street_number').val(addressFromOSM.house_number || '')

      // get relevant address details to find police authority
      // see: https://nominatim.org/release-docs/latest/api/Output/#addressdetails
      const relevantAddressDetails = [
        'state_district', 'county',
        'municipality', 'city', 'town', 'village',
        'city_district', 'district', 'borough', 'suburb', 'subdivision'
      ]

      for (let i = 0; i < relevantAddressDetails.length; i++) {
        if (addressFromOSM[relevantAddressDetails[i]]) {
          geoNames.push(addressFromOSM[relevantAddressDetails[i]])
        }
      }

      // from the Postal Code got from Open Street Maps
      // tries to get locality using the offline file (see file contacts.js)
      let localityFromFile, municipalityFromFile
      if (addressFromOSM.postcode) {
        const dataFromFile = getDataFromPostalCode(addressFromOSM.postcode)

        localityFromFile = dataFromFile.locality
        console.log('locality from File is ' + localityFromFile)
        if (localityFromFile) {
          geoNames.push(localityFromFile)
        }

        municipalityFromFile = dataFromFile.municipality
        console.log('municipality from File is ' + municipalityFromFile)
        if (municipalityFromFile) {
          geoNames.push(municipalityFromFile)
        }
      }

      // #municipality makes reference to municipality (concelho)
      if (addressFromGeoPtApi && addressFromGeoPtApi.concelho) {
        if (addressFromGeoPtApi.freguesia) {
          $('#locality').val(addressFromGeoPtApi.freguesia)
        } else {
          $('#locality').val(addressFromGeoPtApi.concelho)
        }
        $('#municipality').val(addressFromGeoPtApi.concelho)
      } else if (addressFromOSM.municipality) {
        $('#locality').val(addressFromOSM.municipality)
        $('#municipality').val(addressFromOSM.municipality)
      } else if (municipalityFromFile) {
        if (localityFromFile) {
          $('#locality').val(localityFromFile)
        } else {
          $('#locality').val(municipalityFromFile)
        }
        $('#municipality').val(municipalityFromFile)
      } else {
        // not to keep the ones of a previous location, ex: of a photo
        $('#locality').val('')
        $('#municipality').val('')
      }
    }

    if ($('#locality').val()) {
      geoNames.push($('#locality').val())
    }
    if ($('#municipality').val()) {
      geoNames.push($('#municipality').val())
    }

    geoNames = app.functions.cleanArray(geoNames) // removes empty strings
    console.log('geoNames :', geoNames)
    // to check JS apply, see https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Function/apply
    thisModule.AUTHORITIES.push.apply(thisModule.AUTHORITIES, app.contactsFunctions.getPMcontacts(geoNames))
    thisModule.AUTHORITIES.push.apply(thisModule.AUTHORITIES, app.contactsFunctions.getGNRcontacts(geoNames))
    thisModule.AUTHORITIES.push.apply(thisModule.AUTHORITIES, app.contactsFunctions.getPSPcontacts(geoNames))

    const PSPGeral = {
      authority: 'Polícia',
      authorityShort: 'Polícia de Segurança Pública',
      nome: 'Geral',
      contacto: 'contacto@psp.pt'
    }
    const GNRGeral = {
      authority: 'Guarda Nacional Republicana',
      authorityShort: 'GNR',
      nome: 'Comando Geral',
      contacto: 'gnr@gnr.pt'
    }
    thisModule.AUTHORITIES.push(PSPGeral)
    thisModule.AUTHORITIES.push(GNRGeral)

    console.log('AUTHORITIES :', thisModule.AUTHORITIES)
    populateAuthoritySelect(thisModule.AUTHORITIES)

    GPSLoadingOnFields(false)
  }

  function populateAuthoritySelect (arrayAuthorities) {
    $('#authority').empty() // empty select options
    arrayAuthorities.forEach(function (value, index) {
      $('#authority').append(
        `<option label="${value.authorityShort + ' - ' + value.nome}" value="${index}">` +
          `${value.authorityShort + ' - ' + value.nome}` +
        '</option>'
      )
      if (app.functions.isThis_iOS()) {
        $('#authority').append('<optgroup label=""></optgroup>')
      }
    })
    $('#authority').trigger('change') // see js/fieldStates.js
  }

  // GPS/Google Postal Code -> Localities.postalCode -> Localities.municipality ->  Municipalities.code -> Municipalities.name -> PM_Contacts.nome
  function getDataFromPostalCode (postalCode) {
    let toReturn

    postalCode = postalCode.substring(0, 4) // gets first 4 characters
    if (postalCode.length !== 4) {
      toReturn = {
        locality: '',
        municipality: ''
      }
      return toReturn
    }

    console.log('getDataFromPostalCode: ' + postalCode, typeof postalCode)

    let key, locality, municipality, municipalityCode

    for (key in app.contacts.Localities) {
      if (app.contacts.Localities[key].postalCode === postalCode) {
        locality = app.contacts.Localities[key].locality
        municipalityCode = app.contacts.Localities[key].municipality
        break
      }
    }

    for (key in app.contacts.Municipalities) {
      if (app.contacts.Municipalities[key].code === municipalityCode) {
        municipality = app.contacts.Municipalities[key].name
        break
      }
    }

    toReturn = {
      locality: (locality || '').trim(),
      municipality: (municipality || '').trim()
    }
    return toReturn
  }

  // removes the loading gif from input fields
  function GPSLoadingOnFields (bool) {
    if (bool) {
      $('#municipality').addClass('loading')
      $('#locality').addClass('loading')
      $('#street').addClass('loading')
      $('#street_number').addClass('loading')
    } else {
      $('#street').removeClass('loading')
      $('#street').trigger('input')
      $('#street_number').removeClass('loading')
      $('#street_number').trigger('input')
      $('#locality').removeClass('loading')
      $('#locality').trigger('input')
      $('#municipality').removeClass('loading')
      $('#municipality').trigger('input')
    }
  }

  /* === Public methods to be returned === */
  thisModule.geocodeTypedAddress = geocodeTypedAddress
  thisModule.getGeolocation = getGeolocation
  thisModule.useCurrentDateAndPosition = useCurrentDateAndPosition
  thisModule.setCoordinates = setCoordinates
  thisModule.useCoordinates = useCoordinates
  thisModule.getCoordinates = getCoordinates
  thisModule.getAuthoritiesFromAddress = getAuthoritiesFromAddress

  return thisModule
})(app.localization || {})
