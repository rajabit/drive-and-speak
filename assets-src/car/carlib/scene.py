"""Puts the car together: names, hierarchy and movements, as packages/contracts/src/parts.ts asks."""

import json
import math

import bpy
import numpy as np

from . import atlas as A
from . import bay, body, exterior as X, interior as I
from . import shape as S
from .kit import box, empty, hinge, join, parent, plate


class Clips:
    """Movements, written in glTF axes for finish.mjs to add."""

    def __init__(self):
        self.all = {}

    @staticmethod
    def _keys(seconds):
        t = np.linspace(0, 1, 9)
        return (t * seconds).round(4).tolist(), t * t * (3 - 2 * t)

    def _add(self, clip, node, path, times, values):
        self.all.setdefault(f'action__{clip}', []).append(
            {'node': node.name, 'path': path, 'times': times, 'values': np.asarray(values).round(6).tolist()}
        )

    def turn(self, clip, node, axis, degrees, seconds=0.7, there_and_back=False):
        times, ease = self._keys(seconds)
        if there_and_back:
            ease = np.sin(np.linspace(0, 1, 9) * math.pi)
        x, y, z = np.array(axis, float) / np.linalg.norm(axis)
        half = np.radians(degrees) * ease / 2
        s = np.sin(half)
        self._add(clip, node, 'rotation', times, np.stack([x * s, z * s, -y * s, np.cos(half)], 1))

    def slide(self, clip, node, move, seconds=0.6, path=None):
        """`path`: further way-points after `move`, all relative to rest."""
        times, ease = self._keys(seconds)
        at = np.array(node.location)  # local: parents are unrotated and unscaled
        stops = np.array([(0, 0, 0), move, *(path or [])], float)
        k = np.linspace(0, 1, len(stops))
        p = at + np.stack([np.interp(ease, k, stops[:, a]) for a in range(3)], 1)
        self._add(clip, node, 'translation', times, np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1))

    def morph(self, clip, node, seconds=0.9):
        times, ease = self._keys(seconds)
        self._add(clip, node, 'weights', times, ease[:, None])


def build(anim_path):
    clips = Clips()
    skin = body.build()
    static = {}  # group: [objects]
    keep = lambda group, *obs: static.setdefault(group, []).extend(o for o in obs if o is not None)

    def part(name, ob, at=None, to=None):
        ob.name = ob.data.name = name if name.startswith(('part__', 'light__', 'needle__')) else f'part__{name}'
        if at is not None:
            hinge(ob, at)
        if to is not None:
            parent(ob, to)
        return ob

    sides = ((1, 'left'), (-1, 'right'))

    # ---- body
    keep('shell', skin['frame'], skin['wings'], skin['scuttle'], skin['chin'], skin['skirt'], skin['sills'],
         skin['quarter__left'], skin['quarter__right'], body.backing())  # fmt: skip
    for key in ('grille', 'intake', 'vent'):
        m = skin[key]
        n = body.normals(S.skin, m.v)
        keep('shell', body.obj(key, body.Tri(m.v - n * 0.032, m.t), n, 'atlas', A.flat('black')))
    keep('shell', *X.slats('i', lambda z: 0.545 - 0.53 * (z - 0.235), (0.268, 0.307, 0.346, 0.383), 0))
    keep('shell', *X.slats('g', lambda z: 0.505, (0.679, 0.701), 0, 'gloss', 0.004, 0.022))
    keep('shell', X.fin())
    for x in (-S.TRACK, S.TRACK):
        for y in (S.FRONT_AXLE, S.REAR_AXLE):
            keep('shell', X.brakes(x, y), X.arch_liner(x, y))
    part('roof', skin['part__roof'])
    part('windscreen', skin['part__windscreen'])
    part('bumper__front', skin['part__bumper__front'])
    part('bumper__rear', skin['part__bumper__rear'])
    part('exhaust-pipe', X.exhaust())
    part('number-plate__front', X.number_plate(-1))
    part('l-plate__front', X.l_plate(-1))

    lid = part('bonnet', join('part__bonnet', skin['part__bonnet'], bay.bonnet_inside()), (0, -1.03, 0.975))
    clips.turn('bonnet', lid, (1, 0, 0), -52, 0.9)

    # ---- wheels: one set of meshes shared by all four
    meshes = dict(zip(('wheel', 'tyre', 'tyre-tread', 'valve-cap'), X.wheel_meshes()))
    first = True
    for end, y in (('front', S.FRONT_AXLE), ('rear', S.REAR_AXLE)):
        for s, side in sides:
            for key, ob in meshes.items():
                o = ob if first else ob.copy()
                if not first:
                    bpy.context.scene.collection.objects.link(o)
                o.name = f'part__{key}__{end}-{side}'
                o.location = (s * S.TRACK, y, S.WHEEL_R)
                o.rotation_euler = (0, 0, 0 if s > 0 else math.pi)
            first = False

    # ---- doors: skin, window frame, trim, handle; the window, mirror and switches travel along
    for s, side in sides:
        for rear in (False, True):
            key = f'rear-{side}' if rear else side
            trim, at1 = I.door_trim(s, rear)
            grip, cup = X.door_handle(s, 1.02 if rear else 0.17)
            door = join('d', cup, skin[f'door__{key}'], skin[f'frame__{key}'], trim)
            y = 0.345 if rear else -0.720
            x = s * (0.852 if rear else 0.845)
            part(f'door__{key}', door, (x, y, 0.6))
            clips.turn('door', door, (0, 0, 1), -s * (58 if rear else 62), 0.9)
            pane = part(f'side-window__{key}', skin[f'part__side-window__{key}'], (0, 0, 0), door)
            if not rear:
                clips.slide('side-window', pane, (s * 0.085, 0.0, -0.335), 1.0)
            part(f'door-handle__{key}', grip, None, door)
            if not rear:
                glass, lamp = X.mirror(s)
                mirror = part(f'wing-mirror__{side}', glass, None, door)
                part(f'light__indicator-{side}__mirror', lamp, None, mirror)
                if s < 0:
                    part('window-switch', I.window_switches(at1), None, door)

    # ---- tailgate
    spoiler, high_lamp = X.spoiler()
    gate = part('boot', join('part__boot', skin['gate'], skin['gate-bar'], spoiler, I.gate_lining()), (0, 1.47, 1.375))
    clips.turn('boot', gate, (1, 0, 0), 74, 1.0)
    glass = part('rear-window', skin['part__rear-window'], None, gate)
    part('light__brake__centre', high_lamp, None, gate)
    arm, pivot, axis = X.rear_wiper()
    clips.turn('rear-wiper', part('rear-wiper', arm, pivot, gate), axis, -120, 0.9)
    part('number-plate__rear', X.number_plate(1), None, gate)
    part('l-plate__rear', X.l_plate(1), None, gate)

    # ---- lamps
    for s, side in sides:
        head, lamps = X.headlamp(skin[f'head__{side}'], s)
        part(f'headlight__{side}', head)
        for key in ('headlight-dipped', 'headlight-main'):
            part(f'light__{key}__{side}', lamps[key], None, head)
        # the amber strip is a part of its own, so a learner can tap it
        ind = part(f'indicator__{side}', X.indicator_bed(s))
        part(f'light__indicator-{side}__front', lamps['indicator'], None, ind)
        tail, brake, lamps = X.tail_lamp(skin[f'tail__{side}'], s)
        part(f'tail-light__{side}', tail)
        part(f'brake-light__{side}', brake)
        part(f'light__tail__{side}', lamps['tail'], None, tail)
        part(f'light__indicator-{side}__rear', lamps['indicator'], None, tail)
        part(f'light__brake__{side}', lamps['brake'], None, brake)
    for key, x, art, mat in (('rear-fog', -0.40, 'prism', 'lamp-red'), ('reversing', 0.40, 'light', 'lamp-white')):
        s = 1 if x > 0 else -1
        bezel = X.patch('bezel', 1, (x + 0.082, x - 0.082), (0.300, 0.364), 'gloss', 0.004, 6, 2, 0.012)
        cover = part(f'{key}-light', bezel)
        part(f'light__{key}', X.patch('lamp', 1, (x + 0.074, x - 0.074), (0.307, 0.357), art, 0.008, 6, 2, 0.006, mat), None, cover)

    # ---- fuel flap, wipers
    flap = part('fuel-cap', skin['part__fuel-cap'], (-0.845, 1.375, 0.835))
    clips.turn('fuel-cap', flap, (0, 0, 1), 105, 0.6)
    keep('shell', X.fuel_filler())
    for side, a, b in (('right', -0.600, 0.020), ('left', 0.000, 0.560)):
        arm, pivot, axis = X.wiper(a, b)
        clips.turn('windscreen-wiper', part(f'windscreen-wiper__{side}', arm, pivot), axis, 84, 0.8)

    # ---- cabin
    dash, glove = I.dashboard()
    part('dashboard', dash)
    lid = part('glove-compartment', glove, (I.GLOVE[0], -0.565, I.GLOVE[1] - I.GLOVE[3] / 2))
    clips.turn('glove-compartment', lid, (1, 0, 0), -62, 0.6)
    dials = I.cluster()
    keep('cabin', dials.pop('cluster-back'), dials.pop('arrows'), dials.pop('fog-tile'))
    for key, value in dials.items():
        if key.startswith('part__'):
            part(key, value)
    for key, value in dials.items():
        if key.startswith('needle__'):
            dial = key.split('__')[1]
            ob, at = value
            part(f'needle__{dial}', ob, at, bpy.data.objects[f'part__{dial}'])
            clips.turn(dial, ob, (0, -1, 0), {'speedometer': 260 * 30 / 140, 'rev-counter': 260 * 2.5 / 7}[dial], 0.9)
        if key.startswith('light__'):
            to = {'light__dash-main-beam': 'part__main-beam-light', 'light__dash-abs': 'part__abs-warning-light'}.get(key)
            part(key, value, None, bpy.data.objects[to] if to else None)
    for key, value in I.controls().items():
        if isinstance(value, tuple):
            knob = part(key, *value)
            clips.turn('headlight-switch', knob, (0, 1, 0), 45, 0.4)
        elif key.startswith('part__'):
            part(key, value)
        else:
            keep('cabin', value)
    wheel, horn = I.steering_wheel()
    wheel = part('steering-wheel', wheel, I.WHEEL)
    clips.turn('steering-wheel', wheel, I.AXIS, 95, 0.9)
    horn = part('horn', horn, I.WHEEL, wheel)
    clips.slide('horn', horn, tuple(-0.007 * np.array(I.AXIS)), 0.4)
    turns = {'part__indicator-stalk': ((0, 1, 0), 13), 'part__wiper-stalk': ((0, 1, 0), 13), 'part__ignition': ((0, 1, 0), 62)}
    for key, value in I.column().items():
        if key in turns:
            ob = part(key, *value)
            axis, degrees = turns[key]
            clips.turn(key[6:], ob, axis, degrees, 0.4)
        else:
            keep('cabin', value)
    for key, (ob, at) in I.pedals().items():
        clips.turn(key[6:], part(key, ob, at), (1, 0, 0), -9 if 'acc' in key else -12, 0.4)
    for key, value in I.console().items():
        if key == 'part__gear-stick':
            ob = part(key, *value)
            clips.turn('gear-stick', ob, (1, 0, 0), 15, 0.5)
        elif key == 'part__handbrake':
            ob = part(key, *value)
            clips.turn('handbrake', ob, (1, 0, 0), -27, 0.5)
        else:
            keep('cabin', value)
    seat = part('driver-seat', I.front_seat(I.DX, 's'), (I.DX, 0.1, 0.3))
    clips.slide('driver-seat', seat, (0, -0.10, 0), 0.8)
    rest = part('head-restraint', I.head_rest(I.DX, 'h'), (I.DX, 0.54, 1.10), seat)
    clips.slide('head-restraint', rest, (0, 0.012, 0.055), 0.6)
    keep('cabin', I.front_seat(-I.DX, 'p'), I.head_rest(-I.DX, 'ph'), I.rear_seats(), I.belt_fixings(), I.lining(),
         I.roof_fittings(), I.floor(), I.parcel_shelf())  # fmt: skip
    belt, (hang, worn) = I.seat_belt()
    belt = part('seat-belt', belt)
    clips.morph('seat-belt', belt, 1.0)
    tongue = I.belt_tongue(hang)
    tongue.name = 'belt-tongue'
    hinge(tongue, hang)
    parent(tongue, belt)
    clips.slide('seat-belt', tongue, tuple(worn - hang), 1.0)
    part('rear-view-mirror', I.rear_view_mirror())
    lever, base = I.bonnet_release()
    lever = part('bonnet-release', lever, (-0.645, -0.590, 0.530))
    clips.slide('bonnet-release', lever, (0, 0.035, 0), 0.4)
    keep('cabin', base)

    # ---- engine bay
    keep('bay', *bay.walls(), *bay.sundries())
    part('engine', bay.engine())
    part('engine-oil', bay.oil_cap())
    stick, at = bay.dipstick()
    clips.slide('dipstick', part('dipstick', stick, at), (0, -0.03, 0.34), 0.9)
    part('coolant-reservoir', bay.coolant())
    part('brake-fluid', bay.brake_fluid())
    part('washer-fluid', bay.washer_fluid())
    part('battery', bay.battery())

    for group, obs in static.items():
        join(group, *obs)

    # ---- places
    for name, at in (
        ('driver-eye', I.EYE),
        ('examiner-seat', (0.37, 0.14, 0.52)),
        ('view-exterior', (-3.2, -3.7, 1.55)),
        ('view-interior', I.EYE),
        ('view-engine-bay', (-0.10, -2.55, 1.72)),
    ):
        empty(f'anchor__{name}', at)

    bpy.context.view_layer.update()
    with open(anim_path, 'w') as handle:
        json.dump(clips.all, handle)
