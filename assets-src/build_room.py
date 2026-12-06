"""
Builds the summer room scene (v2): a countryside tatami room with real CC0 textures (Poly Haven),
smooth bevelled models, baked ambient occlusion, a garden, rice paddies, a railway with a local
train, a neighbouring farmhouse, cedar-covered hills and summer clouds.

Run inside Blender (MCP, or: blender --background --python assets-src/build_room.py).
Set ROOM_EXPORT=1 to also export export/room.glb, public/models/paddies.json and trees.json.

Conventions
- +X right, +Y away from the viewer (out of the room), +Z up. Metres.
- Every object shares one list of materials (MATS). "Palette" and "Glow" are vertex-colour only;
  the others carry a Poly Haven texture, multiplied by the vertex colour (used as tint and AO).
- Texture UVs are box-projected per primitive, scaled to real-world size.
- The room floor sits 0.45 m above the garden, like a raised Japanese house.

Textures (CC0, polyhaven.com): tatami_mat_borderless, hinoki_planks, japanese_cedar_planks,
clay_plaster, grey_roof_tiles, japanese_stone_wall, grass_ground, farm_soil, gravel_road,
japanese_cedar_bark. Graded copies live in assets-src/textures/web.
"""
import bpy, bmesh, math, os, random, json
from mathutils import Vector, Euler

HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in dir() else r"D:\Portfolio\assets-src"
if not os.path.exists(os.path.join(HERE, "textures")):
    HERE = r"D:\Portfolio\assets-src"
OUT = os.path.join(HERE, "export")
TEX = os.path.join(HERE, "textures", "web")
os.makedirs(OUT, exist_ok=True)
rng = random.Random(7)


# ---------------------------------------------------------------- colour
def _lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hexc(h):
    h = h.lstrip("#")
    return tuple(_lin(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4)) + (1.0,)


def mix(a, b, t):
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(3)) + (1.0,)


def jitter(c, amt=0.06):
    k = 1.0 + rng.uniform(-amt, amt)
    return (c[0] * k, c[1] * k, c[2] * k, 1.0)


C = {k: hexc(v) for k, v in {
    # tints for textured faces (multiplied with the texture)
    "w": "#ffffff", "tatami": "#f4f2d8", "tatami_old": "#efe6c4", "hinoki": "#ffffff", "hinoki_d": "#c89a72",
    "beam": "#a8724c", "beam_d": "#6e4a32", "post": "#b98258", "plaster": "#ffffff", "plaster_d": "#e6dccb",
    "roof": "#c9cfdd", "stone": "#ffffff", "stone_d": "#b9b5ab", "grass": "#ffffff", "soil": "#ffffff",
    "gravel": "#ffffff", "bark": "#ffffff", "ceil": "#e9c9a5",
    # flat colours
    "heri": "#2b3a30", "shoji": "#f6f2e6", "shoji_f": "#d8b98e", "tile_ridge": "#5a6070",
    "hedge": "#4f8a34", "hedge_d": "#3c6e2a", "hedge_l": "#6fae48", "leaf": "#4f9a3a", "leaf_d": "#3a7a2c",
    "paddy": "#9fd24a", "paddy_b": "#86c03c", "paddy_c": "#b6dc5a", "water": "#5f8f9a",
    "bank": "#76924a", "rail": "#5b5650", "sleeper": "#6e5a46",
    "pole": "#a7a7a2", "pole_d": "#7d7d78", "wire": "#2c2c2c", "concrete": "#d0cec4",
    "t_body": "#eee6cf", "t_band": "#2f8478", "t_roof": "#8d929b", "t_skirt": "#4a4d55", "t_glow": "#ffd89a",
    "t_door": "#d9d0b8", "g_hot": "#fff0c2", "g_screen": "#bfe9ff", "g_green": "#8dffb0",
    "hill1": "#4f9448", "hill2": "#6aa882", "hill3": "#8fbfbf", "hill4": "#b3d3df",
    "forest": "#2f7a45", "forest_d": "#245f38", "cedar": "#2a5e3a", "cedar_l": "#3c7a48",
    "cloud": "#ffffff", "cloud_s": "#c9d3f0", "glass": "#cfeaf5", "furin_r": "#d6304a", "furin_b": "#3f7fd0",
    "tanzaku": "#f6e7b0", "string": "#e8e2d0",
    "beige_pc": "#e8e0c8", "beige_pc_d": "#c3b99e", "key": "#ddd4ba", "phone_case": "#7fc6c0",
    "cardboard": "#c8955e", "cardboard_d": "#a7764a", "tape": "#e9d9a8", "label": "#f6f1e3",
    "tv_wood": "#a3a8b0", "tv_stand": "#c79a6e", "tv_door": "#b08258", "tissue": "#efe6cf", "tv_body": "#3a3d45", "tv_face": "#24262c", "console": "#cfcfd5", "console_d": "#8d8d96",
    "red_btn": "#d6304a", "book1": "#c8303f", "book2": "#2f6fb0", "book3": "#e8a83a", "book4": "#3f9a6a",
    "book5": "#6a4fb0", "book6": "#efe8d6", "book7": "#2b3a5a", "book8": "#9a3a2a", "gold": "#e8c060",
    "daruma": "#d93a3a", "pot": "#b5653a", "pbox": "#d8312e", "pbox_d": "#a82222", "post_slot": "#2a2a2a",
    "fan_base": "#eef1f4", "fan_blade": "#9fd3e6", "fan_cage": "#d6dce2", "andon_paper": "#fff1cc",
    "zabuton": "#3f4f8f", "zabuton_d": "#2f3d70", "melon_rind": "#3f8a3a", "melon_flesh": "#e8425a",
    "melon_white": "#e9f2cf", "tray": "#2f6a8a", "pig": "#3c7a4f", "pig_d": "#2f6040",
    "straw": "#e9c97a", "straw_d": "#cfa95a", "ribbon": "#d6304a", "tea": "#b5702e",
    "sun_petal": "#ffcc1f", "sun_petal_d": "#f0a818", "sun_center": "#5b3216", "stem": "#4f8a2f",
    "vend": "#eef2f5", "vend_d": "#3a6ab0", "vend_panel": "#cfe9ff", "can1": "#e8425a", "can2": "#3f7fd0",
    "can3": "#f2b441", "can4": "#3fb07a", "bus_pole": "#9aa0a8", "bus_sign": "#2f6fb0", "bus_sign_w": "#f4f4f4",
    "bench": "#c08a60", "shelter": "#7b8a96", "bike": "#2f5f9a", "tire": "#2a2a2a", "chrome": "#c8ccd2",
    "mirror_pole": "#f08a2a", "mirror": "#dff2ff", "ajisai1": "#7f8fe0", "ajisai2": "#a07fd8", "ajisai3": "#9fc0f0",
    "asagao1": "#4f6fe8", "asagao2": "#a050d8", "asagao3": "#e868a8", "bamboo": "#c8b878",
    "lamp_shade": "#f4f1ea", "lamp_rim": "#c08a60", "cord": "#3a3a3a", "cal_red": "#d6304a", "paper": "#f7f3e8",
    "ink": "#3a3a40", "clock": "#c08a60", "clock_face": "#f6f1e3", "brass": "#c9a24a",
    "scroll": "#efe6cf", "scroll_b": "#6b5a3a", "mt": "#7a8a8a", "kura": "#ffffff", "kura_d": "#3a3a3a",
    "house_wall": "#ffffff", "scare_shirt": "#3f6fb0", "uchiwa": "#f4f1ea", "uchiwa_p": "#3f7fd0",
    "persimmon": "#e8782a", "sk_blue": "#2f7bd6", "sk_cyan": "#53c1de", "sk_orange": "#f08a24", "sk_green": "#5aa545", "sk_yellow": "#f5c53b", "sk_dark": "#2a2d36", "sk_purple": "#7a56c8", "ice": "#eaf6fb", "coaster": "#a77b52", "vend_blue": "#3f86d8", "vend_red": "#d8453b", "btn_y": "#f2c14e", "btn_g": "#4aa860", "btn_b": "#3f7fd0", "btn_p": "#e08aa8", "sfc_purple": "#6b5aa8", "melon_stripe": "#2c6a2a", "grass_t": "#6fa83c", "grass_t2": "#8cc04a", "moss": "#5f8a3a",
}.items()}

# ---------------------------------------------------------------- materials
# name, texture file (or None), metres per texture repeat
MATS = [
    ("Palette", None, 1), ("Glow", None, 1), ("Tatami", "tatami_mat_borderless", 0.9),
    ("Hinoki", "hinoki_planks", 1.4), ("Cedar", "japanese_cedar_planks", 1.1), ("Plaster", "clay_plaster", 1.6),
    ("Roof", "grey_roof_tiles", 1.6), ("Stone", "japanese_stone_wall", 1.6), ("Grass", "grass_ground", 3.0),
    ("Soil", "farm_soil", 2.5), ("Gravel", "gravel_road", 2.5), ("Bark", "japanese_cedar_bark", 0.8),
]
MI = {m[0]: i for i, m in enumerate(MATS)}
TILE = {m[0]: m[2] for m in MATS}


def get_materials():
    mats = []
    for name, tex, _ in MATS:
        mat = bpy.data.materials.get(name)
        if mat is None:
            mat = bpy.data.materials.new(name)
            mat.use_nodes = True
            nt = mat.node_tree
            bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
            vc = nt.nodes.new("ShaderNodeVertexColor")
            vc.layer_name = "Col"
            bsdf.inputs["Roughness"].default_value = 0.85
            if tex:
                img = bpy.data.images.load(os.path.join(TEX, tex + ".jpg"), check_existing=True)
                it = nt.nodes.new("ShaderNodeTexImage")
                it.image = img
                mul = nt.nodes.new("ShaderNodeMix")
                mul.data_type = 'RGBA'
                mul.blend_type = 'MULTIPLY'
                mul.inputs[0].default_value = 1.0
                nt.links.new(it.outputs["Color"], mul.inputs[6])
                nt.links.new(vc.outputs["Color"], mul.inputs[7])
                nt.links.new(mul.outputs[2], bsdf.inputs["Base Color"])
                mat["tex"] = tex
            else:
                nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
            if name == "Glow":
                for key in ("Emission Color", "Emission"):
                    if key in bsdf.inputs:
                        nt.links.new(vc.outputs["Color"], bsdf.inputs[key])
                        break
                bsdf.inputs["Emission Strength"].default_value = 1.0
        mats.append(mat)
    return mats


# ---------------------------------------------------------------- mesh builder
class B:
    """Collects primitives as raw arrays (positions, faces, per-corner colour and UV, material, smooth),
    then writes one mesh."""

    def __init__(self):
        self.v, self.f, self.col, self.uv, self.mat, self.smooth = [], [], [], [], [], []

    def _add(self, bm, color, mat, loc, rot, uv_off=(0, 0, 0), smooth=False, tint=None):
        mi = MI[mat]
        tile = TILE[mat]
        rotm = Euler(tuple(math.radians(a) for a in rot)).to_matrix()
        loc = Vector(loc)
        base = len(self.v)
        bm.verts.index_update()
        bm.normal_update()
        for vt in bm.verts:
            self.v.append(tuple(rotm @ vt.co + loc))
        ox, oy, oz = uv_off
        for fc in bm.faces:
            n = fc.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            self.f.append([base + lp.vert.index for lp in fc.loops])
            self.mat.append(mi)
            self.smooth.append(smooth)
            for lp in fc.loops:
                p = lp.vert.co
                if ax == 2:
                    u, w = p.x + ox, p.y + oy
                elif ax == 1:
                    u, w = p.x + ox, p.z + oz
                else:
                    u, w = p.y + oy, p.z + oz
                self.uv.append((u / tile, w / tile))
                self.col.append(color if tint is None else tint(p))
        bm.free()

    def box(self, size, loc, color, rot=(0, 0, 0), bevel=0.0, segs=2, mat="Palette", glow=False, uv_off=None):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
        if bevel > 0:
            bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=min(bevel, min(size) * 0.45), segments=segs,
                            affect='EDGES', profile=0.5)
        self._add(bm, color, "Glow" if glow else mat, loc, rot, uv_off if uv_off else loc)

    def cyl(self, r1, r2, depth, loc, color, segs=16, rot=(0, 0, 0), mat="Palette", glow=False, caps=True,
            smooth=True):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
        self._add(bm, color, "Glow" if glow else mat, loc, rot, loc, smooth=smooth)

    def sphere(self, r, loc, color, segs=16, rings=10, scale=(1, 1, 1), mat="Palette", glow=False, rot=(0, 0, 0),
               tint=None):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
        bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
        self._add(bm, color, "Glow" if glow else mat, loc, rot, loc, smooth=True, tint=tint)

    def blob(self, r, loc, color, subdiv=2, scale=(1, 1, 1), noise=0.18, mat="Palette", tint=None):
        """Lumpy foliage / cloud puff: an icosphere with its vertices pushed in and out."""
        r_ = random.Random(rng.random())
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=r)
        for vt in bm.verts:
            vt.co *= 1.0 + r_.uniform(-noise, noise)
        bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
        self._add(bm, color, mat, loc, (0, 0, 0), loc, smooth=True, tint=tint)

    def prism(self, profile_yz, thickness, x, color, mat="Palette"):
        bm = bmesh.new()
        a = [bm.verts.new((-thickness / 2, y, z)) for y, z in profile_yz]
        b = [bm.verts.new((thickness / 2, y, z)) for y, z in profile_yz]
        n = len(a)
        bm.faces.new(a)
        bm.faces.new(list(reversed(b)))
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[j], a[i], b[i], b[j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        self._add(bm, color, mat, (x, 0, 0), (0, 0, 0), (x, 0, 0))

    def raw(self, verts, faces, cols, mat="Palette", smooth=True):
        base = len(self.v)
        self.v += [tuple(v) for v in verts]
        tile = TILE[mat]
        for fi in faces:
            self.f.append([base + i for i in fi])
            self.mat.append(MI[mat])
            self.smooth.append(smooth)
            for i in fi:
                self.col.append(cols[i])
                self.uv.append((verts[i][0] / tile, verts[i][1] / tile))

    def lathe(self, profile, segs, loc, colors, mat="Palette", glow=False):
        """Surface of revolution around Z. profile = [(radius, z), ...] top to bottom, one colour each."""
        m = "Glow" if glow else mat
        base = len(self.v)
        n = len(profile)
        for i in range(segs):
            a = 2 * math.pi * i / segs
            for (r, z), c in zip(profile, colors):
                self.v.append((loc[0] + math.cos(a) * r, loc[1] + math.sin(a) * r, loc[2] + z))
        cols = [c for _ in range(segs) for c in colors]
        for i in range(segs):
            j = (i + 1) % segs
            for k in range(n - 1):
                a0, a1, b0, b1 = base + i * n + k, base + i * n + k + 1, base + j * n + k, base + j * n + k + 1
                self.f.append([a0, b0, b1, a1])
                self.mat.append(MI[m])
                self.smooth.append(True)
                for vi in (a0, b0, b1, a1):
                    self.col.append(cols[vi - base])
                    self.uv.append((0, 0))

    def screen(self, w, h, loc, color, rot=(0, 0, 0)):
        """A glowing quad with 0..1 UVs (the site draws live canvases on these)."""
        rotm = Euler(tuple(math.radians(a) for a in rot)).to_matrix()
        base = len(self.v)
        pts = [(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)]
        for p in pts:
            self.v.append(tuple(rotm @ Vector(p) + Vector(loc)))
        self.f.append([base, base + 1, base + 2, base + 3])
        self.mat.append(MI["Glow"])
        self.smooth.append(False)
        self.col += [color] * 4
        self.uv += [(0, 1), (1, 1), (1, 0), (0, 0)]

    def ring(self, r, thick, loc, color, n=20, rot=(0, 0, 0), mat="Palette"):
        """A torus in the XZ plane (axis along Y): wheels, fan cage."""
        bm = bmesh.new()
        segs = 6
        verts = []
        for i in range(n):
            a = 2 * math.pi * i / n
            row = []
            for j in range(segs):
                b2 = 2 * math.pi * j / segs
                rr = r + math.cos(b2) * thick
                row.append(bm.verts.new((math.cos(a) * rr, math.sin(b2) * thick, math.sin(a) * rr)))
            verts.append(row)
        for i in range(n):
            for j in range(segs):
                a0, a1 = verts[i][j], verts[i][(j + 1) % segs]
                b0, b1 = verts[(i + 1) % n][j], verts[(i + 1) % n][(j + 1) % segs]
                bm.faces.new((a0, b0, b1, a1))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        self._add(bm, color, mat, loc, rot, loc, smooth=True)

    def wire(self, pts, r, color, segs=5):
        for i in range(len(pts) - 1):
            p0, p1 = pts[i], pts[i + 1]
            d = p1 - p0
            rotq = d.to_track_quat('Z', 'Y').to_euler()
            self.cyl(r, r, d.length, tuple((p0 + p1) / 2), color, segs=segs,
                     rot=tuple(math.degrees(a) for a in rotq))


def coll(name):
    c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if c.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(c)
    return c


def make_object(name, b, origin=(0, 0, 0), collection="Room", smooth_angle=32):
    me = bpy.data.meshes.new(name)
    ox, oy, oz = origin
    me.from_pydata([(x - ox, y - oy, z - oz) for x, y, z in b.v], [], b.f)
    for m in get_materials():
        me.materials.append(m)
    me.polygons.foreach_set("material_index", b.mat)
    ca = me.color_attributes.new("Col", 'FLOAT_COLOR', 'CORNER')
    ca.data.foreach_set("color", [c for col in b.col for c in col])
    uvl = me.uv_layers.new(name="UVMap")
    uvl.data.foreach_set("uv", [c for uv in b.uv for c in uv])
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = me.color_attributes.active_color_index
    me.polygons.foreach_set("use_smooth", b.smooth)
    try:
        me.set_sharp_from_angle(angle=math.radians(smooth_angle))
    except Exception:
        pass
    me.update()
    ob = bpy.data.objects.new(name, me)
    coll(collection).objects.link(ob)
    ob.location = origin
    return ob


def child(ob, parent):
    """Parents without moving it. matrix_world is stale for objects made this run, so work from the
    locations (parents here are never rotated or scaled)."""
    world = ob.location.copy()
    ob.parent = parent
    ob.matrix_parent_inverse.identity()
    ob.location = world - parent.location
    return ob


FLOOR = 0.45
RW, RD = 3.6, 3.6
CEIL = FLOOR + 2.4
KAMOI = FLOOR + 1.8


# ---------------------------------------------------------------- the room
def build_room():
    b = B()
    hx, hy = RW / 2, RD / 2
    b.box((RW + 0.1, RD + 0.1, FLOOR - 0.06), (0, 0, (FLOOR - 0.06) / 2), C["beam_d"], mat="Cedar")
    # 8 tatami with 6 mm gaps; the cloth border (heri) is its own strip, 4 mm proud of the mat,
    # so no two surfaces ever share a plane (no flicker)
    layout = [
        (-1.35, -0.9, 0.9, 1.8), (-1.35, 0.9, 0.9, 1.8), (1.35, -0.9, 0.9, 1.8), (1.35, 0.9, 0.9, 1.8),
        (0.0, -1.35, 1.8, 0.9), (0.0, 1.35, 1.8, 0.9), (-0.45, 0.0, 0.9, 1.8), (0.45, 0.0, 0.9, 1.8),
    ]
    T = 0.055
    for x, y, w, d in layout:
        tint = jitter(rng.choice((C["tatami"], C["tatami_old"])), 0.03)
        b.box((w - 0.006, d - 0.006, T), (x, y, FLOOR - T / 2), tint, bevel=0.008, segs=2, mat="Tatami",
              uv_off=(x * 0.37 + 5, y * 0.53 + 5, 0))
        for s in (-1, 1):
            if w < d:
                b.box((0.034, d - 0.012, 0.01), (x + s * (w / 2 - 0.022), y, FLOOR + 0.002), C["heri"], bevel=0.003,
                      segs=1)
            else:
                b.box((w - 0.012, 0.034, 0.01), (x, y + s * (d / 2 - 0.022), FLOOR + 0.002), C["heri"], bevel=0.003,
                      segs=1)

    wall_h = CEIL - FLOOR
    # plaster walls with exposed cedar posts (shinkabe), skirting and the nageshi rail
    for s in (-1, 1):
        b.box((0.06, RD, wall_h), (s * (hx + 0.03), 0, FLOOR + wall_h / 2), C["plaster"], mat="Plaster")
        b.box((0.025, RD - 0.14, 0.05), (s * (hx - 0.0125), 0, FLOOR + 0.025), C["beam_d"], mat="Cedar")
        b.box((0.05, RD - 0.14, 0.09), (s * (hx - 0.025), 0, KAMOI + 0.045), C["beam"], mat="Cedar", bevel=0.006)
        for py in (-hy / 3, hy / 3):
            b.box((0.05, 0.1, wall_h), (s * (hx - 0.026), py, FLOOR + wall_h / 2), C["post"], mat="Cedar",
                  bevel=0.008)
    b.box((RW, 0.06, wall_h), (0, -(hy + 0.03), FLOOR + wall_h / 2), C["plaster"], mat="Plaster")
    b.box((RW - 0.14, 0.05, 0.09), (0, -(hy - 0.025), KAMOI + 0.045), C["beam"], mat="Cedar", bevel=0.006)
    b.box((RW - 0.14, 0.025, 0.05), (0, -(hy - 0.0125), FLOOR + 0.025), C["beam_d"], mat="Cedar")
    for x in (-hx, hx):
        for y in (-hy, hy):
            b.box((0.13, 0.13, wall_h + 0.05), (x, y, FLOOR + wall_h / 2), C["post"], mat="Cedar", bevel=0.01)
    # front: lintel (kamoi), sill (shikii) and a kumiko lattice transom (ranma)
    b.box((RW - 0.13, 0.12, 0.08), (0, hy, KAMOI + 0.04), C["beam"], mat="Cedar", bevel=0.008)
    b.box((RW - 0.13, 0.11, 0.03), (0, hy, FLOOR - 0.012), C["hinoki_d"], mat="Hinoki", bevel=0.004)
    top = KAMOI + 0.08
    b.box((RW - 0.13, 0.08, 0.06), (0, hy, CEIL - 0.03), C["beam"], mat="Cedar")
    ranma_h = CEIL - 0.06 - top
    for k in range(4):
        cx = -RW / 2 + RW / 8 + k * RW / 4
        pw = RW / 4 - 0.06
        if k:
            b.box((0.03, 0.05, ranma_h), (cx - RW / 8, hy, top + ranma_h / 2), C["beam"], mat="Cedar")
        for i in range(1, 9):
            b.box((0.012, 0.03, ranma_h - 0.002), (cx - pw / 2 + i * pw / 9, hy, top + ranma_h / 2), C["beam_d"],
                  mat="Cedar")
        for i in range(1, 4):
            b.box((pw, 0.026, 0.012), (cx, hy, top + i * ranma_h / 4), C["beam_d"], mat="Cedar")
    # ceiling: hinoki boards on battens (sao-buchi)
    b.box((RW + 0.1, RD + 0.1, 0.03), (0, 0, CEIL + 0.015), C["ceil"], mat="Hinoki")
    for i in range(9):
        y = -hy + 0.2 + i * 0.4
        b.box((RW - 0.1, 0.035, 0.035), (0, y, CEIL - 0.0175), C["beam"], mat="Cedar")
    for s in (-1, 1):
        b.box((0.05, RD - 0.14, 0.05), (s * (hx - 0.025), 0, CEIL - 0.04), C["beam_d"], mat="Cedar")

    # shoji: two panels slid to the left
    def shoji(x, y):
        pw, ph = 0.9, KAMOI - FLOOR - 0.02
        z0 = FLOOR + 0.01
        b.box((pw - 0.03, 0.008, ph - 0.04), (x, y, z0 + ph / 2), C["shoji"])
        for s in (-1, 1):
            b.box((0.035, 0.03, ph), (x + s * (pw / 2 - 0.0175), y, z0 + ph / 2), C["shoji_f"], mat="Hinoki",
                  bevel=0.004, segs=1)
        b.box((pw - 0.07, 0.03, 0.035), (x, y, z0 + ph - 0.0175), C["shoji_f"], mat="Hinoki")
        b.box((pw - 0.07, 0.03, 0.16), (x, y, z0 + 0.08), C["shoji_f"], mat="Hinoki")
        for i in range(1, 3):
            b.box((0.012, 0.02, ph - 0.2), (x - pw / 2 + i * pw / 3, y, z0 + ph / 2 + 0.06), C["shoji_f"], mat="Hinoki")
        for i in range(1, 7):
            b.box((pw - 0.07, 0.018, 0.012), (x, y, z0 + 0.16 + i * (ph - 0.2) / 7), C["shoji_f"], mat="Hinoki")
    shoji(-1.35, hy - 0.025)
    shoji(-1.25, hy + 0.025)

    # hanging scroll on the left wall, above the bookshelf: ink mountains
    sx, sy, sz = -hx + 0.012, 1.45, FLOOR + 1.42
    b.box((0.008, 0.36, 0.9), (sx, sy, sz), C["scroll_b"])
    b.box((0.01, 0.3, 0.7), (sx + 0.002, sy, sz + 0.02), C["scroll"])
    for k, (dy, h) in enumerate(((-0.08, 0.22), (0.05, 0.3), (0.1, 0.16))):
        b.prism([(sy + dy - h * 0.6, sz - 0.2), (sy + dy, sz - 0.2 + h), (sy + dy + h * 0.6, sz - 0.2)], 0.004,
                sx + 0.009 + k * 0.001, mix(C["mt"], C["scroll"], k * 0.25))
    b.cyl(0.012, 0.012, 0.42, (sx + 0.01, sy, sz - 0.46), C["scroll_b"], segs=8, rot=(90, 0, 0))
    b.box((0.004, 0.004, 0.25), (sx + 0.004, sy, sz + 0.57), C["cord"])

    # right wall: a pendulum wall clock (a real working one, the site turns its hands) and a calendar
    cy, zf = 0.35, FLOOR + 1.58
    xf = hx - 0.07
    b.box((0.03, 0.3, 0.64), (hx - 0.015, cy, FLOOR + 1.43), C["clock"], mat="Cedar", bevel=0.004)   # back board
    b.box((0.07, 0.3, 0.34), (hx - 0.035, cy, FLOOR + 1.57), C["clock"], mat="Cedar", bevel=0.008)   # dial box
    for sgn in (-1, 1):
        b.box((0.07, 0.04, 0.3), (hx - 0.035, cy + sgn * 0.13, FLOOR + 1.25), C["clock"], mat="Cedar", bevel=0.006)
    b.box((0.07, 0.3, 0.05), (hx - 0.035, cy, FLOOR + 1.115), C["clock"], mat="Cedar", bevel=0.006)
    b.box((0.07, 0.22, 0.02), (hx - 0.035, cy, FLOOR + 1.395), C["clock"], mat="Cedar", bevel=0.004)
    b.box((0.012, 0.22, 0.22), (hx - 0.036, cy, FLOOR + 1.26), C["tv_face"])                          # pendulum recess
    b.prism([(cy - 0.17, FLOOR + 1.74), (cy + 0.17, FLOOR + 1.74), (cy, FLOOR + 1.79)], 0.07, hx - 0.035, C["clock"],
            mat="Cedar")
    b.sphere(0.013, (hx - 0.035, cy, FLOOR + 1.795), C["brass"], segs=10, rings=6)
    b.ring(0.108, 0.007, (xf - 0.001, cy, zf), C["brass"], n=40, rot=(0, 0, 90))
    for k in range(4):
        b.sphere(0.009, (xf - 0.001, cy + (k % 2 * 2 - 1) * 0.12, FLOOR + 1.68 - (k // 2) * 0.22), C["brass"], segs=8,
                 rings=6)
    b.box((0.012, 0.3, 0.02), (hx - 0.04, cy, FLOOR + 1.085), C["beam_d"], mat="Cedar")
    fq = B()
    fq.screen(0.22, 0.22, (0, 0, 0), C["clock_face"], rot=(0, 0, -90))
    fo = make_object("Clock_Face", fq)
    fo.location = (xf - 0.0015, cy, zf)
    def hand(name, w, l, off, col, dx, tail=0.0):
        hb = B()
        hb.box((0.0025, w, l), (xf - dx, cy, zf + off), col, bevel=0.0006, segs=1)
        if tail:
            hb.box((0.0025, w * 1.2, tail), (xf - dx, cy, zf - tail / 2), col)
        ho = make_object(name, hb, origin=(xf - dx, cy, zf))
        return ho
    hand("Clock_Hour", 0.014, 0.065, 0.0325, C["ink"], 0.0045, 0.02)
    hand("Clock_Minute", 0.009, 0.098, 0.049, C["ink"], 0.0075, 0.025)
    hand("Clock_Second", 0.0035, 0.1, 0.05, C["cal_red"], 0.0105, 0.03)
    cap = B()
    cap.cyl(0.011, 0.011, 0.004, (xf - 0.0125, cy, zf), C["brass"], segs=16, rot=(0, 90, 0))
    make_object("Clock_Cap", cap)
    pb = B()
    px_, pz_ = hx - 0.05, FLOOR + 1.385
    pb.box((0.003, 0.004, 0.175), (px_, cy, pz_ - 0.0875), C["brass"])
    pb.cyl(0.034, 0.034, 0.008, (px_, cy, pz_ - 0.19), C["brass"], segs=24, rot=(0, 90, 0))
    pb.cyl(0.02, 0.02, 0.0085, (px_ - 0.001, cy, pz_ - 0.19), C["gold"], segs=18, rot=(0, 90, 0))
    make_object("Clock_Pendulum", pb, origin=(px_, cy, pz_))
    calx, caly = hx - 0.012, 1.1
    b.box((0.012, 0.44, 0.62), (calx, caly, FLOOR + 1.35), C["clock"], mat="Cedar", bevel=0.003, segs=1)
    b.cyl(0.006, 0.006, 0.02, (calx - 0.01, caly, FLOOR + 1.675), C["brass"], segs=8, rot=(0, 90, 0))
    cq = B()
    cq.screen(0.4, 0.56, (0, 0, 0), C["paper"], rot=(0, 0, -90))
    co = make_object("Calendar", cq)
    co.location = (calx - 0.008, caly, FLOOR + 1.35)
    return make_object("Room", b)


def build_pendant():
    """Showa ceiling lamp: canopy, cord, wooden neck, a closed frosted-glass bell (glows at night), bulb,
    and a pull string with a knob (the site makes it a day / night switch)."""
    b = B()
    x, y = 0.0, 0.25
    top = CEIL - 0.535                      # top of the shade
    b.cyl(0.055, 0.055, 0.03, (x, y, CEIL - 0.05), C["lamp_rim"], segs=20, mat="Cedar")
    b.cyl(0.0035, 0.0035, 0.43, (x, y, CEIL - 0.295), C["cord"], segs=6)
    b.cyl(0.03, 0.04, 0.05, (x, y, top + 0.02), C["lamp_rim"], segs=16, mat="Cedar")
    zb = top - 0.235
    b.ring(0.3, 0.012, (x, y, zb), C["lamp_rim"], n=40, rot=(90, 0, 0), mat="Cedar")
    ox, oy = x + 0.13, y - 0.02
    b.box((0.034, 0.034, 0.03), (ox, oy, top - 0.1), C["brass"], bevel=0.004, segs=1)
    b.cyl(0.006, 0.006, 0.08, (ox, oy, top - 0.045), C["brass"], segs=8)
    make_object("Pendant", b)
    g = B()
    prof = [(0.03, 0.0), (0.075, -0.018), (0.165, -0.065), (0.25, -0.13), (0.295, -0.205), (0.3, -0.235),
            (0.285, -0.235), (0.28, -0.205), (0.24, -0.14), (0.16, -0.08), (0.07, -0.035), (0.03, -0.02)]
    cs = []
    for i, (r, z) in enumerate(prof):
        t = min(1.0, max(0.0, -z / 0.235))
        outer = i < 6
        cs.append(mix(C["lamp_shade"], hexc("#fff6e0"), t * 0.6) if outer else mix(hexc("#fff0c4"), hexc("#ffe2a0"), t))
    g.lathe(prof, 40, (x, y, top), cs, glow=True)
    g.sphere(0.055, (x, y, top - 0.12), C["g_hot"], segs=16, rings=10, glow=True)
    make_object("Pendant_Glow", g)
    c = B()
    z0 = top - 0.12
    L = z0 - (zb - 0.42)
    c.cyl(0.0038, 0.0038, L, (ox, oy, z0 - L / 2), C["string"], segs=6)
    c.sphere(0.016, (ox, oy, zb - 0.435), C["red_btn"], segs=12, rings=8)
    c.cyl(0.0045, 0.0, 0.05, (ox, oy, zb - 0.475), C["red_btn"], segs=6)
    po = make_object("Pull_cord", c, origin=(ox, oy, z0))
    return po


def build_engawa():
    b = B()
    hx, hy = RW / 2, RD / 2
    ey0, ey1 = hy + 0.06, hy + 0.96
    n = 7
    for i in range(n):
        y = ey0 + (i + 0.5) * (ey1 - ey0) / n
        b.box((RW + 1.4, (ey1 - ey0) / n - 0.006, 0.05), (0, y, FLOOR - 0.04), jitter(C["hinoki"], 0.06), mat="Hinoki",
              bevel=0.006, segs=1, uv_off=(rng.uniform(0, 3), y, 0))
    b.box((RW + 1.38, ey1 - ey0 - 0.02, 0.08), (0, (ey0 + ey1) / 2, FLOOR - 0.115), C["beam_d"], mat="Cedar")
    b.box((RW + 1.45, 0.06, 0.12), (0, ey1 + 0.03, FLOOR - 0.12), C["beam"], mat="Cedar", bevel=0.008)
    for x in (-hx - 0.6, -hx, 0, hx, hx + 0.6):
        b.box((0.1, 0.1, FLOOR - 0.2), (x, ey1 - 0.1, (FLOOR - 0.2) / 2 + 0.08), C["beam_d"], mat="Cedar")
        b.blob(0.13, (x, ey1 - 0.1, 0.05), C["stone"], subdiv=1, scale=(1, 1, 0.5), noise=0.12, mat="Stone")
    b.box((RW + 1.4, 0.15, 0.22), (0, ey0 - 0.04, 0.11), C["stone_d"], mat="Stone")
    eave_y = ey1 - 0.08
    for x in (-hx - 0.6, hx + 0.6):
        b.box((0.12, 0.12, CEIL - FLOOR + 0.05), (x, eave_y, FLOOR + (CEIL - FLOOR) / 2), C["post"], mat="Cedar",
              bevel=0.01)
    b.box((RW + 1.6, 0.14, 0.18), (0, eave_y, CEIL - 0.01), C["beam"], mat="Cedar", bevel=0.01)
    # roof overhang: exposed rafters (taruki) under boards, tiled on top
    slope = math.degrees(math.atan2(0.45, 1.6))
    roof_y = hy + 0.75
    b.box((RW + 2.0, 1.95, 0.025), (0, roof_y, CEIL + 0.24), C["ceil"], rot=(-slope, 0, 0), mat="Hinoki")
    for i in range(22):
        x = -(RW + 1.9) / 2 + i * (RW + 1.9) / 21
        b.box((0.05, 2.05, 0.07), (x, roof_y + 0.03, CEIL + 0.19), C["beam"], rot=(-slope, 0, 0), mat="Cedar",
              bevel=0.006, segs=1)
    b.box((RW + 2.1, 2.05, 0.08), (0, roof_y + 0.02, CEIL + 0.31), C["roof"], rot=(-slope, 0, 0), mat="Roof")
    b.box((RW + 2.15, 0.12, 0.12), (0, roof_y + 1.0, CEIL + 0.05), C["tile_ridge"], mat="Roof")
    b.cyl(0.045, 0.045, RW + 2.1, (0, roof_y + 1.1, CEIL - 0.0), C["chrome"], segs=10, rot=(0, 90, 0))
    # stepping stone (kutsunugi-ishi) with garden sandals
    b.box((0.75, 0.45, 0.24), (0.4, ey1 + 0.32, 0.12), C["stone"], bevel=0.05, segs=3, mat="Stone")
    for s in (-1, 1):
        b.box((0.1, 0.24, 0.025), (0.4 + s * 0.08, ey1 + 0.3, 0.255), C["straw"], bevel=0.01, segs=2)
        b.box((0.012, 0.08, 0.02), (0.4 + s * 0.08, ey1 + 0.24, 0.277), C["ribbon"])
    # rain-shutter box (tobukuro) at the right end
    b.box((0.4, 0.5, CEIL - FLOOR), (hx + 0.85, ey0 + 0.3, FLOOR + (CEIL - FLOOR) / 2), C["beam"], mat="Cedar",
          bevel=0.01)
    return make_object("Engawa", b)


def build_furin():
    b = B()
    hook = (0.55, RD / 2 + 0.85, CEIL + 0.06)
    x, y, z = hook
    b.cyl(0.0015, 0.0015, 0.5, (x, y, z - 0.25), C["string"], segs=4)
    z -= 0.5
    b.sphere(0.05, (x, y, z - 0.03), C["glass"], segs=20, rings=12, scale=(1, 1, 0.9))
    b.cyl(0.051, 0.051, 0.012, (x, y, z - 0.02), C["furin_r"], segs=20)
    b.cyl(0.051, 0.051, 0.008, (x, y, z - 0.05), C["furin_b"], segs=20)
    b.cyl(0.001, 0.001, 0.14, (x, y, z - 0.14), C["string"], segs=4)
    b.cyl(0.006, 0.006, 0.012, (x, y, z - 0.07), C["furin_b"], segs=8, rot=(90, 0, 0))
    b.box((0.05, 0.003, 0.15), (x, y, z - 0.28), C["tanzaku"])
    b.box((0.05, 0.005, 0.012), (x, y, z - 0.23), C["furin_r"])
    ob = make_object("Furin", b, origin=hook)
    ob.scale = (1.5, 1.5, 1.5)
    return ob


def build_sudare():
    """Bamboo blinds hanging from the eave: one rolled up, one half down. The half-down one is a single
    quad; the site gives it a slatted, see-through canvas texture and lets it sway."""
    b = B()
    y = RD / 2 + 1.0
    z = CEIL - 0.02
    b.cyl(0.05, 0.05, 1.3, (-1.0, y, z - 0.08), C["bamboo"], segs=12, rot=(0, 90, 0))
    for s in (-0.5, 0.5):
        b.cyl(0.002, 0.002, 0.16, (-1.0 + s, y + 0.05, z - 0.08), C["string"], segs=4)
    W, H = 1.25, 0.85
    b.cyl(0.015, 0.015, W + 0.05, (1.45, y, z - 0.01), C["bamboo"], segs=8, rot=(0, 90, 0))
    make_object("Sudare_Rods", b)
    s2 = B()
    s2.screen(W, H, (0, 0, -H / 2), C["bamboo"])
    s2.cyl(0.012, 0.012, W, (0, 0, -H), C["bamboo"], segs=8, rot=(0, 90, 0))
    so = make_object("Sudare", s2)
    so.location = (1.45, y, z - 0.02)
    return so


# ---------------------------------------------------------------- props (clickable objects are Hot_*)
def build_desk_and_pc():
    F = FLOOR
    x, y = 0.72, 0.35
    b = B()
    b.box((0.95, 0.6, 0.035), (x, y, F + 0.33), C["hinoki_d"], mat="Hinoki", bevel=0.012, segs=2)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((0.045, 0.045, 0.31), (x + sx * 0.4, y + sy * 0.24, F + 0.155), C["beam_d"], mat="Cedar", bevel=0.008)
        b.box((0.76, 0.03, 0.05), (x, y + sx * 0.24, F + 0.285), C["beam_d"], mat="Cedar")
    mx, my, mz = x + 0.12, y + 0.08, F + 0.3475
    b.box((0.3, 0.26, 0.04), (mx, my + 0.02, mz + 0.02), C["beige_pc_d"], bevel=0.012)
    b.cyl(0.06, 0.08, 0.05, (mx, my + 0.02, mz + 0.06), C["beige_pc_d"], segs=20)
    b.box((0.4, 0.34, 0.33), (mx, my + 0.02, mz + 0.26), C["beige_pc"], bevel=0.025, segs=3)
    b.box((0.3, 0.24, 0.26), (mx, my + 0.22, mz + 0.24), C["beige_pc_d"], bevel=0.05, segs=3)
    b.box((0.34, 0.02, 0.27), (mx, my - 0.155, mz + 0.265), C["beige_pc_d"], bevel=0.008)
    b.box((0.03, 0.008, 0.012), (mx + 0.15, my - 0.168, mz + 0.11), C["g_green"], glow=True)
    for k in range(4):
        b.box((0.006, 0.004, 0.004), (mx - 0.12 + k * 0.012, my - 0.168, mz + 0.11), C["beige_pc_d"])
    # keyboard with key rows
    kz = F + 0.36
    b.box((0.38, 0.14, 0.022), (x - 0.02, y - 0.16, kz), C["key"], bevel=0.008)
    for r in range(4):
        for k in range(12):
            b.box((0.022, 0.022, 0.012), (x - 0.177 + k * 0.0285, y - 0.205 + r * 0.03, kz + 0.016),
                  C["beige_pc"] if (r + k) % 5 else C["beige_pc_d"], bevel=0.003, segs=1)
    b.box((0.055, 0.09, 0.03), (x + 0.27, y - 0.16, F + 0.362), C["key"], bevel=0.014, segs=3)
    gx, gy, gz = x + 0.38, y - 0.18, F + 0.3475
    b.cyl(0.05, 0.05, 0.006, (gx, gy, gz + 0.003), C["coaster"], segs=24)
    b.cyl(0.0305, 0.0305, 0.082, (gx, gy, gz + 0.006 + 0.047), C["tea"], segs=24)
    b.lathe([(0.0345, 0.116), (0.0355, 0.114), (0.0345, 0.012), (0.03, 0.003), (0.0, 0.0)], 28, (gx, gy, gz + 0.006),
            [C["glass"]] * 5)
    b.ring(0.0345, 0.0016, (gx, gy, gz + 0.006 + 0.1155), C["glass"], n=28)
    b.cyl(0.0295, 0.0295, 0.014, (gx, gy, gz + 0.006 + 0.017), C["glass"], segs=24)
    for k, (ox_, oy_, oz_, rr) in enumerate(((-0.01, 0.005, 0.088, 17), (0.012, -0.008, 0.083, -26), (0.002, 0.014, 0.1, 40))):
        b.box((0.019, 0.019, 0.019), (gx + ox_, gy + oy_, gz + 0.006 + oz_), C["ice"], rot=(rr, rr * 0.6, rr), bevel=0.004, segs=2)
    b.box((0.003, 0.003, 0.07), (gx - 0.0285, gy - 0.012, gz + 0.006 + 0.055), C["ice"])
    b.box((0.16, 0.21, 0.012), (x - 0.37, y - 0.1, F + 0.354), C["label"], rot=(0, 0, 8), bevel=0.003, segs=1)
    b.box((0.011, 0.14, 0.006), (x - 0.35, y - 0.09, F + 0.362), C["book2"], rot=(0, 0, 8))
    # zabuton cushion and a paper fan (uchiwa)
    b.box((0.52, 0.52, 0.08), (x - 0.05, y - 0.58, F + 0.042), C["zabuton"], bevel=0.035, segs=4)
    b.cyl(0.015, 0.015, 0.02, (x - 0.05, y - 0.58, F + 0.08), C["zabuton_d"], segs=8)
    b.cyl(0.13, 0.13, 0.006, (x - 0.42, y - 0.5, F + 0.006), C["uchiwa"], segs=24)
    b.cyl(0.07, 0.07, 0.006, (x - 0.43, y - 0.48, F + 0.0065), C["uchiwa_p"], segs=20)
    b.box((0.02, 0.16, 0.008), (x - 0.35, y - 0.63, F + 0.005), C["bamboo"], rot=(0, 0, 30))
    ob = make_object("Hot_work", b, origin=(x, y, F))
    s = B()
    s.screen(0.3, 0.225, (0, 0, 0), C["g_screen"])
    so = make_object("Hot_work_Screen", s, origin=(0, 0, 0))
    so.location = (mx, my - 0.1665, mz + 0.265)
    child(so, ob)
    return ob


def build_phone():
    F = FLOOR
    x, y, z = 0.4, 0.4, F + 0.3475
    b = B()
    b.box((0.08, 0.07, 0.016), (x, y + 0.012, z + 0.008), C["beam_d"], bevel=0.006)
    b.box((0.078, 0.012, 0.155), (x, y, z + 0.085), C["phone_case"], rot=(-12, 0, 0), bevel=0.006, segs=3)
    ob = make_object("Hot_apps", b, origin=(x, y, z))
    s = B()
    s.screen(0.066, 0.135, (0, 0, 0), C["g_screen"], rot=(-12, 0, 0))
    so = make_object("Hot_apps_Screen", s)
    so.location = (x, y - 0.0075, z + 0.086)
    child(so, ob)
    return ob


def build_package():
    F = FLOOR
    x, y = 0.02, 0.55
    W, D, H = 0.42, 0.34, 0.3
    t = 0.008
    b = B()
    b.box((W, D, t), (x, y, F + t / 2), C["cardboard"])
    for sg in (-1, 1):
        b.box((t, D, H), (x + sg * (W / 2 - t / 2), y, F + H / 2), C["cardboard"], bevel=0.003, segs=1)
        b.box((W - 2 * t, t, H), (x, y + sg * (D / 2 - t / 2), F + H / 2), C["cardboard"], bevel=0.003, segs=1)
    b.box((W - 2 * t - 0.004, D - 2 * t - 0.004, H - 0.054), (x, y, F + 0.004 + (H - 0.054) / 2), C["tissue"],
          bevel=0.01, segs=2)
    for k in range(9):
        b.blob(0.05, (x + rng.uniform(-0.15, 0.15), y + rng.uniform(-0.1, 0.1), F + H - 0.05),
               jitter(C["tissue"], 0.05), subdiv=1, scale=(1, 1, 0.45), noise=0.25)
    b.box((0.16, 0.004, 0.1), (x - 0.08, y - D / 2 - 0.002, F + 0.14), C["label"])
    b.box((0.1, 0.004, 0.012), (x - 0.08, y - D / 2 - 0.005, F + 0.16), C["book2"])
    b.box((0.06, 0.004, 0.01), (x - 0.1, y - D / 2 - 0.005, F + 0.13), C["beige_pc_d"])
    b.box((0.04, 0.004, 0.04), (x + 0.12, y - D / 2 - 0.002, F + 0.2), C["red_btn"])
    b.box((0.06, 0.004, H * 0.5), (x + 0.0, y - D / 2 - 0.0015, F + H * 0.75), C["tape"])
    ob = make_object("Hot_skills", b, origin=(x, y, F))
    lid = B()
    lid.box((W + 0.01, D + 0.01, 0.01), (x, y, F + H + 0.005), C["cardboard_d"])
    lid.box((0.06, D + 0.012, 0.003), (x, y, F + H + 0.0115), C["tape"])
    lo = make_object("Hot_skills_Lid", lid, origin=(x, y + D / 2 + 0.005, F + H))
    child(lo, ob)
    return ob


def build_skill_models(x, y, z):
    """Small models of the skills, standing packed in the box: each its own object so the site can float them."""
    spots = [(-0.12, -0.1), (0.0, -0.1), (0.12, -0.1), (-0.12, 0.0), (0.0, 0.0), (0.12, 0.0), (-0.12, 0.1),
             (0.0, 0.1), (0.12, 0.1)]
    def item(i, fn):
        cx, cy = x + spots[i][0], y + spots[i][1]
        b = B()
        fn(b, cx, cy, z)
        make_object("Skill_%d" % i, b, origin=(cx, cy, z))
    def msi(b, cx, cy, cz):                       # installer package
        b.box((0.07, 0.07, 0.07), (cx, cy, cz), C["sk_blue"], bevel=0.006, segs=2)
        b.box((0.072, 0.02, 0.072), (cx, cy, cz), C["label"], bevel=0.002)
        b.box((0.012, 0.004, 0.03), (cx, cy - 0.047, cz + 0.01), C["sk_dark"])
        b.prism([(cy - 0.047, cz - 0.028), (cy - 0.047, cz - 0.014), (cy - 0.047, cz - 0.021)], 0.01, cx, C["sk_dark"])
    def cloud(b, cx, cy, cz):                     # Intune / Azure
        for dx, dz, r in ((-0.025, -0.012, 0.027), (0.0, 0.006, 0.034), (0.03, -0.012, 0.025), (0.01, -0.016, 0.03)):
            b.sphere(r, (cx + dx, cy, cz + dz), C["sk_cyan"], segs=14, rings=10, scale=(1, 0.8, 1))
        b.box((0.095, 0.045, 0.012), (cx + 0.002, cy, cz - 0.034), C["sk_blue"], bevel=0.005, segs=2)
    def shell(b, cx, cy, cz):                     # PowerShell window
        b.box((0.095, 0.012, 0.07), (cx, cy, cz), C["sk_blue"], bevel=0.004, segs=2)
        b.box((0.083, 0.014, 0.055), (cx, cy - 0.001, cz - 0.003), C["sk_dark"])
        b.box((0.022, 0.004, 0.005), (cx - 0.024, cy - 0.01, cz + 0.004), C["label"], rot=(0, 35, 0))
        b.box((0.022, 0.004, 0.005), (cx - 0.024, cy - 0.01, cz - 0.008), C["label"], rot=(0, -35, 0))
        b.box((0.022, 0.004, 0.005), (cx + 0.01, cy - 0.01, cz - 0.016), C["label"])
    def react(b, cx, cy, cz):                     # React atom
        b.ring(0.043, 0.0036, (cx, cy, cz), C["sk_cyan"], n=28, rot=(70, 0, 0))
        b.ring(0.043, 0.0036, (cx, cy, cz), C["sk_cyan"], n=28, rot=(70, 0, 60))
        b.ring(0.043, 0.0036, (cx, cy, cz), C["sk_cyan"], n=28, rot=(70, 0, 120))
        b.sphere(0.011, (cx, cy, cz), C["sk_cyan"], segs=12, rings=8)
    def flutter(b, cx, cy, cz):                   # two slanted wings
        b.box((0.075, 0.012, 0.022), (cx - 0.004, cy, cz + 0.012), C["sk_cyan"], rot=(0, -45, 0), bevel=0.003)
        b.box((0.056, 0.012, 0.022), (cx - 0.004, cy, cz - 0.015), C["sk_blue"], rot=(0, -45, 0), bevel=0.003)
        b.box((0.04, 0.012, 0.022), (cx + 0.018, cy, cz - 0.026), C["sk_blue"], rot=(0, 45, 0), bevel=0.003)
    def blender(b, cx, cy, cz):                   # orange ring with a blue eye
        b.ring(0.032, 0.011, (cx, cy, cz + 0.004), C["sk_orange"], n=28)
        b.sphere(0.017, (cx, cy, cz + 0.004), C["sk_blue"], segs=14, rings=10)
        b.box((0.062, 0.016, 0.016), (cx - 0.02, cy, cz - 0.026), C["sk_orange"], rot=(0, -25, 0), bevel=0.004)
    def godot(b, cx, cy, cz):                     # a friendly robot head
        b.box((0.075, 0.05, 0.06), (cx, cy, cz), C["sk_blue"], bevel=0.016, segs=3)
        for sd in (-1, 1):
            b.sphere(0.014, (cx + sd * 0.02, cy - 0.025, cz + 0.006), C["label"], segs=12, rings=8, scale=(1, 0.5, 1))
            b.sphere(0.0065, (cx + sd * 0.02, cy - 0.0285, cz + 0.006), C["sk_dark"], segs=8, rings=6)
        b.box((0.026, 0.006, 0.008), (cx, cy - 0.026, cz - 0.016), C["label"], bevel=0.002)
    def python(b, cx, cy, cz):                    # two snakes, blue and yellow
        b.box((0.052, 0.04, 0.052), (cx - 0.015, cy, cz + 0.014), C["sk_blue"], bevel=0.014, segs=3)
        b.box((0.052, 0.04, 0.052), (cx + 0.015, cy + 0.0, cz - 0.014), C["sk_yellow"], bevel=0.014, segs=3)
        b.sphere(0.005, (cx - 0.025, cy - 0.02, cz + 0.026), C["label"], segs=8, rings=6)
        b.sphere(0.005, (cx + 0.025, cy - 0.02, cz - 0.026), C["label"], segs=8, rings=6)
    def hexa(b, cx, cy, cz):                      # Node.js hexagon
        b.cyl(0.04, 0.04, 0.03, (cx, cy, cz), C["sk_green"], segs=6, rot=(90, 0, 0), smooth=False)
        b.cyl(0.026, 0.026, 0.032, (cx, cy - 0.001, cz), C["label"], segs=6, rot=(90, 0, 30), smooth=False)
        b.box((0.012, 0.034, 0.03), (cx - 0.008, cy, cz), C["sk_green"])
    for i, fn in enumerate((msi, cloud, shell, react, flutter, blender, godot, python, hexa)):
        item(i, fn)


def build_tv():
    F = FLOOR
    x, y = -0.62, 1.2
    rz = 14
    R = Euler((0, 0, math.radians(rz))).to_matrix()
    loc = lambda dx, dy, dz: tuple(R @ Vector((dx, dy, 0)) + Vector((x, y, F + dz)))
    b = B()
    b.box((0.8, 0.42, 0.3), loc(0, 0, 0.15), C["tv_stand"], rot=(0, 0, rz), bevel=0.012, mat="Cedar")
    for s in (-1, 1):
        b.box((0.36, 0.012, 0.22), loc(s * 0.18, -0.214, 0.15), C["tv_door"], rot=(0, 0, rz), bevel=0.004, mat="Cedar")
        b.cyl(0.012, 0.012, 0.012, loc(s * 0.05, -0.226, 0.15), C["brass"], segs=10, rot=(90, 0, rz))
    b.box((0.58, 0.44, 0.45), loc(0, 0.02, 0.526), C["tv_wood"], rot=(0, 0, rz), bevel=0.03, segs=3)
    b.box((0.42, 0.32, 0.34), loc(0, 0.22, 0.51), C["tv_body"], rot=(0, 0, rz), bevel=0.06, segs=3)
    b.box((0.5, 0.02, 0.38), loc(-0.02, -0.205, 0.526), C["tv_face"], rot=(0, 0, rz), bevel=0.008)
    b.box((0.07, 0.02, 0.36), loc(0.22, -0.212, 0.526), C["tv_body"], rot=(0, 0, rz))
    for k in range(2):
        b.cyl(0.016, 0.016, 0.025, loc(0.22, -0.228, 0.62 - k * 0.07), C["console"], segs=12, rot=(90, 0, rz))
    for k in range(4):
        b.box((0.04, 0.004, 0.006), loc(0.22, -0.223, 0.44 - k * 0.014), C["console_d"], rot=(0, 0, rz))
    b.cyl(0.02, 0.025, 0.03, loc(0, 0.05, 0.765), C["console_d"], segs=12)
    b.cyl(0.004, 0.004, 0.34, loc(-0.07, 0.05, 0.92), C["chrome"], segs=6, rot=(0, -25, rz))
    b.cyl(0.004, 0.004, 0.34, loc(0.07, 0.05, 0.92), C["chrome"], segs=6, rot=(0, 25, rz))
    # a Super Famicom style console and its pad on the tatami
    ccx, ccy, _ = loc(-0.1, -0.42, 0)
    R8 = Euler((0, 0, math.radians(rz + 8))).to_matrix()
    def L8(dx, dy, dz):
        v = R8 @ Vector((dx, dy, 0))
        return (ccx + v.x, ccy + v.y, F + dz)
    r8 = rz + 8
    b.box((0.27, 0.2, 0.05), L8(0, 0, 0.025), C["console"], rot=(0, 0, r8), bevel=0.012, segs=3)
    b.box((0.27, 0.2, 0.012), L8(0, 0, 0.056), C["console_d"], rot=(0, 0, r8), bevel=0.005, segs=2)
    b.box((0.18, 0.12, 0.014), L8(0, 0.02, 0.058), C["console"], rot=(0, 0, r8), bevel=0.006, segs=2)
    b.box((0.12, 0.012, 0.012), L8(0, 0.02, 0.066), C["tv_body"], rot=(0, 0, r8))                    # cartridge slot
    b.box((0.115, 0.014, 0.075), L8(0, 0.02, 0.098), C["console_d"], rot=(0, 0, r8), bevel=0.004)      # cartridge
    b.box((0.085, 0.003, 0.045), L8(0, 0.011, 0.11), C["label"], rot=(0, 0, r8))                       # label
    b.box((0.05, 0.003, 0.012), L8(0, 0.0095, 0.121), C["sfc_purple"], rot=(0, 0, r8))
    b.box((0.016, 0.01, 0.01), L8(-0.1, -0.065, 0.062), C["tv_body"], rot=(0, 0, r8), bevel=0.002)    # power
    b.box((0.012, 0.008, 0.008), L8(0.045, -0.075, 0.062), C["console_d"], rot=(0, 0, r8), bevel=0.002)
    b.box((0.012, 0.008, 0.008), L8(0.065, -0.075, 0.062), C["console_d"], rot=(0, 0, r8), bevel=0.002)
    for sd in (-1, 1):
        b.box((0.034, 0.008, 0.014), L8(sd * 0.055, -0.101, 0.02), C["tv_body"], rot=(0, 0, r8), bevel=0.002)  # ports
    b.box((0.23, 0.008, 0.006), L8(0, -0.102, 0.044), C["btn_g"], rot=(0, 0, r8))
    for k in range(5):
        b.box((0.004, 0.2, 0.002), L8(-0.1 + k * 0.012, 0, 0.0505), C["tv_body"], rot=(0, 0, r8))      # vents
    # controller with a dog-bone shape, pad, four coloured buttons and a cable back to the console
    qx, qy, _ = loc(0.2, -0.64, 0)
    R2 = Euler((0, 0, math.radians(rz - 20))).to_matrix()
    def L2(dx, dy, dz):
        v = R2 @ Vector((dx, dy, 0))
        return (qx + v.x, qy + v.y, F + dz)
    r2 = rz - 20
    b.box((0.1, 0.06, 0.022), L2(0, 0, 0.011), C["console"], rot=(0, 0, r2), bevel=0.008, segs=2)
    for sd in (-1, 1):
        b.cyl(0.032, 0.032, 0.022, L2(sd * 0.055, -0.0, 0.011), C["console"], segs=20)
    b.box((0.03, 0.009, 0.006), L2(-0.052, 0.002, 0.024), C["tv_body"], rot=(0, 0, r2))
    b.box((0.009, 0.03, 0.006), L2(-0.052, 0.002, 0.024), C["tv_body"], rot=(0, 0, r2))
    for k, (dx, dy, col) in enumerate(((0.06, -0.0, "btn_b"), (0.052, 0.012, "btn_g"), (0.052, -0.012, "btn_y"), (0.044, 0.0, "red_btn"))):
        b.cyl(0.0075, 0.0075, 0.006, L2(dx + 0.01, dy, 0.025), C[col], segs=12)
    for dx in (-0.01, 0.012):
        b.box((0.016, 0.006, 0.004), L2(dx, 0.005, 0.0235), C["console_d"], rot=(0, 0, r2 + 20))
    pts = [Vector(L2(0, 0.03, 0.01)), Vector(L2(-0.04, 0.12, 0.004)), Vector(L8(0.05, -0.2, 0.004)),
           Vector(L8(0.055, -0.1, 0.02))]
    pts = [pts[0].lerp(pts[1], t / 6) for t in range(6)] + [pts[1].lerp(pts[2], t / 6) for t in range(1, 6)] + [pts[2].lerp(pts[3], t / 4) for t in range(1, 5)]
    b.wire(pts, 0.0028, C["tv_body"])
    cen = loc(0, 0, 0)
    ob = make_object("Hot_games", b, origin=cen)
    s = B()
    s.screen(0.42, 0.31, (0, 0, 0), C["g_screen"], rot=(0, 0, rz))
    so = make_object("Hot_games_Screen", s)
    so.location = loc(-0.02, -0.2165, 0.526)
    child(so, ob)
    return ob


def build_bookshelf():
    """Low bookshelf against the left wall facing +X. Each book takes its own slot: no overlaps."""
    F = FLOOR
    x, y = -1.6, 0.55
    W, D, H = 0.32, 1.0, 0.82
    b = B()
    t = 0.022
    b.box((W - 0.03, D - 2 * t, t), (x + 0.015, y, F + 0.03 + t / 2), C["hinoki_d"], mat="Hinoki")
    b.box((W, D + 0.02, t), (x, y, F + H + t / 2), C["hinoki_d"], mat="Hinoki", bevel=0.006)
    b.box((0.015, D - 2 * t, H), (x - W / 2 + 0.0075, y, F + H / 2), C["beam_d"], mat="Cedar")
    b.box((W - 0.03, D - 2 * t, 0.03), (x + 0.015, y, F + 0.015), C["beam_d"], mat="Cedar")
    for s in (-1, 1):
        b.box((W, t, H), (x, y + s * (D / 2 - t / 2), F + H / 2), C["hinoki_d"], mat="Hinoki", bevel=0.004)
    shelves = [0.03 + t, 0.3, 0.56]
    for z in shelves[1:]:
        b.box((W - 0.03, D - 2 * t, t), (x + 0.015, y, F + z - t / 2), C["hinoki_d"], mat="Hinoki")
    books = [C["book1"], C["book2"], C["book3"], C["book4"], C["book5"], C["book6"], C["book7"], C["book8"]]
    for row, z0 in enumerate(shelves):
        clear = (shelves[row + 1] - t if row + 1 < len(shelves) else H) - z0
        yy = y - D / 2 + t + 0.004
        end = y + D / 2 - t - (0.3 if row == 2 else 0.006)
        while True:
            th = rng.uniform(0.022, 0.045)
            if yy + th > end:
                break
            h = min(clear - 0.02, rng.uniform(0.17, 0.24))
            dep = rng.uniform(0.17, 0.22)
            bx = x + W / 2 - 0.02 - dep / 2
            b.box((dep, th - 0.003, h), (bx, yy + th / 2, F + z0 + 0.001 + h / 2), rng.choice(books), bevel=0.004,
                  segs=2)
            # spine bands sit 1.5 mm proud of the spine
            sx = bx + dep / 2 + 0.0015
            b.box((0.002, th - 0.008, 0.012), (sx, yy + th / 2, F + z0 + h * 0.82), C["gold"])
            if rng.random() < 0.5:
                b.box((0.002, th - 0.008, 0.008), (sx, yy + th / 2, F + z0 + h * 0.2), C["gold"])
            yy += th + 0.002
    for k in range(3):
        b.box((0.2, 0.16 - k * 0.01, 0.029), (x + 0.03, y + 0.33, F + 0.56 + 0.0155 + k * 0.03),
              books[(k + 3) % 8], bevel=0.003, segs=1)
    top = F + H + t
    # daruma doll: a lathed egg with a painted face
    dx_, dy_ = x + 0.02, y - 0.39
    prof = [(0.0, 0.165), (0.03, 0.162), (0.055, 0.15), (0.072, 0.128), (0.08, 0.1), (0.078, 0.07), (0.066, 0.04),
            (0.05, 0.015), (0.0, 0.0)]
    b.lathe(prof, 28, (dx_, dy_, top), [C["daruma"]] * len(prof))
    b.sphere(0.047, (dx_ + 0.04, dy_, top + 0.128), C["label"], segs=20, rings=12, scale=(0.4, 1, 0.9))
    for sd in (-1, 1):
        b.sphere(0.0105, (dx_ + 0.0585, dy_ + sd * 0.019, top + 0.135), C["label"], segs=10, rings=6, scale=(0.3, 1, 1))
        b.sphere(0.0058, (dx_ + 0.0605, dy_ + sd * 0.019, top + 0.135), C["ink"], segs=8, rings=6, scale=(0.3, 1, 1))
        b.box((0.004, 0.026, 0.005), (dx_ + 0.059, dy_ + sd * 0.02, top + 0.152), C["ink"], rot=(sd * 18, 0, 0))
        b.box((0.004, 0.022, 0.006), (dx_ + 0.0585, dy_ + sd * 0.02, top + 0.112), C["ink"], rot=(sd * -22, 0, 0))
    b.box((0.003, 0.03, 0.005), (dx_ + 0.0605, dy_, top + 0.12), C["ink"])
    b.box((0.004, 0.06, 0.06), (dx_ + 0.078, dy_, top + 0.056), C["gold"], bevel=0.004, segs=1)
    b.box((0.0045, 0.035, 0.007), (dx_ + 0.0805, dy_, top + 0.06), C["daruma"])
    b.box((0.0045, 0.007, 0.03), (dx_ + 0.0805, dy_, top + 0.056), C["daruma"])
    b.cyl(0.095, 0.095, 0.01, (dx_, dy_, top + 0.005), C["beam_d"], segs=24)
    # potted plant: lathed pot, soil and a bunch of long leaves
    px_, py_ = x + 0.02, y + 0.03
    pp = [(0.07, 0.11), (0.072, 0.1), (0.062, 0.06), (0.05, 0.0)]
    b.lathe(pp, 24, (px_, py_, top), [C["pot"]] * len(pp))
    b.cyl(0.066, 0.066, 0.006, (px_, py_, top + 0.1), C["beam_d"], segs=20)
    b.cyl(0.078, 0.078, 0.014, (px_, py_, top + 0.104), C["pot"], segs=24)
    for k in range(13):
        az = k * 27.7 + 8
        tilt = 18 + (k % 4) * 11
        L = 0.15 + (k % 3) * 0.04
        da = math.radians(az)
        d = Vector((math.sin(math.radians(tilt)) * math.cos(da), math.sin(math.radians(tilt)) * math.sin(da),
                    math.cos(math.radians(tilt))))
        c0 = Vector((px_, py_, top + 0.11)) + d * (L / 2)
        b.sphere(L / 2, (c0.x, c0.y, c0.z), jitter(C["leaf"] if k % 2 else C["leaf_d"], 0.1), segs=10, rings=6,
                 scale=(0.2, 0.06, 1), rot=(-tilt * math.sin(da), tilt * math.cos(da), az))
    # lucky cat (maneki-neko): lathed body, head, ears, collar, bell, raised paw, coin
    cx_, cy_ = x + 0.02, y - 0.17
    cb = [(0.0, 0.1), (0.04, 0.095), (0.062, 0.075), (0.07, 0.04), (0.066, 0.01), (0.0, 0.0)]
    b.lathe(cb, 24, (cx_, cy_, top), [C["label"]] * len(cb))
    b.sphere(0.052, (cx_, cy_, top + 0.135), C["label"], segs=24, rings=14, scale=(1, 1.15, 0.9))
    for sd in (-1, 1):
        b.cyl(0.02, 0.0, 0.034, (cx_, cy_ + sd * 0.036, top + 0.182), C["label"], segs=8, rot=(sd * 12, 0, 0))
        b.cyl(0.011, 0.0, 0.02, (cx_ + 0.003, cy_ + sd * 0.036, top + 0.178), C["pink"] if "pink" in C else C["daruma"],
              segs=6, rot=(sd * 12, 0, 0))
        b.sphere(0.0065, (cx_ + 0.046, cy_ + sd * 0.02, top + 0.14), C["ink"], segs=8, rings=6, scale=(0.4, 1, 1.2))
        b.box((0.003, 0.034, 0.002), (cx_ + 0.047, cy_ + sd * 0.043, top + 0.136), C["ink"], rot=(0, 0, sd * 10))
        b.box((0.003, 0.02, 0.002), (cx_ + 0.048, cy_ + sd * 0.055, top + 0.126), C["ink"], rot=(0, 0, sd * -12))
    b.sphere(0.006, (cx_ + 0.052, cy_, top + 0.127), C["daruma"], segs=8, rings=6)
    b.lathe([(0.056, 0.0), (0.058, -0.008), (0.054, -0.014)], 24, (cx_, cy_, top + 0.093), [C["daruma"]] * 3)
    b.sphere(0.011, (cx_ + 0.052, cy_, top + 0.086), C["gold"], segs=12, rings=8)
    b.sphere(0.022, (cx_ + 0.04, cy_ - 0.05, top + 0.068), C["label"], segs=12, rings=8, scale=(0.8, 0.8, 1.2))
    b.sphere(0.021, (cx_ + 0.012, cy_ - 0.062, top + 0.115), C["label"], segs=12, rings=8, scale=(0.8, 0.8, 1.5),
             rot=(-18, 0, 0))
    b.cyl(0.03, 0.03, 0.01, (cx_ + 0.04, cy_ + 0.052, top + 0.06), C["gold"], segs=18, rot=(0, 90, 0))
    b.box((0.082, 0.12, 0.012), (cx_ + 0.0, cy_, top + 0.006), C["gold"], bevel=0.004, segs=1)
    # straw hat (sugegasa) leaning against the wall at the end of the shelf, red ribbon and a chin string
    phi = 72.0
    cph, sph = math.cos(math.radians(phi)), math.sin(math.radians(phi))
    hc = Vector((x - W / 2 + 0.075, y + 0.33, top + 0.177))
    def HP(lx, ly, lz):
        return (hc.x + lx * cph + lz * sph, hc.y + ly, hc.z - lx * sph + lz * cph)
    b.cyl(0.18, 0.18, 0.008, HP(0, 0, 0), C["straw"], segs=40, rot=(0, phi, 0))
    b.sphere(0.092, HP(0, 0, 0.012), C["straw_d"], segs=28, rings=14, scale=(1, 1, 0.78), rot=(0, phi, 0))
    b.cyl(0.094, 0.094, 0.026, HP(0, 0, 0.026), C["ribbon"], segs=28, rot=(0, phi, 0))
    b.cyl(0.0035, 0.0035, 0.12, HP(0.09, 0.0, -0.04), C["ribbon"], segs=6, rot=(0, phi + 30, 0))
    return make_object("Hot_japanese", b, origin=(x, y, F))


def build_postbox():
    x, y = 1.7, 8.55
    b = B()
    b.box((0.24, 0.24, 0.08), (x, y, 0.04), C["concrete"], mat="Stone", bevel=0.01)
    b.cyl(0.06, 0.06, 0.7, (x, y, 0.42), C["pbox_d"], segs=16)
    b.box((0.44, 0.36, 0.52), (x, y, 0.98), C["pbox"], bevel=0.05, segs=3)
    b.cyl(0.22, 0.22, 0.36, (x, y, 1.24), C["pbox"], segs=32, rot=(90, 0, 0))
    b.box((0.28, 0.02, 0.045), (x, y - 0.177, 1.12), C["post_slot"], bevel=0.008)
    b.box((0.15, 0.01, 0.11), (x, y - 0.18, 0.86), C["label"])
    b.box((0.08, 0.008, 0.02), (x, y - 0.187, 0.89), C["pbox_d"])
    return make_object("Hot_contact", b, origin=(x, y, 0), collection="Outside")


def build_decor():
    F = FLOOR
    b = B()
    g = B()
    # paper floor lamp (andon) in the back-left corner
    ax, ay = -1.5, -0.3
    b.box((0.26, 0.26, 0.03), (ax, ay, F + 0.016), C["beam_d"], mat="Cedar", bevel=0.006)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((0.025, 0.025, 0.6), (ax + sx * 0.11, ay + sy * 0.11, F + 0.33), C["beam_d"], mat="Cedar")
    b.box((0.26, 0.26, 0.025), (ax, ay, F + 0.64), C["beam_d"], mat="Cedar")
    g.box((0.2, 0.2, 0.46), (ax, ay, F + 0.33), C["andon_paper"], glow=True)
    # watermelon on a tray, on the engawa, clear of the TV (seen past the desk and the TV)
    wx, wy = 1.1, RD / 2 + 0.5
    b.cyl(0.22, 0.22, 0.02, (wx, wy, F - 0.005), C["tray"], segs=28)
    for k in range(3):
        cx = wx - 0.12 + k * 0.12
        th_ = 0.07
        b.prism([(wy - 0.1, F + 0.034), (wy + 0.1, F + 0.034), (wy, F + 0.19)], th_, cx, C["melon_flesh"])
        b.prism([(wy - 0.108, F + 0.02), (wy + 0.108, F + 0.02), (wy + 0.1, F + 0.034), (wy - 0.1, F + 0.034)],
                th_ + 0.004, cx, C["melon_rind"])
        b.prism([(wy - 0.1, F + 0.034), (wy + 0.1, F + 0.034), (wy + 0.097, F + 0.04), (wy - 0.097, F + 0.04)],
                th_ + 0.003, cx, C["melon_white"])
        for s_ in range(5):
            sy_ = wy - 0.055 + s_ * 0.027
            sz_ = F + 0.065 + (s_ % 2) * 0.03 + (0.0 if 0 < s_ < 4 else -0.012)
            for side in (-1, 1):
                b.sphere(0.006, (cx + side * (th_ / 2 + 0.0005), sy_, sz_), C["ink"], segs=6, rings=4, scale=(0.35, 1, 1.5))
    stripe = lambda p: C["melon_rind"] if math.sin(math.atan2(p.y, p.x) * 7 + p.z * 4) > -0.2 else C["melon_stripe"]
    b.sphere(0.13, (wx + 0.3, wy + 0.02, F + 0.14), C["melon_rind"], segs=24, rings=16, scale=(1, 1.1, 0.95), tint=stripe)
    # mosquito-coil pig (katori buta), turned to look to the left; smoke leaves through its snout
    px, py, th = -0.33, RD / 2 + 0.45, 35
    ca, sa = math.cos(math.radians(th)), math.sin(math.radians(th))
    W = lambda dx, dy: (px + dx * ca - dy * sa, py + dx * sa + dy * ca)
    def PL(dx, dy, dz):
        x_, y_ = W(dx, dy)
        return (x_, y_, F + dz)
    # one lofted skin for body, head and snout (no seams), then ears, legs, eyes and tail
    secs = [(-0.245, 0.006, 0.006, 0.125), (-0.238, 0.026, 0.024, 0.126), (-0.222, 0.042, 0.038, 0.127),
            (-0.195, 0.056, 0.052, 0.13), (-0.16, 0.072, 0.074, 0.14), (-0.12, 0.082, 0.085, 0.145),
            (-0.085, 0.092, 0.09, 0.14), (-0.04, 0.108, 0.104, 0.127), (0.02, 0.115, 0.108, 0.118),
            (0.08, 0.108, 0.104, 0.12), (0.13, 0.085, 0.082, 0.126), (0.17, 0.045, 0.045, 0.13), (0.185, 0.006, 0.006, 0.13)]
    NS = 28
    lv, lf, lc = [], [], []
    for i, (yy, rx, rz, zc) in enumerate(secs):
        for j in range(NS):
            a = 2 * math.pi * j / NS
            wx_, wy_ = W(rx * math.cos(a), yy)
            lv.append((wx_, wy_, F + zc + rz * math.sin(a)))
            lc.append(mix(C["pig"], C["pig_d"], max(0.0, -math.sin(a)) * 0.45))
    for i in range(len(secs) - 1):
        for j in range(NS):
            j2 = (j + 1) % NS
            lf.append([i * NS + j, (i + 1) * NS + j, (i + 1) * NS + j2, i * NS + j2])
    b.raw(lv, lf, lc)
    for sx in (-1, 1):
        b.sphere(0.0065, PL(sx * 0.013, -0.2405, 0.128), C["ink"], segs=8, rings=6, scale=(1, 0.5, 1.2))
        b.sphere(0.0095, PL(sx * 0.046, -0.178, 0.178), C["ink"], segs=10, rings=6)
        b.sphere(0.034, PL(sx * 0.064, -0.1, 0.2), C["pig"], segs=14, rings=8, scale=(0.3, 0.9, 1.1), rot=(0, sx * 28, th))
        for sy in (-1, 1):
            b.sphere(0.04, PL(sx * 0.066, sy * 0.075, 0.042), C["pig"], segs=14, rings=8, scale=(0.9, 1.0, 1.15))
            b.sphere(0.03, PL(sx * 0.066, sy * 0.075, 0.015), C["pig_d"], segs=12, rings=6, scale=(1, 1.05, 0.5))
    b.ring(0.02, 0.0042, PL(0, 0.2, 0.14), C["pig"], n=18, rot=(0, 0, th + 90))
    b.cyl(0.04, 0.04, 0.014, PL(0, 0.03, 0.2), C["ink"], segs=22)
    b.ring(0.044, 0.006, PL(0, 0.03, 0.205), C["pig"], n=22)
    b.sphere(0.02, PL(0, 0.03, 0.208), C["pig"], segs=12, rings=6, scale=(1, 1, 0.5))
    sx_, sy_ = W(0, -0.215)
    sm = bpy.data.objects.new("Smoke_Source", None)
    coll("Room").objects.link(sm)
    sm.location = (sx_, sy_, F + 0.13)
    # small standing electric fan with a proper safety guard (front and back grille)
    fx, fy, tf = 1.68, 1.3, -30
    cf, sf = math.cos(math.radians(tf)), math.sin(math.radians(tf))
    FW = lambda dx, dy: (fx + dx * cf - dy * sf, fy + dx * sf + dy * cf)
    def FL(dx, dy, dz):
        x_, y_ = FW(dx, dy)
        return (x_, y_, F + dz)
    HZ, GR = 0.4, 0.14
    b.lathe([(0.0, 0.04), (0.06, 0.036), (0.125, 0.022), (0.135, 0.008), (0.135, 0.0)], 28, FL(0, 0, 0), [C["fan_base"]] * 5)
    b.cyl(0.011, 0.011, 0.3, FL(0, 0, 0.19), C["fan_cage"], segs=12)
    b.cyl(0.02, 0.02, 0.03, FL(0, 0, 0.11), C["fan_base"], segs=14)
    b.box((0.07, 0.1, 0.07), FL(0, 0.03, HZ), C["fan_base"], rot=(0, 0, tf), bevel=0.025, segs=3)
    b.cyl(0.02, 0.02, 0.03, FL(0, -0.03, HZ), C["fan_base"], segs=12, rot=(90, 0, tf))
    def spoke(y, ang, r0, r1, t=0.0028):
        rm = (r0 + r1) / 2
        dx_, dz_ = math.cos(math.radians(ang)) * rm, math.sin(math.radians(ang)) * rm
        b.box((r1 - r0, t, t), FL(dx_, y, HZ + dz_), C["fan_cage"], rot=(0, -ang, tf))
    for y, rr in ((-0.105, GR), (-0.015, GR)):
        b.ring(rr, 0.0034, FL(0, y, HZ), C["fan_cage"], n=40, rot=(0, 0, tf))
    for r_ in (0.045, 0.09):
        b.ring(r_, 0.0024, FL(0, -0.105, HZ), C["fan_cage"], n=28, rot=(0, 0, tf))
    for k in range(16):
        spoke(-0.105, k * 22.5, 0.02, GR)
    for k in range(8):
        spoke(-0.015, k * 45 + 11, 0.02, GR)
    b.ring(0.07, 0.0024, FL(0, -0.015, HZ), C["fan_cage"], n=24, rot=(0, 0, tf))
    for k in range(20):
        a = math.radians(k * 18)
        b.box((0.003, 0.09, 0.003), FL(math.cos(a) * GR, -0.06, HZ + math.sin(a) * GR), C["fan_cage"], rot=(0, 0, tf))
    b.sphere(0.014, FL(0, -0.108, HZ), C["fan_base"], segs=12, rings=8)
    make_object("Decor_Glow", g)
    ob = make_object("Decor", b)
    fb = B()
    for k in range(3):
        a = k * 120
        fb.sphere(0.05, (math.sin(math.radians(a)) * 0.07, 0, math.cos(math.radians(a)) * 0.07),
                  C["fan_blade"], segs=14, rings=8, scale=(0.75, 0.1, 1.2), rot=(0, a, 0))
    fb.cyl(0.02, 0.02, 0.03, (0, -0.01, 0), C["fan_base"], segs=16, rot=(90, 0, 0))
    fo = make_object("Fan_Blades", fb)
    fo.location = FL(0, -0.06, HZ)
    fo.rotation_euler = (0, 0, math.radians(tf))
    return ob


# ---------------------------------------------------------------- garden and the view
def path_x(y):
    """Centre line of the garden path: leaves the stepping stone, meanders, reaches the hedge gap."""
    env = min(1.0, max(0.0, (y - 2.8) / 1.6))
    return 0.4 + env * (0.95 * math.sin((y - 2.8) * 0.5) + 0.25 * math.sin((y - 2.8) * 1.3 + 1.0))


GAP_Y = 9.0


def build_garden():
    b = B()
    f = B()
    gy0, gy1 = RD / 2 + 0.95, GAP_Y
    b.box((60, gy1 - gy0 + 4, 0.1), (0, (gy0 + gy1) / 2 - 2, -0.05), C["grass"], mat="Grass")
    # the path: an irregular ribbon of packed earth
    ys = [2.78 + i * 0.22 for i in range(0, 32)]
    verts, cols, faces = [], [], []
    for i, y in enumerate(ys):
        dx = path_x(y + 0.05) - path_x(y - 0.05)
        nx, ny = -(0.1), dx
        ln = math.hypot(nx, ny)
        nx, ny = nx / ln, ny / ln
        wl = 0.5 + 0.18 * math.sin(y * 1.9) + 0.1 * math.sin(y * 5.3 + 1)
        wr = 0.5 + 0.18 * math.sin(y * 1.5 + 2) + 0.1 * math.sin(y * 4.7)
        px_ = path_x(y)
        verts.append((px_ + nx * wl, y + ny * wl, 0.012))
        verts.append((px_ - nx * wr, y - ny * wr, 0.012))
        cols.append(jitter(C["soil"], 0.1))
        cols.append(jitter(C["soil"], 0.1))
    for i in range(len(ys) - 1):
        faces.append((i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2))
    b.raw(verts, faces, cols, mat="Soil", smooth=False)
    # stepping stones, each a different shape, laid along the bends
    y = 3.35
    while y < 8.6:
        r = rng.uniform(0.2, 0.31)
        b.blob(r, (path_x(y) + rng.uniform(-0.12, 0.12), y, 0.02), C["stone"], subdiv=2,
               scale=(rng.uniform(1.0, 1.35), rng.uniform(0.75, 1.0), 0.2), noise=0.1, mat="Stone")
        y += rng.uniform(0.62, 0.95)
    # small stones and moss along both edges
    for k in range(70):
        y = rng.uniform(2.9, 9.0)
        side = rng.choice((-1, 1))
        x = path_x(y) + side * rng.uniform(0.5, 0.75)
        if rng.random() < 0.6:
            b.blob(rng.uniform(0.04, 0.09), (x, y, 0.03), C["stone_d"], subdiv=1, scale=(1, 1, 0.6), noise=0.2,
                   mat="Stone")
        else:
            b.blob(rng.uniform(0.07, 0.14), (x, y, 0.02), C["moss"], subdiv=1, scale=(1.3, 1, 0.3), noise=0.2)
    # hedge: lumpy bushes along the far edge, with a gap where the path comes through
    gx = path_x(gy1)
    x = -18.0
    while x < 18.0:
        if abs(x - gx) > 1.1:
            h = rng.uniform(0.45, 0.65)
            near = abs(x) < 4.5
            for k in range(2):
                bp = (x + rng.uniform(-0.2, 0.2), gy1 + 0.4 + rng.uniform(-0.1, 0.1), h * 0.6 + k * 0.15)
                f.blob(0.5, bp, jitter(rng.choice((C["hedge"], C["hedge_d"], C["hedge_l"])), 0.08),
                       subdiv=3 if near else 2, scale=(1.3, 0.8, 0.75), noise=0.12 if near else 0.22)
                if near:
                    for q in range(5):                   # leaf clumps break the smooth outline
                        ang, el = rng.uniform(0, 6.28), rng.uniform(0.1, 1.2)
                        cp = (bp[0] + math.cos(ang) * math.cos(el) * 0.58, bp[1] - abs(math.sin(ang)) * 0.3,
                              bp[2] + math.sin(el) * 0.36)
                        f.blob(rng.uniform(0.09, 0.16), cp, jitter(rng.choice((C["hedge_l"], C["hedge"], C["leaf"])), 0.1),
                               subdiv=2, scale=(1.2, 0.9, 0.8), noise=0.2)
        x += 1.0
    # grass tufts: clumps of blades by the hedge, the engawa and along the path
    def tuft(x, y, h):
        for k in range(rng.randint(4, 7)):
            a = rng.uniform(0, 6.28)
            lean = rng.uniform(5, 28)
            f.cyl(0.011, 0.0, h * rng.uniform(0.7, 1.2), (x + math.cos(a) * 0.02, y + math.sin(a) * 0.02, h * 0.45),
                  jitter(rng.choice((C["grass_t"], C["grass_t2"], C["leaf"])), 0.1), segs=4,
                  rot=(lean * math.cos(a), lean * math.sin(a), 0))
    for k in range(150):
        y = rng.uniform(2.95, 9.2)
        if rng.random() < 0.55:
            x = path_x(y) + rng.choice((-1, 1)) * rng.uniform(0.55, 1.1)
        else:
            x = rng.uniform(-4.5, 5.5)
        tuft(x, y, rng.uniform(0.12, 0.26))
    # stone lantern (toro)
    lx, ly = -2.6, 6.2
    b.box((0.4, 0.4, 0.12), (lx, ly, 0.06), C["stone_d"], mat="Stone", bevel=0.02)
    b.cyl(0.08, 0.08, 0.55, (lx, ly, 0.395), C["stone"], segs=12, mat="Stone")
    b.box((0.36, 0.36, 0.08), (lx, ly, 0.71), C["stone"], mat="Stone", bevel=0.015)
    b.box((0.27, 0.27, 0.22), (lx, ly, 0.86), C["stone_d"], mat="Stone", bevel=0.01)
    b.box((0.12, 0.28, 0.1), (lx, ly - 0.005, 0.86), C["ink"])
    b.cyl(0.36, 0.05, 0.2, (lx, ly, 1.07), C["stone"], segs=6, mat="Stone")
    b.sphere(0.05, (lx, ly, 1.2), C["stone"], segs=10, rings=6, mat="Stone")
    # hydrangea (ajisai) bush, left of the path
    for k in range(9):
        p = (-1.7 + rng.uniform(-0.45, 0.45), 5.0 + rng.uniform(-0.3, 0.3), rng.uniform(0.35, 0.75))
        f.blob(0.32, p, jitter(C["leaf_d"], 0.1), subdiv=3, scale=(1, 1, 0.8), noise=0.14)
    for k in range(14):
        p = (-1.7 + rng.uniform(-0.55, 0.55), 5.0 + rng.uniform(-0.4, 0.3), rng.uniform(0.6, 0.95))
        f.blob(0.13, p, jitter(rng.choice((C["ajisai1"], C["ajisai2"], C["ajisai3"])), 0.08), subdiv=2, noise=0.25)
    # morning glories (asagao) on a bamboo trellis by the engawa
    tx, ty = 1.6, 3.05
    for k in range(4):
        b.cyl(0.012, 0.012, 1.9, (tx + k * 0.25, ty, 0.95), C["bamboo"], segs=8)
    for k in range(3):
        b.cyl(0.01, 0.01, 0.85, (tx + 0.375, ty + 0.015, 0.5 + k * 0.6), C["bamboo"], segs=8, rot=(0, 90, 0))
    for k in range(40):
        p = (tx + rng.uniform(-0.05, 0.8), ty + rng.uniform(-0.06, 0.06), rng.uniform(0.2, 1.85))
        f.blob(0.06, p, jitter(C["leaf"], 0.15), subdiv=1, scale=(1, 0.4, 1), noise=0.15)
    for k in range(18):
        p = (tx + rng.uniform(0, 0.75), ty - 0.08, rng.uniform(0.4, 1.8))
        f.cyl(0.05, 0.012, 0.05, p, jitter(rng.choice((C["asagao1"], C["asagao2"], C["asagao3"])), 0.08), segs=10,
              rot=(-90, 0, 0))
    # a persimmon tree behind the sunflowers
    px, py = 5.2, 8.0
    b.cyl(0.14, 0.1, 2.4, (px, py, 1.2), C["bark"], segs=10, mat="Bark")
    for k in range(3):
        b.cyl(0.06, 0.04, 1.0, (px + (k - 1) * 0.3, py, 2.5), C["bark"], segs=8, rot=(0, (k - 1) * 35, 0), mat="Bark")
    for k in range(10):
        p = (px + rng.uniform(-1.3, 1.3), py + rng.uniform(-0.8, 0.8), 2.7 + rng.uniform(0, 1.3))
        f.blob(rng.uniform(0.6, 0.9), p, jitter(rng.choice((C["leaf"], C["leaf_d"], C["hedge_l"])), 0.08), subdiv=3,
               noise=0.14)
    make_object("Foliage", f, collection="Outside")
    return make_object("Garden", b, collection="Outside")


def build_sunflowers():
    b = B()
    for k in range(9):
        sx = 2.1 + (k % 5) * 0.42 + rng.uniform(-0.1, 0.1)
        sy = 4.6 + (k // 5) * 0.5 + rng.uniform(-0.1, 0.1)
        h = rng.uniform(1.45, 1.95)
        b.cyl(0.022, 0.018, h, (sx, sy, h / 2), C["stem"], segs=8)
        for lz in (0.35, 0.6, 0.85):
            for s in (-1, 1):
                b.sphere(0.12, (sx + s * 0.11, sy, h * lz + (0.05 if s > 0 else 0)), jitter(C["leaf"], 0.1), segs=10,
                         rings=6, scale=(1, 0.25, 0.55), rot=(0, -s * 25, 0))
        for p in range(14):
            a = p * 360 / 14
            ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
            b.sphere(0.055, (sx + ca * 0.13, sy - 0.02, h + sa * 0.13), C["sun_petal"] if p % 2 else C["sun_petal_d"],
                     segs=8, rings=5, scale=(1, 0.2, 0.42), rot=(0, -a, 0))
        b.cyl(0.085, 0.085, 0.05, (sx, sy - 0.035, h), C["sun_center"], segs=20, rot=(90, 0, 0))
    make_object("Sunflowers", b, collection="Outside")


def build_street():
    """The farm road and its irrigation ditch, a curve mirror, the vending machine, the bus stop, a
    bicycle, and a utility pole whose service wire runs to the house."""
    b = B()
    b.box((140, 3.0, 0.08), (0, 11.0, -0.02), C["gravel"], mat="Gravel")
    b.box((140, 0.12, 0.3), (0, 12.56, -0.05), C["concrete"], mat="Stone")
    b.box((140, 0.12, 0.3), (0, 13.04, -0.05), C["concrete"], mat="Stone")
    b.box((140, 0.36, 0.02), (0, 12.8, -0.12), C["water"])
    mx, my = 5.6, 9.75
    b.cyl(0.04, 0.04, 2.6, (mx, my, 1.3), C["mirror_pole"], segs=12)
    b.cyl(0.3, 0.3, 0.05, (mx, my - 0.06, 2.75), C["mirror_pole"], segs=28, rot=(90, 0, 0))
    b.cyl(0.26, 0.26, 0.01, (mx, my - 0.09, 2.75), C["mirror"], segs=28, rot=(90, 0, 0))
    vx, vy = -2.4, 10.2
    g = B()
    b.box((0.95, 0.75, 1.85), (vx, vy, 0.925), C["vend"], bevel=0.02, segs=2)
    b.box((1.0, 0.8, 0.12), (vx, vy, 1.89), C["vend_d"], bevel=0.015, segs=2)                      # roof cap
    b.box((0.97, 0.77, 0.2), (vx, vy, 1.76), C["vend_d"], bevel=0.01)
    g.box((0.78, 0.02, 0.12), (vx - 0.06, vy - 0.392, 1.76), C["vend_panel"], glow=True)             # lit header sign
    b.box((0.8, 0.012, 0.014), (vx - 0.06, vy - 0.39, 1.69), C["vend_blue"])
    b.box((0.8, 0.012, 0.014), (vx - 0.06, vy - 0.39, 0.64), C["vend_red"])
    b.box((0.72, 0.02, 0.9), (vx - 0.1, vy - 0.382, 1.18), C["tv_body"], bevel=0.008)                 # window frame
    g.box((0.68, 0.02, 0.84), (vx - 0.1, vy - 0.392, 1.18), C["vend_panel"], glow=True)
    cans = [C["can1"], C["can2"], C["can3"], C["can4"]]
    for r in range(3):
        zz = 0.86 + r * 0.26
        b.box((0.68, 0.06, 0.012), (vx - 0.1, vy - 0.4, zz - 0.07), C["chrome"])                    # shelf lip
        for c2 in range(6):
            xx = vx - 0.38 + c2 * 0.11
            col = cans[(r + c2) % 4]
            if r == 1:
                b.lathe([(0.0, 0.2), (0.012, 0.2), (0.013, 0.17), (0.034, 0.14), (0.034, 0.0), (0.0, 0.0)], 12,
                        (xx, vy - 0.405, zz - 0.07), [C["chrome"], C["chrome"], col, col, col, col])
            else:
                b.cyl(0.032, 0.032, 0.12, (xx, vy - 0.405, zz), col, segs=12)
                b.cyl(0.028, 0.028, 0.006, (xx, vy - 0.405, zz + 0.062), C["chrome"], segs=10)
            b.box((0.05, 0.004, 0.022), (xx, vy - 0.404, zz - 0.085), C["label"] if c2 % 2 else C["btn_y"])   # price tag
    b.box((0.16, 0.012, 0.9), (vx + 0.34, vy - 0.382, 1.18), C["vend_d"], bevel=0.006)             # control column
    for r in range(4):
        for c2 in range(2):
            b.box((0.045, 0.012, 0.03), (vx + 0.305 + c2 * 0.065, vy - 0.392, 1.44 - r * 0.07), C["label"], bevel=0.004)
            g.box((0.014, 0.004, 0.008), (vx + 0.305 + c2 * 0.065, vy - 0.4, 1.46 - r * 0.07), C["vend_red"], glow=True)
    b.box((0.1, 0.014, 0.06), (vx + 0.34, vy - 0.39, 1.0), C["tv_body"], bevel=0.004)                # note slot
    b.box((0.012, 0.02, 0.045), (vx + 0.34, vy - 0.4, 0.9), C["tv_body"])                           # coin slot
    b.cyl(0.02, 0.02, 0.012, (vx + 0.34, vy - 0.395, 0.8), C["chrome"], segs=14, rot=(90, 0, 0))    # return knob
    b.box((0.74, 0.02, 0.2), (vx - 0.05, vy - 0.385, 0.34), C["tv_body"], bevel=0.01)               # pick-up flap
    b.box((0.7, 0.012, 0.012), (vx - 0.05, vy - 0.397, 0.43), C["chrome"])
    b.box((0.2, 0.012, 0.05), (vx + 0.34, vy - 0.384, 0.3), C["console_d"], bevel=0.004)
    for sx_ in (-1, 1):
        b.box((0.06, 0.06, 0.04), (vx + sx_ * 0.4, vy - 0.3, 0.02), C["tv_body"])                    # feet
    for k in range(5):
        pass
    b.box((0.4, 0.3, 0.5), (vx + 0.75, vy, 0.25), C["can2"], bevel=0.02)
    b.box((0.42, 0.32, 0.03), (vx + 0.75, vy, 0.51), C["vend_d"], bevel=0.008)
    b.box((0.2, 0.012, 0.08), (vx + 0.75, vy - 0.162, 0.4), C["tv_body"])
    bx, by = 4.4, 12.0
    b.cyl(0.25, 0.28, 0.12, (bx, by, 0.06), C["concrete"], segs=16, mat="Stone")
    b.cyl(0.035, 0.035, 2.2, (bx, by, 1.1), C["bus_pole"], segs=10)
    b.cyl(0.26, 0.26, 0.04, (bx, by - 0.03, 2.15), C["bus_sign"], segs=28, rot=(90, 0, 0))
    b.cyl(0.2, 0.2, 0.01, (bx, by - 0.055, 2.15), C["bus_sign_w"], segs=28, rot=(90, 0, 0))
    b.box((0.36, 0.03, 0.4), (bx, by - 0.02, 1.7), C["bus_sign_w"])
    sx0 = bx + 1.6
    for s in (-1, 1):
        b.box((0.08, 0.08, 2.1), (sx0 + s * 1.0, by - 2.6, 1.05), C["shelter"])
    b.box((2.3, 1.2, 0.06), (sx0, by - 2.9, 2.12), C["shelter"], rot=(6, 0, 0))
    b.box((2.0, 0.05, 1.4), (sx0, by - 3.35, 1.2), C["beam"], mat="Cedar")
    b.box((1.7, 0.35, 0.05), (sx0, by - 3.1, 0.45), C["bench"], mat="Cedar")
    for s in (-1, 1):
        b.box((0.05, 0.3, 0.42), (sx0 + s * 0.75, by - 3.1, 0.21), C["bench"], mat="Cedar")
    kx, ky = 2.6, 9.55
    for wxo in (-0.5, 0.5):
        b.ring(0.32, 0.022, (kx + wxo, ky, 0.34), C["tire"], n=28)
        b.cyl(0.03, 0.03, 0.06, (kx + wxo, ky, 0.34), C["chrome"], segs=10, rot=(90, 0, 0))
        for k in range(6):
            b.cyl(0.003, 0.003, 0.6, (kx + wxo, ky, 0.34), C["chrome"], segs=4, rot=(0, k * 30, 0))
    b.cyl(0.018, 0.018, 0.9, (kx, ky, 0.58), C["bike"], segs=8, rot=(0, 95, 0))
    b.cyl(0.018, 0.018, 0.5, (kx - 0.1, ky, 0.46), C["bike"], segs=8, rot=(0, 25, 0))
    b.cyl(0.018, 0.018, 0.5, (kx + 0.4, ky, 0.5), C["bike"], segs=8, rot=(0, -15, 0))
    b.box((0.2, 0.08, 0.05), (kx - 0.2, ky, 0.78), C["tire"], bevel=0.02)
    b.cyl(0.012, 0.012, 0.42, (kx + 0.45, ky, 0.86), C["chrome"], segs=8, rot=(90, 0, 0))
    b.box((0.22, 0.26, 0.13), (kx + 0.63, ky, 0.74), C["straw_d"], bevel=0.01)
    ux, uy = 3.1, 12.2
    b.cyl(0.13, 0.1, 9.0, (ux, uy, 4.5), C["pole"], segs=14)
    b.box((1.6, 0.12, 0.12), (ux, uy, 8.4), C["pole_d"])
    b.cyl(0.22, 0.22, 0.6, (ux + 0.36, uy, 7.4), C["pole_d"], segs=16)
    for k in range(10):
        b.box((0.18, 0.025, 0.025), (ux, uy, 1.8 + k * 0.5), C["pole_d"], rot=(0, 0, 90 * (k % 2)))
    a = Vector((ux - 0.6, uy, 8.3))
    h_ = Vector((1.9, RD / 2 + 1.0, CEIL + 0.3))
    pts = [a.lerp(h_, t) - Vector((0, 0, math.sin(math.pi * t) * 0.6)) for t in [i / 10 for i in range(11)]]
    b.wire(pts, 0.012, C["wire"])
    make_object("Street_Glow", g, collection="Outside")
    return make_object("Street", b, collection="Outside")


PADDIES = []
RAIL_Y = 48.0
RAIL_Z = 1.6


def build_fields():
    b = B()
    y = 13.3
    while y < 64:
        d = rng.uniform(6, 9)
        x = -70.0
        while x < 70:
            w = rng.uniform(9, 14)
            col = rng.choice((C["paddy"], C["paddy_b"], C["paddy_c"]))
            b.box((w - 0.5, d - 0.5, 0.1), (x + w / 2, y + d / 2, -0.04), jitter(col, 0.05))
            PADDIES.append([round(x + 0.25, 2), round(y + 0.25, 2), round(w - 0.5, 2), round(d - 0.5, 2)])
            b.box((0.5, d - 0.5, 0.16), (x, y + d / 2, 0.0), C["soil"], mat="Soil")
            x += w
        b.box((140, 0.5, 0.16), (0, y, 0.001), C["soil"], mat="Soil")
        y += d
    b.box((400, 160, 0.1), (0, 64 + 80, -0.06), C["paddy_b"])
    # a scarecrow (kakashi) in a near paddy
    sx, sy = -4.2, 22.0
    b.cyl(0.03, 0.03, 1.8, (sx, sy, 0.9), C["bamboo"], segs=8)
    b.cyl(0.025, 0.025, 1.2, (sx, sy, 1.35), C["bamboo"], segs=8, rot=(0, 90, 0))
    b.box((0.5, 0.18, 0.55), (sx, sy, 1.15), C["scare_shirt"], bevel=0.04)
    b.sphere(0.13, (sx, sy, 1.62), C["label"], segs=14, rings=8)
    b.cyl(0.32, 0.3, 0.02, (sx, sy, 1.75), C["straw"], segs=20)
    b.sphere(0.12, (sx, sy, 1.76), C["straw_d"], segs=14, rings=8, scale=(1, 1, 0.6))
    return make_object("Fields", b, collection="Outside")


def build_railway():
    b = B()
    prof = [(-4.2, 0.0), (-1.9, RAIL_Z), (1.9, RAIL_Z), (4.2, 0.0)]
    L = 400
    b.prism([(RAIL_Y + y, z) for y, z in prof], L, 0, C["bank"])
    b.box((L, 3.4, 0.25), (0, RAIL_Y, RAIL_Z + 0.1), C["gravel"], mat="Gravel")
    for s in (-0.72, 0.72):
        b.box((L, 0.08, 0.14), (0, RAIL_Y + s, RAIL_Z + 0.31), C["rail"])
    x = -200.0
    while x < 200:
        b.box((0.22, 2.2, 0.08), (x, RAIL_Y, RAIL_Z + 0.25), C["sleeper"])
        x += 3.2
    poles = list(range(-150, 151, 30))
    py = RAIL_Y - 5.5
    for x in poles:
        b.cyl(0.14, 0.11, 10.0, (x, py, 5.0), C["pole"], segs=8)
        b.box((2.4, 0.12, 0.12), (x, py, 9.3), C["pole_d"])
        for s in (-1, 1):
            b.cyl(0.05, 0.05, 0.18, (x + s * 1.0, py, 9.45), C["shoji"], segs=8)
    for i in range(len(poles) - 1):
        x0, x1 = poles[i], poles[i + 1]
        for s in (-1.0, 1.0):
            pts = [Vector((x0 + (x1 - x0) * t + s, py, 9.5 - 0.9 * math.sin(math.pi * t))) for t in
                   [k / 6 for k in range(7)]]
            b.wire(pts, 0.02, C["wire"], segs=4)
    return make_object("Railway", b, collection="Outside")


def build_train():
    root = bpy.data.objects.new("Train", None)
    coll("Outside").objects.link(root)
    root.location = (0, RAIL_Y, RAIL_Z + 0.35)
    CAR, W, H = 16.0, 2.8, 3.0
    body, win = B(), B()
    for ci, cx in enumerate((-CAR / 2 - 0.3, CAR / 2 + 0.3)):
        z0 = 0.9
        body.box((CAR, W, H), (cx, 0, z0 + H / 2), C["t_body"], bevel=0.18, segs=3)
        body.box((CAR + 0.02, W + 0.02, 0.35), (cx, 0, z0 + 0.75), C["t_band"])
        body.box((CAR - 0.4, W - 0.3, 0.25), (cx, 0, z0 + H + 0.08), C["t_roof"], bevel=0.1, segs=2)
        body.box((CAR - 1.0, W - 0.2, 0.5), (cx, 0, z0 - 0.1), C["t_skirt"])
        for bx in (-CAR / 2 + 2.5, CAR / 2 - 2.5):
            body.box((2.6, W - 0.6, 0.6), (cx + bx, 0, 0.45), C["t_skirt"], bevel=0.05)
            for wx in (-0.8, 0.8):
                for s in (-1, 1):
                    body.cyl(0.42, 0.42, 0.12, (cx + bx + wx, s * (W / 2 - 0.45), 0.42), C["rail"], segs=16,
                             rot=(90, 0, 0))
        body.box((1.2, 0.6, 0.45), (cx + 3, 0, z0 + H + 0.35), C["t_roof"], bevel=0.08)
        for s in (-1, 1):
            yy = s * (W / 2 + 0.015)
            for k in range(6):
                wx = cx - CAR / 2 + 1.6 + k * 2.55
                if k in (1, 4):
                    body.box((1.1, 0.04, 2.0), (wx, yy, z0 + 1.15), C["t_door"])
                    win.box((0.4, 0.06, 0.75), (wx - 0.25, yy, z0 + 1.75), C["t_glow"], glow=True)
                    win.box((0.4, 0.06, 0.75), (wx + 0.25, yy, z0 + 1.75), C["t_glow"], glow=True)
                else:
                    win.box((1.6, 0.05, 0.85), (wx, yy, z0 + 1.75), C["t_glow"], glow=True)
        for e in (-1, 1):
            ex = cx + e * (CAR / 2 + 0.01)
            if (ci == 0 and e == -1) or (ci == 1 and e == 1):
                win.box((0.05, 1.9, 0.9), (ex, 0, z0 + 2.0), C["t_glow"], glow=True)
                for s in (-1, 1):
                    win.box((0.06, 0.25, 0.18), (ex, s * 0.95, z0 + 0.95), C["g_hot"], glow=True)
    bo = make_object("Train_Body", body, collection="Outside", origin=(0, 0, 0))
    wo = make_object("Train_Windows", win, collection="Outside", origin=(0, 0, 0))
    for o in (bo, wo):
        o.parent = root
    return root


def build_farmhouse():
    """A neighbouring farmhouse across the paddies: stone plinth, board-and-plaster walls, an irimoya tile
    roof with a lower veranda roof, engawa with sliding doors, an entrance with a noren, a gate, a white
    storehouse (kura) with namako walls, a laundry pole, firewood, and trees."""
    b = B()
    hx, hy = -9.0, 40.0
    yf = hy - 2.8                                   # the front wall plane (faces the camera)
    b.box((9.4, 6.4, 0.5), (hx, hy, 0.25), C["stone_d"], mat="Stone")
    b.box((8.6, 5.6, 3.0), (hx, hy, 2.0), C["house_wall"], mat="Plaster")
    b.box((8.7, 5.7, 1.0), (hx, hy, 1.0), C["beam_d"], mat="Cedar")             # dark board skirt, shitami-ita
    for k in range(7):
        b.box((0.16, 5.7, 3.0), (hx - 4.2 + k * 1.4, hy, 2.0), C["beam_d"], mat="Cedar")
    b.box((8.8, 5.8, 0.16), (hx, hy, 3.4), C["beam_d"], mat="Cedar")
    b.box((8.8, 5.8, 0.12), (hx, hy, 1.52), C["beam"], mat="Cedar")             # nageshi rail
    # engawa veranda along the front, with posts, a deck, and sliding doors that are open or closed
    b.box((8.8, 1.5, 0.14), (hx, yf - 0.7, 0.62), C["hinoki"] if "hinoki" in C else C["beam"], mat="Hinoki")
    for k in range(7):
        b.box((0.14, 0.14, 2.7), (hx - 4.2 + k * 1.4, yf - 1.35, 1.95), C["beam"], mat="Cedar")
    b.box((8.8, 0.16, 0.18), (hx, yf - 1.35, 3.25), C["beam"], mat="Cedar")
    for k in range(6):
        cx = hx - 3.5 + k * 1.4
        lit = k in (0, 2, 3, 5)
        b.box((1.28, 0.05, 1.7), (cx, yf - 0.02, 2.4), C["shoji"] if lit else C["tv_body"])
        if lit:
            for q in range(1, 4):
                b.box((0.03, 0.06, 1.7), (cx - 0.64 + q * 0.32, yf - 0.04, 2.4), C["beam"], mat="Cedar")
            for q in range(1, 5):
                b.box((1.28, 0.06, 0.03), (cx, yf - 0.04, 1.55 + q * 0.34), C["beam"], mat="Cedar")
    for k in range(5):
        b.box((0.9, 0.07, 1.0), (hx - 4.0 + k * 0.01, yf - 0.02, 2.4), C["beam"]) if False else None
    # entrance porch (genkan) on the right with a noren curtain
    gx = hx + 3.0
    b.box((2.4, 1.0, 2.6), (gx, yf - 0.55, 1.8), C["house_wall"], mat="Plaster")
    b.box((0.12, 0.12, 2.6), (gx - 1.1, yf - 1.1, 1.8), C["beam"], mat="Cedar")
    b.box((0.12, 0.12, 2.6), (gx + 1.1, yf - 1.1, 1.8), C["beam"], mat="Cedar")
    b.box((1.7, 0.1, 1.9), (gx, yf - 1.06, 1.4), C["tv_body"])                      # doorway
    b.box((1.2, 0.04, 0.9), (gx, yf - 1.12, 1.95), C["sk_blue"] if "sk_blue" in C else C["scare_shirt"])  # noren
    b.box((0.35, 0.05, 0.35), (gx, yf - 1.15, 1.95), C["label"])
    b.prism([(yf - 1.7, 3.05), (yf - 0.3, 3.05), (yf - 1.0, 3.8)], 2.9, gx, C["roof"], mat="Roof")
    # roofs: a big irimoya main roof, a lean-to veranda roof, a vented ridge and ornament tiles
    b.prism([(hy - 4.0, 3.45), (hy, 6.2), (hy + 4.0, 3.45)], 10.5, hx, C["roof"], mat="Roof")
    rs = math.degrees(math.atan2(6.2 - 3.45, 4.0))
    for k in range(1, 15):
        t = k / 15
        yy, zz = hy - 4.0 + 4.0 * t, 3.45 + 2.75 * t
        b.box((10.6, 0.09, 0.07), (hx, yy - 0.03, zz + 0.05), C["tile_ridge"], rot=(rs, 0, 0))
    b.box((10.8, 0.4, 0.4), (hx, hy, 6.3), C["tile_ridge"], mat="Roof")
    b.cyl(0.26, 0.26, 10.8, (hx, hy, 6.5), C["tile_ridge"], segs=12, rot=(0, 90, 0), mat="Roof")
    for sd in (-1, 1):
        b.box((0.35, 0.5, 0.55), (hx + sd * 5.35, hy, 6.5), C["tile_ridge"], bevel=0.05)    # onigawara ends
    b.box((2.4, 1.5, 0.9), (hx + 0.5, hy, 6.5), C["house_wall"], mat="Plaster")             # koshiyane vent
    b.prism([(hy - 1.1, 7.0), (hy, 7.7), (hy + 1.1, 7.0)], 2.8, hx + 0.5, C["roof"], mat="Roof")
    b.box((2.2, 0.06, 0.5), (hx + 0.5, hy - 0.77, 6.55), C["tv_body"])
    b.box((9.4, 1.8, 0.1), (hx, yf - 1.0, 3.45), C["roof"], rot=(-14, 0, 0), mat="Roof")      # veranda eaves
    for k in range(10):
        b.box((9.4, 0.05, 0.05), (hx, yf - 1.0 - 0.75 + k * 0.17, 3.45 + 0.42 - k * 0.04), C["tile_ridge"], rot=(-14, 0, 0))
    for k in range(17):
        b.box((0.07, 0.9, 0.12), (hx - 4.4 + k * 0.55, yf - 1.7, 3.3), C["beam"], mat="Cedar")   # rafter ends
    # white kura with namako walls and a double door
    kx, ky = -2.8, 41.0
    kf = ky - 1.6
    b.box((3.4, 3.4, 0.4), (kx, ky, 0.2), C["stone_d"], mat="Stone")
    b.box((3.2, 3.2, 3.6), (kx, ky, 2.2), C["kura"], mat="Plaster")
    b.box((3.24, 3.24, 1.2), (kx, ky, 1.0), C["kura_d"])
    for k in range(-4, 5):
        b.box((1.7, 0.04, 0.05), (kx + k * 0.38, kf - 0.02, 1.0), C["kura"], rot=(0, 45, 0))
        b.box((1.7, 0.04, 0.05), (kx + k * 0.38, kf - 0.02, 1.0), C["kura"], rot=(0, -45, 0))
    b.prism([(ky - 2.2, 3.95), (ky, 5.4), (ky + 2.2, 3.95)], 3.8, kx, C["roof"], mat="Roof")
    b.box((3.9, 0.3, 0.3), (kx, ky, 5.4), C["tile_ridge"], mat="Roof")
    b.box((2.0, 0.08, 2.4), (kx, kf - 0.04, 2.6), C["kura_d"])
    b.box((0.04, 0.1, 2.4), (kx, kf - 0.09, 2.6), C["chrome"])
    b.box((0.8, 0.1, 0.7), (kx, kf - 0.05, 4.1), C["kura_d"])
    b.box((0.64, 0.12, 0.54), (kx, kf - 0.07, 4.1), C["label"])
    # plank gate and a low fence across the front of the plot, a laundry pole, firewood
    for side in (-1, 1):
        b.box((0.26, 0.26, 2.4), (hx - 6.2 + side * 1.3, yf - 4.6, 1.2), C["beam"], mat="Cedar")
    b.box((3.4, 0.5, 0.18), (hx - 6.2, yf - 4.6, 2.5), C["beam"], mat="Cedar")
    b.prism([(yf - 4.9, 2.6), (yf - 4.6, 3.0), (yf - 4.3, 2.6)], 3.8, hx - 6.2, C["roof"], mat="Roof")
    for k in range(18):
        xx = hx - 4.5 + k * 0.72
        if abs(xx - (hx - 6.2)) < 1.8:
            continue
        b.box((0.08, 0.08, 1.0), (xx, yf - 4.6, 0.5), C["beam_d"], mat="Cedar")
    b.box((13.0, 0.06, 0.08), (hx, yf - 4.6, 0.8), C["beam_d"], mat="Cedar")
    b.box((13.0, 0.06, 0.08), (hx, yf - 4.6, 0.45), C["beam_d"], mat="Cedar")
    lx = hx + 4.6
    for sd in (-1, 1):
        b.cyl(0.04, 0.04, 2.6, (lx + sd * 1.6, yf - 2.6, 1.3), C["bamboo"], segs=8)
    b.cyl(0.03, 0.03, 3.2, (lx, yf - 2.6, 2.5), C["bamboo"], segs=8, rot=(0, 90, 0))
    for k, col in enumerate(("label", "scare_shirt", "label", "bus_sign", "label")):
        b.box((0.4, 0.04, 0.7 + (k % 2) * 0.15), (lx - 1.2 + k * 0.6, yf - 2.6, 2.1 - (k % 2) * 0.05), C[col])
    for r in range(3):
        for c2 in range(4):
            b.cyl(0.09, 0.09, 0.55, (hx - 3.6 + c2 * 0.19, yf - 2.1 + r * 0.0, 0.84 + r * 0.14), C["bark"], segs=8, rot=(0, 90, 0))
    for k in range(6):
        p = (hx + rng.uniform(-8, 8), hy + 4.5 + rng.uniform(0, 3), rng.uniform(3, 6))
        b.blob(rng.uniform(2.0, 3.0), p, jitter(rng.choice((C["forest"], C["leaf_d"], C["hedge"])), 0.08), subdiv=2,
               noise=0.2)
    return make_object("Farmhouse", b, collection="Outside")


def ridge(builder, y, x0, x1, step, hmin, hmax, depth, col_top, col_base, seed):
    r = random.Random(seed)
    xs = []
    x = x0
    while x <= x1:
        xs.append(x)
        x += step * r.uniform(0.7, 1.3)
    ph = r.uniform(0, 6)
    hs = []
    for x in xs:
        h = (math.sin(x * 0.013 + ph) * 0.5 + 0.5) * (hmax - hmin) + hmin
        h += math.sin(x * 0.041 + ph * 2) * (hmax - hmin) * 0.18 + r.uniform(-1, 1) * (hmax - hmin) * 0.05
        hs.append(max(h, 2.0))
    rows = 7
    verts, cols, faces = [], [], []
    for x, h in zip(xs, hs):
        for j in range(rows):
            t = j / (rows - 1)
            k = math.sin(t * math.pi)
            verts.append((x, y - depth + 2 * depth * t, h * (k ** 0.8)))
            cols.append(mix(col_base, col_top, k))
    for i in range(len(xs) - 1):
        for j in range(rows - 1):
            a = i * rows + j
            c2 = (i + 1) * rows + j
            faces.append((a, c2, c2 + 1, a + 1))
    builder.raw(verts, faces, cols)
    return xs, hs


def build_hills():
    b = B()
    near = ridge(b, 95, -260, 260, 9, 3, 9, 16, C["hill1"], mix(C["hill1"], C["forest_d"], 0.4), 1)
    ridge(b, 150, -320, 320, 14, 9, 22, 30, C["hill2"], mix(C["hill2"], C["hill1"], 0.4), 2)
    ridge(b, 230, -420, 420, 20, 18, 44, 40, C["hill3"], mix(C["hill3"], C["hill2"], 0.4), 3)
    ridge(b, 330, -520, 520, 28, 30, 72, 50, C["hill4"], mix(C["hill4"], C["hill3"], 0.4), 4)
    make_object("Hills", b, collection="Outside", smooth_angle=70)
    # one cedar; the site instances it at the positions written to trees.json
    t = B()
    t.cyl(0.25, 0.2, 2.0, (0, 0, 1.0), C["bark"], segs=6, mat="Bark")
    for k, (r, z, h) in enumerate(((1.9, 1.6, 3.2), (1.5, 3.4, 2.8), (1.0, 5.0, 2.4), (0.55, 6.4, 1.8))):
        t.cyl(r, 0.05, h, (0, 0, z + h / 2), mix(C["cedar"], C["cedar_l"], k / 3), segs=9)
    make_object("Tree_Cedar", t, collection="Outside", smooth_angle=50)
    return near


def tree_positions(near):
    """Site coordinates [x, y, z, scale] (three.js: Blender y -> -z)."""
    xs, hs = near
    pts = []
    r = random.Random(11)
    for _ in range(520):
        i = r.randrange(len(xs) - 1)
        x = xs[i] + r.uniform(0, xs[i + 1] - xs[i])
        h = hs[i]
        y = 95 + r.uniform(-12, 10)
        dist = abs(y - 95) / 16
        z = max(0.0, h * max(0.0, 1 - dist) ** 1.2) - 0.5
        pts.append([round(x, 2), round(z, 2), round(-y, 2), round(r.uniform(0.8, 1.5), 2)])
    for _ in range(70):
        pts.append([round(r.uniform(8, 60), 2), 0, round(-r.uniform(55, 68), 2), round(r.uniform(0.7, 1.2), 2)])
    for _ in range(40):
        pts.append([round(r.uniform(-60, -16), 2), 0, round(-r.uniform(55, 68), 2), round(r.uniform(0.7, 1.2), 2)])
    return pts


def build_clouds():
    b = B()
    heaps = [(-170, 470, 26, 1.0), (70, 500, 30, 1.25), (260, 450, 24, 0.85), (-360, 400, 20, 0.7),
             (380, 390, 18, 0.6)]
    for hx, hy, base, sc in heaps:
        for wk, dz in ((1.0, 0), (0.85, 22), (0.65, 44), (0.45, 64), (0.28, 80)):
            for _ in range(int(5 + 6 * wk)):
                dx = rng.uniform(-48, 48) * sc * wk
                r = rng.uniform(14, 22) * sc * (0.6 + 0.4 * wk)
                z = base + dz * sc + rng.uniform(-4, 6) * sc
                b.blob(r, (hx + dx, hy + rng.uniform(-14, 14), z), C["cloud"], subdiv=2, scale=(1.15, 1.0, 0.9),
                       noise=0.12, mat="Glow")
    cols = []
    for fi in b.f:
        for vi in fi:
            t = min(max((b.v[vi][2] - 15) / 80, 0), 1)
            cols.append(mix(C["cloud_s"], C["cloud"], t ** 0.7))
    b.col = cols
    return make_object("Clouds", b, collection="Outside", smooth_angle=80)


# ---------------------------------------------------------------- ambient occlusion, baked into the vertex colours
def densify(ob, max_len=0.3):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for _ in range(5):
        long_edges = [e for e in bm.edges if e.calc_length() > max_len]
        if not long_edges:
            break
        bmesh.ops.subdivide_edges(bm, edges=long_edges, cuts=1, use_grid_fill=True)
    bm.to_mesh(ob.data)
    bm.free()


def bake_ao(objs, samples=48, distance=0.7):
    sc = bpy.context.scene
    prev = sc.render.engine
    try:
        sc.render.engine = 'CYCLES'
    except TypeError:
        pass
    sc.cycles.samples = samples
    w = sc.world or bpy.data.worlds.new("World")
    sc.world = w
    w.light_settings.distance = distance
    sc.render.bake.target = 'VERTEX_COLORS'
    for ob in objs:
        me = ob.data
        if "AO" in me.color_attributes:
            me.color_attributes.remove(me.color_attributes["AO"])
        ao = me.color_attributes.new("AO", 'FLOAT_COLOR', 'CORNER')
        me.color_attributes.active_color = ao
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs:
        ob.hide_set(False)
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type='AO')
    for ob in objs:
        me = ob.data
        ao = me.color_attributes["AO"]
        col = me.color_attributes["Col"]
        n = len(col.data)
        a = [0.0] * (n * 4)
        c = [0.0] * (n * 4)
        ao.data.foreach_get("color", a)
        col.data.foreach_get("color", c)
        for i in range(n):
            k = 0.3 + 0.7 * a[i * 4]          # keep some light in the deepest corners
            c[i * 4] *= k ** 0.9                # occlusion turns slightly warm, like bounced light off wood
            c[i * 4 + 1] *= k ** 0.98
            c[i * 4 + 2] *= k ** 1.1
        col.data.foreach_set("color", c)
        me.color_attributes.remove(ao)
        me.color_attributes.active_color = me.color_attributes["Col"]
    try:
        sc.render.engine = prev
    except TypeError:
        pass


# ---------------------------------------------------------------- camera / lights (Blender preview only)
def setup_preview():
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 21
    cam_data.clip_end = 2000
    cam = bpy.data.objects.new("Cam", cam_data)
    coll("Preview").objects.link(cam)
    cam.location = (0.0, -1.6, FLOOR + 0.92)
    cam.rotation_euler = (math.radians(89), 0, 0)
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 1600, 900
    try:
        sc.view_settings.view_transform = "Standard"
    except TypeError:
        pass
    sun = bpy.data.lights.new("Sun", 'SUN')
    sun.energy = 4.5
    sun.color = (1.0, 0.95, 0.85)
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(-40), 0, math.radians(28))
    coll("Preview").objects.link(so)
    w = sc.world or bpy.data.worlds.new("World")
    sc.world = w
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (0.55, 0.72, 0.95, 1)
    bg.inputs[1].default_value = 1.2


TREES = []


def build_all(ao=True):
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)
    PADDIES.clear()
    build_room()
    build_pendant()
    build_engawa()
    build_furin()
    build_sudare()
    build_desk_and_pc()
    build_phone()
    build_package()
    build_tv()
    build_bookshelf()
    build_postbox()
    build_decor()
    build_garden()
    build_sunflowers()
    build_street()
    build_fields()
    build_railway()
    build_train()
    build_farmhouse()
    near = build_hills()
    TREES[:] = tree_positions(near)
    build_clouds()
    if ao:
        for n in ("Room", "Engawa"):
            densify(bpy.data.objects[n], 0.25)
        inside = ["Room", "Engawa", "Decor", "Hot_work", "Hot_games", "Hot_japanese", "Hot_skills", "Hot_apps",
                  "Pendant", "Sudare_Rods"]
        bake_ao([bpy.data.objects[n] for n in inside], samples=64, distance=0.6)
        densify(bpy.data.objects["Garden"], 1.0)
        bake_ao([bpy.data.objects[n] for n in ("Garden", "Foliage", "Street", "Sunflowers", "Hot_contact")], samples=32,
                distance=1.2)
    setup_preview()
    n = sum(len(ob.data.polygons) for ob in bpy.context.scene.objects if ob.type == 'MESH')
    print("ROOM SCENE BUILT:", n, "faces")
    return n


def export_web():
    bpy.ops.object.select_all(action='DESELECT')
    tr = bpy.data.objects.get("Train")
    if tr:
        tr.location.x = 0.0
    for ob in bpy.context.scene.objects:
        if ob.type in ('MESH', 'EMPTY'):
            ob.hide_set(False)
            ob.select_set(True)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    kw = dict(filepath=os.path.join(OUT, "room.glb"), export_format='GLB', export_apply=True,
              export_yup=True, export_animations=False, export_cameras=False, export_lights=False,
              use_selection=True, export_image_format='JPEG')
    if 'export_vertex_color' in props:
        kw['export_vertex_color'] = 'ACTIVE'
    if 'export_all_vertex_colors' in props:
        kw['export_all_vertex_colors'] = False
    if 'export_colors' in props:
        kw['export_colors'] = True
    if 'export_active_vertex_color_when_no_material' in props:
        kw['export_active_vertex_color_when_no_material'] = True
    # the exporter follows Image Texture -> Base Color; route textures straight there for export
    relinked = []
    for m in bpy.data.materials:
        if m.get("tex"):
            nt = m.node_tree
            bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
            it = next(n for n in nt.nodes if n.type == 'TEX_IMAGE')
            old = bsdf.inputs["Base Color"].links[0].from_socket
            nt.links.new(it.outputs["Color"], bsdf.inputs["Base Color"])
            relinked.append((nt, old, bsdf))
    try:
        bpy.ops.export_scene.gltf(**kw)
    finally:
        for nt, old, bsdf in relinked:
            nt.links.new(old, bsdf.inputs["Base Color"])
    site = [[x, -(y + d), w, d] for x, y, w, d in PADDIES]
    pub = os.path.join(HERE, "..", "public", "models")
    os.makedirs(pub, exist_ok=True)
    with open(os.path.join(pub, "paddies.json"), "w") as f:
        json.dump(site, f, separators=(",", ":"))
    with open(os.path.join(pub, "trees.json"), "w") as f:
        json.dump(TREES, f, separators=(",", ":"))
    print("EXPORTED room.glb,", len(site), "paddies,", len(TREES), "trees")


if __name__ == "__main__":
    build_all(ao=not os.environ.get("ROOM_NO_AO"))
    if os.environ.get("ROOM_EXPORT"):
        export_web()
