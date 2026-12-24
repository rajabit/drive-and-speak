/** Letters used on British plates. I and Q are left out because they look like numbers. */
const LETTERS = 'ABCDEFGHJKLMNOPRSTUVWXYZ'
/** Letters that no region uses at the start of a plate. */
const NOT_FIRST = 'JTUXZ'
/** Z never appears in the second place either. */
const NOT_SECOND = 'Z'

/** Digits also read as letters: "BO11 OCK" spells a word. 1 can stand for I or L. */
const LOOKALIKES = [
  { '0': 'O', '1': 'I', '3': 'E', '4': 'A', '5': 'S', '6': 'G', '7': 'T', '8': 'B' },
  { '0': 'O', '1': 'L', '3': 'E', '4': 'A', '5': 'S', '6': 'G', '7': 'T', '8': 'B' },
] as const
const RUDE =
  /ARS|ASS|BAL|BOL|BUM|COC|COK|CUM|CUN|DAM|DIC|DIE|DYK|FAG|FAN|FAT|FCK|FUC|FUK|FUX|GAY|GOD|GUN|HEL|HOR|JEW|JIZ|KIL|KKK|KNB|KNOB|NAZ|NGR|NIG|PAK|PED|PIS|POO|PRC|PUS|RAP|SEX|SHT|SLT|SLG|SUK|TIT|TRD|TWT|VAG|WAN|WNK|WOG|WTF|XXX/

const without = (excluded: string) => [...LETTERS].filter((c) => !excluded.includes(c)).join('')

/** A made-up British number plate in today's style, such as "AB12 CDE". */
export function randomPlate(random: () => number): string {
  const pick = (from: string) => from[Math.floor(random() * from.length)] ?? 'A'
  for (;;) {
    const area = pick(without(NOT_FIRST)) + pick(without(NOT_SECOND))
    // 02–26 for cars registered in March, 51–75 for September.
    const year = 2 + Math.floor(random() * 25)
    const age = String(random() < 0.5 ? year : Math.min(year + 50, 75)).padStart(2, '0')
    const last = pick(LETTERS) + pick(LETTERS) + pick(LETTERS)
    if (isClean(`${area}${age}${last}`)) return `${area}${age} ${last}`
  }
}

export function isClean(plate: string): boolean {
  const packed = plate.replace(' ', '')
  const spellings = LOOKALIKES.map((table) =>
    packed.replace(/\d/g, (digit) => (table as Record<string, string>)[digit] ?? digit),
  )
  return ![packed.replace(/\d/g, ''), ...spellings].some((text) => RUDE.test(text))
}
