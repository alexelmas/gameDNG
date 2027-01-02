// Modelo articulado en espacio local, mirando a +X.


// Los GLB web son autocontenidos. Cada descarga tiene su propio plazo.
async function loadGameModel(loader,url){
    for(let attempt=0; ;attempt++){
        const controller=new AbortController();
        const timer=setTimeout(()=>controller.abort(),20000);
        try{
            const response=await fetch(url,{signal:controller.signal,cache:attempt?'reload':'default'});
            if(!response.ok) throw new Error('HTTP '+response.status+' al cargar '+url);
            const data=await response.arrayBuffer();
            return await new Promise((resolve,reject)=>loader.parse(data,'',resolve,reject));
        }catch(error){
            if(attempt>=2) throw error;
        }finally{
            clearTimeout(timer);
        }
        await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
    }
}

function loadCharacterFromBase64(onLoad, onError) {
    try {
    const binary = atob(SURVIVOR_BASE64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        new THREE.GLTFLoader().parse(bytes.buffer, '', onLoad, (error) => {
            console.error('No se pudo cargar el personaje incrustado; se mantiene el diamante.', error);
            if (onError) onError(error);
        });
    } catch (error) {
        console.error('No se pudo cargar el personaje incrustado; se mantiene el diamante.', error);
        if (onError) onError(error);
    }
}

// Los anclajes originales son compartidos por todos los diseños.
function loadCharacterTemplate() {
    if (characterTemplate) return Promise.resolve(true);
    if (typeof THREE.GLTFLoader === 'undefined') return Promise.resolve(false);
    return new Promise((resolve) => {
        let settled = false;
        const onLoad = (gltf) => {
            if (settled) return;
            settled = true;
            try {
                characterTemplate = gltf.scene;
                Object.values(players).forEach((p) => attachCharacter(p.id));
                updateEnemyMeshes();
            } catch (error) {
                console.error('No se pudo aplicar el modelo de personaje.', error);
            } finally {
                resolve(true);
            }
        };
        const fallback = (error) => {
            if (settled) return;
            if (error) console.error('No se pudo cargar assets/personaje.glb, probando el incrustado.', error);
            try {
                if (typeof SURVIVOR_BASE64 === 'undefined') {
                    new THREE.GLTFLoader().load('assets/personaje.glb', onLoad, undefined, () => resolve(false));
                    return;
                }
                loadCharacterFromBase64(onLoad, () => {
                    if (settled) return;
                    settled = true;
                    resolve(false);
                });
            } catch (fallbackError) {
                console.error('No se pudo cargar el modelo de personaje.', fallbackError);
                settled = true;
                resolve(false);
            }
        };
        // En file:// el navegador bloquea leer el .glb del disco: se carga el incrustado.
        if (window.location.protocol === 'file:') fallback();
    else loadGameModel(new THREE.GLTFLoader(),'assets/survivor.glb').then(onLoad,fallback);
    });
}

function buildCharacter(p) {
    const parts = {};
    const flashMats = [];
    const model = characterTemplate.clone(true);
    model.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.position.set(0, 0, 0);
        obj.rotation.set(0, 0, 0);
        obj.scale.set(1, 1, 1);
        parts[obj.name] = obj;
        // Materiales clonados por personaje (para el flash rojo de dano sin afectar a otros).
        if (Array.isArray(obj.material)) obj.material = obj.material.map((m) => m ? m.clone() : m);
        else if (obj.material) obj.material = obj.material.clone();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => { if (m && flashMats.indexOf(m) === -1) flashMats.push(m); });
        if (obj.name === 'torso' || obj.name === 'upperArmL' || obj.name === 'upperArmR') {
            const tintMats = Array.isArray(obj.material) ? obj.material : [obj.material];
            tintMats.forEach((m) => { if (m && m.color) m.color.set(p.color || '#ffffff'); });
        }
    });
    const required = ['pelvis', 'torso', 'neck', 'head', 'hair', 'eyes', 'upperArmL', 'upperArmR', 'forearmL', 'forearmR', 'thighL', 'thighR', 'shinL', 'shinR', 'shoeL', 'shoeR'];
    for (const name of required) {
        if (!parts[name]) return null;
    }
    parts.eyes.position.x -= .004;

    function groupAt(parent, x, y, z) {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        parent.add(g);
        return g;
    }
    function put(mesh, parent) {
        parent.add(mesh);
        return mesh;
    }

    const root = new THREE.Group();
    const pelvisG = groupAt(root, 0, 0.95, 0);
    put(parts.pelvis, pelvisG);
    if (parts.cloth) put(parts.cloth, pelvisG);

    const torsoG = groupAt(pelvisG, 0, 0.08, 0);
    const torsoMesh = put(parts.torso, torsoG);

    const neckG = groupAt(torsoG, 0, 0.5, 0);
    put(parts.neck, neckG);

    const headG = groupAt(torsoG, 0, 0.58, 0);
    put(parts.head, headG);
    put(parts.hair, headG);
    put(parts.eyes, headG);

    const shoulderL = groupAt(torsoG, 0, 0.46, 0.245);
    put(parts.upperArmL, shoulderL);
    const elbowL = groupAt(shoulderL, 0, -0.32, 0);
    put(parts.forearmL, elbowL);

    const shoulderR = groupAt(torsoG, 0, 0.46, -0.245);
    put(parts.upperArmR, shoulderR);
    const elbowR = groupAt(shoulderR, 0, -0.32, 0);
    put(parts.forearmR, elbowR);

    const hipL = groupAt(pelvisG, 0, -0.06, 0.08);
    put(parts.thighL, hipL);
    const kneeL = groupAt(hipL, 0, -0.46, 0);
    put(parts.shinL, kneeL);
    const shoeL = groupAt(kneeL, 0, -0.34, 0);
    put(parts.shoeL, shoeL);

    const hipR = groupAt(pelvisG, 0, -0.06, -0.08);
    put(parts.thighR, hipR);
    const kneeR = groupAt(hipR, 0, -0.46, 0);
    put(parts.shinR, kneeR);
    const shoeR = groupAt(kneeR, 0, -0.34, 0);
    put(parts.shoeR, shoeR);

    enableShadows(root);
    root.scale.set(0.7, 0.7, 0.7);
    return {
        root: root, pelvisG: pelvisG, torsoG: torsoG, headG: headG,
        shoulderL: shoulderL, shoulderR: shoulderR, elbowL: elbowL, elbowR: elbowR,
        hipL: hipL, hipR: hipR, kneeL: kneeL, kneeR: kneeR, shoeL: shoeL, shoeR: shoeR,
        torsoMesh: torsoMesh, parts: parts, flashMats: flashMats
    };
}

// Las visitas de la sala y la portada usan el mismo rig, sin inventario ni escrituras.
const visitorSuits=new Map();
function visitorActor(id){
    const design=armorDesignById(id);
    if(!design) return;
    if(!visitorSuits.has(id)){
        const parts=ARMOR_PARTS.flatMap(part=>worldArmorPartNames({armorDesign:id,armorPart:part.id}));
        visitorSuits.set(id,false);
        Promise.all([loadCharacterTemplate(),...parts.map(name=>loadArmorPiece(design,name))]).then(([ready])=>{
            if(ready) visitorSuits.set(id,true);
            else visitorSuits.delete(id);
        });
    }
    if(!visitorSuits.get(id) && (!characterTemplate || !Object.keys(design.parts).every(name=>armorNode(id,name)))) return;
    const root=new THREE.Group(),mesh=new THREE.Group();
    const p={id:'visitor-'+id,npc:true,mesh,health:100,x:0,z:0,lastPosX:0,lastPosZ:0,runPhase:0,runAmp:0};
    const rig=p.character=buildCharacter(p);
    for(const part of ARMOR_PARTS) applyArmor(rig,part,design);
    mesh.add(rig.root);
    mesh.rotation.y=-Math.PI/2;
    root.add(mesh);
    enableShadows(root);
    return {root,rig,height:1.55,play(action,dt){
        // La raíz ya sigue el rumbo del recorrido. El rig avanza por su eje local.
        if(action==='Walk' || action==='Run') p.z+=dt*(action==='Walk'?1.1:3);
        updatePlayerAnimation(p,dt);
    },dispose(){
        clearPlayerArmor(rig);
        rig.flashMats.forEach(m=>m.dispose());
    }};
}

function attachCharacter(id) {
    const p = players[id];
    if (!p || !p.mesh || p.character || !characterTemplate) return;
    const built = buildCharacter(p);
    if (!built) return;
    if (p.diamond) p.mesh.remove(p.diamond);
    p.mesh.add(built.root);
    p.character = built;
    // El raycast de seleccion usa p.diamond: ahora apunta al torso.
    built.torsoMesh.userData.playerId = id;
    p.diamond = built.torsoMesh;
    p.armorSignature = null;
    refreshPlayerArmor(p);
}

function armorPartById(partId) {
            if (typeof ARMOR_PARTS === 'undefined') return null;
            return ARMOR_PARTS.find((part) => part.id === partId) || null;
        }

        function armorDesignById(designId) {
            if (typeof ARMOR_DESIGNS === 'undefined') return null;
            return ARMOR_DESIGNS.find((design) => design.id === designId) || null;
        }

        function isArmorItem(item) {
            return !!(item && item.armorPart);
        }

        // Solo se comparte la apariencia, sin datos de inventario ni atributos.
        function outfitSignature(list){
            return list.map(item=>item.armorDesign+':'+item.armorPart).sort().join('|');
        }

        function readOutfit(signature){
            const parts=new Map();
            for(const pair of signature.split('|',ARMOR_PARTS.length)){
                const [armorDesign,armorPart]=pair.split(':');
                if(armorPartById(armorPart) && armorDesignById(armorDesign))
                    parts.set(armorPart,{armorDesign,armorPart});
            }
            return [...parts.values()];
        }

        function equippedArmorFor(playerId) {
            const outfit=players[playerId]?.outfit;
            if(playerId!==myId && typeof outfit==='string') return readOutfit(outfit);
            return Object.values(items).filter((item) =>
                item.ownerId === playerId &&
                item.equipped &&
                item.kind !== 'skill' &&
                item.armorPart &&
                item.armorDesign
            );
        }

        function clearPlayerArmor(character) {
            (character.armorCopies || []).forEach((entry) => {
                if (entry.copy && entry.copy.parent) entry.copy.parent.remove(entry.copy);
                if (entry.copy) entry.copy.traverse(obj => { if (obj.isMesh) obj.material.dispose(); });
                if (entry.original) entry.original.visible = true;
            });
            character.armorCopies = [];
            character.weapon=null;character.orb=null;character.twoHanded=false;character.holstered=0;
            character.cannon=character.staff=false;
            character.stow=character.shotWeight=character.shotBend=character.shotDrop=0;
        }

        function cloneArmorPiece(node) {
            const piece = node.clone(true);
            // Mantener pivote y orientacion de las armaduras, pero conservar
            // la escala raiz: algunos GLB editados vienen en mm (0.001).
            piece.position.set(0, 0, 0);
            piece.rotation.set(0, 0, 0);
            piece.traverse((obj) => {
                if (obj.isMesh) {
                    obj.material = obj.material.clone();
                    obj.material.side = THREE.DoubleSide;
                }
                obj.userData.armor = true;
            });
            return piece;
        }

        function applyArmorTune(piece, partId) {
            const tune = (typeof ARMOR_TUNE !== 'undefined' && ARMOR_TUNE[partId]) ? ARMOR_TUNE[partId] : {};
            piece.scale.multiplyScalar(Number(tune.s) || 1);
            piece.position.set(Number(tune.x) || 0, Number(tune.y) || 0, Number(tune.z) || 0);
        }

        function armorNode(designId, name) {
            const pieces = armorTemplates[designId];
            const scene = pieces ? pieces[name] : null;
            if (!scene) return null;
            return scene.getObjectByName(name) || scene;
        }

        function shoulderArmorCenterZ(piece) {
            piece.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(piece);
            return box.isEmpty() ? 0 : box.getCenter(new THREE.Vector3()).z;
        }

        function alignShoulderArmor(replacements) {
            const left = replacements.find((entry) => entry.name === 'upperArmL');
            const right = replacements.find((entry) => entry.name === 'upperArmR');
            if (!left || !right) return;
            // Algunas piezas bilaterales vienen espejeadas con otro pivote.
            const leftCenter = shoulderArmorCenterZ(left.copy);
            const rightCenter = shoulderArmorCenterZ(right.copy);
            right.copy.position.z -= leftCenter + rightCenter;
        }

        function applyArmor(character, part, design) {
            if (!character.armorCopies) character.armorCopies = [];
            if (design.id === 'Recluta' && part.id === 'torso') part={...part,replace:['torso','pelvis']};
            coveredParts(character,part.id,design.id,armorNode(design.id,part.id==='cabeza'?'casco':'torso'));
            // Reemplazar piezas por nombre.
            const replacements = [];
            (part.replace || []).forEach((name) => {
                const original = character.parts ? character.parts[name] : null;
                const node = armorNode(design.id, name);
                if (!original || !node) return;
                original.visible = false;
                const copy = cloneArmorPiece(node);
                if (!nativeDesign(design.id)) applyArmorTune(copy, part.id);
                replacements.push({ name: name, original: original, copy: copy, part: name });
            });
            alignShoulderArmor(replacements);
            replacements.forEach((entry) => {
                entry.original.parent.add(entry.copy);
                character.armorCopies.push({ original: entry.original, copy: entry.copy });
            });
            (part.attach || []).forEach((entry) => {
                const group = character[entry.group];
                const node = armorNode(design.id, entry.node);
                if (!group || !node) return;
                const copy = cloneArmorPiece(node);
                if (!nativeDesign(design.id)) applyArmorTune(copy, part.id);
                group.add(copy);
                attachHandItem(character,entry.node,copy,design.id);
                character.armorCopies.push({ original:null, copy });
            });
        }

        function refreshPlayerArmor(p) {
            if (!p || !p.character) return;
            const list = equippedArmorFor(p.id);
            const signature = outfitSignature(list);
            if (p.armorSignature === signature) return;
            p.armorSignature = signature;
            clearPlayerArmor(p.character);
            list.forEach((item) => {
                const part = armorPartById(item.armorPart);
                const design = armorDesignById(item.armorDesign);
                if (!part || !design) return;
                requestArmor(item);
                applyArmor(p.character, part, design);
            });
            enableShadows(p.character.root);
        }

        function angleDelta(a, b) {
            let d = a - b;
            while (d > Math.PI) d -= Math.PI * 2;
            while (d < -Math.PI) d += Math.PI * 2;
            return d;
        }

        function isSupportSpell(skill) {
            return !!skill && (skill.buff || skill.targetMode==='ally' || skill.targetMode==='party' ||
                (skill.heal>0 && !skill.damage && skill.targetMode!=='circle'));
        }

        // La preparación termina al aplicar el efecto. El gesto se relaja después.
        function startBuffGesture(durSec) {
            const me = players[myId];
            if (!me) return;
            const dur = durSec>0 ? durSec+.24 : BUFF_CAST_TIME;
            me.aimHoldUntil=0;
            me.skillFacing=null;
            me.aimSent=null;
            me.buffCastAt = serverNow();
            me.buffCastDur = dur;
            if (myRef) myRef.update({ aim:null, buffCast: me.buffCastAt, buffCastDur: dur });
        }

        // Gesto de "trabajo con las manos" (crear/formar algo con las dos manos):
        // se usa al recoger un item y al colocarlo; dura lo del proceso o 0.6 s.
        // Se sincroniza (players/<id>/handsWork + handsWorkDur).
        function startHandsGesture(durSec) {
            const me = players[myId];
            if (!me) return;
            const dur = Math.max(0.15, Number(durSec) || 0.6);
            me.handsWorkAt = serverNow();
            me.handsWorkDur = dur;
            if (myRef) myRef.update({ handsWork: me.handsWorkAt, handsWorkDur: dur });
        }

        // Sincronizar el golpe elegido para que todos vean la misma secuencia.
        function startPunchGesture(durSec,hook=false) {
            const me = players[myId];
            if (!me) return;
            const dur = Math.max(0.2, Number(durSec) || 0.4);
            if(me.character?.twoHanded){
                me.punchSide=({alto:'barrido',barrido:'vuelta'})[me.punchSide] || 'alto';
            } else {
                const side=me.punchSide==='R' || me.punchSide==='hookR' ? 'L' : 'R';
                me.punchSide=hook?'hook'+side:side;
            }
            me.punchAt = serverNow();
            me.punchDur = dur;
            if (myRef) myRef.update({ punch: me.punchAt, punchDur: dur, punchSide: me.punchSide });
        }

        function easePose(t) {
            t=Math.max(0,Math.min(1,t));
            return t*t*(3-2*t);
        }

        // El disparo conserva el brazo extendido durante la subida y 500 ms más.
        function rangedPose(c,charging,age,step){
            const active=charging || age<1050;
            const approach=(value,target,seconds)=>value+Math.max(-step/seconds,Math.min(step/seconds,target-value));
            c.shotWeight=approach(c.shotWeight||0,active?1:0,active ? .09 : .18);
            if(!c.shotWeight){
                c.shotBend=c.shotDrop=0;
                return;
            }
            if(!active) return;
            c.shotBend=approach(c.shotBend||0,charging || age<100 ? 0 : 1,.1);
            c.shotDrop=approach(c.shotDrop||0,charging || age<700 ? 0 : 1,.23);
        }

        function applyPunchAnimation(c,u,side) {
            if(c.twoHanded) return applyBladeAttack(c,u,side);
            if(side==='hookR' || side==='hookL') return applyHook(c,u,side.slice(-1));
            if(c.weapon && !c.cannon && !c.staff) return applyHook(c,u,side);
            // Preparación corta, extensión rápida, retroceso y vuelta a guardia.
            const load=easePose(u/.21)*(1-easePose((u-.21)/.22));
            const strike=easePose((u-.18)/.27)*(1-easePose((u-.51)/.49));
            const weight=load+strike;
            const right=side!=='L', sign=right?-1:1;
            const arm=right?c.shoulderR:c.shoulderL, elbow=right?c.elbowR:c.elbowL;
            const guard=right?c.elbowL:c.elbowR;
            arm.rotation.z+=(1.55-arm.rotation.z)*strike-.35*load;
            arm.rotation.y+=sign*.18*strike;
            elbow.rotation.z+=(.12-elbow.rotation.z)*strike+.66*load;
            guard.rotation.z+=(1.72-guard.rotation.z)*.85*weight;
            const torque=sign*(.46*strike-.2*load);
            c.torsoG.rotation.y+=torque;
            c.pelvisG.rotation.y+=.36*torque;
            c.headG.rotation.y-=.7*torque;
            c.torsoG.rotation.z-=.14*strike;
        }

        function turnStrike(c,angle){
            c.pelvisG.rotation.y+=angle*.45;
            c.torsoG.rotation.y+=angle*.55;
            c.headG.rotation.y-=angle*.78;
        }

        function applyHook(c,u,side){
            const right=side!=='L', sign=right?1:-1;
            const arm=right?c.shoulderR:c.shoulderL, elbow=right?c.elbowR:c.elbowL;
            const weight=easePose(u/.25)*(1-easePose((u-.68)/.32));
            const sweep=easePose((u-.24)/.44);
            turnStrike(c,sign*(.56-1.24*sweep)*weight);
            if(right){c.swingYaw=(.46-1.58*sweep)*weight;c.weaponPose=weight;}
            arm.rotation.z+=(Math.PI/2-arm.rotation.z)*weight;
            arm.rotation.y+=(sign*(1.18-.9*sweep)-arm.rotation.y)*weight;
            arm.rotation.x*=1-weight;
            elbow.rotation.z*=1-weight;
            elbow.rotation.x=-sign*Math.PI/2*weight;
        }

        function applyBladeAttack(c,u,side){
            const back=side==='vuelta', high=side!=='barrido' && !back;
            const weight=easePose(u/.31)*(1-easePose((u-.73)/.27));
            const sweep=easePose((u-.3)/.43);
            const arc=(back?1:-1)*(1-2*sweep);
            const arm=c.shoulderR.rotation, elbow=c.elbowR.rotation;
            const pitch=high ? 2.24-1.89*sweep : 1.66-.62*sweep;
            arm.set(.09,-.36,.62);
            elbow.z=1.18;
            arm.z+=(pitch-arm.z)*weight;
            arm.y+=((high?-.64:-.65+.21*arc)-arm.y)*weight;
            arm.x*=1-weight;
            elbow.z+=((high?1.08:1.14)-elbow.z)*weight;
            turnStrike(c,high?0:.92*arc*weight);
            c.weaponPose=weight;
            c.swingYaw=high?0:1.53*arc*weight;
            c.swingTilt=(high?-.68+2.24*sweep:1.24)*weight;
            if(back){
                c.releaseGrip=c.bladeRoll=weight;
                c.elbowL.rotation.z+=(1.95-c.elbowL.rotation.z)*weight;
            }
        }

        // El tobillo describe una fase de apoyo y un arco de recuperación.
        // Resolver el triángulo de muslo y tibia conserva el largo de cada hueso.
        // Fase, muslo, flexión de rodilla e inclinación del pie en radianes.
        // La pierna queda extendida atrás durante el primer tramo del vuelo.
        const runFlight=[
            [0,   -.64, .54,-1.04],
            [.06, -.64, .54,-1.04],
            [.18, -.12,1.83,-1.22],
            [.30,  .55,2.03,-.89],
            [.43, 1.00,1.79, -.39],
            [.50, 1.12,1.55, -.21],
            [.57, .94,1.08, -.02]
        ];
        // Interpolación cúbica con tangentes compartidas. Solo frenamos en los
        // extremos de cada giro, sin pausas entre las poses intermedias.
        function flightAngle(i,t,k){
            const a=runFlight[i], b=runFlight[i+1];
            const prev=runFlight[i-1]||a, next=runFlight[i+2]||b;
            const delta=b[k]-a[k], duration=b[0]-a[0];
            const m0=(a[k]-prev[k])*delta>0 ? duration*(b[k]-prev[k])/(b[0]-prev[0]) : 0;
            const m1=(next[k]-b[k])*delta>0 ? duration*(next[k]-a[k])/(next[0]-a[0]) : 0;
            return a[k]+delta*easePose(t)+t*(1-t)*((1-t)*m0-t*m1);
        }
        // Caminata sin fase aérea. El pie de apoyo recorre la mitad de la zancada
        // a velocidad constante y el otro vuelve por delante con la suela nivelada.
        function poseWalkingLeg(hip,knee,shoe,phase,amp,height,stance){
            const cycle=(phase/(2*Math.PI))%1;
            const swing=cycle<.5;
            const progress=swing?easePose(cycle*2):2-2*cycle;
            const x=stance*(1-amp)+amp*.58*(progress-.5);
            const lift=swing?.085*Math.sin(phase)**2*amp:0;
            const down=height-.15-lift;
            const reach=Math.min(.799,Math.hypot(x,down));
            const bend=Math.acos(Math.max(-1,(reach*reach-.46*.46-.34*.34)/(2*.46*.34)));
            const upper=Math.atan2(x,down)+Math.atan2(.34*Math.sin(bend),.46+.34*Math.cos(bend));
            hip.rotation.z=upper;
            knee.rotation.z=-bend;
            shoe.rotation.z=bend-upper;
        }
        function poseLeg(hip,knee,shoe,phase,amp,height,stance,reverse=0) {
            const cycle=(phase/(2*Math.PI))%1;
            const x=stance*(1-amp)+amp*Math.max(-.31,Math.min(.31,(.75-cycle)*2.65));
            const down=height-.15;
            const reach=Math.min(.799,Math.hypot(x,down));
            let bend=Math.acos(Math.max(-1,Math.min(1,(reach*reach-.46*.46-.34*.34)/(2*.46*.34))));
            let upper=Math.atan2(x,down)+Math.atan2(.34*Math.sin(bend),.46+.34*Math.cos(bend));
            let foot=0;
            // En apoyo resolvemos la posición del tobillo contra el suelo.
            // Al despegar, las poses de vuelo pasan a dirigir las articulaciones.
            if(cycle<.66 || cycle>.84){
                let i=0;
                while(i<runFlight.length-2 && cycle>runFlight[i+1][0]) i++;
                const a=runFlight[i], b=runFlight[i+1];
                const f=Math.max(0,Math.min(1,(cycle-a[0])/(b[0]-a[0])));
                const takeoff=cycle>.84;
                const weight=amp*(takeoff?easePose((cycle-.84)/.14):easePose((.66-cycle)/.09));
                const pose=k=>takeoff?runFlight[0][k]:flightAngle(i,f,k);
                upper+=(pose(1)-upper)*weight;
                bend+=(pose(2)-bend)*weight;
                foot=pose(3)*weight;
            }
            if(reverse>0){
                // Al retroceder el pie de apoyo viaja hacia delante. El otro
                // recoge la punta y busca el suelo detrás, con la rodilla baja.
                const lift=Math.max(0,Math.sin(phase));
                const fore=.32*Math.cos(phase), drop=down-.12*lift*lift;
                const length=Math.min(.799,Math.hypot(fore,drop));
                const kneeAngle=Math.acos(Math.max(-1,(length*length-.46*.46-.34*.34)/(2*.46*.34)));
                const hipAngle=Math.atan2(fore,drop)+Math.atan2(.34*Math.sin(kneeAngle),.46+.34*Math.cos(kneeAngle));
                upper+=(hipAngle-upper)*reverse;
                bend+=(kneeAngle-bend)*reverse;
                foot+=(-.29*lift-foot)*reverse;
            }
            hip.rotation.z=upper;
            knee.rotation.z=-bend;
            shoe.rotation.z=bend-upper+foot;
        }

        function poseDefeat(c,elapsed) {
            const collapse=easePose(elapsed/.38),fall=easePose((elapsed-.18)/.5);
            c.pelvisG.position.y=.92-.42*collapse-.32*fall;
            c.pelvisG.rotation.set(0,0,-1.45*fall);
            c.torsoG.rotation.set(0,0,-.5*collapse+.42*fall);
            c.headG.rotation.set(0,0,-.28*collapse+.36*fall);
            c.hipL.rotation.z=1.12*collapse-.94*fall;
            c.hipR.rotation.z=.83*collapse-.7*fall;
            c.kneeL.rotation.z=-2.1*collapse+1.78*fall;
            c.kneeR.rotation.z=-2.25*collapse+2.1*fall;
            c.shoulderL.rotation.set(-.64*fall,0,.8*collapse+.87*fall);
            c.shoulderR.rotation.set(.72*fall,0,.75*collapse+.79*fall);
            c.elbowL.rotation.z=c.elbowR.rotation.z=.6*collapse;
        }

        function updateFacing(p, step, walking, movement, aimHold) {
            const local = p.id === myId;
            const stopped = p.wasWalking && walking === null;
            p.wasWalking = walking !== null;
            if (local) {
                const prev = p.standYaw;
                if (walking !== null) p.standYaw = null;
                else if (Number.isFinite(p.skillFacing)) p.standYaw = p.skillFacing;
                else if (stopped && aimHold && Number.isFinite(p.aimYaw)) p.standYaw = p.aimYaw;
                p.skillFacing = null;
                if (myRef && prev !== p.standYaw) myRef.update({standYaw:p.standYaw});

            }
            // Una banda de 5° a cada lado evita alternar entre carreras al
            // apuntar justo en el límite lateral. La mira nunca se restringe.
            const direction=movement ?? walking;
            const moving=walking!==null && Number.isFinite(direction);
            const angle=moving && aimHold && Number.isFinite(p.aimYaw) ? angleDelta(p.aimYaw,direction) : 0;
            p.backpedal=Math.abs(angle)>Math.PI/2+(p.backpedal ? -.087 : .087);
            let feet=walking===null && Number.isFinite(p.standYaw)?p.standYaw:direction;
            if(p.backpedal) feet+=Math.sign(angle)*Math.PI;
            if(Number.isFinite(feet)){
                const delta=angleDelta(feet,p.mesh.rotation.y);
                p.mesh.rotation.y+=delta*(1-Math.exp(-step*RUN_TUNE.turnSpeed));
            }
            const reverse=moving?Math.max(0,-Math.cos(p.mesh.rotation.y-direction)):0;
            p.backWeight=(p.backWeight||0)+(reverse-(p.backWeight||0))*(1-Math.exp(-step*18));
        }

        function updatePlayerAnimation(p, dt, now=serverNow()) {
            if (!p || !p.character) return;
            const c = p.character;
            const t = RUN_TUNE;
            const step = dt > 0 ? dt : 1 / 60;
            const dx = p.x - p.lastPosX;
            const dz = p.z - p.lastPosZ;
            const dist = Math.hypot(dx, dz);
            const speed = dist / step;
            p.lastPosX = p.x;
            p.lastPosZ = p.z;

            const movement = dist > .0005 ? Math.atan2(-dz,dx) : null;
            const local=p.id===myId;
            const targetAmp=speed>.12?Math.min(1,speed/2.85):0;
            p.runAmp += (targetAmp-p.runAmp)*(1-Math.exp(-step*(targetAmp?11:15)));
            const amp=p.runAmp;
            const buffAt=Number(local?p.buffCastAt:p.syncedBuffCast)||0;
            const buffDur=Number(local?p.buffCastDur:p.syncedBuffCastDur)||BUFF_CAST_TIME;
            const elapsed=(now-buffAt)/1000;
            const channel=buffAt>0 && elapsed>=0 && elapsed<buffDur;
            const charge=local ? casting : p.charge;
            const aimingCast=charge?.ranged && now<(local?charge.endsAt:charge.end);
            if(local && aimingCast){
                const plan=charge.plan;
                const target=plan.point || (globalThis.arenaMode?players:enemies)[plan.id];
                if(target) p.skillFacing=p.aimYaw=Math.atan2(p.z-target.z,target.x-p.x);
            }
            const age=p.rangedAt && !aimingCast ? now-p.rangedAt : Infinity;
            if(aimingCast) p.rangedAt=0;
            if(aimingCast || age<1050 || c.shotWeight) rangedPose(c,aimingCast,age,step);
            const shot=easePose(c.shotWeight||0);
            const remoteAiming=!local && Number.isFinite(p.syncedAim?.yaw);
            const aimHold=!channel && (aimingCast || age<895 || remoteAiming || (local && performance.now()<(p.aimHoldUntil||0)));
            if(remoteAiming) p.aimYaw=p.syncedAim.yaw;
            updateFacing(p,step,p.id===myId ? walkingYaw(p) : movement,movement,aimHold);
            if (p.id === myId && myRef) {
                const yaw = aimHold ? (p.aimYaw || 0) : null;
                if (yaw === null) {
                    if (p.aimSent !== null) {
                        p.aimSent = null;
                        myRef.update({ aim: null });
                    }
                } else if (p.aimSent == null || Math.abs(angleDelta(yaw, p.aimSent)) > 0.08) {
                    p.aimSent = yaw;
                    myRef.update({ aim: { yaw: Math.round(yaw * 100) / 100 } });
                }
            }
            p.aimAmount = p.aimAmount || 0;
            p.aimAmount += ((aimHold ? 1 : 0) - p.aimAmount) * (1 - Math.exp(-step * t.aimSpeed));
            const aimA=p.aimAmount;
            p.idlePhase=(p.idlePhase||0)+step;
            const breathe=Math.sin(p.idlePhase*1.9),idle=1-amp;

            // Absorción de la última pisada sin congelar el giro ni la acción.
            if (local && targetAmp===0 && amp>.34 && !p.brakeAt) {
                p.brakeAt=now;
                p.brakeFront=Math.cos(p.runPhase)>0?-1:1;
                if (myRef) myRef.update({brake:now});
            }
            if (!local && p.syncedBrake && p.brakeSynced!==p.syncedBrake) {
                p.brakeSynced=p.syncedBrake;
                p.brakeAt=Number(p.syncedBrake);
                p.brakeFront=Math.cos(p.runPhase)>0?-1:1;
            }
            const braking=(now-(p.brakeAt||0))/1000;
            if (targetAmp>.3 || braking>.42) p.brakeAt=0;
            const brake=p.brakeAt?easePose(braking/.105)*(1-easePose((braking-.105)/.315)):0;
            const rise=p.respawnAt?1-easePose((performance.now()-p.respawnAt)/550):0;
            const dash=local && performance.now()<moveDashUntil;
            p.dashWeight=(p.dashWeight||0)+((dash?1:0)-(p.dashWeight||0))*(1-Math.exp(-step*18));

            // El ciclo sigue el desplazamiento real, limitado ante saltos de red.
            const reverse=amp*p.backWeight;
            const walking=(p.npc || p.isEnemy) && speed<2.1;
            const walkAmp=Math.min(1,amp*2.85/1.1);
            const strideLength=Math.max(.85,Math.min(2.15,t.strideDist*.72))*(1-.23*reverse);
            const advance=walking?Math.min(dist/1.16,step*1.85)*2*Math.PI:Math.min(dist/strideLength,step*4.2)*.84*Math.PI;
            p.runPhase=(p.runPhase+advance)%(2*Math.PI);
            // Ralentizar el gesto en el punto más alto sin frenar el apoyo del pie.
            const phase=walking?p.runPhase:p.runPhase-(1-reverse)*(.15*Math.sin(2*p.runPhase)+.075*Math.sin(4*p.runPhase));
            const reach=Math.cos(phase),sway=Math.sin(phase);
            const pulse=channel?Math.sin(elapsed*5):0;
            const lift=channel?easePose(elapsed/Math.min(.26,buffDur*.38))*(1-easePose((elapsed-buffDur+.24)/.24)):0;
            const open=channel?easePose((elapsed-buffDur+.47)/.23):0;
            p.supportWeight=(p.supportWeight||0)+(lift-(p.supportWeight||0))*(1-Math.exp(-step*26));
            const spell=p.supportWeight;
            const job=p.id && typeof stationJobs!=='undefined' && stationJobs.get('manual_'+p.id);
            const recycling=job?.manual && !job.pausedAt && now<job.end && !movement && !aimHold && !channel && !p.punchAt;
            const workStart=recycling?job.start:(local?p.handsWorkAt:p.syncedHandsWork)||0;
            const workDur=recycling?job.duration/1000:(local?p.handsWorkDur:p.syncedHandsWorkDur)||.6;
            const workTime=(now-workStart)/1000;
            const work=workStart?easePose(workTime/.13)*easePose((workDur-workTime)/.17)*(1-spell):0;
            // Impulso al extender la zancada y compresión al apoyar el pie.
            const bounce=walking?walkAmp*(-.037+.036*sway*sway):amp*(.093-.17*sway*sway)-reverse*(.128-.123*sway*sway);
            const height=.929+idle*.006*breathe+bounce
                -.112*brake-.16*rise-.043*work-.065*p.dashWeight-.025*spell*(1-open);
            c.pelvisG.position.y=height;
            c.pelvisG.position.z=.022*amp*sway+.01*idle*Math.sin(p.idlePhase*.85);
            // La cadera acompaña la pierna adelantada y los hombros giran al lado opuesto.
            const freeRun=amp*(1-aimA)*(1-spell)*(1-work);
            const hipTurn=-.10*freeRun*reach;
            const shoulderTurn=.21*freeRun*Math.cos(phase-.16);
            c.pelvisG.rotation.set(.038*amp*sway,hipTurn,0);
            const stance=.045+(p.brakeFront||1)*.17*brake+.034*aimA;
            c.hipL.position.z=t.hipSpread+.025*idle;
            c.hipR.position.z=-c.hipL.position.z;
            const leg=walking?poseWalkingLeg:poseLeg;
            leg(c.hipL,c.kneeL,c.shoeL,phase,walking?walkAmp:amp,height,stance,reverse);
            leg(c.hipR,c.kneeR,c.shoeR,phase+Math.PI,walking?walkAmp:amp,height,-stance,reverse);

            const aimBase=Number.isFinite(p.aimYaw)?p.aimYaw:p.mesh.rotation.y;
            const fullAim=angleDelta(aimBase,p.mesh.rotation.y);
            // Al pasar por detrás, conservar el lado de entrada hasta salir de
            // la pequeña zona muerta. El disparo mantiene la dirección exacta.
            const rear=Math.abs(fullAim)>Math.PI-.06;
            if(!rear || !p.aimSide) p.aimSide=Math.sign(fullAim);
            const poseAim=rear?p.aimSide*Math.abs(fullAim):fullAim;
            const aimDelta=Math.max(-Math.PI/2,Math.min(Math.PI/2,poseAim));
            const twist=Math.max(-1.02,Math.min(1.02,aimDelta));
            const armYaw=(aimDelta-twist)*aimA;
            // En este rig el brazo del arma es R (lado -Z). Al girar al oeste
            // se abre desde el hombro. Al cruzar al este cede un poco el codo.
            const west=Math.max(0,poseAim-Math.PI/2)*aimA;
            const east=easePose((-poseAim-Math.PI/2)/(Math.PI/2))*aimA;
            const lean=.045+amp*(.405-.305*aimA)-.19*reverse+.17*brake+.26*work+.26*p.dashWeight+.16*rise;
            c.torsoG.rotation.set(-.065*sway*amp*(1-aimA),twist*aimA+shoulderTurn-hipTurn,
                -lean+.014*idle*breathe+.105*spell*open);
            c.headG.rotation.set(.023*sway*amp,armYaw-.85*shoulderTurn+.035*idle*Math.sin(p.idlePhase*.77),
                lean*.76-.105*freeRun-.16*work-.16*spell*(1-open)+.019*breathe);
            c.shoulderL.position.z=t.shoulderSpread;
            c.shoulderR.position.z=-t.shoulderSpread;
            c.shoulderL.position.y=c.shoulderR.position.y=.46+.006*idle*breathe+.027*spell;

            // Brazos opuestos a la zancada. En apoyo juntan las manos, cargan y se abren.
            for (const side of [1,-1]) {
                const left=side===1;
                const arm=left?c.shoulderL:c.shoulderR;
                const elbow=left?c.elbowL:c.elbowR;
                const swing=side*Math.cos(phase-.22);
                let pitch=.055+.024*breathe+amp*(-.10+.52*swing)+brake*.23;
                let yaw=0,bend=.32+.035*breathe+amp*(1.03+.12*swing);
                let spread=.13+.05*amp;
                pitch+=((left ? .92 : 1.55)-pitch)*aimA;
                bend+=((left ? 1.1 : .21)-bend)*aimA;
                if(left){
                    yaw=.49*aimA-.14*east;
                    bend+=.23*east;
                } else {
                    yaw=armYaw+west-.19*east;
                    pitch-=.15*east+.10*west;
                    bend+=.15*east;
                }
                spread+=(.09-spread)*aimA;
                pitch+=(1.08+.08*side*Math.sin(workTime*10)-pitch)*work;
                bend+=(1.15+.22*side*Math.cos(workTime*10)-bend)*work;
                yaw+=(side*.34-yaw)*work;
                if(recycling){
                    // La izquierda sujeta la pieza y la derecha gira y tira de ella.
                    const turn=Math.sin(workTime*7.5),pull=Math.max(0,Math.sin(workTime*3.75))**4;
                    pitch+=work*(left?-.08:.12*turn+.19*pull);
                    bend+=work*(left?.08:-.27*pull);
                    spread+=work*(left?-.08:.11*turn);
                    yaw+=work*(left?.15:-.14+.3*pull);
                }
                pitch+=(.69+.23*side+.07*pulse+.63*open-pitch)*spell;
                bend+=(1.53-.12*side-.78*open-bend)*spell;
                yaw+=(side*(.47-.76*open)-yaw)*spell;
                spread+=(.06+.29*open-spread)*spell;
                // La derecha entra bajo el cargador y se abre al levantar el arma.
                const support=left || !shot || !c.weapon ? 0 : shot*(1-easePose(c.shotBend));
                if(shot){
                    const bendShot=.65*easePose(c.shotBend);
                    const lift=Math.PI/2-.46*bendShot-1.08*easePose(c.shotDrop);
                    pitch+=(lift-pitch)*shot;
                    bend+=(bendShot-bend)*shot;
                    const forward=angleDelta(aimDelta,c.torsoG.rotation.y+c.pelvisG.rotation.y);
                    yaw+=(Math.max(-.95,Math.min(.95,forward))-yaw)*shot;
                    spread*=1-shot;
                }
                arm.rotation.set(-side*spread,yaw-.5*support,pitch-.13*support);
                elbow.position.x=-.015+t.elbowFwd;
                elbow.rotation.set(-Math.PI/4*support,0,bend);
            }

            const punchAt = p.id === myId ? (Number(p.punchAt) || 0) : (Number(p.syncedPunch) || 0);
            const punchSide = p.id === myId ? (p.punchSide || 'R') : (p.syncedPunchSide || 'R');
            c.weaponPose=c.swingYaw=c.swingTilt=c.releaseGrip=c.bladeRoll=0;
            let striking=false;
            if (punchAt) {
                const punchDurRaw = p.id === myId ? (Number(p.punchDur) || 0) : (Number(p.syncedPunchDur) || 0);
                const punchDur = punchDurRaw > 0 ? punchDurRaw : 0.4;
                const punchElapsed = (now - punchAt) / 1000;
                if(c.twoHanded) c.gripUntil=punchAt+punchDur*1000+2000;
                if (punchElapsed >= punchDur) { if (p.id === myId) { p.punchAt = 0; p.punchDur = 0; } }
                else if(punchElapsed>=0) {
                    striking=true;
                    applyPunchAnimation(c, punchElapsed / punchDur, punchSide);
                }
            }
            const shotAge=performance.now()-(p.castAt||-10000);
            const recoil=!shot && shotAge>=0 && shotAge<320 ? Math.sin(shotAge*Math.PI/320) : 0;
            const combat=aimHold || shot || channel || striking || shotAge<1300 || p.combatUntil>now;
            const dodge=combat ? idle*Math.sin(now*.0042)*.052 : 0;
            c.pelvisG.position.z+=dodge;
            c.torsoG.rotation.x+=dodge*.85;
            c.torsoG.rotation.y+=recoil*(Math.sin((p.castAt||0)*.023)*.13);
            c.shoulderR.rotation.z+=recoil*.17;
            if(c.weapon){
                const parked=recycling || work>0 || (!combat && !c.displayGrip &&
                    (c.twoHanded ? !(now<c.gripUntil) : amp<.1 || c.cannon || c.staff));
                // Soltar desde el hombro, sin llevar el codo detrás del torso.
                if(recycling || work>0){
                    c.stow=c.holstered=1;
                }else if((c.twoHanded || c.staff) && parked){
                    c.stow=Math.min(1,(c.stow||0)+step/.46);
                    c.holstered=c.stow>=.55?1:0;
                }else{
                    c.stow=0;
                    c.holstered+=(Number(parked)-c.holstered)*(1-Math.exp(-step*19));
                }
                if(c.holstered<.005) c.holstered=0;
                c.bladeTilt=striking?c.swingTilt:.41*amp+.64*recoil;
                if((c.twoHanded || (c.staff && c.stow>0)) && !recycling && !work && !striking && !channel && !c.shotWeight){
                    const lift=easePose(c.stow/.55);
                    const run=c.staff || aimHold ? 0 : c.shoulderCarry ? 1 : easePose(amp/.75);
                    const reach=Math.max(run,lift);
                    const weight=1-easePose((c.stow-.55)/.45);
                    const arm=c.shoulderR.rotation,elbow=c.elbowR.rotation;
                    arm.x+=(.09-arm.x)*weight;
                    arm.y+=((twist*.12-.36)*(1-reach)+.17*reach-arm.y)*weight;
                    arm.z+=(.62+.2*aimA+.79*reach-arm.z)*weight;
                    elbow.z+=(1.18-.32*aimA+1.24*reach-elbow.z)*weight;
                    const bounce=.065*Math.sin(phase*2)*run*weight*(1-lift);
                    elbow.z+=bounce;
                    c.bladeTilt+=(-Math.PI/2-.26-c.bladeTilt)*reach-bounce;
                    c.weaponPose=c.staff?0:reach;
                    c.releaseGrip=Math.max(reach,1-weight);
                }
            }
            alignWeapon(c,(aimHold?aimDelta:aimDelta*aimA)+c.swingYaw,striking?0:shot);
            if(c.weapon && c.holstered) carryWeapon(c);
            if(c.weapon && c.twoHanded && c.holstered<.15 && !channel && !recycling && !shot) supportGrip(c);
        }

// Todas las piezas de un mismo slot se montan juntas cuando termina la carga.
const armorRequests = new Map();
function loadArmorPiece(design, name) {
    const key = design.id + '/' + name;
    if (armorRequests.has(key)) return armorRequests.get(key);
    const source = design.parts?.[name];
    if (!source) return Promise.resolve();
    const loader = new THREE.GLTFLoader();
    const task = new Promise((resolve, reject) => {
        const loaded = gltf => {
            const templates = armorTemplates[design.id] ||= {};
            templates[name] = gltf.scene;
            resolve();
        };
        if (design.urls) loadGameModel(loader,source).then(loaded,reject);
        else loader.parse(base64ToArrayBuffer(source), '', loaded, reject);
    }).catch(error => {
        armorRequests.delete(key);
        console.warn('Pieza no disponible',key,error);
    });
    armorRequests.set(key, task);
    return task;
}

const requestedSlots = new Map();
function requestArmor(item) {
    const design = armorDesignById(item.armorDesign);
    const key = item.armorDesign + '/' + item.armorPart;
    if (!design) return;
    if (requestedSlots.has(key)) return requestedSlots.get(key);
    const names=worldArmorPartNames(item).filter(name=>design.parts[name]);
    const ready = Promise.all(names.map(name => loadArmorPiece(design, name))).then(() => {
        refreshAllArmor(true);
        updateWorldItemMeshes();
        if(names.some(name=>!armorNode(design.id,name))) requestedSlots.delete(key);
    });
    requestedSlots.set(key,ready);
    return ready;
}

// La ficha comparte las plantillas GLB, sin modificar la pose del jugador en la sala.
function drawCharacterPortrait(player,leave=false,portraitId='character-portrait'){
    const source=player?.character;
    const canvas=document.getElementById(portraitId);
    let characterPortrait=canvas?.portraitView;
    if(!canvas || !source || (!leave && canvas.parentElement.hidden)) return;
    const now=performance.now();
    if(!leave && characterPortrait && !canvas.hidden && now-characterPortrait.last<1000/30) return;
    if(!characterPortrait){
        const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});
        renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
        renderer.outputEncoding=THREE.sRGBEncoding;
        const scene=new THREE.Scene();
        const camera=new THREE.OrthographicCamera(-1,1,1,-1,.01,20);
        const light=new THREE.DirectionalLight(0xffefd9,1.35);
        light.position.set(4,6,3);
        const rim=new THREE.DirectionalLight(0x8bdfff,1.5);
        rim.position.set(-3,3,-2);
        scene.add(light,rim,new THREE.HemisphereLight(0xf5fcff,0xb2bec9,1.5));
        canvas.portraitView=characterPortrait={scene,camera,renderer,last:now};
    }
    const view=characterPortrait;
    if(view.source!==source || view.equipment!==source.armorCopies){
        if(view.rig){
            view.scene.remove(view.rig.root);
            clearPlayerArmor(view.rig);
            view.rig.flashMats.forEach(material=>material.dispose());
        }
        const rig=buildCharacter(player);
        for(const item of equippedArmorFor(player.id)){
            const part=armorPartById(item.armorPart), design=armorDesignById(item.armorDesign);
            if(part && design) applyArmor(rig,part,design);
        }
        rig.shoulderL.rotation.x=-.13;
        rig.shoulderR.rotation.x=.13;
        rig.elbowL.rotation.z=.24;
        rig.elbowR.rotation.z=.24;
        alignWeapon(rig);
        view.scene.add(rig.root);
        view.rig=rig;
        view.source=source;
        view.equipment=source.armorCopies;
        view.height=new THREE.Box3().setFromObject(rig.root).max.y;
        view.width=0;
        rig.root.rotation.y=.35;
    }
    if(leave){
        const {rig,camera,renderer}=view,output=document.getElementById('leave-portrait');
        const pose=[rig.root,rig.shoulderR,rig.elbowR].map(n=>n.rotation.clone());
        const finger=new THREE.Mesh(new THREE.BoxGeometry(.064,.18,.064),new THREE.MeshStandardMaterial({color:0xf7ce9b}));
        finger.position.set(0,-.405,-.04);
        rig.elbowR.add(finger);
        rig.root.rotation.y=.12;
        const weapon=rig.weapon,visible=weapon?.visible;
        if(weapon) weapon.visible=false;
        rig.shoulderR.rotation.set(.2,.48,1.38);
        rig.elbowR.rotation.set(0,0,1.76);
        renderer.setSize(output.width,output.height,false);
        const y=rig.headG.getWorldPosition(new THREE.Vector3()).y-.14;
        Object.assign(camera,{left:-.65,right:.65,bottom:-.488,top:.488});
        camera.position.set(5,y+.18,0);
        camera.lookAt(0,y,0);
        camera.updateProjectionMatrix();
        renderer.render(view.scene,camera);
        const ctx=output.getContext('2d');
        ctx.clearRect(0,0,output.width,output.height);
        ctx.drawImage(canvas,0,0,output.width,output.height);
        rig.elbowR.remove(finger);
        if(weapon) weapon.visible=visible;
        finger.geometry.dispose();
        finger.material.dispose();
        [rig.root,rig.shoulderR,rig.elbowR].forEach((n,i)=>n.rotation.copy(pose[i]));
        view.width=0;
        return;
    }
    canvas.hidden=false;
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(!width || !height) return;
    if(view.width!==width || view.canvasHeight!==height){
        view.width=width;
        view.canvasHeight=height;
        view.renderer.setSize(width,height,false);
        const camera=view.camera;
        const half=Math.max(.55*view.height,.78*height/width);
        camera.top=half;
        camera.bottom=-half;
        camera.right=half*width/height;
        camera.left=-camera.right;
        camera.position.set(5,view.height*.5+.42,0);
        camera.lookAt(0,view.height*.5,0);
        camera.updateProjectionMatrix();
    }
    view.rig.root.rotation.y+=Math.min(100,now-view.last)*Math.PI/10000;
    view.last=now;
    alignWeapon(view.rig);
    view.renderer.render(view.scene,view.camera);
}
