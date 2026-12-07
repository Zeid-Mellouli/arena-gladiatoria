"""Example animated pickup: a gold coin with a looping "Spin" animation clip.
In three.js: const mixer = new AnimationMixer(root); mixer.clipAction(clips[0]).play();
"""
import math
import os
import sys

import bpy

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "blender", "lib"))
import gamedev_blender as gb  # noqa: E402

a = gb.args()
gb.reset_scene()

gold = gb.material("Gold", "#e8b84a", roughness=0.3, metallic=1.0, emission="#ffcf5a", emission_strength=0.2)
coin = gb.cylinder("Coin", radius=0.3, depth=0.06, vertices=24, mat=gold)
coin.rotation_euler = (math.radians(90), 0, 0)  # stands up, faces -Y (three.js forward)
bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
gb.bevel(coin, width=0.012, segments=2)
gb.shade(coin, flat=False)
gb.origin_to_bottom(coin)
coin.location.z = 0.0

scene = bpy.context.scene
scene.frame_start, scene.frame_end = 1, 61
coin.rotation_euler = (0, 0, 0)
coin.keyframe_insert("rotation_euler", frame=1)
coin.rotation_euler = (0, 0, math.radians(360))
coin.keyframe_insert("rotation_euler", frame=61)
coin.animation_data.action.name = "Spin"

gb.finish(a, "coin")
