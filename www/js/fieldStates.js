/* global app, $ */

// Shows which fields are filled in: a check after the label of a valid field, a warning icon and a line below it
// when valid but not confirmed, a red label and a line below it when missing or wrong. Next to each section's title,
// how many of its mandatory fields are left (see css/main.css)
app.fieldStates = (function (thisModule) {
  const FIELDS = '#main_form input.field-input, #main_form select.mandatory, #personal_data input.field-input'

  const validators = {
    plate: () => app.form.isFreePlate() || app.form.isCarPlateOK(),
    name: value => app.personalInfo.isFullNameOK(value),
    email: value => app.personalInfo.isEmailOK(value),
    postal_code: () => app.personalInfo.isPostalCodeOK()
  }

  // shown below a field filled in but wrong
  const INVALID_MESSAGES = {
    plate: 'Matrícula inválida, ex: AA–00–BB',
    name: 'Indique o nome completo',
    email: 'Email inválido',
    postal_code: 'Código postal inválido, ex: 1000-001'
  }

  // shown below a mandatory field left empty
  const MISSING_MESSAGES = {
    penalties: 'Escolha pelo menos uma'
  }

  const WARNING_FIELDS = ['plate', 'carmake', 'carmodel']

  // showMissing: whether an empty required field is shown as invalid
  function update (field, showMissing) {
    const $field = $(field)
    const rawValue = $field.val()
    // a multiple select, ex: the penalties, has an array
    const value = String(Array.isArray(rawValue) ? rawValue.join() : rawValue ?? '').trim()
    let state = null
    let message = null
    if (value) {
      const validator = validators[field.id]
      state = !validator || validator(value) ? 'valid' : 'invalid'
      if (state === 'invalid') {
        message = INVALID_MESSAGES[field.id] || 'Valor inválido'
      } else if (WARNING_FIELDS.includes(field.id)) {
        message = app.vehicles.getWarning(field.id, value)
        if (message) {
          state = 'warning'
        }
      }
    } else if ($field.hasClass('mandatory') && (showMissing || $field.hasClass('is-invalid'))) {
      state = 'invalid'
      message = MISSING_MESSAGES[field.id] || 'Obrigatório'
    }
    $field
      .toggleClass('is-valid', state === 'valid')
      .toggleClass('is-invalid', state === 'invalid')
      .toggleClass('is-warning', state === 'warning')
    showMessage($field, state, message)
  }

  // the line below the field
  function showMessage ($field, state, message) {
    let $feedback = $field.siblings('.field-feedback')
    if (!message) {
      $feedback.remove()
      return
    }
    if (!$feedback.length) {
      $feedback = $('<div class="field-feedback field-help">').insertAfter($field)
    }
    $feedback
      .text(message)
      .toggleClass('warning-feedback', state === 'warning')
      .toggleClass('error-feedback', state === 'invalid')
  }

  // ex: "2 por preencher" while filling in, "2 em falta" once shown as missing, or "Completo"
  function updateSections () {
    $('#main_form .section-title, #personal_data .section-title').each(function () {
      const $title = $(this)
      const $start = $title.parent('.section-title-row').length ? $title.parent() : $title
      const $fields = $start.nextUntil('.section-title, .section-title-row').find('.mandatory').filter(function () {
        return isShown(this)
      })
      let $status = $title.children('.section-status')
      if (!$fields.length) {
        $status.remove()
        return
      }

      const left = $fields.not('.is-valid, .is-warning').length
      const isShowingMissing = $fields.is('.is-invalid')
      if (!$status.length) {
        $status = $('<span class="section-status">').appendTo($title)
      }
      $status
        .toggleClass('done', left === 0)
        .toggleClass('missing', left > 0 && isShowingMissing)
      if (left === 0) {
        $status.html('<ion-icon name="checkmark-circle" aria-hidden="true"></ion-icon>Completo')
      } else {
        $status.text(`${left} ${isShowingMissing ? 'em falta' : 'por preencher'}`)
      }
    })
  }

  // fields of the other type of user are hidden, see js/personalInfo.js
  function isShown (field) {
    return !$(field).parents().filter((i, el) => el.style.display === 'none' || el.classList.contains('d-none')).length
  }

  // events triggered from code, ex: after filling in the address, do not mark empty fields
  $(document).on('input change', FIELDS, function (event) {
    update(this, !event.isTrigger)
    updateSections()
  })

  function updateAll (showMissing) {
    $(FIELDS).each(function () {
      update(this, showMissing)
    })
    updateSections()
  }

  thisModule.refresh = () => updateAll(false)
  thisModule.showMissing = () => updateAll(true)

  return thisModule
})(app.fieldStates || {})
