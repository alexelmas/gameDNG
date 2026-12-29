'''Cuatro sets originales en metros. Mismo rig y pivotes que Ceniza.'''
from generar_ceniza import ASSETS, parts, part, form, plate, bead, save
from math import cos, sin
import subprocess

# Tela, estructura, panel, ribete, luz
palettes = {
    'Junco':   ('172e2d','305446','64936a','d7b981','afff87'),
    'Cobre':   ('252332','493d44','bc633a','ffc26b','65f9ee'),
    'Marea':   ('101c37','214572','398baf','bde5e9','50ffeb'),
    'Eclipse': ('161526','383053','71549b','f1bc69','f896ff')
}

def slat(color,x,y,z,d,h,w,angle):
    # Placa inclinada en el plano frontal YZ.
    verts=parts[current][0]
    start=len(verts)
    plate(color,x,y,z,d,h,w)
    for i in range(start,len(verts)):
        a,b,c=verts[i]
        verts[i]=(a,y+(b-y)*cos(angle)-(c-z)*sin(angle),z+(b-y)*sin(angle)+(c-z)*cos(angle))

def begin(name):
    global current
    current=name
    part(name)

def head():
    begin('casco')
    form(panel,[(.187,.145,.119),(.226,.142,.122),(.284,.108,.103),(.316,.051,.06)],sides=12,power=.74)
    plate(base,.129,.148,0,.021,.046,.098)
    if style==0: # Capucha y visor de explorador
        plate(edge,.106,.199,0,.068,.009,.108)
        slat(glow,.151,.155,0,.004,.01,.08,-.08)
        form(frame,[(.046,.096,.09),(.097,.142,.108),(.128,.153,.104)],power=.78)
    elif style==1: # Máscara de soldador
        for sign in (-1,1):
            bead(edge,.14,.155,.05*sign,.022,.035,.035)
            bead(glow,.155,.155,.05*sign,.015,.025,.025)
        plate(frame,.119,.079,0,.036,.041,.074)
        for k in range(4): plate(edge,.157,.055+k*.015,0,.004,.004,.047)
    elif style==2: # Visera de buceo y quilla
        bead(frame,.122,.152,0,.04,.071,.109)
        bead(glow,.136,.157,0,.032,.048,.098)
        plate(edge,-.016,.292,0,.101,.029,.012)
        for s in [-1,1]: slat(edge,.129,.088,s*.066,.029,.014,.043,s*.6)
    else: # Corona partida y visor en V
        for s in [-1,1]:
            slat(glow,.153,.148,s*.044,.005,.009,.052,s*.34)
            slat(edge,.105,.229,s*.046,.032,.014,.067,s*.73)
            slat(panel,.119,.074,s*.061,.023,.049,.024,s*.47)
        plate(edge,.146,.097,0,.018,.036,.011)
    begin('auriculares')
    for s in [-1,1]:
        plate(frame,0,.139,s*.113,.047,.064,.018)
        if s==1: bead(edge,.005,.143,.133,.032,.035,.008)
        else: plate(glow,0,.138,-.134,.009,.038,.003)

def chest():
    begin('torso')
    form(base,[(0,.097,.134),(.16,.105,.153),(.36,.127,.186),(.45,.114,.205),(.529,.095,.109)])
    form(frame,[(.08,.112,.15),(.255,.128,.17),(.425,.136,.2),(.485,.108,.141)],power=.68)
    for i in range(3): plate(panel,.114,.11+i*.048,0,.021,.023,.126)
    if style==0:
        for i in range(5): slat(panel,.133,.27+.044*i,-.121+.056*i,.022,.04,.051,.42)
        slat(edge,.16,.329,-.016,.008,.017,.213,-.68)
        plate(frame,.167,.286,.041,.009,.029,.031)
        for i in range(2): plate(edge,.124,.119,.103-i*.062,.035,.048,.028)
    elif style==1:
        plate(panel,.12,.351,0,.04,.11,.156)
        for s in [-1,1]:
            plate(edge,.148,.371,s*.115,.018,.11,.018)
            for y in [.29,.436]: bead(frame,.17,y,s*.115,.008,.009,.009)
        for r,color in [(.083,frame),(.064,edge),(.043,base),(.027,glow)]:
            bead(color,.167+(.083-r)*.45,.353,.008,.021,r,r)
    elif style==2:
        for i in range(4):
            for s in [-1,1]:
                slat(panel if i%2 else edge,.131+i*.005,.245+i*.054,s*.078,.026,.031,.085,s*.29)
        slat(glow,.175,.354,0,.013,.056,.018,0)
    else:
        for s in [-1,1]:
            slat(panel,.13,.36,s*.094,.028,.101,.069,s*.42)
            slat(edge,.16,.328,s*.079,.01,.014,.116,s*.8)
        slat(frame,.16,.392,0,.023,.055,.055,.79)
        slat(glow,.184,.392,0,.008,.031,.031,.79)
    form(panel,[(.473,.118,.147),(.531,.123,.129),(.547,.109,.116)],sides=12)

def limb(side):
    s=1 if side=='L' else -1
    heavy=(side=='L')==(style%2==0)
    begin('upperArm'+side)
    form(base,[(-.34,.042,.045),(-.22,.062,.061),(-.09,.066,.064),(-.024,.075,.072),(.045,.046,.051)])
    form(frame,[(-.168,.069,.064),(-.138,.071,.067)])
    # Los hombros se mantienen dentro de 10 cm del eje articular.
    form(panel if heavy else frame,[(-.123 if heavy else -.087,.073,.071),(-.052,.091,.087),(.032,.084,.079),(.065,.051,.05)],power=.74)
    if heavy:
        for k in range(2+style%2):
            slat(edge,.009,-.025-k*.031,s*.082,.049,.009,.009,s*.32)
        plate(glow,.087,-.037,0,.004,.012,.03)
    else:
        bead(panel,0,-.031,s*.081,.044,.043,.011)
        bead(glow,0,-.031,s*.091,.013,.014,.004)
    begin('forearm'+side)
    form(frame,[(-.284,.043,.041),(-.168,.049,.05),(-.055,.061,.057),(.027,.041,.038)])
    form(panel,[(-.24,.052,.051),(-.116,.066,.065),(-.054,.06,.061)],power=.63)
    plate(edge if heavy else base,.056,-.147,0,.014,.076,.033)
    if not heavy: plate(glow,.072,-.136,0,.005,.047,.008)
    bead(base,.008,-.316,0,.054,.075,.046)
    bead(frame,.04,-.299,s*.019,.026,.043,.023)
    begin('thigh'+side)
    form(base,[(-.49,.05,.051),(-.38,.068,.065),(-.237,.081,.073),(-.105,.093,.079),(.04,.079,.067)])
    if heavy:
        plate(panel,.075,-.239,0,.029,.136,.063)
        slat(edge,.103,-.258,0,.007,.014,.063,.4*s)
    else:
        for y in [-.143,-.282]: form(frame,[(y-.018,.093,.077),(y+.018,.096,.079)])
        plate(panel,.01,-.204,s*.081,.072,.091,.031)
        plate(edge,.009,-.168,s*.114,.059,.014,.005)
    begin('shin'+side)
    form(base,[(-.36,.044,.049),(-.225,.055,.061),(-.121,.064,.067),(.038,.055,.056)])
    plate(frame,.044,-.169,0,.032,.133,.059)
    if not heavy:
        for k in range(3): slat(panel,.071,-.232+k*.057,0,.018,.028,.052,s*.18)
    else:
        plate(panel,.073,-.167,0,.018,.12,.041)
        plate(glow,.093,-.184,0,.004,.057,.007)
    slat(edge if heavy else panel,.059,-.018,0,.044,.052,.056,s*.4)
    begin('shoe'+side)
    plate(base,.05,-.069,0,.128,.021,.068)
    form(frame,[(-.055,.124,.065,.05),(-.01,.102,.062,.041),(.041,.064,.054),(.079,.055,.056)],power=.59)
    plate(panel if heavy else edge,.126,-.031,0,.055,.027,.065)
    if heavy: plate(edge,0,.04,s*.051,.049,.038,.019)
    else:
        for k in range(2): plate(panel,.077+.021*k,.021-.012*k,0,.012,.012,.056)

def utility():
    begin('brasalete')
    plate(base,0,-.175,.063,.065,.064,.027)
    plate(edge,0,-.175,.087,.054,.054,.008)
    begin('holo')
    slat(glow,0,-.175,.098,.04,.036,.005,style*.24)
    begin('arma')
    plate(base,.029,-.322,0,.036,.082,.03)
    length=[.149,.172,.194,.223][style]
    plate(frame,length-.036,-.251,0,length,.039,.036)
    plate(panel,.11,-.216,0,.098,.022,.042)
    for k in range(style+1): plate(edge,.071+.035*k,-.245,0,.009,.047,.042)
    for s in ([-1,1] if style==2 else [0]):
        plate(glow,length*2-.033,-.251,s*.024,.034,.016,.016)
    if style in (0,3): plate(edge,.104,-.179,0,.051,.015,.014)
    begin('mochila')
    plate(frame,-.151,.284,0,.061,.182,.142)
    plate(panel,-.202,.291,0,.041,.126,.116)
    if style==0: plate(edge,-.165,.472,0,.067,.055,.179)
    elif style==1:
        for s in [-1,1]: form(edge,[(.12,.032,.032),(.16,.049,.049),(.42,.049,.049),(.45,.031,.031)],-.174,s*.138)
    elif style==2:
        for k in range(3): plate(edge,-.239,.18+.069*k,0,.011,.022,.092)
    else: slat(edge,-.244,.3,0,.013,.082,.082,.79)
    begin('mochilaLuz')
    for i in range(1+style): plate(glow,-.259,.37-i*.039,0,.006,.008,.057)
    begin('mochilaAntena')
    plate(base,-.17,.488,-.113,.009,.129,.008)
    bead(glow,-.17,.62,-.113,.013,.013,.013)

if __name__=='__main__':
    for style,(name,(base,frame,panel,edge,glow)) in enumerate(palettes.items()):
        dest=ASSETS/'armor'/name
        dest.mkdir(exist_ok=True)
        head()
        chest()
        limb('L')
        limb('R')
        utility()
        meshes=dict(parts)
        parts.clear()
        for node,mesh in meshes.items():
            parts[node]=mesh
            save(dest/(node+'.glb'))
    subprocess.run(['node',str(ASSETS/'armor'/'build-armor-assets.mjs')],check=True)
