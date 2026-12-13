/* Script injected by this APP into the official Chave Móvel Digital signing pages
   (https://cmd.autenticacao.gov.pt), shown inside the APP's own browser window.
   It is never loaded by the APP itself: cmdSigning.js reads this file and injects it.

   What it does:
   - clicks through the steps that do not need the user: it uploads the PDF that the APP
     generated, confirms it, and asks for a visible signature on the last page;
   - shows a short note on top of the page saying what the user has to do next;
   - when the signed PDF is ready, it downloads it and hands it back to the APP,
     so that the APP can attach it to the email.

   What it never does: it never reads, fills in, stores or sends the phone number,
   the signature PIN or the security code (SMS). The user types them directly into
   the official page, which sends them only to autenticacao.gov.pt. */

/* global webkit, DataTransfer, File, FileReader, fetch, FormData, URLSearchParams */

(function () {
  'use strict'

  if (window.__denunciaCmdHelper) {
    return
  }

  const helper = window.__denunciaCmdHelper = {}

  const DOWNLOAD_LABEL = /descarregar|download|transferir/i
  const BANNER_ID = 'denuncia-cmd-helper-banner'
  const OVERLAY_ID = 'denuncia-cmd-helper-overlay'

  let pdfChunks = []
  let acted = false

  const $ = (selector) => document.querySelector(selector)
  const fetchWithSession = (url) => fetch(url, { credentials: 'include' })
  const errorMessage = (err) => String(err && err.message ? err.message : err)

  // sends a message to the APP (cordova-plugin-inappbrowser "message" event)
  function sendToApp (message) {
    const json = JSON.stringify(message)
    if (window.webkit && webkit.messageHandlers && webkit.messageHandlers.cordova_iab) {
      webkit.messageHandlers.cordova_iab.postMessage(json)
    } else {
      console.log('[denuncia-cmd-helper]', json.slice(0, 300))
    }
  }

  function showBanner (html, type) {
    remove(OVERLAY_ID)
    let banner = document.getElementById(BANNER_ID)
    if (!banner) {
      banner = document.createElement('div')
      banner.id = BANNER_ID
      banner.setAttribute('role', 'status')
      banner.style.cssText = 'position:sticky;top:0;left:0;right:0;z-index:2147483647;padding:12px 16px;' +
        'font:15px/1.4 -apple-system,Roboto,Arial,sans-serif;color:#fff;box-shadow:0 2px 6px rgba(0,0,0,.3)'
      document.body.insertBefore(banner, document.body.firstChild)
    }
    banner.style.background = type === 'error' ? '#b3261e' : type === 'action' ? '#1b6e3a' : '#264d8c'
    banner.innerHTML = html
  }

  // greys out the page while the APP completes a step by itself
  function showOverlay (text) {
    remove(BANNER_ID)
    let overlay = document.getElementById(OVERLAY_ID)
    if (!overlay) {
      overlay = document.createElement('div')
      overlay.id = OVERLAY_ID
      overlay.setAttribute('role', 'status')
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;' +
        'background:rgba(40,40,40,.6);touch-action:none'
      overlay.innerHTML = '<style>@keyframes denuncia-cmd-spin{to{transform:rotate(360deg)}}</style>' +
        '<div style="max-width:80%;padding:20px 24px;border-radius:12px;background:#fff;color:#222;text-align:center;' +
        'font:16px/1.4 -apple-system,Roboto,Arial,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3)">' +
        '<div style="width:36px;height:36px;margin:0 auto 12px;border:4px solid #c9d3e6;border-top-color:#264d8c;' +
        'border-radius:50%;animation:denuncia-cmd-spin 1s linear infinite"></div>' +
        '<div class="denuncia-cmd-helper-text"></div></div>'
      // blocks taps on the page underneath
      overlay.addEventListener('click', (event) => event.stopPropagation(), true)
      document.body.appendChild(overlay)
    }
    overlay.querySelector('.denuncia-cmd-helper-text').textContent = text
  }

  function remove (id) {
    const el = document.getElementById(id)
    if (el) el.remove()
  }

  function isVisible (el) {
    return Boolean(el.offsetWidth || el.offsetHeight || el.getClientRects().length)
  }

  // clicks after a short delay, so that the APP gets this script's result before the page navigates
  function clickLater (el) {
    setTimeout(() => el.click(), 300)
  }

  function getStep () {
    const path = window.location.pathname.toLowerCase()

    if (document.contentType === 'application/pdf') return 'pdfDocument'
    if (path.includes('errorpage')) return 'error'
    if ($('#MainContent_txtPin')) return 'auth'
    if (path.includes('confirmtan')) return 'otp'
    if ($('#uploadBtn')) return 'upload'
    if ($('#MainContent_btnYes')) return 'preview'
    if ($('#MainContent_btnSignDetails')) return 'details'
    if (path.includes('digitalsignatureintro') && $('#MainContent_btnNext')) return 'intro'
    if ($('#MainContent_lblTitleDownloadDoc') || findDownloadControl()) return 'download'
    return 'unknown'
  }

  // the button or link of the last step, used to download the signed PDF
  function findDownloadControl () {
    const known = $('#MainContent_lkButtonDownload') // its label is "clique aqui"
    if (known) return known

    const candidates = document.querySelectorAll('form a[href], form button, form input[type=submit], form input[type=button]')
    for (const el of candidates) {
      const label = (el.value || el.innerText || el.title || '').trim()
      if (el.id.startsWith('lnk_') || !DOWNLOAD_LABEL.test(label) || !isVisible(el)) continue
      if (el.tagName === 'A' && /^https?:/i.test(el.getAttribute('href')) && el.hostname !== window.location.hostname) continue
      return el
    }
    return null
  }

  // name of the ASP.NET control that a "javascript:" link posts back, if any
  function getPostBackTarget (el) {
    const code = (el.getAttribute('href') || '') + ' ' + (el.getAttribute('onclick') || '')
    const match = code.match(/(?:__doPostBack|WebForm_PostBackOptions)\(\s*(?:&quot;|["'])([^"'&]+)/)
    return match ? match[1] : null
  }

  // does what clicking the download control would do, but with fetch(), to get the file contents
  function fetchDownloadControl (el) {
    const href = el.tagName === 'A' ? el.getAttribute('href') : null
    if (href && !/^javascript:/i.test(href)) {
      return fetchWithSession(el.href)
    }

    const form = el.form || el.closest('form') || document.forms[0]
    const data = new FormData(form)
    const postBackTarget = getPostBackTarget(el)
    if (postBackTarget) {
      data.set('__EVENTTARGET', postBackTarget)
      data.set('__EVENTARGUMENT', '')
    } else if (el.name) {
      data.append(el.name, el.value)
    }

    const isMultipart = (form.getAttribute('enctype') || '').toLowerCase() === 'multipart/form-data'
    return fetch(form.action, {
      method: (form.getAttribute('method') || 'post').toUpperCase(),
      body: isMultipart ? data : new URLSearchParams(data),
      credentials: 'include'
    })
  }

  function blobToBase64 (blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result.split(',')[1])
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  }

  // resolves with the base64 of the response; rejects if it is not a signed PDF
  function readSignedPdf (fetchPromise) {
    return fetchPromise
      .then((response) => {
        if (!response.ok) throw new Error('HTTP ' + response.status)
        return response.blob()
      })
      .then((blob) => blob.text().then((content) => {
        if (!content.startsWith('%PDF-')) throw new Error('Not a PDF: ' + (blob.type || 'unknown type'))
        if (!content.includes('/ByteRange')) throw new Error('The PDF is not signed')
        return blobToBase64(blob)
      }))
  }

  // tries each way of getting the signed PDF in turn, and hands the first one that works to the APP
  function captureSignedPdf (attempts) {
    showOverlay('A obter o PDF assinado…')
    const errors = []
    const tryNext = (index) => {
      if (index >= attempts.length) return Promise.reject(new Error(errors.join('; ')))
      return readSignedPdf(attempts[index]())
        .catch((err) => {
          errors.push(errorMessage(err))
          return tryNext(index + 1)
        })
    }

    tryNext(0)
      .then((base64) => {
        showOverlay('PDF assinado obtido. A regressar à APP…')
        sendToApp({ type: 'signedPdf', base64 })
      })
      .catch((err) => {
        showBanner('Não foi possível obter automaticamente o PDF assinado. ' +
          'Carregue no botão para descarregar o documento e guarde-o no seu telemóvel.', 'error')
        sendToApp({ type: 'downloadFailed', error: err.message })
      })
  }

  function actOnDetails (options) {
    const visibility = $('#MainContent_cbSignVisibility')
    if (visibility && !visibility.checked) {
      clickLater(visibility) // posts back and shows the rest of the options
      return 'visibleSignature'
    }

    const lastPage = $('#MainContent_lastPage')
    if (lastPage && !lastPage.checked) {
      clickLater(lastPage) // posts back
      return 'lastPage'
    }

    // the chosen position is highlighted with a coloured background
    const cells = Array.from(document.querySelectorAll('input[name*="gvSignPosition"]'))
    const isSelected = (cell) => cell.style.backgroundColor && cell.style.backgroundColor.toLowerCase() !== 'white'
    if (cells.length && !cells.some(isSelected)) {
      const target = cells.find((cell) => cell.value === String(options.position)) || cells[cells.length - 1]
      clickLater(target) // posts back
      return 'position'
    }

    const reason = $('#MainContent_txtReason')
    if (reason && !reason.value && options.reason) reason.value = options.reason.slice(0, 50)
    const local = $('#MainContent_txtLocal')
    if (local && !local.value && options.location) local.value = options.location.slice(0, 50)

    clickLater($('#MainContent_btnSignDetails'))
    return 'submit'
  }

  /* === methods called by the APP through InAppBrowser.executeScript === */

  // returns which step of the signing process the current page is, or null once this page was handled
  helper.detect = function () {
    return acted ? null : getStep()
  }

  // does what is needed in the current step: options.allowActions is false when the APP decides
  // that the user should complete the step by themselves, options.text is what the APP shows meanwhile
  helper.act = function (options) {
    const step = getStep()

    if (acted) return { step, action: 'alreadyActed' }
    acted = true

    if (!options.allowActions) {
      showBanner('Por favor, complete este passo manualmente.', 'error')
      return { step, action: 'manual' }
    }

    if (['intro', 'upload', 'preview', 'details'].includes(step)) showOverlay(options.text)

    switch (step) {
      case 'intro':
        clickLater($('#MainContent_btnNext'))
        return { step, action: 'next' }
      case 'upload':
        return { step, action: 'waitingForPdf' }
      case 'preview':
        clickLater($('#MainContent_btnYes'))
        return { step, action: 'confirmDocument' }
      case 'details':
        return { step, action: actOnDetails(options) }
      case 'auth':
        showBanner((options.isRetry ? 'Os dados anteriores não foram aceites. Tente novamente.<br>' : '') + '<b>Introduza o seu número de telemóvel e o PIN de assinatura da Chave Móvel Digital.</b><br>' +
          '<small>Estes dados são enviados apenas para autenticacao.gov.pt. A APP não tem acesso a eles.</small>', 'action')
        return { step, action: 'waitingForUser' }
      case 'otp':
        showBanner('<b>Introduza o código de segurança que recebeu.</b>', 'action')
        return { step, action: 'waitingForUser' }
      case 'download': {
        const control = findDownloadControl()
        // the official page downloads the signed document from GetDocument.ashx; its link posts back to the same effect
        const attempts = [() => fetchWithSession(new URL('/Ama.Registry.Frontend/GetDocument.ashx', window.location.href))]
        if (control) attempts.push(() => fetchDownloadControl(control))
        captureSignedPdf(attempts)
        return { step, action: 'downloading' }
      }
      case 'pdfDocument':
        captureSignedPdf([() => fetchWithSession(window.location.href)])
        return { step, action: 'downloading' }
      case 'error':
        showBanner('O serviço da Chave Móvel Digital devolveu um erro. Feche esta janela e tente novamente.', 'error')
        return { step, action: 'none' }
      default:
        return { step, action: 'none' }
    }
  }

  // the PDF is sent by the APP in several pieces, to keep each injected script small
  helper.addPdfChunk = function (chunk) {
    pdfChunks.push(chunk)
  }

  // puts the PDF in the page's file field and uploads it, as if the user had chosen it
  helper.uploadPdf = function (fileName) {
    const input = $('#uploadBtn')
    const button = $('#MainContent_btnUploadDoc')
    const base64 = pdfChunks.join('')
    pdfChunks = []

    if (!input || !button) return { ok: false, error: 'upload field not found' }

    try {
      const bytes = Uint8Array.from(window.atob(base64), (char) => char.charCodeAt(0))
      const file = new File([bytes], fileName, { type: 'application/pdf' })
      const dataTransfer = new DataTransfer() // throws where not supported
      dataTransfer.items.add(file)
      input.files = dataTransfer.files
      if (!input.files || input.files.length !== 1) return { ok: false, error: 'could not set the file' }

      input.dispatchEvent(new Event('change', { bubbles: true }))
      clickLater(button)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: errorMessage(err) }
    }
  }

  helper.removeOverlay = () => remove(OVERLAY_ID)

  // Android: the in-app browser reports a download; fetch it from inside the page, with its session
  helper.captureUrl = function (url) {
    captureSignedPdf([() => fetchWithSession(url)])
  }
})()
