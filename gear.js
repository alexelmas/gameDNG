// Cada orden tiene una especialidad, una crónica y, desde nivel 12, requisitos permanentes.
const orders = {
    Ceniza:[1,'guardia','La primera patrulla volvió cubierta de hollín tras rescatar a doce mineros.'],
    Junco:[2,'caza','En el delta, los vigías tejieron juncos huecos para cruzar el barro sin hundirse.'],
    Cobre:[3,'fuerza','Los remachadores del Puente Rojo fundieron sus martillos cuando cayó la última puerta.'],
    Marea:[4,'mística','En el faro sumergido aún se oye la canción que sostuvo la cúpula de aire.'],
    Eclipse:[5,'sombra','Durante los siete minutos sin sol, la escolta del príncipe cambió de bando.'],
    Fenix:[6,'fuerza','El horno de Salvia ardió tres inviernos con una sola pluma.'],
    Boreal:[7,'mística','Las tejedoras del norte guardaron una aurora en hilo de plata.'],
    Onice:[8,'guardia','Una veta negra detuvo el derrumbe que sepultó la ciudad de arriba.'],
    Serafin:[9,'amparo','Los custodios de la enfermería usaron las campanas rotas para proteger a sus heridos.'],
    Cosmos:[10,'mística','La astrónoma Irea atrapó el último destello de una estrella en nueve prismas.'],
    Bastion:[12,'guardia','Cuando se agotó la piedra, la guardia hizo una muralla con sus propios cuerpos.',{health:92,physicalDefense:8}],
    Oraculo:[14,'mística','El ojo de la torre vio arder el archivo un día antes del incendio.',{magicDamage:18,magicDefense:6}],
    Zarza:[16,'caza','La reina del seto dejó un sendero que solo se abría al paso de sus exploradores.',{critChance:9,physicalDamage:12}],
    Tempestad:[18,'sombra','Los pilotos del Estrecho aprendieron a encerrar el rayo entre dos agujas.',{magicDamage:21,critChance:10}],
    Mandibula:[20,'fuerza','Los cazadores de la fosa tallaron sus armas en un único colmillo de piedra.',{physicalDamage:25,health:89}],
    Vitral:[22,'amparo','Al romperse la bóveda del santuario, cada peregrino se llevó un fragmento de luz.',{magicDefense:22,health:100}],
    Avispa:[24,'caza','Las mensajeras del enjambre derribaron al gigante atacando la misma grieta.',{critChance:16,critDamage:18}],
    Leviatan:[26,'guardia','Los buzos de la sima remolcaron una ciudad sobre el lomo de una bestia dormida.',{physicalDefense:22,magicDefense:20}],
    Meridiano:[28,'fuerza','El ejército del mediodía venció al alinear sus hojas con el sol.',{physicalDamage:33,critDamage:19}],
    Umbral:[30,'mística','Al cerrar la última grieta, el cartógrafo dejó su sombra al otro lado.',{magicDamage:39,magicDefense:21}],
    Recluta:[1,'inicio','La guardia entrega este equipo en la primera salida.']
};
const armorStages=Object.keys(orders);
const gearTitle=id=>({Fenix:'Fénix',Onice:'Ónice',Serafin:'Serafín',Bastion:'Bastión',Oraculo:'Oráculo',Mandibula:'Mandíbula',Leviatan:'Leviatán'})[id]||id;
const rarityColors={'Común':'#edf0ef',Frecuente:'#edf0ef','Poco Común':'#82dc93',Raro:'#70baff','Épico':'#cf98ff',Legendario:'#ffbc56'};
const rankFor=n=>n>=26?'Legendario':n>=9?'Épico':n>=5?'Raro':n>=3?'Poco Común':'Común';
const gearFields=[
    ['health','Vida'],['physicalDamage','Daño físico'],['magicDamage','Daño mágico'],
    ['physicalDefense','Defensa física'],['magicDefense','Defensa mágica'],
    ['critChance','Crítico','%'],['critDamage','Daño crítico'],['moveSpeed','Velocidad de movimiento','%'],
    ['energy','Energía máxima'],['energyRegen','Regeneración de energía','/s'],
    ['backpackSlots','Capacidad',' espacios']
];
const origins={
    health:'La fibra interior mantiene el pulso incluso en el frío.',
    physicalDamage:'El peso del metal se descarga en cada golpe.',
    magicDamage:'Sus canales concentran el poder de los hechizos.',
    physicalDefense:'Las capas cruzadas desvían el filo.',
    magicDefense:'Los sellos dispersan la magia entrante.',
    critChance:'Sus marcas delatan el punto débil del rival.',
    critDamage:'El núcleo libera su carga al abrir una grieta.',
    moveSpeed:'Las suelas devuelven el impulso de cada paso.',
    backpackSlots:'Los pliegues esconden un segundo fondo.'
};
// El material vincula la historia del conjunto con el oficio de cada pieza.
const relics={
    Ceniza:'la ceniza del rescate',Junco:'la caña del delta',Cobre:'el cobre del puente',
    Marea:'la sal del faro',Eclipse:'el polvo del eclipse',Fenix:'la brasa de Salvia',
    Boreal:'el hilo de aurora',Onice:'la piedra de la veta',Serafin:'el bronce de las campanas',
    Cosmos:'la luz de Irea',Bastion:'la grava de la muralla',Oraculo:'la tinta del archivo',
    Zarza:'la savia del seto',Tempestad:'la chispa del Estrecho',Mandibula:'el polvo del colmillo',
    Vitral:'el cristal de la bóveda',Avispa:'la cera del enjambre',Leviatan:'la escama de la sima',
    Meridiano:'el oro del mediodía',Umbral:'la sombra del cartógrafo'
};
const induction={
    cabeza:'El primer cierre del visor aísla el humo. Muchos recuerdan ese clic mejor que su juramento.',
    torso:'La enfermera del puesto añadió una capa de fieltro para amortiguar la primera caída.',
    hombros:'La placa clara va del lado del escudo. Ahí esperan los instructores el primer golpe.',
    brazos:'El forro de los guantes evita que las manos se abran tras una guardia larga.',
    arma:'El armero carga una sola chispa en cada proyectil de instrucción. Alcanza para romper un sello débil.',
    brasalete:'Un hilo de plata en la muñeca desvía las chispas de la práctica.',
    piernas:'Las rodilleras llevan la misma venda que antes repartían al final de la marcha.',
    pies:'Las suelas flexibles dan apenas la ventaja necesaria para alcanzar la formación.',
    mochila:'Cada uno de sus veinte bolsillos lleva un número. En la primera revista deben estar todos vacíos.'
};
function pieceHistory(design,part,stats){
    if(design==='Recluta') return induction[part];
    const relic=relics[design];
    const arcane=!!stats.magicDamage;
    return ({
        cabeza:stats.critChance?'Tras el visor, '+relic+' dibuja una línea sobre las juntas de la presa.':
            'Bajo el visor, '+relic+' absorbe el impacto antes de que alcance la sien.',
        torso:'El forro guarda '+relic+'. Al sentir un pulso débil se ciñe para contener la herida.',
        hombros:'La hombrera izquierda encierra '+relic+'. Cada golpe que frena alimenta '+(arcane?'el siguiente hechizo.':'el contraataque.'),
        brazos:'El guante lleva '+relic+' en los nudillos. Al cerrar el puño, '+(arcane?'el conjuro se concentra en un punto.':'toda la fuerza pasa al filo.'),
        arma:arcane?'A lo largo del ánima corre '+relic+'. Al disparar, un solo conjuro resuena dos veces.':
            'En la recámara sellaron '+relic+'. El segundo golpe del mecanismo atraviesa la placa ya hendida.',
        brasalete:'El brazalete contiene '+relic+'. '+origins[Object.keys(stats)[0]],
        piernas:'Los guardias prensaron '+relic+' entre las grebas para soportar otra noche de marcha.',
        pies:'Al apoyar el talón, '+relic+' tensa la suela y devuelve el impulso al corredor.',
        mochila:'El doble fondo guarda '+relic+'. Al tocarlo, el pliegue se abre en '+stats.backpackSlots+' compartimentos.'
    })[part];
}
const signatures={
    Cobre:{brazos:{physicalDamage:5},torso:{physicalDefense:5}},
    Cosmos:{arma:{magicDamage:36},brasalete:{magicDamage:14}},
    Bastion:{torso:{health:112},hombros:{physicalDefense:10}},
    Oraculo:{cabeza:{critChance:6}},Zarza:{pies:{moveSpeed:14}},
    Tempestad:{brasalete:{critDamage:27}},Mandibula:{arma:{critDamage:35}},
    Vitral:{torso:{magicDefense:30}},Avispa:{brazos:{critChance:8}},
    Leviatan:{piernas:{magicDefense:26}},Meridiano:{cabeza:{critChance:12}},
    Umbral:{brasalete:{magicDamage:42}}
};
function pieceStats(part,n,order){
    if(order==='inicio') return ({cabeza:{health:1},torso:{health:2},hombros:{physicalDefense:1},brazos:{health:1},
        arma:{physicalDamage:1,magicDamage:1},brasalete:{magicDefense:1},piernas:{health:1},pies:{moveSpeed:.1},mochila:{backpackSlots:20}})[part];
    const arcane=['mística','amparo','sombra'].includes(order);
    const attack=arcane?'magicDamage':'physicalDamage';
    const defense=arcane?'magicDefense':'physicalDefense';
    const focus=({guardia:'physicalDefense',fuerza:'physicalDamage',caza:'critChance',mística:'magicDamage',amparo:'magicDefense',sombra:'critDamage'})[order];
    const swift=order==='caza'||order==='sombra', tough=order==='guardia'||order==='amparo';
    const half=Math.ceil(n/2);
    return ({
        cabeza:swift?{critChance:half,health:n}:{[defense]:half,health:2*n},
        torso:{health:(tough?8:4)*n,[defense]:n},
        hombros:{[defense]:half,[attack]:half},
        brazos:{[attack]:n,critDamage:swift?n:half},
        arma:{[attack]:(tough?2:3)*n,critDamage:swift?2*n:n},
        brasalete:{[focus]:order==='caza'?half:n,health:2*n},
        piernas:{health:3*n,[arcane?'physicalDefense':'magicDefense']:half},
        pies:{moveSpeed:n*(swift ? .7 : .4)},
        mochila:{backpackSlots:20+4*(n-1),health:n}
    })[part];
}
const starterGear={};
for(const [design,[level,order,story,requirements]] of Object.entries(orders)){
    for(const part of ARMOR_PARTS){
        const id=design.toLowerCase()+'-'+part.id,stats=pieceStats(part.id,level,order)||{};
        Object.assign(stats,signatures[design]?.[part.id]);
        starterGear[id]={id,defId:id,kind:'item',name:gearTitle(design)+' · '+(part.id==='brasalete'?'Brazalete':part.name),
            armorPart:part.id,armorDesign:design,price:order==='inicio'?1:Dungeon.settings.price+(level-1)*5,
            rarity:rankFor(level),lore:story+' '+pieceHistory(design,part.id,stats),
            levelReq:level,...(requirements?{requirements}:{}),published:false,creatorId:'system',...stats};
    }
}

function gearRows(item,other){
    function amount(piece,key){
        if(!piece) return 0;
        const legacy=key==='physicalDamage'?'damage':key==='physicalDefense'?'defense':null;
        return (Number(piece[key])||0)+(legacy?Number(piece[legacy])||0:0);
    }
    return gearFields.map(([key,label,unit=''])=>{
        const value=amount(item,key);
        return {label,unit,value,delta:other?Math.round((value-amount(other,key))*100)/100:0};
    }).filter(row=>row.value || row.delta);
}

function recruitEquipment(ownerId){
    return Object.fromEntries(ARMOR_PARTS.map(part=>{
        const id=ownerId+'_recluta_'+part.id;
        return [id,{id,instId:id,defId:'recluta-'+part.id,ownerId,slot:equipCellsForPart(part.id)[0],
            equipped:true,stackCount:1,location:{type:'inventory'}}];
    }));
}

function coveredParts(character,part,design,ready){
    if(design!=='Recluta' || !ready) return;
    const hidden=part==='cabeza'?['head','hair','eyes']:part==='torso'?['neck','cloth']:[];
    for(const name of hidden){
        const original=character.parts[name];
        if(original){original.visible=false;character.armorCopies.push({original});}
    }
}

const weaponNames=['Espada','Maza','Lanza','Sable dentado','Martillo','Mandoble','Tridente','Hacha doble','Hoja triple','Espada astral'];
const weaponHistory=[
    'El primer guardabosques grabó aquí la ruta de regreso.', 'Se templó en el agua con que se apagó la fragua.',
    'Una red vacía sacó esta pieza del fondo del mar.', 'Solo proyecta sombra al caer la tarde.',
    'Cargó con el rayo que partió la torre del puerto.', 'En su interior sigue ardiendo una brasa de Salvia.',
    'El hielo del paso selló dentro la voz de su dueño.', 'El espejo de una reina sin rostro sirvió de molde.',
    'La guardia del cielo dejó esta pieza a las puertas del hospital.', 'Fue lo único que volvió de la expedición al vacío.'
];
const weaponTiers=['del bosque','de la fragua','abisal','del ocaso','de relámpago','de fuego','de escarcha','de obsidiana','celestial','del vacío'];
for(const [i,tier] of weaponTiers.entries()){
    const n=i+1;
    for(const [family,main,off,primary,secondary] of [
        ['Vanguardia',weaponNames[i],'Escudo',{physicalDamage:3*n},{physicalDefense:2*n,health:2*n}],
        ['Pulso','Cañón',n%2?'Reloj':'Pantalla',{magicDamage:3*n},{critChance:n,critDamage:2*n}],
        ['Astral','Báculo','Orbe',{magicDamage:2*n,health:2*n},{magicDefense:n,health:3*n}]
    ]){
        for(const [part,title,stats] of [['arma',main,primary],['brasalete',off,secondary]]){
            const design=family+'-'+n,id=design.toLowerCase()+'-'+part;
            const accent=['moveSpeed','physicalDefense','magicDefense','critChance','critDamage','physicalDamage','magicDamage','health','critChance','critDamage'][i];
            const bonus=accent==='moveSpeed' ? .5 : Math.ceil(n/2);
            stats[accent]=(stats[accent]||0)+bonus;
            starterGear[id]={id,defId:id,kind:'item',name:title+' '+tier,armorPart:part,armorDesign:design,
                price:Dungeon.settings.price+i*5,levelReq:n,rarity:rankFor(n),published:false,creatorId:'system',
                lore:weaponHistory[i]+' '+origins[Object.keys(stats)[0]]+(accent===Object.keys(stats)[0]?'':' '+origins[accent]),...stats};
        }
    }
}
function withStarterGear(catalog){
    const result={...starterGear};
    for(const [id,def] of Object.entries(catalog||{})){
        if(!def) continue;
        if(def.armorPart && def.armorDesign && !nativeDesign(def.armorDesign)){
            // Las copias guardadas se pueden retirar o vender sin republicar el set retirado.
            const fallback=starterGear['ceniza-'+def.armorPart];
            if(fallback) Object.defineProperty(result,id,{value:{...fallback,id,defId:id,published:false}});
            continue;
        }
        const base=starterGear[id];
        // Solo una publicación explícita en la nueva tienda habilita la venta.
        result[id]={...base,...def};
        if(!def.skillRole) result[id].published=def.shopListed===true && def.published!==false;
        if(base && !def.gearEdited){
            for(const [key] of gearFields) delete result[id][key];
            Object.assign(result[id],base,{published:result[id].published,shopListed:!!def.shopListed});
            delete result[id].damage;
            delete result[id].defense;
        }
        if(def.gearEdited && !def.requirements) delete result[id].requirements;
        if(result[id].armorPart && !result[id].rarity) result[id].rarity='Común';
    }
    return result;
}

function nativeDesign(id){return armorStages.includes(id)||/^(Vanguardia|Pulso|Astral)-[0-9]+$/.test(id);}
function attachHandItem(c,node,copy,design){
    const rank=Number(design.split('-')[1])||0;
    if(node==='arma'){
        c.weapon=copy;
        c.twoHanded=/^Vanguardia-(1|2|4|5|6|9|10)$/.test(design);
        c.holstered=1;
        c.stow=c.holstered;
        c.gripUntil=0;
        // El martillo tiene las caras sobre Z. Girarlo alrededor del mango
        // local Y conserva el punto de agarre y el eje de los demás diseños.
        copy.userData.hammer=design==='Vanguardia-5';
        c.cannon=design.startsWith('Pulso-');
        c.staff=design.startsWith('Astral-');
        c.muzzle=design.startsWith('Pulso-')?[.23+rank*.012,-.322,0]:design.startsWith('Astral-')?[.03,.41,0]:[.31,-.25,0];
        alignWeapon(c);
    }
    if(node==='holo' && design.startsWith('Astral-')) c.orb=copy;
}
function alignWeapon(c,yaw=0,channel=0,orbTime){
    if(c.orb){
        const orb=c.orb,time=orbTime??performance.now();
        orb.quaternion.copy(c.pelvisG.quaternion).multiply(c.torsoG.quaternion)
            .multiply(c.shoulderL.quaternion).multiply(c.elbowL.quaternion).invert();
        orb.position.set(.055,.21+.034*Math.sin(time*.003),.08).applyQuaternion(orb.quaternion);
        orb.position.y-=.32;
        orb.rotateY(time*.001);
    }
    const weapon=c.weapon;
    if(!weapon) return;
    // El arma es hija del codo derecho. Su eje +X sigue el -Y del antebrazo
    // incluso al detenerse, sin compensar el balanceo del torso.
    const grip=weapon.quaternion;
    grip.set(0,0,-Math.SQRT1_2,Math.SQRT1_2);
    const aim=c.shotWeight>0?channel:0;
    const pose=c.weaponPose||0;
    if(aim || pose){
        const turn=c.weaponTurn ||= new THREE.Quaternion();
        if(aim){
            // La mano izquierda guía el disparo mientras la derecha sostiene el cargador.
            turn.copy(c.elbowR.quaternion).invert()
                .multiply((c.shoulderInverse ||= new THREE.Quaternion()).copy(c.shoulderR.quaternion).invert())
                .multiply(c.shoulderL.quaternion).multiply(c.elbowL.quaternion).multiply(grip);
            grip.slerp(turn,aim);
        }else{
            // Sólo el arco del golpe y el apoyo en el hombro tienen una orientación propia.
            const attack=c.attackTurn ||= new THREE.Quaternion();
            attack.set(0,Math.sin(yaw/2),0,Math.cos(yaw/2));
            turn.copy(c.pelvisG.quaternion).multiply(c.torsoG.quaternion)
                .multiply(c.shoulderR.quaternion).multiply(c.elbowR.quaternion).invert().multiply(attack);
            grip.slerp(turn,pose);
        }
    }
    if(c.twoHanded) weapon.rotateZ(-.26-(c.bladeTilt||0));
    if(weapon.userData.hammer) weapon.rotateY(Math.PI/2);
    if(c.twoHanded && c.bladeRoll) weapon.rotateY(Math.PI*c.bladeRoll);
    weapon.position.set(-.029,.322,0).applyQuaternion(weapon.quaternion);
    weapon.position.x+=.029;
    weapon.position.y-=.322;
}

// Resolver el brazo de apoyo en coordenadas del torso, sin desplazar el arma.
function supportGrip(c){
    if(c.releaseGrip>=1) return;
    if(c.releaseGrip){
        (c.freeShoulder ||= new THREE.Quaternion()).copy(c.shoulderL.quaternion);
        (c.freeElbow ||= new THREE.Quaternion()).copy(c.elbowL.quaternion);
    }
    const v=c.gripVectors ||= Array.from({length:6},()=>new THREE.Vector3());
    const [hand,axis,out,upper,lower,down]=v;
    hand.set(.029,-.20,0);
    c.torsoG.worldToLocal(c.weapon.localToWorld(hand));
    hand.sub(c.shoulderL.position);
    const reach=Math.min(.638,hand.length());
    axis.copy(hand).normalize();
    out.set(0,-.7,1).addScaledVector(axis,-axis.dot(out)).normalize();
    upper.copy(axis).multiplyScalar(reach/2).addScaledVector(out,Math.sqrt(.32**2-(reach/2)**2));
    lower.copy(axis).multiplyScalar(reach).sub(upper);
    down.set(0,-1,0);
    c.shoulderL.quaternion.setFromUnitVectors(down,upper.normalize());
    const inverse=c.gripInverse ||= new THREE.Quaternion();
    lower.applyQuaternion(inverse.copy(c.shoulderL.quaternion).invert());
    c.elbowL.quaternion.setFromUnitVectors(down,lower.normalize());
    if(c.releaseGrip){
        c.shoulderL.quaternion.slerp(c.freeShoulder,c.releaseGrip);
        c.elbowL.quaternion.slerp(c.freeElbow,c.releaseGrip);
    }
}
function carryWeapon(c){
    const back=c.twoHanded || c.staff;
    const host=back?c.torsoG:c.pelvisG;
    const pos=c.carryPos ||= new THREE.Vector3();
    const rot=c.carryRot ||= new THREE.Quaternion();
    const q=c.carryLocal ||= new THREE.Quaternion();
    const axis=c.carryAxis ||= new THREE.Vector3();
    if(back) pos.set(-.19,.18,-.22);
    else pos.set(-.055,-.06,-.205);
    c.elbowR.worldToLocal(host.localToWorld(pos));
    c.elbowR.getWorldQuaternion(rot).invert().multiply(host.getWorldQuaternion(q));
    if(back) rot.multiply(q.setFromAxisAngle(axis.set(1,0,0),.68));
    else rot.multiply(q.setFromAxisAngle(axis.set(0,0,1),-Math.PI/2));
    pos.add(axis.set(-.029,.322,0).applyQuaternion(rot));
    c.weapon.quaternion.slerp(rot,c.holstered);
    c.weapon.position.lerp(pos,c.holstered);
}
