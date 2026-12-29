"""Genera el cuerpo articulado y las piezas intercambiables de Ceniza en metros."""
from pathlib import Path
from math import sin, cos, pi, sqrt
import base64, json, struct, subprocess

ASSETS = Path(__file__).resolve().parent / 'assets'
OUT = ASSETS / 'armor' / 'Ceniza'
ink, cloth, seam, steel, bone, amber, cyan = '141b23','303e49','52606a','627987','c0b9a5','f07932','58eced'
skin, shadow, hair = 'b87553','824936','271d1b'
parts = {}

def part(name):
    global vertices, colors, faces
    vertices, colors, faces = parts[name] = [], [], []

def form(color, rings, x=0, z=0, sides=10, power=1):
    # Secciones horizontales. El eje vertical de cada pieza pasa por su articulación.
    start = len(vertices)
    def curve(v):
        return (1 if v > 0 else -1)*abs(v)**power
    for j,(y,depth,width,*shift) in enumerate(rings):
        for k in range(sides):
            a = 2*pi*(k+.5)/sides
            vertices.append((x+(shift[0] if shift else 0)+depth*curve(cos(a)),y,z+width*curve(sin(a))))
            colors.append(tuple(round(255*(v/255)**2.2) for v in bytes.fromhex(color))+(255,))
            if j:
                i = start + (j-1)*sides + k
                h = start + (j-1)*sides + (k+1)%sides
                faces.extend([(i,i+sides,h),(h,i+sides,h+sides)])
    end = len(vertices)-sides
    for k in range(1,sides-1):
        faces.extend([(start,start+k,start+k+1),(end,end+k+1,end+k)])

def plate(color,x,y,z,d,h,w):
    form(color,[(y-h,d*.8,w*.85),(y-h*.68,d,w),(y+h*.72,d,w),(y+h,d*.82,w*.9)],x,z,8,.45)

def bead(color,x,y,z,d,h,w):
    form(color,[(y+h*sin(a), d*cos(a),w*cos(a)) for a in (-1.48,-.8,0,.8,1.48)],x,z,10)

def save(path):
    raw = bytearray()
    doc = dict(asset={'version':'2.0','generator':'PBE Dungeons'},scene=0,
        scenes=[{'nodes':list(range(len(parts)))}],nodes=[],meshes=[],accessors=[],bufferViews=[],
        materials=[dict(name='Tejido' if path.parent==ASSETS else 'Cerámica',
          pbrMetallicRoughness=dict(metallicFactor=.02 if path.parent==ASSETS else .28,roughnessFactor=.65))])
    def stream(rows,fmt,typ,component,**extra):
        while len(raw)%4: raw.append(0)
        offset=len(raw)
        for row in rows: raw.extend(struct.pack('<'+fmt,*row))
        index=len(doc['bufferViews'])
        doc['bufferViews'].append(dict(buffer=0,byteOffset=offset,byteLength=len(raw)-offset))
        doc['accessors'].append(dict(bufferView=index,count=len(rows),componentType=component,type=typ,**extra))
        return index
    for name,(v,c,f) in parts.items():
        normals=[[0.,0.,0.] for _ in v]
        for face in f:
            a,b,d=[v[i] for i in face]
            u=[b[i]-a[i] for i in range(3)]
            w=[d[i]-a[i] for i in range(3)]
            for i in face:
                for k in range(3):
                    normals[i][k]+=u[k-2]*w[k-1]-u[k-1]*w[k-2]
        normals=[[x/(sqrt(sum(y*y for y in n)) or 1) for x in n] for n in normals]
        attrs=dict(POSITION=stream(v,'3f','VEC3',5126,min=list(map(min,zip(*v))),max=list(map(max,zip(*v)))),
                   NORMAL=stream(normals,'3f','VEC3',5126),COLOR_0=stream(c,'4B','VEC4',5121,normalized=True))
        idx=stream([(i,) for face in f for i in face],'H','SCALAR',5123)
        doc['nodes'].append(dict(name=name,mesh=len(doc['meshes'])))
        doc['meshes'].append(dict(name=name,primitives=[dict(attributes=attrs,indices=idx,material=0)]))
    while len(raw)%4: raw.append(0)
    doc['buffers']=[dict(byteLength=len(raw))]
    metadata=json.dumps(doc,separators=(',',':')).encode()
    metadata+=b' '*(-len(metadata)%4)
    path.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(metadata)+len(raw),len(metadata),b'JSON')+
                     metadata+struct.pack('<I4s',len(raw),b'BIN\0')+raw)
    parts.clear()

def hand():
    bead(ink,.008,-.316,0,.054,.075,.046)
    bead(seam,.041,-.301,.02,.025,.043,.023)

def limbs(armor):
    for side in 'LR':
        sign=1 if side=='L' else -1
        part('upperArm'+side)
        form(ink if armor else 'aebaca',[(-.34,.042,.044),(-.26,.054,.056),(-.165,.069,.063,.01),(-.084,.067,.072),(-.019,.082,.08),(.038,.071,.065),(.071,.037,.033)])
        form(ink,[(-.19,.072,.069),(-.154,.074,.072)],.008)
        if armor:
            form(steel,[(-.14,.093,.086),(-.06,.117,.113),(.041,.111,.108),(.093,.069,.069)],power=.62)
            plate(bone,0,-.025,sign*.095,.077,.071,.025)
            plate(amber,0,-.058,sign*.121,.065,.012,.004)
        part('forearm'+side)
        form(cloth if armor else skin,[(-.285,.038,.04),(-.18,.046,.047),(-.085,.061,.058),(-.013,.058,.054),(.045,.031,.036)])
        form(ink,[(-.279,.048,.049),(-.227,.052,.051)])
        hand()
        if armor:
            form(steel,[(-.227,.056,.057),(-.1,.075,.069),(-.044,.061,.067)],power=.6)
            plate(bone,.058,-.134,0,.02,.083,.043)
        part('thigh'+side)
        form(cloth,[(-.49,.053,.055),(-.4,.069,.065),(-.27,.082,.073,.014),(-.134,.1,.08),(-.04,.094,.079),(.043,.079,.066)])
        plate(steel if armor else seam,0,-.184,sign*.076,.062,.09,.025)
        if armor: plate(bone,.085,-.235,0,.031,.138,.061)
        part('shin'+side)
        form(ink,[(-.36,.044,.048),(-.25,.049,.054),(-.126,.068,.069,-.012),(-.032,.064,.063),(.042,.053,.051)])
        if armor:
            plate(steel,.04,-.172,0,.039,.121,.063)
            plate(bone,.052,-.017,0,.048,.069,.068)
            plate(amber,.082,-.135,0,.006,.013,.041)
        part('shoe'+side)
        plate(ink,.049,-.068,0,.127,.022,.067)
        form(steel if armor else cloth,[(-.054,.124,.067,.05),(-.013,.112,.066,.04),(.031,.068,.06),(.082,.059,.059)],power=.6)
        if armor: plate(bone,.123,-.033,0,.056,.029,.068)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    part('pelvis')
    form(cloth,[(-.108,.074,.118),(-.052,.103,.153),(.038,.095,.142),(.085,.076,.115)])
    plate(ink,0,.059,0,.108,.034,.154)
    plate(steel,.106,.058,0,.014,.025,.043)
    part('neck')
    form(shadow,[(0,.076,.073),(.093,.052,.052),(.135,.073,.065)])
    part('torso')
    form('b1b9bf',[(0,.082,.128),(.112,.097,.144),(.19,.085,.129),(.32,.115,.17,.012),(.405,.119,.198,.01),(.46,.107,.235),(.495,.092,.203),(.544,.073,.08)],sides=14)
    form(ink,[(.489,.105,.116),(.518,.108,.105),(.563,.083,.087)])
    form(seam,[(.1,.006,.008,.095),(.19,.006,.008,.086),(.32,.006,.008,.126),(.405,.006,.008,.127),(.46,.006,.008,.106),(.507,.006,.008,.086)],sides=6)
    plate(ink,.116,.413,-.082,.016,.031,.037)
    plate(amber,.132,.415,-.082,.004,.008,.026)
    part('head')
    form(skin,[(.016,.052,.044,.05),(.05,.085,.073,.029),(.115,.112,.098,.01),(.158,.117,.1),(.21,.115,.099),(.26,.094,.084),(.285,.044,.057)],sides=16,power=.84)
    bead(skin,.118,.125,0,.022,.031,.016)
    plate(shadow,.116,.081,0,.005,.005,.03)
    for side in [-1,1]: bead(skin,0,.128,side*.099,.024,.038,.014)
    part('eyes')
    for side in [-1,1]:
        plate('ead8bf',.114,.148,side*.044,.006,.009,.021)
        plate(ink,.12,.148,side*.043,.005,.009,.009)
        plate(hair,.113,.169,side*.044,.008,.006,.026)
    part('hair')
    form(hair,[(.087,.048,.084,-.066),(.18,.088,.109,-.04),(.213,.126,.111,-.005),(.254,.121,.108),(.291,.091,.093,-.012),(.308,.038,.054,-.032)],sides=14)
    bead(hair,.073,.249,-.024,.065,.045,.075)

    limbs(False)
    base=ASSETS/'survivor.glb'
    save(base)
    (ASSETS/'survivor.js').write_text("const SURVIVOR_BASE64 = '"+base64.b64encode(base.read_bytes()).decode()+"';\n")
    limbs(True)
    part('torso')
    form(ink,[(0,.098,.129),(.16,.107,.151),(.359,.127,.19),(.456,.116,.207),(.52,.094,.099)])
    for i in range(3): plate(steel,.103,.087+.067*i,0,.026,.039,.129+.007*i)
    for sign in [-1,1]:
        plate(bone,.113,.361,sign*.092,.05,.109,.089)
        plate(steel,.105,.46,sign*.095,.03,.047,.045)
        plate(amber,.163,.399,sign*.092,.006,.014,.073)
        plate(steel,0,.463,sign*.138,.127,.046,.051)
    plate(ink,.152,.335,0,.024,.076,.026)
    plate(cyan,.176,.359,0,.006,.023,.013)
    form(steel,[(.469,.119,.124),(.545,.133,.142),(.574,.119,.128)])
    part('casco')
    form(steel,[(.178,.158,.142),(.24,.165,.146),(.299,.128,.122),(.334,.065,.077)],power=.69)
    plate(ink,.121,.15,0,.047,.047,.116)
    plate(cyan,.166,.16,0,.006,.013,.092)
    plate(ink,.128,.079,0,.038,.05,.073)
    form(ink,[(.03,.103,.107),(.079,.139,.112),(.11,.143,.115)],power=.7)
    for i in range(3): plate(steel,.169,.057+.019*i,0,.006,.005,.047)
    part('auriculares')
    for sign in [-1,1]:
        plate(bone,-.012,.142,sign*.117,.061,.083,.029)
        plate(amber,-.01,.149,sign*.147,.033,.044,.008)
    part('brasalete')
    plate(ink,0,-.175,.058,.063,.062,.034)
    part('holo')
    plate(cyan,0,-.171,.096,.046,.044,.006)
    part('arma')
    plate(ink,.029,-.322,0,.047,.09,.037)
    plate(steel,.122,-.25,0,.162,.047,.044)
    plate(bone,.154,-.212,0,.09,.02,.047)
    plate(amber,.292,-.248,0,.015,.036,.031)
    part('mochila')
    plate(ink,-.153,.298,0,.076,.203,.16)
    plate(steel,-.214,.3,0,.051,.156,.116)
    for sign in [-1,1]: plate(amber,-.173,.296,sign*.145,.046,.138,.032)
    part('mochilaLuz')
    for i in range(3): plate(cyan,-.265,.25+.038*i,0,.006,.009,.066)
    part('mochilaAntena')
    plate(ink,-.17,.594,-.128,.01,.173,.01)
    for name, mesh in list(parts.items()):
        parts={name:mesh}
        save(OUT/(name+'.glb'))
    subprocess.run(['node',str(ASSETS/'armor'/'build-armor-assets.mjs')], check=True)
