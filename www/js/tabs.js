/* eslint camelcase: off */

/* global app, cordova, $ */

// Bottom tabs (Denunciar, Histórico, Mapa, Perfil), the info pages opened from Perfil, and external links
app.tabs = (function (thisModule) {
  function init () {
    // populates urls
    $('a.aderir_url').attr('href', app.main.urls.Chave_Movel_Digital.aderir)
    $('a.a_minha_area_url').attr('href', app.main.urls.Chave_Movel_Digital.a_minha_area)
    $('a.assinar_pdf_url').attr('href', app.main.urls.Chave_Movel_Digital.assinar_pdf)

    if (app.functions.isThisAndroid()) {
      $('a.app_CMD_url').attr('href', app.main.urls.Chave_Movel_Digital.appAndroid)
      $('a.app_save_PDF').attr('href', app.main.urls.androidApps.shareToFileSystem)
    } else if (app.functions.isThis_iOS()) {
      $('a.app_CMD_url').attr('href', app.main.urls.Chave_Movel_Digital.app_iOS)
      removeLink('a.app_save_PDF')
    } else {
      removeLink('a.app_CMD_url')
      removeLink('a.app_save_PDF')
    }

    // opens http links with system browser
    $('a[href]').on('click', function (event) {
      const href = $(this).attr('href')
      if (href.startsWith('https://') || href.startsWith('http://')) {
        event.preventDefault()

        cordova.InAppBrowser.open(href, '_system')
      }
    })

    $('#tabs').on('ionTabsDidChange', function (event) {
      const tab = event.originalEvent.detail.tab
      if (tab === 'historic') {
        app.historic.updateHistoric()
      } else if (tab === 'map') {
        app.map.tryToShowMap($('#map_view_select').val())
      }
    })

    $('ion-modal .modal-close').on('click', function () {
      this.closest('ion-modal').dismiss()
    })

    initBackButton()

    // on Android the app shrinks when the keyboard opens: meanwhile the tab bar and the form's button are hidden,
    // leaving room for the field being filled in
    let fullHeight = window.innerHeight
    window.addEventListener('resize', function () {
      fullHeight = Math.max(fullHeight, window.innerHeight)
      document.body.classList.toggle('keyboard-open', window.innerHeight < fullHeight - 150)
    })
  }

  // Android's back button closes the sheet or dialog open, or goes back to the form from the other tabs, and from
  // the form leaves the APP as usual. Ionic listens to it for its sheets and dialogs, which stops Cordova from leaving
  // the APP, so Ionic is only given the button when it has something to do with it
  function initBackButton () {
    if (!navigator.app || !navigator.app.overrideBackbutton) {
      return // only Android has a back button
    }

    let openOverlays = 0
    let isOnForm = true
    const update = () => navigator.app.overrideBackbutton(openOverlays > 0 || !isOnForm)

    ;['ionModalWillPresent', 'ionAlertWillPresent', 'ionActionSheetWillPresent'].forEach(function (name) {
      document.addEventListener(name, function () {
        openOverlays++
        update()
      })
    })
    ;['ionModalDidDismiss', 'ionAlertDidDismiss', 'ionActionSheetDidDismiss'].forEach(function (name) {
      document.addEventListener(name, function () {
        openOverlays = Math.max(0, openOverlays - 1)
        update()
      })
    })
    document.getElementById('tabs').addEventListener('ionTabsDidChange', function (event) {
      isOnForm = event.detail.tab === 'report'
      update()
    })

    // Ionic first closes the sheet or dialog open, which has a higher priority
    document.addEventListener('ionBackButton', function (event) {
      event.detail.register(0, function () {
        select('report')
      })
    })

    update()
  }

  // links in the Perfil tab are each in their own item
  function removeLink (selector) {
    $(selector).each(function () {
      const $item = $(this).closest('ion-item')
      ;($item.length ? $item : $(this)).remove()
    })
  }

  function select (tab) {
    document.getElementById('tabs').select(tab)
  }

  /* === Public methods to be returned === */
  thisModule.init = init
  thisModule.select = select

  return thisModule
})(app.tabs || {})
