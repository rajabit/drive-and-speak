import {
  AlwaysStencilFunc,
  type BufferGeometry,
  DoubleSide,
  InstancedBufferGeometry,
  Mesh,
  NotEqualStencilFunc,
  ReplaceStencilOp,
  ShaderMaterial,
  Vector2,
  Vector4,
} from 'three'

/**
 * A white line round a part, like the border on a road sign. The part is first
 * marked in the stencil buffer, then drawn again eight times in one call, each
 * copy moved a few pixels outwards, wherever the mark is not. Unlike pushing the
 * surface out along its normals, this also works for flat panels.
 */
const WIDTH_PIXELS = 3
const COPIES = 8

const vertexShader = /* glsl */ `
  uniform vec2 shift;
  void main() {
    vec4 place = modelViewMatrix * vec4(position, 1.0);
    // Slightly nearer to the eye along the same line of sight, to stay clear of the panels beside it.
    place.xyz *= 0.985;
    gl_Position = projectionMatrix * place;
    float angle = float(gl_InstanceID) * ${((2 * Math.PI) / COPIES).toFixed(6)};
    gl_Position.xy += vec2(cos(angle), sin(angle)) * shift * gl_Position.w;
  }
`
const fragmentShader = 'void main() { gl_FragColor = vec4(1.0); }'

const mask = new ShaderMaterial({
  vertexShader,
  fragmentShader,
  uniforms: { shift: { value: new Vector2() } },
  side: DoubleSide,
  transparent: true,
  depthWrite: false,
  colorWrite: false,
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: AlwaysStencilFunc,
  stencilZPass: ReplaceStencilOp,
})
const border = new ShaderMaterial({
  vertexShader,
  fragmentShader,
  uniforms: { shift: { value: new Vector2() } },
  side: DoubleSide,
  transparent: true,
  depthWrite: false,
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: NotEqualStencilFunc,
})

const viewport = new Vector4()
const copies = new WeakMap<BufferGeometry, InstancedBufferGeometry>()

/** Shares the buffers of `source`, so it must never be disposed: that would free them for both. */
function repeated(source: BufferGeometry) {
  let geometry = copies.get(source)
  if (!geometry) {
    geometry = new InstancedBufferGeometry()
    geometry.instanceCount = COPIES
    geometry.setIndex(source.index)
    geometry.setAttribute('position', source.getAttribute('position'))
    copies.set(source, geometry)
  }
  return geometry
}

/** Two helper meshes to add to `mesh`. They need a canvas with a stencil buffer. */
export function outlineOf(mesh: Mesh): Mesh[] {
  const marked = new Mesh(mesh.geometry, mask)
  const line = new Mesh(repeated(mesh.geometry), border)
  // Every mark must be there before the first line, so parts made of several meshes get one outline.
  marked.renderOrder = 1000
  line.renderOrder = 1001
  line.onBeforeRender = (renderer) => {
    renderer.getCurrentViewport(viewport)
    const width = 2 * WIDTH_PIXELS * renderer.getPixelRatio()
    border.uniforms.shift?.value.set(width / viewport.z, width / viewport.w)
  }
  for (const helper of [marked, line]) helper.raycast = () => {}
  return [marked, line]
}
