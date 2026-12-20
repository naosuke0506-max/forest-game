# 遠くの木の「写真の板」（インポスター）を撮る（2026-12-20。高さで変わる霧で、125 m より遠くの木も見えるようになったため）
#
# 使い方（Blender 4.2）：
#   blender -b --python tools/trees_blender/make_impostors.py -- <リポジトリ> <作業のフォルダ>
#   → <作業>/<種類>_0.png（1 枚 256×256・透明あり）と <作業>/impostors.json（木の高さと幅に対する板の大きさ）
#   → そのあと tools/trees_blender/pack_impostors.py で 1 枚の画像（assets/trees_blender/impostors.webp）にまとめる
#
# 撮り方：近く用の形（lod0）を、真横から正投影で撮る。向きは 1 つ（ゲームでは左右の反転と大きさの違いで、同じに見えないようにする）。
#   光は、まわり全部から同じ明るさで来る空だけ（どの向きから見ても同じ明るさ。葉の奥・幹の陰は暗くなる）。
#   太陽の明暗はゲームの側で板の向きから付ける。葉の色は、ゲームと同じ色（trees.js の LEAF_TINT）を掛ける
import bpy, sys, os, json, math

argv = sys.argv[sys.argv.index('--') + 1:]
ROOT, OUT = argv[0], argv[1]
os.makedirs(OUT, exist_ok=True)
SRC = os.path.join(ROOT, 'assets', 'trees_blender')
META = json.load(open(os.path.join(SRC, 'trees.json')))
TYPES = ['fir', 'red_pine', 'broadleaf', 'birch']   # 枯れ木は細くて遠くでは見えないので撮らない
VIEWS = [0]              # 撮る向き（度）。増やすときは pack_impostors.py と trees.js（板 1 種類に向き 1 つ）も直す
SIZE = 256               # 1 枚の画素
# trees.js の LEAF_TINT と同じ（sRGB の値）
LEAF_TINT = {'fir': [0.62, 0.78, 0.6], 'red_pine': [0.7, 0.82, 0.62], 'broadleaf': [0.66, 0.78, 0.5], 'birch': [0.78, 0.9, 0.55], 'dead': [1, 1, 1]}

def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 96
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 4
    sc.cycles.transparent_max_bounces = 32
    sc.render.film_transparent = True
    sc.render.resolution_x = SIZE
    sc.render.resolution_y = SIZE
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0
    sc.view_settings.gamma = 1
    # 空：まわり全部から白い光（強さ 1 なら、ひらけた所の明るさ＝色そのもの）
    w = bpy.data.worlds.new('sky')
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (1, 1, 1, 1)
    bg.inputs['Strength'].default_value = 1.0
    sc.world = w
    return sc

def material(name, image_file, tint, alpha):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(os.path.join(SRC, image_file))
    tex.image.colorspace_settings.name = 'sRGB'
    tex.interpolation = 'Cubic'
    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1.0
    nt.links.new(tex.outputs['Color'], mul.inputs[6])
    mul.inputs[7].default_value = (lin(tint[0]), lin(tint[1]), lin(tint[2]), 1)
    dif = nt.nodes.new('ShaderNodeBsdfDiffuse')
    nt.links.new(mul.outputs[2], dif.inputs['Color'])
    if alpha:
        # ゲームの葉と同じく、透明度 0.45 で切り抜く
        gt = nt.nodes.new('ShaderNodeMath')
        gt.operation = 'GREATER_THAN'
        gt.inputs[1].default_value = 0.45
        nt.links.new(tex.outputs['Alpha'], gt.inputs[0])
        tr = nt.nodes.new('ShaderNodeBsdfTransparent')
        mix = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(gt.outputs[0], mix.inputs['Fac'])
        nt.links.new(tr.outputs[0], mix.inputs[1])
        nt.links.new(dif.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs['Surface'])
    else:
        nt.links.new(dif.outputs[0], out.inputs['Surface'])
    return m

info = {}
for name in TYPES:
    sc = reset()
    meta = META[name]
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, f'{name}_lod0.glb'))
    meshes = [o for o in sc.objects if o.type == 'MESH']
    mats = {
        'bark': material('bark', f"bark_{meta['bark']}.webp", [1, 1, 1], False),
        'leaves': material('leaves', f"leaves_{meta['leafAtlas']}.webp", LEAF_TINT[name], True) if meta['leafAtlas'] else None,
    }
    for o in meshes:
        for slot in o.material_slots:
            key = 'leaves' if slot.material and slot.material.name.startswith('leaves') else 'bark'
            if mats[key]: slot.material = mats[key]
    # 木の大きさ（世界の座標の箱）
    xs, ys, zs = [], [], []
    for o in meshes:
        for v in o.bound_box:
            p = o.matrix_world @ __import__('mathutils').Vector(v)
            xs.append(p.x); ys.append(p.y); zs.append(p.z)
    height = max(zs)                                  # 根元は 0
    half = max(max(abs(min(xs)), abs(max(xs))), max(abs(min(ys)), abs(max(ys))))
    span = max(height, 2 * half) * 1.04               # 正投影の幅＝板の一辺（m）
    cam_data = bpy.data.cameras.new('cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = span
    cam = bpy.data.objects.new('cam', cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    bottom = -span * 0.01                             # 板の下の端（根元より少し下）
    for view in VIEWS:
        a = math.radians(view)
        d = 60.0
        # 正投影：-Y の向きから見る（view で回す）。板の真ん中の高さ＝bottom + span / 2
        cam.location = (math.sin(a) * d, -math.cos(a) * d, bottom + span / 2)
        cam.rotation_euler = (math.radians(90), 0, a)
        sc.render.filepath = os.path.join(OUT, f'{name}_{view}.png')
        bpy.ops.render.render(write_still=True)
    info[name] = {'span': round(span, 3), 'bottom': round(bottom, 3), 'height': round(height, 3), 'half': round(half, 3)}
    print('撮った', name, info[name])

json.dump(info, open(os.path.join(OUT, 'impostors.json'), 'w'), indent=1)
