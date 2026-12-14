/* eslint camelcase: off */

/* global app, $ */

app.penalties = (function (thisModule) {
  let penalties // Object with the several penalties
  const MAX_PENALTIES = 4

  function init (callback) {
    app.file.getFileContent(app.file.getAppFileUrl('json/penalties.json'), 'text', function (err, res) {
      if (err) {
        console.error(err)
        return
      }

      const data = JSON.parse(res)
      delete data.__comment
      penalties = Object.assign({}, data) // clone object

      // populates select with options from penalties.json, and the list to choose from
      for (const key of Object.keys(penalties)) {
        $('#penalties').append($('<option>').val(key).text(penalties[key].select))
        $('<ion-item><ion-checkbox justify="space-between"></ion-checkbox></ion-item>')
          .find('ion-checkbox').attr('value', key).text(penalties[key].select).end()
          .appendTo('#penalties_picker_list')
      }

      $('#penalties_item').on('click', () => document.getElementById('penalties_picker').present())
      $('#penalties_picker_list').on('ionChange', 'ion-checkbox', function () {
        $(`#penalties option[value="${this.value}"]`).prop('selected', this.checked)
        $('#penalties').trigger('change')
      })
      $('#penalties').on('change', render)
      render()

      callback()
    })
  }

  // the chosen penalties, as chips on the field, and checked on the list to choose from
  function render () {
    const selected = $('#penalties').val() || []
    $('#penalties_chips').empty().append(selected.map(key => $('<span class="penalty-chip">').text(penalties[key].select)))
    $('#penalties_placeholder').toggleClass('d-none', selected.length > 0)

    // up to 4 penalties
    $('#penalties_picker_list ion-checkbox').each(function () {
      this.checked = selected.includes(this.value)
      this.disabled = !this.checked && selected.length >= MAX_PENALTIES
    })
    $('#penalties_picker_hint').text(selected.length >= MAX_PENALTIES
      ? `Escolheu ${MAX_PENALTIES}, o máximo. Para escolher outra, retire uma.`
      : `Escolha até ${MAX_PENALTIES}.`)
  }

  function getPenalties () {
    return penalties
  }

  function getSelectedPenaltyCode () {
    return $('#penalties').val()
  }

  function getData (penaltyCode, propertyParam) {
    let property // from the object penalties in penalties.json
    switch (propertyParam) {
      case 'shortDescription':
        property = 'select'
        break
      case 'description':
        property = 'description'
        break
      case 'lawArticle':
        property = 'law_article'
        break
      default:
        throw Error('wrong property: ' + propertyParam)
    }

    // in case of several penalty codes, they are separated by semicolon
    // for ex.: 'na_passadeira' or 'na_passadeira;passeios'
    const codes = penaltyCode.split(';')

    let text = ''
    for (let i = 0; i < codes.length; i++) {
      text += codes[i] in penalties ? penalties[codes[i]][property] : ''
      if (i < codes.length - 2) {
        text += '; '
      } else if (i === codes.length - 2) {
        text += '; e '
      }
    }
    return text
  }

  /* === Public methods to be returned === */
  thisModule.init = init
  thisModule.getPenalties = getPenalties
  thisModule.getSelectedPenaltyCode = getSelectedPenaltyCode
  thisModule.getData = getData

  return thisModule
})(app.penalties || {})
