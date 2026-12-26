/**
 * Turns the finished car.glb into car.usdz, which iPhones and iPads show in the room with Apple's
 * viewer (AR Quick Look). That viewer cannot run our lessons, but it can move a part and play a recording
 * when the part is tapped: the parts in `OPENING` do. The rest stands still in one piece per material.
 * It ignores vertex colours; ours are a few flat ones, so each becomes its own material.
 */
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'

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

// ------------------------------------------------------------------ parts that open
/** Parts that say their name and open when tapped. */
const OPENING = ['door', 'bonnet', 'boot']
/** The viewer has no "tap again to close", so a part closes by itself. Long enough to look inside. */
const STAYS_OPEN_SECONDS = 4
const words = JSON.parse(readFileSync(join(root, 'packages/content/data/vocabulary.json'), 'utf8'))
/** By node: its name in USD, its word's recording, and how far and how fast it opens. */
const movers = new Map()
for (const part of OPENING) {
  const { wordLineId } = words.find((word) => word.partId === part)
  const clip = gltf.listAnimations().find((a) => a.getName() === `action__${part}`)
  for (const channel of clip.listChannels()) {
    const node = channel.getTargetNode()
    if (channel.getTargetPath() !== 'rotation' || node.getParentNode())
      throw new Error(`${node.getName()} does more than turn on its own hinge`)
    const times = channel.getSampler().getInput()
    const turns = channel.getSampler().getOutput()
    movers.set(node, {
      name: node.getName().replace('part__', '').replace(/\W|__/g, '_'),
      sound: `${wordLineId}.mp3`,
      hinge: node.getTranslation(),
      open: turns.getElement(turns.getCount() - 1, []),
      seconds: times.getScalar(times.getCount() - 1),
    })
  }
}
function moverOf(node) {
  for (let n = node; n; n = n.getParentNode()) if (movers.has(n)) return movers.get(n)
}

// ------------------------------------------------------------------ geometry
/** Everything of one material and one vertex colour, apart for each part that opens. */
const pieces = new Map()
for (const node of gltf.listNodes())
  for (const primitive of node.getMesh()?.listPrimitives() ?? []) add(primitive, node)

function add(primitive, node) {
  const m = node.getWorldMatrix()
  const [sx, sy, sz] = node.getWorldScale()
  if (sx < 0 || Math.abs(sx - sy) > 1e-3 * sx || Math.abs(sx - sz) > 1e-3 * sx)
    throw new Error(`${node.getName()} is mirrored or stretched: its normals would be wrong`)
  const material = primitive.getMaterial()
  const mover = moverOf(node)
  // A part that opens turns about its hinge, so its points count from there.
  const [hx, hy, hz] = mover?.hinge ?? [0, 0, 0]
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
    const look = `${material.getName()} ${tint.map((c) => c.toFixed(3))}`
    const key = `${mover?.name} ${look}`
    if (!pieces.has(key))
      pieces.set(key, {
        mover,
        look,
        material,
        tint,
        points: [],
        normals: [],
        st: [],
        st1: [],
        corners: [],
      })
    const piece = pieces.get(key)
    // Coloured plastic takes its colour from the vertices and only its grain from a picture.
    const uv = isPlastic(piece) ? uv2 : uv0
    piece.at ??= uv0?.getElement(corners[0], [])
    for (const v of corners) {
      const id = `${key} ${v}`
      if (!seen.has(id)) {
        seen.set(id, piece.points.length)
        const [x, y, z] = position.getElement(v, [])
        const at = [0, 1, 2].map((r) => m[r] * x + m[r + 4] * y + m[r + 8] * z + m[r + 12])
        piece.points.push([at[0] - hx, at[1] - hy, at[2] - hz])
        const [a, b, c] = normal.getElement(v, [])
        const turned = [0, 1, 2].map((r) => m[r] * a + m[r + 4] * b + m[r + 8] * c)
        const length = Math.hypot(...turned) || 1
        piece.normals.push(turned.map((n) => n / length))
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

/** Where everything is. The viewer looks for tap actions in the scene of a scene library. */
const SCENE = '/Root/Scenes/Scene'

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
const placed = (name, [x, y, z], [a, b, c, w], children = '') => `def Xform "${name}" {
    matrix4d xformOp:transform = ( ${[
      [1 - 2 * (b * b + c * c), 2 * (a * b + c * w), 2 * (a * c - b * w), 0],
      [2 * (a * b - c * w), 1 - 2 * (a * a + c * c), 2 * (b * c + a * w), 0],
      [2 * (a * c + b * w), 2 * (b * c - a * w), 1 - 2 * (a * a + b * b), 0],
      [x, y, z, 1],
    ]
      .map(tuple)
      .join(', ')} )
    uniform token[] xformOpOrder = ["xformOp:transform"]
    ${children}
  }`

/** Tap: say the word and open, wait, close. Another tap on the way changes nothing. */
function behaviour({ name, sound, seconds }) {
  const path = `${SCENE}/Behaviours/tap_${name}`
  const part = `${SCENE}/${name}`
  const move = (id, target) => `def Preliminary_Action "${id}" {
        uniform token info:id = "Transform"
        rel affectedObjects = [<${part}>]
        rel xformTarget = <${target}>
        uniform double duration = ${number(seconds)}
        uniform token type = "absolute"
        uniform token easeType = "inout"
      }`
  const group = (id, type, actions, children) => `def Preliminary_Action "${id}" {
      uniform token info:id = "Group"
      uniform token type = "${type}"
      uniform token multiplePerformOperation = "ignore"
      uniform bool loops = 0
      uniform int performCount = 1
      rel actions = [${actions.map((action) => `<${path}/${action}>`).join(', ')}]
      ${children.join('\n      ')}
    }`
  return `def Preliminary_Behavior "tap_${name}" {
    uniform bool exclusive = 0
    rel triggers = [<${path}/tap>]
    rel actions = [<${path}/all>]
    def Preliminary_Trigger "tap" {
      uniform token info:id = "TapGesture"
      rel affectedObjects = [<${part}>]
    }
    ${group(
      'all',
      'parallel',
      ['all/say', 'all/move'],
      [
        `def Preliminary_Action "say" {
        uniform token info:id = "Audio"
        rel affectedObjects = [<${part}>]
        asset audio = @./${sound}@
        uniform token type = "play"
        uniform double gain = 1
        uniform token auralMode = "nonSpatial"
      }`,
        group(
          'move',
          'serial',
          ['all/move/open', 'all/move/wait', 'all/move/close'],
          [
            move('open', `${SCENE}/${name}_open`),
            `def Preliminary_Action "wait" {
        uniform token info:id = "Wait"
        uniform double duration = ${STAYS_OPEN_SECONDS}
      }`,
            move('close', `${SCENE}/${name}_closed`),
          ],
        ),
      ],
    )}
  }`
}

const materials = new Map()
const counts = {}
const next = (name) => {
  counts[name] = (counts[name] ?? 0) + 1
  return `${name}_${counts[name]}`
}
/** Meshes by the part they move with; `undefined` for the ones that stand still. */
const meshes = new Map([undefined, ...movers.values()].map((mover) => [mover, []]))
for (const piece of pieces.values()) {
  // Glass with no colour at all is there for the app to tap.
  if (piece.material.getAlphaMode() === 'BLEND' && piece.tint[3] === 0) continue
  const name = piece.material.getName().replaceAll('-', '_')
  if (!materials.has(piece.look))
    materials.set(piece.look, await describeMaterial(piece, next(name)))
  meshes.get(piece.mover).push(describeMesh(piece, next(`mesh_${name}`), materials.get(piece.look)))
}
const still = [0, 0, 0, 1]
const opening = [...movers.values()].map((mover) => {
  copyFileSync(join(root, 'apps/web/public/audio', mover.sound), join(work, mover.sound))
  return [
    placed(mover.name, mover.hinge, still, meshes.get(mover).join('\n    ')),
    // Empty: they only tell the viewer where to move the part.
    placed(`${mover.name}_open`, mover.hinge, mover.open),
    placed(`${mover.name}_closed`, mover.hinge, still),
  ].join('\n  ')
})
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
  def Xform "Body" {
    ${meshes.get(undefined).join('\n    ')}
  }
  ${opening.join('\n  ')}
  def Scope "Materials" {
    ${[...materials.values()].map((m) => m.text).join('\n    ')}
  }
  def Scope "Behaviours" {
    ${[...movers.values()].map(behaviour).join('\n    ')}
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
const triangles = [...pieces.values()].reduce((n, p) => n + p.corners.length / 3, 0)
console.log(
  `${target}: ${pieces.size} pieces, ${movers.size} parts that open, ${triangles} triangles, ` +
    `${(statSync(target).size / 1024 ** 2).toFixed(2)} MB`,
)
