/**
 * Draws every texture on the car: one atlas for small parts (flat finishes, dials, symbols, plates)
 * and tiling surfaces (fabric, moulded plastic, carpet, cast metal, tyre). Nothing is downloaded.
 * Writes PNGs and atlas.json, which tells the Blender scripts where each piece is.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const root = join(import.meta.dirname, '../..')
// sharp comes with the workspace but is not a direct dependency of the root package
const sharp = createRequire(join(root, 'node_modules/.pnpm/node_modules/'))('sharp')
const out = join(import.meta.dirname, 'out/textures')
mkdirSync(out, { recursive: true })

const SIZE = 2048

// ------------------------------------------------------------------ finishes
// name: [colour, roughness, metalness]
const swatches = {
  black: ['#0b0b0c', 0.75, 0],
  satin: ['#121314', 0.45, 0],
  gloss: ['#050506', 0.06, 0],
  charcoal: ['#26282b', 0.6, 0],
  grey: ['#54575b', 0.55, 0],
  light: ['#a9abad', 0.55, 0],
  white: ['#e9e9e6', 0.4, 0],
  chrome: ['#e6e8ea', 0.07, 1],
  silver: ['#b9bcc0', 0.3, 1],
  alloy: ['#8c9196', 0.42, 1],
  gunmetal: ['#33363a', 0.35, 0.9],
  steel: ['#7d7f82', 0.38, 1],
  rust: ['#54453c', 0.8, 0.5],
  cast: ['#6d6f70', 0.65, 0.85],
  mirror: ['#f4f6f8', 0.015, 1],
  rubber: ['#0d0d0d', 0.85, 0],
  seal: ['#060606', 0.7, 0],
  red: ['#b01016', 0.35, 0],
  redlens: ['#7c060a', 0.12, 0],
  amber: ['#d97800', 0.2, 0],
  orange: ['#ef7a12', 0.4, 0],
  yellow: ['#f4c20d', 0.4, 0],
  blue: ['#1459b8', 0.4, 0],
  pink: ['#d8447f', 0.3, 0],
  tank: ['#dcd8c8', 0.35, 0],
  cream: ['#e4dcb4', 0.35, 0],
  belt: ['#1d1e20', 0.7, 0],
  liner: ['#0f1011', 0.95, 0],
  reflector: ['#d6d9dc', 0.12, 1],
  copper: ['#8a4c2c', 0.35, 1],
  stitch: ['#a8232b', 0.8, 0],
  needle: ['#ff4a1c', 0.4, 0],
  // coloured by the mesh, with the moulded grain on top
  moulded: ['#ffffff', 0.64, 0],
}
const CELL = 32

// ------------------------------------------------------------------ drawings
const FONT = 'Alan Sans, DejaVu Sans, sans-serif'
const text = (x, y, size, s, fill = '#fff', extra = '') =>
  `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="700" fill="${fill}" text-anchor="middle" ${extra}>${s}</text>`
const line = (d, w = 6, c = '#fff', extra = '') =>
  `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${extra.includes('linecap') ? '' : 'stroke-linecap="round"'} stroke-linejoin="round" ${extra}/>`

/** Symbols as on real switches (ISO 2575), drawn in a 100 x 100 box. */
const icons = {
  hazard: (c) => line('M50 14 L90 84 L10 84 Z', 8, c) + line('M50 40 L68 71 L32 71 Z', 6, c),
  frontDemist: (c) =>
    line('M14 70 C30 60 70 60 86 70 L76 28 C62 20 38 20 24 28 Z', 6, c) +
    [36, 50, 64]
      .map(
        (x) =>
          line(`M${x} 88 C${x - 9} 76 ${x + 9} 68 ${x} 56 C${x - 7} 48 ${x + 5} 44 ${x} 36`, 5, c) +
          line(`M${x - 6} 43 L${x} 34 L${x + 6} 43`, 5, c),
      )
      .join(''),
  rearDemist: (c) =>
    line('M14 24 H86 V68 H14 Z', 6, c) +
    [34, 50, 66]
      .map(
        (x) =>
          line(`M${x} 88 C${x - 9} 76 ${x + 9} 68 ${x} 56 C${x - 7} 48 ${x + 5} 44 ${x} 36`, 5, c) +
          line(`M${x - 6} 43 L${x} 34 L${x + 6} 43`, 5, c),
      )
      .join(''),
  rearFog: (c) =>
    line('M38 22 C62 22 66 78 38 78 Z', 6, c) +
    [32, 46, 60, 74].map((y) => line(`M74 ${y - 4} L94 ${y - 4}`, 5, c)).join('') +
    line('M84 18 C78 30 90 38 84 50 C78 62 90 70 84 84', 5, c),
  dipped: (c) =>
    line('M56 22 C32 22 28 78 56 78 Z', 6, c, 'transform="matrix(-1 0 0 1 112 0)"') +
    [28, 42, 56, 70].map((y) => line(`M44 ${y} L14 ${y + 10}`, 5, c)).join(''),
  mainBeam: (c) =>
    line('M56 22 C32 22 28 78 56 78 Z', 7, c, 'transform="matrix(-1 0 0 1 112 0)"') +
    [26, 42, 58, 74].map((y) => line(`M44 ${y} L12 ${y}`, 6, c)).join(''),
  sidelight: (c) =>
    line('M44 28 C22 28 22 72 44 72 Z', 6, c) +
    line('M56 28 C78 28 78 72 56 72 Z', 6, c) +
    [36, 50, 64].map((y) => line(`M12 ${y} H4 M88 ${y} H96`, 5, c)).join(''),
  abs: (c) =>
    `<circle cx="50" cy="50" r="28" fill="none" stroke="${c}" stroke-width="6"/>` +
    line('M16 22 C4 40 4 60 16 78 M84 22 C96 40 96 60 84 78', 6, c) +
    text(50, 59, 25, 'ABS', c),
  arrows: (c) =>
    `<path d="M4 50 L26 28 V41 H44 V59 H26 V72 Z M96 50 L74 28 V41 H56 V59 H74 V72 Z" fill="${c}"/>`,
  arrowLeft: (c) => `<path d="M10 50 L46 18 V38 H88 V62 H46 V82 Z" fill="${c}"/>`,
  arrowRight: (c) => `<path d="M90 50 L54 18 V38 H12 V62 H54 V82 Z" fill="${c}"/>`,
  oil: (c) =>
    line(
      'M22 46 H62 L84 34 L88 40 L66 70 H28 Z M22 46 L10 40 V52 L25 62 M36 46 V38 M28 37 H46',
      6,
      c,
    ) + `<path d="M88 50 C94 60 94 66 88 66 C82 66 82 60 88 50" fill="${c}"/>`,
  coolant: (c) =>
    line('M50 14 V54 M50 22 H64 M50 34 H64', 7, c) +
    `<circle cx="50" cy="62" r="10" fill="${c}"/>` +
    line(
      'M12 72 C20 64 26 80 34 74 M66 74 C74 64 80 80 88 72 M12 88 C24 78 34 96 50 86 C64 78 76 96 88 86',
      6,
      c,
    ),
  brakeFluid: (c) =>
    `<circle cx="50" cy="50" r="28" fill="none" stroke="${c}" stroke-width="7"/>` +
    line('M50 34 V54', 9, c) +
    `<circle cx="50" cy="66" r="5" fill="${c}"/>` +
    line('M16 20 C2 40 2 60 16 80 M84 20 C98 40 98 60 84 80', 7, c),
  washer: (c) =>
    line('M10 78 C28 56 72 56 90 78 L78 92 C64 80 36 80 22 92 Z', 6, c) +
    line(
      'M50 66 V34 M50 34 C50 18 30 16 26 32 M50 34 C50 18 70 16 74 32',
      6,
      c,
      'stroke-dasharray="11 9"',
    ),
  wiper: (c) => line('M10 74 C28 44 72 44 90 74 L72 88 C60 78 40 78 28 88 Z M50 82 L30 50', 6, c),
  battery: (c) =>
    line(
      'M12 32 H88 V80 H12 Z M24 32 V22 H36 V32 M64 32 V22 H76 V32 M24 54 H38 M62 54 H76 M69 47 V61',
      6,
      c,
    ),
  bonnet: (c) =>
    line('M8 74 H24 M42 74 H66 M84 74 H94 V56 L70 50 L58 34 H34 L26 50 L8 54 V74', 6, c) +
    `<circle cx="33" cy="76" r="8" fill="none" stroke="${c}" stroke-width="6"/><circle cx="75" cy="76" r="8" fill="none" stroke="${c}" stroke-width="6"/>` +
    line('M72 48 L92 22', 6, c),
  windowUp: (c) => line('M16 80 V44 L36 20 H84 V80 Z M16 52 H84', 6, c),
  horn: (c) =>
    line('M14 42 H34 L74 22 V78 L34 58 H14 Z M84 36 C90 44 90 56 84 64 M26 58 V74 H36', 6, c),
  fuel: (c) =>
    line(
      'M22 86 V18 H58 V86 M14 86 H66 M30 28 H50 V46 H30 Z M58 52 C74 50 66 76 76 76 C86 76 82 60 82 44 L70 30',
      6,
      c,
    ),
  lock: (c) => line('M26 46 H74 V84 H26 Z M36 46 V32 C36 14 64 14 64 32 V46', 7, c),
}
const icon = (name, x, y, size, c = '#fff') =>
  `<g transform="translate(${x} ${y}) scale(${size / 100})">${icons[name](c)}</g>`

const polar = (cx, cy, r, deg) => {
  const a = ((deg - 90) * Math.PI) / 180
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
}
/** Dial from -130 to +130 degrees. `glow` leaves the background out. */
function dial({ max, step, minor, label, red, unit }, glow) {
  const at = (v) => -130 + (260 * v) / max
  let s = glow
    ? ''
    : `<defs><radialGradient id="d${max}"><stop offset="0" stop-color="#15171a"/><stop offset=".75" stop-color="#0c0d0f"/><stop offset=".97" stop-color="#050506"/><stop offset="1" stop-color="#2b2e32"/></radialGradient></defs><rect width="512" height="512" fill="#060607"/><circle cx="256" cy="256" r="252" fill="url(#d${max})"/>`
  s += `<circle cx="256" cy="256" r="246" fill="none" stroke="${glow ? '#3a4250' : '#5a5f66'}" stroke-width="2.5"/>`
  for (let v = 0; v <= max + 1e-6; v += minor) {
    const major = Math.abs(v / step - Math.round(v / step)) < 1e-6
    const [a, b] = polar(256, 256, 238, at(v))
    const [c, d] = polar(256, 256, major ? 206 : 222, at(v))
    s += line(
      `M${a} ${b} L${c} ${d}`,
      major ? 7 : 3,
      red && v >= red ? '#ff3b2f' : '#fff',
      'stroke-linecap="butt"',
    )
    if (major) {
      const [x, y] = polar(256, 256, max > 20 ? 172 : 170, at(v))
      s += text(
        x,
        y + (max > 20 ? 14 : 19),
        max > 20 ? 38 : 54,
        Math.round(v),
        red && v >= red ? '#ff5a4d' : '#fff',
      )
    }
  }
  if (red) {
    const [a, b] = polar(256, 256, 243, at(red))
    const [c, d] = polar(256, 256, 243, at(max))
    s += line(`M${a} ${b} A243 243 0 0 1 ${c} ${d}`, 9, '#ff3b2f', 'stroke-linecap="butt"')
  }
  return (
    s + text(256, 362, 34, label, '#dfe6ee') + (unit ? text(256, 396, 24, unit, '#9fb0c0') : '')
  )
}

function fuel(glow) {
  let s = glow ? '' : '<rect width="384" height="224" fill="#07080a"/>'
  s += icon('fuel', 158, 20, 68)
  for (let i = 0; i <= 8; i++)
    s += `<rect x="${52 + i * 32}" y="${i % 4 ? 128 : 116}" width="${i % 4 ? 5 : 8}" height="${i % 4 ? 22 : 34}" fill="${i === 0 ? '#ff3b2f' : '#fff'}"/>`
  s += `<rect x="54" y="158" width="190" height="12" fill="#8fd3ff"/><rect x="244" y="158" width="70" height="12" fill="#243040"/>`
  return s + text(56, 210, 34, 'E', '#ff5a4d') + text(312, 210, 34, 'F')
}

function info() {
  return (
    '<rect width="256" height="224" fill="#07080a"/>' +
    text(128, 48, 30, '10:24', '#e8f2ff') +
    text(128, 100, 24, '1428 mi', '#bcd0e4') +
    text(128, 150, 44, '8 °C', '#fff') +
    text(128, 196, 22, 'TRIP 24.6', '#8fa6bd')
  )
}

function map() {
  const road = (d, w) => line(d, w + 6, '#51606f') + line(d, w, '#7f8fa0')
  return (
    '<rect width="800" height="480" fill="#18222d"/>' +
    '<path d="M0 330 C140 290 210 400 330 480 H0 Z" fill="#1d3f33"/><path d="M560 0 H800 V130 C700 150 620 90 560 0" fill="#1d3f33"/>' +
    '<path d="M0 90 C160 60 260 150 420 120 S700 200 800 170 V215 C690 245 560 170 420 165 S160 110 0 140 Z" fill="#17466b"/>' +
    road('M-10 260 H810', 14) +
    road('M120 -10 C140 160 90 300 160 490', 10) +
    road('M640 -10 C600 160 680 330 610 490', 12) +
    road('M250 260 L330 490 M470 -10 L500 260 L540 490', 8) +
    line('M400 480 V330 C400 270 420 260 480 260 H640 C650 190 610 120 640 -10', 16, '#2f9bff') +
    '<circle cx="640" cy="260" r="34" fill="#18222d" stroke="#7f8fa0" stroke-width="16"/>' +
    '<path d="M400 372 L428 432 L400 416 L372 432 Z" fill="#fff" stroke="#0b5fb0" stroke-width="5"/>' +
    '<rect x="16" y="16" width="262" height="112" rx="14" fill="#0a5a34"/>' +
    `<g transform="translate(24 24) scale(.94)">${line('M22 84 V52 C22 34 34 30 48 30 H72 M58 14 L76 30 L58 46', 11)}</g>` +
    text(190, 66, 42, '200 yd') +
    text(190, 106, 27, 'High Street', '#d8f5e4') +
    '<rect y="424" width="800" height="56" fill="#0c1218"/>' +
    text(90, 462, 28, '10:24') +
    text(400, 462, 28, '12 min · 4.3 miles', '#d9e6f2') +
    '<circle cx="736" cy="70" r="46" fill="#fff" stroke="#d3121c" stroke-width="13"/>' +
    text(736, 86, 46, '30', '#111')
  )
}

/** Q is never issued in the last group, so this plate cannot belong to a real car. */
const PLATE = 'LC26 QRV'
/** UK plate characters as strokes: 79 mm tall, 50 mm wide, 14 mm thick, to the official proportions. */
const plateGlyphs = {
  L: 'M7 7 V72 H43',
  C: 'M43 22 C43 11 36 7 25 7 C13 7 7 13 7 26 V53 C7 66 13 72 25 72 C36 72 43 68 43 57',
  2: 'M7 22 C7 12 14 7 25 7 C37 7 43 13 43 23 C43 32 38 36 28 42 C14 50 7 56 7 72 H43',
  6: 'M42 18 C40 11 34 7 25 7 C13 7 7 15 7 28 V52 C7 65 13 72 25 72 C37 72 43 65 43 53 C43 41 37 35 26 35 C16 35 9 40 7 48',
  Q: 'M25 7 C13 7 7 13 7 26 V53 C7 66 13 72 25 72 C37 72 43 66 43 53 V26 C43 13 37 7 25 7 Z M26 50 L44 74',
  R: 'M7 72 V7 H26 C38 7 43 13 43 23 C43 34 38 40 26 40 H7 M27 40 L43 72',
  V: 'M7 7 V14 L22 72 H28 L43 14 V7',
}
function plate(colour) {
  let x = 27.5
  let s = `<rect width="520" height="111" fill="${colour}"/><rect x="3" y="3" width="514" height="105" rx="9" fill="none" stroke="#1a1a1a" stroke-width="1.6"/>`
  for (const ch of PLATE) {
    if (ch === ' ') {
      x += 33
      continue
    }
    s += `<g transform="translate(${x} 16)"><path d="${plateGlyphs[ch]}" fill="none" stroke="#0a0a0a" stroke-width="14" stroke-linejoin="miter" stroke-linecap="butt"/></g>`
    x += 61
  }
  return `<g transform="scale(${640 / 520} ${144 / 111})">${s}</g>`
}

const learner =
  '<rect width="256" height="256" rx="10" fill="#fdfdfb"/><path d="M74 38 H118 V176 H190 V218 H74 Z" fill="#d0121b"/>'
const face = (draw, bg = '#101113', w = 128, h = 128) =>
  `<rect width="${w}" height="${h}" fill="${bg}"/>${draw}`
const cap = (name, bg, fg) => face(icon(name, 24, 24, 80, fg), bg)

/** Honeycomb for the grilles. */
function honeycomb() {
  let s = '<rect width="256" height="256" fill="#020202"/>'
  const r = 18.475
  const h = 16
  for (let row = -1; row < 18; row++)
    for (let col = -1; col < 6; col++) {
      const cx = col * r * 3 + (row % 2 ? r * 1.5 : 0)
      const cy = row * h
      const p = [0, 60, 120, 180, 240, 300].map((a) => {
        const t = (a * Math.PI) / 180
        return `${cx + r * Math.cos(t)} ${cy + r * Math.sin(t)}`
      })
      s += `<path d="M${p.join('L')}Z" fill="none" stroke="#34373b" stroke-width="5"/>`
    }
  return s
}

function battery() {
  return (
    '<rect width="384" height="256" fill="#17191c"/><rect x="0" y="54" width="384" height="148" fill="#e9ebec"/><rect x="0" y="54" width="384" height="34" fill="#1f8a4c"/>' +
    text(192, 80, 26, 'BATTERY') +
    text(192, 140, 48, '12 V', '#17191c') +
    text(192, 180, 26, '60 Ah  540 A (EN)', '#17191c') +
    text(44, 42, 50, '+', '#ff3b30') +
    text(340, 40, 50, '–', '#fff') +
    text(192, 236, 22, 'Danger: acid. Keep flames away.', '#f4c20d', 'textLength="340"')
  )
}

const ignitionRing =
  '<rect width="128" height="128" fill="#0d0e0f"/><circle cx="64" cy="64" r="60" fill="#1b1d1f"/><circle cx="64" cy="64" r="30" fill="#0a0a0b"/>' +
  [
    ['0', -60],
    ['I', -20],
    ['II', 20],
    ['III', 60],
  ]
    .map(([s, a]) => {
      const [x, y] = polar(64, 64, 46, a)
      return text(x, y + 6, 17, s)
    })
    .join('')

const lightKnob =
  '<rect width="256" height="256" fill="#101113"/>' +
  [
    [text(20, 32, 34, 'O'), -70],
    [icon('sidelight', 0, 0, 44, '#7be08a'), -25],
    [icon('dipped', 0, 0, 44, '#7be08a'), 20],
    [text(20, 32, 24, 'AUTO'), 68],
  ]
    .map(([s, a]) => {
      const [x, y] = polar(128, 128, 98, a)
      return `<g transform="translate(${x - 22} ${y - 22})">${s}</g>`
    })
    .join('')

const gearGate =
  '<circle cx="64" cy="64" r="62" fill="#1b1d1f"/>' +
  line('M34 40 V88 M64 40 V88 M94 40 V64 M34 64 H94 M16 40 V64 H34', 5, '#e8ebee') +
  [
    [16, 34, 'R'],
    [36, 34, '1'],
    [36, 106, '2'],
    [64, 34, '3'],
    [64, 106, '4'],
    [94, 34, '5'],
  ]
    .map(([x, y, s]) => text(x, y, 20, s))
    .join('')

const prism = (() => {
  let s = '<rect width="256" height="256" fill="#8a0a10"/>'
  for (let x = 0; x < 256; x += 16)
    for (let y = 0; y < 256; y += 16)
      s += `<path d="M${x} ${y} L${x + 16} ${y} L${x + 8} ${y + 8} Z" fill="#c01820"/><path d="M${x} ${y + 16} L${x + 16} ${y + 16} L${x + 8} ${y + 8} Z" fill="#5c0509"/>`
  return s
})()

const emblem =
  '<circle cx="64" cy="64" r="62" fill="#d9dcdf"/><circle cx="64" cy="64" r="54" fill="#101214"/>' +
  line('M36 80 C44 40 60 36 64 64 C68 92 84 88 92 48', 11, '#d9dcdf')

const climate =
  '<rect width="512" height="128" fill="#0c0d0f"/>' +
  text(70, 80, 46, '19.5°', '#e8f2ff') +
  text(442, 80, 46, '19.5°', '#e8f2ff') +
  text(256, 50, 30, 'AUTO', '#7be08a') +
  line('M190 86 H322', 8, '#38414b') +
  line('M190 86 H258', 8, '#fff')

const stalkLeft =
  '<rect width="256" height="64" fill="#0f1011"/>' +
  icon('mainBeam', 20, 10, 44) +
  icon('arrows', 100, 8, 48) +
  icon('dipped', 190, 10, 44)
const stalkRight =
  '<rect width="256" height="64" fill="#0f1011"/>' +
  icon('wiper', 16, 10, 44) +
  text(108, 40, 22, 'INT') +
  text(156, 40, 22, 'LO') +
  text(196, 40, 22, 'HI') +
  icon('washer', 212, 12, 38)

const speedo = { max: 140, step: 20, minor: 5, label: 'mph' }
const revs = { max: 7, step: 1, minor: 0.25, label: 'x1000', unit: 'r/min', red: 6 }
// name: [width, height, base drawing, glowing drawing, roughness]
const decals = {
  speedometer: [512, 512, dial(speedo), dial(speedo, true), 0.35],
  revcounter: [512, 512, dial(revs), dial(revs, true), 0.35],
  satnav: [800, 480, map(), map(), 0.08],
  fuelgauge: [384, 224, fuel(), fuel(true), 0.2],
  info: [256, 224, info(), info(), 0.2],
  plateFront: [640, 144, plate('#f4f4ef'), '', 0.35],
  plateRear: [640, 144, plate('#f7c600'), '', 0.35],
  learner: [256, 256, learner, '', 0.4],
  honeycomb: [256, 256, honeycomb(), '', 0.4],
  battery: [384, 256, battery(), '', 0.45],
  climate: [512, 128, climate, climate, 0.12],
  hazard: [128, 128, face(icon('hazard', 16, 14, 96, '#ff2a22'), '#17181a'), '', 0.35],
  frontDemist: [128, 128, face(icon('frontDemist', 14, 12, 100)), '', 0.35],
  rearDemist: [128, 128, face(icon('rearDemist', 14, 12, 100)), '', 0.35],
  fogSwitch: [128, 128, face(icon('rearFog', 14, 14, 100, '#ffb020')), '', 0.35],
  windowSwitch: [128, 128, face(icon('windowUp', 24, 24, 80)), '', 0.4],
  lockSwitch: [128, 128, face(icon('lock', 28, 26, 72)), '', 0.4],
  lightKnob: [256, 256, lightKnob, '', 0.45],
  ignition: [128, 128, ignitionRing, '', 0.4],
  gearGate: [128, 128, gearGate, '', 0.3],
  bonnetRelease: [128, 128, face(icon('bonnet', 16, 14, 96)), '', 0.5],
  hornIcon: [128, 128, face(icon('horn', 24, 24, 80, '#c9ced3'), '#141517'), '', 0.5],
  oilCap: [128, 128, cap('oil', '#f4c20d', '#111'), '', 0.4],
  coolantCap: [128, 128, cap('coolant', '#101113', '#fff'), '', 0.4],
  brakeCap: [128, 128, cap('brakeFluid', '#f4c20d', '#111'), '', 0.4],
  washerCap: [128, 128, cap('washer', '#1459b8', '#fff'), '', 0.4],
  brakeText: [
    256,
    128,
    face(text(128, 58, 40, 'BRAKE', '#111') + text(128, 104, 40, 'FLUID', '#111'), '#f4c20d', 256),
    '',
    0.5,
  ],
  coolantText: [
    256,
    128,
    face(
      line('M16 26 H240 M16 104 H240', 6, '#7a1140') +
        text(210, 20, 18, 'MAX', '#7a1140') +
        text(210, 122, 18, 'MIN', '#7a1140') +
        text(118, 80, 40, 'COOLANT', '#7a1140'),
      '#d9a6b6',
      256,
    ),
    '',
    0.35,
  ],
  engineBadge: [
    384,
    96,
    face(text(192, 64, 48, '1.2  16V', '#d5d9dc', 'letter-spacing="6"'), '#141517', 384, 96),
    '',
    0.4,
  ],
  stalkLeft: [256, 64, stalkLeft, '', 0.5],
  stalkRight: [256, 64, stalkRight, '', 0.5],
  emblem: [128, 128, emblem, '', 0.2],
  prism: [256, 256, prism, '', 0.15],
  tMainBeam: [
    128,
    128,
    face(icon('mainBeam', 14, 14, 100, '#16283e'), '#08090b'),
    icon('mainBeam', 14, 14, 100),
    0.25,
  ],
  tAbs: [
    128,
    128,
    face(icon('abs', 14, 14, 100, '#3a2c0c'), '#08090b'),
    icon('abs', 14, 14, 100),
    0.25,
  ],
  tFog: [
    128,
    128,
    face(icon('rearFog', 14, 14, 100, '#3a2c0c'), '#08090b'),
    icon('rearFog', 14, 14, 100),
    0.25,
  ],
  tArrows: [
    256,
    128,
    face(
      icon('arrowLeft', 14, 14, 100, '#10331b') + icon('arrowRight', 142, 14, 100, '#10331b'),
      '#08090b',
      256,
    ),
    icon('arrowLeft', 14, 14, 100) + icon('arrowRight', 142, 14, 100),
    0.25,
  ],
  fuelLabel: [
    128,
    128,
    face(
      text(64, 54, 30, 'E10', '#111') + text(64, 88, 20, 'UNLEADED', '#111', 'textLength="104"'),
      '#fff',
    ),
    '',
    0.4,
  ],
}

// ------------------------------------------------------------------ atlas
const place = {}
const uv = (x, y, w, h) => [x / SIZE, 1 - (y + h) / SIZE, (x + w) / SIZE, 1 - y / SIZE]
let base = ''
let glow = ''
let orm = ''
const defs = []
Object.entries(swatches).forEach(([name, [colour, rough, metal]], i) => {
  const x = (i % 60) * CELL
  const y = Math.floor(i / 60) * CELL
  base += `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" fill="${colour}"/>`
  orm += `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" fill="rgb(255,${Math.round(rough * 255)},${Math.round(metal * 255)})"/>`
  const [u, v] = uv(x + CELL / 2, y + CELL / 2, 0, 0)
  place[name] = [u, v, u, v]
})
let shelf = { x: 0, y: CELL + 8, h: 0 }
const PAD = 8
for (const [name, [w, h, art, lit, rough]] of Object.entries(decals).sort(
  (a, b) => b[1][1] - a[1][1],
)) {
  if (shelf.x + w + PAD > SIZE) shelf = { x: 0, y: shelf.y + shelf.h + PAD, h: 0 }
  const { x, y } = shelf
  shelf.x += w + PAD
  shelf.h = Math.max(shelf.h, h)
  if (y + h > SIZE) throw new Error(`atlas is full at ${name}`)
  defs.push(`<clipPath id="c-${name}"><rect width="${w}" height="${h}"/></clipPath>`)
  const put = (s) => `<g transform="translate(${x} ${y})" clip-path="url(#c-${name})">${s}</g>`
  base += put(art)
  if (lit) glow += put(lit)
  orm += `<rect x="${x - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}" fill="rgb(255,${Math.round(rough * 255)},0)"/>`
  // half a texel in, so neighbours never bleed
  place[name] = uv(x + 0.5, y + 0.5, w - 1, h - 1)
}
const svg = (body, bg) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><defs>${defs.join('')}</defs><rect width="100%" height="100%" fill="${bg}"/>${body}</svg>`,
  )
const save = (image, name) =>
  image
    .removeAlpha()
    .png()
    .toFile(join(out, `${name}.png`))
await Promise.all([
  save(sharp(svg(base, '#0b0b0c'), { unlimited: true }), 'atlas-colour'),
  save(sharp(svg(orm, 'rgb(255,190,0)')), 'atlas-orm'),
  save(sharp(svg(glow, '#000')), 'atlas-glow'),
])
writeFileSync(join(out, 'atlas.json'), JSON.stringify(place, null, 1))
console.log(`atlas: used ${shelf.y + shelf.h} of ${SIZE} rows`)

// ------------------------------------------------------------------ tiling surfaces
let seed = 7
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 2 ** 32
}
/** Smooth noise that repeats every n pixels, `cells` bumps across. */
function noise(n, cells, cellsV = cells) {
  const g = Float32Array.from({ length: cells * cellsV }, random)
  const at = (i, j) =>
    g[(((j % cellsV) + cellsV) % cellsV) * cells + (((i % cells) + cells) % cells)]
  const ease = (t) => t * t * (3 - 2 * t)
  const f = new Float32Array(n * n)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x / n) * cells
      const v = (y / n) * cellsV
      const i = Math.floor(u)
      const j = Math.floor(v)
      const a = ease(u - i)
      const b = ease(v - j)
      f[y * n + x] =
        (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
        (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
    }
  return f
}
/** Distance to the nearest and second nearest of scattered points: leather-like cells. */
function cells(n, count) {
  const k = count
  const p = Array.from({ length: k * k }, () => [random(), random()])
  const f = new Float32Array(n * n)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x / n) * k
      const v = (y / n) * k
      let a = 9
      let b = 9
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const i = Math.floor(u) + di
          const j = Math.floor(v) + dj
          const [px, py] = p[((j + k) % k) * k + ((i + k) % k)]
          const d = Math.hypot(i + px - u, j + py - v)
          if (d < a) [a, b] = [d, a]
          else if (d < b) b = d
        }
      f[y * n + x] = Math.min(1, (b - a) * 2.2)
    }
  return f
}
const raw = (data, n, channels) =>
  sharp(Buffer.from(data), { raw: { width: n, height: n, channels } })
function normalMap(height, n, strength) {
  const px = new Uint8Array(n * n * 3)
  const at = (x, y) => height[((y + n) % n) * n + ((x + n) % n)]
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength
      const l = 1 / Math.hypot(dx, dy, 1)
      const k = (y * n + x) * 3
      px[k] = (dx * l * 0.5 + 0.5) * 255
      px[k + 1] = (dy * l * 0.5 + 0.5) * 255
      px[k + 2] = (l * 0.5 + 0.5) * 255
    }
  return raw(px, n, 3)
}
function grey(f, n, low, high) {
  const px = new Uint8Array(n * n * 3)
  for (let i = 0; i < n * n; i++)
    px.fill(Math.max(0, Math.min(1, low + (high - low) * f[i])) * 255, i * 3, i * 3 + 3)
  return raw(px, n, 3)
}
/** Roughness in green, as glTF wants it; no metal unless given. */
function rough(f, n, low, high, metal = 0) {
  const px = new Uint8Array(n * n * 3)
  for (let i = 0; i < n * n; i++) {
    px[i * 3] = 255
    px[i * 3 + 1] = Math.max(0, Math.min(1, low + (high - low) * f[i])) * 255
    px[i * 3 + 2] = metal * 255
  }
  return raw(px, n, 3)
}
const mix = (n, ...pairs) => {
  const f = new Float32Array(n * n)
  for (const [g, k] of pairs) for (let i = 0; i < f.length; i++) f[i] += g[i] * k
  return f
}
const N = 512

// seat cloth: over-under weave of two yarns with a little fluff
{
  const f = new Float32Array(N * N)
  const c = new Float32Array(N * N)
  const threads = 32
  const fuzz = noise(N, 128)
  const slub = noise(N, 6, 64)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = (x / N) * threads
      const v = (y / N) * threads
      const i = Math.floor(u)
      const j = Math.floor(v)
      const over = (i + 2 * j) % 4 < 2 // twill
      const a = Math.sin((u - i) * Math.PI)
      const b = Math.sin((v - j) * Math.PI)
      const h = over ? a * (0.55 + 0.45 * b) : b * (0.55 + 0.45 * a) * 0.9
      const k = y * N + x
      f[k] = h + fuzz[k] * 0.25
      c[k] = 0.62 + 0.3 * h + (over ? 0.1 : -0.06) + 0.12 * (fuzz[k] - 0.5) + 0.1 * (slub[k] - 0.5)
    }
  await save(normalMap(f, N, 2.2), 'fabric-normal')
  await save(grey(c, N, 0, 1), 'fabric-colour')
}
// moulded, soft-touch plastic: fine leather-like cells
{
  const f = mix(N, [cells(N, 40), 0.7], [noise(N, 90), 0.35], [noise(N, 12), 0.2])
  await save(normalMap(f, N, 1.5), 'plastic-normal')
}
// carpet and roof lining: short felted fibre
{
  const f = mix(N, [noise(N, 200), 0.7], [noise(N, 90), 0.5], [noise(N, 24), 0.25])
  await save(normalMap(f, N, 1.8), 'felt-normal')
  await save(grey(f, N, 0.7, 0.95), 'felt-colour')
}
// sand-cast and die-cast metal, with stains
{
  const stain = mix(N, [noise(N, 5), 0.6], [noise(N, 14), 0.4])
  await save(normalMap(mix(N, [noise(N, 120), 0.6], [noise(N, 50), 0.4]), N, 1.3), 'cast-normal')
  await save(rough(stain, N, 0.35, 0.8, 0.85), 'cast-orm')
  await save(grey(stain, N, 0.62, 1.05), 'cast-colour')
}
// paint: a metallic flake too small to see singly, and orange peel
{
  const n = 256
  const peel = mix(n, [noise(n, 9), 1])
  const flake = noise(n, 256)
  await save(normalMap(mix(n, [peel, 0.1], [flake, 0.16]), n, 1), 'paint-normal')
}
// tyre: side wall seen square on, with one block of tread drawn in the hub's place
{
  const n = 1024
  const c = n / 2
  const ring = (r, w, k) =>
    `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="rgb(${k},${k},${k})" stroke-width="${w}"/>`
  const around = (s, r, size, start, k, gap = 1.02) => {
    let a = start
    return [...s]
      .map((ch) => {
        const w =
          ch === ' '
            ? size * 0.4
            : size * (/[MW]/.test(ch) ? 0.86 : /[I1/.]/.test(ch) ? 0.36 : 0.66)
        const half = ((w * gap) / 2 / r) * (180 / Math.PI)
        a += half
        const t = `<g transform="rotate(${a} ${c} ${c})">${text(c, c - r, size, ch, `rgb(${k},${k},${k})`)}</g>`
        a += half
        return t
      })
      .join('')
  }
  let s =
    `<rect width="${n}" height="${n}" fill="#808080"/>` +
    ring(502, 14, 150) +
    ring(480, 3, 200) +
    ring(376, 10, 170) +
    ring(362, 4, 90)
  for (let a = 0; a < 360; a += 2) {
    const [x0, y0] = polar(c, c, 474, a)
    const [x1, y1] = polar(c, c, 458, a)
    s += line(`M${x0} ${y0} L${x1} ${y1}`, 4, 'rgb(170,170,170)')
  }
  s +=
    around('LEARNLINE', 404, 50, -32, 235) +
    around('195/50 R17 88V', 408, 36, 152, 225) +
    around('TUBELESS RADIAL', 412, 22, 70, 200) +
    around('TWI  E11  0246817', 412, 22, 250, 200)
  // tread tile: 320 px square in the middle; runs left to right round the tyre
  const t = c - 160
  s += `<g transform="translate(${t} ${t})"><rect width="320" height="320" fill="#d0d0d0"/>`
  for (const y of [70, 128, 192, 250])
    s += `<rect y="${y - 6}" width="320" height="12" fill="#101010"/>`
  for (let i = -1; i < 5; i++) {
    const x = i * 80
    s +=
      line(`M${x + 6} -6 C${x + 16} 30 ${x + 30} 50 ${x + 44} 66`, 9, '#181818') +
      line(`M${x + 44} 254 C${x + 58} 270 ${x + 72} 290 ${x + 82} 326`, 9, '#181818')
    s += line(
      `M${x + 20} 76 L${x + 44} 122 M${x + 60} 76 L${x + 84} 122 M${x + 20} 244 L${x + 44} 198 M${x + 60} 244 L${x + 84} 198`,
      4,
      '#383838',
    )
    s += line(
      `M${x + 10} 134 L${x + 34} 160 L${x + 10} 186 M${x + 50} 134 L${x + 74} 160 L${x + 50} 186`,
      4,
      '#404040',
    )
  }
  s += '</g>'
  const { data } = await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}">${s}</svg>`),
  )
    .removeAlpha()
    .blur(1.1)
    .raw()
    .toBuffer({ resolveWithObject: true })
  const grain = noise(n, 256)
  const h = new Float32Array(n * n)
  for (let i = 0; i < h.length; i++) h[i] = data[i * 3] / 255 + grain[i] * 0.03
  await save(normalMap(h, n, 3.2), 'tyre-normal')
  // grooves stay dark, raised rubber is a little worn
  await save(grey(h, n, 0.35, 1.05), 'tyre-colour')
  const tile = 320 / n
  writeFileSync(join(out, 'tyre.json'), JSON.stringify({ tile, wall: 0.5 }))
}
console.log(`textures written to ${out}`)
