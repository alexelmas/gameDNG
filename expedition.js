// Taller y excursiones. El terreno y las cajas exteriores nunca son objetos movibles.

// Ajustes del Control RGB locales a este personaje y refugio.
let rgbKey=null, roomRGB={};
function loadRoomRGB(){
    const key='astra.rgb.'+myId+'.'+activeDungeonId;
    if(key===rgbKey) return;
    rgbKey=key;
    roomRGB={};
    try{
        const saved=JSON.parse(localStorage.getItem(key));
        if(saved){
            for(const field of ['wall','lamp']) if(/^#[0-9a-f]{6}$/i.test(saved[field])) roomRGB[field]=saved[field];
            roomRGB.pulse=saved.pulse===true;
        }
    }catch{}
}
function updateRGBPanel(item,available){
    const panel=document.getElementById('rgb-panel');
    panel.hidden=!available || item.utility!=='rgb';
    if(panel.hidden || panel.key===rgbKey) return;
    panel.key=rgbKey;
    for(const field of ['wall','lamp','pulse']){
        const input=document.getElementById('rgb-'+field);
        const prop=field==='pulse'?'checked':'value';
        input[prop]=roomRGB[field]??(field==='wall'?visualSettings.neonColor:field==='lamp'?'#ffc860':false);
        input.oninput=()=>{roomRGB[field]=input[prop];};
        input.onchange=()=>{
            roomRGB[field]=input[prop];
            try{localStorage.setItem(rgbKey,JSON.stringify(roomRGB));}
            catch{showToast('No se pudo guardar el color en este navegador.');}
        };
    }
}

globalThis.Expedition=(()=>{
    let trip=null, hud,storm,arrow,air,filter,action,status,glow;
    let stored=[],cargoOwner,openingBox,warning;
    function airLight(layer,oxygen,span){
        const radius=19+45*oxygen;
        layer.style.setProperty('--radius',span?radius*span/100+'px':radius+'vmin');
        layer.style.setProperty('--dark',String(.86*(1-oxygen)**3));
        return radius;
    }
    function prepareSupply(item){
        const t=trip,oxygen=item.supply==='oxygen';
        const key=oxygen?'airUntil':'filterUntil',limit=oxygen?150:100;
        const now=serverNow();
        if(!t?.outside || t.suffocating || now>=t.airUntil){
            showToast('Solo se usa en el exterior con oxígeno disponible.');
            return;
        }
        const missing=limit-Math.max(0,(t[key]-now)/1000);
        if(missing<1){
            showToast(oxygen?'Oxígeno completo.':'Filtro completo.');
            return;
        }
        // Aplicar únicamente tras confirmar la baja de una unidad en la mochila.
        return ()=>{
            if(t!==trip || !t.outside || t.suffocating) return;
            const at=serverNow(),base=Math.max(at,t[key]);
            t[key]=Math.min(base+item.seconds*1000,at+limit*1000);
            if(!oxygen) t.damageTicks=0;
            t.next=0;
            showToast('+'+Math.round((t[key]-base)/1000)+' s de '+(oxygen?'oxígeno':'filtro'),'ready');
        };
    }
    function loadCargo(owner,list){
        const next=Object.values(list).map(o=>typeof o==='string'?{id:o,count:1}:o);
        if(owner===cargoOwner && next.length===stored.length && next.every((o,i)=>o.id===stored[i].id && o.count===stored[i].count)) return;
        cargoOwner=owner;
        stored=next;
        renderCargo();
    }
    function renderCargo(){
        const panel=document.getElementById('expedition-bag');
        if(!panel) return;
        const list=trip?trip.cargo:stored;
        panel.hidden=!trip && (!list.length || cargoOwner!==myId);
        if(panel.hidden) return;
        const slots=document.getElementById('expedition-slots');
        slots.replaceChildren();
        for(let i=0;i<10;i++){
            const entry=list[i],id=entry?.id,slot=id && defs[id]?craftSquare(id,entry.count>1?entry.count:null):document.createElement('span');
            slot.classList.add('slot');
            if(id && !trip) slot.onclick=()=>withdraw(i,id);
            if(trip && defs[id]?.supply) slot.ondblclick=()=>{
                if(!trip || trip.cargo[i]!==entry) return;
                const apply=prepareSupply(defs[id]);
                if(!apply) return;
                apply();
                if(--entry.count===0) trip.cargo.splice(i,1);
                renderCargo();
                if(trip.viewing) inspect(trip.viewing);
            };
            slots.append(slot);
        }
        panel.querySelector('small').textContent=list.length+'/10 · '+(trip?'Vuelve con vida':'Clic para retirar');
    }
    function withdraw(index,id){
        if(trip || tradingNow || cargoOwner!==myId || stored[index]?.id!==id || !defs[id]) return;
        const next=stored.slice();
        next.splice(index,1);
        const {data}=makeCraftInstance(id,{type:'inventory'},0,false);
        collectMachineOutputs([{...data,stackable:!!defs[id].stackable,stackCount:stored[index].count}],
            {['playerInventoryState/'+myId+'/expeditionCargo']:next.length?next:null});
    }
    const boxes=new Map(),alerts=new Map();
    const colors=[0xff379c,0x31edff,0xffac39,0xab65ff,0x5aff93];
    const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    const cell=p=>tileKey(Math.floor(p.x/CELL_SIZE),Math.floor(p.z/CELL_SIZE));
    // La posición guardada es la celda exterior elegida. La vecina interior
    // solo sirve para validar el muro y determinar el punto de regreso.
    let lastEdge;
    function edge(x,z){
        const gx=Math.floor(x/CELL_SIZE),gz=Math.floor(z/CELL_SIZE);
        if(floorTiles[tileKey(gx,gz)]) return;
        if(lastEdge?.tiles===floorTiles && lastEdge.gx===gx && lastEdge.gz===gz) return lastEdge.home;
        lastEdge={tiles:floorTiles,gx,gz};
        for(const [u,v] of [[1,0],[0,1],[-1,0],[0,-1]]){
            const tile=floorTiles[tileKey(gx+u,gz+v)];
            if(floorTiles[tileKey(gx-u,gz-v)] || !tile || tile==='transparent' || tile==='t:puerta') continue;
            if(exteriorCells(floorTiles,gx-32,gz-32,65)[32*65+32]!==1) return;
            lastEdge.home={x:(gx+u+.5)*CELL_SIZE,z:(gz+v+.5)*CELL_SIZE};
            return lastEdge.home;
        }
    }
    let doors=new Map();
    const opening=(x,z,u,v)=>doors.get(tileKey(x+u,z+v))===tileKey(x,z);
    function yaw(p){
        const home=edge(p.x,p.z);
        return home?Math.atan2(p.x-home.x,p.z-home.z):0;
    }
    function syncDoors(){
        const previous=doors;
        doors=new Map();
        for(const [id,root] of Object.entries(worldItemMeshes)){
            const m=items[id];
            if(m?.utility!=='airlock' || m.location?.type!=='world') continue;
            const l=m.location,home=edge(l.x,l.z);
            if(!home) continue;
            doors.set(cell(l),cell(home));
            root.rotation.y=yaw(l);
        }
        const dirty=new Set();
        for(const [out,home] of previous) if(doors.get(out)!==home) dirty.add(home);
        for(const [out,home] of doors) if(previous.get(out)!==home) dirty.add(home);
        for(const key of dirty){
            if(!tileMeshes[key] || !floorTiles[key]) continue;
            const [x,z]=key.split('_').map(Number);
            updateTileWalls(tileMeshes[key],x,z,floorTiles[key]);
        }
    }
    function reserved(keys,erase){
        return Object.values(items).some(m=>{
            if(m.utility!=='airlock' || m.location?.type!=='world') return false;
            const l=m.location,home=edge(l.x,l.z);
            if(erase) return !!home && keys.includes(cell(home));
            return keys.includes(cell(l)) || !!home && keys.includes(cell({x:2*l.x-home.x,z:2*l.z-home.z}));
        });
    }
    function dispose(root){
        root.parent?.remove(root);
        root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
    }
    // Un arranque por sincronización de energía. Los turnos continúan desde el último enlace usado.
    function scan(machines,now){
        if(tradingNow || powerOwner!==myId || !roomPowerReady || !powerState) return;
        for(const m of machines){
            if(m.utility!=='relay' || m.ownerId!==myId || m.location.picking || m.location.readyAt>now) continue;
            const links=Astra.linkedCollectors(m,items);
            if(links.length<2 || links.some(o=>o.location.claimUntil>now)) continue;
            const busy=links.filter(o=>o.location.pausedAt || o.location.readyAt>now);
            if(busy.length>=Astra.controller(m).active) continue;
            const first=links.findIndex(o=>o.id===m.location.last)+1;
            const next=links.slice(first).concat(links.slice(0,first)).find(o=>o.location.idle && !busy.includes(o));
            if(!next) continue;
            const pool=Energy.advance(powerState,now,activeDungeonId,legacyPowerRoom).rooms[activeDungeonId];
            if(pool?.value>0) startGenerator(next,m.id);
            return;
        }
    }
    function panel(el,m){
        el.hidden=false;
        const links=Astra.linkedCollectors(m,items),now=serverNow(),config=Astra.controller(m);
        const sig=[m.id,config.slots,...links.flatMap(o=>[o.id,Astra.stock(o.location,now)])].join('/');
        if((el.signature===sig && el.devices===items) || (el.contains(document.activeElement) && document.activeElement.tagName==='SELECT')) return;
        el.devices=items;
        el.signature=sig;
        el.replaceChildren();
        const used=new Set(Object.values(items).filter(o=>o.utility==='relay' && o.location?.type==='world')
            .flatMap(o=>Astra.linkedCollectors(o,items).map(device=>device.id)));
        const devices=ownMachines().filter(o=>o.renewable && !used.has(o.id) && (!links.length || o.collectInto===links[0].collectInto));
        const label=document.createElement('div');
        label.textContent=links.length+'/'+config.slots+' vinculados · '+config.active+' en simultáneo';
        el.append(label);
        function saveLinks(ids){
            if(!atMachine(items[m.id])) return;
            db.ref('instances/items/'+m.id+'/location').update({links:ids.length?ids:null,last:null})
                .catch(()=>{el.signature=null;showToast('No se pudo guardar el enlace.');});
        }
        for(const o of links){
            const row=document.createElement('div'),button=document.createElement('button'),remove=document.createElement('button');
            const n=Astra.stock(o.location,now);
            row.className='collector-row';
            button.textContent='Recolectar '+n;
            button.title=o.name+' · '+cell(o.location);
            button.disabled=!n;
            button.onclick=()=>{if(atMachine(items[m.id]) && Astra.linkedCollectors(items[m.id],items).includes(items[o.id])) beginHarvest(items[o.id]);};
            remove.textContent='×';
            remove.title='Desvincular '+o.name;
            remove.onclick=()=>saveLinks(links.filter(d=>d!==o).map(d=>d.id));
            row.append(button,remove);
            el.append(row);
        }
        if(links.length<config.slots){
            const select=document.createElement('select');
            select.add(new Option(devices.length?'Vincular recolector…':'Sin recolectores compatibles libres',''));
            for(const o of devices) select.add(new Option(o.name+' · '+cell(o.location),o.id));
            select.onchange=()=>{
                select.blur();
                if(select.value) saveLinks([...links.map(o=>o.id),select.value]);
            };
            el.append(select);
        }
        if(links.length<2) el.append('Vincula dos recolectores del mismo recurso para iniciar.');
    }
    function haloTexture(){
        if(!glow){
            const c=document.createElement('canvas');c.width=c.height=64;
            const ctx=c.getContext('2d'),g=ctx.createRadialGradient(32,32,0,32,32,32);
            g.addColorStop(0,'white');g.addColorStop(1,'transparent');ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
            glow=new THREE.CanvasTexture(c);
        }
        return glow;
    }
    // Dar espesor al brillo hacia la cámara sin desplazar su centro en pantalla.
    // Se conserva el test de profundidad frente a obstáculos más cercanos.
    function haloMaterial(Material,reach){
        const material=new Material({map:haloTexture(),transparent:true,
            blending:THREE.AdditiveBlending,depthWrite:false});
        material.onBeforeCompile=shader=>{
            shader.uniforms.haloReach={value:reach};
            shader.vertexShader='uniform float haloReach;\n'+shader.vertexShader.replace(
                '#include <logdepthbuf_vertex>',
                `
                vec4 front = projectionMatrix * vec4(mvPosition.xy, min(-0.1, mvPosition.z + haloReach), 1.0);
                gl_Position.z = front.z * gl_Position.w / front.w;
                #include <logdepthbuf_vertex>`);
        };
        return material;
    }
    // Un halo en los pilotos y un reflejo en el suelo, sin sumar luces dinámicas
    // al shader de cada objeto. Los materiales ya son propios de esta máquina.
    function stationGlow(root,powered,opacity,brightness=1){
        if(!root.lighting){
            const emitters=new Map(),sources=[];
            root.traverse(node=>{
                if(!node.isMesh) return;
                const m=node.material;
                if(!m?.emissiveIntensity || !m.emissive?.getHex()) return;
                if(!emitters.has(m)) sources.push(node);
                emitters.set(m,m.emissiveIntensity);
            });
            const halos=[];
            root.lighting={emitters,halos};
            if(!sources.length) return;
            const score=node=>node.name==='baliza'?10:node.name==='luzRecolectora'?9:node.material.emissiveIntensity;
            sources.sort((a,b)=>score(b)-score(a));
            for(const node of sources.slice(0,2)){
                const halo=new THREE.Sprite(haloMaterial(THREE.SpriteMaterial,.78));
                // Al agrupar piezas por material, su pivote queda en el suelo.
                if(node.geometry){
                    if(!node.geometry.boundingBox) node.geometry.computeBoundingBox();
                    node.geometry.boundingBox.getCenter(halo.position);
                }
                halo.scale.setScalar(node.name==='baliza' && node.position?.y>1.5 ? 1.38*.7 : 1.38);
                halo.raycast=()=>{};
                halo.userData.stationGlow=true;
                node.add(halo);
                halos.push({mesh:halo,source:node.material,strength:.29});
                if(halos.length===1){
                    const pool=new THREE.Mesh(new THREE.PlaneGeometry(3.5,3.5),haloMaterial(THREE.MeshBasicMaterial,.12));
                    pool.rotation.x=-Math.PI/2;
                    pool.position.y=.035;
                    pool.raycast=()=>{};
                    pool.userData.stationGlow=true;
                    root.add(pool);
                    halos.push({mesh:pool,source:node.material,strength:.38});
                }
            }
        }
        const {emitters,halos}=root.lighting;
        const intensity=powered ? brightness : 0;
        const changed=root.lighting.intensity!==intensity;
        if(!changed && (!intensity || root.lighting.opacity===opacity)) return;
        if(changed){
            root.lighting.intensity=intensity;
            for(const [material,base] of emitters) material.emissiveIntensity=base*intensity;
        }
        root.lighting.opacity=opacity;
        for(const {mesh,source,strength} of halos){
            mesh.visible=intensity>0;
            if(!intensity) continue;
            // El animador cambia este mismo Color al cambiar el estado del piloto.
            mesh.material.color=source.emissive;
            mesh.material.opacity=strength*opacity*intensity;
        }
    }
    function neon(mesh,item,now,preview=false){
        if(!mesh.neon){
            const sprite=new THREE.Sprite(haloMaterial(THREE.SpriteMaterial,1.15));
            sprite.raycast=()=>{};
            sprite.scale.setScalar(3.3);
            sprite.position.y=item.defId==='astra-faro'?1.6:item.defId==='astra-aurora'?1.8:1.03;
            mesh.add(sprite);mesh.neon=sprite;
            mesh.lampMaterials=new Map();
            mesh.traverse(node=>{
                const m=node.material;
                if(m?.emissiveIntensity>0) mesh.lampMaterials.set(m,m.emissiveIntensity);
            });
        }
        const custom=!preview && roomRGB.lamp;
        const tint=custom ? parseInt(custom.slice(1),16) : colors[item.location.neon||0];
        if(mesh.neon.tint!==tint){
            mesh.neon.tint=tint;
            mesh.neon.material.color.setHex(tint);
            if(custom) for(const m of mesh.lampMaterials.keys()){
                m.color?.setHex(tint);
                m.emissive?.setHex(tint);
            }
        }
        const powered=preview || shelterLightsOn();
        if(mesh.neon.powered!==powered){
            mesh.neon.powered=powered;
            mesh.neon.visible=powered;
            mesh.neon.material.opacity=.4;
            for(const [material,base] of mesh.lampMaterials) material.emissiveIntensity=powered?base:0;
        }
        if(powered) mesh.neon.material.opacity=.4*(!preview && roomRGB.pulse ? 1+.06*Math.sin(now*.0008) : 1);
        mesh.children[0].rotation.y=now*.00016;
    }
    function interact(m){
        if(trip || !m || m.location?.type!=='world' || m.ownerId!==myId) return false;
        if(m.utility!=='airlock' || !atMachine(m)) return false;
        const l=m.location,home=edge(l.x,l.z),out={x:l.x,z:l.z};
        if(casting || players[myId].rush) return true;
        if(!home){
            showToast('Mueve la escotilla a un cuadrado exterior junto a una pared.');
            return true;
        }
        if(!Dungeon.isLobby(activeDungeonId) || worldItemStatus(m).busy){
            showToast('Usa una escotilla terminada del borde de tu refugio.');
            return true;
        }
        if(visitorBusy(m.id)) return true;
        if(cargoOwner===myId && stored.length){
            showToast('Retira el botín de la expedición anterior.');
            return true;
        }
        dismissWorldControls();
        const me=players[myId];
        const landing=blockedByHitbox(home.x,home.z,.35)?{x:me.x,z:me.z}:home;
        const exit={x:2*out.x-home.x,z:2*out.z-home.z};
        if(floorTiles[cell(exit)]){
            showToast('Deja libre la salida del túnel.');
            return true;
        }
        const lesson=typeof Arrival!=='undefined' && Arrival.fieldReady() ? {} : null;
        trip={id:m.id,lesson,owner:myId,room:activeDungeonId,home:landing,out,exit,cargo:[],opened:new Set(),
            seed:Math.floor(Math.random()*2147483647),rolls:new Map()};
        renderCargo();
        initHud();
        enterTunnel(false);
        return true;
    }
    // Abrir, atravesar la puerta y cerrarla antes de iniciar la espera.
    const crossing=1400,pressure=10000;
    const visitors=new Map();
    function visitorBusy(id){
        const t=visitors.get(id);
        if(!t) return false;
        const seconds=Math.max(1,Math.ceil((t.ends-serverNow())/1000));
        showToast('Escotilla ocupada · '+t.name+(t.returning?' está entrando':' está saliendo')+' · '+seconds+' s');
        return true;
    }
    function visitorGates(){
        const gates=[];
        for(const m of Object.values(items)){
            const l=m.location;
            if(m.utility!=='airlock' || m.ownerId!==myId || l?.type!=='world' || l.picking || l.collecting ||
                worldItemStatus(m).busy || visitors.has(m.id) || (trip?.id===m.id && !trip.outside)) continue;
            const home=edge(l.x,l.z);
            if(!home || blockedByHitbox(home.x,home.z,.28)) continue;
            const exit={x:2*l.x-home.x,z:2*l.z-home.z};
            if(!floorTiles[cell(exit)]) gates.push({id:m.id,home,exit,out:{x:l.x,z:l.z}});
        }
        return gates;
    }
    function beginVisit(gate,name,returning,now){
        const until=now+crossing+pressure;
        const t={...gate,name,returning,entered:now,until,ends:until+crossing,from:returning?gate.exit:gate.home};
        visitors.set(t.id,t);
        return t;
    }
    function releaseVisit(t){
        if(!t || visitors.get(t.id)!==t) return;
        visitors.delete(t.id);
        door(t,'innerDoor',0);
        door(t,'outerDoor',0);
    }
    function enterTunnel(returning){
        const t=trip,me=players[myId];
        if(!t || t.suffocating || me.health<=0 || (returning && (!t.outside || distance(me,t.out)>2.6))) return;
        if(returning && visitorBusy(t.id)) return;
        stopMovement(false);
        openingBox=null;
        closeLoot();
        clearSandEnemy(t);
        t.returning=returning;
        t.from={x:me.x,z:me.z};
        t.entered=serverNow();
        t.until=t.entered+crossing+pressure;
        t.outside=false;
        if(returning){
            for(const box of boxes.values()) dispose(box);
            boxes.clear();
        }
        action.hidden=arrow.parentNode.hidden=true;
        status.textContent='Entrando a la escotilla';
    }
    function door(t,name,amount){
        const panel=worldItemMeshes[t.id]?.getObjectByName(name);
        if(!panel) return;
        panel.visible=amount<1;
        updateIris(panel.getObjectByName('iris'),amount);
    }
    function passage(t,now,move=relocate){
        const elapsed=now-t.entered,departing=now>=t.until;
        if(!departing && elapsed>=crossing){
            door(t,t.returning?'outerDoor':'innerDoor',0);
            move(t.out);
            return;
        }
        const ms=departing?now-t.until:elapsed;
        const openness=Math.max(0,Math.min(1,ms/300,(crossing-ms)/300));
        const outer=departing!==t.returning;
        door(t,outer?'outerDoor':'innerDoor',openness);
        door(t,outer?'innerDoor':'outerDoor',0);
        const from=departing?t.out:t.from,to=departing?(t.returning?t.home:t.exit):t.out;
        const f=Math.max(0,Math.min(1,(ms-300)/(crossing-600)));
        move({x:from.x+(to.x-from.x)*f,z:from.z+(to.z-from.z)*f});
        if(!departing || ms<crossing) return;
        if(t!==trip){
            releaseVisit(t);
            return true;
        }
        if(t.returning) return finish(true);
        t.airUntil=now+150000;t.filterUntil=now+100000;t.outside=true;t.anchor=null;t.next=0;
        globalThis.recordSupplyTrip?.();
        refreshDesert(scene,players[myId],floorTiles,floorHeights);
    }
    function relocate(p){
        const me=players[myId];
        me.x=p.x;me.z=p.z;me.y=terrainHeightAt(p.x,p.z);
    }
    function finish(returnHome){
        const home=trip.home;
        if(!visitors.has(trip.id)){
            door(trip,'innerDoor',0);
            door(trip,'outerDoor',0);
        }
        stopMovement(false);
        const {owner,cargo,lesson}=trip;
        closeLoot();
        clearSandEnemy(trip);
        trip=null;openingBox=null;
        if(returnHome && cargo.length){
            loadCargo(owner,cargo);
            if(lesson?.collected && cargo.includes(lesson.collected)) Arrival.backWithLoot();
            db.ref('playerInventoryState/'+owner+'/expeditionCargo').set(cargo)
                .catch(()=>showToast('No se pudo guardar el botín de la expedición.'));
        }else renderCargo();
        hud.hidden=true;
        storm.classList.remove('wind');
        for(const box of boxes.values()) dispose(box);
        boxes.clear();
        if(returnHome){relocate(home);syncMyPosition(true);}
        refreshDesert(scene,players[myId],floorTiles,floorHeights);
    }
    function initHud(){
        const toast=document.getElementById('toast');
        if(toast?.shelter) toast.hidden=true;
        if(!hud){
            storm=document.createElement('div');storm.id='sandstorm';
            hud=document.createElement('div');hud.id='expedition';
            hud.innerHTML='<strong></strong><div><label>Oxígeno <progress max="150"></progress></label><label>Filtro <progress max="100"></progress></label><b><svg viewBox="0 0 40 40"><path d="M20 2L35 36L20 28L5 36Z" fill="#ffe298" stroke="#fff5d2" stroke-width="2"/><path d="M20 5V27L32 33Z" fill="#ca762a"/></svg></b><small></small></div><button></button>';
            warning=hud.querySelector('small');
            document.body.append(storm,hud);
            [air,filter]=hud.querySelectorAll('progress');
            arrow=hud.querySelector('b');status=hud.querySelector('strong');action=hud.querySelector('button');
            action.id='expedition-action';
        }
        storm.style.setProperty('--radius','64vmin');
        storm.style.setProperty('--dark','0');
        hud.hidden=false;
    }
    // Un solo lote por yacimiento, con piezas orientadas según la pendiente local.
    function wreckage(box,rand,heightAt=desertHeight){
        const f=facets(),origin=box.position,angle=rand()*Math.PI*2;
        const rust=0x9b4829,metal=0x637078,white=0xc8bd9f,wood=0x60402e;
        function beam(x,z,turn,length,width,height,color,lift=0,rise=0,taper=1){
            const c=Math.cos(turn),s=Math.sin(turn);
            function point(end,side,up){
                const u=end*length/2,v=side*width*.5*(end>0?taper:1);
                return [x+c*u-s*v,lift+rise*(end+1)*.5+height*up,z+s*u+c*v];
            }
            const top=[],base=[];
            for(const [i,j] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
                top.push(point(i,j,1));base.push(point(i,j,0));
            }
            f.quad(...top,color);
            for(let i=0;i<4;i++){
                const j=(i+1)%4;
                f.quad(base[i],base[j],top[j],top[i],i%2?0x45362f:0x473f39);
            }
        }
        const ground=(x,z)=>heightAt(origin.x+x,origin.z+z)-origin.y;
        for(let i=0;i<12;i++){
            const a=angle+i*2.4,r=1.05+rand()*2.3,x=Math.cos(a)*r,z=Math.sin(a)*r;
            const long=.4+rand()*1.1,w=i%3?.07:.24;
            beam(x,z,a+.8+rand(),long,w,.09,[wood,rust,metal][i%3],ground(x,z)-.04,rand()*.18);
        }
        const x=Math.cos(angle)*2.35,z=Math.sin(angle)*2.35,y=ground(x,z)-.08;
        if(rand()<.5){
            // Ala truncada con punta estrecha, franja de aviso y larguero partido.
            beam(x,z,angle,3.25,1.56,.16,white,y,.68,.3);
            beam(x+Math.cos(angle),z+Math.sin(angle),angle,.24,.76,.025,rust,y+.68,.05);
            beam(x,z,angle-.12,3.8,.09,.12,metal,y+.13,.7);
        }else{
            for(const offset of [-1,1]){
                const a=x-Math.sin(angle)*offset,b=z+Math.cos(angle)*offset;
                beam(a,b,angle,1.35,.16,.19,rust,y,1.18);
                beam(a,b,angle,1.38,.09,.08,metal,y+.17,1.18);
            }
            beam(x+.62*Math.cos(angle),z+.62*Math.sin(angle),angle+Math.PI/2,2.5,.21,.22,metal,y+1.13);
            beam(x,z,angle+.81,2.75,.11,.09,white,y,1.28);
        }
        const scrap=f.mesh(new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
        scrap.quaternion.copy(box.quaternion).invert();
        scrap.raycast=()=>{};
        scrap.name="wreckage";
        box.add(scrap);
    }
    // Un premio de nivel exacto incluso si no existe equipo raro de ese nivel en el catálogo.
    function addRewards(catalog,maxLevel){
        for(let level=1;level<=maxLevel;level++){
            const id='duna-reliquia-'+level;
            catalog[id]={id,defId:id,kind:'item',creatorId:'system',levelReq:level,expeditionOnly:true,
                name:'Coraza de la tormenta · '+level,armorDesign:'Ceniza',armorPart:'torso',
                rarity:'Raro',physicalDefense:level+2,magicDefense:level+2,health:level*6+4,
                lore:'Blindaje recuperado entre los restos del desierto.',price:90*level,published:false,shopListed:false};
            const weapon='duna-filo-'+level,legend='duna-ojo-'+level;
            catalog[weapon]={...catalog[id],id:weapon,defId:weapon,name:'Filo de arena · '+level,
                armorPart:'arma',armorDesign:'Vanguardia-4',rarity:'Épico',physicalDefense:0,magicDefense:0,
                physicalDamage:level*3+4,health:level*2,critChance:5,lore:'Hoja templada en la tormenta.'};
            catalog[legend]={...catalog[id],id:legend,defId:legend,name:'Ojo del huracán · '+level,
                rarity:'Legendario',physicalDefense:level*2+5,magicDefense:level*2+5,health:level*10+12,price:180*level};
        }
    }
    function rollSalvage(rand){
        const level=players[myId].level||1;
        const pick=pool=>pool[Math.floor(rand()*pool.length)];
        const slots=Array(6).fill(null);
        const supplies=Object.keys(Astra.catalog).filter(id=>Astra.catalog[id].supply);
        const rare=rand()<.25;
        slots[0]=rare
            ? {id:pick([...Astra.relics.slice(3),...supplies]),count:1}
            : {id:pick([...Astra.harvests,...Astra.parts]),count:2+Math.floor(rand()*3)};
        if(rand()<.25){
            const gear=Object.values(defs).filter(d=>d?.armorPart && d.creatorId==='system' &&
                d.levelReq<=level && d.levelReq>=level-2 && !d.requirements && ['Raro','Épico'].includes(d.rarity));
            slots[1]={id:pick(gear).id,count:1};
        }
        if(rand()<.01){
            const top=Object.values(defs).filter(d=>d?.armorPart && d.creatorId==='system' &&
                d.levelReq===level && !d.requirements && d.rarity==='Legendario');
            slots[slots[1]?2:1]={id:pick(top).id,count:1};
        }
        return slots;
    }
    function rewardFor(t,key){
        if(!t.rolls.has(key)) t.rolls.set(key,rollSalvage(tileRandom(t.seed+t.rolls.size,719)));
        return t.rolls.get(key);
    }
    function chestBlocks(intersects){
        if(trip?.outside) for(const box of boxes.values()){
            if(intersects(box.position,.57)) return true;
        }
        return false;
    }
    function oldChest(box,rand){
        box.rotation.y=rand()*Math.PI*2;
        box.rotation.z=(rand()-.5)*.1;
        const rust=[0x76402b,0x4c5241,0x4a4843,0x734c2d][Math.floor(rand()*4)];
        function part(parent,x,y,z,w,h,d,color){
            const piece=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color,roughness:1}));
            piece.position.set(x,y,z);parent.add(piece);
            return piece;
        }
        const lid=new THREE.Group();
        lid.name='lid';lid.position.set(0,.55,-.36);box.add(lid);
        part(box,0,.25,0,1.1,.5,.78,rust);
        part(box,0,.51,0,.99,.03,.66,0x15110e);
        part(lid,0,.07,.36,1.14,.14,.8,0x664331);
        for(const x of [-.42,.42]){
            part(box,x,.25,.40,.09,.56,.045,0x343234).rotation.z=(rand()-.5)*.18;
            part(lid,x,.15,.36,.09,.04,.8,0x514c43);
        }
        part(lid,0,.01,.78,.17,.21,.06,0x9e7941).rotation.z=rand()*.5;
        for(let i=0;i<7;i++){
            const top=i<4;
            part(top?lid:box,rand()-.5,top?.15:.06+rand()*.4,top?rand()*.66:.4,
                .05+rand()*.21,top?.02:.08,.035+rand()*.04,i%2?0x37281f:0x985333).rotation.y=top?rand()*2:0;
        }
    }
    function wreckSite(x,z,seed){
        // Desplazar la cuadrícula completa por salida conserva la separación entre cajas.
        const shift=tileRandom(seed,917);
        const dx=32*shift()-16,dz=32*shift()-16;
        const rand=tileRandom(x+seed,z-seed);
        if(rand()>.74) return;
        return {x:x*32+10+rand()*12+dx,z:z*32+10+rand()*12+dz,rand};
    }
    // El barrido de 16 m se actualiza cada 2 m. Ocultar antes de entrar o salir del barrido.
    function salvageOpacity(distance){
        const t=Math.min(1,Math.max(0,(13-distance)/4));
        return t*t*(3-2*t);
    }
    // Una caja alcanzable desde el combate, con la misma apertura y botín que las demás.
    function placeLessonChest(t,me){
        const bearing=Math.atan2(t.exit.z-t.out.z,t.exit.x-t.out.x)+(tileRandom(t.seed,732)()-.5)*Math.PI;
        for(const range of [6,4,2.8]) for(let i=0;i<24;i++){
            const angle=bearing+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/12;
            const x=me.x+range*Math.cos(angle),z=me.z+range*Math.sin(angle);
            if(distance(t.out,{x,z})<5 || npcLineBlocked({x:me.x,z:me.z,expedition:true},{x,z},.7)) continue;
            const box=new THREE.Group();
            box.userData.desert=true;
            box.userData.key='iria';
            box.position.set(x,desertHeight(x,z),z);
            oldChest(box,tileRandom(t.seed,731));
            box.traverse(n=>{if(n.material) n.material.transparent=true;});
            scene.add(box);
            boxes.set('iria',box);
            t.lesson.chest=box;
            return;
        }
    }
    function salvage(me){
        if(trip.lesson){
            const lesson=trip.lesson;
            if(lesson.killedAt && !lesson.chest && !lesson.retreat && serverNow()>=lesson.killedAt+8000)
                placeLessonChest(trip,me);
            return;
        }
        // Solo construir restos dentro del área de terreno ya muestreada.
        if(trip.anchor && distance(me,trip.anchor)<2) return;
        trip.anchor={x:me.x,z:me.z};
        const cx=Math.floor(me.x/32),cz=Math.floor(me.z/32);
        const keep=new Set();
        for(let x=cx-1;x<=cx+1;x++) for(let z=cz-1;z<=cz+1;z++){
            const site=wreckSite(x,z,trip.seed);
            if(!site || distance(site,me)>16 || distance(site,trip.out)<6) continue;
            const {x:a,z:b,rand}=site,key='wreck_'+x+'_'+z;
            if(hasFloorAt(a,b) || hasFloorAt(a-2,b) || hasFloorAt(a+2,b) || hasFloorAt(a,b-2) || hasFloorAt(a,b+2)) continue;
            keep.add(key);
            if(boxes.has(key)) continue;
            const box=new THREE.Group();
            box.userData.desert=true;
            box.userData.unlocked=trip.rolls.has(key);
            box.userData.loot=trip.rolls.get(key);
            box.userData.key=key;
            box.position.set(a,desertHeight(a,b),b);
            oldChest(box,rand);
            if(box.userData.unlocked) box.getObjectByName('lid').rotation.x=-1.88;
            wreckage(box,rand);
            box.traverse(node=>{if(node.material) node.material.transparent=true;});
            scene.add(box);boxes.set(key,box);
        }
        for(const [key,box] of boxes) if(!keep.has(key)){dispose(box);boxes.delete(key);}
    }
    function hoverName(ray){
        if(!trip?.outside) return;
        const tunnel=worldItemMeshes[trip.id];
        if(tunnel && ray.intersectObject(tunnel,true).length) return items[trip.id]?.name || 'Escotilla';
        const box=boxUnderPointer(ray);
        if(box) return box.userData.unlocked?'Caja abierta':'Caja de suministros';
    }
    function click(ray){
        if(!trip) return false;
        if(!trip.outside || trip.suffocating) return true;
        const tunnel=worldItemMeshes[trip.id];
        if(tunnel && distance(players[myId],trip.out)<=2.6 && ray.intersectObject(tunnel,true).length){
            enterTunnel(true);
            return true;
        }
        const box=boxUnderPointer(ray);
        if(!box) return true;
        if(distance(players[myId],box.position)>2.6) showToast('Acércate a la caja.');
        else inspect(box);
        return true;
    }
    function boxUnderPointer(ray){
        const hit=ray.intersectObjects([...boxes.values()].filter(box=>box.visible),true)[0];
        if(!hit) return;
        const point=hit.point.clone().project(camera);
        if(Math.hypot(point.x*innerWidth,point.y*innerHeight)*.5>=trip.lightRadius) return;
        let box=hit.object;
        while(box && !box.userData.key) box=box.parent;
        return box;
    }
    function inspect(box){
        if(!trip?.outside || boxes.get(box.userData.key)!==box || trip.suffocating || openingBox || distance(players[myId],box.position)>2.6) return;
        const {key,loot}=box.userData;
        if(trip.opened.has(key)) return;
        if(!box.userData.unlocked){
            openingBox={box,start:serverNow()};
            stopMovement(false);
            return;
        }
        trip.viewing=box;
        const panel=document.getElementById('salvage-panel');
        const slots=document.getElementById('salvage-slots');
        slots.replaceChildren();
        function collect(index){
            if(panel.hidden || trip?.viewing!==box || !trip.outside || trip.suffocating ||
                players[myId].health<=0 || distance(players[myId],box.position)>2.6) return;
            const before=trip.cargo.length;
        takeLoot(trip.cargo,loot,index);
        if(trip.lesson && key==='iria' && trip.cargo.length>before) trip.lesson.collected=trip.cargo[before];
            renderCargo();
            if(!loot.some(Boolean)){
                trip.opened.add(key);
                closeLoot();
            }else{
                if(trip.cargo.length===10) showToast('Bolsa de expedición llena.');
                inspect(box);
            }
        }
        loot.forEach((entry,i)=>{
            const slot=entry?craftSquare(entry.id,entry.count>1?entry.count:null):document.createElement('span');
            slot.classList.add('slot');
            if(entry) slot.ondblclick=()=>collect(i);
            slots.append(slot);
        });
        document.getElementById('salvage-close').onclick=closeLoot;
        document.getElementById('salvage-all').onclick=()=>collect();
        document.getElementById('salvage-space').textContent='Bolsa · '+trip.cargo.length+'/10';
        openPanel(panel);
    }
    function takeLoot(cargo,loot,index){
        for(let i=0;i<loot.length && cargo.length<10;i++){
            if(!loot[i] || (index!==undefined && index!==i)) continue;
            cargo.push(loot[i]);
            loot[i]=null;
        }
    }
    function closeLoot(){
        if(!trip?.viewing) return;
        trip.viewing=null;
        document.getElementById('salvage-panel').hidden=true;
    }
    function animateLid(now){
        const {box,start}=openingBox;
        const lid=box.getObjectByName('lid');
        if(distance(players[myId],box.position)>2.6){
            lid.rotation.x=0;openingBox=null;return;
        }
        const f=Math.min(1,(now-start)/2400);
        lid.rotation.x=-1.88*f*f*(3-2*f)+.035*Math.sin(f*56)*(1-f);
        if(f>=1){
            openingBox=null;box.userData.unlocked=true;
            box.userData.loot=rewardFor(trip,box.userData.key);
            inspect(box);
        }
    }
    // Los NPC de una salida son privados, igual que sus cajas y su posición.
    function clearSandEnemy(t){
        const id=t.enemyId;
        if(!id) return;
        for(const [key,effect] of Object.entries(effects)) if(effect.targetId===id) delete effects[key];
        delete enemies[id];
        delete npcPathCache[id];
        delete npcLastAttack[id];
        delete npcLastHitAt[id];
        releaseEnemyMesh(id);
        if(selectedEnemyId===id){selectedEnemyId=null;renderTargetPanel();}
        if(lockedTargetId===id) lockedTargetId=lockedTargetType=null;
        t.enemyId=null;
    }
    function sandEnemy(id,me,x,z,now){
        const level=Math.max(1,(me.level||1)-2);
        const health=Math.round(45+level*18+level*level*1.6);
        return {id,defId:'dune-golem',model:'monster-goleling',role:'melee',name:'Gólem de arena',level,expedition:true,
            animations:{Run:'CharacterArmature|Fast_Flying',Idle:'CharacterArmature|Flying_Idle',Punch:'CharacterArmature|Punch'},impactFx:'fracture',
            x,z,y:terrainHeightAt(x,z),health,maxHealth:health,createdAt:now,
            targetId:me.id,damage:3+Math.floor(level*1.25),speed:3.1,scale:.64};
    }
    function sandNpcTick(fight){
        const t=trip,me=players[myId],now=Date.now();
        if(!t?.outside || t.suffocating || !(me?.health>0)) return;
        if(t.enemyId){
            const e=enemies[t.enemyId];
            if(!e || distance(e,me)>24 || (e.deathAt && now-e.deathAt>1200)) return clearSandEnemy(t);
            if(!e.health || !enemyMeshes[e.id] || now-e.createdAt<1200 || me.protectedUntil>serverNow() ||
                globalThis.skillKit?.stunned(e.id)) return;
            const speed=getEnemySpeedFactor(e.id);
            if(speed>0) fight(e,e,me,distance(e,me),speed,false,[e],now);
            return;
        }
        if(t.lesson?.killedAt || t.lesson?.retreat) return;
        if(!t.spawnAt) t.spawnAt=now+(t.lesson?1800:14000+Math.random()*16000);
        if(now<t.spawnAt || distance(me,t.out)<(t.lesson?1.7:4)) return;
        t.spawnAt=now+1000;
        if(requestModel('monster-goleling')) return;
        for(let i=0;i<12;i++){
            const angle=Math.random()*Math.PI*2;
            const x=me.x+4*Math.cos(angle),z=me.z+4*Math.sin(angle);
            if(hasFloorAt(x,z) || desertRockBlocks(me,x,z,.45)) continue;
            if(t.lesson && npcLineBlocked({x:me.x,z:me.z,expedition:true},{x,z},.45)) continue;
            const id='dune_'+t.seed+'_'+now;
            t.enemyId=id;t.spawnAt=0;
            enemies[id]=sandEnemy(id,me,x,z,now);
            updateEnemyMesh(enemies[id]);
            return;
        }
    }
    function enemyDrop(enemy){
        if(!trip?.outside || trip.enemyId!==enemy.id || enemy.deathAt) return;
        enemy.deathAt=Date.now();
        if(trip.lesson) trip.lesson.killedAt=serverNow();
        const pool=Math.random()<.2?Astra.relics.slice(0,3):Astra.parts;
        const id=pool[Math.floor(Math.random()*pool.length)];
        const stack=trip.cargo.find(entry=>entry.id===id);
        if(stack) stack.count++;
        else if(trip.cargo.length<10) trip.cargo.push({id,count:1});
        else return showToast('Bolsa de expedición llena. No entró '+defs[id].name+'.');
        renderCargo();
        if(trip.viewing) inspect(trip.viewing);
        showToast('+1 '+defs[id].name+' · Expedición '+trip.cargo.length+'/10','info');
    }

    // El último tramo puede quedar oculto por el refugio. Solo recalcular al
    // desplazarse, y reutilizar las mismas colisiones que los NPC del exterior.
    function returnGuide(t,me,now){
        const direct=distance(me,t.out);
        if(direct<=2.6) return {target:t.out,meters:direct,detour:false};
        const cached=t.guide;
        if(!cached || cached.tiles!==floorTiles || (now>=cached.next && distance(cached,me)>.35)){
            const start={x:me.x,z:me.z,expedition:true};
            const blocked=npcLineBlocked(start,t.out,.35);
            let path=blocked ? npcPath(start,t.out,.35) : null;
            if(blocked && !path){
                // Desde lejos es más barato buscar el rodeo desde la escotilla.
                const reverse=npcPath({...t.out,expedition:true},start,.35);
                if(reverse) path=reverse.reverse().slice(1);
            }
            path=path || [];
            if(path.at(-1)!==t.out) path.push(t.out);
            let tail=0;
            for(let i=1;i<path.length;i++) tail+=distance(path[i-1],path[i]);
            t.guide={...start,tiles:floorTiles,next:now+350,target:path[0],tail,detour:path.length>1,blocked};
        }
        const g=t.guide;
        return {target:g.target,meters:distance(me,g.target)+g.tail,detour:g.detour,blocked:g.blocked};
    }

    function updateTrip(now){
        const me=players[myId],t=trip;
        if(me?.health<=0 && t.cargo.length && !t.suffocating) showToast('Perdiste el botín de la expedición.');
        if(!me || myId!==t.owner || activeDungeonId!==t.room || me.health<=0 || (typeof gameReady!=='undefined' && !gameReady)) return finish(false);
        if(items[t.id]?.location?.type!=='world' || distance(items[t.id].location,t.out)>.01){
            t.cargo=[];
            return finish(true);
        }
        const exterior=t.outside || (t.returning ? now<t.until : now>=t.until);
        storm.classList.toggle('wind',exterior);
        if(t.exterior!==exterior){
            t.exterior=exterior;
            refreshDesert(scene,me,floorTiles,floorHeights);
        }
        arrow.parentNode.hidden=!t.outside;
        if(!t.outside){
            const left=Math.ceil((t.until-now)/1000);
            status.textContent=now<t.entered+crossing?'Entrando a la escotilla':
                left>0?'Despresurizando · '+left+' s':t.returning?'Entrando al refugio':'Saliendo al desierto';
            return;
        }
        refreshDesert(scene,me,floorTiles,floorHeights);
        if(t.viewing && (distance(me,t.viewing.position)>2.6 || document.getElementById('salvage-panel').hidden)) closeLoot();
        salvage(me);
        const d=distance(t.out,me);
        filter.value=Math.max(0,(t.filterUntil-now)/1000);
        air.value=Math.max(0,(t.airUntil-now)/1000);
        const oxygen=air.value/150;
        const lightRadius=airLight(storm,oxygen);
        if(boxes.size || t.enemyId) t.lightRadius=Math.min(innerWidth,innerHeight)*lightRadius/100;
        // El degradado de tormenta recorta cada píxel, incluso en los restos que sobresalen.
        for(const box of boxes.values()){
            const opacity=salvageOpacity(distance(me,box.position));
            box.visible=opacity>0;
            if(box.userData.opacity===opacity) continue;
            box.userData.opacity=opacity;
            box.traverse(node=>{if(node.material) node.material.opacity=opacity;});
        }
        if(!t.speedAt || now>=t.speedAt){
            t.speed=getMoveSpeedFor(myId,now);
            t.speedAt=now+500;
        }
        const speed=t.speed;
        const guide=returnGuide(t,me,now);
        const margin=Math.floor(air.value-5-guide.meters*1.25/Math.max(.01,speed));
        if(t.lesson && margin<=25) t.lesson.retreat=true;
        warning.textContent=filter.value<=0?'Filtro roto · Pierdes vida':margin<=10?'Oxígeno bajo':'';
        warning.style.color=margin<=10?'#ff826a':'#ffe3ae';
        if(air.value<=0){
            action.hidden=true;
            if(!t.suffocating){
                t.suffocating=true;
                myRef.child('health').set(0).catch(()=>{t.suffocating=false;});
                showToast('Sin oxígeno. Perdiste el botín de la expedición.');
            }
            return;
        }
        const ticks=now>=t.filterUntil?1+Math.floor((now-t.filterUntil)/2000):0;
        if(ticks>(t.damageTicks||0)){
            const loss=(ticks-(t.damageTicks||0))*Math.max(1,Math.ceil((me.maxHealth||100)*.01));
            t.damageTicks=ticks;
            myRef.child('health').transaction(h=>h>0?Math.max(0,h-loss):undefined)
                .catch(()=>showToast('No se pudo sincronizar el daño del filtro.'));
        }
        const dx=guide.target.x-me.x,dz=guide.target.z-me.z;
        arrow.style.transform='rotate('+Math.atan2(dx-dz,-.78*(dx+dz))+'rad)';
        status.textContent='Escotilla · '+Math.ceil(guide.meters)+' m'+
            (guide.detour?' · Sigue la flecha para rodear':guide.blocked?' · Rodea el obstáculo':'');
        action.hidden=false;
        if(d<=2.6){
            const visitor=visitors.get(t.id);
            action.textContent=visitor?'Escotilla ocupada · '+Math.max(1,Math.ceil((visitor.ends-now)/1000))+' s':'↙ Entrar a la escotilla';
            action.onclick=()=>enterTunnel(true);
            return;
        }
        let closest=null,range=2.6;
        for(const [key,box] of boxes){
            if(t.opened.has(key)) continue;
            const dist=distance(me,box.position);
            if(dist<range){range=dist;closest=box;}
        }
        if(openingBox){
            action.textContent='Abriendo · '+Math.ceil((2400-now+openingBox.start)/1000)+' s';
            action.onclick=null;return;
        }
        if(!closest){action.hidden=true;return;}
        action.textContent=closest.userData.unlocked?'Ver caja':'Abrir caja';
        action.onclick=()=>inspect(closest);
    }
    globalThis.clearInterruption=id=>{alerts.get(id)?.node.remove();alerts.delete(id);};
    globalThis.markInterruption=(id,seconds,until=serverNow()+seconds*1000)=>{
        if(!id || !until || until<=serverNow() || alerts.get(id)?.until>=until) return;
        const node=alerts.get(id)?.node || document.createElement('div');
        node.className='interrupted';
        if(!node.parentNode) document.body.append(node);
        alerts.set(id,{node,until});
    };
    function tick(){
        if(!trip && !alerts.size) return;
        const now=serverNow();
        if(trip && (!trip.next || now>=trip.next)){
            trip.next=now+100;
            updateTrip(now);
        }
        if(openingBox && trip?.outside) animateLid(now);
        if(trip && !trip.outside && players[myId] && myId===trip.owner) passage(trip,now);
        for(const [id,{node,until}] of alerts){
            const target=players[id]||enemies[id];
            if(!target || until<=now){clearInterruption(id);continue;}
            const p=new THREE.Vector3(target.x,(target.y||0)+2.6,target.z).project(camera);
            node.hidden=p.z>1 || (id!==myId && !sight.visible(target));
            node.style.left=(1+p.x)*50+'%';node.style.top=(1-p.y)*50+'%';
            const label='INTERRUMPIDO · '+Math.ceil((until-now)/1000);
            if(node.textContent!==label) node.textContent=label;
        }
    }
    return {airLight,stationGlow,chestBlocks,oldChest,wreckage,sandEnemy,sandNpcTick,enemyDrop,takeLoot,prepareSupply,visitorGates,beginVisit,releaseVisit,visitorBusy,passage,crossing,
        get guidedTrip(){return trip?.lesson ? trip : null;},
        get cargoCount(){return cargoOwner===myId ? stored.length : null;},
        oxygenRemaining(now){return trip?.outside ? Math.max(0,(trip.airUntil-now)/1000) : 150;},
        loadCargo,addRewards,rewardFor,rollSalvage,wreckSite,salvageOpacity,opening,syncDoors,yaw,tick,click,hoverName,interact,scan,panel,edge,reserved,neon,get active(){return !!trip;},get sealed(){return trip && !trip.outside;},get exterior(){return !!(trip?.exterior || trip?.outside);},get outside(){return !!trip?.outside;}};
})();
