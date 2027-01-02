// Escena de selección. Comparte los GLB del juego, pero cada actor tiene su propio esqueleto.
let welcomeView = null;

function setWelcomeScene(visible) {
    const panel = document.getElementById('welcome-scene');
    document.getElementById('character-inventory').hidden = visible;
    document.getElementById('character-preview').hidden = visible;
    panel.hidden = !visible;
    if (!visible) {
        if (!welcomeView) return;
        clearWelcomeRunner(welcomeView);
        cancelAnimationFrame(welcomeView.frame);
        welcomeView.dispose?.();
        welcomeView.renderer?.dispose();
        document.getElementById('welcome-party').classList.remove('ready');
        welcomeView = null;
        return;
    }
    if (welcomeView && welcomeView.user !== currentUser?.id) {
        setWelcomeScene(false);
        return setWelcomeScene(true);
    }
    if (welcomeView) return;
    welcomeView = { user: currentUser?.id };
    const view=welcomeView;
    startWelcome(view).catch(error=>{
        console.warn('Bienvenida 3D',error);
        view.failed=true;
        finishWelcomeSelection(view,false);
    });
}

function clearWelcomeRunner(view) {
    view.selection=null;
    const runner=view.runner;
    if(!runner) return;
    runner.group.parent?.remove(runner.group);
    clearPlayerArmor(runner.character);
    runner.character.flashMats.forEach(material=>material.dispose());
    view.runner=null;
}

// La selección inicial solo lee el equipo. La conexión a la sala espera a Entrar.
function finishWelcomeSelection(view,appeared){
    if(view!==welcomeView || !view.selection?.loading) return;
    view.selection.loading=false;
    renderCharacterList(characterAccounts);
    if(appeared) globalThis.gameAudio?.characterAppeared();
}

function welcomeOutfit(records,catalog,outfit){
    const gear=[];
    let missing=false;
    for(const record of Object.values(records||{})){
        if(!catalog[record.defId] && !record.armorDesign) missing=true;
        const item=catalog[record.defId] || record;
        if(item.armorPart && item.armorDesign) gear.push(item);
    }
    // Los diseños de expedición y las partidas antiguas pueden faltar en el catálogo inicial.
    if(typeof outfit==='string' && missing){
        for(const part of readOutfit(outfit)) if(!gear.some(g=>g.armorPart===part.armorPart)) gear.push(part);
    }
    return gear;
}
async function selectWelcomeRunner(account) {
    const view=welcomeView;
    if(!view || view.failed || window._gameStarted) return selectCharacter(account);
    if(view.selection?.id===account.id){
        if(!view.selection.loading){
            return selectCharacter(account);
        }
        return;
    }
    clearWelcomeRunner(view);
    const choice=view.selection={id:account.id,loading:true};
    renderCharacterList(characterAccounts);
    try {
        const playerPath='dungeonData/'+Dungeon.lobby(account.id)+'/players/'+account.id+'/';
        const [loaded,equipment,catalog,color,outfit]=await Promise.all([
            view.template ||= loadCharacterTemplate(),
            db.ref('playerEquipment/'+account.id).once('value'),
            catalogReady ? defs : db.ref('defs/items').once('value').then(s=>withStarterGear(s.val())),
            db.ref(playerPath+'color').once('value').then(s=>s.val()).catch(()=>null),
            db.ref(playerPath+'outfit').once('value').then(s=>s.val()).catch(()=>null)
        ]);
        if(view.selection!==choice) return;
        if(!loaded) return finishWelcomeSelection(view,false);
        const complete={...catalog};
        if(!catalogReady){
            globalThis.Expedition?.addRewards(complete,Dungeon.settings.maxLevel);
            for(const [id,base] of Object.entries(Astra.catalog)) complete[id]={...base,...catalog[id]};
        }
        const gear=welcomeOutfit(equipment.val(),complete,outfit);
        await Promise.all(gear.map(requestArmor));
        if(view.selection!==choice) return;
        const runner=welcomeHero("welcome-"+account.id,color);
        dressWelcomeHero(runner,gear);
        view.runner=runner;
    } catch(error) {
        if(view.selection===choice){
            console.warn('Vista previa del personaje',error);
            finishWelcomeSelection(view,false);
        }
    }
}

function welcomeLayout(w,h) {
    const mobile=w<=700;
    const sidebar=mobile ? 0 : document.getElementById('character-sidebar').getBoundingClientRect().right;
    const space=w-sidebar;
    const right=mobile?0:Math.min(300,space*.36);
    return {center:sidebar+(space-right)/2, width:space-right, height:mobile ? h*.54 : h};
}

function welcomeSets(){
    return ARMOR_DESIGNS.filter(({parts})=>parts?.casco && parts.torso && parts.arma);
}

function welcomeHero(id,color='#ffffff'){
    const player={id,color:color||'#ffffff',group:new THREE.Group(),mesh:new THREE.Group(),
        x:0,z:0,lastPosX:0,lastPosZ:0,runPhase:0,runAmp:0,health:100};
    player.character=buildCharacter(player);
    player.mesh.add(player.character.root);
    player.mesh.rotation.y=-Math.PI/2;
    player.group.add(player.mesh);
    return player;
}

function dressWelcomeHero(player,gear){
    const c=player.character;
    clearPlayerArmor(c);
    for(const item of gear){
        const part=armorPartById(item.armorPart),design=armorDesignById(item.armorDesign);
        if(part && design) applyArmor(c,part,design);
    }
    c.gripUntil=c.twoHanded?Infinity:0;
    enableShadows(c.root);
}

// La cámara sigue su recorrido, pero las dos manos conservan el mismo agarre
// aunque el modelo entrante normalmente requiera la mano de apoyo.
function welcomeDisplayPose(c){
    c.shoulderR.rotation.set(.13,-.15,.46);
    c.elbowR.rotation.set(0,0,1.06);
    c.shoulderL.rotation.set(-.13,.15,.46);
    c.elbowL.rotation.set(0,0,1.06);
    c.holstered=c.stow=c.bladeTilt=c.weaponPose=c.bladeRoll=0;
    alignWeapon(c,0,0,0);
}

// Medir las suelas visibles en la pose actual, incluidas las botas de cada set.
function welcomeFooting(group,rig){
    let low=Infinity;
    function sole(node){
        if(!node.isMesh) return;
        const pos=node.geometry.attributes.position,m=node.matrixWorld.elements;
        for(let i=0;i<pos.count;i++){
            low=Math.min(low,m[1]*pos.getX(i)+m[5]*pos.getY(i)+m[9]*pos.getZ(i)+m[13]);
        }
    }
    for(const foot of [rig.shoeL,rig.shoeR]){
        foot.updateWorldMatrix(true,true);
        foot.traverseVisible(sole);
    }
    if(Number.isFinite(low)) group.position.y+=group.position.y-low;
}

async function startWelcome(view){
    const saved=currentUser?db.ref('npcs').once('value').catch(()=>null):null;
    const canvas=document.getElementById('welcome-party');
    const renderer=view.renderer=new THREE.WebGLRenderer({canvas,antialias:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
    renderer.outputEncoding=THREE.sRGBEncoding;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    const stage=new THREE.Scene();
    stage.background=new THREE.Color(0x211613);
    const camera=new THREE.OrthographicCamera(-1,1,1,-1,.05,110);
    const sun=new THREE.DirectionalLight(0xffffff,.9);
    sun.position.set(-18,40,26);
    sun.castShadow=true;
    const resolution=Math.min(4096,renderer.capabilities?.maxTextureSize || 2048);
    sun.shadow.mapSize.set(resolution,resolution);
    stage.add(sun.target);
    Object.assign(sun.shadow.camera,{left:-27,right:27,top:27,bottom:-27,far:100});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias=.006;
    sun.shadow.bias=-.00004;
    stage.add(sun,new THREE.AmbientLight(0xffffff,.55),new THREE.HemisphereLight(0xffffff,0x333344,.5));

    const catalog=welcomeCatalog(),home=welcomeBunker(stage,catalog);
    let room=home;
    const hud=welcomeHud();
    const tips=document.getElementById('welcome-tip');
    tips.hidden=true;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    const motion=document.getElementById('welcome-motion');
    let playAnyway=false;
    motion.hidden=!reduced.matches;
    motion.onclick=()=>{
        playAnyway=!playAnyway;
        motion.textContent=playAnyway?'Pausar animación':'Reproducir animación';
    };
    const actors=new Map(),sets=[],ascent=[],weapons=[],shields=[],people=[],guides=[];
    let hero,worn;
    async function cast(){
        const snapshot=await saved;
        if(view!==welcomeView) return;
        const defs=Astra.npcCatalog(snapshot?.val() || {});
        for(const def of catalog.spawns.map(s=>defs[s.npcId])){
            if(view!==welcomeView) return;
            if(!def?.model || actors.has(def.model)) continue;
            const actor=await welcomeEnemy(view,def);
            if(!actor) continue;
            for(const spawn of catalog.spawns) if(defs[spawn.npcId]?.model===def.model) spawn.actor=actor;
            actors.set(def.model,actor);
            stage.add(actor.root);
        }
    }
    async function wardrobe(){
        if(!await (view.template ||= loadCharacterTemplate()) || view!==welcomeView) return;
        hero=welcomeHero('welcome-demo');
        stage.add(hero.group);
        // Priorizar las dos guías antes de descargar el resto del catálogo.
        const suits=welcomeSets();
        const first=['Recluta','Fenix','Boreal'].map(id=>suits.find(d=>d.id===id)).filter(Boolean);
        for(const design of [...first,...suits.filter(d=>!first.includes(d))]){
            if(view!==welcomeView) return;
            const gear=ARMOR_PARTS.map(part=>({armorPart:part.id,armorDesign:design.id}));
            const names=gear.flatMap(worldArmorPartNames).filter(name=>design.parts[name]);
            await Promise.all(names.map(name=>loadArmorPiece(design,name)));
            if(view!==welcomeView) return;
            if(names.every(name=>armorNode(design.id,name))){
                sets.push(gear);
                const name=design.id==='Fenix'?'Iria':design.id==='Boreal'?'Gael':null;
                if(name){
                    const guide=welcomeHero('welcome-'+name);
                    dressWelcomeHero(guide,gear.filter(item=>item.armorPart!=='arma'));
                    guide.group.visible=false;
                    guides.push(guide);
                    stage.add(guide.group);
                }
            }
            await new Promise(resolve=>setTimeout(resolve,160));
        }
        if(!sets.length || view!==welcomeView) return;
        const order=suits.map(d=>d.id);
        sets.sort((a,b)=>order.indexOf(a[0].armorDesign)-order.indexOf(b[0].armorDesign));
        for(const [,design] of Visitors.people){
            const actor=visitorActor(design);
            if(!actor) continue;
            actors.set(design,actor);
            people.push(actor);
            stage.add(actor.root);
        }
        for(const id of ['Vanguardia-2','Vanguardia-5','Vanguardia-1','Vanguardia-7','Astral-10','Pulso-8']){
            const design=armorDesignById(id);
            if(!design || view!==welcomeView) continue;
            const gear=sets[0].map(item=>['arma','brasalete'].includes(item.armorPart)?
                {...item,armorDesign:id}:item);
            const names=gear.filter(item=>item.armorDesign===id).flatMap(worldArmorPartNames);
            await Promise.all(names.map(name=>loadArmorPiece(design,name)));
            if(armorNode(id,'arma')){
                weapons.push(gear);
                if(id.startsWith('Vanguardia-')) shields.push(gear);
            }
        }
        ascent.push(...welcomeAscent(sets,weapons));
    }
    cast().catch(error=>console.warn('NPC de bienvenida',error));
    wardrobe().catch(error=>console.warn('Equipo de bienvenida',error));

    const fx=welcomeCombat(stage,room.heightAt);
    view.dispose=()=>{
        motion.hidden=true;
        motion.onclick=null;
        motion.textContent='Reproducir animación';
        hud.hide();
        tips.hidden=false;
        fx.clear();
        sun.shadow.dispose?.();
        for(const actor of [hero,...guides]){
            if(!actor) continue;
            clearPlayerArmor(actor.character);
            actor.character.flashMats.forEach(mat=>mat.dispose());
        }
        for(const actor of actors.values()) actor.dispose();
        if(room!==home) room.dispose();
        home.dispose();
    };

    const encounters=['filo','hielo','abismo'].map(code=>catalog.spawns.find(s=>s.npcId==='astra-npc-'+code));
    const shots=welcomeShots(catalog,sets,weapons,shields,ascent,people,encounters);
    let width,height,layout,last=performance.now(),clock=0,phase=0,elapsed=0,orbit=.64,previous;
    function look(x,y,z,yaw,pitch,span){
        const size=span*Math.max(height/layout.height,.94*height/layout.width);
        camera.top=size/2;
        camera.bottom=-camera.top;
        camera.right=camera.top*width/height;
        camera.left=-camera.right;
        camera.updateProjectionMatrix();
        // Concentrar el mapa en el escenario visible, también en el exterior.
        const extent=span>18?27:span>7?12:6;
        const lightCamera=sun.shadow.camera;
        if(lightCamera.right!==extent){
            Object.assign(lightCamera,{left:-extent,right:extent,bottom:-extent,top:extent});
            lightCamera.updateProjectionMatrix();
        }
        sun.target.position.set(x,0,z);
        sun.position.set(x-18,40,z+26);
        const radius=38*Math.cos(pitch);
        camera.position.set(x+radius*Math.sin(yaw),y+38*Math.sin(pitch),z+radius*Math.cos(yaw));
        camera.lookAt(x,y,z);
    }
    function frame(now){
        if(view!==welcomeView) return;
        view.frame=requestAnimationFrame(frame);
        const dt=Math.max(0,Math.min(.1,(now-last)/1000));
        last=now;
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(!w || !h || document.hidden) return;
        if(w!==width || h!==height){
            width=w;height=h;
            renderer.setSize(w,h,false);
            layout=welcomeLayout(w,h);
            camera.setViewOffset(w,h,w/2-layout.center,h/2-layout.height*.53,w,h);
            hud.resize(layout);
        }
        const runner=view.runner;
        if(runner && !runner.group.parent){
            runner.orbit=.32;
            stage.add(runner.group);
            finishWelcomeSelection(view,true);
        }
        // La selección conserva su ritmo aunque cambie el montaje.
        const paused=reduced.matches && !playAnyway;
        const playing=!runner && !paused;

        if(playing) elapsed+=dt;
        while(elapsed>=welcomeShotDuration(shots[phase]) ||
              (!hero && ['exit','scout','oxygen','fight'].includes(shots[phase][0])) ||
              (shots[phase][0]==='tutorial' && guides.length<2) ||
              (shots[phase][0]==='mix' && !sets.length)){
            elapsed=Math.max(0,elapsed-welcomeShotDuration(shots[phase]));
            phase=(phase+1)%shots.length;
        }
        const [name,duration,list]=shots[phase];
        const shot=runner?'selected':paused?'base':name;
        const index=Math.floor(elapsed/duration);
        const t=elapsed%duration;
        clock+=dt*1000;
        const entry=list?.[index];
        const key=shot+index,changed=previous!==key;
        previous=key;
        if(changed){
            fx.clear();
            if(room!==home) room.dispose();
            home.root.visible=shot!=='plan';
            room=shot==='plan'?welcomeBunker(stage,catalog,welcomePlan(entry)):home;
        }
        const slow=['base','scout','oxygen','exit'].includes(shot);
        const speed=movementSpeedFromBonus(0,MOVE_TUNE.moveBase);
        const rate=shot==='base' ? .78 : slow ? .55 : 1;
        const stepTime=dt*rate;
        const outside=['scout','oxygen','fight'].includes(shot);
        const small=shot==='supply' || shot==='resources';
        const exhibit=small || shot==='build' || shot==='spawn';
        room.outside.visible=outside;
        room.base.visible=!outside;
        room.installed.visible=!exhibit && shot!=='tile';
        room.show(exhibit?entry:null);

        if(changed) room.sample(shot==='tile'?index:-1);

        animateFloorDetails(room.animated);
        for(const actor of actors.values()) actor.root.visible=false;
        if(hero) hero.group.visible=!runner && !exhibit && !['tile','npc'].includes(shot);
        const p=runner || hero;
        let x=1,z=1,y=.01,actor,enemyX=1,enemyZ=2.5,enemyY=.01,action='Idle',scale=1;
        let gear=sets[0],duel,reward,oxygen=outside ? .76 : null;
        if(p && changed){
            p.syncedHandsWork=0;
            p.standYaw=null;
        }
        for(const guide of guides) guide.group.visible=shot==='tutorial';
        if(runner){
            if(!paused) runner.orbit=(runner.orbit+dt*Math.PI/12)%(Math.PI*2);
            look(1,.86,1,runner.orbit,.52,4.15);
        }else if(shot==='tutorial'){
            gear=sets.find(suit=>suit[0].armorDesign==='Recluta') || gear;
            z=1.9;
            p.standYaw=Math.PI/2;
            welcomeGreeting(guides,t,dt);
            look(1,.93,.85,.51-.085*t,.38,6.8);
        }else if(shot==='plan'){
            look(1,.6,1,.65,.79,38);
        }else if(shot==='base'){
            if(!paused){
                orbit+=dt*.083;
                const stop=welcomePatrol(t,speed*rate);
                x=stop.x;z=stop.z;
                if(p && stop.work){
                    p.standYaw=z===-3?Math.PI/2:x<1?Math.PI:0;
                    p.syncedHandsWork=clock-stop.age*1000;
                    p.syncedHandsWorkDur=.65;
                }else if(p) p.standYaw=null;
            }
            look(1,.5,1.5,orbit,.67,27+1.75*Math.cos(orbit*1.3));
        }else if(shot==='build' || small){
            look(1,small ? .48 : 1.03,1,-.54+elapsed*.065,.42,small?4.6:7.6);
        }else if(shot==='tile'){
            x=z=-5;
            look(x,.43,z,.77+Math.sin(elapsed*.13)*.18,.78,5.75);
        }else if(shot==='npc' || shot==='spawn'){
            const spawn=shot==='spawn';
            actor=spawn?entry.actor:entry;
            enemyZ=spawn?2.65:1;
            look(1,.84,spawn?1.8:1,-.46+elapsed*.05,.39,6.1);
            if(spawn){
                if(changed) spawnSpawnEffect(1,0,enemyZ,stage,fx.beams,clock);
                action=t<.85?'Spawn':'Idle';
                scale=easePose(t/.47);
            }
        }else if(shot==='exit'){
            // Empezar más cerca de la esclusa para conservar el cierre completo.
            z=Math.min(12,5+t*speed*rate);
            const step=easePose((z-9.85)/.98);
            y=(.01+.15*easePose(z-7))*(1-step)+room.insideHeight(x,z)*step;
            // Dos tomas alineadas con el túnel evitan que los aros tapen al superviviente.
            if(z<8.8) look(1,.72,z,2.86+t*.045,.47,8.6);
            else look(1,.72,Math.min(z,10.8),.12+(t-4)*.08,.36,8.6);
        }else if(shot==='scout'){
            gear=weapons.at(-1) || gear;
            // El corte salta los metros junto al borde oscuro de la esclusa.
            const box=room.chest;
            const walk=Math.hypot(2,3)/(speed*rate);
            const progress=Math.min(1,t/walk);
            x=box.position.x+2*(1-progress);
            z=box.position.z-1-3*(1-progress);
            y=room.heightAt(x,z);
            const opening=t-walk;
            box.getObjectByName('lid').rotation.x=-1.88*easePose((opening-.25)/.95);
            if(opening<0){
                p.standYaw=null;
                look(x,y+.54,z+.7,2.44+.08*t,.73,9.2);
            }else{
                p.standYaw=-Math.PI/2;
                if(opening<1.65){
                    p.syncedHandsWork=clock-opening*1000;
                    p.syncedHandsWorkDur=1.65;
                }
                look(x,y+.43,(box.position.z+z)/2,1.16,.42,5.25);
                if(opening>1.35) reward=Astra.catalog[Astra.relics[4]];
            }
        }else if(shot==='oxygen'){
            gear=weapons.at(-1) || gear;
            // Entrar con el oxígeno ya en descenso y conservar la recuperación.
            const airTime=t+2;
            oxygen=welcomeAir(airTime);
            const f=Math.min(1,t*speed*rate/5);
            x=4-3*f;z=22-4*f;
            y=room.heightAt(x,z);
            if(airTime>5.88 && airTime<7.45){
                p.syncedHandsWork=clock-(airTime-5.88)*1000;
                p.syncedHandsWorkDur=1.57;
            }
            if(airTime>6.7 && airTime<9.35) reward=Astra.catalog['astra-oxygen-3'];
            look(x,y+.64,z,1.4+.11*t,.69,9.2);
        }else if(shot==='fight'){
            gear=weapons.at(-1) || gear;
            const mechanics=Astra.npcs[entry.npcId].mechanics;
            duel=welcomeDuel(index*welcomeDuelPeriod+t,mechanics);
            x=duel.player.x;z=duel.player.z;y=room.heightAt(x,z);
            enemyX=duel.enemy.x;enemyZ=duel.enemy.z;enemyY=room.heightAt(enemyX,enemyZ);
            actor=entry.actor;
            action=duel.action;
            const mx=(x+enemyX)/2,mz=(z+enemyZ)/2;
            if(t>=1.12 && t<2.44){
                const side=Math.atan2(x-enemyX,z-enemyZ)+Math.PI/2;
                look(mx,(y+enemyY)/2+.85,mz,side+.16*t,.32,5.6);
            }else look(mx,.58,mz,.57+t*.24+index*.9,.72,12.5);
        }else if(shot==='weapon'){
            gear=entry;
            const ranged=/^(Pulso|Astral)-/.test(entry.find(item=>item.armorPart==='arma').armorDesign);
            if(ranged) look(1,.83,2.6,1.25+.085*t,.32,6.3);
            else look(1,.9,1,-.6+.065*elapsed,.27,4.85);

        }else{
            if(shot==='set') gear=entry;
            if(shot==='mix' && changed){
                const part=entry.id;
                const donor=sets[(index*5+1)%sets.length];
                gear=welcomeSwap(index?worn:sets[0],donor,part);
            }
            const detail={cabeza:[1.26,2.28,0],arma:[.77,2.7,.87],brasalete:[.79,2.45,-.87]}[shot];
            if(detail && changed){
                const base=shot==='brasalete'?weapons[0]:sets[0];
                gear=welcomeSwap(base,entry,shot);
            }
            if(shot==='ascent'){
                gear=entry.gear;
                // Tres tramos del paneo original, con cortes entre pies, torso y cabeza.
                const progress=(entry.frame+t/duration)/24;
                look(1,.15+1.13*progress,1,.48-.58*progress,.34-.16*progress,2.08);
            }else if(detail){
                const [aim,span,side]=detail;
                look(1,aim,1,side+(side ? .26 : .53)*Math.sin(elapsed*.12),.14,span);
            }else look(1,.83,1,-.53+.08*elapsed,.28,4.85);
        }
        if(actor){
            actor.root.visible=true;
            actor.root.position.set(enemyX,enemyY,enemyZ);
            actor.root.scale.setScalar(scale);
            actor.root.rotation.y=duel?Math.atan2(x-enemyX,z-enemyZ):0;
            actor.play(action,dt);
            if(actor.rig) welcomeFooting(actor.root,actor.rig);
        }
        room.doors.forEach((iris,i)=>updateIris(iris,shot==='exit'?easePose((1.7-Math.abs(z-9-(i ? .94 : -.94)))/1.04):0));
        if(p?.group.visible){
            if(!runner && gear && gear!==worn && (changed || !worn)){
                dressWelcomeHero(p,gear);
                worn=gear;
            }
            p.group.position.set(x,y,z);
            p.x=x;p.z=z;
            if(changed || Math.hypot(x-p.lastPosX,z-p.lastPosZ)>1){
                p.lastPosX=x;p.lastPosZ=z;
                p.mesh.rotation.y=shot==='fight'?0:-Math.PI/2;
            }
            const display=['arma','brasalete','set','mix','ascent'].includes(shot);
            p.character.displayGrip=display || shot==='weapon';
            if(changed && p.character.displayGrip) p.character.holstered=p.character.stow=0;
            if(!p.character.displayGrip && shot!=='fight') p.character.gripUntil=0;
            p.character.shoulderCarry=shot==='weapon' && index<2 && t<.55;
            if(shot==='weapon') fx.attack(p,t,stepTime,clock);
            if(duel) fx.fire(p,duel,index*welcomeDuelPeriod+t,clock);
            const closeup=shot==='arma' || shot==='brasalete';
            if(!closeup || changed){
                if(closeup) p.idlePhase=p.runAmp=p.aimAmount=0;
                updatePlayerAnimation(p,closeup ? 1/60 : stepTime,clock);
                if(closeup) welcomeDisplayPose(p.character);
                else if(display && !p.character.twoHanded){
                    // La respiración continúa entre cambios de set. Mantener la empuñadura alta.
                    const c=p.character,breath=Math.sin(p.idlePhase*1.9);
                    c.shoulderR.rotation.z+=.32+.035*breath;
                    c.elbowR.rotation.z+=.86+.06*breath;
                    c.elbowL.rotation.z+=.48-.05*breath;
                    alignWeapon(c);
                }
            }
            welcomeFooting(p.group,p.character);
        }
        updateSpawnEffects(stage,fx.beams,clock);
        updateVisuals(fx.effects,clock);
        if(!outside) room.operate(clock,stepTime,x,Math.min(z,7.85));
        hud.update(camera,p,layout,oxygen,reward,shot==='oxygen');
        hud.mark(camera,shot==='npc'?actor:null,w,h);
        hud.chat(camera,shot==='tutorial'?guides:null,t,w,h);
        renderer.render(stage,camera);
        if(!canvas.classList.contains('ready')) canvas.classList.add('ready');
    }
    frame(last);
}

// La portada comparte la generación del mundo, pero nunca registra objetos en la partida.
// Segundos reales por plano o por modelo. El límite recorta la lista sin acelerar el reloj.
function welcomeShotDuration([,seconds,list,limit=Infinity]){
    return seconds*Math.min(list?.length??1,limit);
}

function welcomeShots(catalog,sets,weapons,shields,ascent,people,encounters){
    return [
        ['base',4.33],['tutorial',6],['plan',2,[0,1,2]],
        ['build',.44,catalog.buildings.slice(0,Math.ceil(catalog.buildings.length/2))],
        ['resources',.88,catalog.resources,3],['exit',4.33],['scout',6],['oxygen',6.67],
        ['fight',4,encounters],['supply',.92,catalog.supplies,8],
        ['tile',1.05,catalog.tiles,9],['npc',1.23,people],['spawn',1.57,catalog.spawns],
        ['plan',2,[3,4,5]],['set',.94,sets,14],['mix',1.13,ARMOR_PARTS,3],
        ['cabeza',.84,sets,7],['arma',1.65,weapons,2],['brasalete',1.55,shields,3],
        ['ascent',.74,ascent],['weapon',1.77,weapons]
    ];
}

function welcomeCatalog(){
    const items=Object.values(Astra.catalog);
    return {
        resources:Astra.harvests.map(id=>Astra.catalog[id]),
        buildings:items.filter(d=>Astra.machine(d) || d.decorative || d.containerSlots),
        supplies:items.filter(d=>d.restoreHp || d.restoreEnergy || d.supply),
        spawns:items.filter(Astra.shopSpawn).map(d=>({...d})),
        tiles:[...floorCatalog.keys()].filter(id=>!floorCatalog.get(id).gate)
    };
}

// Coordenadas de celda relativas al centro, con un acceso despejado por el sur.
function welcomePlan(level){
    const tiles={},items={};
    function room(left,top,right,bottom,style){
        for(let z=top;z<=bottom;z++) for(let x=left;x<=right;x++)
            tiles[x+'_'+z]='t:'+style;
    }
    function place(code,gx,gz,turn=0){
        const id='sample'+Object.keys(items).length;
        items[id]={id,defId:'astra-'+code,ownerId:'welcome',
            location:{type:'world',x:gx*2+1,z:gz*2+1,rot:turn*Math.PI/2}};
    }
    if(level>=3){
        // Cruz, patio central y dos naves unidas por una galería.
        room(-1,-4,1,4,'nexo');
        if(level===3) room(-4,-1,4,1,'circuito');
        if(level===4){
            room(-4,-4,4,4,'losa');
            for(const x of [-2,2]) for(const z of [-2,2]) delete tiles[x+'_'+z];
            room(-1,-4,1,4,'muelle');
        }
        if(level===5){
            room(-5,0,5,0,'blindaje');
            for(const side of [-1,1]) room(4*side-1,-4,4*side+1,4,'circuito');
        }
        place('mod-forja',0,-4);
        place('red-airlock',0,5);
        for(const side of [-1,1]){
            room(2*side,0,2*side,0,'puerta');
            place('bateria',side,-3);
            place('faro',side,4);
            place('mod-agua',4*side,-1,side<0?1:-1);
            place('mod-brote',4*side,1,side<0?1:-1);
            if(level>3){
                place('mod-mena',4*side,-3,side<0?1:-1);
                place('mod-resina',4*side,3,side<0?1:-1);
                place('caja-16',3*side,4);
                place('recicladora',3*side,-4);
            }
        }
        return {world:{tiles},instances:{items}};
    }
    const radius=level+1;
    room(-1,-radius,1,radius,'losa');
    room(0,-radius,0,radius,'nexo');
    place('mod-forja',0,-radius);
    place('red-airlock',0,radius+1);
    if(!level){
        place('mod-agua',-1,-1,1);
        place('mod-brote',1,-1,-1);
    }else{
        for(const side of [-1,1]){
            const wing=side*4;
            room(wing-1,-radius,wing+1,radius,side<0?'circuito':'muelle');
            room(2*side,0,2*side,0,'puerta');
            for(const z of [-1,1]){
                place(side<0?(z<0?'mod-agua':'mod-brote'):(z<0?'mod-mena':'mod-resina'),5*side,z,side<0?1:-1);
                if(level===2){
                    place(side<0?'caja-16':'bateria',3*side,z*2);
                    place(side<0?'mod-brote':'mod-mena',5*side,z*3,side<0?1:-1);
                }
            }
            if(level===2){
                room(2*side,-2,2*side,-2,'puerta');
                place('recicladora',4*side,3,2);
                place('mod-forja',4*side,-3);
                place('faro',side,3);
            }
        }
        place('bateria',1,-radius);
        place('caja-8',-1,-radius);
    }
    return {world:{tiles},instances:{items}};
}

function welcomeBunker(stage,catalog,plan){
    const root=new THREE.Group(),base=new THREE.Group(),outside=new THREE.Group();
    stage.add(root);
    root.add(base,outside);
    const shelter=plan || Dungeon.newShelter(Astra.starterMachines('welcome'));
    const {tiles}=shelter.world;
    const placed=Object.values(shelter.instances.items);
    const gate=placed.find(o=>Astra.catalog[o.defId].utility==='airlock');
    const opening=(x,z,dx,dz)=>(x+dx+.5)*CELL_SIZE===gate.location.x &&
        (z+dz+.5)*CELL_SIZE===gate.location.z;
    const floor=[],meshes={},boxes=[];
    const field=createDungeonSight(VIEW_RANGE,tiles,boxes);
    function tileAt(x,z,value,map){
        const material=new THREE.MeshStandardMaterial({map:floorTextureById(value.slice(2)),color:0x898989,
            roughness:1,side:THREE.DoubleSide,vertexColors:true});
        const tile=new THREE.Mesh(new THREE.PlaneGeometry(CELL_SIZE,CELL_SIZE),material);
        tile.position.set((x+.5)*CELL_SIZE,.01,(z+.5)*CELL_SIZE);
        tile.rotation.x=-Math.PI/2;
        material.onBeforeCompile=field.shadeFloor;
        tile.receiveShadow=true;
        tile.userData.preview=true;
        tile.userData.appliedKey=value;
        applyTileHeights(tile,x,z);
        updateTileWalls(tile,x,z,value,map,opening);
        if(tile.wall) tile.wall.castShadow=true;
        floor.push(tile);
        base.add(tile);
        return tile;
    }
    for(const [key,value] of Object.entries(tiles)){
        const [x,z]=key.split('_').map(Number);
        const tile=tileAt(x,z,value,tiles);
        meshes[key]=tile;

    }
    const corner=meshes['-3_-3'];
    const samples=plan?[]:catalog.tiles.map(id=>tileAt(-3,-3,'t:'+id,tiles));
    let sampled;
    function sample(index){
        if(plan || sampled===index) return;
        sampled=index;
        corner.visible=index<0;
        samples.forEach((tile,i)=>tile.visible=i===index);
        lighting.corners=floor.filter(tile=>tile.visible && tile.cornerLights);
        meshes['-3_-3']=samples[index] || corner;
        linkCornerLights(lighting);
    }
    const sand={outside:false},dunes={outside:true,clearance:welcomeClearance};
    refreshDesert(base,{x:1,z:1},tiles,{},sand);
    if(!plan) refreshDesert(outside,{x:1,z:19},tiles,{},dunes);
    const heightAt=(x,z)=>desertHeight(x,z,dunes.cache);
    if(!plan){
        // La arena usa un material sin iluminación. Recibir solo la sombra encima.
        const terrain=dunes.cache.mesh;
        terrain.material.userData.sand.exposure.value=1;
        const receiver=new THREE.Mesh(terrain.geometry,new THREE.ShadowMaterial({
            opacity:.46,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
        }));
        receiver.receiveShadow=true;
        terrain.add(receiver);
    }
    const chest=plan?null:new THREE.Group();
    if(chest){
        const box=chest,{x,z}=welcomeChest,rand=tileRandom(19,52);
        box.position.set(x,heightAt(x,z),z);
        Expedition.oldChest(box,rand);
        Expedition.wreckage(box,rand,heightAt);
        enableShadows(box);
        outside.add(box);
    }
    function build(id){
        const model=astraModel(id);
        model.traverse(n=>{
            if(!n.isMesh) return;
            n.castShadow=!n.material.transparent;
            n.receiveShadow=true;
            n.material.onBeforeCompile=field.shadeObject;
        });
        return model;
    }
    const lamps=[],stations=[],installed=new THREE.Group();
    base.add(installed);
    let doors;
    for(const item of placed){
        const {x,z,rot=0}=item.location;
        const holder=new THREE.Group(),model=build(item.defId);
        holder.add(model);
        holder.position.set(x,.01,z);
        holder.rotation.y=rot;
        installed.add(holder);
        if(item!==gate) boxes.push({id:item.id,left:x-.78,right:x+.78,top:z-.78,bottom:z+.78});
        const animate=stationAnimator(model);
        if(animate) stations.push(animate);
        if(item===gate) doors=['innerDoor','outerDoor'].map(name=>model.getObjectByName(name).getObjectByName('iris'));
        if(Astra.catalog[item.defId].decorative) lamps.push({holder,item});
    }
    const lighting={lit:new Set(),meshes,corners:Object.values(meshes).filter(tile=>tile.cornerLights)};
    linkCornerLights(lighting);
    const grid={edges:new Map(),links:new Map()},wired=new Set();
    const inventory=Object.fromEntries(placed.map(m=>[m.id,{...Astra.catalog[m.defId],...m}]));
    const cable=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
    cable.onBeforeCompile=field.shadeFloor;
    buildMachineCables(inventory,tiles,meshes,grid,wired,true,cable);
    const loads=grid.nodes.map(([id,key])=>({key,item:inventory[id],running:!!(inventory[id].renewable ||
        inventory[id].craftStation || inventory[id].recycler)}));
    const flow=cableFlow(grid,loads);
    const obstacles=boxes.slice();
    function operate(now,dt,x,z){
        if(installed.visible!==!!boxes.length){
            boxes.length=0;
            if(installed.visible) boxes.push(...obstacles);
            field.invalidate();
        }
        field.update({x,z});
        animateCornerLights(now/1000,lighting);
        for(const tile of wired) tile.cable.visible=installed.visible && tile.visible;
        if(!installed.visible){
            display.children[0]?.animatePrinter?.(true,dt);
            return;
        }
        if(now>=grid.frame){
            for(const [edge,from] of flow) paintCable(edge,from,now,false);
            grid.frame=now+60;
        }
        for(const {holder,item} of lamps) Expedition.neon(holder,item,now,true);
        for(const animate of stations) animate(true,dt,.65+.3*Math.sin(now*.00065));
    }
    const display=new THREE.Group();
    display.position.set(1,.01,1);
    base.add(display);
    const models=new Map();
    function show(def){
        const previous=display.children[0];
        if(previous?.name===def?.id) return;
        if(previous) display.remove(previous);
        if(!def) return;
        if(!models.has(def.id)){
            const model=build(def.id);
            if(!def.npcId){
                const bounds=new THREE.Box3().setFromObject(model);
                if(!bounds.isEmpty()) model.position.y-=bounds.min.y;
            }
            if(def.id==='astra-mod-forja') model.animatePrinter=stationAnimator(model);
            model.name=def.id;
            models.set(def.id,model);
        }
        display.add(models.get(def.id));
    }
    function dispose(){
        show(null);
        for(const model of models.values()) root.add(model);
        for(const tile of floor){
            for(const detail of tile.details) if(detail.material.userData?.preview) detail.material.dispose();
            clearTileDetails(tile);
        }
        for(const terrain of [sand,dunes]) terrain.cache?.mesh.material.userData.sand.grain.dispose();
        field.dispose();
        cable.dispose();
        disposeVisual(root);
    }
    return {installed,operate,animated:floor.filter(tile=>tile.fx),root,base,outside,chest,doors,show,dispose,sample,heightAt,
        insideHeight:(x,z)=>desertHeight(x,z,sand.cache)};
}

async function welcomeEnemy(view,def){
    if(!def) return;
    const template=await loadModelTemplate(def.model);
    if(!template || view!==welcomeView) return;
    const body=THREE.SkeletonUtils.clone(template);
    const clips=worldModelAnimations[def.model] || [];
    const mixer=new THREE.AnimationMixer(body);
    // Medir la pose con los huesos aplicados. La caja del GLB incluye la postura de exportación.
    const idle=autoNpcClip(clips,'Idle') || clips[0];
    if(idle){
        mixer.clipAction(idle).play();
        mixer.update(0);
    }
    const root=new THREE.Group(),pivot=new THREE.Group();
    root.add(pivot);
    pivot.add(body);
    const box=new THREE.Box3(),vertex=new THREE.Vector3();
    function measurePose(){
        // SkinnedMesh actualiza bindMatrixInverse en updateMatrixWorld.
        root.updateMatrixWorld(true);
        box.makeEmpty();
        body.traverseVisible(mesh=>{
            if(!mesh.isMesh) return;
            mesh.castShadow=true;
            const positions=mesh.geometry.attributes.position;
            for(let i=0;i<positions.count;i++){
                vertex.fromBufferAttribute(positions,i);
                if(mesh.isSkinnedMesh) mesh.boneTransform(i,vertex);
                box.expandByPoint(vertex.applyMatrix4(mesh.matrixWorld));
            }
        });
    }
    measurePose();
    const size=box.getSize(new THREE.Vector3());
    if(box.isEmpty()) return;
    const scale=1.7/Math.max(size.y,size.x*.7,size.z*.7,.01);
    pivot.scale.setScalar(scale);
    pivot.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-scale);
    pivot.position.y=-box.min.y*scale;
    let last;
    function play(action,dt){
        if(action!==last){
            const clip=clips.find(c=>c.name===def.animations?.[action]) || autoNpcClip(clips,action) || autoNpcClip(clips,'Idle') || clips[0];
            if(clip){
                mixer.stopAllAction();
                const motion=mixer.clipAction(clip).reset();
                if(action==='Death' || action==='Spawn'){
                    motion.setLoop(THREE.LoopOnce,1);
                    motion.clampWhenFinished=true;
                    motion.setDuration(.78);
                }
                motion.play();
            }
            last=action;
        }
        mixer.update(dt);
        // El clip de aparición puede cambiar la altura del esqueleto respecto al pivote.
        if(action==='Spawn' && root.scale.y>.001){
            measurePose();
            root.position.y+=root.position.y-box.min.y;
        }
    }
    return {root,height:size.y*scale,play,dispose(){
        mixer.stopAllAction();
        body.traverse(n=>n.skeleton?.dispose?.());
    }};
}

function welcomeHud(){
    const marker=document.getElementById('welcome-mission');
    const storm=document.getElementById('welcome-storm');
    const reward=document.getElementById('welcome-reward');
    const gauge=document.getElementById('welcome-air');
    let current;
    function update(camera,player,layout,oxygen,item,using){
        storm.hidden=oxygen==null;
        gauge.hidden=!using;
        reward.hidden=!item;
        if(oxygen!=null){
            camera.updateMatrixWorld();
            const point=player.group.position.clone();
            point.y+=.63;
            point.project(camera);
            storm.style.setProperty('--eye',((1+point.x)*50)+'% '+((1-point.y)*50)+'%');
            Expedition.airLight(storm,oxygen,Math.min(layout.height,layout.width*1.25));
            gauge.value=oxygen;
            gauge.style.left=layout.center+'px';
            gauge.style.top=layout.height*.18+'px';
        }
        if(!item || item===current) return;
        current=item;
        const slot=document.createElement('div'),tip=document.createElement('div');
        slot.className='slot';
        appendSlotIcon(slot,item);
        fillTooltip(tip,'',item,using?'Oxígeno recuperado':'Objeto obtenido');
        reward.replaceChildren(slot,tip);
    }
    function mark(camera,actor,w,h){
        marker.hidden=!actor;
        if(!actor) return;
        camera.updateMatrixWorld();
        const point=actor.root.position.clone();
        point.y+=actor.height+.18;
        point.project(camera);
        marker.style.left=(1+point.x)*w/2+'px';
        marker.style.top=(1-point.y)*h/2+'px';
    }
    const bubble=document.getElementById('welcome-chat');
    function chat(camera,guides,t,w,h){
        bubble.hidden=!guides;
        if(!guides) return;
        const i=Number(t>=3);
        const line=i?'Gael · Cada misión revela qué pasó en la superficie.':'Iria · Tengo una misión para ti. Busca las pistas del refugio.';
        if(bubble.textContent!==line) bubble.textContent=line;
        const point=guides[i].group.position.clone();
        point.y=1.88;
        point.project(camera);
        const margin=Math.min(126,w*.29);
        bubble.style.left=Math.max(margin,Math.min(w-margin,(1+point.x)*w/2))+'px';
        bubble.style.top=Math.max(84,(1-point.y)*h/2)+'px';
    }
    return {update,mark,chat,resize(layout){
        reward.style.left=layout.center+'px';
        reward.style.top=layout.height*.74+'px';
        reward.style.width=Math.min(398,layout.width*.94)+'px';
    },hide(){
        bubble.hidden=storm.hidden=reward.hidden=gauge.hidden=marker.hidden=true;
        reward.replaceChildren();
    }};
}

function welcomeAir(t){
    const capsule=Astra.catalog['astra-oxygen-3'];
    const low=.045;
    return low+.67*(1-easePose(t/6.2))+capsule.seconds/150*easePose((t-6.7)/1.05);
}

function welcomeAscent(sets,weapons){
    const frames=[];
    let gear=sets[0];
    for(const [part,positions] of [['pies',[3,4]],['piernas',[5]],['arma',[11,12]],
        ['torso',[13]],['cabeza',[20]],['hombros',[21]]]){
        const pool=part==='arma'?weapons:sets;
        for(let i=0;i<Math.min(positions.length,pool.length);i++){
            gear=welcomeSwap(gear,pool[(i+1)%pool.length],part);
            frames.push({gear,frame:positions[i]});
        }
    }
    return frames;
}

function welcomeSwap(base,donor,part){
    const next=donor.find(item=>item.armorPart===part);
    return base.map(item=>item.armorPart===part?next:item);
}

function welcomeGreeting(guides,t,dt){
    guides.forEach((guide,i)=>{
        const x=i?2.23:-.23;
        guide.group.position.set(x,.01,.22);
        guide.x=guide.lastPosX=x;
        guide.z=guide.lastPosZ=.22;
        guide.standYaw=i?-2.12:-1.02;
        guide.mesh.rotation.y=guide.standYaw;
        updatePlayerAnimation(guide,dt);
        welcomeFooting(guide.group,guide.character);
        const local=t-i*3;
        const wave=easePose(local/.4)*(1-easePose((local-1.7)/.5));
        const c=guide.character;
        c.shoulderR.rotation.x+=wave*1.95;
        c.elbowR.rotation.x+=wave*(.93+.48*Math.sin(local*10));
        c.headG.rotation.z+=.06*Math.sin(t*6)*Number(local>0 && local<3);
    });
}

// Los cortes omiten el tramo intermedio. La zancada usa la misma velocidad que la partida.
function welcomePatrol(t,speed){
    const segments=[[1,1,1,-3],[1,-3,-3,-1]];
    const beat=6.5/3,local=t/beat;
    const [x,z,a,b]=segments[Math.min(1,Math.floor(local))];
    const duration=Math.hypot(a-x,b-z)/speed,age=(local%1)*beat-duration;
    const f=Math.min(1,1+age/duration);
    return {x:x+(a-x)*f,z:z+(b-z)*f,age,work:age>=0 && (a!==1 || b===-3)};
}

// Mantener los recorridos libres en el desierto de la portada sin tocar el mapa de la partida.
const welcomeChest={x:1,z:22};
const welcomeArena={x:-6,z:19,radius:3.85};
function welcomeClearance(x,z){
    const {x:cx,z:cz,radius}=welcomeArena;
    let gap=Math.abs(Math.hypot(x-cx,z-cz)-radius)-.95;
    const stops=[[welcomeChest.x+2,welcomeChest.z-4],[welcomeChest.x,welcomeChest.z-1],[4,22],[1,18]];
    for(let i=1;i<stops.length;i++){
        const [a,b]=stops[i-1],dx=stops[i][0]-a,dz=stops[i][1]-b;
        const u=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
        gap=Math.min(gap,Math.hypot(x-a-dx*u,z-b-dz*u)-.55);
    }
    return gap;
}

// Un combate continuo. El jugador retrocede al recibir el golpe y deja atrás el área marcada.
const welcomeDuelPeriod=10.6;
function welcomeDuel(time,mechanics){
    const period=welcomeDuelPeriod;
    const cycle=Math.floor(time/period),t=time-cycle*period;
    const mechanic=mechanics[cycle%mechanics.length];
    const start=2.35,end=start+mechanic.duration;
    const arc=2*Math.PI/3,angle=cycle*arc;
    const point=a=>({x:welcomeArena.x+welcomeArena.radius*Math.cos(a),z:welcomeArena.z+welcomeArena.radius*Math.sin(a)});
    const recoil=.19*easePose((t-1.78)/.42);
    const escape=easePose((t-2.54)/2.24);
    const player=point(angle+recoil+1.35*escape+(arc-1.54)*easePose((t-5.6)/4.95));
    const close=easePose(t/1.58);
    const chase=easePose((t-end)/(period-end));
    const enemy=point(angle-1.18+.9*close+(arc-.9)*chase);
    const origin=point(angle-.28),aim=point(angle+.19);
    const center=mechanic.shape==='target'?aim:origin;
    const area={...mechanic,...center,angle:Math.atan2(aim.x-origin.x,aim.z-origin.z),
        originX:origin.x,originZ:origin.z,impactSound:'none'};
    const action=t<1.5?'Run':t<start?'Punch':t<end-.35?'Idle':t<end+.33?'Punch':'Run';
    return {player,enemy,area,action,cycle,hit:t>=1.78 && t<2.08,warning:t>=start && t<end,impact:t>=end};
}

function welcomeCombat(scene,heightAt){
    const effects=[],beams=[],charging=new Map();
    const preview={scene,heightAt,effects,charging};
    const keys=names=>Object.keys(names).filter(k=>k!=='none');
    const shots=keys(missileNames),charges=keys(chargeNames),impacts=keys(impactNames),bodies=keys(bodyStyles);
    const rounds=Array.from({length:Math.max(shots.length,charges.length,impacts.length,bodies.length)},(_,i)=>({
        missile:shots[i%shots.length],impactFx:impacts[i%impacts.length],
        style:charges[i%charges.length],bodyFx:bodies[i%bodies.length]
    }));
    let missile,zone,origin,lastShot,lastImpact,lastHit;
    function clear(){
        updateVisuals(effects,Infinity);
        updateSpawnEffects(scene,beams,Infinity);
        for(const mesh of charging.values()) disposeVisual(mesh);
        charging.clear();
        if(preview.player){
            preview.player.charge=null;
            preview.player.syncedAim=null;
            preview.player.standYaw=null;
            preview.player.rangedAt=0;
            preview.player.aimYaw=null;
            preview.player.syncedPunch=0;
        }
        if(missile) disposeVisual(missile);
        if(zone) disposeVisual(zone);
        missile=zone=origin=lastShot=lastImpact=lastHit=null;
    }
    function fire(player,duel,time,now){
        const index=Math.floor(time/2.65),t=time-index*2.65;
        const {style,impactFx,bodyFx,missile:kind}=rounds[index];
        const {enemy,area,cycle}=duel;
        preview.now=now;
        preview.player=player;
        const yaw=Math.atan2(player.z-enemy.z,enemy.x-player.x);
        player.syncedAim={yaw};
        player.standYaw=yaw;
        if(duel.hit && lastHit!==cycle){
            lastHit=cycle;
            groundImpact({x:player.x,z:player.z,radius:.7,impactFx:'fracture',impactSound:'none'},preview);
        }
        if(duel.warning && !zone){
            zone=castZoneMesh(area,heightAt);
            scene.add(zone);
        }
        if(duel.impact && lastImpact!==cycle){
            lastImpact=cycle;
            if(zone) disposeVisual(zone);
            zone=null;
            groundImpact(area,preview);
        }
        if(lastShot!==index){
            lastShot=index;
            player.charge={start:now,end:now+830,style,impactFx,ranged:true};
            // Las estelas de desplazamiento sólo acompañan un movimiento real.
            if(bodyFx!=='trail') showBodyEffect({...enemy,originX:player.x,originZ:player.z,bodyFx,at:now,bodyMs:1150},preview);
        }
        if(t>=.83 && player.charge){
            player.charge=null;
            player.rangedAt=now;
            origin={originX:player.x,originZ:player.z};
            missile=makeMissile(kind);
            scene.add(missile);
        }
        updateCastEffects(preview);
        if(!missile) return;
        const target={...enemy,...origin,shape:'circle',radius:1.34,projectilePath:'straight',impactFx,impactSound:'none'};
        flyVisual(missile,target,Math.min(1,(t-.83)/.74),heightAt);
        if(t>=1.57){
            disposeVisual(missile);
            missile=null;
            groundImpact(target,preview);
        }
    }
    function attack(player,t,dt,now){
        preview.player=player;
        const c=player.character;
        const strike=.75;
        player.aimYaw=player.mesh.rotation.y;
        if(!c.cannon && !c.staff){
            if(t>=strike && t-dt<strike){
                player.syncedPunch=now;
                player.syncedPunchDur=.88;
                player.syncedPunchSide='R';
            }
            return;
        }
        if(t<strike) player.charge={ranged:true,end:now+120};
        if(t>=strike && t-dt<strike){
            player.charge=null;
            player.rangedAt=now;
            missile=makeMissile(c.cannon?'disc':'orb');
            scene.add(missile);
        }
        if(!missile) return;
        const target={x:1,z:4.4,originX:1,originZ:1,projectilePath:'straight',impactSound:'none',
            impactFx:c.cannon?'storm':'pulse',radius:.85};
        const f=(t-strike)/.59;
        flyVisual(missile,target,Math.min(1,f),()=>0);
        if(f>=1){
            disposeVisual(missile);
            missile=null;
            groundImpact(target,{scene,effects,now,heightAt:()=>0});
        }
    }
    return {clear,fire,attack,effects,beams,rounds};
}
