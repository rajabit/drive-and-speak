import {
  BufferAttribute,
  BufferGeometry,
  Color,
  GLSL3,
  Mesh,
  NearestFilter,
  NoBlending,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three'
import type { Piece } from './merge'

const point = new Vector3()
/** Pixels along each side of the six pictures. About as sharp as the learner's own view. */
const SHARPNESS = 1024
const SIDES = [
  [1, 0, 0],
  [-1, 0, 0],
  // Not quite straight up and down, where the camera could not tell which way is front.
  [0, 1, 0.001],
  [0, -1, 0.001],
  [0, 0, 1],
  [0, 0, -1],
] as const

/** Paints every triangle in a colour of its own, which is its number. */
const numbered = () =>
  new ShaderMaterial({
    glslVersion: GLSL3,
    side: 2,
    blending: NoBlending,
    vertexShader: /* glsl */ `
      flat out int triangle;
      void main() {
        triangle = gl_VertexID / 3 + 1;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      flat in int triangle;
      out vec4 colour;
      void main() {
        colour = vec4(triangle & 255, (triangle >> 8) & 255, triangle >> 16, 255) / 255.0;
      }
    `,
  })

/**
 * Which triangles can be seen from one point, looking every way. The driver's head turns but never
 * moves, so six in seven of the car's triangles are hidden for good and need not be drawn. The
 * pieces hide each other, so leave out glass and whatever moves.
 */
export function seenFrom(
  renderer: WebGLRenderer,
  pieces: readonly Piece[],
  eye: Vector3,
): Uint8Array[] {
  const seen = pieces.map(({ mesh }) => new Uint8Array((mesh.geometry.index?.count ?? 0) / 3))
  const starts: number[] = []
  let count = 0
  for (const triangles of seen) {
    starts.push(count)
    count += triangles.length
  }

  const corners = new Float32Array(count * 9)
  let at = 0
  for (const { mesh, matrix } of pieces) {
    const { index } = mesh.geometry
    if (!index) continue
    for (let i = 0; i < index.count; i++) {
      mesh.getVertexPosition(index.getX(i), point).applyMatrix4(matrix).toArray(corners, at)
      at += 3
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(corners, 3))
  const material = numbered()
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  const scene = new Scene().add(mesh)
  // Black is number 0, which is no triangle.
  scene.background = new Color(0)
  const target = new WebGLRenderTarget(SHARPNESS, SHARPNESS, {
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  })
  const camera = new PerspectiveCamera(90, 1, 0.05, 20)
  camera.position.copy(eye)
  const pixels = new Uint8Array(SHARPNESS * SHARPNESS * 4)
  const found = new Uint8Array(count + 1)
  const before = renderer.getRenderTarget()
  renderer.setRenderTarget(target)
  for (const [x, y, z] of SIDES) {
    camera.lookAt(eye.x + x, eye.y + y, eye.z + z)
    renderer.render(scene, camera)
    renderer.readRenderTargetPixels(target, 0, 0, SHARPNESS, SHARPNESS, pixels)
    for (let i = 0; i < pixels.length; i += 4)
      found[
        (pixels[i] as number) | ((pixels[i + 1] as number) << 8) | ((pixels[i + 2] as number) << 16)
      ] = 1
  }
  renderer.setRenderTarget(before)
  target.dispose()
  material.dispose()
  geometry.dispose()

  seen.forEach((triangles, piece) => {
    const start = (starts[piece] as number) + 1
    triangles.set(found.subarray(start, start + triangles.length))
  })
  return seen
}
