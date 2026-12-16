/* Entry point of the Ionic bundle, built by hooks/bundleIonic.js into www/js/res/ionic.js
   Only the components imported here are bundled, as a classic script (not an ES module),
   since on Android the app is loaded from file://, where ES modules are blocked */

import { initialize, actionSheetController, alertController, modalController, toastController } from '@ionic/core/components'
import { addIcons } from 'ionicons'
import { defineCustomElement as defineIcon } from 'ionicons/components/ion-icon.js'
import {
  add, camera, cameraOutline, close, documentText, documentTextOutline, globeOutline, images, imagesOutline,
  informationCircleOutline, keyOutline, cloudOfflineOutline, logoGithub, map, mapOutline, navigate, navigateOutline, personCircle,
  personCircleOutline, send, sendOutline, shieldCheckmarkOutline, time, timeOutline, trash, trashOutline, bugOutline,
  arrowUndoOutline, businessOutline, checkmarkCircle, checkmarkCircleOutline, locationOutline, notificationsOutline, crop, cropOutline
} from 'ionicons/icons'

import { defineCustomElement as defineAlert } from '@ionic/core/components/ion-alert.js'
import { defineCustomElement as defineApp } from '@ionic/core/components/ion-app.js'
import { defineCustomElement as defineButton } from '@ionic/core/components/ion-button.js'
import { defineCustomElement as defineButtons } from '@ionic/core/components/ion-buttons.js'
import { defineCustomElement as defineCheckbox } from '@ionic/core/components/ion-checkbox.js'
import { defineCustomElement as defineContent } from '@ionic/core/components/ion-content.js'
import { defineCustomElement as defineFooter } from '@ionic/core/components/ion-footer.js'
import { defineCustomElement as defineHeader } from '@ionic/core/components/ion-header.js'
import { defineCustomElement as defineItem } from '@ionic/core/components/ion-item.js'
import { defineCustomElement as defineLabel } from '@ionic/core/components/ion-label.js'
import { defineCustomElement as defineList } from '@ionic/core/components/ion-list.js'
import { defineCustomElement as defineListHeader } from '@ionic/core/components/ion-list-header.js'
import { defineCustomElement as defineModal } from '@ionic/core/components/ion-modal.js'
import { defineCustomElement as defineActionSheet } from '@ionic/core/components/ion-action-sheet.js'
import { defineCustomElement as defineRefresher } from '@ionic/core/components/ion-refresher.js'
import { defineCustomElement as defineRefresherContent } from '@ionic/core/components/ion-refresher-content.js'
import { defineCustomElement as defineSpinner } from '@ionic/core/components/ion-spinner.js'
import { defineCustomElement as defineTab } from '@ionic/core/components/ion-tab.js'
import { defineCustomElement as defineTabBar } from '@ionic/core/components/ion-tab-bar.js'
import { defineCustomElement as defineTabButton } from '@ionic/core/components/ion-tab-button.js'
import { defineCustomElement as defineTabs } from '@ionic/core/components/ion-tabs.js'
import { defineCustomElement as defineTitle } from '@ionic/core/components/ion-title.js'
import { defineCustomElement as defineToast } from '@ionic/core/components/ion-toast.js'
import { defineCustomElement as defineToggle } from '@ionic/core/components/ion-toggle.js'
import { defineCustomElement as defineToolbar } from '@ionic/core/components/ion-toolbar.js'

// the app overrides the user agent (see OverrideUserAgent in config.xml), so Ionic cannot tell the platform from it
const isIOS = /iPhone|iPad|iPod/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
// ex: index.html?ionic:mode=ios to see the iOS look in a desktop browser
const modeFromUrl = new URLSearchParams(window.location.search).get('ionic:mode')

// the messages of the dialogs (js/dialogs.js) have some HTML, written by the app, which Ionic still sanitizes
initialize({ mode: modeFromUrl || (isIOS ? 'ios' : 'md'), innerHTMLTemplatesEnabled: true })

// on Android the app is laid out between the status bar and the navigation bar, yet recent WebViews still report
// their heights as safe areas, which Ionic would add again around its headers and tab bar, see css/main.css
if (window.cordova && window.cordova.platformId === 'android') {
  document.documentElement.classList.add('android-app')
}

// icons are registered by name and bundled, so <ion-icon> never fetches a file
addIcons({
  add,
  'arrow-undo-outline': arrowUndoOutline,
  'business-outline': businessOutline,
  'checkmark-circle': checkmarkCircle,
  'checkmark-circle-outline': checkmarkCircleOutline,
  'location-outline': locationOutline,
  'notifications-outline': notificationsOutline,
  camera,
  'camera-outline': cameraOutline,
  close,
  'cloud-offline-outline': cloudOfflineOutline,
  crop,
  'crop-outline': cropOutline,
  'document-text': documentText,
  'document-text-outline': documentTextOutline,
  'globe-outline': globeOutline,
  images,
  'images-outline': imagesOutline,
  'information-circle-outline': informationCircleOutline,
  'key-outline': keyOutline,
  'logo-github': logoGithub,
  map,
  'map-outline': mapOutline,
  navigate,
  'navigate-outline': navigateOutline,
  'person-circle': personCircle,
  'person-circle-outline': personCircleOutline,
  send,
  'send-outline': sendOutline,
  'shield-checkmark-outline': shieldCheckmarkOutline,
  time,
  'time-outline': timeOutline,
  trash,
  'trash-outline': trashOutline,
  'bug-outline': bugOutline
})

;[
  defineAlert, defineApp, defineIcon, defineButton, defineButtons, defineCheckbox, defineContent, defineFooter, defineHeader, defineItem, defineLabel,
  defineList, defineListHeader, defineModal, defineActionSheet, defineRefresher, defineRefresherContent, defineSpinner, defineTab, defineTabBar, defineTabButton,
  defineTabs, defineTitle, defineToast, defineToggle, defineToolbar
].forEach(define => define())

window.ionic = { actionSheetController, alertController, modalController, toastController }
