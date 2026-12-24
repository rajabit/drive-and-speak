/**
 * Builds a stand-in car from boxes that meets the whole car contract, so lessons
 * can be built before the real model is ready. Faces +Z; the driver sits at -X.
 */
import { type AnchorId, actionClipName, type LightId, PARTS, type PartId } from '@ds/contracts'
import { Document, type Material, NodeIO } from '@gltf-transform/core'

type V3 = [number, number, number]
type Move = { pivot?: V3; turn?: V3; slide?: V3 }
type Box = { at: V3; size: V3; colour: number; glass?: boolean } & Move

const PAINT = 0x9a1f2b
const BLACK = 0x1c1f22
const GREY = 0x6c7278
const CHROME = 0xb9bfc4
const GLASS = 0x9fb8c4
const box = (at: V3, size: V3, colour: number, move: Move = {}): Box => ({
  at,
  size,
  colour,
  ...move,
})
const glass = (at: V3, size: V3, move: Move = {}): Box => ({
  at,
  size,
  colour: GLASS,
  glass: true,
  ...move,
})
const mirrored = ({ at, ...rest }: Box): Box => ({ ...rest, at: [-at[0], at[1], at[2]] })

const wheels: [string, number, number][] = [
  ['front-left', 0.74, 1.25],
  ['front-right', -0.74, 1.25],
  ['rear-left', 0.74, -1.25],
  ['rear-right', -0.74, -1.25],
]
const atWheels = (make: (x: number, z: number) => Box) =>
  Object.fromEntries(wheels.map(([name, x, z]) => [name, make(x, z)]))
const pair = (left: Box) => ({ left, right: mirrored(left) })

const DASH_Z = 0.62
const parts: Record<PartId, Box | Record<string, Box>> = {
  bonnet: box([0, 0.93, 1.42], [1.5, 0.04, 0.95], PAINT, {
    pivot: [0, 0.93, 0.95],
    turn: [-55, 0, 0],
  }),
  boot: box([0, 0.72, -1.93], [1.3, 0.5, 0.05], PAINT, {
    pivot: [0, 1.3, -1.75],
    turn: [70, 0, 0],
  }),
  windscreen: glass([0, 1.18, 0.8], [1.35, 0.45, 0.03]),
  'wing-mirror': pair(box([0.96, 1.0, 0.65], [0.2, 0.14, 0.09], BLACK)),
  headlight: pair(box([0.6, 0.68, 1.93], [0.3, 0.16, 0.05], CHROME)),
  'brake-light': pair(box([0.74, 0.92, -1.95], [0.12, 0.12, 0.04], 0x8f1018)),
  indicator: pair(box([0.8, 0.68, 1.92], [0.08, 0.14, 0.05], 0xe08a00)),
  tyre: atWheels((x, z) => box([x, 0.31, z], [0.2, 0.62, 0.62], BLACK)),
  'number-plate': {
    front: box([0, 0.45, 1.99], [0.52, 0.11, 0.02], 0xffffff),
    rear: box([0, 0.55, -1.98], [0.52, 0.11, 0.02], 0xffd23f),
  },
  'windscreen-wiper': box([0.2, 1.0, 0.87], [0.55, 0.02, 0.02], BLACK, {
    pivot: [0.45, 1.0, 0.87],
    turn: [0, 0, -80],
  }),
  'fuel-cap': box([-0.87, 0.85, -1.3], [0.03, 0.15, 0.15], PAINT, {
    pivot: [-0.87, 0.85, -1.22],
    turn: [0, 95, 0],
  }),
  'exhaust-pipe': box([0.45, 0.24, -1.97], [0.07, 0.07, 0.16], CHROME),
  bumper: {
    front: box([0, 0.42, 1.93], [1.6, 0.2, 0.1], GREY),
    rear: box([0, 0.4, -1.92], [1.6, 0.2, 0.1], GREY),
  },
  'door-handle': pair(box([0.89, 0.86, -0.05], [0.03, 0.04, 0.16], CHROME)),
  'rear-window': glass([0, 1.2, -1.62], [1.2, 0.36, 0.03]),
  'tail-light': pair(box([0.74, 0.78, -1.95], [0.12, 0.12, 0.04], 0xa3141d)),
  'rear-fog-light': box([-0.5, 0.36, -1.98], [0.14, 0.07, 0.03], 0x8f1018),
  'reversing-light': box([0.5, 0.36, -1.98], [0.14, 0.07, 0.03], 0xe8ecee),
  'tyre-tread': atWheels((x, z) => box([x, 0.31, z + 0.315], [0.16, 0.3, 0.02], 0x33383c)),
  'valve-cap': atWheels((x, z) =>
    box([x + Math.sign(x) * 0.115, 0.42, z], [0.02, 0.02, 0.02], CHROME),
  ),
  wheel: atWheels((x, z) => box([x + Math.sign(x) * 0.1, 0.31, z], [0.02, 0.38, 0.38], CHROME)),
  'side-window': pair(glass([0.8, 1.17, 0.15], [0.02, 0.34, 0.9], { slide: [0, -0.32, 0] })),
  door: {
    left: box([0.86, 0.68, 0.15], [0.04, 0.6, 1.05], PAINT, {
      pivot: [0.86, 0.68, 0.68],
      turn: [0, -60, 0],
    }),
    right: box([-0.86, 0.68, 0.15], [0.04, 0.6, 1.05], PAINT, {
      pivot: [-0.86, 0.68, 0.68],
      turn: [0, 60, 0],
    }),
  },
  roof: box([0, 1.43, -0.4], [1.35, 0.04, 1.9], PAINT),
  'rear-wiper': box([0.12, 1.08, -1.65], [0.3, 0.02, 0.02], BLACK, {
    pivot: [0, 1.08, -1.65],
    turn: [0, 0, 90],
  }),
  'l-plate': box([0.42, 0.62, 1.99], [0.18, 0.18, 0.01], 0xffffff),
  'steering-wheel': box([-0.37, 0.98, 0.38], [0.36, 0.36, 0.04], BLACK, {
    pivot: [-0.37, 0.98, 0.38],
    turn: [0, 0, 90],
  }),
  'gear-stick': box([0, 0.72, 0.28], [0.05, 0.2, 0.05], BLACK, {
    pivot: [0, 0.62, 0.28],
    turn: [18, 0, 0],
  }),
  handbrake: box([0, 0.62, -0.05], [0.05, 0.05, 0.28], GREY, {
    pivot: [0, 0.6, -0.18],
    turn: [-28, 0, 0],
  }),
  accelerator: box([-0.52, 0.38, 0.8], [0.06, 0.14, 0.03], CHROME, { slide: [0, -0.02, 0.05] }),
  'brake-pedal': box([-0.38, 0.4, 0.8], [0.09, 0.08, 0.03], CHROME, { slide: [0, -0.02, 0.05] }),
  clutch: box([-0.24, 0.4, 0.8], [0.09, 0.08, 0.03], CHROME, { slide: [0, -0.02, 0.06] }),
  dashboard: box([0, 0.86, DASH_Z + 0.1], [1.45, 0.28, 0.2], 0x2f3438),
  speedometer: box([-0.44, 1.03, DASH_Z], [0.12, 0.1, 0.01], 0xf2f4f5, {
    pivot: [-0.44, 1.03, DASH_Z],
    turn: [0, 0, -90],
  }),
  'rev-counter': box([-0.3, 1.03, DASH_Z], [0.12, 0.1, 0.01], 0xe3e7e9, {
    pivot: [-0.3, 1.03, DASH_Z],
    turn: [0, 0, -90],
  }),
  'fuel-gauge': box([-0.37, 1.1, DASH_Z], [0.05, 0.03, 0.01], 0xf2f4f5),
  'rear-view-mirror': box([0, 1.32, 0.62], [0.22, 0.06, 0.03], CHROME),
  'seat-belt': box([-0.6, 0.9, -0.2], [0.04, 0.6, 0.02], 0x4a5157, { slide: [0.25, -0.15, 0.1] }),
  'driver-seat': box([-0.37, 0.52, -0.1], [0.46, 0.14, 0.48], GREY, { slide: [0, 0, 0.12] }),
  'head-restraint': box([-0.37, 1.18, -0.36], [0.26, 0.16, 0.08], GREY, { slide: [0, 0.08, 0] }),
  horn: box([-0.37, 0.98, 0.35], [0.1, 0.08, 0.03], CHROME, { slide: [0, 0, 0.015] }),
  'hazard-light-switch': box([0, 0.97, DASH_Z - 0.02], [0.05, 0.04, 0.02], 0xc8202f),
  'rear-demister': box([0.08, 0.9, DASH_Z - 0.02], [0.05, 0.04, 0.02], GREY),
  'front-demister': box([-0.08, 0.9, DASH_Z - 0.02], [0.05, 0.04, 0.02], CHROME),
  'glove-compartment': box([0.42, 0.8, DASH_Z - 0.02], [0.4, 0.16, 0.03], 0x42484d, {
    pivot: [0.42, 0.72, DASH_Z - 0.02],
    turn: [-70, 0, 0],
  }),
  ignition: box([-0.52, 0.86, 0.5], [0.04, 0.04, 0.05], CHROME, {
    pivot: [-0.52, 0.86, 0.5],
    turn: [0, 0, 60],
  }),
  'indicator-stalk': box([-0.2, 1.0, 0.46], [0.16, 0.025, 0.025], BLACK, {
    pivot: [-0.28, 1.0, 0.46],
    turn: [0, 0, -16],
  }),
  'wiper-stalk': box([-0.55, 1.0, 0.46], [0.16, 0.025, 0.025], BLACK, {
    pivot: [-0.47, 1.0, 0.46],
    turn: [0, 0, 16],
  }),
  'headlight-switch': box([-0.66, 0.95, DASH_Z - 0.02], [0.05, 0.05, 0.03], CHROME, {
    pivot: [-0.66, 0.95, DASH_Z - 0.02],
    turn: [0, 0, -45],
  }),
  'fog-light-switch': box([-0.66, 0.87, DASH_Z - 0.02], [0.04, 0.03, 0.02], GREY),
  'main-beam-light': box([-0.4, 0.97, DASH_Z], [0.025, 0.02, 0.01], 0x20344d),
  'abs-warning-light': box([-0.34, 0.97, DASH_Z], [0.025, 0.02, 0.01], 0x4d3a10),
  'window-switch': box([-0.8, 0.82, 0.3], [0.03, 0.03, 0.1], CHROME),
  'air-vent': pair(box([0.62, 0.95, DASH_Z - 0.02], [0.14, 0.07, 0.02], BLACK)),
  'bonnet-release': box([-0.72, 0.55, 0.6], [0.03, 0.04, 0.09], GREY, { slide: [0, 0, -0.04] }),
  'sat-nav': box([0.02, 1.08, DASH_Z - 0.03], [0.16, 0.1, 0.02], 0x14304a),
  engine: box([0, 0.68, 1.42], [0.6, 0.28, 0.5], GREY),
  'engine-oil': box([0.12, 0.84, 1.42], [0.08, 0.05, 0.08], 0xffd23f),
  dipstick: box([-0.14, 0.84, 1.58], [0.02, 0.1, 0.02], 0xf08a24, { slide: [0, 0.35, 0] }),
  'coolant-reservoir': box([-0.52, 0.76, 1.6], [0.2, 0.18, 0.2], 0xe58fb0),
  'brake-fluid': box([-0.52, 0.8, 1.1], [0.14, 0.12, 0.14], 0xe9e4c9),
  'washer-fluid': box([0.55, 0.78, 1.72], [0.1, 0.14, 0.1], 0x3f8fd0),
  battery: box([0.5, 0.74, 1.3], [0.24, 0.2, 0.3], 0x101214),
}
const lights: Record<LightId, Box | Record<string, Box>> = {
  'headlight-dipped': pair(box([0.66, 0.68, 1.96], [0.12, 0.12, 0.02], 0xfff4d6)),
  'headlight-main': pair(box([0.53, 0.68, 1.96], [0.1, 0.12, 0.02], 0xffffff)),
  brake: pair(box([0.74, 0.92, -1.975], [0.1, 0.1, 0.02], 0xff2020)),
  tail: pair(box([0.74, 0.78, -1.975], [0.1, 0.1, 0.02], 0xd01818)),
  'indicator-left': {
    front: box([0.8, 0.68, 1.95], [0.06, 0.12, 0.02], 0xffa000),
    rear: box([0.74, 0.65, -1.975], [0.1, 0.08, 0.02], 0xffa000),
  },
  'indicator-right': {
    front: box([-0.8, 0.68, 1.95], [0.06, 0.12, 0.02], 0xffa000),
    rear: box([-0.74, 0.65, -1.975], [0.1, 0.08, 0.02], 0xffa000),
  },
  'rear-fog': box([-0.5, 0.36, -2.0], [0.12, 0.05, 0.02], 0xff2020),
  reversing: box([0.5, 0.36, -2.0], [0.12, 0.05, 0.02], 0xffffff),
  'dash-main-beam': box([-0.4, 0.97, DASH_Z - 0.008], [0.02, 0.015, 0.006], 0x3a7dff),
  'dash-abs': box([-0.34, 0.97, DASH_Z - 0.008], [0.02, 0.015, 0.006], 0xffa000),
  'dash-indicator': box([-0.37, 1.0, DASH_Z - 0.008], [0.02, 0.015, 0.006], 0x25c05a),
  'dash-fog': box([-0.3, 0.97, DASH_Z - 0.008], [0.02, 0.015, 0.006], 0xffa000),
}
const anchors: Record<AnchorId, V3> = {
  'driver-eye': [-0.37, 1.2, -0.12],
  'examiner-seat': [0.37, 0.55, -0.1],
  'view-exterior': [-3.2, 1.7, 3.6],
  'view-interior': [-0.37, 1.2, -0.12],
  'view-engine-bay': [0, 1.9, 2.7],
}
/** Untappable panels that stop the car looking see-through. */
const shell: Box[] = [
  box([0, 0.3, 0], [1.5, 0.08, 3.7], BLACK),
  box([0, 0.66, -1.3], [1.66, 0.6, 1.1], PAINT),
  ...[0.84, -0.84].map((x) => box([x, 0.72, 1.35], [0.04, 0.4, 1.1], PAINT)),
  box([0.37, 0.52, -0.1], [0.46, 0.14, 0.48], GREY),
]

const doc = new Document()
const buffer = doc.createBuffer()
const scene = doc.createScene('car')
const materials = new Map<string, Material>()

function linear(channel: number) {
  const c = channel / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
const rgb = (hex: number): V3 => [linear(hex >> 16), linear((hex >> 8) & 255), linear(hex & 255)]

function material(b: Box, lamp: boolean) {
  const key = `${b.colour}-${b.glass}-${lamp}`
  let found = materials.get(key)
  if (!found) {
    const [r, g, bl] = rgb(b.colour)
    found = doc.createMaterial(key).setBaseColorFactor([r, g, bl, b.glass ? 0.3 : 1])
    found
      .setRoughnessFactor(b.colour === PAINT ? 0.35 : 0.6)
      .setMetallicFactor(b.colour === CHROME ? 0.8 : 0)
    if (b.glass) found.setAlphaMode('BLEND')
    if (lamp) found.setEmissiveFactor([r, g, bl])
    materials.set(key, found)
  }
  return found
}

const FACES: [V3, V3, V3][] = [
  [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  [
    [-1, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
  ],
  [
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 0],
  ],
  [
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
  [
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0],
  ],
  [
    [0, 0, -1],
    [0, 1, 0],
    [1, 0, 0],
  ],
]

function addBox(name: string, b: Box, lamp = false) {
  const pivot = b.pivot ?? b.at
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  for (const [normal, u, v] of FACES) {
    const first = positions.length / 3
    for (const [a, c] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      for (const axis of [0, 1, 2] as const) {
        const corner = normal[axis] + u[axis] * a + v[axis] * c
        positions.push(b.at[axis] - pivot[axis] + (corner * b.size[axis]) / 2)
      }
      normals.push(...normal)
    }
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
  const primitive = doc
    .createPrimitive()
    .setAttribute(
      'POSITION',
      doc.createAccessor().setType('VEC3').setArray(new Float32Array(positions)).setBuffer(buffer),
    )
    .setAttribute(
      'NORMAL',
      doc.createAccessor().setType('VEC3').setArray(new Float32Array(normals)).setBuffer(buffer),
    )
    .setIndices(
      doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(indices)).setBuffer(buffer),
    )
    .setMaterial(material(b, lamp))
  const node = doc
    .createNode(name)
    .setTranslation(pivot)
    .setMesh(doc.createMesh(name).addPrimitive(primitive))
  scene.addChild(node)
  return node
}

function quaternion([x, y, z]: V3): [number, number, number, number] {
  // Every movement here turns about a single axis.
  const half = ((x + y + z) * Math.PI) / 360
  const s = Math.sin(half)
  return [x ? s : 0, y ? s : 0, z ? s : 0, Math.cos(half)]
}

const entries = (value: Box | Record<string, Box>): [string, Box][] =>
  'at' in value ? [['', value as Box]] : Object.entries(value as Record<string, Box>)

for (const [id, value] of Object.entries(parts) as [PartId, Box | Record<string, Box>][]) {
  const moves = PARTS[id].action === 'clip'
  const clip = moves ? doc.createAnimation(actionClipName(id)) : null
  for (const [instance, b] of entries(value)) {
    const node = addBox(`part__${id}${instance && `__${instance}`}`, b)
    if (!clip) continue
    const from = b.pivot ?? b.at
    const values = b.turn
      ? [0, 0, 0, 1, ...quaternion(b.turn)]
      : [...from, ...from.map((c, i) => c + (b.slide?.[i] ?? 0))]
    const sampler = doc
      .createAnimationSampler()
      .setInput(
        doc
          .createAccessor()
          .setType('SCALAR')
          .setArray(new Float32Array([0, 0.6]))
          .setBuffer(buffer),
      )
      .setOutput(
        doc
          .createAccessor()
          .setType(b.turn ? 'VEC4' : 'VEC3')
          .setArray(new Float32Array(values))
          .setBuffer(buffer),
      )
    const channel = doc.createAnimationChannel().setTargetNode(node).setSampler(sampler)
    clip.addSampler(sampler).addChannel(channel.setTargetPath(b.turn ? 'rotation' : 'translation'))
  }
}
for (const [id, value] of Object.entries(lights))
  for (const [instance, b] of entries(value))
    addBox(`light__${id}${instance && `__${instance}`}`, b, true)
for (const [id, at] of Object.entries(anchors))
  scene.addChild(doc.createNode(`anchor__${id}`).setTranslation(at))
shell.forEach((b, i) => {
  addBox(`shell-${i}`, b)
})

const out = process.argv[2] ?? 'apps/web/src/car/box-car.glb'
await new NodeIO().write(out, doc)
console.log(`Wrote ${out}`)
