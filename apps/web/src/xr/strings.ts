import { defineStrings } from '../ui/strings'

export const t = defineStrings({
  'use-chrome':
    'This browser cannot show the car in your room. Open this page in Chrome on this phone:',
  'no-ar-service':
    'To see the car in your room, this phone needs "Google Play Services for AR". Install or update it from the Play Store, then open this page again. Some phones cannot use it.',
  'quick-look':
    "The car opens in Apple's AR viewer. You can walk round it and look inside. Tap any part to hear its name. Doors, the bonnet and the boot open, then close by themselves. To read and practise the words, close the viewer and come back here.",
  'use-safari':
    'This browser cannot show the car in your room. Open this page in Safari on this device:',
  'needs-phone':
    'To see the car in your room, open this page on an iPhone or iPad, or in Chrome on an Android phone. You can turn the car and explore it here.',
  openChrome: 'Open in Chrome',
  openViewer: 'Open the AR viewer',
  stay: 'Stay here',
  exit: 'Exit',
  size: 'Size of the car',
  real: 'Real size',
  table: 'Table-top',
  move: 'Move the car',
  starting: 'Starting the camera…',
  searching: 'Point your phone at the floor or a table and move it slowly.',
  searchingLong:
    'No surface found yet. Try somewhere brighter, or a surface with a pattern, such as a rug.',
  foundReal: 'Tap to put the car here. It needs about 4 metres of space.',
  foundTable: 'Tap to put the car here.',
  placed: 'Tap a part to learn its name. Drag to turn the car.',
  lost: 'Your phone has lost its place. Slowly point it back to where you put the car.',
  refused:
    'To see the car in your room, allow the camera and augmented reality for this site in your browser settings.',
  // Chrome gives the same error when Google's AR service is missing, when it was installed while Chrome
  // was open, and when the service cannot use the camera.
  unsupported:
    'AR did not start. Your phone needs "Google Play Services for AR". Install it from the Play Store if you do not have it. If you have it, close Chrome fully and open this page again. Some phones cannot use AR.',
  opening:
    'Answer the questions from your browser: allow the camera, and install "Google Play Services for AR" if it asks.',
  openingIphone:
    'Getting the camera ready. This can take a minute the first time. Allow the motion sensors and the camera if Safari asks.',
  refusedIphone:
    'To see the car in your room, allow the motion sensors and the camera. Close Safari fully, open this page again and choose "Allow" both times.',
  interrupted: 'The room view was closed. Open it again to carry on.',
  failed: 'The room view did not open. Try again.',
})
