const siphonLinks=new Map();
let nextNetworkScan=0;
function renderPriorities(item,mine){
    const panel=document.getElementById('priorities');
    if(mine && item.utility==='relay') return Expedition.panel(panel,item);
    panel.hidden=!mine || item.utility!=='stabilizer';
    if(panel.hidden) return;
    const machines=ownMachines().filter(m=>!m.battery);
    const signature=JSON.stringify([item.id,item.location.priority,machines.map(m=>m.id)]);
    if(panel.signature===signature) return;
    panel.signature=signature;
    panel.replaceChildren();
    for(let i=0;i<3;i++){
        const select=document.createElement('select');
        select.setAttribute('aria-label','Prioridad '+(i+1));
        select.add(new Option((i+1)+' · Sin prioridad',''));
        for(const m of machines){
            const cell=Math.floor(m.location.x/2)+','+Math.floor(m.location.z/2);
            select.add(new Option((i+1)+' · '+m.name+' ('+cell+')',m.id));
        }
        select.value=item.location.priority?.[i]||'';
        select.onchange=()=>{
            const ids=Array.from(panel.children,s=>s.value);
            if(new Set(ids.filter(Boolean)).size!==ids.filter(Boolean).length){
                select.value=item.location.priority?.[i]||'';
                return showToast('Esa máquina ya tiene prioridad.');
            }
            db.ref('instances/items/'+item.id+'/location/priority').set(ids).then(()=>syncEnergy(),
                ()=>{panel.signature=null;showToast('No se pudieron guardar las prioridades.');});
        };
        panel.append(select);
    }
}
function antennaTargets(antennas,targets){
    const used=new Set(),pairs=new Map();
    for(const a of antennas.sort((a,b)=>a.id.localeCompare(b.id))){
        let closest,range=6;
        for(const e of targets){
            if(e.isDummy || !(e.health>0) || used.has(e.id)) continue;
            const d=Math.hypot(a.location.x-e.x,a.location.z-e.z);
            if(d<=range){range=d;closest=e;}
        }
        if(closest){used.add(closest.id);pairs.set(a.id,closest.id);}
    }
    return pairs;
}
function updateTechnology(working,now){
    if(now>=nextNetworkScan){
        nextNetworkScan=now+1000;
        const machines=Object.values(items).filter(m=>m.location?.type==='world' && !m.location.picking && Astra.machine(m));
        globalThis.Expedition?.scan(machines,now);
        const links=antennaTargets(machines.filter(m=>m.utility==='siphon'),Object.values(enemies));
        for(const [id,line] of siphonLinks) if(!links.has(id)){
            line.parent?.remove(line);line.geometry.dispose();line.material.dispose();siphonLinks.delete(id);
        }
        for(const [id,target] of links){
            if(!siphonLinks.has(id)){
                const geometry=new THREE.BufferGeometry();
                geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(6),3));
                const line=new THREE.Line(geometry,new THREE.LineDashedMaterial({color:0x62ffeb,dashSize:.23,gapSize:.12}));
                line.frustumCulled=false;
                siphonLinks.set(id,line);
            }
            const line=siphonLinks.get(id);
            line.userData.target=target;
            if(line.parent!==scene) scene.add(line);
        }
        syncEnergy();
    }
    for(const [id,line] of siphonLinks){
        const e=enemies[line.userData.target],l=items[id]?.location;
        line.visible=!!(l && e?.health>0 && (!sight || sight.visible(e)));
        if(!line.visible) continue;
        const pos=line.geometry.attributes.position;
        pos.setXYZ(0,e.x,(e.y||0)+1,e.z);
        pos.setXYZ(1,l.x,(l.y||0)+2,l.z);
        pos.needsUpdate=true;
        const length=Math.hypot(e.x-l.x,(e.y||0)-(l.y||0)-1,e.z-l.z);
        if(!line.geometry.attributes.lineDistance) line.computeLineDistances();
        const dist=line.geometry.attributes.lineDistance,offset=1-(now%700)/700*.35;
        dist.setX(0,offset);dist.setX(1,offset+length);dist.needsUpdate=true;
    }
}
