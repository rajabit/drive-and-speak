import { defineStrings } from '../ui/locale'

export const useStrings = defineStrings({
  exit: { fa: 'خروج', en: 'Exit' },
  size: { fa: 'اندازهٔ ماشین', en: 'Size of the car' },
  real: { fa: 'اندازهٔ واقعی', en: 'Real size' },
  table: { fa: 'روی میز', en: 'Table-top' },
  move: { fa: 'جابه‌جا کردن', en: 'Move the car' },
  starting: { fa: 'دوربین در حال روشن شدن است…', en: 'Starting the camera…' },
  searching: {
    fa: 'گوشی را رو به زمین یا میز بگیرید و آرام حرکت دهید.',
    en: 'Point your phone at the floor or a table and move it slowly.',
  },
  searchingLong: {
    fa: 'هنوز سطحی پیدا نشده است. به جای روشن‌تری بروید یا سطحی طرح‌دار، مثل فرش، را امتحان کنید.',
    en: 'No surface found yet. Try somewhere brighter, or a surface with a pattern, such as a rug.',
  },
  foundReal: {
    fa: 'برای گذاشتن ماشین، روی صفحه بزنید. ماشین حدود ۴ متر جا می‌خواهد.',
    en: 'Tap to put the car here. It needs about 4 metres of space.',
  },
  foundTable: { fa: 'برای گذاشتن ماشین، روی صفحه بزنید.', en: 'Tap to put the car here.' },
  placed: {
    fa: 'روی هر قطعه بزنید تا نامش را یاد بگیرید. برای چرخاندن ماشین، انگشتتان را بکشید.',
    en: 'Tap a part to learn its name. Drag to turn the car.',
  },
  lost: {
    fa: 'گوشی جای خود را گم کرده است. آرام به جایی برگردید که ماشین را گذاشتید.',
    en: 'Your phone has lost its place. Slowly point it back to where you put the car.',
  },
  refused: {
    fa: 'برای دیدن ماشین در اتاق، در تنظیمات مرورگر به این سایت اجازهٔ دوربین و واقعیت افزوده بدهید.',
    en: 'To see the car in your room, allow the camera and augmented reality for this site in your browser settings.',
  },
  unsupported: {
    fa: 'این گوشی نمی‌تواند ماشین را در اتاق نشان دهد. همین‌جا آن را بچرخانید و قطعه‌ها را ببینید.',
    en: 'This phone cannot show the car in your room. You can turn it and explore it here.',
  },
  interrupted: {
    fa: 'نمایش در اتاق بسته شد. برای ادامه دوباره آن را باز کنید.',
    en: 'The room view was closed. Open it again to carry on.',
  },
  failed: {
    fa: 'نمایش در اتاق باز نشد. دوباره امتحان کنید.',
    en: 'The room view did not open. Try again.',
  },
})
