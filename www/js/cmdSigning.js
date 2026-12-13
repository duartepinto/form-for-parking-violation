/* eslint camelcase: off */

/* global app, $, cordova */

// Signing the complaint PDF with the Chave Móvel Digital (CMD). The user chooses between:
// - signing it with the help of the APP: the official signing website opens inside the APP,
//   the APP goes through the steps that don't need the user (see cmdSigningPage.js), and the
//   signed PDF comes back to the APP, which attaches it to the email;
// - signing it on their own: the original flow, on the system browser (see authentication.js).
app.cmdSigning = (function (thisModule) {
  const MODE_STORAGE_KEY = 'cmdSigningMode' // 'ask', 'helper' or 'manual'
  const PAGE_SCRIPT = 'js/cmdSigningPage.js'
  const PAGE_SCRIPT_SOURCE_URL = 'https://github.com/jfoclpf/form-for-parking-violation/blob/master/www/js/cmdSigningPage.js'
  const MAX_PDF_BYTES = 3 * 1024 * 1024 // limit of the official website
  const PDF_CHUNK_SIZE = 256 * 1024
  const SIGNATURE_POSITION = 18 // bottom right corner, on the grid of positions of the official website
  // how many times in a row each automatic step may run before the user is asked to do it by hand,
  // so that an unexpected change on the official website never makes the APP go round in circles
  const STEP_LIMITS = { intro: 2, upload: 2, preview: 2, details: 6 }
  const PAGE_POLL_INTERVAL = 700 // ms
  const IOS_CLOSE_DELAY = 800 // ms for the window to be shown, before it can be closed
  const STUCK_TIMEOUT = 20000 // ms without progress, while hidden, before showing the official website

  const buttonClass = 'ja_btn ja_btn_green jButtonAlert'

  $(document).on('click', 'a.cmd-signing-source-link', function (event) {
    event.preventDefault()
    cordova.InAppBrowser.open(PAGE_SCRIPT_SOURCE_URL, '_system')
  })

  function start () {
    const mode = getMode()
    if (mode === 'helper') {
      startHelper()
    } else if (mode === 'manual') {
      startManual()
    } else {
      askMode()
    }
  }

  function getMode () {
    const mode = window.localStorage.getItem(MODE_STORAGE_KEY)
    return mode === 'helper' || mode === 'manual' ? mode : 'ask'
  }

  function setMode (mode) {
    window.localStorage.setItem(MODE_STORAGE_KEY, mode)
    $('#cmdSigningMode').val(mode)
  }

  function askMode () {
    const content =
      '<p><b>Com a ajuda da APP</b>: a página oficial abre-se na APP, que faz os passos por si. ' +
      'Só introduz o telemóvel, o PIN e o código.</p>' +
      '<p><b>Sozinho</b>: faz tudo no site da Chave Móvel Digital, no seu navegador.</p>' +
      '<p style="font-size:80%"><i class="fa-solid fa-shield-halved"></i> A APP não lê nem guarda os seus dados da ' +
      'Chave Móvel Digital. É de código aberto: ' +
      `<a href="${PAGE_SCRIPT_SOURCE_URL}" class="cmd-signing-source-link">ver o código</a>.</p>` +
      '<div class="form-check">' +
      '<input class="form-check-input" type="checkbox" id="cmd_signing_remember_choice">' +
      '<label class="form-check-label" for="cmd_signing_remember_choice">Lembrar a minha escolha</label>' +
      '</div>'

    const rememberIfChecked = (mode) => {
      if ($('#cmd_signing_remember_choice').is(':checked')) {
        setMode(mode)
      }
    }

    $.jAlert({
      title: 'Como prefere assinar?',
      content,
      theme: 'dark_blue',
      btns: [
        {
          text: 'Com a ajuda da APP',
          theme: 'green',
          class: buttonClass,
          onClick: function () {
            rememberIfChecked('helper')
            startHelper()
          }
        },
        {
          text: 'Sozinho',
          theme: 'green',
          class: buttonClass,
          onClick: function () {
            rememberIfChecked('manual')
            startManual()
          }
        }
      ]
    })
  }

  function startManual () {
    app.authentication.startAuthenticationWithSystemBrowser()
  }

  function startHelper () {
    Promise.all([app.authentication.generatePdf(), loadPageScript(), previousWindowClosed])
      .then(function ([{ base64, fileName }, pageScript]) {
        if (base64.length * 3 / 4 > MAX_PDF_BYTES) {
          $.jAlert({
            title: 'PDF demasiado grande',
            content: 'O site da Chave Móvel Digital só aceita PDFs até 3 MB, e o PDF desta denúncia é maior. ' +
              'Experimente remover algumas fotos e tente novamente.',
            theme: 'dark_blue'
          })
          return
        }
        return useDeviceUserAgent().then(() => openSigningWindow(pageScript, base64, fileName))
      })
      .catch(function (err) {
        console.error('Error preparing the signing helper', err)
        window.alert('Houve um erro na geração do PDF')
      })
  }

  // The Chave Móvel Digital website does not work with the APP's user agent (config.xml), which the APP's own
  // server needs, so the window opens with the device's default one. See local-plugins/cordova-plugin-browser-user-agent,
  // which could be removed if the server accepted any user agent containing "APP/com.form.parking.violation"
  function useDeviceUserAgent () {
    const plugin = cordova.plugins && cordova.plugins.browserUserAgent
    return new Promise((resolve) => plugin ? plugin.useDeviceDefault(resolve, resolve) : resolve())
  }

  // back to the APP's user agent for any other window, once the Chave Móvel Digital one exists
  function resetUserAgent () {
    const plugin = cordova.plugins && cordova.plugins.browserUserAgent
    if (plugin) plugin.reset()
  }

  function loadPageScript () {
    return new Promise(function (resolve, reject) {
      app.file.getFileContent(app.file.getAppFileUrl(PAGE_SCRIPT), 'text', function (err, text) {
        if (err) {
          reject(err)
        } else {
          resolve(text)
        }
      })
    })
  }

  function getBrowserOptions () {
    // starts hidden: it is only shown when the user has something to do on it (see openSigningWindow).
    // The address bar stays visible, so that the user can see that the page is the official one
    const common = 'hidden=yes,location=yes,hidenavigationbuttons=yes,closebuttoncaption=Cancelar,clearsessioncache=yes'
    if (app.functions.isThis_iOS()) {
      // not translucent: the browser window has no background, so the APP would show through the toolbar
      return common + ',toolbarposition=top,toolbartranslucent=no,presentationstyle=fullscreen'
    }
    return common + ',zoom=no,footer=no'
  }

  // dialog shown in the APP while the official website is hidden, going through the automatic steps
  let progressDialog = null

  // iOS reuses a browser window that is not fully closed yet, so a new one waits for the previous one
  let previousWindowClosed = Promise.resolve()

  function showProgress (text, onCancel) {
    if (progressDialog) {
      $('#cmd_signing_progress_text').text(text)
      return
    }
    progressDialog = $.jAlert({
      content: '<div style="text-align:center"><div class="spinner-border text-primary mb-3" role="status"></div>' +
        `<p id="cmd_signing_progress_text">${text}</p></div>`,
      theme: 'dark_blue',
      closeBtn: false,
      closeOnClick: false,
      closeOnEsc: false,
      btns: [{ text: 'Cancelar', theme: 'green', class: buttonClass, onClick: onCancel }]
    })
  }

  // iOS: the browser window has no background around the address bar, so the APP would show through
  function coverApp (cover) {
    $('#cmd_signing_cover').remove()
    if (cover) {
      $('body').append('<div id="cmd_signing_cover" style="position:fixed;inset:0;z-index:2147483647;background:#fff"></div>')
    }
  }

  function hideProgress () {
    if (progressDialog) {
      progressDialog.closeAlert()
      progressDialog = null
    }
  }

  function openSigningWindow (pageScript, pdfBase64, fileName) {
    let lastStep = null
    let lastStepCount = 0
    let reachedAuth = false // the user was already asked for the phone number and PIN
    let isRetry = false // the official website went back to the start after that, ex: wrong PIN or code
    let finished = false // the signed PDF arrived or the helper gave up: closing the window is expected
    let downloadFailed = false
    let visible = false
    const isIOS = app.functions.isThis_iOS()
    let stuckTimer = null

    const signingWindow = cordova.InAppBrowser.open(
      app.main.urls.Chave_Movel_Digital.assinar_pdf, '_blank', getBrowserOptions()
    )

    const run = (code) => new Promise(function (resolve) {
      signingWindow.executeScript({ code }, (result) => resolve(result && result[0]))
    })

    let onClosed
    previousWindowClosed = new Promise(function (resolve) {
      onClosed = resolve
      setTimeout(resolve, 3000) // never wait forever
    })

    const finish = function () {
      finished = true
      clearInterval(pollTimer)
      clearTimeout(stuckTimer)
      hideProgress()
      if (isIOS && !visible) {
        // iOS only closes the window when it is shown (cordova-plugin-inappbrowser)
        signingWindow.show()
        setTimeout(() => signingWindow.close(), IOS_CLOSE_DELAY)
      } else {
        signingWindow.close()
      }
      coverApp(false)
    }

    // the user has something to do on the official website, or something unexpected happened there
    const showWindow = function () {
      clearTimeout(stuckTimer)
      hideProgress()
      if (!visible) {
        visible = true
        // ex: shown because it got stuck, so the page must not stay greyed out
        run('window.__denunciaCmdHelper && window.__denunciaCmdHelper.removeOverlay()')
        coverApp(true)
        signingWindow.show()
      }
    }

    // the APP goes through the next steps by itself: the page reloads at every step, so the window
    // stays hidden meanwhile, so that it does not flash; it is shown if nothing happens for a while
    const hideWindow = function (text) {
      if (visible && isIOS) {
        // iOS: once shown it stays shown, as it could not be closed while hidden. The page itself is greyed out
        clearTimeout(stuckTimer)
        stuckTimer = setTimeout(() => run('window.__denunciaCmdHelper && window.__denunciaCmdHelper.removeOverlay()'), STUCK_TIMEOUT)
        return
      }
      if (visible) {
        visible = false
        signingWindow.hide()
        coverApp(false)
      }
      showProgress(text, function () {
        progressDialog = null
        // iOS does not trigger "exit" when the window is closed while hidden
        finish()
        onSigningInterrupted(false)
      })
      clearTimeout(stuckTimer)
      stuckTimer = setTimeout(showWindow, STUCK_TIMEOUT)
    }

    hideWindow('A preparar a assinatura do seu PDF…')

    // Each page is handled once, as soon as its content is ready. Not only on "loadstop": on iOS some
    // pages of the official website take many seconds to finish loading (ex: the preview of the PDF)
    let pageId = 0
    let handledPageId = 0
    let pollTimer = null

    const handlePage = function (id, isLoaded) {
      if (finished || id !== pageId || handledPageId === id) return Promise.resolve()
      // null while the page is loading, or while it is still the previous page, already handled
      const detect = `${pageScript};document.readyState === 'loading' || window.__denunciaCmdHandled ? null : ` +
        'window.__denunciaCmdHelper.detect()'
      return run(detect)
        .then(function (detected) {
          if (!detected || finished || id !== pageId || handledPageId === id) return
          // ex: a page in between that submits itself, whose step is only known once loaded
          if (detected.step === 'unknown' && !isLoaded) return
          handledPageId = id
          clearInterval(pollTimer)

          // counted in a row, as the official website may send the user back to the start (ex: wrong code)
          const step = detected.step
          lastStepCount = step === lastStep ? lastStepCount + 1 : 1
          lastStep = step
          if (step === 'auth') reachedAuth = true
          if (step === 'intro' && reachedAuth) isRetry = true
          const allowActions = !STEP_LIMITS[step] || lastStepCount <= STEP_LIMITS[step]

          if (STEP_LIMITS[step] && allowActions) {
            hideWindow(step === 'upload' ? 'A carregar o PDF da sua denúncia…' : 'A preparar a assinatura do seu PDF…')
          } else if (step === 'download' || step === 'pdfDocument') {
            hideWindow('A obter o PDF assinado…')
          } else if (step !== 'unknown') {
            showWindow() // ex: phone number and PIN, security code, error, or a step to complete by hand
          }

          return run(`window.__denunciaCmdHandled = true;window.__denunciaCmdHelper.act(${JSON.stringify({
            allowActions,
            isRetry,
            reason: 'Denúncia de estacionamento',
            location: app.form.getMunicipality(),
            position: SIGNATURE_POSITION
          })})`)
            .then(function (result) {
              console.log('CMD signing helper:', step, result)
              if (result && result.action === 'waitingForPdf') {
                return uploadPdf(run, pdfBase64, fileName).then(function (uploaded) {
                  if (!uploaded || !uploaded.ok) {
                    console.error('CMD signing helper could not upload the PDF', uploaded)
                    finish()
                    onHelperNotSupported()
                  }
                })
              }
            })
        })
        .catch((err) => console.error('CMD signing helper error', err))
    }

    signingWindow.addEventListener('loadstart', function () {
      resetUserAgent()
      const id = ++pageId
      clearInterval(pollTimer)
      pollTimer = setInterval(() => handlePage(id, false), PAGE_POLL_INTERVAL)
    })

    signingWindow.addEventListener('loadstop', function () {
      clearInterval(pollTimer)
      handlePage(pageId, true)
    })

    signingWindow.addEventListener('loaderror', showWindow)

    signingWindow.addEventListener('message', function (event) {
      const data = event.data || {}
      if (finished) {
        return // ex: the official page's own download, after the APP already got the signed PDF
      }
      if (data.type === 'signedPdf') {
        finish()
        onSignedPdf(data.base64, fileName.replace(/\.pdf$/, '_assinado.pdf'))
      } else if (data.type === 'downloadFailed') {
        console.warn('CMD signing helper could not download the signed PDF', data.error)
        downloadFailed = true
        showWindow() // the page tells the user to download it by hand
      }
    })

    // Android: the official website started a download, get it from inside the page, with its session
    signingWindow.addEventListener('download', function (event) {
      run(`window.__denunciaCmdHelper.captureUrl(${JSON.stringify(event.url)})`)
    })

    signingWindow.addEventListener('exit', function () {
      resetUserAgent() // ex: closed before loading anything
      onClosed()
      clearInterval(pollTimer)
      clearTimeout(stuckTimer)
      hideProgress()
      coverApp(false)
      if (!finished) {
        onSigningInterrupted(downloadFailed)
      }
    })
  }

  // the PDF goes in several pieces, to keep each injected script small
  function uploadPdf (run, base64, fileName) {
    let sending = Promise.resolve()
    for (let i = 0; i < base64.length; i += PDF_CHUNK_SIZE) {
      const chunk = base64.slice(i, i + PDF_CHUNK_SIZE)
      sending = sending.then(() => run(`window.__denunciaCmdHelper.addPdfChunk(${JSON.stringify(chunk)})`))
    }
    return sending.then(() => run(`window.__denunciaCmdHelper.uploadPdf(${JSON.stringify(fileName)})`))
  }

  function isSignedPdf (base64) {
    try {
      const content = window.atob(base64)
      return content.startsWith('%PDF-') && content.includes('/ByteRange')
    } catch (err) {
      return false
    }
  }

  function onSignedPdf (base64, fileName) {
    if (!isSignedPdf(base64)) {
      console.error('The PDF received from the signing website is not signed')
      onSigningInterrupted(false)
      return
    }

    $.jAlert({
      title: 'PDF assinado com sucesso',
      content: 'Abrir-se-á de seguida a sua APP de email, com o PDF digitalmente assinado já em anexo. Só tem de enviar o email.',
      theme: 'dark_blue',
      btns: [{
        text: 'Avançar',
        theme: 'green',
        class: buttonClass,
        onClick: function () {
          app.authentication.sendMailMessageWithCMD([`base64:${fileName}//${base64}`])
        }
      }]
    })
  }

  function onHelperNotSupported () {
    $.jAlert({
      title: 'Não foi possível usar a ajuda da APP',
      content: 'Neste telemóvel, a APP não consegue carregar o PDF no site da Chave Móvel Digital. Pode assinar o PDF sozinho, no site.',
      theme: 'dark_blue',
      btns: [
        { text: 'Assinar sozinho', theme: 'green', class: buttonClass, onClick: startManual },
        { text: 'Enviar sem Chave Móvel Digital', theme: 'green', class: buttonClass, onClick: () => app.main.sendMailMessageWithoutCMD() }
      ]
    })
  }

  function onSigningInterrupted (downloadFailed) {
    const btns = [
      { text: 'Tentar novamente', theme: 'green', class: buttonClass, onClick: startHelper }
    ]

    if (downloadFailed) {
      btns.push({
        text: 'Já guardei o PDF assinado',
        theme: 'green',
        class: buttonClass,
        onClick: function () {
          $.jAlert({
            title: 'Envio do PDF digitalmente assinado',
            content: 'Abrir-se-á de seguida a sua APP de email onde terá apenas que anexar o PDF digitalmente assinado. Garanta que anexa apenas o PDF que está digitalmente assinado.',
            theme: 'dark_blue',
            btns: [{ text: 'Avançar', theme: 'green', class: buttonClass, onClick: () => app.authentication.sendMailMessageWithCMD() }]
          })
        }
      })
    }

    btns.push(
      { text: 'Assinar sozinho, no site', theme: 'green', class: buttonClass, onClick: startManual },
      { text: 'Enviar sem Chave Móvel Digital', theme: 'green', class: buttonClass, onClick: () => app.main.sendMailMessageWithoutCMD() }
    )

    $.jAlert({
      title: 'PDF não assinado',
      content: downloadFailed
        ? 'A APP não conseguiu obter o PDF assinado. Se o guardou no telemóvel, pode anexá-lo manualmente ao email.'
        : 'A assinatura do PDF não chegou ao fim.',
      theme: 'dark_blue',
      btns
    })
  }

  /* === Public methods to be returned === */
  thisModule.start = start

  return thisModule
})(app.cmdSigning || {})
