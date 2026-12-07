"""Clips shared by the other player classes: same names and time marks as gladiator.py."""
import math

import _character as ch
import _foe as foe
from _character import V


def bake(name, guard, idle, run, attack, block, ball, dist):
    """attack: (windup, mid, follow, recover). idle 2 s, run 0.6 s, attack 1 s, block 0.2 s, roll 0.5 s."""
    keys = foe.strike(guard, *attack)

    def roll(f):
        tuck = ch.keyed([(0, guard), (3, ball), (9, ball), (12, ch.mix(ball, guard, 0.6)), (15, guard)], f)
        k = min(f / 12, 1.0)
        ang = 360 * (0.3 * k + 0.7 * ch.smooth(k))
        weight = min(1.0, f / 3, max(0.0, (14 - f) / 3))
        pivot = V((0, 0, 0.92)) * ch.S
        centre = V((0, 0, 0.92 + (0.56 - 0.92) * weight)) * ch.S
        grounded = ch.solve(tuck, True)[1]
        off = centre - ch.rot((ang, 0, 0)) @ pivot + grounded * (1 - weight)
        return ch.pose(tuck, root=(ang, 0, 0), off=tuple(off / ch.S))

    ch.bake({
        "idle": (60, idle, True),
        "run": (18, run, True),
        "attack": (30, lambda f: ch.keyed(keys, f), True),
        "block": (6, lambda f: ch.mix(guard, block, ch.smooth(f / 6)), True),
        "roll": (15, roll, False),
    })
    ch.finish(name, [
        (idle(0), 0, True), (idle(0), 45, True), (idle(0), 90, True), (idle(0), 180, True),
        (run(4), 60, True), (run(13), -60, True), (ch.keyed(keys, 8), 60, True), (ch.keyed(keys, 11.5), 60, True),
        (ch.keyed(keys, 14), 60, True), (block, 30, True), (roll(4), 70, False), (roll(8), 70, False),
    ], idle(0), dist=dist)
