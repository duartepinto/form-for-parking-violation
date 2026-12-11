/* global app, $ */

// Marks fields as valid (green), warning (yellow, valid but not confirmed) or invalid (red)
app.fieldStates = (function (thisModule) {
  const FIELDS = '#main_form input.form-control, #main_form select.mandatory, #personal_data input.form-control'

  const validators = {
    plate: () => $('#free_plate').is(':checked') || app.form.isCarPlateOK(),
    name: value => app.personalInfo.isFullNameOK(value),
    email: value => app.personalInfo.isEmailOK(value),
    postal_code: () => app.personalInfo.isPostalCodeOK()
  }

  const WARNING_FIELDS = ['plate', 'carmake', 'carmodel']

  // showMissing: whether an empty required field is shown as invalid
  function update (field, showMissing) {
    const $field = $(field)
    const value = String($field.val() || '').trim()
    let state = null
    let warning = null
    if (value) {
      const validator = validators[field.id]
      state = !validator || validator(value) ? 'valid' : 'invalid'
      if (state === 'valid' && WARNING_FIELDS.includes(field.id)) {
        warning = app.vehicles.getWarning(field.id, value)
        if (warning) {
          state = 'warning'
        }
      }
    } else if ($field.hasClass('mandatory') && (showMissing || $field.hasClass('is-invalid'))) {
      state = 'invalid'
    }
    $field
      .toggleClass('is-valid', state === 'valid')
      .toggleClass('is-invalid', state === 'invalid')
      .toggleClass('is-warning', state === 'warning')
    showWarning($field, warning)
  }

  function showWarning ($field, warning) {
    let $feedback = $field.next('.warning-feedback')
    if (!warning) {
      $feedback.remove()
      return
    }
    if (!$feedback.length) {
      $feedback = $('<div class="warning-feedback small text-warning-emphasis mt-1">').insertAfter($field)
    }
    $feedback.text(warning)
  }

  // events triggered from code, ex: after filling in the address, do not mark empty fields
  $(document).on('input change', FIELDS, function (event) {
    update(this, !event.isTrigger)
  })

  function updateAll (showMissing) {
    $(FIELDS).each(function () {
      update(this, showMissing)
    })
  }

  thisModule.refresh = () => updateAll(false)
  thisModule.showMissing = () => updateAll(true)

  return thisModule
})(app.fieldStates || {})
