"""Build a cinematic, Roblox-inspired Blender scene and render a vertical ShortsForge story.

Run with: blender -b --python shortsforge_blender_render.py
Requires Blender 3.6+ and system FFmpeg. Production renders use Eevee where available.
"""
import bpy
import json
import math
import os
import shutil
import subprocess
from mathutils import Vector

PROJECT_DATA = None  # PROJECT_DATA_PLACEHOLDER


def clear_scene():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for block in list(datablocks):
            if block.users == 0:
                datablocks.remove(block)


def mat(name, color, roughness=0.72, metallic=0.0):
    material = bpy.data.materials.new(name)
    material.diffuse_color = (*color, 1)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (*color, 1)
        bsdf.inputs['Roughness'].default_value = roughness
        bsdf.inputs['Metallic'].default_value = metallic
    return material


def cube(name, location, scale, material, bevel=0.055):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material:
        obj.data.materials.append(material)
    if bevel:
        modifier = obj.modifiers.new('Rounded toy-like edges', 'BEVEL')
        modifier.width = min(bevel, min(scale) * 0.22)
        modifier.segments = 3
        obj.modifiers.new('Weighted corner normals', 'WEIGHTED_NORMAL')
    return obj


def sphere(name, location, scale, material, segments=16, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material:
        obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return obj


def cylinder(name, location, radius, depth, material, vertices=12):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=location)
    obj = bpy.context.object
    obj.name = name
    if material:
        obj.data.materials.append(material)
    bevel = obj.modifiers.new('Soft cylinder edges', 'BEVEL')
    bevel.width = min(0.045, radius * 0.2)
    bevel.segments = 2
    obj.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')
    return obj


def cone(name, location, radius, depth, material, vertices=8):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius, radius2=0, depth=depth, location=location)
    obj = bpy.context.object
    obj.name = name
    if material:
        obj.data.materials.append(material)
    bevel = obj.modifiers.new('Soft cone edges', 'BEVEL')
    bevel.width = min(0.035, radius * 0.15)
    bevel.segments = 2
    return obj


def empty(name, location):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.empty_display_type = 'PLAIN_AXES'
    return obj


def parent_keep_world(obj, parent):
    obj.parent = parent
    obj.matrix_parent_inverse = parent.matrix_world.inverted()


def text_object(body, location, size, material, name):
    curve = bpy.data.curves.new(name, 'FONT')
    curve.body = body
    curve.size = size
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.extrude = 0.002
    curve.bevel_depth = 0.001
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (math.radians(90), 0, 0)
    obj.data.materials.append(material)
    return obj


def set_scene_visibility(objects, start, end):
    for obj in objects:
        if start > 1:
            obj.hide_render = True
            obj.keyframe_insert(data_path='hide_render', frame=start - 1)
        obj.hide_render = False
        obj.keyframe_insert(data_path='hide_render', frame=start)
        obj.keyframe_insert(data_path='hide_render', frame=end)
        obj.hide_render = True
        obj.keyframe_insert(data_path='hide_render', frame=end + 1)


def ease_action(obj):
    animation = obj.animation_data
    if not animation or not animation.action or not hasattr(animation.action, 'fcurves'):
        # Blender 5.x moved animation channels into layered actions. Keyframes
        # already default to Bezier interpolation, so keep that native default.
        return
    for curve in animation.action.fcurves:
        for point in curve.keyframe_points:
            point.interpolation = 'BEZIER'


def animate_pivot(obj, start, end, values):
    if end <= start:
        obj.rotation_euler = values[0][1]
        obj.keyframe_insert(data_path='rotation_euler', frame=start)
        return
    span = max(0, end - start)
    for ratio, rotation in values:
        frame = start + round(span * ratio)
        obj.rotation_euler = rotation
        obj.keyframe_insert(data_path='rotation_euler', frame=frame)
    ease_action(obj)


def character(name, x, outfit, hair, skin, accent, mood='mystery', archetype='hero', seed=0):
    """Build a layered block avatar with actual shoulder/hip pivots."""
    parts = []
    root = empty(name + ' character root', (x, 0, 0))

    skin_m = mat(name + ' skin', skin, 0.82)
    outfit_m = mat(name + ' jacket', outfit, 0.68)
    pants_m = mat(name + ' trousers', (0.075, 0.105, 0.17), 0.82)
    hair_m = mat(name + ' hair', hair, 0.9)
    accent_m = mat(name + ' accent', accent, 0.42, 0.12)
    shoe_m = mat(name + ' shoes', (0.025, 0.035, 0.055), 0.5)
    face_m = mat(name + ' face details', (0.025, 0.034, 0.052), 0.32)
    eye_white = mat(name + ' eye whites', (0.94, 0.96, 1.0), 0.3)
    belt_m = mat(name + ' belt', (0.035, 0.045, 0.06), 0.45, 0.15)
    sleeve_m = mat(name + ' sleeve', tuple(min(1, c * 0.78 + 0.06) for c in outfit), 0.74)

    def part(label, local, size, material, bevel=0.045, parent=root):
        obj = cube(name + ' ' + label, (x + local[0], local[1], local[2]), size, material, bevel)
        parent_keep_world(obj, parent)
        parts.append(obj)
        return obj

    # Main torso, layered jacket, collar, belt and pockets.
    part('torso', (0, 0, 1.91), (0.98, 0.54, 1.08), outfit_m, 0.09)
    part('shirt inset', (0, -0.281, 1.91), (0.30, 0.028, 0.88), sleeve_m, 0.018)
    part('jacket zipper', (0, -0.302, 1.88), (0.035, 0.018, 0.80), accent_m, 0.008)
    part('collar left', (-0.16, -0.30, 2.35), (0.22, 0.055, 0.18), accent_m, 0.025)
    part('collar right', (0.16, -0.30, 2.35), (0.22, 0.055, 0.18), accent_m, 0.025)
    for side in (-1, 1):
        part('chest pocket', (side * 0.31, -0.292, 1.99), (0.18, 0.035, 0.20), sleeve_m, 0.02)
        part('pocket flap', (side * 0.31, -0.315, 2.08), (0.19, 0.025, 0.055), accent_m, 0.01)
    part('waist belt', (0, -0.01, 1.30), (0.78, 0.50, 0.15), belt_m, 0.025)
    part('belt buckle', (0, -0.275, 1.30), (0.16, 0.035, 0.12), accent_m, 0.02)
    part('neck', (0, 0, 2.50), (0.30, 0.30, 0.22), skin_m, 0.025)

    # Head with layered hair, brows, eyes, nose and a readable smile.
    head_pivot = empty(name + ' head pivot', (x, 0, 2.77))
    parent_keep_world(head_pivot, root)
    part('head', (0, -0.02, 2.98), (0.86, 0.72, 0.78), skin_m, 0.085, head_pivot)
    part('hair cap', (0, 0.005, 3.36), (0.92, 0.78, 0.25), hair_m, 0.075, head_pivot)
    part('hair fringe centre', (0, -0.393, 3.20), (0.60, 0.065, 0.22), hair_m, 0.035, head_pivot)
    part('hair fringe left', (-0.24, -0.375, 3.16), (0.26, 0.09, 0.25), hair_m, 0.035, head_pivot)
    part('hair fringe right', (0.24, -0.375, 3.16), (0.26, 0.09, 0.25), hair_m, 0.035, head_pivot)
    for side in (-1, 1):
        part('side hair', (side * 0.43, -0.10, 3.09), (0.12, 0.40, 0.43), hair_m, 0.035, head_pivot)
        part('eye white', (side * 0.18, -0.397, 3.01), (0.13, 0.035, 0.15), eye_white, 0.035, head_pivot)
        part('pupil', (side * 0.18, -0.42, 3.00), (0.055, 0.025, 0.085), face_m, 0.018, head_pivot)
        part('eyebrow', (side * 0.18, -0.405, 3.14), (0.16, 0.035, 0.035), hair_m, 0.015, head_pivot)
    part('nose', (0, -0.408, 2.91), (0.07, 0.065, 0.09), skin_m, 0.025, head_pivot)
    part('smile', (0, -0.402, 2.79), (0.18, 0.025, 0.035), face_m, 0.012, head_pivot)
    # A small layered hair tuft makes silhouettes less generic.
    for index in range(3):
        part('hair tuft ' + str(index), ((index - 1) * 0.13, -0.06, 3.53 + (index % 2) * 0.035),
             (0.20, 0.24, 0.18), hair_m, 0.045, head_pivot)

    # Hip and shoulder pivots keep limbs attached while they move.
    leg_pivots = []
    for side, label in ((-1, 'left'), (1, 'right')):
        hip = empty(name + ' ' + label + ' hip', (x + side * 0.24, 0, 1.22))
        parent_keep_world(hip, root)
        leg_pivots.append(hip)
        part(label + ' thigh', (side * 0.24, 0, 0.91), (0.36, 0.43, 0.64), pants_m, 0.045, hip)
        part(label + ' shin', (side * 0.24, -0.005, 0.43), (0.34, 0.41, 0.40), pants_m, 0.04, hip)
        part(label + ' shoe', (side * 0.24, -0.10, 0.17), (0.38, 0.56, 0.22), shoe_m, 0.045, hip)
        part(label + ' shoe stripe', (side * 0.24, -0.388, 0.19), (0.22, 0.025, 0.045), accent_m, 0.012, hip)

    arm_pivots = []
    for side, label in ((-1, 'left'), (1, 'right')):
        shoulder = empty(name + ' ' + label + ' shoulder', (x + side * 0.57, 0, 2.27))
        parent_keep_world(shoulder, root)
        arm_pivots.append(shoulder)
        part(label + ' upper sleeve', (side * 0.59, 0, 1.91), (0.34, 0.43, 0.68), sleeve_m, 0.055, shoulder)
        part(label + ' cuff', (side * 0.59, -0.005, 1.52), (0.33, 0.42, 0.12), accent_m, 0.025, shoulder)
        part(label + ' forearm', (side * 0.59, -0.005, 1.20), (0.31, 0.39, 0.48), outfit_m, 0.04, shoulder)
        part(label + ' hand', (side * 0.59, -0.02, 0.91), (0.28, 0.31, 0.23), skin_m, 0.035, shoulder)
        part(label + ' wrist band', (side * 0.59, -0.225, 1.08), (0.30, 0.035, 0.09), accent_m, 0.018, shoulder)

    # Distinct silhouettes and small props are chosen by the story context.
    if archetype == 'wizard':
        part('wizard hat brim', (0, 0.015, 3.52), (1.02, 0.92, 0.12), accent_m, 0.035, head_pivot)
        hat = cone(name + ' wizard hat', (x, 0.015, 3.91), 0.48, 0.78, hair_m, 8)
        parent_keep_world(hat, head_pivot)
        parts.append(hat)
        part('wizard robe hem', (0, 0.05, 1.38), (1.02, 0.58, 0.16), accent_m, 0.035)
    elif archetype == 'pirate':
        part('pirate hat', (0, 0.02, 3.57), (0.92, 0.75, 0.18), belt_m, 0.055, head_pivot)
        part('pirate hat badge', (0, -0.37, 3.56), (0.20, 0.035, 0.10), accent_m, 0.02, head_pivot)
        part('bandana', (0, -0.39, 2.88), (0.88, 0.06, 0.14), accent_m, 0.02, head_pivot)
    elif archetype == 'astronaut':
        part('helmet rim', (0, 0, 3.20), (1.02, 0.84, 0.11), accent_m, 0.05, head_pivot)
        part('visor', (0, -0.43, 3.00), (0.68, 0.055, 0.31), mat(name + ' visor', (0.08, 0.22, 0.36), 0.16, 0.48), 0.10, head_pivot)
        part('chest life support', (0.0, -0.33, 1.82), (0.38, 0.12, 0.42), belt_m, 0.04)
        part('life support screen', (0.0, -0.405, 1.86), (0.22, 0.025, 0.12), accent_m, 0.018)
    elif archetype == 'robot':
        part('robot head antenna', (0.28, 0.0, 3.78), (0.055, 0.055, 0.30), accent_m, 0.018, head_pivot)
        orb = sphere(name + ' antenna tip', (x + 0.28, 0, 3.96), (0.09, 0.09, 0.09), accent_m, 12, 8)
        parent_keep_world(orb, head_pivot)
        parts.append(orb)
        part('robot visor', (0, -0.425, 3.02), (0.58, 0.055, 0.18), belt_m, 0.055, head_pivot)
        for side in (-1, 1):
            part('robot eye light', (side * 0.15, -0.46, 3.02), (0.07, 0.025, 0.055), accent_m, 0.018, head_pivot)
        part('robot chest panel', (0, -0.32, 1.92), (0.48, 0.06, 0.42), accent_m, 0.04)
    elif archetype == 'knight':
        part('helmet brow', (0, -0.41, 3.20), (0.80, 0.08, 0.16), accent_m, 0.025, head_pivot)
        part('helmet plume', (0, 0.02, 3.58), (0.20, 0.22, 0.55), outfit_m, 0.08, head_pivot)
        part('chest crest', (0, -0.32, 1.96), (0.22, 0.035, 0.25), accent_m, 0.025)
    elif archetype == 'princess':
        part('princess crown band', (0, -0.40, 3.39), (0.72, 0.07, 0.11), accent_m, 0.025, head_pivot)
        for side in (-1, 0, 1):
            jewel = sphere(name + ' crown jewel', (x + side * 0.22, -0.44, 3.47 + (1 - abs(side)) * 0.06), (0.08, 0.06, 0.12), accent_m, 10, 8)
            parent_keep_world(jewel, head_pivot)
            parts.append(jewel)
        part('princess skirt', (0, 0.02, 1.36), (1.12, 0.66, 0.42), accent_m, 0.08)
    elif archetype == 'zombie':
        part('torn shirt patch', (0.23, -0.31, 1.64), (0.24, 0.04, 0.29), belt_m, 0.02)
        part('zombie brow', (0, -0.415, 3.14), (0.48, 0.04, 0.08), hair_m, 0.02, head_pivot)
    else:
        if seed % 3 == 0:
            part('cap brim', (0, -0.41, 3.28), (0.75, 0.24, 0.10), accent_m, 0.025, head_pivot)
        elif seed % 3 == 1:
            for side in (-1, 1):
                orb = sphere(name + ' headphone', (x + side * 0.47, -0.015, 3.06), (0.10, 0.18, 0.18), belt_m, 12, 8)
                parent_keep_world(orb, head_pivot)
                parts.append(orb)
    return {'root': root, 'head': head_pivot, 'arms': arm_pivots, 'legs': leg_pivots, 'parts': parts}


def animate_character(actor, start, end, action='idle', phase=0):
    idle = [(0.0, (0, 0, 0)), (0.5, (0.045, 0, 0)), (1.0, (0, 0, 0))]
    walk_left = [(0.0, (0, -0.42, 0)), (0.5, (0, 0.42, 0)), (1.0, (0, -0.42, 0))]
    wave = [(0.0, (0, 0, 0)), (0.36, (0, -0.92, -0.10)), (0.66, (0, -0.72, 0.10)), (1.0, (0, -0.92, -0.10))]
    cheer = [(0.0, (0, 0, 0)), (0.45, (0, 1.0, 0)), (1.0, (0, 0.92, 0))]
    attack = [(0.0, (0, 0, 0)), (0.32, (-0.95, 0, 0)), (0.62, (0.18, 0, 0)), (1.0, (0, 0, 0))]
    if action in ('run', 'walk', 'chase', 'escape'):
        for index, hip in enumerate(actor['legs']):
            animate_pivot(hip, start, end, walk_left if (index + phase) % 2 == 0 else [(r, (v[0], -v[1], v[2])) for r, v in walk_left])
        for index, arm in enumerate(actor['arms']):
            animate_pivot(arm, start, end, [(r, (v[0], -v[1], v[2])) for r, v in walk_left] if index == 0 else walk_left)
    elif action in ('wave', 'greet'):
        animate_pivot(actor['arms'][1], start, end, wave)
        animate_pivot(actor['arms'][0], start, end, idle)
    elif action in ('celebrate', 'cheer', 'win', 'jump'):
        for index, arm in enumerate(actor['arms']):
            mirrored = [(ratio, (rotation[0], -rotation[1] if index == 0 else rotation[1], rotation[2])) for ratio, rotation in cheer]
            animate_pivot(arm, start, end, mirrored)
        for hip in actor['legs']:
            animate_pivot(hip, start, end, [(0, (0, 0, 0)), (0.5, (0, 0.22, 0)), (1, (0, 0, 0))])
    elif action in ('attack', 'fight', 'punch'):
        animate_pivot(actor['arms'][1], start, end, attack)
        animate_pivot(actor['arms'][0], start, end, idle)
    else:
        for arm in actor['arms']:
            animate_pivot(arm, start, end, idle)
        for hip in actor['legs']:
            animate_pivot(hip, start, end, idle)
    animate_pivot(actor['head'], start, end, [(0, (0, 0, 0)), (0.5, (0, 0, 0.045)), (1, (0, 0, 0))])


def add_tree(x, y, scale, leaf_material, trunk_material, label):
    objects = []
    objects.append(cylinder(label + ' trunk', (x, y, 1.10 * scale), 0.22 * scale, 2.2 * scale, trunk_material, 8))
    objects.append(cube(label + ' lower canopy', (x, y, 2.55 * scale), (1.55 * scale, 1.30 * scale, 1.20 * scale), leaf_material, 0.18))
    objects.append(cube(label + ' upper canopy', (x, y, 3.25 * scale), (1.10 * scale, 1.0 * scale, 1.10 * scale), leaf_material, 0.16))
    return objects


def build_environment(setting, mood, colors, index):
    setting = str(setting or 'spawn plaza').lower()
    horror = mood == 'horror'
    objects = []
    ground_color = (0.10, 0.12, 0.17) if horror else (0.19, 0.29, 0.25)
    floor = mat('environment ' + str(index) + ' ground', ground_color)
    wall = mat('environment ' + str(index) + ' wall', (0.055, 0.075, 0.12) if horror else (0.22, 0.31, 0.42))
    wood = mat('environment ' + str(index) + ' wood', (0.30, 0.17, 0.10))
    leaf = mat('environment ' + str(index) + ' foliage', (0.055, 0.28, 0.12) if horror else (0.12, 0.42, 0.18))
    trim = mat('environment ' + str(index) + ' trim', colors[1], 0.45, 0.18)
    window = mat('environment ' + str(index) + ' windows', (0.25, 0.58, 0.78), 0.24, 0.18)
    objects.append(cube('environment floor', (0, 1, -0.20), (24, 24, 0.35), floor, 0.12))

    if any(word in setting for word in ('forest', 'woods', 'park')):
        path_m = mat('environment path', (0.30, 0.27, 0.18))
        objects.append(cube('forest path', (0, -0.1, -0.015), (2.2, 16, 0.08), path_m, 0.035))
        for side in (-1, 1):
            for row in range(3):
                objects.extend(add_tree(side * (4.2 + (row % 2) * 0.65), 1.0 + row * 2.5, 1.25 - row * 0.12, leaf, wood, 'tree ' + str(side) + ' ' + str(row)))
        for side in (-1, 1):
            rock = mat('forest rock ' + str(side), (0.24, 0.29, 0.31))
            objects.append(cube('path rock', (side * 2.1, -0.3, 0.12), (0.8, 0.7, 0.42), rock, 0.14))
    elif any(word in setting for word in ('school', 'hall', 'corridor', 'class')):
        objects.append(cube('school back wall', (0, 4.0, 3.0), (16, 0.35, 6.3), wall, 0.06))
        for side in (-1, 1):
            objects.append(cube('school window frame', (side * 5.7, 3.78, 3.65), (2.2, 0.12, 2.0), trim, 0.04))
            objects.append(cube('school window glass', (side * 5.7, 3.69, 3.65), (1.95, 0.05, 1.74), window, 0.02))
        locker_m = mat('school locker paint', (0.18, 0.31, 0.46))
        for i in range(-4, 5):
            xx = i * 1.65
            objects.append(cube('locker body', (xx, 3.48, 1.42), (1.35, 0.40, 2.65), locker_m, 0.07))
            objects.append(cube('locker vent', (xx, 3.25, 1.72), (0.55, 0.035, 0.08), trim, 0.02))
            objects.append(cube('locker handle', (xx + 0.47, 3.23, 1.23), (0.07, 0.05, 0.28), accent := trim, 0.018))
        objects.append(cube('school floor stripe', (0, -0.2, 0.015), (0.16, 14, 0.035), trim, 0.01))
    elif any(word in setting for word in ('room', 'bedroom', 'house', 'home', 'apartment')):
        objects.append(cube('bedroom back wall', (0, 4.1, 3.0), (16, 0.35, 6.3), wall, 0.06))
        objects.append(cube('bedroom window frame', (-3.8, 3.83, 3.65), (3.2, 0.12, 2.3), trim, 0.04))
        objects.append(cube('bedroom window', (-3.8, 3.75, 3.65), (2.92, 0.06, 2.02), window, 0.025))
        objects.append(cube('bed frame', (-3.5, 1.65, 0.42), (3.0, 3.0, 0.62), wood, 0.10))
        objects.append(cube('bed mattress', (-3.5, 1.55, 0.79), (2.85, 2.8, 0.24), mat('bedroom linen', (0.72, 0.76, 0.84)), 0.10))
        objects.append(cube('bed pillow', (-3.5, 0.43, 1.00), (1.45, 0.72, 0.18), mat('bedroom pillow', (0.92, 0.91, 0.84)), 0.08))
        objects.append(cube('bedroom desk top', (3.5, 2.2, 1.30), (2.8, 1.3, 0.16), wood, 0.06))
        for side in (-1, 1):
            objects.append(cube('desk leg', (3.5 + side * 1.08, 2.2, 0.62), (0.14, 0.14, 1.25), wood, 0.025))
        objects.append(sphere('desk lamp glow', (4.25, 1.95, 1.65), (0.20, 0.20, 0.20), trim, 16, 8))
    elif any(word in setting for word in ('city', 'street', 'neon', 'downtown')):
        road = mat('city road', (0.065, 0.075, 0.095))
        objects.append(cube('city road', (0, 1, -0.005), (6.2, 18, 0.08), road, 0.02))
        line = mat('road markings', (0.85, 0.78, 0.48))
        for yy in (-5.0, -1.8, 1.4, 4.6):
            objects.append(cube('road dash', (0, yy, 0.045), (0.12, 1.35, 0.025), line, 0.006))
        building_colors = [
            mat('city building blue', (0.09, 0.15, 0.25)),
            mat('city building purple', (0.20, 0.12, 0.27)),
            mat('city building teal', (0.08, 0.22, 0.24))
        ]
        for side in (-1, 1):
            for row in range(3):
                xx = side * (6.0 + row * 1.15)
                height = 4.0 + (row % 2) * 1.2
                objects.append(cube('city block', (xx, 4.8 + row * 0.2, height / 2), (2.4, 2.1, height), building_colors[row], 0.06))
                for floor_index in range(3):
                    for col in (-1, 1):
                        objects.append(cube('lit city window', (xx + col * 0.58, 3.72 + row * 0.2, 0.85 + floor_index * 1.15),
                                            (0.42, 0.06, 0.55), trim if (floor_index + row) % 2 else window, 0.025))
        objects.append(cube('neon sign strip', (0, 3.55, 4.8), (5.6, 0.10, 0.13), trim, 0.025))
    elif any(word in setting for word in ('space', 'moon', 'galaxy', 'station')):
        space = mat('space backdrop', (0.012, 0.018, 0.055))
        objects.append(cube('space backdrop', (0, 4.4, 3.2), (16, 0.3, 7), space, 0.05))
        planet = mat('planet surface', (0.20, 0.31, 0.55), 0.9)
        objects.append(sphere('distant planet', (4.8, 3.95, 4.6), (1.65, 0.42, 1.65), planet, 24, 14))
        for i in range(12):
            xx = -6.0 + (i * 1.07) % 12
            zz = 1.2 + (i * 0.83) % 4.5
            star = mat('star ' + str(i), (0.72, 0.83, 1.0), 0.3)
            objects.append(sphere('distant star', (xx, 3.78, zz), (0.035, 0.035, 0.035), star, 8, 6))
        objects.append(cube('space platform', (0, 1.9, 0.12), (5.5, 3.0, 0.30), trim, 0.08))
    else:
        # A colourful game-like spawn plaza for generic scenes.
        plaza = mat('spawn plaza tile', (0.25, 0.30, 0.39))
        objects.append(cube('spawn platform', (0, 1.4, 0.10), (6.8, 5.5, 0.36), plaza, 0.12))
        objects.append(cylinder('spawn beacon base', (-3.2, 3.2, 0.36), 0.38, 0.5, trim, 10))
        objects.append(cylinder('spawn beacon top', (-3.2, 3.2, 0.78), 0.23, 0.40, window, 10))
        objects.append(cone('plaza flag', (3.2, 3.2, 1.6), 0.34, 0.95, trim, 5))
    return objects


def add_area_light(name, location, energy, color, size, target):
    bpy.ops.object.light_add(type='AREA', location=location)
    light = bpy.context.object
    light.name = name
    light.data.energy = energy
    light.data.shape = 'DISK'
    light.data.size = size
    light.data.color = color
    direction = Vector(target) - light.location
    light.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    return light


def aim_camera(camera, location, target):
    camera.location = location
    direction = Vector(target) - camera.location
    camera.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()


def build():
    clear_scene()
    scenes = PROJECT_DATA.get('scenes') or []
    if not scenes:
        raise ValueError('This ShortsForge project has no scenes.')

    smoke_test = os.environ.get('SHORTSFORGE_SMOKE_TEST') == '1'
    fps = 1 if smoke_test else 24
    total_seconds = sum(max(1, float(item.get('duration', 5))) for item in scenes)
    scene = bpy.context.scene
    available_engines = {item.identifier for item in scene.render.bl_rna.properties['engine'].enum_items}
    if smoke_test and 'CYCLES' in available_engines:
        scene.render.engine = 'CYCLES'
        scene.cycles.device = 'CPU'
        scene.cycles.samples = 1
        scene.cycles.preview_samples = 1
    elif smoke_test and 'BLENDER_WORKBENCH' in available_engines:
        scene.render.engine = 'BLENDER_WORKBENCH'
    elif 'BLENDER_EEVEE_NEXT' in available_engines:
        scene.render.engine = 'BLENDER_EEVEE_NEXT'
    elif 'BLENDER_EEVEE' in available_engines:
        scene.render.engine = 'BLENDER_EEVEE'
    else:
        scene.render.engine = 'BLENDER_WORKBENCH'

    scene.render.resolution_x = 720
    scene.render.resolution_y = 1280
    scene.render.resolution_percentage = 10 if smoke_test else 100
    scene.render.fps = fps
    scene.frame_start = 1
    scene.frame_end = 1 if smoke_test else max(24, int(total_seconds * fps))
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.color_depth = '8'
    scene.render.use_file_extension = True
    scene.render.film_transparent = False
    scene.render.use_motion_blur = False
    view_transforms = {item.identifier for item in scene.view_settings.bl_rna.properties['view_transform'].enum_items}
    scene.view_settings.view_transform = 'AgX' if 'AgX' in view_transforms else ('Filmic' if 'Filmic' in view_transforms else 'Standard')
    looks = {item.identifier for item in scene.view_settings.bl_rna.properties['look'].enum_items}
    scene.view_settings.look = 'AgX - Medium High Contrast' if 'AgX - Medium High Contrast' in looks else ('Medium High Contrast' if 'Medium High Contrast' in looks else 'None')
    scene.view_settings.exposure = 0.2
    scene.view_settings.gamma = 1.0
    if hasattr(scene, 'eevee') and hasattr(scene.eevee, 'taa_render_samples') and not smoke_test:
        scene.eevee.taa_render_samples = 64
    if hasattr(scene, 'eevee') and hasattr(scene.eevee, 'use_gtao'):
        scene.eevee.use_gtao = True

    output_dir = os.path.dirname(os.path.abspath(__file__))
    frame_dir = os.path.join(output_dir, 'shortsforge-frames')
    os.makedirs(frame_dir, exist_ok=True)
    for filename in os.listdir(frame_dir):
        frame_path = os.path.join(frame_dir, filename)
        if os.path.isfile(frame_path):
            os.remove(frame_path)
    output_path = os.path.join(output_dir, 'shortsforge-render.mp4')
    if os.path.exists(output_path):
        os.remove(output_path)
    scene.render.filepath = os.path.join(frame_dir, 'shortsforge-frame-')

    world = bpy.data.worlds.new('ShortsForge cinematic world') if not bpy.data.worlds else bpy.data.worlds[0]
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes.get('Background').inputs['Color'].default_value = (0.035, 0.045, 0.075, 1)
    world.node_tree.nodes.get('Background').inputs['Strength'].default_value = 0.42

    key = add_area_light('large soft key', (-4.5, -6.0, 8.5), 1450, (1.0, 0.82, 0.68), 5.5, (0, 0, 1.6))
    fill = add_area_light('cool front fill', (4.4, -4.0, 5.5), 920, (0.48, 0.68, 1.0), 4.0, (0, 0, 1.7))
    rim = add_area_light('cinematic rim', (0.0, 3.0, 7.2), 1650, (0.48, 0.74, 1.0), 3.2, (0, 0, 1.7))
    camera_data = bpy.data.cameras.new('vertical story camera')
    camera = bpy.data.objects.new('vertical story camera', camera_data)
    bpy.context.collection.objects.link(camera)
    camera.data.lens = 48
    camera.data.dof.use_dof = False
    scene.camera = camera

    cursor = 1
    palette = {
        'mystery': ((0.34, 0.24, 0.62), (0.12, 0.62, 0.66)),
        'horror': ((0.47, 0.09, 0.17), (0.30, 0.20, 0.54)),
        'friendship': ((0.78, 0.42, 0.16), (0.12, 0.58, 0.46)),
        'betrayal': ((0.66, 0.19, 0.17), (0.22, 0.32, 0.68))
    }
    archetypes = {
        'wizard': ('wizard', 'wizard'),
        'magic': ('wizard', 'wizard'),
        'castle': ('knight', 'wizard'),
        'medieval': ('knight', 'wizard'),
        'pirate': ('pirate', 'hero'),
        'ship': ('pirate', 'hero'),
        'space': ('astronaut', 'robot'),
        'astronaut': ('astronaut', 'robot'),
        'robot': ('robot', 'astronaut'),
        'zombie': ('zombie', 'hero'),
        'horror': ('zombie', 'hero')
    }

    for index, item in enumerate(scenes):
        duration = max(1.0, min(30.0, float(item.get('duration', 5))))
        start = cursor
        frame_count = 1 if smoke_test else max(24, int(duration * fps))
        end = cursor + frame_count - 1
        mood = item.get('mood', PROJECT_DATA.get('genre', 'mystery'))
        colors = palette.get(mood, palette['mystery'])
        setting = str(item.get('setting') or 'spawn plaza').lower()
        context = (setting + ' ' + str(item.get('title', '')) + ' ' + str(item.get('narration', ''))).lower()
        archetype_pair = next((pair for keyword, pair in archetypes.items() if keyword in context), ('hero', 'princess'))
        outfits = [colors[0], colors[1]]
        hair_colors = [(0.10, 0.055, 0.035), (0.07, 0.075, 0.13)]
        skin_colors = [(0.72, 0.48, 0.32), (0.88, 0.67, 0.49)]
        accents = [colors[1], colors[0]]
        cast = []
        cast.append(character(str(item.get('lead') or 'Alex'), -1.08, outfits[0], hair_colors[0], skin_colors[0], accents[0], mood, archetype_pair[0], index))
        cast.append(character(str(item.get('partner') or 'Mia'), 1.08, outfits[1], hair_colors[1], skin_colors[1], accents[1], mood, archetype_pair[1], index + 1))

        action_text = (str(item.get('title', '')) + ' ' + str(item.get('narration', ''))).lower()
        if any(word in action_text for word in ('run', 'chase', 'escape', 'rush')):
            action = 'run'
        elif any(word in action_text for word in ('fight', 'punch', 'attack', 'hit', 'slap')):
            action = 'attack'
        elif any(word in action_text for word in ('jump', 'surprise', 'shocked', 'scream', 'impossible')):
            action = 'jump'
        elif any(word in action_text for word in ('wave', 'hello', 'welcome', 'greet')):
            action = 'wave'
        elif any(word in action_text for word in ('win', 'victory', 'celebrate', 'happy', 'success')):
            action = 'celebrate'
        else:
            action = 'idle'
        animate_character(cast[0], start, end, action, 0)
        partner_action = 'run' if action == 'attack' else 'wave' if action == 'idle' and mood == 'friendship' else 'idle'
        animate_character(cast[1], start, end, partner_action, 1)

        environment = build_environment(setting, mood, colors, index)
        caption_text = str(item.get('caption') or item.get('title') or 'A new story begins').upper()[:64]
        caption_width = max(3.0, min(8.0, len(caption_text) * 0.105))
        caption_back = cube('caption backing ' + str(index + 1), (0, -5.85, 0.78), (caption_width, 0.16, 0.74), mat('caption shadow ' + str(index), (0.025, 0.035, 0.06), 0.45), 0.12)
        caption = text_object(caption_text, (0, -5.96, 0.79), 0.34, mat('caption yellow ' + str(index), (1.0, 0.86, 0.20), 0.32), 'caption ' + str(index + 1))
        top_label = text_object('SHORTSFORGE  /  ' + str(item.get('title') or 'STORY').upper()[:26],
                                (0, -5.78, 4.10), 0.16, mat('caption top ' + str(index), (0.86, 0.91, 1.0), 0.5), 'top label ' + str(index + 1))
        active_objects = environment + [obj for actor in cast for obj in actor['parts']] + [actor['root'] for actor in cast] + [actor['head'] for actor in cast] + [pivot for actor in cast for pivot in actor['arms'] + actor['legs']] + [caption_back, caption, top_label]
        set_scene_visibility(active_objects, start, end)

        # Alternating close-ups, centered two-shots and wide reveals create a deliberate edit rhythm.
        if index % 4 == 0:
            start_location, end_location, target = (0, -12.8, 4.75), (0, -11.6, 4.35), (0, 0.9, 1.75)
        elif index % 4 == 1:
            focus_x = -0.72 if index % 2 else 0.72
            start_location, end_location, target = (focus_x, -9.2, 3.65), (focus_x * 0.82, -8.5, 3.48), (focus_x, 0.2, 2.05)
        elif index % 4 == 2:
            start_location, end_location, target = (0.55, -11.2, 4.10), (-0.30, -10.6, 3.95), (0, 0.7, 1.80)
        else:
            start_location, end_location, target = (0, -10.5, 3.75), (0.22, -9.9, 3.82), (0, 0.3, 1.90)
        aim_camera(camera, start_location, target)
        camera.keyframe_insert(data_path='location', frame=start)
        camera.keyframe_insert(data_path='rotation_euler', frame=start)
        aim_camera(camera, end_location, target)
        camera.keyframe_insert(data_path='location', frame=end)
        camera.keyframe_insert(data_path='rotation_euler', frame=end)
        cursor = end + 1

    ease_action(camera)
    scene.frame_end = cursor - 1
    scene.frame_set(1)

    blend_path = os.path.join(output_dir, 'shortsforge-project.blend')
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.render.render(animation=True)

    ffmpeg = shutil.which('ffmpeg')
    if not ffmpeg:
        raise RuntimeError('FFmpeg was not found. Install FFmpeg and make sure the ffmpeg command is on PATH.')
    frame_pattern = os.path.join(frame_dir, 'shortsforge-frame-%04d.png')
    subprocess.run([
        ffmpeg, '-hide_banner', '-loglevel', 'error', '-y',
        '-framerate', str(fps), '-start_number', '1', '-i', frame_pattern,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output_path
    ], check=True)
    if not os.path.isfile(output_path) or os.path.getsize(output_path) == 0:
        raise RuntimeError('FFmpeg finished without producing an MP4 file.')
    shutil.rmtree(frame_dir, ignore_errors=True)
    print('ShortsForge cinematic render complete:', output_path)
    print('Blender project saved:', blend_path)


if __name__ == '__main__':
    build()
