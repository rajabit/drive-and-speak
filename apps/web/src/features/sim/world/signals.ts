import {
  AddEquation,
  Box3,
  BufferGeometry,
  Color,
  CustomBlending,
  Float32BufferAttribute,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
} from 'three'
import { CROSSROADS } from '../places'
import type { Signal } from '../store'
import { HAZE_DENSITY } from './sky'

const { signals, signalHead: head, kerbHeight } = CROSSROADS
type Signals = Record<'x' | 'z', Signal>

/** From the top, as on every British signal. */
const LENSES = ['red', 'amber', 'green'] as const
const LIT: Record<Signal, readonly (typeof LENSES)[number][]> = {
  red: ['red'],
  'red-amber': ['red', 'amber'],
  green: ['green'],
  amber: ['amber'],
}
/** British green has a lot of blue in it, so that people who cannot tell red from green can see it. */
const COLOURS = [new Color(0xff2114), new Color(0xffa400), new Color(0x12f0a0)]

/** Metres in front of the lens in the model. */
const IN_FRONT = 0.005
const LENS = head.lens.toFixed(3)
/** The glow is this many times as wide as the lens. */
const GLOW_WIDTH = '4.0'

/** One number for each lens: the three for the road along X, then the three for the road along Z. */
export function lamps({ x, z }: Signals, into: number[] = []): number[] {
  LENSES.forEach((lens, i) => {
    into[i] = Number(LIT[x].includes(lens))
    into[i + 3] = Number(LIT[z].includes(lens))
  })
  return into
}

/** The lenses of one crossroads, in its own metres. `facing` is the way the light shines. */
export const lenses = signals.flatMap(({ x, z, axis }) =>
  [1, -1].flatMap((way) =>
    LENSES.map((lens, i) => {
      const facing = axis === 'x' ? ([way, 0] as const) : ([0, way] as const)
      const out = head.out + IN_FRONT
      return {
        lamp: axis === 'x' ? i : i + 3,
        at: [x + facing[0] * out, kerbHeight + head[lens], z + facing[1] * out] as const,
        facing,
      }
    }),
  ),
)

/**
 * The lights that are on, over the dark lenses of the model, at every crossroads: one draw call for
 * each. Every lens has two squares. One is the lens itself. The other, the glow, turns to whoever
 * looks and grows a little with distance, as a bright light does to the eye.
 */
export class LitSignals {
  private readonly lit = lamps({ x: 'red', z: 'red' })
  private readonly geometry = squares()
  private readonly material = new ShaderMaterial({
    name: 'signals',
    uniforms: { lit: { value: this.lit }, colours: { value: COLOURS } },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    // The lens covers what is behind it and the glow only adds to it, in one go
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    toneMapped: false,
  })

  /** Another set, for one more crossroads. */
  mesh(): Mesh {
    const mesh = new Mesh(this.geometry, this.material)
    mesh.name = 'signals'
    // After the markings on the road
    mesh.renderOrder = 2
    return mesh
  }

  show(signals: Signals) {
    lamps(signals, this.lit)
  }

  dispose() {
    this.geometry.dispose()
    this.material.dispose()
  }
}

function squares(): BufferGeometry {
  const position: number[] = []
  const corner: number[] = []
  const facing: number[] = []
  const lamp: number[] = []
  const glow: number[] = []
  const index: number[] = []
  for (const isGlow of [0, 1])
    for (const lens of lenses) {
      const first = lamp.length
      for (const [across, up] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        position.push(...lens.at)
        corner.push(across, up)
        facing.push(...lens.facing)
        lamp.push(lens.lamp)
        glow.push(isGlow)
      }
      index.push(first, first + 1, first + 2, first, first + 2, first + 3)
    }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('corner', new Float32BufferAttribute(corner, 2))
  geometry.setAttribute('facing', new Float32BufferAttribute(facing, 2))
  geometry.setAttribute('lamp', new Float32BufferAttribute(lamp, 1))
  geometry.setAttribute('glow', new Float32BufferAttribute(glow, 1))
  geometry.setIndex(index)
  // All corners of a square are at its middle until the shader moves them
  geometry.boundingBox = new Box3().setFromArray(position).expandByScalar(1)
  return geometry
}

const vertexShader = /* glsl */ `
  attribute vec2 corner;
  attribute vec2 facing;
  attribute float lamp;
  attribute float glow;
  uniform float lit[6];
  uniform vec3 colours[3];
  varying vec2 vAt;
  varying vec3 vColour;
  varying float vGlow;
  varying float vShare;
  varying float vCore;

  void main() {
    int which = int(lamp + 0.5);
    vec3 ahead = normalize(mat3(modelViewMatrix) * vec3(facing.x, 0.0, facing.y));
    vec4 middle = modelViewMatrix * vec4(position, 1.0);
    float away = length(middle.xyz);
    float front = dot(ahead, -middle.xyz / away);
    // Dark, or seen from behind
    if (lit[which] < 0.5 || front < 0.02) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    vAt = corner;
    vColour = colours[which % 3];
    vGlow = glow;
    vCore = 0.0;
    float hazy = away * ${HAZE_DENSITY};
    vShare = exp(-hazy * hazy);
    if (glow < 0.5) {
      vec3 up = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
      middle.xyz += (cross(up, ahead) * corner.x + up * corner.y) * ${LENS};
    } else {
      // A lens at the far end of the road is two or three points wide: too few to be read
      float wide = ${LENS} * clamp(away / 45.0, 1.0, 2.0);
      middle.xy += corner * wide * ${GLOW_WIDTH};
      // In front of the hood, which would cut the glow in half
      middle.xyz *= 1.0 - min(0.3, away * 0.5) / away;
      vShare *= smoothstep(0.02, 0.5, front);
      vCore = smoothstep(20.0, 45.0, away);
    }
    gl_Position = projectionMatrix * middle;
  }
`

const fragmentShader = /* glsl */ `
  varying vec2 vAt;
  varying vec3 vColour;
  varying float vGlow;
  varying float vShare;
  varying float vCore;

  void main() {
    float off = length(vAt);
    float cover;
    float light;
    vec3 colour = vColour;
    if (vGlow < 0.5) {
      cover = 1.0 - smoothstep(1.0 - fwidth(off) * 1.5, 1.0, off);
      light = cover;
      colour = mix(colour, vec3(1.0), 0.12 * (1.0 - off * off));
    } else {
      off *= ${GLOW_WIDTH};
      cover = vCore * (1.0 - smoothstep(0.75, 1.15, off));
      light = cover + 0.4 * exp(-off * 0.9) * (1.0 - smoothstep(2.5, ${GLOW_WIDTH}, off));
    }
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * light, cover) * vShare;
  }
`
