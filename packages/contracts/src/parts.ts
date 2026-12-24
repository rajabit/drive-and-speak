/**
 * Every part of the car a learner can tap. Vocabulary, quizzes, scenes and the
 * GLB file all refer to these ids, so a new car model needs no code changes.
 */
export const ZONES = ['exterior', 'interior', 'engine-bay'] as const
export type Zone = (typeof ZONES)[number]

/** `clip`: the GLB must hold an animation. `light`: the app switches lamps. `none`: highlight only. */
export type ActionKind = 'clip' | 'light' | 'none'

type PartSpec = {
  zone: Zone
  action: ActionKind
  /** Goes back by itself: a pedal, the horn, one sweep of a wiper. Its lamps go off with it. */
  springs?: true
  /** Another part that this one works. */
  works?: string
  /** Lamps that switch on when the part is used. */
  lights?: readonly LightId[]
  /** Part that must be open before this one can be seen. */
  behind?: string
}

export const LIGHT_IDS = [
  'headlight-dipped',
  'headlight-main',
  'brake',
  'tail',
  'indicator-left',
  'indicator-right',
  'rear-fog',
  'reversing',
  'dash-main-beam',
  'dash-abs',
  'dash-indicator',
  'dash-fog',
] as const
export type LightId = (typeof LIGHT_IDS)[number]

const HAZARDS = ['indicator-left', 'indicator-right', 'dash-indicator'] as const

export const PARTS = {
  // Exterior
  bonnet: { zone: 'exterior', action: 'clip' },
  boot: { zone: 'exterior', action: 'clip' },
  windscreen: { zone: 'exterior', action: 'none' },
  'wing-mirror': { zone: 'exterior', action: 'none' },
  headlight: { zone: 'exterior', action: 'light', lights: ['headlight-dipped'] },
  'brake-light': { zone: 'exterior', action: 'light', lights: ['brake'] },
  indicator: { zone: 'exterior', action: 'light', lights: ['indicator-left'] },
  tyre: { zone: 'exterior', action: 'none' },
  'number-plate': { zone: 'exterior', action: 'none' },
  'windscreen-wiper': { zone: 'exterior', action: 'clip', springs: true },
  'fuel-cap': { zone: 'exterior', action: 'clip' },
  'exhaust-pipe': { zone: 'exterior', action: 'none' },
  bumper: { zone: 'exterior', action: 'none' },
  'door-handle': { zone: 'exterior', action: 'none' },
  'rear-window': { zone: 'exterior', action: 'none' },
  'tail-light': { zone: 'exterior', action: 'light', lights: ['tail'] },
  'rear-fog-light': { zone: 'exterior', action: 'light', lights: ['rear-fog'] },
  'reversing-light': { zone: 'exterior', action: 'light', lights: ['reversing'] },
  'tyre-tread': { zone: 'exterior', action: 'none' },
  'valve-cap': { zone: 'exterior', action: 'none' },
  wheel: { zone: 'exterior', action: 'none' },
  'side-window': { zone: 'exterior', action: 'clip' },
  door: { zone: 'exterior', action: 'clip' },
  roof: { zone: 'exterior', action: 'none' },
  'rear-wiper': { zone: 'exterior', action: 'clip', springs: true },
  'l-plate': { zone: 'exterior', action: 'none' },
  // Interior
  'steering-wheel': { zone: 'interior', action: 'clip' },
  'gear-stick': { zone: 'interior', action: 'clip' },
  handbrake: { zone: 'interior', action: 'clip' },
  accelerator: { zone: 'interior', action: 'clip', springs: true },
  'brake-pedal': { zone: 'interior', action: 'clip', springs: true, lights: ['brake'] },
  clutch: { zone: 'interior', action: 'clip', springs: true },
  dashboard: { zone: 'interior', action: 'none' },
  speedometer: { zone: 'interior', action: 'clip', springs: true },
  'rev-counter': { zone: 'interior', action: 'clip', springs: true },
  'fuel-gauge': { zone: 'interior', action: 'none' },
  'rear-view-mirror': { zone: 'interior', action: 'none' },
  'seat-belt': { zone: 'interior', action: 'clip' },
  'driver-seat': { zone: 'interior', action: 'clip' },
  'head-restraint': { zone: 'interior', action: 'clip' },
  horn: { zone: 'interior', action: 'clip', springs: true },
  'hazard-light-switch': { zone: 'interior', action: 'light', lights: HAZARDS },
  'rear-demister': { zone: 'interior', action: 'none' },
  'front-demister': { zone: 'interior', action: 'none' },
  'glove-compartment': { zone: 'interior', action: 'clip' },
  ignition: { zone: 'interior', action: 'clip' },
  'indicator-stalk': {
    zone: 'interior',
    action: 'clip',
    lights: ['indicator-left', 'dash-indicator'],
  },
  'wiper-stalk': { zone: 'interior', action: 'clip', springs: true, works: 'windscreen-wiper' },
  'headlight-switch': { zone: 'interior', action: 'clip', lights: ['headlight-dipped', 'tail'] },
  'fog-light-switch': { zone: 'interior', action: 'light', lights: ['rear-fog', 'dash-fog'] },
  'main-beam-light': {
    zone: 'interior',
    action: 'light',
    lights: ['headlight-main', 'dash-main-beam'],
  },
  'abs-warning-light': { zone: 'interior', action: 'light', lights: ['dash-abs'] },
  'window-switch': { zone: 'interior', action: 'none' },
  'air-vent': { zone: 'interior', action: 'none' },
  'bonnet-release': { zone: 'interior', action: 'clip', springs: true },
  'sat-nav': { zone: 'interior', action: 'none' },
  // Engine bay
  engine: { zone: 'engine-bay', action: 'none', behind: 'bonnet' },
  'engine-oil': { zone: 'engine-bay', action: 'none', behind: 'bonnet' },
  dipstick: { zone: 'engine-bay', action: 'clip', behind: 'bonnet' },
  'coolant-reservoir': { zone: 'engine-bay', action: 'none', behind: 'bonnet' },
  'brake-fluid': { zone: 'engine-bay', action: 'none', behind: 'bonnet' },
  'washer-fluid': { zone: 'engine-bay', action: 'none', behind: 'bonnet' },
  battery: { zone: 'engine-bay', action: 'none', behind: 'bonnet' },
} as const satisfies Record<string, PartSpec>

export type PartId = keyof typeof PARTS
export const PART_IDS = Object.keys(PARTS) as [PartId, ...PartId[]]

export function partSpec(id: PartId): PartSpec {
  return PARTS[id]
}

export function isPartId(value: string): value is PartId {
  return Object.hasOwn(PARTS, value)
}

/**
 * Names inside the GLB. Double underscores, because three.js strips dots from
 * node names on load and Blender adds its own dotted suffixes.
 *
 *   part__bonnet, part__tyre__front-left   tappable node (one or more per id)
 *   light__brake__left                     lamp mesh, lit by raising emissiveIntensity
 *   action__bonnet                         animation clip, closed at 0 and open at the end
 *   anchor__driver-eye                     empty node marking a position
 *
 * Space: metres, Y up, ground at y = 0, the car faces +Z. The driver sits on
 * the right, which is NEGATIVE X.
 */
export const ANCHOR_IDS = [
  'driver-eye',
  'examiner-seat',
  'view-exterior',
  'view-interior',
  'view-engine-bay',
] as const
export type AnchorId = (typeof ANCHOR_IDS)[number]

export type CarNodeName =
  | { kind: 'part'; id: PartId; instance?: string }
  | { kind: 'light'; id: LightId; instance?: string }
  | { kind: 'anchor'; id: AnchorId }

export function parseCarNodeName(name: string): CarNodeName | null {
  const [kind, id, instance] = name.split('__')
  if (!id) return null
  const extra = instance ? { instance } : {}
  if (kind === 'part' && isPartId(id)) return { kind, id, ...extra }
  if (kind === 'light' && (LIGHT_IDS as readonly string[]).includes(id))
    return { kind, id: id as LightId, ...extra }
  if (kind === 'anchor' && (ANCHOR_IDS as readonly string[]).includes(id))
    return { kind, id: id as AnchorId }
  return null
}

export const actionClipName = (id: PartId) => `action__${id}`
