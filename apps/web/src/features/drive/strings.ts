import { defineStrings } from '../../ui/locale'

export const useStrings = defineStrings({
  home: { fa: 'خانه', en: 'Home' },
  title: { fa: 'امتحان رانندگی', en: 'Driving test' },
  intro: {
    fa: 'ده صحنه از امتحان عملی رانندگی در بریتانیا. به انگلیسی گوش کنید، جواب بدهید و مسیر درست را انتخاب کنید.',
    en: 'Ten scenes from a British practical driving test. Listen, answer in English and choose the right way.',
  },
  resume: { fa: 'ادامه امتحان', en: 'Carry on' },
  learn: { fa: 'یادگیری', en: 'Learn' },
  learnAbout: {
    fa: 'با زیرنویس، ترجمه و راهنمایی. می‌توانید دوباره گوش کنید و دوباره جواب بدهید.',
    en: 'With subtitles, translation and help. Listen again and try again as often as you like.',
  },
  test: { fa: 'شروع امتحان', en: 'Take the test' },
  testAbout: {
    fa: 'مثل روز امتحان: بدون زیرنویس و بدون راهنمایی.',
    en: 'Like the real day: no subtitles and no help.',
  },
  practise: { fa: 'تمرین یک صحنه', en: 'Practise one scene' },
  scene: { fa: 'صحنه', en: 'Scene' },
  of: { fa: 'از', en: 'of' },
  leave: { fa: 'خروج', en: 'Leave' },
  start: { fa: 'شروع', en: 'Start' },
  loading: { fa: 'در حال آماده‌سازی خودرو…', en: 'Getting the car ready…' },
  learnerPlate: { fa: 'حالت یادگیری', en: 'Learning' },

  listenExaminer: { fa: 'به ممتحن گوش کنید.', en: 'Listen to the examiner.' },
  listenSatNav: { fa: 'به مسیریاب گوش کنید.', en: 'Listen to the sat nav.' },
  listenNarrator: { fa: 'به سؤال گوش کنید.', en: 'Listen to the question.' },
  watch: { fa: 'به جاده نگاه کنید.', en: 'Watch the road.' },
  answerAloud: { fa: 'با صدای بلند به انگلیسی جواب دهید.', en: 'Answer aloud in English.' },
  tapControl: { fa: 'کنترل درست را در خودرو لمس کنید.', en: 'Tap the right control in the car.' },
  chooseWay: { fa: 'مسیر درست را انتخاب کنید.', en: 'Choose where to go.' },
  chooseAnswer: { fa: 'جواب درست را انتخاب کنید.', en: 'Choose the right answer.' },
  correct: { fa: 'درست است.', en: 'Correct.' },
  unheard: { fa: 'صدایتان شنیده نشد. دوباره بگویید.', en: "We couldn't hear you. Say it again." },

  replay: { fa: 'دوباره بشنوید', en: 'Listen again' },
  showAnswer: { fa: 'نمایش جواب', en: 'Show the answer' },
  next: { fa: 'ادامه', en: 'Continue' },
  skip: { fa: 'رد شدن', en: 'Skip' },
  cannotAnswer: { fa: 'نمی‌توانم جواب بدهم', en: "I can't answer" },
  noMicrophone: { fa: 'ادامه بدون میکروفون', en: 'Continue without a microphone' },
  blockedMicrophone: {
    fa: 'میکروفون در دسترس نیست. آن را در تنظیمات مرورگر روشن کنید.',
    en: 'The microphone is off. Allow it in your browser settings.',
  },

  lookWithPhone: { fa: 'نگاه با چرخاندن گوشی', en: 'Look by turning the phone' },
  lookWithFinger: { fa: 'نگاه با انگشت', en: 'Look with a finger' },
  recentre: { fa: 'برگشت به روبه‌رو', en: 'Face forwards' },
  enterVr: { fa: 'ورود به واقعیت مجازی', en: 'Enter VR' },
  leaveVr: { fa: 'خروج از واقعیت مجازی', en: 'Leave VR' },

  sceneDone: { fa: 'این صحنه تمام شد.', en: 'Scene finished.' },
  again: { fa: 'دوباره', en: 'Practise again' },
  nextScene: { fa: 'صحنه بعد', en: 'Next scene' },
  allScenes: { fa: 'همه صحنه‌ها', en: 'All scenes' },

  broken: {
    fa: 'خودرو بارگذاری نشد. اینترنت خود را بررسی کنید و دوباره امتحان کنید.',
    en: "The car didn't load. Check your connection and try again.",
  },
  retry: { fa: 'تلاش دوباره', en: 'Try again' },
  speak: { fa: 'پاسخ دهید', en: 'Answer' },
  stop: { fa: 'تمام شد', en: 'Done' },
  sending: { fa: 'در حال بررسی…', en: 'Checking…' },
  speechProblem: { fa: 'نشد. دوباره امتحان کنید.', en: "That didn't work. Try again." },
})
export type Translate = ReturnType<typeof useStrings>
