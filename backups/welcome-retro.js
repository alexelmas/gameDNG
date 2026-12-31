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
        welcomeView.dissolve?.remove();
        welcomeView.renderer?.dispose();
        welcomeView.grid?.geometry.dispose();
        welcomeView.grid?.material.map.dispose();
        welcomeView.grid?.material.dispose();
        welcomeView.shadow?.dispose();
        welcomeView.plane?.dispose();
        welcomeView.material?.dispose();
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
        const [loaded,equipment,catalog,color]=await Promise.all([
            view.template ||= loadCharacterTemplate(),
            db.ref('playerEquipment/'+account.id).once('value'),
            catalogReady ? defs : (view.catalog ||= db.ref('defs/items').once('value').then(s=>withStarterGear(s.val()))),
            db.ref('dungeonData/'+Dungeon.lobby(account.id)+'/players/'+account.id+'/color').once('value').then(s=>s.val()).catch(()=>null)
        ]);
        if(view.selection!==choice) return;
        if(!loaded) return finishWelcomeSelection(view,false);
        const gear=Object.values(equipment.val()||{}).map(item=>catalog[item.defId])
            .filter(item=>item?.armorPart && item.armorDesign);
        await Promise.all(gear.map(requestArmor));
        if(view.selection!==choice) return;
        const runner={id:account.id,color:color||'#ffffff',group:new THREE.Group(),mesh:new THREE.Group(),
            x:0,z:0,lastPosX:0,lastPosZ:0,runPhase:0,runAmp:1,health:100};
        runner.character=buildCharacter(runner);
        runner.mesh.add(runner.character.root);
        runner.mesh.rotation.y=-Math.PI/2;
        runner.mesh.scale.setScalar(1.50);
        runner.group.add(runner.mesh);
        for(const item of gear){
            const part=armorPartById(item.armorPart),design=armorDesignById(item.armorDesign);
            if(part && design) applyArmor(runner.character,part,design);
        }
        if(runner.character.twoHanded){
            runner.character.gripUntil=Infinity;
            runner.character.holstered=0;
        }
        view.runner=runner;
    } catch(error) {
        if(view.selection===choice){
            console.warn('Vista previa del personaje',error);
            finishWelcomeSelection(view,false);
        }
    }
}

function shuffledParty(definitions) {
    const list = definitions.slice();
    for (let i=list.length-1;i>0;i--) {
        const j=Math.floor(Math.random()*(i+1));
        [list[i],list[j]]=[list[j],list[i]];
    }
    return list;
}

async function welcomeActors(view) {
    const snapshot = currentUser ? await db.ref('npcs').once('value').catch(()=>null) : null;
    if (view!==welcomeView) return [];
    const created = shuffledParty(Object.values(snapshot?.val() || {}));
    const reserve = shuffledParty([...MONSTER_MODELS,...PERSONAJE_MODELS]
        .filter(m=>m.animated).map(m=>({model:m.id})));
    const seen=new Set();
    const candidates=created.concat(reserve).filter(def=>{
        if(!def?.model || seen.has(def.model) || !npcModelDefinition(def.model)) return false;
        seen.add(def.model);
        return true;
    });
    const actors=[];
    while(actors.length<4 && candidates.length && view===welcomeView) {
        const batch=candidates.splice(0,4-actors.length);
        const results=await Promise.all(batch.map(async def=>{
            const template=await loadModelTemplate(def.model);
            if(!template || view!==welcomeView) return;
            const clips=worldModelAnimations[def.model] || [];
            const clip=clips.find(c=>c.name===def.animations?.Run) || autoNpcClip(clips,'Run');
            if(!clip || clip.duration<=0) return;
            const model=THREE.SkeletonUtils.clone(template);
            const mixer=new THREE.AnimationMixer(model);
            const action=mixer.clipAction(clip).play();
            action.timeScale=clip.duration/(1.55+Math.random()*.45);
            mixer.update(0);
            const root=new THREE.Group();
            root.add(model);
            // Las marchas del catálogo avanzan por +Z. Ignorar el giro de aparición en el mapa.
            root.rotation.y=def.model.includes('Fish') ? Math.PI : 0;
            root.updateMatrixWorld(true);
            const box=new THREE.Box3().setFromObject(root);
            const size=box.getSize(new THREE.Vector3());
            if(!size.y || !Number.isFinite(size.y)) return;
            const scale=Math.min(2.55/size.y,2.45/size.x,3/size.z);
            root.scale.setScalar(scale);
            const center=box.getCenter(new THREE.Vector3());
            root.position.set(-center.x,-box.min.y,-center.z).multiplyScalar(scale);
            action.time=clip.duration*Math.random();
            return {root,mixer};
        }));
        actors.push(...results.filter(Boolean));
    }
    return actors;
}

// El encuadre deja libre la zona de selección sin recortar el fondo.
function welcomeLayout(w,h) {
    const mobile=w<=700;
    const sidebar=mobile ? 0 : document.getElementById('character-sidebar').getBoundingClientRect().right;
    const space=w-sidebar;
    const right=mobile?0:Math.min(300,space*.36);
    return {center:sidebar+(space-right)/2, width:space-right, height:mobile ? h*.54 : h};
}

function welcomeBackdrop(canvas,w,h,layout) {
    canvas.width=w;canvas.height=h;
    const {center,width:span,height}=layout;
    const ctx=canvas.getContext('2d'), horizon=height*.63;
    const sky=ctx.createLinearGradient(0,0,w*.26,horizon);
    sky.addColorStop(0,'#060d2e');
    sky.addColorStop(.58,'#242877');
    sky.addColorStop(1,'#6438a4');
    ctx.fillStyle=sky;
    ctx.fillRect(0,0,w,horizon+1);
    const glow=ctx.createRadialGradient(center,horizon,0,center,horizon,span*.69);
    glow.addColorStop(0,'#c7acffb0');
    glow.addColorStop(.45,'#706aff70');
    glow.addColorStop(1,'#3240ad00');
    ctx.fillStyle=glow;
    ctx.fillRect(0,0,w,horizon);
    const floor=ctx.createLinearGradient(0,horizon,0,h);
    floor.addColorStop(0,'#948fff');floor.addColorStop(.08,'#514fad');
    floor.addColorStop(.48,'#21265a');floor.addColorStop(1,'#060921');
    ctx.fillStyle=floor;
    ctx.fillRect(0,horizon,w,h-horizon);
}

// La grilla y las sombras comparten el plano XZ y la cámara de los corredores.
function welcomeGrid(renderer){
    const tile=document.createElement('canvas');
    tile.width=tile.height=128;
    const ctx=tile.getContext('2d');
    ctx.fillStyle='#a8c6ff';
    ctx.fillRect(0,0,2,128);
    ctx.fillRect(0,0,128,2);
    const map=new THREE.CanvasTexture(tile);
    map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.repeat.set(70,70);
    map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    const grid=new THREE.Mesh(new THREE.PlaneGeometry(140,140),
        new THREE.MeshBasicMaterial({map,transparent:true,opacity:.38,depthWrite:false}));
    grid.rotation.x=-Math.PI/2;
    grid.position.y=-.012;
    grid.renderOrder=-2;
    return grid;
}

// Alternar lados evita que un corredor quede oculto en la proyección frontal.
// Los desplazamientos se sortean una sola vez y nunca superan 4,4 unidades.
function welcomeOffsets() {
    const side=Math.random()<.5 ? -1 : 1;
    return [0,side*(1.35+Math.random()*.3),-side*(1.6+Math.random()*.35),
        -side*(3.95+Math.random()*.45)];
}

// Solo se alteran los materiales clonados del corredor durante su entrada.
function startRunnerFade(runner){
    runner.fade=new Map();
    runner.light=new THREE.Color(0x639aff);
    runner.mesh.traverse(node=>{
        if(!node.isMesh) return;
        for(const mat of [].concat(node.material)){
            if(!mat || runner.fade.has(mat)) continue;
            runner.fade.set(mat,{opacity:mat.opacity,transparent:mat.transparent,glow:mat.emissive?.clone()});
            mat.transparent=true;
            mat.opacity=0;
        }
    });
}

function animateRunnerEntry(runner,dt){
    runner.entry=Math.min(1,runner.entry+dt/.92);
    const t=runner.entry;
    runner.group.position.z=7.1-4.8*(1-t)**3;
    if(!runner.fade) return;
    const fade=easePose(t/.78);
    for(const [mat,original] of runner.fade){
        mat.opacity=original.opacity*fade;
        if(original.glow) mat.emissive.copy(original.glow).lerp(runner.light,.65*(1-t)**2);
        if(t===1) mat.transparent=original.transparent;
    }
    if(t===1) runner.fade=null;
}

async function startWelcome(view) {
    const sky=document.getElementById('welcome-sky');
    const canvas=document.getElementById('welcome-party');
    const initialWidth=canvas.clientWidth, initialHeight=canvas.clientHeight;
    if(initialWidth && initialHeight) welcomeBackdrop(sky,initialWidth,initialHeight,welcomeLayout(initialWidth,initialHeight));
    const actors=await welcomeActors(view);
    if(view!==welcomeView) return;
    const renderer=view.renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
    renderer.outputEncoding=THREE.sRGBEncoding;
    const stage=new THREE.Scene();
    const camera=new THREE.PerspectiveCamera(38,1,.1,60);
    camera.position.set(0,.25,24.5);
    camera.lookAt(0,.25,0);
    stage.add(new THREE.HemisphereLight(0xfffaff,0x808abe,.88));
    for(const [x,y,z,color,power] of [[-4,7,4,0xffeadf,1.15],[5,4,-4,0xcb84ff,2.1],[-6,3,-2,0x53dfff,1.65]]){
        const light=new THREE.DirectionalLight(color,power);
        light.position.set(x,y,z);stage.add(light);
    }
    const shadow=document.createElement('canvas');
    shadow.width=shadow.height=128;
    const ctx=shadow.getContext('2d'), gradient=ctx.createRadialGradient(64,64,0,64,64,64);
    gradient.addColorStop(0,'#04021ce0');gradient.addColorStop(1,'#04021c00');
    ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
    view.shadow=new THREE.CanvasTexture(shadow);
    view.plane=new THREE.PlaneGeometry(2.8,1.9);
    view.material=new THREE.MeshBasicMaterial({map:view.shadow,transparent:true,depthWrite:false});
    view.grid=welcomeGrid(renderer);
    stage.add(view.grid);
    const spacing=7.5;
    const offsets=welcomeOffsets();
    function groundShadow(){
        const contact=new THREE.Mesh(view.plane,view.material);
        contact.rotation.x=-Math.PI/2;
        return contact;
    }
    const lanes=actors.map(({root},i)=>{
        const lane=new THREE.Group();
        lane.add(root,groundShadow());
        lane.position.set(offsets[i],0,5.5-i*spacing);
        stage.add(lane);
        return lane;
    });
    const side=Math.sign(offsets[1]);
    const formation=[-1.86,2.42,-5.15,6.08].map(x=>x*side);
    const panelTip=document.getElementById('welcome-tip'),caption=document.getElementById('welcome-tip-text');
    const tips=globalThis.astraTips;
    const showcase=document.getElementById('welcome-armor');
    const pieces=Object.values(starterGear).filter(item=>['cabeza','torso','hombros','brazos','piernas','pies'].includes(item.armorPart));
    let nextShowcase=0,previous=[];
    function rotateArmor(now){
        if(now<nextShowcase) return;
        nextShowcase=now+8500;
        if(showcase.matches(':hover') && showcase.childElementCount) return;
        const pool=pieces.filter(item=>!previous.includes(item));
        previous=[];
        showcase.replaceChildren();
        while(pool.length && previous.length<3){
            const [item]=pool.splice(Math.floor(Math.random()*pool.length),1);
            previous.push(item);
            const slot=document.createElement('div');
            slot.className='slot';
            showcase.append(slot);
            appendSlotIcon(slot,item);
            setItemTooltip(slot,item);
        }
    }
    let width,height,layout,shift=0,last=performance.now();
    const started=last;
    const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
    const overlay=view.dissolve=document.createElement('canvas');
    overlay.setAttribute('aria-hidden','true');
    overlay.style.pointerEvents='none';
    overlay.hidden=true;
    canvas.after(overlay);
    const blend=overlay.getContext('2d');
    let lastShot,lastFocus,outgoing,cutAt;
    // Durante el fundido ambos planos comparten la misma animación y el mismo reloj.
    function dissolve(now){
        if(!outgoing) return;
        const t=(now-cutAt)/550;
        if(t>=1 || reducedMotion.matches){
            overlay.hidden=true;
            outgoing=null;
            return;
        }
        renderer.render(stage,outgoing);
        blend.drawImage(sky,0,0,overlay.width,overlay.height);
        blend.drawImage(canvas,0,0);
        overlay.style.opacity=String(1-t*t*(3-2*t));
        overlay.hidden=false;
    }
    function frame(now) {
        if(view!==welcomeView) return;
        view.frame=requestAnimationFrame(frame);
        const dt=Math.min((now-last)/1000,.05);
        last=now;
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(!w || !h || document.hidden) return;
        if(w!==width || h!==height){
            width=w;height=h;
            renderer.setSize(w,h,false);
            outgoing=null;
            lastShot=undefined;
            overlay.hidden=true;
            layout=welcomeLayout(w,h);
            const halfHeight=Math.max(.14*h/layout.height,.218*h/layout.width);
            camera.fov=2*Math.atan(halfHeight)*180/Math.PI;
            camera.setViewOffset(w,h,w/2-layout.center,h/2-layout.height*.51,w,h);
            panelTip.style.left=(layout.center-layout.width*.44)+'px';
            panelTip.style.right=(w-layout.center-layout.width*.44)+'px';
            welcomeBackdrop(sky,w,h,layout);
        }
        const map=view.grid.material.map;
        map.offset.y=(map.offset.y+1-dt*.84)%1;
        shift+=((view.selection?1:0)-shift)*(1-Math.exp(-dt*6));
        actors.forEach((actor,i)=>{
            actor.mixer.update(dt);
            const lane=lanes[i];
            lane.position.set(offsets[i]+(formation[i]-offsets[i])*shift,0,5.5-i*spacing-10*shift);
            const yaw=view.runner?Math.atan2(-lane.position.x,7.1-lane.position.z):0;
            lane.rotation.y+=(yaw-lane.rotation.y)*(1-Math.exp(-dt*6));
        });
        const runner=view.runner;
        if(runner){
            if(!runner.group.parent){
                runner.shadow=groundShadow();
                runner.group.add(runner.shadow);
                stage.add(runner.group);
                runner.entry=0;
                startRunnerFade(runner);
                finishWelcomeSelection(view,true);
            }
            if(runner.entry<1){
                animateRunnerEntry(runner,dt);
                runner.shadow.scale.setScalar(easePose(runner.entry));
            }
            // Avance virtual para compartir la zancada del juego a cámara lenta.
            const step=dt*.48;
            runner.z+=step*3.6;
            updatePlayerAnimation(runner,step);
        }
        const focus=runner?.group || lanes[0];
        if(focus){
            const shot=Math.floor((now-started)/4600)%3,f=((now-started)%4600)/4600;
            if(blend && !reducedMotion.matches && lastShot!==undefined && (lastShot!==shot || lastFocus!==focus)){
                outgoing=camera.clone();
                cutAt=now;
                if(overlay.width!==canvas.width) overlay.width=canvas.width;
                if(overlay.height!==canvas.height) overlay.height=canvas.height;
            }
            lastShot=shot;
            lastFocus=focus;
            const angle=[-.23+.46*f,.86+.16*f,-.98+.18*f][shot];
            const distance=runner ? (shot?14:19) : (shot?22:29);
            const {x,z}=focus.position;
            const aim=runner?1.35:1.2;
            // Mantener el horizonte en el 63 % del área de animación al cambiar de plano.
            const rise=Math.min(.24*Math.max(.14,.218*layout.height/layout.width),(aim-.35)/distance);
            camera.position.set(x+Math.sin(angle)*distance,aim-distance*rise,z+Math.cos(angle)*distance);
            camera.lookAt(x,aim,z);
        }
        rotateArmor(now);
        if(tips?.length){
            const message=tips[Math.floor((now-started)/8500)%tips.length];
            if(caption.textContent!==message) caption.textContent=message;
        }
        dissolve(now);
        renderer.render(stage,camera);
        if(!canvas.classList.contains('ready')) canvas.classList.add('ready');
    }
    frame(last);
}
