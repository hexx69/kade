"""Closed, low-detail parked sedan body and wheels."""
import bmesh
from convert import game
from shapes import box, mesh, tube

# Longitudinal sections follow the source silhouette at the bumpers, deck,
# windshields and roof. The bottom closes the silhouette between the wheels.
SECTIONS = (
    (-2.70,.84,.47,.93,.61,.79,.68),
    (-2.57,.90,.40,.96,.67,.82,.74),
    (-1.88,.91,.35,.96,.71,.85,.77),
    (-.75,.92,.25,.96,.82,.83,.88),
    (-.38,.92,.25,.96,.84,.73,1.13),
    (-.07,.92,.25,.96,.84,.69,1.40),
    (.62,.92,.25,.96,.84,.69,1.41),
    (.92,.92,.25,.96,.84,.73,1.30),
    (1.34,.91,.26,.95,.82,.80,.92),
    (2.39,.91,.38,.96,.73,.82,.81),
    (2.69,.85,.43,.92,.68,.80,.75),
)


def make(paint, trim, wheels, paint_uv):
    points = []
    for z, sill, bottom, flank, belt, crown, top in SECTIONS:
        points.extend((x,y,z) for x,y in (
            (-sill,bottom), (-flank,bottom+.07), (-flank,belt-.025),
            (-.95*flank,belt), (-crown,top), (crown,top),
            (.95*flank,belt), (flank,belt-.025), (flank,bottom+.07), (sill,bottom),
        ))
    n = 10
    faces = [(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j)
             for i in range(len(SECTIONS)-1) for j in range(n)]
    faces.extend((tuple(range(n)),tuple(reversed(range(len(points)-n,len(points))))))
    shell = mesh(points,faces,paint,False,uv=[paint_uv(p) for p in points])
    shell.data.materials.append(trim)
    tint = shell.vertex_groups.new(name='KADE_TINT')
    tint.add(list(range(len(points))),1,'REPLACE')
    for face in shell.data.polygons:
        i,j = divmod(face.index,n)
        if (j in (3,5) and 3 <= i <= 7) or (j==4 and i in (3,4,6,7)):
            face.material_index = 1
            for loop in face.loop_indices:
                shell.data.uv_layers.active.data[loop].uv = (791/1024,557/1024)
    edit = bmesh.new()
    edit.from_mesh(shell.data)
    bmesh.ops.recalc_face_normals(edit,faces=list(edit.faces))
    assert all(edge.is_manifold for edge in edit.edges)
    edit.to_mesh(shell.data)
    edit.free()

    def swatch(obj, x, y):
        for loop in obj.data.uv_layers.active.data:
            loop.uv=(x/1024,y/1024)
        for mod in list(obj.modifiers):
            obj.modifiers.remove(mod)
        return obj

    result = [shell]
    for wheel in wheels:
        bounds = [game(wheel.matrix_world@vertex.co) for vertex in wheel.data.vertices]
        lo,hi = ([fn(v[i] for v in bounds) for i in range(3)] for fn in (min,max))
        x,y,z = [(a+b)*.5 for a,b in zip(lo,hi)]
        result.append(swatch(tube((lo[0],y,z),(hi[0],y,z),(hi[1]-lo[1])*.5,trim,sides=14),791,557))
        outside = lo[0] if x<0 else hi[0]
        # The outer hub is inside the tyre tread's radius.
        result.append(swatch(tube((outside-.004,y,z),(outside+.004,y,z),.16,trim,sides=6),851,557))
    for x in (-.68,.68):
        result.append(swatch(box((x,.62,-2.70),(.33,.15,.034),trim,0),851,557))
    return result
