/**
 * Turns the finished car.glb into car.usdz, which iPhones and iPads show in the room with Apple's
 * viewer (AR Quick Look). That viewer cannot run our lessons, but it can play a recording and move things
 * when a part is tapped. So each part says its word and does what it does in the app, then goes back.
 * It ignores vertex colours; ours are a few flat ones, so each becomes its own material.
 */
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import { actionClipName, parseCarNodeName, partSpec } from '../../packages/contracts/src/parts.ts'

const root = join(import.meta.dirname, '../..')
const sharp = createRequire(join(root, 'node_modules/.pnpm/node_modules/'))('sharp')
const source = process.argv[2] ?? join(root, 'apps/web/public/models/car.glb')
const target = process.argv[3] ?? join(root, 'apps/web/src/xr/car.usdz')
const work = join(import.meta.dirname, 'out/quick-look')
rmSync(work, { recursive: true, force: true })
mkdirSync(work, { recursive: true })

await MeshoptDecoder.ready
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const gltf = (await io.read(source)).getRoot()

// ------------------------------------------------------------------ what moves and what shines
/** The viewer has no "tap again to close", so a part goes back by itself after this long. */
const HOLD_SECONDS = 4
/** Long enough to look inside and tap what is there. */
const LONG_HOLD_SECONDS = 15
const LONG_HOLD = ['door', 'bonnet', 'boot']
/** As in `Car.press`. */
const PRESS_SECONDS = 0.25
const BLINK_SECONDS = 0.36
const BLINKS = 6
const AT_ONCE = 0.01
/** The viewer cannot be trusted to show what was hidden, so hidden things are this small instead. */
const HIDDEN = 0.001
/** As bright as the app lights them, see `LAMP_BRIGHTNESS`. */
const LAMP_BRIGHTNESS = 4
/** Keeps the glow in front of its lamp. */
const GLOW_GAP = 0.001

const words = JSON.parse(readFileSync(join(root, 'packages/content/data/vocabulary.json'), 'utf8'))
const channels = gltf
  .listAnimations()
  .flatMap((clip) => clip.listChannels().map((channel) => ({ clip: clip.getName(), channel })))
const moving = new Set(
  channels
    .filter(({ channel }) => channel.getTargetPath() !== 'weights')
    .map(({ channel }) => channel.getTargetNode()),
)
const partOf = (node) => {
  const parsed = parseCarNodeName(node.getName())
  return parsed?.kind === 'part' ? parsed : null
}
const usdName = (node) =>
  node
    .getName()
    .replace(/^part__/, '')
    .replace(/^light__/, 'lamp_')
    .replace(/__|\W/g, '_')

/** Where everything is. The viewer looks for tap actions in the scene of a scene library. */
const SCENE = '/Root/Scenes/Scene'
/**
 * The car as the viewer gets it: a frame for each part and each thing that moves, inside the frame it
 * moves with. A frame only ever sits somewhere; it is not turned while at rest.
 */
const newFrame = (name, parent, at, more = {}) => {
  const frame = {
    name,
    path: `${parent?.path ?? SCENE}/${name}`,
    at,
    parent,
    children: [],
    ...more,
  }
  parent?.children.push(frame)
  return frame
}
const body = newFrame('Body', null, [0, 0, 0])
const frames = new Map()
const top = []
const lamps = []
for (const scene of gltf.listScenes()) for (const node of scene.listChildren()) visit(node, null)

function visit(node, parent) {
  let inside = parent
  if (partOf(node) || moving.has(node)) {
    // The mirrored wheels are, but they stay where they are.
    if (
      moving.has(node) &&
      node.getWorldRotation().some((c, i) => Math.abs(c - (i === 3 ? 1 : 0)) > 1e-4)
    )
      throw new Error(`${node.getName()} is turned while at rest`)
    inside = newFrame(usdName(node), parent, node.getWorldTranslation(), {
      part: Boolean(partOf(node)),
    })
    frames.set(node, inside)
    if (!parent) top.push(inside)
  }
  const frame = inside ?? body
  const light = parseCarNodeName(node.getName())
  for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
    if (primitive.listTargets().length) {
      addBending(primitive, node, frame)
      continue
    }
    add(primitive, node, frame)
    if (light?.kind !== 'light') continue
    const glow = newFrame(`${usdName(node)}_glow`, frame, centreOf(primitive, node), {
      hidden: true,
    })
    lamps.push({ id: light.id, glow })
    add(primitive, node, glow, { glow: true })
  }
  for (const child of node.listChildren()) visit(child, inside)
}

/** The viewer cannot bend a mesh. It gets the two ends of the movement, and shows one or the other. */
function addBending(primitive, node, frame) {
  const bent = primitive.listTargets()[0].getAttribute('POSITION')
  const position = primitive.getAttribute('POSITION')
  // They shrink and grow from the point that moves least, where the belt is fixed.
  const steps = Array.from({ length: position.getCount() }, (_, i) =>
    Math.hypot(...bent.getElement(i, [])),
  )
  const pin = toCar(node, position.getElement(steps.indexOf(Math.min(...steps)), []))
  frame.loose ??= newFrame(`${frame.name}_loose`, frame, pin)
  frame.bent ??= newFrame(`${frame.name}_bent`, frame, pin, { hidden: true })
  add(primitive, node, frame.loose)
  add(primitive, node, frame.bent, { bent })
  for (const piece of frame.bent.pieces.values()) piece.normals = normalsOf(piece)
}

// ------------------------------------------------------------------ geometry
function toCar(node, [x, y, z]) {
  const m = node.getWorldMatrix()
  return [0, 1, 2].map((r) => m[r] * x + m[r + 4] * y + m[r + 8] * z + m[r + 12])
}
/** Smooth normals from the triangles, for a shape that comes without its own. */
function normalsOf({ points, corners }) {
  const sums = points.map(() => [0, 0, 0])
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = corners.slice(i, i + 3).map((v) => points[v])
    const [u, v] = [b, c].map((p) => p.map((n, k) => n - a[k]))
    const face = [0, 1, 2].map(
      (k) => u[(k + 1) % 3] * v[(k + 2) % 3] - u[(k + 2) % 3] * v[(k + 1) % 3],
    )
    for (const corner of corners.slice(i, i + 3))
      for (let k = 0; k < 3; k++) sums[corner][k] += face[k]
  }
  return sums.map((n) => n.map((c) => c / (Math.hypot(...n) || 1)))
}
function centreOf(primitive, node) {
  const position = primitive.getAttribute('POSITION')
  const [low, high] = [position.getMinNormalized([]), position.getMaxNormalized([])]
  return toCar(
    node,
    low.map((c, i) => (c + high[i]) / 2),
  )
}

/** Adds to the frame's pieces: one for each material and vertex colour. */
function add(primitive, node, frame, { glow = false, bent = null } = {}) {
  const m = node.getWorldMatrix()
  const [sx, sy, sz] = node.getWorldScale()
  if (sx < 0 || Math.abs(sx - sy) > 1e-3 * sx || Math.abs(sx - sz) > 1e-3 * sx)
    throw new Error(`${node.getName()} is mirrored or stretched: its normals would be wrong`)
  frame.pieces ??= new Map()
  const material = primitive.getMaterial()
  const read = (name) => primitive.getAttribute(name)
  const [position, normal, colour] = ['POSITION', 'NORMAL', 'COLOR_0'].map(read)
  const [uv0, uv1, uv2] = [0, 1, 2].map((set) => read(`TEXCOORD_${set}`))
  const indices = primitive.getIndices()
  const colourAt = (vertex) => (colour ? colour.getElement(vertex, []) : [1, 1, 1])
  const seen = new Map()
  for (let i = 0; i < indices.getCount(); i += 3) {
    const corners = [0, 1, 2].map((k) => indices.getScalar(i + k))
    // Where two colours meet, the narrow strip between them takes the darker one: panel gaps stay dark,
    // and both triangles of each piece of the strip agree, so the edge is not a zigzag.
    const tint = corners
      .map(colourAt)
      .reduce((dark, c) => (c[0] + c[1] + c[2] < dark[0] + dark[1] + dark[2] ? c : dark))
    const look = `${material.getName()} ${tint.map((c) => c.toFixed(3))}${glow ? ' glow' : ''}`
    if (!frame.pieces.has(look))
      frame.pieces.set(look, {
        ...{ look, glow, material, tint },
        ...{ points: [], normals: [], st: [], st1: [], corners: [] },
      })
    const piece = frame.pieces.get(look)
    // Coloured plastic takes its colour from the vertices and only its grain from a picture.
    const uv = isPlastic(piece) ? uv2 : uv0
    piece.at ??= uv0?.getElement(corners[0], [])
    for (const v of corners) {
      const id = `${look} ${v}`
      if (!seen.has(id)) {
        seen.set(id, piece.points.length)
        const move = bent?.getElement(v, []) ?? [0, 0, 0]
        const at = toCar(
          node,
          position.getElement(v, []).map((c, k) => c + move[k]),
        )
        const [a, b, c] = normal.getElement(v, [])
        const turned = [0, 1, 2].map((r) => m[r] * a + m[r + 4] * b + m[r + 8] * c)
        const length = Math.hypot(...turned) || 1
        const out = turned.map((n) => n / length)
        piece.normals.push(out)
        // Counted from the frame, so that a part turns about its hinge.
        piece.points.push(at.map((c, k) => c + (glow ? out[k] * GLOW_GAP : 0) - frame.at[k]))
        // Pictures start at the bottom in USD, at the top in glTF.
        for (const [set, list] of [
          [uv, piece.st],
          [uv1, piece.st1],
        ])
          if (set) {
            const [s, t] = set.getElement(v, [])
            list.push([s, 1 - t])
          }
      }
      piece.corners.push(seen.get(id))
    }
  }
}

function isPlastic({ material, tint }) {
  return material.getName() === 'atlas' && tint.some((c) => c < 0.999)
}

// ------------------------------------------------------------------ pictures
const pictures = new Map()
/** Writes a picture once and returns its file name. `change` edits its RGB bytes in place. */
async function picture(texture, use, change) {
  const file = `${texture.getName()}-${use}.jpg`
  if (!pictures.has(file)) {
    pictures.set(file, true)
    const { data, info } = await pixels(texture)
    if (change) for (let i = 0; i < data.length; i += 3) change(data, i)
    const image = sharp(data, { raw: info })
    // Full colour detail, or the lettering on the dials gets coloured edges.
    await image.jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toFile(join(work, file))
  }
  return file
}
const decoded = new Map()
async function pixels(texture) {
  if (!decoded.has(texture))
    decoded.set(
      texture,
      await sharp(texture.getImage())
        .toColourspace('srgb')
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true }),
    )
  const { data, info } = decoded.get(texture)
  return { data: Buffer.from(data), info }
}
async function pixelAt(texture, [u, v]) {
  const { data, info } = await pixels(texture)
  const at = (Math.floor(v * info.height) * info.width + Math.floor(u * info.width)) * 3
  return [...data.subarray(at, at + 3)].map((c) => c / 255)
}
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)
const times = (a, b) => a.map((c, i) => c * b[i])

// ------------------------------------------------------------------ USD
const number = (n) => String(Number(n.toFixed(5)))
const tuple = (list) => `(${list.map(number).join(', ')})`
const tuples = (list) => `[${list.map(tuple).join(', ')}]`

async function describeMaterial(piece, name) {
  const { material, tint } = piece
  const path = `${SCENE}/Materials/${name}`
  const nodes = []
  const inputs = []
  const reader = (set) => {
    const id = `read_${set}`
    if (!nodes.some((n) => n.id === id))
      nodes.push({
        id,
        text: `def Shader "${id}" {
        uniform token info:id = "UsdPrimvarReader_float2"
        string inputs:varname = "${set}"
        float2 outputs:result
      }`,
      })
    return `<${path}/${id}.outputs:result>`
  }
  const sample = (input, type, output, file, { set = 'st', space = 'raw', extra = '' } = {}) => {
    const id = `picture_${input}`
    const st = reader(set)
    nodes.push({
      id,
      text: `def Shader "${id}" {
        uniform token info:id = "UsdUVTexture"
        asset inputs:file = @./${file}@
        float2 inputs:st.connect = ${st}
        token inputs:wrapS = "repeat"
        token inputs:wrapT = "repeat"
        token inputs:sourceColorSpace = "${space}"
        ${extra}
        ${type === 'float' ? 'float' : 'float3'} outputs:${output}
      }`,
    })
    inputs.push(`${type} inputs:${input}.connect = <${path}/${id}.outputs:${output}>`)
  }

  if (piece.glow) {
    await describeGlow()
    return finish()
  }

  const factor = times(material.getBaseColorFactor().slice(0, 3), tint)
  const plastic = isPlastic(piece)
  const base = material.getBaseColorTexture()
  if (base && !plastic) {
    const use = `colour-${factor.map((c) => Math.round(c * 255)).join('-')}`
    const file = await picture(base, use, (data, i) => {
      for (let k = 0; k < 3; k++)
        data[i + k] = Math.round(255 * toSrgb(toLinear(data[i + k] / 255) * factor[k]))
    })
    sample('diffuseColor', 'color3f', 'rgb', file, { space: 'sRGB' })
  } else {
    const flat = base ? times(factor, (await pixelAt(base, piece.at)).map(toLinear)) : factor
    inputs.push(`color3f inputs:diffuseColor = ${tuple(flat)}`)
  }

  const surface = material.getMetallicRoughnessTexture()
  if (surface && !plastic) {
    const file = `${surface.getName()}-surface.png`
    if (!pictures.has(file)) {
      pictures.set(file, true)
      const { data, info } = await pixels(surface)
      await sharp(data, { raw: info }).png({ compressionLevel: 9 }).toFile(join(work, file))
    }
    sample('roughness', 'float', 'g', file)
    sample('metallic', 'float', 'b', file)
  } else {
    const [, rough, metal] = surface ? await pixelAt(surface, piece.at) : [1, 1, 1]
    inputs.push(`float inputs:roughness = ${number(material.getRoughnessFactor() * rough)}`)
    inputs.push(`float inputs:metallic = ${number(material.getMetallicFactor() * metal)}`)
  }

  const normal = material.getNormalTexture()
  // The grain is for plastic only; everything else in the atlas is smooth.
  if (normal && (material.getName() !== 'atlas' || plastic)) {
    const strength = material.getNormalScale()
    const file = await picture(normal, 'normal', (data, i) => {
      const [x, y, z] = [0, 1, 2].map((k) => (data[i + k] / 127.5 - 1) * (k < 2 ? strength : 1))
      const length = Math.hypot(x, y, z)
      for (const [k, c] of [x, y, z].entries()) data[i + k] = Math.round((c / length + 1) * 127.5)
    })
    sample('normal', 'normal3f', 'rgb', file, {
      extra: 'float4 inputs:scale = (2, 2, 2, 1)\n        float4 inputs:bias = (-1, -1, -1, 0)',
    })
  }

  const shade = material.getOcclusionTexture()
  if (shade) sample('occlusion', 'float', 'r', await picture(shade, 'shade'), { set: 'st1' })
  // The lamps are off, as they are when the app opens. Only the screens and dials glow.
  const glow = material.getEmissiveTexture()
  if (glow && material.getName() === 'atlas' && !plastic)
    sample('emissiveColor', 'color3f', 'rgb', await picture(glow, 'glow'), { space: 'sRGB' })
  const coat = material.getExtension('KHR_materials_clearcoat')
  if (coat) {
    inputs.push(`float inputs:clearcoat = ${number(coat.getClearcoatFactor())}`)
    inputs.push(`float inputs:clearcoatRoughness = ${number(coat.getClearcoatRoughnessFactor())}`)
  }
  if (material.getAlphaMode() === 'BLEND')
    inputs.push(`float inputs:opacity = ${number(tint[3] ?? 1)}`)

  return finish()

  /** Black, but shining in the lamp's colour. */
  async function describeGlow() {
    inputs.push('color3f inputs:diffuseColor = (0, 0, 0)', 'float inputs:roughness = 1')
    const shine = material.getEmissiveFactor().map((c) => Math.min(1, c * LAMP_BRIGHTNESS))
    const symbol = material.getEmissiveTexture()
    if (!symbol) {
      inputs.push(`color3f inputs:emissiveColor = ${tuple(shine)}`)
      return
    }
    const use = `glow-${shine.map((c) => Math.round(c * 255)).join('-')}`
    const file = await picture(symbol, use, (data, i) => {
      for (let k = 0; k < 3; k++)
        data[i + k] = Math.round(255 * toSrgb(toLinear(data[i + k] / 255) * shine[k]))
    })
    sample('emissiveColor', 'color3f', 'rgb', file, { space: 'sRGB' })
  }

  function finish() {
    return {
      path,
      sets: ['st', 'st1'].filter((set) => nodes.some((n) => n.id === `read_${set}`)),
      text: `def Material "${name}" {
      token outputs:surface.connect = <${path}/surface.outputs:surface>
      def Shader "surface" {
        uniform token info:id = "UsdPreviewSurface"
        ${inputs.join('\n        ')}
        token outputs:surface
      }
      ${nodes.map((n) => n.text).join('\n      ')}
    }`,
    }
  }
}

function describeMesh(piece, name, { path, sets }) {
  const box = [Math.min, Math.max].map((pick) =>
    [0, 1, 2].map((k) => piece.points.reduce((best, p) => pick(best, p[k]), piece.points[0][k])),
  )
  const coordinates = sets.map(
    (set) => `texCoord2f[] primvars:${set} = ${tuples(piece[set])} (interpolation = "vertex")`,
  )
  return `def Mesh "${name}" (prepend apiSchemas = ["MaterialBindingAPI"]) {
      uniform bool doubleSided = 1
      uniform token subdivisionScheme = "none"
      float3[] extent = ${tuples(box)}
      int[] faceVertexCounts = [${Array(piece.corners.length / 3).fill(3)}]
      int[] faceVertexIndices = [${piece.corners}]
      point3f[] points = ${tuples(piece.points)}
      normal3f[] normals = ${tuples(piece.normals)} (interpolation = "vertex")
      ${coordinates.join('\n      ')}
      rel material:binding = <${path}>
    }`
}

/** A placed prim. glTF writes a matrix by columns and USD by rows of its transpose: the same order. */
const placed = (name, [x, y, z], { turn = [0, 0, 0, 1], size = 1 } = {}, children = '') => {
  const [a, b, c, w] = turn
  const rows = [
    [1 - 2 * (b * b + c * c), 2 * (a * b + c * w), 2 * (a * c - b * w), 0],
    [2 * (a * b - c * w), 1 - 2 * (a * a + c * c), 2 * (b * c + a * w), 0],
    [2 * (a * c + b * w), 2 * (b * c - a * w), 1 - 2 * (a * a + b * b), 0],
  ].map((row) => tuple(row.map((n) => n * size)))
  return `def Xform "${name}" {
    matrix4d xformOp:transform = ( ${[...rows, tuple([x, y, z, 1])].join(', ')} )
    uniform token[] xformOpOrder = ["xformOp:transform"]
    ${children}
  }`
}

const materials = new Map()
const counts = {}
const next = (name) => {
  counts[name] = (counts[name] ?? 0) + 1
  return `${name}_${counts[name]}`
}
let drawn = 0
let triangles = 0
async function writeFrame(frame) {
  const meshes = []
  for (const piece of frame.pieces?.values() ?? []) {
    // Glass with no colour at all is there for the app to tap.
    if (piece.material.getAlphaMode() === 'BLEND' && piece.tint[3] === 0) continue
    const name = piece.material.getName().replaceAll('-', '_')
    if (!materials.has(piece.look))
      materials.set(piece.look, await describeMaterial(piece, next(name)))
    meshes.push(describeMesh(piece, next(`mesh_${name}`), materials.get(piece.look)))
    drawn++
    triangles += piece.corners.length / 3
  }
  const children = []
  for (const child of frame.children) children.push(await writeFrame(child))
  const local = frame.at.map((c, i) => c - (frame.parent?.at[i] ?? 0))
  const size = frame.hidden ? HIDDEN : 1
  // The part's own meshes, apart from the parts that sit on it, so that a tap means one part only.
  const own = `def Xform "own" {
    ${meshes.join('\n    ')}
  }`
  return [
    placed(frame.name, local, { size }, [own, ...children].join('\n    ')),
    // Empty: they only tell the viewer where to move the frame.
    ...(frame.goals ?? []).map(({ name, at = local, ...pose }) => placed(name, at, pose)),
  ].join('\n  ')
}

// ------------------------------------------------------------------ taps
/** Names a place for the frame to go to, once. */
function goal(frame, name, pose) {
  frame.goals ??= []
  const full = `${frame.name}_${name}`
  if (!frame.goals.some((g) => g.name === full)) frame.goals.push({ name: full, ...pose })
  return `${frame.parent?.path ?? SCENE}/${full}`
}
const goTo = (frame, to, seconds) => ({ frame, to, seconds })
const show = (frame, seconds = AT_ONCE) => goTo(frame, goal(frame, 'shown', { size: 1 }), seconds)
const hide = (frame, seconds = AT_ONCE) =>
  goTo(frame, goal(frame, 'hidden', { size: HIDDEN }), seconds)

/** What moves when this node is tapped, each as a row of steps: a movement, or seconds to wait. */
function movements(id, node, hold) {
  const rows = []
  for (const { clip, channel } of channels) {
    const target = channel.getTargetNode()
    if (clip !== actionClipName(id)) continue
    // One door opens, not all four. The wipers are a pair, and the stalk works them from afar.
    if (id !== 'windscreen-wiper' && !within(target, node)) continue
    const seconds = channel.getSampler().getInput().getMaxNormalized([])[0]
    const path = channel.getTargetPath()
    if (path === 'weights') {
      const { loose, bent } = frames.get(target.getParentNode())
      rows.push([hide(loose), hold + seconds * 2, show(loose)])
      rows.push([show(bent, seconds), hold, hide(bent, seconds)])
      continue
    }
    const output = channel.getSampler().getOutput()
    const last = output.getElement(output.getCount() - 1, [])
    const frame = frames.get(target)
    const open = goal(frame, 'open', path === 'rotation' ? { turn: last } : { at: last })
    rows.push([goTo(frame, open, seconds), hold, goTo(frame, goal(frame, 'closed', {}), seconds)])
  }
  return rows
}
function within(node, ancestor) {
  for (let n = node; n; n = n.getParentNode()) if (n === ancestor) return true
  return false
}

function lightRows(light, hold) {
  return lamps
    .filter((lamp) => lamp.id === light)
    .map(({ glow }) =>
      light.includes('indicator')
        ? Array(BLINKS)
            .fill([show(glow), BLINK_SECONDS, hide(glow), BLINK_SECONDS])
            .flat()
        : [show(glow), hold, hide(glow)],
    )
}

/** A part's own meshes and those of its moving pieces, such as a needle, but not of parts on it. */
function touchable(frame) {
  const pieces = frame.children.filter((child) => !child.part).flatMap(touchable)
  return frame.pieces ? [frame.path, ...pieces] : pieces
}

/** Tap: say the word and do what the part does. Another tap before it is back changes nothing. */
function behaviour(node, { id, instance }) {
  const frame = frames.get(node)
  const { wordLineId } = words.find((word) => word.partId === id)
  const sound = `${wordLineId}.mp3`
  copyFileSync(join(root, 'apps/web/public/audio', sound), join(work, sound))
  const { springs, works, lights = [] } = partSpec(id)
  const hold = springs ? PRESS_SECONDS : LONG_HOLD.includes(id) ? LONG_HOLD_SECONDS : HOLD_SECONDS
  const moves = movements(id, node, hold)
  const travel = springs ? (moves[0]?.[0].seconds ?? 0) : 0
  const rows = [
    ...moves,
    ...(works ? movements(works, node, PRESS_SECONDS) : []),
    // The app always flashes the left side. Here the learner stands beside the lamp they tapped.
    ...lights
      .map((light) =>
        id === 'indicator' && instance === 'right' ? light.replace('left', 'right') : light,
      )
      .flatMap((light) => lightRows(light, hold + travel)),
  ]

  const name = `tap_${frame.name}`
  const path = `${SCENE}/Behaviours/${name}`
  const targets = touchable(frame).map((path) => `<${path}/own>`)
  const step = (value, id) =>
    typeof value === 'number'
      ? `def Preliminary_Action "${id}" {
        uniform token info:id = "Wait"
        uniform double duration = ${number(value)}
      }`
      : `def Preliminary_Action "${id}" {
        uniform token info:id = "Transform"
        rel affectedObjects = [<${value.frame.path}>]
        rel xformTarget = <${value.to}>
        uniform double duration = ${number(value.seconds)}
        uniform token type = "absolute"
        uniform token easeType = "${value.seconds === AT_ONCE ? 'none' : 'inout'}"
      }`
  const group = (id, type, at, children) => `def Preliminary_Action "${id}" {
      uniform token info:id = "Group"
      uniform token type = "${type}"
      uniform token multiplePerformOperation = "ignore"
      uniform bool loops = 0
      uniform int performCount = 1
      rel actions = [${children.map((child) => `<${at}/${child.id}>`).join(', ')}]
      ${children.map((child) => child.text).join('\n      ')}
    }`
  const say = {
    id: 'say',
    text: `def Preliminary_Action "say" {
        uniform token info:id = "Audio"
        rel affectedObjects = [<${frame.path}>]
        asset audio = @./${sound}@
        uniform token type = "play"
        uniform double gain = 1
        uniform token auralMode = "nonSpatial"
      }`,
  }
  const parts = rows.map((row, r) => {
    const steps = row.map((value, i) => ({ id: `step_${i}`, text: step(value, `step_${i}`) }))
    return { id: `row_${r}`, text: group(`row_${r}`, 'serial', `${path}/all/row_${r}`, steps) }
  })
  return `def Preliminary_Behavior "${name}" {
    uniform bool exclusive = 0
    rel triggers = [<${path}/tap>]
    rel actions = [<${path}/all>]
    def Preliminary_Trigger "tap" {
      uniform token info:id = "TapGesture"
      rel affectedObjects = [${targets.join(', ')}]
    }
    ${group('all', 'parallel', `${path}/all`, [say, ...parts])}
  }`
}

const behaviours = [...frames.keys()].filter(partOf).map((node) => behaviour(node, partOf(node)))
const written = []
for (const frame of [body, ...top]) written.push(await writeFrame(frame))
writeFileSync(
  join(work, 'car.usda'),
  `#usda 1.0
(
  defaultPrim = "Root"
  metersPerUnit = 1
  upAxis = "Y"
)
def Xform "Root" {
def Scope "Scenes" (kind = "sceneLibrary") {
def Xform "Scene" (
  customData = {
    bool preliminary_collidesWithEnvironment = 0
    string sceneName = "Scene"
  }
  sceneName = "Scene"
) {
  token preliminary:anchoring:type = "plane"
  token preliminary:planeAnchoring:alignment = "horizontal"
  ${written.join('\n  ')}
  def Scope "Materials" {
    ${[...materials.values()].map((m) => m.text).join('\n    ')}
  }
  def Scope "Behaviours" {
    ${behaviours.join('\n    ')}
  }
}
}
}
`,
)

// Blender brings the USD library that packs and checks the file.
const pack = spawnSync(
  'blender',
  [
    ...['-b', '--factory-startup', '--python-exit-code', '1'],
    ...['-P', join(import.meta.dirname, 'quick-look.py'), '--', work, target],
  ],
  { stdio: 'inherit' },
)
if (pack.status !== 0) process.exit(1)
console.log(
  `${target}: ${drawn} pieces, ${behaviours.length} things to tap, ${triangles} triangles, ` +
    `${(statSync(target).size / 1024 ** 2).toFixed(2)} MB`,
)
