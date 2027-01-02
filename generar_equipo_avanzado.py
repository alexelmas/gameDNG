"""Equipo de niveles 6–10 y tres familias de armas. Ejecutar desde la raíz."""
import generar_armaduras_inicio as rig
from generar_ceniza import ASSETS, parts, form, plate, bead, save
from math import sin,cos,pi
import subprocess

armor=ASSETS/'armor'
colors={
    'Fenix': ('321b28','77212a','d34921','ffb432','fff89a'),
    'Boreal':('111e37','263864','477bb5','c7f6ff','64ffff'),
    'Onice': ('1d1426','342537','533254','ff4759','ffb187'),
    'Serafin':('272343','54406f','dcd9ed','ffbd52','85edff'),
    'Cosmos':('100e23','291656','5834b6','df8aff','56fcff')
}
begin=rig.begin
slat=rig.slat
def resume(key):
    import generar_ceniza as mesh
    rig.current=key
    mesh.vertices,mesh.colors,mesh.faces=parts[key]

def export(name):
    folder=armor/name
    folder.mkdir(exist_ok=True)
    meshes=dict(parts)
    parts.clear()
    for node,mesh in meshes.items():
        parts[node]=mesh
        save(folder/(node+'.glb'))

def spike(color,x,y,z,w,h,tilt=0):
    form(color,[(y,w,w),(y+h*.36,w*.84,w*.79),(y+h,.002,.002,tilt)],x,z,6)

def halo(color,x,y,z,r,w,n=18,phase=0):
    for k in range(n):
        a=k*2*pi/n+phase
        slat(color,x,y+r*cos(a),z+r*sin(a),w,w,r*pi/n*1.04,a)

for i,(name,palette) in enumerate(colors.items()):
    base,frame,panel,edge,glow=palette
    rig.base,rig.frame,rig.panel,rig.edge,rig.glow=palette
    rig.style=[3,2,1,0,3][i]
    rig.head()
    rig.chest()
    rig.limb('L')
    rig.limb('R')
    rig.utility()
    resume('casco')
    # Coronas, cristales, cuernos, aureola y diadema orbital.
    if i==0:
        for k in range(5):
            spike(panel if k%2 else edge,.06,.269,(k-2)*.032,.031,.18-.038*abs(k-2),-.152)
    elif i==1:
        for k in range(7):
            spike(glow if k%2 else edge,.04,.244,(k-3)*.035,.025,.112+.061*(k%2),-.066)
    elif i==2:
        for sign in [-1,1]:
            slat(edge,-.03,.287,sign*.154,.043,.132,.037,-sign*.58)
            spike(frame,-.03,.34,sign*.195,.046,.142,.075)
            slat(panel,.105,.088,sign*.084,.049,.087,.021,sign*.38)
        spike(glow,.128,.223,0,.023,.099,-.032)
    elif i==3:
        for k in range(24):
            a=k*pi/12
            bead(edge,.18*cos(a),.401,.18*sin(a),.031,.009,.031)
        for sign in [-1,1]:
            for k in range(3): slat(edge if k==1 else panel,.02,.21+.042*k,sign*(.145+.028*k),.028,.077,.016,-sign*.79)
    else:
        halo(edge,-.125,.21,0,.229,.013,16)
        for k in range(8):
            a=k*pi/4
            slat(glow,-.115,.21+.246*cos(a),.246*sin(a),.023,.04,.018,a)
        spike(glow,.105,.244,0,.022,.143,-.081)
    resume('torso')
    for sign in [-1,1]:
        for j in range(3):
            slat(edge if j==0 else panel,.179,.23-j*.047,sign*.084,.013,.012,.087,sign*(.42 if i%2 else -.36))
    if i==4: halo(glow,.201,.38,0,.09,.009,10)
    if i==3: slat(edge,.18,.35,0,.018,.101,.063,.76)
    if i in (0,3,4): slat(glow,.201,.36,0,.014,.054,.032,.76)
    for sign,side in [(-1,'R'),(1,'L')]:
        heavy=side==('L' if i%2 else 'R')
        resume('upperArm'+side)
        for j in range(3 if heavy else 1):
            # Separar las láminas de hielo y dejar la capa exterior por encima de la base.
            depth=.098+.006*(j+1) if name=='Boreal' else .098
            offset=.084 if name=='Boreal' else .07
            slat(panel if j%2==0 else edge,.004,-.032*j,sign*(offset+.023*j),depth,.059,.037,-sign*.46)
            spike(edge if i!=1 else glow,.01,.02-.03*j,sign*(.076+.027*j),.029,.076+.04*j,-.029)
        if heavy: bead(glow,.108,-.038,sign*.078,.017,.035,.033)
        resume('forearm'+side)
        for j in range(2+int(heavy)):
            slat(edge,.074,-.101-j*.05,0,.01,.008,.055,sign*.42)
        resume('thigh'+side)
        slat(panel,.087,-.14,0,.019,.1,.081,sign*.28)
        slat(edge,.109,-.2,0,.012,.015,.079,sign*.28)
        resume('shin'+side)
        slat(edge,.094,-.012,.009,.02,.072,.059,sign*.67)
        slat(glow,.116,-.012,.009,.009,.041,.026,sign*.67)
        for j in range(1+int(heavy)): spike(panel,.04,-.19+j*.07,sign*.065,.028,.135,-.059)
        resume('shoe'+side)
        plate(edge,.154,-.021,0,.035,.021,.066)
        if heavy: spike(glow,-.038,.002,sign*.055,.019,.14,-.043)
    resume('mochila')
    for sign in [-1,1]:
        if i in (0,3):
            for j in range(5):
                slat([panel,edge,panel,glow,panel][j],-.24-j*.019,.478-j*.068,sign*(.386-j*.019),.036,.035,.278-j*.02,sign*(.78-j*.198))
        if i==1:
            for j in range(4): spike(edge if j%2 else panel,-.24,.309,sign*(.126+j*.068),.036,.54-.051*j,-.146)
        if i==2:
            for j in range(4): slat(base if j%2 else frame,-.25,-.022,sign*(.041+j*.067),.035,.492-.044*j,.058,sign*.1)
        if i==4:
            for j in range(3):
                a=.55+j*.48
                slat(edge,-.21,.3+.405*cos(a),sign*.425*sin(a),.029,.129,.04,-sign*.72)
                bead(glow,-.178,.3+.405*cos(a),sign*.425*sin(a),.012,.034,.031)
    resume('arma')
    for sign in [-1,1]:
        plate(edge,.215,-.25,sign*.05,.163,.017,.011)
        plate(glow,.385,-.25,sign*.05,.051,.012,.012)
    export(name)

# Dos piezas independientes por familia y nivel. La empuñadura está a 32 cm del codo.
metals=list(rig.palettes.values())+[('172237','34417b','6972e4','f3d0ff','ff59ba')]+list(colors.values())

def melee(n):
    begin('arma')
    plate(base,.029,-.32,0,.026,.184,.025)
    bead(edge,.029,-.509,0,.045,.048,.045)
    plate(edge,.029,-.191,0,.042,.023,.139)
    y=.24+n*.025
    if n in (2,5,8): # Maza, martillo y hacha doble
        plate(frame,.029,.021,0,.028,.254,.027)
        if n==2:
            bead(panel,.03,.235,0,.084,.129,.114)
            for j in range(6): slat(edge,.03,.232+.119*cos(j*pi/3),.11*sin(j*pi/3),.059,.054,.026,j*pi/3)
        if n==5:
            plate(panel,.03,.227,0,.091,.116,.179)
            for sign in [-1,1]: plate(edge,.03,.227,sign*.181,.1,.122,.024)
        if n==8:
            for sign in [-1,1]:
                for j in range(-2,3):
                    slat(panel,.029,.254+j*.063,sign*(.104+.009*j*j),.032,.041,.097,-sign*j*.28)
                    slat(edge,.029,.254+j*.063,sign*(.2+.009*j*j),.024,.041,.013,-sign*j*.28)
        bead(glow,.124,.24,0,.024,.049,.045)
    elif n in (3,7):
        plate(frame,.029,.04,0,.024,.299,.022)
        for j in ([-1,0,1] if n==7 else [0]):
            slat(edge,.029,.24,j*.048,.021,.022,.069,0)
            spike(glow,.029,.244,j*.096,.031,.29-.087*abs(j))
    else:
        w=.032+.006*n
        form(edge,[(-.182,.021,w),(-.102,.031,w*1.45),(y-.094,.019,w),(y,.003,.002)],.03,0,6)
        form(panel,[(-.169,.031,w*.8),(-.095,.038,w),(y-.109,.028,.018),(y-.025,.002,.002)],.032,0,6)
        plate(glow,.068,.018,0,.006,.174,.008)
        if n==4:
            for j in range(5): slat(edge,.024,-.078+j*.072,.083,.018,.019,.043,.53)
        if n>=6:
            for sign in [-1,1]:
                spike(panel,.029,-.183,sign*.119,.026,.32 if n==9 else .14)
                slat(glow,.03,-.062,sign*.092,.027,.146,.011,sign*.25)
        if n==10: halo(glow,.024,.115,0,.145,.009,12)
    slat(glow,.082,-.19,0,.018,.036,.036,.78)
    begin('brasalete')
    plate(frame,.015,-.197,.07,.056,.082,.038)
    size=.182+n*.009
    if n%3==1:
        # Escudo de cometa con contorno biselado y dos placas de protección.
        for color,scale,z,depth in [(edge,1,.128,.035),(frame,.91,.164,.018),(panel,.81,.184,.012)]:
            profile=[(-1.33,.05),(-.64,.79),(.46,1),(.84,.78),(1,.4)]
            form(color,[(-.205+y*size*scale,w*size*scale,depth) for y,w in profile],.053,z,8,.35)
        for side in [-1,1]:
            plate(edge,.053+side*size*.54,-.17,.202,.012,.092,.009)
            for k in range(1+n//3):
                plate(glow,.053+side*size*.54,-.108-k*.038,.214,.016,.007,.005)
    else:
        form(panel,[(-.27-size,.022,.028),(-.225,size,.036),(-.103,size,.036),(.023,size*(1 if n%3 else .62),.032)],.053,.142,8,.4)
        for sign in [-1,1]:
            plate(edge,.053+sign*size*.9,-.14,.171,.017,.165,.014)
            if n>4:spike(edge,.053+sign*size*.73,0,.14,.028,.143)
    begin('holo')
    # Insignia en relieve con un núcleo de luz vertical.
    form(edge,[(-.367,.005,.008),(-.19,.062,.018),(-.074,.032,.012)],.053,.218,6)
    form(glow,[(-.31,.003,.005),(-.188,.025,.01),(-.103,.011,.005)],.053,.235,6)

def cannon(n):
    begin('arma')
    end=.23+.012*n
    # Construir el tubo en Y y orientar su eje largo a +X.
    form(frame,[(-.276,.084,.084),(-.231,.107,.107),(-.053,.131,.13),(end-.04,.098,.099)],sides=8+n%4)
    for i in range(3+n%4):
        k=-.197+i*.054
        form(panel if i%2 else edge,[(k,.127,.127),(k+.029,.127,.127)],sides=10)
    for j in range(1+n%3):
        count=1+n%3
        off=0 if count==1 else .076
        a=2*pi*j/count
        for k,r,color in [(0,.073 if count>1 else .112,panel),(.021,.057 if count>1 else .083,base),(.027,.036 if count>1 else .056,glow)]:
            form(color,[(end-.127,r,r),(end+k,r,r)],off*cos(a),off*sin(a),8)
    verts=parts['arma'][0]
    verts[:]=[(y,-.322-x,z) for x,y,z in verts]
    for sign in [-1,1]:
        plate(panel,.02,-.322,sign*.117,.134,.048,.024)
        plate(glow,.021,-.322,sign*.144,.108,.012,.006)
    if n>=5:
        for j in range(n-3): plate(edge,-.134+.046*j,-.184,0,.014,.031,.037)
    begin('brasalete')
    plate(frame,0,-.166,.081,.081,.088,.034)
    plate(edge,0,-.166,.119,.117,.092,.013)
    plate(base,0,-.166,.138,.107,.079,.011)
    begin('holo')
    if n%2:
        for j in range(12):
            a=j*pi/6
            bead(glow,.064*sin(a),-.166+.064*cos(a),.156,.007,.007,.003)
        plate(glow,.025,-.166,.163,.034,.006,.004)
        plate(panel,0,-.144,.163,.006,.031,.004)
    else:
        for j in range(7):
            h=.015+.04*abs(sin(j*n*.37))
            plate(glow if j%2 else panel,-.086+.028*j,-.228+h,.16,.009,h,.004)
    if n>=6:
        for sign in [-1,1]:
            plate(panel,sign*.145,-.166,.11,.026,.077,.013)
            for k in range(4):plate(glow,sign*.145,-.216+k*.029,.129,.019,.006,.006)

def staff(n):
    begin('arma')
    plate(frame,.029,-.31,0,.024,.71,.024)
    for j in range(6):
        plate(edge,.029,-.951+j*.223,0,.036,.017,.036)
    spike(panel,.03,.179,0,.065,.229)
    bead(glow,.03,.41,0,.08,.098,.08)
    if n%3!=0: halo(edge,.03,.41,0,.153,.017,6+n)
    if n%3!=1:
        for sign in [-1,1]:
            slat(panel,.03,.325,sign*.082,.028,.116,.026,-sign*.66)
            spike(edge,.03,.39,sign*.147,.032,.16+n*.012)
    for j in range(n):
        a=2*pi*j/n
        slat(glow,.03,.41+.183*cos(a),.183*sin(a),.014,.038,.018,a)
    begin('brasalete')
    plate(edge,0,-.17,.061,.047,.052,.022)
    plate(panel,0,-.17,.089,.036,.037,.016)
    begin('holo')
    radius=.063+.004*n
    bead(glow,0,0,0,radius,radius,radius)
    halo(edge,0,0,0,radius+.022,.009,10+n)
    for j in range(3+n):
        a=2*pi*j/(3+n)
        bead(panel,(radius+.034)*sin(a),.029*sin(2*a),(radius+.034)*cos(a),.017,.017,.017)

for n,(base,frame,panel,edge,glow) in enumerate(metals,1):
    for family,make in [('Vanguardia',melee),('Pulso',cannon),('Astral',staff)]:
        make(n)
        export(f'{family}-{n}')
subprocess.run(['node',str(armor/'build-armor-assets.mjs')],check=True)

