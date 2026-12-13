/* global app */

// The dialogs of the APP, with the look of each platform (Ionic alerts and action sheets)
app.dialogs = (function (thisModule) {
  // a message with buttons, each { text, onClick, role, keepOpen }: with no buttons given it has an OK button,
  // and with an empty list none. inputs are those of an Ionic alert, ex: a checkbox, and onClick gets their values.
  // It returns at once a handle to close it, as Ionic creates the alert asynchronously
  function alert ({ title, subtitle, content, buttons, inputs, dismissible = true, onClose }) {
    let isOpen = true
    // options left unset are left out, as Ionic does not render an alert with inputs set to undefined
    const options = Object.fromEntries(Object.entries({
      header: title,
      subHeader: subtitle,
      message: content,
      inputs
    }).filter(([key, value]) => value !== undefined))

    const creating = window.ionic.alertController.create({
      ...options,
      backdropDismiss: dismissible,
      buttons: (buttons || [{ text: 'OK' }]).map(button => ({
        text: button.text,
        role: button.role,
        handler: function (values) {
          if (button.onClick) {
            button.onClick(values)
          }
          return !button.keepOpen
        }
      }))
    })

    creating.then(function (alertElement) {
      alertElement.onDidDismiss().then(function () {
        isOpen = false
        if (onClose) {
          onClose()
        }
      })
      alertElement.present()
    })

    return {
      close: () => creating.then(alertElement => alertElement.dismiss()),
      isOpen: () => isOpen
    }
  }

  let isChoosing = false

  // a choice between actions, on a sheet from the bottom of the screen; options are { text, onClick, destructive }.
  // Only one at a time, so that a double tap does not open two, whose actions could then be done twice
  function choose ({ title, content, options, cancelText = 'Cancelar' }) {
    if (isChoosing) {
      return
    }
    isChoosing = true

    window.ionic.actionSheetController.create({
      header: title,
      subHeader: content,
      buttons: options
        .map(option => ({ text: option.text, role: option.destructive ? 'destructive' : undefined, handler: option.onClick }))
        .concat({ text: cancelText, role: 'cancel' })
    }).then(function (sheet) {
      sheet.onDidDismiss().then(() => { isChoosing = false })
      sheet.present()
    })
  }

  // asks to confirm an action, ex: deleting a complaint
  function confirm ({ title, content, confirmText, onConfirm, destructive }) {
    return alert({
      title,
      content,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: confirmText, role: destructive ? 'destructive' : undefined, onClick: onConfirm }
      ]
    })
  }

  // something that takes a while, with a spinner, and a button to cancel it if onCancel is given
  function progress ({ content, onCancel }) {
    return alert({
      content: `<div class="dialog-progress"><ion-spinner></ion-spinner><span>${content}</span></div>`,
      dismissible: false,
      buttons: onCancel ? [{ text: 'Cancelar', role: 'cancel', onClick: onCancel }] : []
    })
  }

  /* === Public methods to be returned === */
  thisModule.alert = alert
  thisModule.choose = choose
  thisModule.confirm = confirm
  thisModule.progress = progress

  return thisModule
})(app.dialogs || {})
