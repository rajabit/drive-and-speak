/** Clean drawings of the decals sheet: out/decals-clean.png. tiles.py wears them down. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const root = join(import.meta.dirname, '../..')
const sharp = createRequire(join(root, 'node_modules/.pnpm/node_modules/'))('sharp')
const out = join(import.meta.dirname, 'out')
mkdirSync(out, { recursive: true })
const { size, density, placed } = JSON.parse(readFileSync(join(out, 'decals.json'), 'utf8'))

const grid = (w, h, n, m, draw) =>
  Array.from({ length: n * m }, (_, i) =>
    draw(((i % n) * w) / n, (Math.floor(i / n) * h) / m, w / n, h / m),
  ).join('')
const iron = '#4a4642'
/** Lettering for the painted board over a shop. */
const board = (w, h, letters, size, words) =>
  `<text x="${w / 2}" y="${h * (0.5 + size * 0.33)}" font-family="Liberation Serif" font-weight="bold" font-size="${h * size}" text-anchor="middle" fill="${letters}">${words}</text>`
const plain = (x, y, size, colour, words) =>
  `<text x="${x}" y="${y}" font-family="Liberation Sans" font-weight="bold" font-size="${size}" text-anchor="middle" fill="${colour}">${words}</text>`
/** Drawn in pixels of the item's own box, top left at 0, 0. */
const draw = {
  white: (w, h) => `<rect width="${w}" height="${h}" fill="#e6e5df"/>`,
  yellow: (w, h) => `<rect width="${w}" height="${h}" fill="#d8b13c"/>`,
  tar: (w, h) => `<rect width="${w}" height="${h}" fill="#1d1d1f"/>`,
  roundel: (w, h) => {
    const s = w / 100
    return `<g transform="scale(${s} ${h / 100})" fill="none" stroke="#e6e5df">
      <ellipse cx="50" cy="50" rx="45" ry="46.5" stroke-width="7"/>
      <path d="M 25 40 C 25 28 46 28 46 40 C 46 50 26 60 26 70 L 47 70" stroke-width="7"/>
      <ellipse cx="65" cy="51" rx="10" ry="19" stroke-width="7"/></g>`
  },
  manhole: (w, h) => `<rect width="${w}" height="${h}" rx="5" fill="#6d6b67"/>
    <rect x="9" y="9" width="${w - 18}" height="${h - 18}" fill="#23211f"/>
    <rect x="13" y="13" width="${w - 26}" height="${h - 26}" fill="${iron}"/>
    ${grid(w - 34, h - 34, 11, 11, (x, y, a, b) => `<rect x="${17 + x + 2}" y="${17 + y + 2}" width="${a - 4}" height="${b - 4}" rx="2" fill="${(Math.round(x / a) + Math.round(y / b)) % 2 ? '#5d5852' : '#3a3734'}"/>`)}
    <rect x="${w / 2 - 14}" y="15" width="28" height="9" fill="#1c1a18"/><rect x="${w / 2 - 14}" y="${h - 24}" width="28" height="9" fill="#1c1a18"/>`,
  'manhole-long': (w, h) => `<rect width="${w}" height="${h}" fill="#7b7973"/>
    ${[0, 1].map((i) => `<rect x="${8 + (i * (w - 12)) / 2}" y="8" width="${(w - 20) / 2}" height="${h - 16}" fill="#2a2826"/><rect x="${11 + (i * (w - 12)) / 2}" y="11" width="${(w - 20) / 2 - 6}" height="${h - 22}" fill="#8f8b83"/>`).join('')}`,
  gully: (w, h) => `<rect width="${w}" height="${h}" fill="${iron}"/>
    ${grid(w - 14, h - 14, 2, 9, (x, y, a, b) => `<rect x="${7 + x + 3}" y="${7 + y + 2}" width="${a - 6}" height="${b - 4.5}" fill="#0c0b0a"/>`)}`,
  crack: () => '',
  weeds: () => '',
  leaves: () => '',
  nameplate: (w, h) => `<rect width="${w}" height="${h}" fill="#17181a"/>
    <rect x="5" y="5" width="${w - 10}" height="${h - 10}" fill="#eceae2"/>
    <text x="${w / 2}" y="${h * 0.68}" font-family="Liberation Sans" font-weight="bold" font-size="${h * 0.5}" text-anchor="middle" textLength="${w * 0.88}" fill="#17181a">LARKSPUR ROAD</text>`,
  'fascia-shop': (w, h) => board(w, h, '#ece4cf', 0.62, 'GENERAL STORE'),
  'fascia-pub': (w, h) => board(w, h, '#d2ad5e', 0.78, 'FREE HOUSE'),
  'hall-name': (w, h) => board(w, h, '#e9e4d2', 0.86, 'CHURCH HALL'),
  'centre-name': (w, h) =>
    `<rect width="${w}" height="${h}" fill="#e9e8e2"/><rect x="5" y="5" width="${w - 10}" height="${h - 10}" fill="none" stroke="#1d3c5e" stroke-width="3"/>${plain(w / 2, h * 0.67, h * 0.5, '#1d3c5e', 'Driving Test Centre')}`,
  'centre-way': (w, h) =>
    `<rect width="${w}" height="${h}" fill="#f1f1ec"/><rect x="5" y="5" width="${w - 10}" height="${h - 10}" rx="5" fill="none" stroke="#17181a" stroke-width="4"/>${plain(w / 2, h * 0.65, h * 0.42, '#17181a', 'Test centre')}`,
  'centre-bays': (w, h) =>
    `<rect width="${w}" height="${h}" fill="#f1f1ec"/><rect x="5" y="5" width="${w - 10}" height="${h - 10}" rx="5" fill="none" stroke="#17181a" stroke-width="3"/>${['Test vehicles', 'only'].map((line, i) => plain(w / 2, h * (0.45 + i * 0.29), h * 0.2, '#17181a', line)).join('')}`,
  pubsign: (w, h) => `<rect width="${w}" height="${h}" fill="#1f3a2e"/>
    <rect x="7" y="7" width="${w - 14}" height="${h - 14}" fill="#c69c4c"/>
    <rect x="11" y="11" width="${w - 22}" height="${h - 22}" fill="#9cb7c0"/>
    <circle cx="${w * 0.72}" cy="${h * 0.24}" r="13" fill="#ecd9a0"/>
    <path d="M11 ${h * 0.7}Q${w * 0.35} ${h * 0.56} ${w * 0.6} ${h * 0.66}T${w - 11} ${h * 0.62}V${h - 11}H11Z" fill="#5d7238"/>
    <path d="M11 ${h * 0.84}Q${w * 0.5} ${h * 0.72} ${w - 11} ${h * 0.86}V${h - 11}H11Z" fill="#7f9147"/>
    <path d="M${w * 0.44} ${h * 0.8}C${w * 0.48} ${h * 0.68} ${w * 0.46} ${h * 0.6} ${w * 0.42} ${h * 0.5}H${w * 0.56}C${w * 0.52} ${h * 0.6} ${w * 0.52} ${h * 0.7} ${w * 0.57} ${h * 0.8}Z" fill="#4a3524"/>
    ${[
      [0.32, 0.42, 21],
      [0.5, 0.3, 25],
      [0.67, 0.42, 21],
      [0.42, 0.45, 19],
      [0.58, 0.46, 19],
      [0.36, 0.33, 17],
      [0.63, 0.32, 17],
    ]
      .map(
        ([x, y, r], i) =>
          `<circle cx="${w * x}" cy="${h * y}" r="${r}" fill="${i % 2 ? '#3d5a2b' : '#4b6b33'}"/>`,
      )
      .join('')}`,
  railing: (w, h) => {
    const bar = (i) => (i + 0.5) * (w / 8)
    return `<rect y="22" width="${w}" height="7" fill="#17181a"/><rect y="${h - 14}" width="${w}" height="7" fill="#17181a"/>
    ${Array.from({ length: 8 }, (_, i) => `<path d="M${bar(i) - 2.4} ${h}V12L${bar(i)} 0L${bar(i) + 2.4} 12V${h}Z" fill="#1b1c1f"/>`).join('')}`
  },
  meter: (w, h) => `<rect width="${w}" height="${h}" fill="#bdbbb3"/>
    <rect x="4" y="4" width="${w - 8}" height="${h - 8}" fill="#e3e1d9"/>
    <rect x="9" y="${h * 0.45}" width="8" height="14" rx="3" fill="#77756f"/>`,
  alarm: (w, h) => `<path d="M0 0H${w}V${h * 0.6}L${w / 2} ${h}L0 ${h * 0.6}Z" fill="#c9ccd0"/>
    <path d="M4 4H${w - 4}V${h * 0.57}L${w / 2} ${h - 5}L4 ${h * 0.57}Z" fill="#2f4f8f"/>`,
  vent: (w, h) => `<rect width="${w}" height="${h}" fill="#8d5a45"/>
    ${grid(w, h, 6, 4, (x, y, a, b) => `<rect x="${x + 2.5}" y="${y + 2.5}" width="${a - 5}" height="${b - 5}" fill="#1f1613"/>`)}`,
  stopcock: (w, h) =>
    `<rect width="${w}" height="${h}" fill="#5b5751"/><rect x="5" y="5" width="${w - 10}" height="${h - 10}" fill="#3a3733"/>`,
}
for (let i = 0; i < 10; i++)
  draw[`digit-${i}`] = (w, h) =>
    `<text x="${w / 2}" y="${h * 0.93}" font-family="Liberation Sans" font-weight="bold" font-size="${h * 1.2}" text-anchor="middle" fill="#d9d4c2" stroke="#2a2723" stroke-width="1.5">${i}</text>`

const parts = Object.entries(placed).map(([name, [x, y, w, h]]) => {
  const [px, py, pw, ph] = [x, size[1] / density - y - h, w, h].map((v) => v * density)
  return `<svg x="${px}" y="${py}" width="${pw}" height="${ph}">${draw[name](pw, ph)}</svg>`
})
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size[0]}" height="${size[1]}">${parts.join('')}</svg>`
writeFileSync(join(out, 'decals.svg'), svg)
const sheet = sharp(Buffer.from(svg))
await sheet.clone().removeAlpha().png().toFile(join(out, 'decals-clean.png'))
await sheet.clone().extractChannel(3).png().toFile(join(out, 'decals-clean-alpha.png'))
