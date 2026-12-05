"""Generate refined COOL CORNER architectural & kitchen prop GLB assets using Blender 5.2.

Run via:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python app/scripts/build-blender-assets.py

Outputs lightweight, beveled, smooth-shaded PBR GLB assets into app/public/models/
which Three.js loads automatically via GLTFLoader. Any file can also be replaced
with a custom Tripo-generated GLB of the same filename.
"""

import math
import os
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector, Euler

SCRIPT_DIR = Path(__file__).resolve().parent
OUT_DIR = SCRIPT_DIR.parent / "public" / "models"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(hex_str, alpha=1.0):
    h = hex_str.lstrip("#")
    r = srgb_to_linear(int(h[0:2], 16) / 255.0)
    g = srgb_to_linear(int(h[2:4], 16) / 255.0)
    b = srgb_to_linear(int(h[4:6], 16) / 255.0)
    return (r, g, b, alpha)


def make_mat(name, hex_color, roughness=0.65, metallic=0.0, alpha=1.0, emission_hex=None, emission_strength=0.0):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_rgba(hex_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 0.999:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    if emission_hex and emission_strength > 0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = hex_rgba(emission_hex, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def set_smooth(obj):
    if obj.type != "MESH":
        return
    for poly in obj.data.polygons:
        poly.use_smooth = True


def add_bevel(obj, width=0.02, segments=2):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(35)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    set_smooth(obj)


def add_box(name, size, loc, mat, bevel=0.018, segs=2, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, bevel, segs)
    return obj


def add_cyl(name, radius, depth, loc, mat, verts=24, bevel=0.01, rot=(0, 0, 0), r_top=None):
    if r_top is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=radius, radius2=r_top, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, bevel, 2)
    else:
        set_smooth(obj)
    return obj


def add_sphere(name, radius, loc, mat, scale=(1, 1, 1), segs=20, rings=14):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_tube_curve(name, points, radius, mat, res=10):
    curve_data = bpy.data.curves.new(name + "_curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = 5
    curve_data.fill_mode = "FULL"
    spline = curve_data.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for i, pt in enumerate(points):
        spline.points[i].co = (pt[0], pt[1], pt[2], 1.0)
    spline.type = "NURBS"
    spline.use_endpoint_u = True
    spline.resolution_u = res
    obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    mesh_obj = bpy.context.active_object
    mesh_obj.data.materials.append(mat)
    set_smooth(mesh_obj)
    return mesh_obj


def export_glb(filename):
    out_path = OUT_DIR / filename
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    kb = out_path.stat().st_size / 1024
    print(f"Exported {filename:28s} ({kb:6.1f} KB)")


def palette():
    return {
        "plaster": make_mat("PlasterCream", "#FAF5EC", roughness=0.84),
        "plaster_warm": make_mat("PlasterWarm", "#F2E9DB", roughness=0.86),
        "marble": make_mat("MarbleTop", "#FDFBF7", roughness=0.32),
        "oak": make_mat("BlondeOak", "#E2C49A", roughness=0.62),
        "oak_dark": make_mat("OakTrim", "#C8A477", roughness=0.66),
        "walnut": make_mat("Walnut", "#7A5538", roughness=0.58),
        "blush": make_mat("CoolBlush", "#F2B6B4", roughness=0.55),
        "blush_soft": make_mat("BlushSoft", "#F7D2CF", roughness=0.62),
        "sage": make_mat("SageGreen", "#82A36C", roughness=0.72),
        "leaf1": make_mat("Leaf1", "#789E60", roughness=0.78),
        "leaf2": make_mat("Leaf2", "#90B475", roughness=0.76),
        "leaf3": make_mat("Leaf3", "#64894E", roughness=0.80),
        "brass": make_mat("BrushedBrass", "#DFC07A", roughness=0.28, metallic=0.82),
        "steel": make_mat("Stainless", "#DCE2E5", roughness=0.22, metallic=0.88),
        "glass": make_mat("ClearGlass", "#E6F4F7", roughness=0.08, metallic=0.05, alpha=0.28),
        "water": make_mat("ClearWater", "#98DCF0", roughness=0.10, metallic=0.0, alpha=0.65),
        "ceramic": make_mat("CeramicWhite", "#FBF9F5", roughness=0.24),
        "charcoal": make_mat("Charcoal", "#3A4740", roughness=0.55),
        "skin": make_mat("ChefSkin", "#FADAC0", roughness=0.72),
        "cheek": make_mat("ChefCheek", "#F2A29E", roughness=0.72),
        "white": make_mat("CrispWhite", "#FFFFFF", roughness=0.68),
        "bulb": make_mat("WarmBulb", "#FFF4D6", roughness=0.2, emission_hex="#FFD993", emission_strength=1.4),
        "cone": make_mat("WaffleCone", "#DCAE74", roughness=0.72),
    }


def build_fluted_cabinet(p, top_mat=None):
    """Designer fluted blonde-oak base cabinet (1.0 x 1.0 footprint, 0.90 tall in Z-up)."""
    # Toe kick
    add_box("ToeKick", (0.90, 0.90, 0.09), (0, 0, 0.045), p["oak_dark"], bevel=0.008)
    # Main carcass
    add_box("CabinetBody", (0.94, 0.94, 0.71), (0, 0, 0.445), p["oak"], bevel=0.015)
    # Fluted vertical timber slats around front & sides
    for i in range(-4, 5):
        off = i * 0.10
        add_cyl(f"FluteF_{i}", 0.028, 0.68, (off, -0.475, 0.445), p["oak"], verts=10, bevel=0)
        add_cyl(f"FluteB_{i}", 0.028, 0.68, (off, 0.475, 0.445), p["oak"], verts=10, bevel=0)
        add_cyl(f"FluteL_{i}", 0.028, 0.68, (-0.475, off, 0.445), p["oak"], verts=10, bevel=0)
        add_cyl(f"FluteR_{i}", 0.028, 0.68, (0.475, off, 0.445), p["oak"], verts=10, bevel=0)
    # Crisp beveled white marble countertop
    add_box("CounterTop", (1.0, 1.0, 0.095), (0, 0, 0.852), top_mat or p["marble"], bevel=0.018, segs=3)
    # Brushed brass drawer pull
    add_cyl("PullBar", 0.016, 0.28, (0, -0.505, 0.65), p["brass"], verts=12, bevel=0, rot=(0, math.pi / 2, 0))


def build_all():
    # 1. Designer Cabinet (empty staging counter)
    reset_scene()
    p = palette()
    build_fluted_cabinet(p)
    export_glb("cabinet_counter.glb")

    # 2. Farmhouse Porcelain Sink + Smooth Brass Gooseneck Faucet
    reset_scene()
    p = palette()
    build_fluted_cabinet(p, top_mat=p["ceramic"])
    add_box("SinkBasinOuter", (0.78, 0.68, 0.14), (0, 0.02, 0.86), p["ceramic"], bevel=0.03, segs=3)
    add_box("SinkWater", (0.68, 0.58, 0.04), (0, 0.02, 0.90), p["water"], bevel=0.01)
    add_cyl("Drain", 0.055, 0.02, (0, 0.02, 0.915), p["steel"], verts=18, bevel=0.004)
    # Smooth curved brass gooseneck faucet!
    add_cyl("FaucetBase", 0.045, 0.06, (0, 0.36, 0.93), p["brass"], verts=18, bevel=0.008)
    add_tube_curve(
        "Gooseneck",
        [(0, 0.36, 0.94), (0, 0.36, 1.24), (0, 0.28, 1.40), (0, 0.14, 1.38), (0, 0.10, 1.24)],
        0.022,
        p["brass"],
    )
    add_cyl("FaucetHandle", 0.015, 0.13, (0.08, 0.36, 0.98), p["brass"], verts=12, bevel=0, rot=(0, math.pi / 2.6, 0))
    export_glb("sink_station.glb")

    # 3. End-Grain Chopping Board Station (with beveled juice groove & Santoku knife base)
    reset_scene()
    p = palette()
    build_fluted_cabinet(p)
    add_box("ChopBoard", (0.76, 0.62, 0.065), (0, 0, 0.935), p["oak"], bevel=0.02, segs=3)
    add_box("ChopAccent", (0.70, 0.035, 0.015), (0, -0.22, 0.968), p["oak_dark"], bevel=0.005)
    add_box("ChopAccent2", (0.70, 0.035, 0.015), (0, 0.22, 0.968), p["oak_dark"], bevel=0.005)
    export_glb("chop_station.glb")

    # 4. Sculpted Santoku Chef Knife (animated independently in Three.js!)
    reset_scene()
    p = palette()
    add_box("KnifeBlade", (0.018, 0.28, 0.11), (0, -0.08, 0), p["steel"], bevel=0.006, segs=2)
    add_cyl("Bolster", 0.026, 0.04, (0, 0.075, 0.015), p["brass"], verts=14, bevel=0.005, rot=(math.pi / 2, 0, 0))
    add_cyl("Handle", 0.028, 0.18, (0, 0.18, 0.02), p["walnut"], verts=16, bevel=0.01, rot=(math.pi / 2, 0, 0))
    export_glb("chef_knife.glb")

    # 5. Designer Retro Blender Base & Carafe Housing
    reset_scene()
    p = palette()
    build_fluted_cabinet(p)
    # Sculpted tapered retro cream motor housing
    add_cyl("MotorBody", 0.26, 0.28, (0, 0, 1.04), p["plaster"], verts=28, bevel=0.03, r_top=0.21)
    add_cyl("MotorTrim", 0.265, 0.045, (0, 0, 0.925), p["blush"], verts=28, bevel=0.01)
    add_cyl("MotorCollar", 0.215, 0.035, (0, 0, 1.185), p["brass"], verts=24, bevel=0.008)
    add_cyl("Dial", 0.055, 0.04, (0, -0.24, 1.03), p["brass"], verts=20, bevel=0.008, rot=(math.pi / 2, 0, 0))
    # Rubber feet
    for a in range(4):
        ang = a * math.pi / 2 + math.pi / 4
        add_cyl(f"Foot{a}", 0.035, 0.03, (math.cos(ang) * 0.2, math.sin(ang) * 0.2, 0.91), p["charcoal"], verts=12, bevel=0.004)
    export_glb("blender_station.glb")

    # 6. Artisanal Slatted Wooden Fruit Crate Station
    reset_scene()
    p = palette()
    build_fluted_cabinet(p, top_mat=p["plaster_warm"])
    # Wooden market crate resting on top
    add_box("CrateFloor", (0.78, 0.78, 0.04), (0, 0, 0.92), p["oak_dark"], bevel=0.008)
    for side in (-0.39, 0.39):
        for h in (0.98, 1.07):
            add_box(f"SlatY_{side}_{h}", (0.82, 0.045, 0.07), (0, side, h), p["oak"], bevel=0.008)
            add_box(f"SlatX_{side}_{h}", (0.045, 0.82, 0.07), (side, 0, h), p["oak"], bevel=0.008)
    # Chalk-cream label plaque on front
    add_box("LabelPlaque", (0.42, 0.03, 0.13), (0, -0.42, 1.02), p["ceramic"], bevel=0.008)
    export_glb("crate_station.glb")

    # 7. Serving Pass Station with Brass Rail & Turned Brass Bell
    reset_scene()
    p = palette()
    build_fluted_cabinet(p, top_mat=p["blush_soft"])
    add_box("ConveyorWell", (0.86, 0.88, 0.03), (0, 0, 0.905), p["oak_dark"], bevel=0.006)
    # Slim brass rail along the front
    add_cyl("PassRailL", 0.015, 0.12, (-0.42, 0.42, 0.96), p["brass"], verts=12, bevel=0)
    add_cyl("PassRailR", 0.015, 0.12, (0.42, 0.42, 0.96), p["brass"], verts=12, bevel=0)
    add_cyl("PassRailTop", 0.018, 0.88, (0, 0.42, 1.02), p["brass"], verts=12, bevel=0, rot=(0, math.pi / 2, 0))
    export_glb("pass_station.glb")

    # 8. COOL CORNER Pastel-Pink Scalloped Patio Umbrella + Cafe Table + 2 Blush Chairs!
    reset_scene()
    p = palette()
    # Weighted stone umbrella base
    add_cyl("UmbrellaBase", 0.34, 0.1, (0, 0, 0.05), p["plaster_warm"], verts=24, bevel=0.02)
    # Round cafe bistro table
    add_cyl("TablePedestal", 0.055, 0.72, (0, 0, 0.4), p["oak"], verts=18, bevel=0.008)
    add_cyl("TableTop", 0.58, 0.055, (0, 0, 0.76), p["marble"], verts=32, bevel=0.018)
    # Umbrella pole + brass finial
    add_cyl("Pole", 0.035, 2.45, (0, 0, 1.3), p["oak_dark"], verts=16, bevel=0.005)
    add_sphere("Finial", 0.065, (0, 0, 2.66), p["brass"], segs=16, rings=10)
    # 12-panel scalloped pastel-pink umbrella canopy!
    add_cyl("CanopyMain", 1.24, 0.48, (0, 0, 2.38), p["blush"], verts=12, bevel=0.015, r_top=0.08)
    # Cream scalloped valance pellets around rim
    for i in range(12):
        ang = (i / 12) * math.pi * 2
        add_sphere(f"Scallop{i}", 0.11, (math.cos(ang) * 1.18, math.sin(ang) * 1.18, 2.13), p["plaster"], scale=(1.2, 1.2, 0.55), segs=12, rings=8)
    # 2 Mid-century blush-pink cafe chairs around table
    for idx, (cx, cy, rot_z) in enumerate([(-0.84, 0.16, 0.25), (0.82, -0.18, math.pi + 0.25)]):
        for lx, ly in [(-0.15, -0.15), (0.15, -0.15), (-0.15, 0.15), (0.15, 0.15)]:
            rx = cx + lx * math.cos(rot_z) - ly * math.sin(rot_z)
            ry = cy + lx * math.sin(rot_z) + ly * math.cos(rot_z)
            add_cyl(f"CLeg{idx}_{lx}_{ly}", 0.022, 0.44, (rx, ry, 0.22), p["oak_dark"], verts=10, bevel=0)
        add_cyl(f"CSeat{idx}", 0.23, 0.075, (cx, cy, 0.46), p["blush_soft"], verts=20, bevel=0.02)
        # Curved backrest
        bx = cx - 0.19 * math.cos(rot_z)
        by = cy - 0.19 * math.sin(rot_z)
        add_box(f"CBack{idx}", (0.06, 0.36, 0.24), (bx, by, 0.72), p["blush"], bevel=0.02, segs=3, rot=(0, 0, rot_z))
    export_glb("patio_umbrella_set.glb")

    # 9. Organic Sculpted Street Tree (Smooth Forked Limbs + Layered Botanical Foliage)
    reset_scene()
    p = palette()
    # Limestone street tree pit
    add_box("TreePit", (1.35, 1.35, 0.22), (0, 0, 0.11), p["plaster"], bevel=0.03, segs=2)
    add_box("TreeSoil", (1.10, 1.10, 0.20), (0, 0, 0.12), p["walnut"], bevel=0.02)
    # Tapered organic trunk + 3 forked boughs
    add_tube_curve("Trunk", [(0, 0, 0.12), (0.04, 0.02, 0.9), (-0.02, 0.04, 1.75), (0.0, 0.0, 2.3)], 0.14, p["oak_dark"])
    add_tube_curve("Branch1", [(0, 0.02, 1.45), (-0.42, 0.24, 1.95), (-0.65, 0.38, 2.25)], 0.075, p["oak_dark"])
    add_tube_curve("Branch2", [(0, 0.02, 1.55), (0.45, -0.2, 2.05), (0.68, -0.32, 2.3)], 0.072, p["oak_dark"])
    add_tube_curve("Branch3", [(0, 0.02, 1.65), (0.15, 0.42, 2.15)], 0.065, p["oak_dark"])
    # Lush organic foliage canopy clusters
    canopy = [
        (0.0, 0.0, 2.65, (1.05, 1.0, 0.78), p["leaf1"]),
        (-0.68, 0.35, 2.38, (0.78, 0.75, 0.62), p["leaf2"]),
        (0.72, -0.28, 2.42, (0.82, 0.78, 0.65), p["leaf3"]),
        (0.18, 0.55, 2.55, (0.72, 0.72, 0.60), p["leaf2"]),
        (-0.28, -0.52, 2.48, (0.74, 0.70, 0.58), p["leaf1"]),
        (0.08, 0.08, 3.15, (0.68, 0.65, 0.55), p["leaf2"]),
    ]
    for i, (x, y, z, sc, mat) in enumerate(canopy):
        add_sphere(f"Leaf{i}", 1.0, (x, y, z), mat, scale=sc, segs=18, rings=12)
    export_glb("street_tree.glb")

    # 10. Iconic COOL CORNER Rooftop Sculpted Ice-Cream Landmark!
    reset_scene()
    p = palette()
    add_cyl("WaffleCone", 0.05, 0.85, (0, 0, 0.42), p["cone"], verts=24, bevel=0.01, r_top=0.36)
    add_sphere("ScoopBase", 0.42, (0, 0, 0.96), p["blush"], scale=(1.05, 1.05, 0.82), segs=24, rings=16)
    add_sphere("ScoopMid", 0.32, (0.04, 0.02, 1.28), p["blush_soft"], scale=(1.0, 1.0, 0.78), segs=20, rings=14)
    add_sphere("ScoopTip", 0.18, (-0.02, 0.04, 1.54), p["plaster"], scale=(0.95, 0.95, 1.15), segs=18, rings=12)
    export_glb("rooftop_icecream.glb")

    # 11. Charming Smooth-Sculpted Chef Character Body (head + pleated toque + tailored apron!)
    reset_scene()
    p = palette()
    # Tailored flared chef tunic/apron
    add_cyl("Torso", 0.26, 0.56, (0, 0, 0.55), p["white"], verts=24, bevel=0.03, r_top=0.22)
    add_box("Pocket", (0.22, 0.06, 0.16), (0, -0.23, 0.47), p["blush"], bevel=0.02, segs=3)
    # Sage neckerchief collar
    add_cyl("Scarf", 0.235, 0.09, (0, 0, 0.83), p["sage"], verts=24, bevel=0.02)
    # Smooth cute rounded head
    add_sphere("Head", 0.25, (0, 0, 1.10), p["skin"], scale=(1.05, 0.98, 0.95), segs=24, rings=16)
    # Soft hair bangs peeking under hat
    add_sphere("HairBack", 0.23, (0, 0.06, 1.14), p["walnut"], scale=(1.04, 0.95, 0.85), segs=20, rings=14)
    # Expressive dark eyes + blush cheeks (facing -Y in Blender -> +Z in glTF!)
    add_sphere("EyeL", 0.032, (-0.095, -0.225, 1.10), p["charcoal"], segs=12, rings=8)
    add_sphere("EyeR", 0.032, (0.095, -0.225, 1.10), p["charcoal"], segs=12, rings=8)
    add_sphere("CheekL", 0.042, (-0.155, -0.205, 1.04), p["cheek"], scale=(1.1, 0.5, 0.7), segs=12, rings=8)
    add_sphere("CheekR", 0.042, (0.155, -0.205, 1.04), p["cheek"], scale=(1.1, 0.5, 0.7), segs=12, rings=8)
    # Fluffy multi-pleat sculpted chef toque!
    add_cyl("HatBand", 0.23, 0.14, (0, 0, 1.32), p["white"], verts=24, bevel=0.02)
    for i in range(6):
        ang = (i / 6) * math.pi * 2
        add_sphere(f"HatPuff{i}", 0.14, (math.cos(ang) * 0.12, math.sin(ang) * 0.12, 1.48), p["white"], segs=16, rings=10)
    add_sphere("HatTop", 0.19, (0, 0, 1.54), p["white"], scale=(1.1, 1.1, 0.85), segs=18, rings=12)
    export_glb("chef_body.glb")

    # 12. Vintage Pastel Street Bicycle (COOL CORNER Street Detail!)
    reset_scene()
    p = palette()
    # Two thin rubber tires + chrome rims
    for wx in (-0.48, 0.48):
        add_cyl(f"Tire_{wx}", 0.30, 0.055, (wx, 0, 0.30), p["charcoal"], verts=24, bevel=0.015, rot=(math.pi / 2, 0, 0))
        add_cyl(f"Rim_{wx}", 0.23, 0.065, (wx, 0, 0.30), p["plaster"], verts=20, bevel=0.008, rot=(math.pi / 2, 0, 0))
        add_cyl(f"Hub_{wx}", 0.05, 0.09, (wx, 0, 0.30), p["steel"], verts=12, bevel=0.004, rot=(math.pi / 2, 0, 0))
    # Sage-pastel tubular frame
    add_tube_curve("FrameMain", [(-0.48, 0, 0.30), (-0.08, 0, 0.34), (0.34, 0, 0.68), (-0.16, 0, 0.66), (-0.48, 0, 0.30)], 0.022, p["sage"])
    add_tube_curve("Fork", [(0.48, 0, 0.30), (0.34, 0, 0.68), (0.30, 0, 0.88)], 0.022, p["sage"])
    add_tube_curve("Handlebar", [(0.26, -0.24, 0.90), (0.30, 0, 0.88), (0.26, 0.24, 0.90)], 0.018, p["steel"])
    # Leather saddle + wicker front basket with cute flowers!
    add_box("Saddle", (0.22, 0.12, 0.06), (-0.18, 0, 0.78), p["walnut"], bevel=0.02, segs=3)
    add_box("Basket", (0.22, 0.28, 0.20), (0.46, 0, 0.76), p["oak"], bevel=0.015)
    add_sphere("Flower1", 0.06, (0.46, -0.05, 0.88), p["blush"], segs=12, rings=8)
    add_sphere("Flower2", 0.055, (0.48, 0.06, 0.89), p["plaster"], segs=12, rings=8)
    export_glb("vintage_bicycle.glb")

    # 13. Sidewalk A-Frame Wooden Menu Stand
    reset_scene()
    p = palette()
    add_box("BoardF", (0.52, 0.04, 0.78), (0, -0.14, 0.38), p["oak"], bevel=0.012, rot=(0.24, 0, 0))
    add_box("BoardB", (0.52, 0.04, 0.78), (0, 0.14, 0.38), p["oak"], bevel=0.012, rot=(-0.24, 0, 0))
    add_box("ChalkF", (0.42, 0.02, 0.56), (0, -0.165, 0.41), p["charcoal"], bevel=0.005, rot=(0.24, 0, 0))
    add_box("ChalkHeader", (0.30, 0.025, 0.06), (0, -0.18, 0.56), p["blush"], bevel=0.004, rot=(0.24, 0, 0))
    export_glb("sidewalk_sign.glb")

    # 14. Street Corner Warm Globe Lamp Post
    reset_scene()
    p = palette()
    add_cyl("LampPlinth", 0.16, 0.32, (0, 0, 0.16), p["charcoal"], verts=16, bevel=0.02, r_top=0.11)
    add_cyl("LampPole", 0.048, 3.1, (0, 0, 1.72), p["charcoal"], verts=16, bevel=0.006)
    add_cyl("LampCollar", 0.10, 0.08, (0, 0, 3.24), p["brass"], verts=18, bevel=0.01)
    add_sphere("LampGlobe", 0.24, (0, 0, 3.48), p["bulb"], segs=20, rings=14)
    add_cyl("LampCap", 0.14, 0.06, (0, 0, 3.70), p["charcoal"], verts=16, bevel=0.01, r_top=0.04)
    export_glb("street_lamp.glb")

    # 15. Sculpted Ceramic Indoor Monstera / Botanical Pot
    reset_scene()
    p = palette()
    add_cyl("CeramPot", 0.22, 0.42, (0, 0, 0.21), p["ceramic"], verts=20, bevel=0.025, r_top=0.27)
    add_cyl("PotRim", 0.28, 0.05, (0, 0, 0.41), p["blush_soft"], verts=20, bevel=0.01)
    add_cyl("PotSoil", 0.24, 0.06, (0, 0, 0.39), p["walnut"], verts=16, bevel=0.006)
    leaves = [
        (0.0, 0.0, 0.85, (0.28, 0.24, 0.06), (0.3, 0.1, 0), p["leaf1"]),
        (-0.24, 0.18, 0.72, (0.26, 0.22, 0.05), (0.45, -0.4, 0.6), p["leaf2"]),
        (0.24, -0.16, 0.75, (0.27, 0.22, 0.05), (-0.4, 0.45, -0.5), p["leaf3"]),
        (-0.18, -0.22, 0.66, (0.24, 0.20, 0.05), (-0.5, -0.3, 0.9), p["leaf1"]),
        (0.20, 0.22, 0.68, (0.25, 0.21, 0.05), (0.5, 0.35, -0.8), p["leaf2"]),
    ]
    for i, (lx, ly, lz, sc, rot, mat) in enumerate(leaves):
        add_tube_curve(f"Stem{i}", [(0, 0, 0.40), (lx * 0.5, ly * 0.5, lz * 0.75), (lx, ly, lz)], 0.015, p["leaf3"])
        lf = add_sphere(f"Monstera{i}", 1.0, (lx, ly, lz), mat, scale=sc, segs=14, rings=10)
        lf.rotation_euler = rot
    export_glb("potted_monstera.glb")

    # 16. Sculpted Apothecary Beverage Dispenser Stand + Spigot + Lid
    reset_scene()
    p = palette()
    build_fluted_cabinet(p)
    add_cyl("DispStand", 0.25, 0.13, (0, 0, 0.965), p["oak"], verts=24, bevel=0.015)
    add_cyl("DispGlass", 0.265, 0.52, (0, 0, 1.29), p["glass"], verts=24, bevel=0.02)
    add_cyl("DispLid", 0.275, 0.065, (0, 0, 1.56), p["oak"], verts=24, bevel=0.015)
    add_sphere("DispKnob", 0.055, (0, 0, 1.62), p["brass"], segs=16, rings=10)
    add_cyl("SpigotNeck", 0.025, 0.14, (0, -0.29, 1.07), p["brass"], verts=14, bevel=0.005, rot=(math.pi / 2, 0, 0))
    add_cyl("SpigotTip", 0.02, 0.08, (0, -0.35, 1.04), p["brass"], verts=12, bevel=0.004)
    export_glb("dispenser_station.glb")

    # 17. COOL CORNER Curved-Corner Architectural Pavilion Shell (back & left walls, thin eaves, wooden louvers, parapet)
    reset_scene()
    p = palette()
    # Kitchen footprint is 11 x 8 -> X: [-5.5, 5.5], Blender Y: [-4.0, 4.0] (Note: Blender +Y maps to Three.js -Z!)
    # So Back Wall (Three.js z = -4.16) is Blender y = +4.16; Left Wall (Three.js x = -5.66) is Blender x = -5.66!
    # Smooth rounded corner column at (-5.66, +4.16)
    add_cyl("CornerRound", 0.55, 2.82, (-5.35, 3.85, 1.41), p["plaster"], verts=28, bevel=0.03)
    # Back plaster wall + raised COOL CORNER sign parapet
    add_box("BackWallLow", (10.7, 0.26, 1.15), (0.25, 4.16, 0.575), p["plaster"], bevel=0.025)
    add_box("BackWallLeft", (5.2, 0.26, 2.82), (-2.5, 4.16, 1.41), p["plaster"], bevel=0.03)
    add_box("BackWallTop", (5.6, 0.26, 0.42), (2.8, 4.16, 2.61), p["plaster"], bevel=0.025)
    # Warm blonde-oak vertical timber louver panel accent on back wall
    for i in range(14):
        lx = -4.65 + i * 0.16
        add_box(f"Louver_{i}", (0.06, 0.08, 2.55), (lx, 4.02, 1.38), p["oak"], bevel=0.01)
    # Slim oak window mullions on right half of back wall
    for mx in (0.2, 1.5, 2.8, 4.1, 5.4):
        add_box(f"WinMullion_{mx}", (0.06, 0.16, 1.52), (mx, 4.14, 1.88), p["oak_dark"], bevel=0.008)
    add_box("WinSill", (5.3, 0.20, 0.07), (2.8, 4.14, 1.14), p["oak"], bevel=0.012)
    add_box("WinGlass", (5.15, 0.05, 1.44), (2.8, 4.15, 1.88), p["glass"], bevel=0)

    # Left glass storefront wall (transparent glazing + slim oak mullions + cream low wall)
    add_box("LeftLowWall", (0.26, 7.6, 1.02), (-5.66, -0.05, 0.51), p["plaster"], bevel=0.025)
    add_box("LeftGlass", (0.05, 7.2, 1.72), (-5.64, -0.05, 1.88), p["glass"], bevel=0)
    for my in (-3.6, -1.8, 0.0, 1.8, 3.4):
        add_box(f"LeftPost_{my}", (0.10, 0.08, 2.78), (-5.64, my, 1.40), p["oak_dark"], bevel=0.01)

    # Iconic COOL CORNER Continuous Thin Cantilevered Roof Canopy + Blush Fascia Accent
    add_box("CanopyBack", (12.6, 1.65, 0.22), (0.05, 3.65, 2.88), p["plaster"], bevel=0.04, segs=3)
    add_box("CanopyLeft", (1.35, 8.9, 0.22), (-5.28, -0.25, 2.88), p["plaster"], bevel=0.04, segs=3)
    add_box("BlushFasciaBack", (12.45, 0.06, 0.055), (0.05, 2.83, 2.76), p["blush"], bevel=0.01)
    add_box("BlushFasciaLeft", (0.06, 8.75, 0.055), (-4.61, -0.25, 2.76), p["blush"], bevel=0.01)

    # Raised sculptural parapet above the sign wall (like COOL CORNER image 01!)
    add_box("ParapetSignWall", (4.2, 0.24, 0.65), (2.9, 3.85, 3.22), p["plaster"], bevel=0.04, segs=3)

    # Rooftop garden planter strip along the canopy (COOL CORNER green roof signature!)
    add_box("RoofPlanter", (6.4, 0.95, 0.22), (-1.4, 3.85, 3.08), p["plaster_warm"], bevel=0.03)
    for i in range(11):
        gx = -4.2 + i * 0.56
        mat = p["leaf1"] if i % 3 == 0 else p["leaf2"] if i % 3 == 1 else p["leaf3"]
        add_sphere(f"RoofBush_{i}", 0.32, (gx, 3.85 + (i % 2 - 0.5) * 0.14, 3.30 + (i % 2) * 0.06), mat, scale=(1.1, 0.9, 0.72), segs=12, rings=8)

    # Floating oak display shelf on back wall with ceramic mugs & glass jars
    add_box("WallShelf", (2.6, 0.28, 0.055), (-1.4, 3.92, 1.38), p["oak"], bevel=0.012)
    for idx, sx in enumerate([-2.3, -1.85, -1.35, -0.85, -0.45]):
        mat = p["blush_soft"] if idx % 2 == 0 else p["ceramic"]
        add_cyl(f"ShelfJar_{idx}", 0.09, 0.22 + (idx % 2) * 0.06, (sx, 3.92, 1.52 + (idx % 2) * 0.03), mat, verts=16, bevel=0.015)

    export_glb("cool_corner_shell.glb")


if __name__ == "__main__":
    build_all()
    print("All COOL CORNER Blender GLB assets generated successfully!")
