import { defineStrings } from '../ui/strings'

export const t = defineStrings({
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
  unsupported: 'This phone cannot show the car in your room. You can turn it and explore it here.',
  interrupted: 'The room view was closed. Open it again to carry on.',
  failed: 'The room view did not open. Try again.',
})
