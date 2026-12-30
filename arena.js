// La reserva de plazas y el reloj se comparten mediante los miembros de la sala.
const Arenas=(()=>{
    const modes={'1':2,'2':4,'5':10,free:10};
    const label=mode=>mode==='free'?'Todos contra todos':mode+' vs '+mode;
    // Compatibilidad con el campo obligatorio de las reglas antiguas de Firebase.
    const defaults=[{x:-7,z:1},{x:9,z:1}];
    function floor(saved={}){
        // Las versiones anteriores rellenaban la arena con celdas "grid".
        // Los diseños pintados por el dueño se guardan con su propia textura.
        const tiles={'0_0':'grid'};
        for(const [key,value] of Object.entries(saved||{})){
            if(value && value!=='grid') tiles[key]=value;
        }
        return tiles;
    }
    function phase(mode,members,now){
        const ready=Object.values(members).filter(m=>m.readyAt).sort((a,b)=>a.readyAt-b.readyAt);
        const last=ready[(mode==='free'?2:modes[mode])-1];
        if(!last) return {stage:'waiting'};
        const left=Math.ceil((last.readyAt+35000-now)/1000);
        return {stage:left>5?'prepare':left>0?'freeze':'fight',left,start:last.readyAt};
    }
    function reason(mode,members,level,now){
        const group=Object.values(members);
        if(group.length>=modes[mode]) return 'Completa';
        if(mode!=='free' && group.some(m=>Math.abs(m.level-level)>2)) return 'Fuera de nivel';
        if(['freeze','fight'].includes(phase(mode,members,now).stage)) return 'En combate';
        return '';
    }
    function reserve(mode,members,entry,now){
        if(members[entry.id]) return members;
        if(reason(mode,members,entry.level,now)) return;
        const used=new Set(Object.values(members).map(m=>m.slot));
        let slot=0;
        while(used.has(slot)) slot++;
        return {...members,[entry.id]:{...entry,slot}};
    }
    function rival(mode,a,b){
        return !!(a?.readyAt && b?.readyAt && a.id!==b.id && (mode==='free'||a.slot%2!==b.slot%2));
    }
    function spawn(slot){
        return {x:slot%2?25:-25,z:1+[0,2,-2,4,-4][Math.floor(slot/2)]};
    }
    function entry(slot,tiles,size){
        const cells=Object.keys(tiles).sort().map(key=>{
            const [x,z]=key.split('_').map(Number);
            return {x:(x+.5)*size,z:(z+.5)*size};
        });
        if(!cells.length) return {x:size/2,z:size/2};
        let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
        for(const p of cells){
            minX=Math.min(minX,p.x); maxX=Math.max(maxX,p.x);
            minZ=Math.min(minZ,p.z); maxZ=Math.max(maxZ,p.z);
        }
        const vertical=maxZ-minZ>maxX-minX;
        const used=new Set();
        let best;
        for(let i=0;i<=slot;i++){
            if(used.size===cells.length) used.clear();
            const offset=spawn(i);
            const x=(minX+maxX)/2+(vertical?offset.z-1:offset.x);
            const z=(minZ+maxZ)/2+(vertical?offset.x:offset.z-1);
            let distance=Infinity;
            for(const p of cells){
                if(used.has(p)) continue;
                const d=(p.x-x)**2+(p.z-z)**2;
                if(d<distance){distance=d;best=p;}
            }
            used.add(best);
        }
        return best;
    }
    return {modes,label,defaults,floor,phase,reason,reserve,rival,spawn,entry};
})();
if(typeof module!=='undefined') module.exports=Arenas;

globalThis.arenaMode=null;
function connectArena(room){
    const hud=document.getElementById('arena-hud'),text=hud.querySelector('strong');
    let members=room.members||{},previous=null,placed=null;
    const state={mode:room.arena,stage:'waiting',
        rival:id=>Arenas.rival(room.arena,members[myId],members[id]),
        canHit:id=>state.stage==='fight' && state.rival(id),
        entry:()=>Arenas.entry(members[myId]?.slot??0,floorTiles,CELL_SIZE)};
    globalThis.arenaMode=state;
    hud.hidden=false;
    db.ref('dungeonCatalog/'+room.id+'/members').on('value',snap=>{
        const next=snap.val()||{};
        for(const m of Object.values(next)){
            if(m.id!==myId && m.readyAt && !members[m.id]?.readyAt && members[myId]?.readyAt)
                showToast(m.name+' entró a la arena.','info');
        }
        members=next;
    });
    state.ready=()=>dungeonMemberRef.child('readyAt').set(firebase.database.ServerValue.TIMESTAMP);
    state.tick=()=>{
        const me=players[myId],member=members[myId];
        if(!me || !member || !scene) return;
        const {stage,start,left}=Arenas.phase(room.arena,members,serverNow());
        state.stage=stage;
        if(stage==='waiting') placed=null;
        if((stage==='freeze'||stage==='fight') && placed!==start){
            stopMovement(false);
            if(casting) interruptCast();
            aimingSlot=null;
            const pos=state.entry();
            Object.assign(me,pos,{y:terrainHeightAt(pos.x,pos.z)});
            syncMyPosition(true);
            placed=start;
        }
        if(previous!==stage){
            previous=stage;
            hud.classList.toggle('countdown',stage==='freeze');
        }
        const team=room.arena==='free'?'Libre':member.slot%2?'Equipo naranja':'Equipo celeste';
        const status=stage==='waiting'?'Esperando jugadores · '+Object.keys(members).length+'/'+Arenas.modes[room.arena]:
            stage==='prepare'?'Preparación · '+(left-5)+' s':stage==='freeze'?String(left):left>=-1?'¡A luchar!':'En combate';
        const label=stage==='freeze'?status:team+' · '+status;
        if(text.textContent!==label) text.textContent=label;
    };
}
