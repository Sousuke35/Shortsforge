"""Build a Blender scene and render a vertical ShortsForge story.
Run with: blender -b --python shortsforge_blender_render.py
Requires Blender 3.6+; renders locally with Eevee and writes an MP4 beside this file.
"""
import bpy
import json
import math
import os
import shutil
import subprocess

PROJECT_DATA = None  # PROJECT_DATA_PLACEHOLDER

def clear_scene():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for block in list(datablocks):
            if block.users == 0:
                datablocks.remove(block)

def mat(name, color, roughness=0.78, metallic=0.0):
    material = bpy.data.materials.new(name)
    material.diffuse_color = (*color, 1)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    return material

def cube(name, location, scale, material, bevel=0.06):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    if bevel:
        mod = obj.modifiers.new('Soft block edges', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        obj.modifiers.new('Weighted corner normals', 'WEIGHTED_NORMAL')
    return obj

def text_object(body, location, size, material, name):
    curve = bpy.data.curves.new(name, 'FONT')
    curve.body = body
    curve.size = size
    curve.align_x = 'CENTER'
    curve.extrude = 0.002
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.data.materials.append(material)
    return obj

def character(name, x, outfit, hair, skin, accent):
    parts = []
    def part(label, loc, scale, material, bevel=0.04):
        obj = cube(name + ' ' + label, (x + loc[0], loc[1], loc[2]), scale, material, bevel)
        parts.append(obj)
        return obj
    skin_m = mat(name + ' skin', skin)
    outfit_m = mat(name + ' outfit', outfit)
    hair_m = mat(name + ' hair', hair)
    accent_m = mat(name + ' detail', accent, metallic=0.12)
    dark = mat(name + ' face', (0.035, 0.045, 0.065), roughness=0.35)
    # Legs and shoes
    leg_l = part('left leg', (-0.22, 0, 0.72), (0.30, 0.38, 0.88), outfit_m)
    leg_r = part('right leg', (0.22, 0, 0.72), (0.30, 0.38, 0.88), outfit_m)
    part('left shoe', (-0.22, -0.04, 0.20), (0.34, 0.52, 0.25), dark)
    part('right shoe', (0.22, -0.04, 0.20), (0.34, 0.52, 0.25), dark)
    torso = part('torso', (0, 0, 1.72), (0.94, 0.48, 1.08), outfit_m, 0.09)
    part('jacket stripe', (0, -0.247, 1.72), (0.10, 0.025, 0.95), accent_m, 0.01)
    part('neck', (0, 0, 2.36), (0.28, 0.28, 0.22), skin_m)
    head = part('head', (0, -0.015, 2.78), (0.82, 0.72, 0.78), skin_m, 0.08)
    part('hair cap', (0, 0.005, 3.15), (0.88, 0.77, 0.25), hair_m, 0.08)
    part('hair fringe', (0, -0.385, 3.02), (0.64, 0.08, 0.23), hair_m, 0.025)
    part('left eye', (-0.18, -0.382, 2.83), (0.075, 0.035, 0.10), dark, 0.02)
    part('right eye', (0.18, -0.382, 2.83), (0.075, 0.035, 0.10), dark, 0.02)
    part('smile', (0, -0.391, 2.64), (0.17, 0.025, 0.035), dark, 0.01)
    arm_l = part('left arm', (-0.64, 0, 1.78), (0.28, 0.38, 0.92), outfit_m)
    arm_r = part('right arm', (0.64, 0, 1.78), (0.28, 0.38, 0.92), outfit_m)
    part('left hand', (-0.64, -0.01, 1.25), (0.27, 0.30, 0.26), skin_m)
    part('right hand', (0.64, -0.01, 1.25), (0.27, 0.30, 0.26), skin_m)
    # Simple idle/action motion using object transforms.
    for obj, phase in ((arm_l, 0), (arm_r, math.pi)):
        obj.rotation_mode = 'XYZ'
        obj.rotation_euler[1] = -0.12
        obj.keyframe_insert(data_path='rotation_euler', frame=1 + phase)
        obj.rotation_euler[1] = 0.18
        obj.keyframe_insert(data_path='rotation_euler', frame=12 + phase)
        obj.rotation_euler[1] = -0.12
        obj.keyframe_insert(data_path='rotation_euler', frame=24 + phase)
    for obj, phase in ((leg_l, 0), (leg_r, math.pi)):
        obj.rotation_mode = 'XYZ'
        obj.rotation_euler[0] = -0.12
        obj.keyframe_insert(data_path='rotation_euler', frame=1 + phase)
        obj.rotation_euler[0] = 0.12
        obj.keyframe_insert(data_path='rotation_euler', frame=12 + phase)
        obj.rotation_euler[0] = -0.12
        obj.keyframe_insert(data_path='rotation_euler', frame=24 + phase)
    return parts

def build():
    clear_scene()
    scenes = PROJECT_DATA.get('scenes') or []
    if not scenes:
        raise ValueError('This ShortsForge project has no scenes.')
    smoke_test = os.environ.get('SHORTSFORGE_SMOKE_TEST') == '1'
    fps = 1 if smoke_test else 24
    total_seconds = sum(max(1, float(s.get('duration', 5))) for s in scenes)
    scene = bpy.context.scene
    available_engines = {
        item.identifier
        for item in scene.render.bl_rna.properties['engine'].enum_items
    }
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
    output_dir = os.path.dirname(os.path.abspath(__file__))
    frame_dir = os.path.join(output_dir, 'shortsforge-frames')
    os.makedirs(frame_dir, exist_ok=True)
    for name in os.listdir(frame_dir):
        frame_path = os.path.join(frame_dir, name)
        if os.path.isfile(frame_path):
            os.remove(frame_path)
    output_path = os.path.join(output_dir, 'shortsforge-render.mp4')
    if os.path.exists(output_path):
        os.remove(output_path)
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.color_depth = '8'
    scene.render.filepath = os.path.join(frame_dir, 'shortsforge-frame-')
    scene.world.color = (0.035, 0.045, 0.075)
    # Materials and a reusable studio set.
    floor_m = mat('stage floor', (0.12, 0.16, 0.23))
    wall_m = mat('backdrop', (0.055, 0.075, 0.13))
    title_m = mat('caption white', (0.96, 0.97, 1.0), roughness=0.3)
    cube('floor', (0, 0, -0.16), (12, 12, 0.25), floor_m, 0.12)
    cube('backdrop', (0, 2.3, 3.4), (12, 0.25, 7), wall_m, 0.1)
    # Lighting
    bpy.ops.object.light_add(type='AREA', location=(-4, -5, 8))
    key = bpy.context.object
    key.name = 'soft key light'
    key.data.energy = 1500
    key.data.shape = 'DISK'
    key.data.size = 6
    key.rotation_euler = (math.radians(25), 0, math.radians(-25))
    bpy.ops.object.light_add(type='AREA', location=(4, 1, 5))
    rim = bpy.context.object
    rim.name = 'rim light'
    rim.data.energy = 1100
    rim.data.color = (0.48, 0.62, 1.0)
    rim.data.size = 5
    rim.rotation_euler = (math.radians(15), 0, math.radians(145))
    # Camera and characters.
    bpy.ops.object.camera_add(location=(0, -10.8, 4.1))
    camera = bpy.context.object
    camera.name = 'vertical story camera'
    camera.rotation_euler = (math.radians(76), 0, 0)
    scene.camera = camera
    scene.camera.data.lens = 48
    # One scene title/caption object per story beat, hidden outside its frame range.
    cursor = 1
    palette = {
        'mystery': ((0.42, 0.30, 0.72), (0.16, 0.65, 0.62)),
        'horror': ((0.55, 0.13, 0.23), (0.37, 0.25, 0.62)),
        'friendship': ((0.80, 0.48, 0.18), (0.18, 0.62, 0.53)),
        'betrayal': ((0.72, 0.30, 0.20), (0.28, 0.36, 0.68))
    }
    for index, item in enumerate(scenes):
        duration = max(1.0, float(item.get('duration', 5)))
        start = cursor
        frame_count = 1 if smoke_test else max(24, int(duration * fps))
        end = cursor + frame_count - 1
        colors = palette.get(item.get('mood', 'mystery'), palette['mystery'])
        lead = character(str(item.get('lead') or 'Hero'), -1.0, colors[0], (0.12, 0.07, 0.05), (0.72, 0.48, 0.32), colors[1])
        partner = character(str(item.get('partner') or 'Friend'), 1.0, colors[1], (0.10, 0.08, 0.16), (0.88, 0.67, 0.49), colors[0])
        caption = text_object(str(item.get('caption') or item.get('title') or '')[:64], (0, -5.8, 5.6), 0.42, title_m, 'caption ' + str(index + 1))
        caption.data.align_y = 'CENTER'
        caption.keyframe_insert(data_path='location', frame=start)
        caption.keyframe_insert(data_path='location', frame=end)
        for obj in lead + partner + [caption]:
            obj.hide_render = True
            obj.keyframe_insert(data_path='hide_render', frame=max(1, start - 1))
            obj.hide_render = False
            obj.keyframe_insert(data_path='hide_render', frame=start)
            obj.keyframe_insert(data_path='hide_render', frame=end)
            obj.hide_render = True
            obj.keyframe_insert(data_path='hide_render', frame=end + 1)
        # Small camera push-in on every beat.
        camera.location = (0, -10.8, 4.1)
        camera.keyframe_insert(data_path='location', frame=start)
        camera.location = (0, -9.9, 4.25)
        camera.keyframe_insert(data_path='location', frame=min(end, start + int(fps * 1.4)))
        camera.location = (0, -10.8, 4.1)
        camera.keyframe_insert(data_path='location', frame=end)
        cursor = end + 1
    scene.frame_end = cursor - 1
    scene.frame_set(1)
    scene.view_settings.view_transform = 'AgX'
    scene.render.film_transparent = False
    scene.render.use_file_extension = True
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shortsforge-project.blend'))
    bpy.ops.render.render(animation=True)
    ffmpeg = shutil.which('ffmpeg')
    if not ffmpeg:
        raise RuntimeError('FFmpeg was not found. Install FFmpeg and make sure the ffmpeg command is on PATH.')
    frame_pattern = os.path.join(frame_dir, 'shortsforge-frame-%04d.png')
    subprocess.run([
        ffmpeg, '-hide_banner', '-loglevel', 'error', '-y',
        '-framerate', str(fps), '-start_number', '1', '-i', frame_pattern,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output_path
    ], check=True)
    if not os.path.isfile(output_path) or os.path.getsize(output_path) == 0:
        raise RuntimeError('FFmpeg finished without producing an MP4 file.')
    shutil.rmtree(frame_dir, ignore_errors=True)
    print('ShortsForge render complete:', output_path)

if __name__ == '__main__':
    build()
