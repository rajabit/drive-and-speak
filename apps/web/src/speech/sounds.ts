import type { Locale } from '../ui/locale'

/** How to make the English sounds that Persian does not have, or has in another form. */
export const SOUND_TIPS: Record<string, Record<Locale, string>> = {
  θ: {
    fa: 'نوک زبان را بین دندان‌ها بگذارید و فقط هوا بیرون بدهید؛ نه «س» و نه «ت».',
    en: 'Put the tip of your tongue between your teeth and blow. It is not "s" or "t".',
  },
  ð: {
    fa: 'نوک زبان را بین دندان‌ها بگذارید و صدا را بلرزانید؛ نه «ز» و نه «د».',
    en: 'Put the tip of your tongue between your teeth and use your voice. It is not "z" or "d".',
  },
  w: {
    fa: 'لب‌ها را گرد کنید، انگار می‌خواهید «او» بگویید. دندان به لب نمی‌خورد.',
    en: 'Round your lips as if to say "oo". Your teeth do not touch your lip.',
  },
  v: {
    fa: 'دندان‌های بالا آرام روی لب پایین بنشینند.',
    en: 'Rest your top teeth gently on your bottom lip.',
  },
  ŋ: {
    fa: 'صدا از بینی بیرون می‌آید و در آخر آن «گ» شنیده نمی‌شود.',
    en: 'Let the sound come through your nose, with no "g" at the end.',
  },
  r: {
    fa: 'زبان را کمی عقب ببرید و نگذارید به جایی بخورد؛ مثل «ر» فارسی نلرزد.',
    en: 'Pull your tongue back and let it touch nothing. Do not roll it.',
  },
  ɪ: {
    fa: 'کوتاه و شل است؛ آن را مثل «ای» کشیده نگویید.',
    en: 'Short and relaxed. Do not stretch it into "ee".',
  },
  iː: { fa: 'کشیده است؛ مثل «ای» و کمی طولانی‌تر.', en: 'Long. Smile and hold it.' },
  ʊ: {
    fa: 'کوتاه و شل است؛ آن را مثل «او» کشیده نگویید.',
    en: 'Short and relaxed. Do not stretch it into "oo".',
  },
  æ: {
    fa: 'مثل «اَ» است، ولی دهان را بازتر کنید.',
    en: 'Open your mouth wide, wider than for "e".',
  },
  ʌ: {
    fa: 'کوتاه است و دهان کمی باز می‌ماند؛ بین «اَ» و «آ».',
    en: 'Short, with your mouth a little open and relaxed.',
  },
  ɒ: {
    fa: 'کوتاه است؛ لب‌ها را کمی گرد کنید.',
    en: 'Short, with your lips slightly round.',
  },
  ə: {
    fa: 'خیلی کوتاه و ضعیف است؛ روی آن فشار نیاورید.',
    en: 'Very short and weak. Put no stress on it.',
  },
  ɜː: {
    fa: 'کشیده است؛ لب‌ها و زبان شل بمانند و «ر» نگویید.',
    en: 'Long, with lips and tongue relaxed. Do not say an "r".',
  },
}
