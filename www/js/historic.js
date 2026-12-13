/******************************************************************/
/* When the user clicks on the Historic section on the left panel
   the user should see a historic of complaints previously submitted
   These complaints are anonymously stored in the database        */

/* eslint camelcase: off */
/* global app, $, device, cordova */

app.historic = (function (thisModule) {
  const requestHistoricUrl = app.main.urls.databaseServer.requestHistoric
  const requestImageUrl = app.main.urls.databaseServer.requestImage
  const REQUEST_TIMEOUT = 15000 // ms, after which the user is offered to try again

  let historicData

  function updateHistoric () {
    const uuid = device.uuid
    setLoadingIcon()

    console.log('Fetching historic with uuid ' + uuid)
    $.ajax({
      url: requestHistoricUrl,
      type: 'GET',
      data: { uuid },
      crossDomain: true,
      timeout: REQUEST_TIMEOUT,
      headers: app.dbServerLink.getAjaxHttpHeaderKeys(),
      success: function (data) {
        console.log('Returned: ', data)
        if (data) {
          console.success('Historic obtained from database with success.')
          historicData = data
          insertFetchedDataIntoHistoric()
        }
      },
      error: function (error) {
        console.error('There was an error getting the historic for the following uuid: ' + uuid)
        console.error(error)
        showState({
          icon: 'cloud-offline-outline',
          title: 'Sem ligação',
          text: 'Não foi possível obter o histórico. Confirme se tem acesso à Internet.',
          onRetry: updateHistoric
        })
      }
    })
  }

  function requestNumberOfHistoricOccurrences (callback) {
    const uuid = device.uuid

    console.log('Fetching historic with uuid ' + uuid)
    $.ajax({
      url: requestHistoricUrl,
      type: 'GET',
      data: { uuid },
      crossDomain: true,
      headers: app.dbServerLink.getAjaxHttpHeaderKeys(),
      success: function (data) {
        console.log('Returned: ', data)
        if (data) {
          console.success('Historic obtained from database with success.')
          callback(null, data.length)
        } else {
          callback(Error('Empty historic data'))
        }
      },
      error: function (error) {
        console.error('There was an error getting the historic for the following uuid: ' + uuid)
        console.error(error)
        callback(error)
      }
    })
  }

  function setLoadingIcon () {
    $('#historic').empty().append('<div class="empty-state"><ion-spinner></ion-spinner></div>')
  }

  // shown instead of the list: when there are no complaints yet, or when they could not be fetched
  function showState ({ icon, title, text, onRetry }) {
    const $state = $('<div class="empty-state"><ion-icon aria-hidden="true"></ion-icon><h3></h3><p></p></div>')
    $state.find('ion-icon').attr('name', icon)
    $state.find('h3').text(title)
    $state.find('p').text(text)
    if (onRetry) {
      $('<ion-button fill="outline">Tentar novamente</ion-button>').on('click', onRetry).appendTo($state)
    }
    $('#historic').empty().append($state)
  }

  function insertFetchedDataIntoHistoric () {
    if (historicData.length === 0) {
      showState({ icon: 'time-outline', title: 'Ainda sem denúncias', text: 'As denúncias que enviar aparecem aqui.' })
      return
    }

    // since the results are stored as they are submitted, they are ordered by time
    // we want to show on top the most recent ones, i.e., the last on the array
    const cards = []
    for (let i = historicData.length - 1; i >= 0; i--) {
      cards.push(createCard(i))
    }
    $('#historic').empty().append(cards)
  }

  // the card of the complaint historicData[i]: its photos, what, when and where, and what can be done with it
  function createCard (i) {
    const el = historicData[i]
    const $card = $('<article class="history-card"></article>')

    // DB has 4 fields for images for the same DB entry: foto1, foto2, foto3 and foto4
    const photoUrls = [1, 2, 3, 4]
      .filter(photoIndex => el['foto' + photoIndex])
      .map(photoIndex => requestImageUrl + '/' + el['foto' + photoIndex])
    if (photoUrls.length) {
      const $photos = $('<div class="history-photos"></div>').toggleClass('single', photoUrls.length === 1)
      photoUrls.forEach((url, photoIndex) => {
        $('<button type="button" class="history-photo"><img alt="" loading="lazy"></button>')
          .attr('aria-label', `Ver foto ${photoIndex + 1}`)
          .find('img').attr('src', url).end()
          .on('click', () => app.photoViewer.openUrls(photoUrls, photoIndex))
          .appendTo($photos)
      })
      $card.append($photos)
    }

    const $body = $('<div class="history-body"></div>').appendTo($card)

    const $head = $('<div class="history-head"></div>').appendTo($body)
    const car = [el.carro_marca, el.carro_modelo].filter(Boolean).join(' ')
    if (car) {
      $('<span class="history-car"></span>').text(car).appendTo($head)
    }
    $('<span class="history-plate"></span>').text(el.carro_matricula).appendTo($head)

    $('<p class="history-penalty"></p>').text(app.penalties.getData(el.base_legal, 'shortDescription') || '').appendTo($body)

    const date = `${(new Date(el.data_data)).toLocaleDateString('pt-PT')}, ${(el.data_hora || '').slice(0, 5)}`
    $('<ul class="history-details"></ul>')
      .append(detail('time-outline', date))
      .append(detail('location-outline', app.dbServerLink.getFullAddressFromDbElement(el)))
      .append(detail('business-outline', el.autoridade))
      .appendTo($body)

    const isResolved = Boolean(Number(el.processada_por_autoridade))
    $card.toggleClass('resolved', isResolved)
    if (isResolved) {
      $('<span class="history-status"><ion-icon name="checkmark-circle" aria-hidden="true"></ion-icon>Resolvida</span>').appendTo($head)
    }

    const $actions = $('<div class="history-actions"></div>').appendTo($card)
    if (!isResolved) {
      actionButton('notifications-outline', 'Enviar lembrete', 'Enviar lembrete à autoridade', () => askToSendReminder(i)).appendTo($actions)
    }
    actionButton(
      isResolved ? 'arrow-undo-outline' : 'checkmark-circle-outline',
      isResolved ? 'Marcar não resolvida' : 'Marcar resolvida',
      isResolved ? 'Marcar como não resolvida' : 'Marcar como resolvida',
      () => askToSetResolved(i, !isResolved)
    ).appendTo($actions)
    actionButton('trash-outline', '', 'Apagar denúncia', () => askToDelete(i))
      .attr('color', 'danger').addClass('history-delete').appendTo($actions)

    return $card
  }

  function detail (icon, text) {
    return $('<li><ion-icon aria-hidden="true"></ion-icon><span></span></li>')
      .find('ion-icon').attr('name', icon).end()
      .find('span').text(text || '').end()
  }

  function actionButton (icon, text, label, onClick) {
    const $button = $('<ion-button fill="clear" size="small"><ion-icon aria-hidden="true"></ion-icon></ion-button>')
      .attr('aria-label', label)
      .on('click', onClick)
    $button.find('ion-icon').attr('name', icon).attr('slot', text ? 'start' : 'icon-only')
    if (text) {
      $button.append(document.createTextNode(text))
    }
    return $button
  }

  function askToSendReminder (i) {
    app.dialogs.confirm({
      title: 'Enviar lembrete?',
      content: 'Deseja enviar um lembrete à autoridade respetiva a propósito desta denúncia?',
      confirmText: 'Enviar lembrete',
      onConfirm: () => sendReminderEmail(historicData[i])
    })
  }

  function askToSetResolved (i, isResolved) {
    app.dialogs.confirm({
      title: isResolved ? 'Denúncia resolvida?' : 'Denúncia não resolvida?',
      content: isResolved
        ? 'Deseja colocar esta denúncia como tratada e resolvida?'
        : 'Deseja remarcar esta denúncia como não tratada e não resolvida?',
      confirmText: isResolved ? 'Marcar como resolvida' : 'Marcar como não resolvida',
      onConfirm: function () {
        app.dbServerLink.setProcessedByAuthorityStatus(historicData[i], isResolved, (err) => {
          if (err) {
            app.dialogs.alert({ title: 'Erro', content: 'Não foi possível alterar o estado da denúncia. Confirme se tem acesso à Internet.' })
            return
          }
          historicData[i].processada_por_autoridade = isResolved ? 1 : 0
          $('#historic .history-card').eq(historicData.length - 1 - i).replaceWith(createCard(i))
        })
      }
    })
  }

  function askToDelete (i) {
    app.dialogs.confirm({
      title: 'Apagar denúncia?',
      content: 'Deseja apagar esta denúncia?',
      confirmText: 'Apagar',
      destructive: true,
      onConfirm: function () {
        app.dbServerLink.setEntryInDbAsDeleted(historicData[i], 'user', (err) => {
          if (!err) {
            console.success('Entry deleted by user')
            updateHistoric()
          } else {
            console.error('Error trying to delete entry by user\n\n' + JSON.stringify(err, {}, 2))
            app.dialogs.alert({ title: 'Erro', content: 'Não foi possível apagar a denúncia. Confirme se tem acesso à Internet.' })
          }
        })
      }
    })
  }

  function sendReminderEmail (occurrence) {
    const progressAlert = app.dialogs.progress({ content: 'A carregar as imagens…' })

    // download images from server to cache to attach them in email
    // DB has 4 fields for images for the same DB entry: foto1, foto2, foto3 and foto4
    console.log('start sendReminderEmail')

    // resolves with the photo adapted for email attachment, or with null if it could not be downloaded
    const downloadPhoto = function (photoIndex, fullImgUrl) {
      return app.file.downloadFileAsDataURL(fullImgUrl)
        .then(dataURL => cordova.plugins.email.adaptDataUrlForAttachment(dataURL, photoIndex))
        .catch(err => {
          console.warn(`Could not download ${fullImgUrl}`, err)
          return null
        })
    }

    const photoDownloads = []
    for (let photoIndex = 1; photoIndex <= 4; photoIndex++) {
      if (occurrence['foto' + photoIndex]) { // if that photo index exists in the DB entry
        const fileName = occurrence['foto' + photoIndex]
        const fullImgUrl = requestImageUrl + '/' + fileName
        photoDownloads.push(downloadPhoto(photoIndex, fullImgUrl))
      }
    }

    Promise.all(photoDownloads).then(function (photos) {
      const attachments = photos.filter(Boolean)

      const emailSubject = `[${occurrence.carro_matricula}] na ${occurrence.data_local}, ${occurrence.data_concelho} - Inquirição sobre estado processual da denúncia de estacionamento anteriormente efetuada`

      setTimeout(() => {
        progressAlert.close()
        cordova.plugins.email.open({
          to: app.contactsFunctions.getEmailByFullName(occurrence.autoridade),
          attachments, // file paths or base64 data streams
          subject: emailSubject, // subject of the email
          body: app.text.getReminderMessage(occurrence), // email body (for HTML, set isHtml to true)
          isHtml: true // indicats if the body is HTML or plain text
        })
      }, 3000)
    })
  }

  thisModule.updateHistoric = updateHistoric
  thisModule.requestNumberOfHistoricOccurrences = requestNumberOfHistoricOccurrences

  return thisModule
})(app.historic || {})
