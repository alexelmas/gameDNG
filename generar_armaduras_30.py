"""Diez órdenes de niveles 12 a 30. Medidas en metros sobre el rig de Survivor."""
import subprocess
from math import pi, cos, sin
import generar_armaduras_inicio as rig
import generar_ceniza as mesh
from generar_ceniza import parts, form, plate, bead, save, ASSETS
from generar_armaduras_inicio import slat

# Diseño, base articulada, tejido, estructura, placas, metal, luz
sets = [
    ('Bastion',1,'241b18','47302e','9d3825','dfa45b','ffdc81'),
    ('Oraculo',3,'161932','364786','6c8cce','dfecff','5cffff'),
    ('Zarza',0,'1a221a','314138','4b7852','bb8a53','caff64'),
    ('Tempestad',2,'102431','174561','0e8ba6','a9e6ed','fff764'),
    ('Mandibula',1,'261d22','5b3a31','993d33','efdcb2','ff722c'),
    ('Vitral',3,'1d1138','422559','b43377','ffbe64','5fffe2'),
    ('Avispa',0,'161619','35323b','d7951f','ffe378','adff21'),
    ('Leviatan',2,'0a1728','173049','225387','24cabc','b0ffef'),
    ('Meridiano',0,'242332','72647b','ede8ce','dc962d','ff651c'),
    ('Umbral',3,'0e0b1c','282245','542589','ba8cfe','ff4293')
]

def select(key):
    rig.current=key
    mesh.vertices,mesh.colors,mesh.faces=parts[key]

def fang(c,x,y,z,r,h,lean=0):
    form(c,[(y,r,r),(y+h*.44,r*.81,r*.72,lean*.27),(y+h,.001,.001,lean)],x,z,5)

def ring(c,x,y,z,r,w,n):
    for i in range(n):
        a=i*2*pi/n
        slat(c,x,y+r*cos(a),z+r*sin(a),w,w,r*pi/n*1.04,a)

def crest(i):
    select('casco')
    if i==0:  # almenas
        for k in range(-2,3):
            plate(edge,.054,.302,k*.05,.04,.065 if k%2==0 else .029,.024)
    elif i==1:  # ojo suspendido
        ring(edge,-.035,.406,0,.111,.014,12)
        bead(glow,0,.406,0,.05,.041,.086)
        bead(base,.05,.406,0,.008,.034,.013)
    elif i==2:  # astas ramificadas
        for s in [-1,1]:
            slat(frame,-.02,.338,.163*s,.025,.153,.019,-s*.45)
            for j in range(2+(s>0)):
                fang(edge,-.02,.285+j*.059,s*(.125+j*.024),.028,.108,-.06)
    elif i==3:  # rayos partidos
        for s in [-1,1]:
            for j in range(4):
                slat(glow,.03,.215+j*.061,s*(.125+j*.022),.022,.048,.019,s*(.44 if j%2 else -.91))
    elif i==4:
        for k in range(-3,4):
            fang(edge,.16,.025,.033*k,.018,.048+abs(k)*.021,.014)
        for s in [-1,1]:
            fang(edge,-.035,.211,s*.116,.065,.206,-.172)
    elif i==5:
        for k in range(-3,4):
            slat(edge,-.116,.312,.085*k,.022,.189-abs(k)*.022,.046,-.22*k)
            slat(glow if k%2 else panel,-.09,.316,.085*k,.008,.159-abs(k)*.022,.031,-.22*k)
    elif i==6:
        for s in [-1,1]:
            slat(base,.076,.352,s*.117,.012,.128,.014,-s*.49)
            bead(glow,.076,.467,s*.18,.023,.03,.023)
            bead(panel,.142,.15,s*.069,.043,.057,.056)
    elif i==7:
        for k in range(6):
            fang(edge if k%2 else panel,.106-k*.055,.258,0,.04,.204-.018*k,-.102)
        for s in [-1,1]:
            for j in range(3): slat(edge,-.032,.132+j*.04,s*.153,.073,.009,.06,-s*.48)
    elif i==8:
        ring(edge,-.167,.233,0,.26,.015,24)
        for j in range(9):
            a=(j-4)*pi/8
            slat(glow,-.167,.233+.319*cos(a),.319*sin(a),.017,.048 if j%2 else .088,.014,a)
    else:
        for s in [-1,1]:
            slat(edge,.01,.34,s*.148,.036,.178,.032,s*.32)
            slat(panel,.01,.54,s*.139,.024,.074,.024,-s*.76)
        ring(glow,.036,.423,0,.074,.012,4)
        bead(base,.036,.423,0,.043,.049,.049)

for i,(name,style,base,frame,panel,edge,glow) in enumerate(sets):
    rig.style=style
    rig.base,rig.frame,rig.panel,rig.edge,rig.glow=base,frame,panel,edge,glow
    rig.head()
    rig.chest()
    rig.limb('L')
    rig.limb('R')
    rig.utility()
    crest(i)
    select('torso')
    ring(edge,.166,.358,0,.068,.012,4+i%5)
    bead(glow,.181,.358,0,.017,.038,.029)
    for side,s in [('L',1),('R',-1)]:
        heavy=(s==1)==(i%2==0)
        select('upperArm'+side)
        for k in range((2+i%3) if heavy else 1):
            slat(edge if not k else panel,0,.025-k*.034,s*(.087+.015*k),.097,.025,.05,-s*.45)
            if i in (2,4,7,9): fang(edge,0,.045-k*.019,s*(.09+.029*k),.032,.134-k*.013,-.046)
        select('forearm'+side)
        for j in range(1+int(heavy)):
            slat(glow,.075,-.108-.053*j,0,.008,.009,.039,s*.39)
        select('shin'+side)
        slat(edge,.099,-.047,0,.014,.064,.042,s*(.3+.05*i))
        if heavy:
            select('shoe'+side)
            plate(glow,.165,-.024,0,.025,.009,.043)
        select('mochila')
        if i in (1,5,6,8,9):
            for k in range(3):
                slat(edge if k==0 else panel,-.22-(.009*k if name=="Avispa" else 0),.35-k*.053,s*(.24+.02*k),.021,.23-.027*k,.036,-s*(.49+i*.045))
        else:
            fang(edge,-.175,.394,s*.122,.057,.151+i*.012,-.05)
    select('brasalete')
    ring(edge,.035,-.163,.109,.087,.012,4+i%6)
    select('arma')
    reach=[.27,.32,.35,.41][style]
    if i in (0,4,7):
        plate(panel,reach,-.249,0,.07,.061,.13)
        for s in [-1,1]: plate(edge,reach,-.25,s*.134,.08,.071,.018)
    elif i in (2,3,6):
        for s in [-1,1]: plate(edge,reach+.073,-.251,s*.036,.135,.014,.013)
    else:
        ring(edge,reach+.018,-.251,0,.092,.014,5+i%4)
        bead(glow,reach+.043,-.251,0,.059,.044,.044)
    dest=ASSETS/'armor'/name
    dest.mkdir(exist_ok=True)
    meshes=dict(parts)
    parts.clear()
    for node,data in meshes.items():
        parts[node]=data
        save(dest/(node+'.glb'))
# Dotación de ingreso. Casco estanco, visera ahumada y placas sin insignias.
rig.base,rig.frame,rig.panel,rig.edge,rig.glow='151e27','455264','d8dfdd','9baaae','84e4ea'
rig.style=0
rig.limb('L')
rig.limb('R')
rig.utility()
rig.begin('casco')
form('d8dfdd',[(.004,.081,.081),(.052,.127,.112),(.172,.142,.124),(.246,.135,.122),(.301,.089,.093),(.317,.049,.053)],power=.72)
form('16222d',[(.102,.144,.128),(.162,.157,.129),(.202,.146,.129)],power=.62)
plate('84e4ea',.158,.169,0,.004,.006,.068)
plate('455264',.126,.06,0,.01,.012,.039)
rig.begin('auriculares')
for sign in [-1,1]: plate('9baaae',-.018,.146,.125*sign,.03,.048,.011)
rig.begin('torso')
form('15202b',[(0,.105,.151),(.36,.128,.18),(.479,.119,.18),(.52,.093,.091),(.648,.085,.08)])
form('d8dfdd',[(.182,.121,.155),(.355,.147,.19),(.456,.136,.217),(.515,.096,.12)],power=.68)
plate('9baaae',.138,.32,0,.012,.012,.112)
for k in range(2):plate('9baaae',.103,.087+.051*k,0,.014,.021,.107)
rig.begin('pelvis')
form('15202b',[(-.116,.08,.12),(-.044,.11,.158),(.086,.104,.152)])
plate('d8dfdd',0,.04,0,.116,.032,.165)
plate('455264',.115,.04,0,.013,.024,.039)
dest=ASSETS/'armor'/'Recluta'
dest.mkdir(exist_ok=True)
meshes=dict(parts)
parts.clear()
for node,data in meshes.items():
    parts[node]=data
    save(dest/(node+'.glb'))

subprocess.run(['node',str(ASSETS/'armor'/'build-armor-assets.mjs')],check=True)
