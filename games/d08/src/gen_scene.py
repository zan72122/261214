# Angelo (Blender 5.3 fork) headless scene generation for a kids' 3D sandbox game.
# Builds a seaside lighthouse cove diorama: lighthouse (lamp + beam), dock,
# boats, buoys, shells, starfish, clouds, rocks. Exports GLB with named objects
# so the Three.js side can animate Lamp / LightBeam / Boat_* / Buoy_* etc.
import bpy, bmesh, math, os, random, time
from mathutils import Matrix, Vector

t0 = time.time()
random.seed(42)

OUT_DIR = os.path.expanduser("~/workspace/daily-game/x-workflow/runs/261214-daily/assets3d/d08")
GLB_PATH = os.path.join(OUT_DIR, "scene.glb")

bpy.ops.wm.read_factory_settings(use_empty=True)

# ---------- materials ----------
def _srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def make_mat(name, color, roughness=0.85, metallic=0.0, emission=None, emission_strength=0.0):
    # `color` is given as sRGB (as a human picks it); bpy expects linear values,
    # otherwise the GLB -> three.js render comes out washed out.
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    lin = tuple(_srgb_to_lin(c) for c in color)
    bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None:
        elin = tuple(_srgb_to_lin(c) for c in emission)
        for key in ("Emission Color", "Emission"):
            if key in bsdf.inputs:
                bsdf.inputs[key].default_value = (*elin, 1.0)
                break
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return m

MAT = {
    "grass":  make_mat("Grass",  (0.36, 0.72, 0.30)),
    "dirt":   make_mat("Dirt",   (0.45, 0.32, 0.20)),
    "path":   make_mat("Path",   (0.92, 0.84, 0.64)),
    "cream":  make_mat("HouseWall", (0.98, 0.93, 0.80)),
    "roof":   make_mat("Roof",   (0.85, 0.30, 0.25)),
    "stone":  make_mat("Stone",  (0.55, 0.52, 0.50)),
    "window": make_mat("WindowGlow", (1.0, 0.85, 0.45), emission=(1.0, 0.75, 0.30), emission_strength=1.2),
    "door":   make_mat("DoorWood", (0.55, 0.32, 0.16)),
    "bark":   make_mat("Bark",   (0.42, 0.28, 0.16)),
    "leaf":   make_mat("Leaf",   (0.22, 0.62, 0.25)),
    "leaf2":  make_mat("LeafLight", (0.35, 0.75, 0.30)),
    "apple":  make_mat("Mikan",  (1.0, 0.55, 0.08), roughness=0.35),
    "wood":   make_mat("ChestWood", (0.50, 0.30, 0.14)),
    "wood2":  make_mat("ChestWoodDark", (0.36, 0.20, 0.09)),
    "gold":   make_mat("Gold",   (1.0, 0.78, 0.25), roughness=0.3, metallic=0.85),
    "white":  make_mat("FenceWhite", (0.96, 0.96, 0.94)),
    "cloud":  make_mat("Cloud",  (1.0, 1.0, 1.0), roughness=1.0),
    "stem":   make_mat("Stem",   (0.25, 0.60, 0.25)),
    "center": make_mat("FlowerCenter", (1.0, 0.80, 0.20)),
    "petal_pink":   make_mat("PetalPink",   (1.0, 0.55, 0.75)),
    "petal_white":  make_mat("PetalWhite",  (1.0, 0.98, 0.95)),
    "petal_orange": make_mat("PetalOrange", (1.0, 0.60, 0.25)),
    "petal_purple": make_mat("PetalPurple", (0.70, 0.50, 1.0)),
    "rock":   make_mat("Rock",   (0.60, 0.60, 0.62)),
    "ruby":    make_mat("Ruby",    (1.0, 0.10, 0.25), roughness=0.2, emission=(1.0, 0.05, 0.15), emission_strength=0.7),
    "emerald": make_mat("Emerald", (0.10, 0.95, 0.40), roughness=0.2, emission=(0.05, 0.8, 0.25), emission_strength=0.7),
    "sapphire":make_mat("Sapphire",(0.20, 0.40, 1.0),  roughness=0.2, emission=(0.10, 0.25, 1.0), emission_strength=0.7),
    "sand":   make_mat("Sand",   (0.96, 0.87, 0.62)),
    "sea":    make_mat("Sea",    (0.15, 0.55, 0.85), roughness=0.35),
    "sea2":   make_mat("SeaLight",(0.35, 0.75, 0.95), roughness=0.35),
    "red":    make_mat("LighthouseRed", (0.90, 0.25, 0.22)),
    "lamp":   make_mat("LampGlow", (1.0, 0.90, 0.45), emission=(1.0, 0.80, 0.30), emission_strength=1.6),
    "beam":   make_mat("BeamGlow", (1.0, 0.92, 0.55), emission=(1.0, 0.85, 0.35), emission_strength=0.9),
    "sail":   make_mat("SailWhite", (0.99, 0.97, 0.92)),
    "shellpink": make_mat("ShellPink", (1.0, 0.70, 0.75), roughness=0.4),
    "starfish":  make_mat("StarfishOrange", (1.0, 0.55, 0.20), roughness=0.6),
    "pink":   make_mat("CabinPink", (1.0, 0.45, 0.65), roughness=0.5),
    "blue":   make_mat("CabinBlue", (0.30, 0.60, 1.0), roughness=0.5),
    "purple": make_mat("CabinPurple", (0.65, 0.45, 1.0), roughness=0.5),
    "teal":   make_mat("CabinTeal", (0.20, 0.80, 0.75), roughness=0.5),
}

# ---------- bmesh builder ----------
def T(x, y, z):
    return Matrix.Translation((x, y, z))

def S(sx, sy, sz):
    return Matrix.Diagonal((sx, sy, sz, 1.0))

def RZ(deg):
    return Matrix.Rotation(math.radians(deg), 4, 'Z')

def RX(deg):
    return Matrix.Rotation(math.radians(deg), 4, 'X')

def build(name, parts, mats, location=(0, 0, 0), rotation_z=0.0, scale=1.0):
    """parts: list of (kind_tuple, matrix, material_index). Origin = object origin."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    for kind, matrix, mi in parts:
        k = kind[0]
        if k == 'cube':
            ret = bmesh.ops.create_cube(bm, size=kind[1], matrix=matrix)
        elif k == 'cone':
            ret = bmesh.ops.create_cone(bm, cap_ends=True, segments=kind[1], radius1=kind[2],
                                        radius2=kind[3], depth=kind[4], matrix=matrix)
        elif k == 'ico':
            ret = bmesh.ops.create_icosphere(bm, subdivisions=kind[1], radius=kind[2], matrix=matrix)
        elif k == 'uvsphere':
            ret = bmesh.ops.create_uvsphere(bm, segments=kind[1], ring_count=kind[2], radius=kind[3], matrix=matrix)
        else:
            raise ValueError(k)
        # NOTE: bm.faces ordering is NOT append-only; slicing [before:] mis-assigns
        # materials. Use the verts returned by the op and walk their link_faces.
        new_faces = set()
        for v in ret['verts']:
            new_faces.update(v.link_faces)
        for f in new_faces:
            f.material_index = mi
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)
    obj.location = location
    if rotation_z:
        obj.rotation_euler = (0, 0, rotation_z)
    if scale != 1.0:
        obj.scale = (scale, scale, scale)
    return obj



def RY(deg):
    return Matrix.Rotation(math.radians(deg), 4, 'Y')
# ---------- ground disc (top = grass, side = dirt) ----------
gmesh = bpy.data.meshes.new("Ground")
ground = bpy.data.objects.new("Ground", gmesh)
bpy.context.collection.objects.link(ground)
bm = bmesh.new()
bmesh.ops.create_cone(bm, cap_ends=True, segments=48, radius1=9.0, radius2=9.0, depth=0.6,
                      matrix=T(0, 0, -0.3))
for f in bm.faces:
    f.material_index = 1 if f.normal.z > 0.9 else 0
bm.to_mesh(gmesh)
bm.free()
gmesh.materials.append(MAT["dirt"])
gmesh.materials.append(MAT["grass"])

# ---------- path (cross strips) ----------
build("Path", [
    (('cube', 1.0), T(0, 0, 0) @ S(16.0, 1.4, 0.06), 0),
    (('cube', 1.0), T(0, 0, 0) @ S(1.4, 12.0, 0.06), 0),
], [MAT["path"]], location=(0, -0.5, 0.03))

# ---------- ferris wheel (back centre) ----------
HX, HY = -2.6, 3.4   # hub ground position; hub height 3.1
build("WheelSupport", [
    (('cone', 8, 0.14, 0.10, 3.3), T(-0.9, 0, 1.55) @ RY(16), 0),
    (('cone', 8, 0.14, 0.10, 3.3), T(0.9, 0, 1.55) @ RY(-16), 0),
    (('cube', 1.0), T(0, 0, 0.18) @ S(2.6, 0.7, 0.36), 1),
], [MAT["stone"], MAT["wood"]], location=(HX, HY, 0))
# Wheel: origin = hub, so JS rotates this node around Y to spin the wheel.
wheel_parts = []
R = 2.3
for k in range(8):
    a = math.radians(k * 45)
    wheel_parts.append((('cube', 1.0), T(0, 0, 0) @ RY(-k * 45) @ S(4.4, 0.10, 0.10), 0))
    wheel_parts.append((('cube', 1.0), T(math.cos(a) * R, 0, math.sin(a) * R) @ RY(-k * 45) @ S(0.55, 0.16, 0.55), 1))
wheel_parts.append((('ico', 2, 0.34), T(0, 0, 0), 2))
build("Wheel", wheel_parts, [MAT["white"], MAT["gold"], MAT["red"]], location=(HX, HY, 3.1))
# Cabins: separate nodes on the rim; JS orbits them around the hub (HX, HY, 3.1 in
# three.js coords after Y-up conversion) keeping them upright.
CAB_MATS = ["pink", "gold", "blue", "apple", "purple", "teal"]
for i in range(6):
    a = math.radians(i * 60)
    build(f"Cabin_{i+1}", [
        (('cube', 1.0), T(0, 0, -0.28) @ S(0.62, 0.5, 0.55), 0),
        (('cone', 4, 0.48, 0.02, 0.34), T(0, 0, 0.16) @ RZ(45), 1),
        (('cube', 1.0), T(0, 0, 0.02) @ S(0.08, 0.08, 0.30), 2),
    ], [MAT[CAB_MATS[i]], MAT["white"], MAT["stone"]],
        location=(HX + math.cos(a) * R, HY, 3.1 + math.sin(a) * R))

# ---------- carousel (front right) ----------
CX, CY = 3.6, -1.4
build("CarouselBase", [
    (('cone', 24, 1.9, 1.9, 0.28), T(0, 0, 0.14), 0),
    (('cone', 10, 0.16, 0.12, 2.0), T(0, 0, 1.1), 1),
    (('cone', 20, 2.15, 0.10, 1.0), T(0, 0, 2.55), 2),
    (('ico', 2, 0.22), T(0, 0, 3.2), 3),
], [MAT["wood"], MAT["gold"], MAT["red"], MAT["gold"]], location=(CX, CY, 0))
for i in range(4):
    a = math.radians(i * 90 + 20)
    hx, hy = CX + math.cos(a) * 1.25, CY + math.sin(a) * 1.25
    build(f"Horse_{i+1}", [
        (('cube', 1.0), T(0, 0, 0) @ S(0.62, 0.30, 0.36), 0),
        (('cube', 1.0), T(0.34, 0, 0.22) @ S(0.24, 0.20, 0.30), 0),
        (('cone', 6, 0.05, 0.03, 1.5), T(-0.05, 0, 0.55), 1),
    ], [MAT["white"] if i % 2 == 0 else MAT["shellpink"], MAT["gold"]], location=(hx, hy, 0.95), rotation_z=math.degrees(-a) + 90)

# ---------- tent (back right) ----------
build("Tent", [
    (('cone', 16, 1.5, 1.5, 1.3), T(0, 0, 0.65), 0),
    (('cone', 16, 1.65, 0.15, 1.0), T(0, 0, 1.8), 1),
    (('cone', 6, 0.04, 0.02, 0.7), T(0, 0, 2.6), 2),
    (('cube', 1.0), T(0.28, 0, 2.95) @ S(0.55, 0.05, 0.3), 3),
], [MAT["cream"], MAT["red"], MAT["bark"], MAT["red"]], location=(4.6, 3.2, 0))

# ---------- balloons (back left, floating) ----------
for i, (pos, mat) in enumerate([((-6.0, 2.6, 4.6), "pink"), ((-5.2, 0.8, 5.4), "blue"), ((-6.6, -0.6, 4.0), "gold")], 1):
    build(f"Balloon_{i}", [
        (('ico', 2, 0.55), T(0, 0, 0.35) @ S(1, 1, 1.15), 0),
        (('cube', 1.0), T(0, 0, -0.55) @ S(0.34, 0.34, 0.28), 1),
    ], [MAT[mat], MAT["wood"]], location=pos)

# ---------- trees ----------
for i, (pos, sc) in enumerate([((-5.6, 4.6, 0), 1.1), ((6.2, 0.8, 0), 0.95), ((-1.2, 5.2, 0), 0.85)], 1):
    build(f"Tree_{i}", [
        (('cone', 10, 0.16, 0.10, 0.9), T(0, 0, 0.45), 0),
        (('ico', 2, 0.95), T(0, 0, 1.6) @ S(1, 1, 0.9), 1),
        (('ico', 1, 0.16), T(0.5, 0.3, 1.5), 2),
        (('ico', 1, 0.16), T(-0.45, -0.2, 1.85), 2),
    ], [MAT["bark"], MAT["leaf"], MAT["apple"]], location=pos, scale=sc)

# ---------- flowers ----------
FLOWER_MATS = ["petal_pink", "petal_white", "petal_orange", "petal_purple"]
flower_spots = [(-4.4, -3.4), (-1.8, -4.6), (0.8, -3.8), (5.8, -3.6), (6.4, -1.8), (-5.8, -2.2), (1.8, 1.8), (-4.0, 0.6)]
for i, (x, y) in enumerate(flower_spots, 1):
    build(f"Flower_{i}", [
        (('cone', 6, 0.05, 0.02, 0.55), T(0, 0, 0.27), 0),
        (('ico', 1, 0.20), T(0, 0, 0.62) @ S(1, 1, 0.6), 1),
        (('ico', 1, 0.09), T(0, 0, 0.70), 2),
    ], [MAT["stem"], MAT[FLOWER_MATS[i % 4]], MAT["center"]], location=(x, y, 0))

# ---------- clouds ----------
for i, (pos, sc) in enumerate([((-3.8, 4.8, 6.2), 1.2), ((3.8, 5.2, 6.8), 1.4), ((0.8, -3.0, 6.4), 1.0)], 1):
    build(f"Cloud_{i}", [
        (('ico', 1, 0.62), T(0, 0, 0) @ S(1.25, 0.9, 0.55), 0),
        (('ico', 1, 0.48), T(0.55, 0.08, 0.06) @ S(1.2, 0.9, 0.55), 0),
        (('ico', 1, 0.44), T(-0.55, -0.05, 0.03) @ S(1.2, 0.9, 0.55), 0),
    ], [MAT["cloud"]], location=pos, scale=sc)

# ---------- export ----------
os.makedirs(OUT_DIR, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=GLB_PATH, export_format='GLB', export_yup=True, export_apply=False)
size = os.path.getsize(GLB_PATH)
n_obj = len(bpy.data.objects)
print(f"GEN_DONE objects={n_obj} glb_bytes={size} elapsed={time.time() - t0:.2f}s -> {GLB_PATH}")
