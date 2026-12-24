import {
  MeshStandardMaterial,
  ShaderMaterial,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import type { PanoramaUniforms } from './Panorama'

/**
 * Looks up a direction in the 360° picture. The middle of the picture sits at
 * +Z, where the car faces, and its right half on the learner's right (-X).
 */
const LOOK = /* glsl */ `
  uniform sampler2D view;
  uniform float viewYaw;
  uniform sampler2D before;
  uniform float beforeYaw;
  uniform float dissolve;

  vec2 panoramaUv(vec3 d, float yaw) {
    return vec2(
      fract(atan(-d.x, d.z) * 0.15915494 + 0.5 + yaw),
      asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5
    );
  }
  vec3 look(vec3 direction) {
    vec3 d = normalize(direction);
    vec3 colour = texture2D(view, panoramaUv(d, viewYaw)).rgb;
    if (dissolve > 0.0)
      colour = mix(colour, texture2D(before, panoramaUv(d, beforeYaw)).rgb, dissolve);
    return colour;
  }
`

/** Drawn infinitely far away, so both eyes in a headset see the same picture. */
export function backdropMaterial(uniforms: PanoramaUniforms) {
  return new ShaderMaterial({
    uniforms,
    side: 2,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      ${LOOK}
      varying vec3 vDirection;
      void main() {
        gl_FragColor = vec4(look(vDirection), 1.0);
      }
    `,
  })
}

/**
 * Mirror glass that reflects the 360° picture. Built on the standard material
 * because `Car.highlight` tints a copy of it, and the copy must still reflect.
 */
export class MirrorMaterial extends MeshStandardMaterial {
  constructor(private panorama?: PanoramaUniforms) {
    super({ color: 0x000000, roughness: 1, metalness: 0, toneMapped: false })
    this.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, this.panorama)
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${LOOK}\nvoid main() {`)
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
          vec3 mirrored = look(inverseTransformDirection(
            reflect(-normalize(vViewPosition), normal), viewMatrix));
          totalEmissiveRadiance += pow(mirrored, vec3(2.2)) * 0.85;`,
        )
    }
  }

  override copy(source: this) {
    super.copy(source)
    this.panorama = source.panorama
    return this
  }
}
