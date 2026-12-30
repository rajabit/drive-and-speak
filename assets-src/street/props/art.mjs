/**
 * Draws the flat artwork (sign faces, pillar box) as vectors into out/props/.work/shared.
 * The lettering is our own, shaped after the road alphabet, so no font file is involved.
 */
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const root = join(import.meta.dirname, '../../..')
const sharp = createRequire(join(root, 'node_modules/.pnpm/node_modules/'))('sharp')
sharp.concurrency(4)
const work = join(root, 'assets-src/street/out/props/.work/shared')
mkdirSync(work, { recursive: true })

const W = 17 // stroke weight for a cap height of 100
const half = W / 2
const stroke = (d) =>
  `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${W}" stroke-linejoin="miter" stroke-miterlimit="6"/>`
const bar = (x, y, w, h) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="currentColor"/>`
const oval = (w) =>
  stroke(`M${half} 50C${half} -5.5 ${w - half} -5.5 ${w - half} 50S${half} 105.5 ${half} 50Z`)

/** [advance width, drawing]; strokes run past the box and are cut to it, giving flat ends. */
const GLYPHS = {
  A: [78, stroke(`M2 112L39 6L76 112`) + bar(20, 64, 38, 14)],
  E: [58, bar(0, 0, W, 100) + bar(0, 0, 58, 15.5) + bar(0, 42, 52, 15) + bar(0, 84.5, 58, 15.5)],
  G: [76, stroke(`M70 24C64 12 54 8 42 8C21 8 9 26 9 50S21 92 43 92C54 92 63 89 68 83V54H42`)],
  I: [17, bar(0, 0, W, 100)],
  L: [56, bar(0, 0, W, 100) + bar(0, 84.5, 56, 15.5)],
  M: [88, stroke(`M${half} 112V8L44 66L${88 - half} 8V112`)],
  N: [72, stroke(`M${half} 112V4L${72 - half} 96V-12`)],
  O: [78, oval(78)],
  V: [76, stroke(`M2 -12L38 92L74 -12`)],
  W: [112, stroke(`M3 -12L31 93L56 6L81 93L109 -12`)],
  Y: [74, stroke(`M2 -10L37 52L72 -10`) + stroke(`M37 48V112`)],
  Z: [66, bar(2, 0, 62, 15.5) + bar(0, 84.5, 66, 15.5) + stroke(`M55 10L12 90`)],
  0: [66, oval(66)],
  2: [
    62,
    stroke(`M10 28C12 14 20 8.5 32 8.5S53 17 53 31C53 45 38 57 10 92`) + bar(4, 84.5, 58, 15.5),
  ],
  C: [70, stroke(`M66 22C60 12 51 8 41 8C20 8 9 26 9 50S20 92 42 92C52 92 61 88 67 77`)],
  F: [56, bar(0, 0, W, 100) + bar(0, 0, 56, 15.5) + bar(0, 44, 50, 15)],
  P: [64, bar(0, 0, W, 100) + stroke(`M10 8H34C49 8 55 17 55 29S49 50 34 50H10`)],
  S: [
    62,
    stroke(
      `M54 20C49 11 41 8 31 8C18 8 10 16 10 27C10 39 20 44 32 48C46 52 53 59 53 72C53 84 43 92 31 92C20 92 12 88 7 79`,
    ),
  ],
  T: [62, bar(0, 0, 62, 15.5) + bar(22.5, 0, W, 100)],
  ' ': [40, ''],
}

let clip = 0
/** A line of capitals `cap` pixels high, centred on (cx, cy). `fit`: the widest it may be. */
function words(text, cx, cy, cap, { colour = '#0b0b0c', gap = 13, fit } = {}) {
  const letters = [...text].map((c) => GLYPHS[c])
  const width = letters.reduce((n, [w]) => n + w + gap, -gap)
  const k = cap / 100
  const squeeze = fit ? Math.min(1, fit / (width * k)) : 1
  let x = 0
  const body = letters
    .map(([w, art]) => {
      const id = `c${clip++}`
      const g = `<clipPath id="${id}"><rect x="-4" y="0" width="${w + 8}" height="100"/></clipPath><g transform="translate(${x} 0)"><g clip-path="url(#${id})">${art}</g></g>`
      x += w + gap
      return g
    })
    .join('')
  return `<g color="${colour}" transform="translate(${cx - (width * k * squeeze) / 2} ${cy - cap / 2}) scale(${k * squeeze} ${k})">${body}</g>`
}

const svg = (w, h, body) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`)

// ---------------------------------------------------------------- signs, 1024 x 1024
// give way: 750 mm side, drawn 512 px wide. 20 zone: 600 x 750 mm. Street name: 900 x 225 mm.
// Below them: roundabout ahead (750 mm side, 340 px), turn left (600 mm across), a 550 mm chevron.
const triangle = (inset, colour) => {
  // corners of the inverted triangle, moved in along the bisectors
  const h = 443.4
  const pts = [
    [inset * Math.sqrt(3), inset],
    [512 - inset * Math.sqrt(3), inset],
    [256, h - inset * 2],
  ]
  return `<path d="M${pts.join('L')}Z" fill="${colour}" stroke="${colour}" stroke-width="10" stroke-linejoin="round"/>`
}
/** One of three arrows that chase each other clockwise round (cx, cy). */
const chasing = (cx, cy, r, from) => {
  const at = (deg, out = r) => {
    const a = (deg * Math.PI) / 180
    return `${cx + out * Math.sin(a)} ${cy - out * Math.cos(a)}`
  }
  return `<path d="M${at(from)}A${r} ${r} 0 0 1 ${at(from + 68)}" fill="none" stroke="#0b0b0c" stroke-width="17"/>
  <path d="M${at(from + 66, r - 23)}L${at(from + 104)}L${at(from + 66, r + 23)}Z" fill="#0b0b0c"/>`
}
const warning = (inset, colour) => {
  const h = 294.4
  const pts = [
    [170, inset * 2],
    [340 - inset * Math.sqrt(3), h - inset],
    [inset * Math.sqrt(3), h - inset],
  ]
  return `<path d="M${pts.join('L')}Z" fill="${colour}" stroke="${colour}" stroke-width="8" stroke-linejoin="round"/>`
}
const signs =
  `<rect width="1024" height="1024" fill="#8d9296"/>` +
  `<g>${triangle(5, '#e9e9e4')}${triangle(10, '#c01122')}${triangle(48, '#f2f2ee')}` +
  words('GIVE', 256, 94, 54) +
  words('WAY', 256, 164, 54, { gap: 9 }) +
  `</g>` +
  `<g transform="translate(512 0)"><rect x="2" y="2" width="396" height="496" rx="26" fill="#f2f2ee"/>` +
  `<circle cx="200" cy="190" r="165" fill="#c01122"/><circle cx="200" cy="190" r="128" fill="#f4f4f0"/>` +
  words('20', 200, 190, 138, { gap: 10 }) +
  words('ZONE', 200, 421, 84) +
  `</g>` +
  `<g transform="translate(0 460)">${warning(4, '#e9e9e4')}${warning(8, '#c01122')}${warning(33, '#f2f2ee')}` +
  [20, 140, 260].map((from) => chasing(170, 198, 46, from)).join('') +
  `</g>` +
  `<g transform="translate(512 508)"><circle cx="128" cy="128" r="126" fill="#f2f2ee"/><circle cx="128" cy="128" r="119" fill="#0b4c9c"/>` +
  `<path d="M34 128L112 58V103H212V153H112V198Z" fill="#f4f4f0"/></g>` +
  `<g transform="translate(768 508)"><rect width="256" height="256" fill="#141416"/>` +
  `<path d="M150 16H236L124 128L236 240H150L38 128Z" fill="#f2f2ee"/></g>` +
  `<g transform="translate(0 768)"><rect width="1024" height="256" fill="#f1f1ec"/>` +
  `<rect x="14" y="14" width="996" height="228" rx="10" fill="none" stroke="#111214" stroke-width="10"/>` +
  words('MILL LANE', 512, 128, 118, { gap: 17, fit: 880 }) +
  `</g>`
await sharp(svg(1024, 1024, signs))
  .removeAlpha()
  .png()
  .toFile(join(work, 'signs-art.png'))

// ---------------------------------------------------------------- pillar box, 1024 x 1024
// Top 1024 x 768: the column unrolled, x once round (front in the middle), y from z = 1.36 m down
// to z = 0.14 m. Below: plain red (cap) and black (plinth).
const circ = Math.PI * 0.49
const px = (metres) => (metres / circ) * 1024
const py = (z) => ((1.36 - z) / 1.22) * 768
const box = (cx, z0, z1, w, fill, extra = '') =>
  `<rect x="${512 + px(cx) - px(w / 2)}" y="${py(z1)}" width="${px(w)}" height="${py(z0) - py(z1)}" fill="${fill}" ${extra}/>`
const red = '#b4121b'
const shadow = '#560509'
const light = '#dd4a4a'
let pillar = `<rect width="1024" height="1024" fill="${red}"/>`
// door: a dark joint with a lit edge beside it
pillar +=
  box(0.003, 0.2, 1.1, 0.37, 'none', `rx="12" stroke="${light}" stroke-width="3"`) +
  box(0, 0.203, 1.103, 0.37, 'none', `rx="12" stroke="${shadow}" stroke-width="4"`)
// posting slot under its hood (the hood itself is modelled)
pillar += box(0, 1.19, 1.225, 0.27, '#160203', 'rx="7"')
pillar += box(0, 1.182, 1.19, 0.29, light)
// collection plate: white card in a frame, ruled lines of small print
pillar += box(0, 0.79, 1.07, 0.22, shadow, 'rx="6"') + box(0, 0.8, 1.06, 0.2, '#e9e6da')
pillar += box(0, 1.012, 1.045, 0.17, '#1b1b1d') + box(-0.035, 0.955, 0.995, 0.06, '#1b1b1d')
for (let k = 0; k < 9; k++) {
  const z = 0.93 - k * 0.0135
  pillar += box(-0.03 + (k % 3) * 0.006, z, z + 0.005, 0.1 - (k % 3) * 0.012, '#55545a')
  pillar += box(0.06, z, z + 0.005, 0.045, '#55545a')
}
// lock, and the maker's plate low down
pillar += `<circle cx="${512 + px(0.14)}" cy="${py(0.66)}" r="11" fill="${shadow}"/><circle cx="${512 + px(0.14)}" cy="${py(0.66)}" r="5" fill="#c9a86a"/>`
pillar += box(0, 0.3, 0.345, 0.15, 'none', `rx="5" stroke="${shadow}" stroke-width="3"`)
pillar += `<rect y="768" width="1024" height="128" fill="${red}"/><rect y="896" width="1024" height="128" fill="#131315"/>`
// POST OFFICE cast into the band under the cap: a lit edge above each stroke, a shaded one below
for (const [dy, colour] of [
  [-2, '#e2544f'],
  [2.5, shadow],
  [0, '#bf1a22'],
])
  pillar += `<g transform="translate(512 ${802 + dy}) scale(0.68 1)">${words('POST OFFICE', 0, 0, 36, { colour, gap: 16 })}</g>`
await sharp(svg(1024, 1024, pillar))
  .removeAlpha()
  .png()
  .toFile(join(work, 'postbox-art.png'))
