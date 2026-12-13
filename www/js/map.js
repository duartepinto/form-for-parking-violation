/***********************************************************************/
/* When the user clicks on the Map section on the left panel, the user
   should see a map of all complaints previously submitted by all users
   These complaints are anonymously stored in the database             */

/* eslint camelcase: off */
/* eslint no-prototype-builtins: off */
/* global app, device, $, performance, L, DEBUG */

app.map = (function (thisModule) {
  const requestHistoricUrl = app.main.urls.databaseServer.requestHistoric
  const requestImageUrl = app.main.urls.databaseServer.requestImage

  let map
  let markersGroups // groups of markers, by type of occurence
  let allDbEntries // all entries fetched from database
  let isMapInitiated = false
  let isLoading = false // the entries of the map are being fetched

  function init () {
    // populate select box to select map view, i.e, filter ocurrences/drops in the map
    markersGroups = {
      all: { select: 'Todas as ocorrências' },
      mine: { select: 'Apenas as minhas denúncias' }
    }

    // populates yet with type of penalties: faixa_bus, baixa_bus, etc.
    const penalties = app.penalties.getPenalties()
    for (const key in penalties) {
      if (penalties.hasOwnProperty(key)) {
        markersGroups[key] = {}
        markersGroups[key].select = penalties[key].select
      }
    }

    // to get all entries to show on the map, it does it in the init in the background
    // after opening the app for faster processing when user clicks on map section
    loadEntries()

    // populates select box
    for (const key in markersGroups) {
      if (markersGroups.hasOwnProperty(key)) {
        $('#map_view_select').append(`<option value="${key}">${markersGroups[key].select}</option>`)
      }
    }

    $('#map_view_select').on('change', function () {
      tryToShowMap(this.value)
    })

    $('#map_retry').on('click', function () {
      tryToShowMap($('#map_view_select').val())
    })
  }

  // fetches the entries of the map and creates it, or shows that it could not, ex: the APP is offline
  function loadEntries () {
    isLoading = true
    updateState()
    const tLoadMapInit = performance.now() // to measure performance
    getAllEntries((err) => {
      if (err) {
        isLoading = false
        updateState()
        return
      }
      processMapMarkers()
      initializeMap(() => {
        isMapInitiated = true
        isLoading = false
        updateState()
        console.log('Processing map took ' + Math.round(performance.now() - tLoadMapInit) + ' milliseconds')
      })
    })
  }

  function updateState () {
    $('#map_loading').toggleClass('d-none', isMapInitiated || !isLoading)
    $('#map_offline').toggleClass('d-none', isMapInitiated || isLoading)
  }

  // does not show map until the DB entries are loaded
  function tryToShowMap (selectOption) {
    if (isMapInitiated) {
      showMap(selectOption)
      return
    }
    if (!isLoading) {
      loadEntries() // tries again, ex: the APP was offline
    }
    // waits for the entries, as long as they are being fetched
    setTimeout(() => {
      if (isMapInitiated) {
        showMap(selectOption)
      } else if (isLoading) {
        tryToShowMap(selectOption)
      }
    }, 500)
  }

  // selectOption can be: 'all', 'mine' or the respective legal basis ('passeios', 'na_passadeira', etc.)
  function showMap (selectOption) {
    // clears all layers from previous selections
    for (const key in markersGroups) {
      if (
        markersGroups.hasOwnProperty(key) &&
        markersGroups[key].markerClusterGroup &&
        markersGroups[key].markerClusterGroup.getLayers().length
      ) {
        map.removeLayer(markersGroups[key].markerClusterGroup)
      }
    }

    if (
      markersGroups[selectOption] &&
      markersGroups[selectOption].markerClusterGroup.getLayers().length
    ) {
      map.addLayer(markersGroups[selectOption].markerClusterGroup)
    }
  }

  function initializeMap (callback) {
    // get coordinates for the map center
    const currentLocation = app.localization.getCoordinates() // current position of user
    let latitude, longitude
    if (currentLocation.latitude && currentLocation.longitude && !DEBUG) {
      latitude = currentLocation.latitude
      longitude = currentLocation.longitude
    } else {
      // coordinates of Lisbon
      latitude = 38.736946
      longitude = -9.142685
    }

    const mapOptions = {
      center: [latitude, longitude],
      zoom: 8,
      minZoom: 6,
      maxZoom: 19, // also needed by the clusters of markers
      maxBounds: L.latLngBounds(L.latLng(43.882057, -11.030141), L.latLng(35.942436, -4.104133)), // Portugal
      zoomControl: false,
      attributionControl: true, // attribution is required by the OpenStreetMap tile usage policy
      closePopupOnClick: false
    }

    map = L.map('map', mapOptions)

    // the map is created while its tab is hidden, with no size, so it is resized when its tab shows
    new window.ResizeObserver(() => map.invalidateSize()).observe(map.getContainer())

    map.attributionControl.setPrefix(false)

    map.on('popupopen', function (e) {
      $('img.photo-in-popup').on('load', function () {
        e.popup.update()
      })
    })

    createBaseLayer().then(function (layer) {
      layer.addTo(map)
      // when map is loaded
      map.whenReady(function () {
        map.invalidateSize()
        callback()
      })
    })
  }

  // the map's look: CARTO's Positron style, drawn by MapLibre GL, which is free and needs no key
  const MAP_STYLE = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json'

  // MapLibre is big, so it is only loaded when the map is created, in the background, not when the APP starts.
  // Without WebGL, or if it cannot be loaded, the map shows OpenStreetMap's own tiles instead
  function createBaseLayer () {
    if (!isWebGLSupported()) {
      return Promise.resolve(getOpenStreetMapLayer())
    }
    return Promise.all([
      loadFile('link', 'css/res/maplibre-gl.css'),
      loadFile('script', 'js/res/maplibre-gl.js')
        .then(() => loadFile('script', 'js/res/leaflet-maplibre-gl.js'))
    ]).then(() => L.maplibreGL({
      style: MAP_STYLE,
      // required by both the OpenStreetMap and CARTO terms
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO'
    })).catch(err => {
      console.error('Could not load MapLibre', err)
      return getOpenStreetMapLayer()
    })
  }

  function getOpenStreetMapLayer () {
    return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      minZoom: 6,
      attribution: '&copy; OpenStreetMap contributors' // required by the OpenStreetMap tile usage policy
    })
  }

  function isWebGLSupported () {
    try {
      const canvas = document.createElement('canvas')
      return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'))
    } catch (err) {
      return false
    }
  }

  // adds a script or a stylesheet to the page, resolving once it is loaded
  function loadFile (tag, url) {
    return new Promise((resolve, reject) => {
      const el = document.createElement(tag)
      if (tag === 'link') {
        el.rel = 'stylesheet'
        el.href = url
      } else {
        el.src = url
      }
      el.onload = resolve
      el.onerror = () => reject(Error('Could not load ' + url))
      document.head.appendChild(el)
    })
  }

  function getAllEntries (callback) {
    // because there's parameter uuid, it gets all entries with PROD=1
    $.ajax({
      url: requestHistoricUrl,
      type: 'GET',
      crossDomain: true,
      timeout: 15000, // ms, after which the user is offered to try again
      headers: app.dbServerLink.getAjaxHttpHeaderKeys(),
      success: function (data) {
        if (data && data.length) {
          console.log('Data for map obtained from database with success. Returned: ', data)
          allDbEntries = data
          callback()
        } else {
          const errMessage = 'There was an error getting the data, data fetched but is empty'
          console.error(errMessage)
          callback(Error(errMessage))
        }
      },
      error: function (err) {
        console.error('There was an error getting all the entries', err)
        callback(Error(err))
      }
    })
  }

  function processMapMarkers () {
    // create an array for each type of occurence
    for (const key in markersGroups) {
      if (markersGroups.hasOwnProperty(key)) {
        markersGroups[key].markerClusterGroup = L.markerClusterGroup(
          { disableClusteringAtZoom: 16, spiderfyOnMaxZoom: false }
        )
      }
    }

    app.file.getFileContent(app.file.getAppFileUrl('img/map_icon.png'), 'dataURL', (err, res) => {
      if (err) {
        console.error('Error fetching map_icon', err)
      }

      // Sort markers and infowindows to the map
      const isCurrentUserAnAdmin = app.functions.isCurrentUserAnAdmin()
      const dbEntriesLength = allDbEntries.length
      const mapIcon = L.icon({
        iconUrl: res,
        iconSize: [50, 50],
        iconAnchor: [25, 50]
      })

      for (let i = 0; i < dbEntriesLength; i++) {
        const el = allDbEntries[i]

        const marker = L.marker(
          [el.data_coord_latit, el.data_coord_long],
          { icon: mapIcon }
        )

        let htmlInfoContent =
          '<div style="width:200px">' +
            `<b>Veículo</b>: ${el.carro_marca} ${el.carro_modelo} <span style="white-space: nowrap;">[${el.carro_matricula}]</span><br>` +
            `<b>Local</b>: ${app.dbServerLink.getFullAddressFromDbElement(el)}<br>` +
            `<b>Data</b>: ${(new Date(el.data_data)).toLocaleDateString('pt-PT')} às ${el.data_hora.slice(0, 5)}<br>` +
            `<b>Infração</b>: ${app.penalties.getData(el.base_legal, 'shortDescription')}<br>` +
            `<b>Autoridade</b>: ${el.autoridade}<br><br>`

        for (let photoIndex = 1; photoIndex <= 4; photoIndex++) {
          if (el['foto' + photoIndex]) {
            const photoUrl = requestImageUrl + '/' + el['foto' + photoIndex]
            htmlInfoContent += `<img class="photo-in-popup" width="200px" src="${photoUrl}">`
          }
        }

        htmlInfoContent += '</div>'

        // an admin is able to mark an entry in the db as deleted
        if (isCurrentUserAnAdmin) {
          htmlInfoContent += '<hr><b>Opções de administrador</b><br><br>' +
            `<button type="button" class="btn btn-primary btn-sm m-1" onclick="app.map.setEntryInDbAsDeletedByAdmin('${encodeURIComponent(JSON.stringify(el))}')"><i class="fa-solid fa-trash"></i></button><br><br>`
        }

        const popup = L.popup({ closeOnClick: false, autoClose: false, autoPan: true, maxHeight: 400 })
          .setContent(htmlInfoContent)

        marker.bindPopup(popup)

        // several legal violations, may be applicable for the same occurrence
        // ex: "ciclovia;travessia_ciclovia"
        const penalties = el.base_legal.split(';')
        penalties.forEach(penalty => {
          if (markersGroups[penalty]) {
            markersGroups[penalty].markerClusterGroup.addLayer(marker)
          }
        })

        if (el.uuid === device.uuid) {
          markersGroups.mine.markerClusterGroup.addLayer(marker)
        }
        markersGroups.all.markerClusterGroup.addLayer(marker)
      }
    })
  }

  function setEntryInDbAsDeletedByAdmin (dbElement) {
    dbElement = JSON.parse(decodeURIComponent(dbElement))

    if (app.functions.isCurrentUserAnAdmin()) {
      app.dbServerLink.setEntryInDbAsDeleted(dbElement, 'admin', (err) => {
        if (!err) {
          app.dialogs.alert({ content: 'Entrada marcada como apagada' })
        } else {
          app.dialogs.alert({ title: 'Erro', content: 'Erro a tentar marcar entrada como apagada<br><br>' + JSON.stringify(err, {}, 2) })
        }
      })
    }
  }

  thisModule.init = init
  thisModule.tryToShowMap = tryToShowMap
  thisModule.setEntryInDbAsDeletedByAdmin = setEntryInDbAsDeletedByAdmin

  return thisModule
})(app.map || {})
