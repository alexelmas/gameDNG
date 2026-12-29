// Dos bolsillos separados, misma cuenta:
// - character: energía del personaje; solo baja al usar spells y se regenera sola.
// - rooms[room]: energía del lugar (lobby o cada mazmorra); la gastan los trabajos
//   de las máquinas de esa sala y la regeneran sus baterías (más la base).
// La cuenta guarda el saldo al cambiar la carga. No hace falta escribir cada segundo.
const Energy = (() => {
    const drain=1.25;
    const consumption=pool=>pool?.regulator ? drain/5 : drain;
    const timeFactor=pool=>pool?.regulator ? 4 : 1;
    const num=(v,fallback)=>Number.isFinite(Number(v))?Number(v):fallback;
    // Migra el estado anterior (un solo pool plano) al formato por bolsillos.
    function normalize(state,room,now) {
        if (!state || state.character) return state;
        const character={value:num(state.value,0),at:num(state.at,now),max:num(state.max,100),regen:num(state.regen,0)};
        const rooms={};
        if (room && state.jobs && Object.keys(state.jobs).length)
            rooms[room]={value:character.max,at:now,max:character.max,regen:character.regen,jobs:{...state.jobs}};
        return {character,rooms,batteries:{...(state.batteries||{})}};
    }
    function generation(state,room) {
        const s=state?.character?state:normalize(state,room,Date.now());
        if (!s) return 0;
        if (!room) return s.character.regen||0;
        return (s.rooms?.[room]?.regen||0)+(s.batteries?.[room]||0);
    }
    function advancePool(pool,now,production) {
        const jobs={...(pool.jobs||{})};
        let value=num(pool.value,0),at=num(pool.at,now);
        if(!pool.waiting && !Object.keys(jobs).length){
            value=Math.max(0,Math.min(pool.max,value+production*Math.max(0,now-at)/1000));
            return {...pool,jobs,value,at:Math.max(at,now)};
        }
        const perMachine=consumption(pool);
        // La espera persiste entre sesiones. outages sólo contiene los cambios
        // pendientes de aplicar a los relojes de las máquinas de esta sala.
        const waiting={...pool.waiting}, outages={...pool.outages};
        const target=pool.autoStart ? pool.max*pool.autoStart.percent/100 : 0;
        while(true){
            for(const [key,end] of Object.entries(jobs)) if(!(end>at)) delete jobs[key];
            if(target>0 && value>=target){
                for(const [key,stop] of Object.entries(waiting)){
                    const shift=at-stop.at;
                    jobs[key]=stop.end+shift;
                    const original=outages[key]?.end ?? stop.end;
                    outages[key]={end:original,shift:jobs[key]-original};
                    delete waiting[key];
                }
            }
            if(!(at<now)) break;
            const ends=Object.values(jobs);
            const rate=production-perMachine*ends.length;
            const recharge=rate>0 && target>value && Object.keys(waiting).length
                ? at+(target-value)*1000/rate : Infinity;
            const cut=rate<0 ? at+value*1000/(-rate) : Infinity;
            const until=Math.min(now,cut,recharge,...ends);
            value=Math.min(pool.max,Math.max(0,value+rate*(until-at)/1000));
            at=until;
            if(at===recharge) value=target;
            if(at===cut){
                value=0;
                for(const [key,end] of Object.entries(jobs)){
                    if(end>at){
                        const original=outages[key]?.end ?? end;
                        outages[key]={at,end:original,shift:end-original};
                        if(target>0) waiting[key]={at,end};
                    }
                    delete jobs[key];
                }
            }
        }
        const next={...pool,value,at,jobs};
        if(Object.keys(waiting).length) next.waiting=waiting;
        else delete next.waiting;
        if(Object.keys(outages).length) next.outages=outages;
        return next;
    }
    function advance(state,now,room,legacyRoom) {
        if (!state) return state;
        const s=normalize(state,room,now);
        const rooms={...s.rooms}, batteries={...s.batteries};
        // El saldo ya pertenecía al personaje. Trasladarlo junto con sus trabajos en curso.
        if(legacyRoom && room && !rooms[room] && rooms[legacyRoom]){
            rooms[room]=rooms[legacyRoom];
            if(batteries[legacyRoom]) batteries[room]=batteries[legacyRoom];
            delete rooms[legacyRoom];
            delete batteries[legacyRoom];
        }
        if (room && !rooms[room])
            rooms[room]={value:s.character.max,at:now,max:s.character.max,regen:s.character.regen,jobs:{}};
        const next={...s,character:advancePool(s.character,now,s.character.regen||0),rooms:{},batteries};
        for(const [id,pool] of Object.entries(rooms))
            next.rooms[id]=advancePool(pool,now,(pool.regen||0)+(batteries[id]||0));
        return next;
    }
    function poolOf(state,room) {
        return room ? state.rooms?.[room] : state.character;
    }
    // Sin key gasta del personaje (spells); con key gasta de la sala indicada (máquinas).
    function spend(state,cost,key,end,room) {
        const pool=poolOf(state,key?room:null);
        if (!pool) return null;
        if (key && (pool.jobs?.[key] || pool.value<=0)) return null;
        const nextPool={...pool,value:pool.value-cost,jobs:key?{...pool.jobs,[key]:end}:(pool.jobs||{})};
        if (nextPool.value<0) return null;
        if(key && pool.waiting?.[key]){
            nextPool.waiting={...pool.waiting};
            delete nextPool.waiting[key];
        }
        return key
            ? {...state,rooms:{...state.rooms,[room]:nextPool}}
            : {...state,character:nextPool};
    }
    function planGrowth(state,room,key,stockAt,unitMs,capacity,continuing){
        const pool=state?.rooms?.[room];
        if(!pool) return null;
        const end=stockAt+capacity*unitMs;
        if(continuing){
            if(!pool.jobs?.[key]) return null;
            return {...pool,jobs:{...pool.jobs,[key]:end}};
        }
        return spend(state,0,key,end,room)?.rooms[room]||null;
    }
    return {advance,spend,generation,drain,consumption,timeFactor,planGrowth};
})();

let powerState=null, powerOwner=null, powerRef=null, roomPowerReady=false;
let nextPowerFrame=0, lastEnergySent='';
let legacyPowerRoom=null;
function currentRoomPower(){
    return powerState?.rooms?.[activeDungeonId];
}
function connectEnergy(legacyRoom=null){
    legacyPowerRoom=legacyRoom;
    const owner=myId;
    powerOwner=owner;
    powerState=null;
    roomPowerReady=false;
    lastEnergySent='';
    powerRef=db.ref('playerInventoryState/'+owner+'/energy');
    powerRef.on('value',snap=>{
        if(owner!==myId) return;
        powerState=snap.val();
        nextPowerFrame=0;
        syncEnergy();
    });
}
function changeEnergy(change){
    const now=serverNow();
    return powerRef.transaction(raw=>change(raw && Energy.advance(raw,now,activeDungeonId,legacyPowerRoom),now))
        .catch(()=>{showToast('No se pudo guardar la energía.');return null;});
}
// Un corte puede haber ocurrido entre sesiones. Los trabajos de una misma tanda
// comparten su fecha final y se congelan juntos, incluidos todos los resultados.
function outagePatch(pool,records,owner,room){
    const updates={};
    for(const [id,record] of Object.entries(records)){
        const loc=record.location;
        if(!loc) continue;
        const path='instances/items/'+id+'/location/';
        if(loc.type==='world' && loc.switchedOn && !pool.autoStart && record.ownerId===owner)
            updates[path+'switchedOn']=false;
        if(loc.type==='world' && !loc.idle && (loc.operator||record.ownerId)===owner){
            const cut=pool.outages['grow_'+id];
            if(cut && loc.readyAt===cut.end){
                updates[path+'pausedAt']=cut.at??null;
                if(cut.shift){
                    updates[path+'readyAt']=loc.readyAt+cut.shift;
                    updates[path+'startAt']=loc.startAt+cut.shift;
                    if(loc.unitMs) updates[path+'stockAt']=loc.stockAt+cut.shift;
                }
            }
        }
        const work=loc.work;
        if(!loc.pending || !work || work.manual || record.ownerId!==owner) continue;
        const key=work.powerKey || (work.kind==='craft'?'craft_'+loc.containerId:work.kind);
        const cut=pool.outages[key];
        if(cut && work.end===cut.end){
            updates[path+'work/pausedAt']=cut.at??null;
            if(cut.shift){
                updates[path+'work/start']=work.start+cut.shift;
                updates[path+'work/end']=work.end+cut.shift;
            }
        }
    }
    const {outages,...balance}=pool;
    updates['playerInventoryState/'+owner+'/energy/rooms/'+room]=balance;
    return updates;
}

let savingOutage=false,nextPowerCheck=0;
function checkRoomPower(now,force=false){
    if(!roomPowerReady || powerOwner!==myId || !powerState || savingOutage) return;
    if(!force && now<nextPowerCheck) return;
    nextPowerCheck=now+100;
    const room=activeDungeonId;
    const pool=Energy.advance(powerState,now,room,legacyPowerRoom).rooms[room];
    if(!pool.outages || !Object.keys(pool.outages).length) return;
    savingOutage=true;
    db.ref().update(outagePatch(pool,instances,myId,room)).then(()=>{
        const message=pool.waiting ? 'Sin energía. Reencendido al '+pool.autoStart.percent+' %.' :
            pool.autoStart ? 'Se reanudó la producción automática.' : 'Se agotó la energía. Las máquinas quedaron en pausa.';
        showToast(message,'info');
    },()=>showToast('No se pudo guardar la pausa por falta de energía.')).finally(()=>{
        savingOutage=false;
    });
    return true;
}

function syncEnergy(stats){
    if(!playerReady || !roomPowerReady || powerOwner!==myId || !players[myId]) return;
    if(checkRoomPower(serverNow(),true)) return;
    stats=stats||computeStats();
    const max=stats.energy, regen=stats.energyRegen, room=activeDungeonId;
    let output=0;
    for(const item of Object.values(items)){
        if(item.battery && item.ownerId===myId && item.location?.type==='world' && !item.location.picking && !item.location.pausedAt)
            output+=1+(item.location.tier||0);
    }
    const roomPool=powerState?.rooms?.[room];
    if(powerState?.character?.max===max && powerState?.character?.regen===regen &&
        roomPool?.max===max && roomPool?.regen===regen && (powerState.batteries?.[room]||0)===output) return;
    changeEnergy((s,at)=>{
        const batteries={...s?.batteries};
        if(output) batteries[room]=output;
        else delete batteries[room];
        const character=s?.character || {value:max,at};
        const currentRoom=s?.rooms?.[room]||{value:max,at,jobs:{}};
        return {...s,batteries,
            character:{...character,max,regen,value:Math.min(max,Math.max(0,character.value))},
            rooms:{...s?.rooms,[room]:{...currentRoom,max,regen,value:Math.min(max,Math.max(0,currentRoom.value))}}};
    });
}
function energyAvailable(cost,key,end,commit=true,updates=null){
    const room=activeDungeonId;
    const state=powerOwner===myId && powerState && Energy.advance(powerState,serverNow(),room,legacyPowerRoom);
    const next=state && Energy.spend(state,cost,key,end,room);
    if(!next){
        const pool=state && (key?state.rooms[room]:state.character);
        showToast(state&&pool?'Energía insuficiente. Disponible: '+Math.max(0,Math.floor(pool.value)):'Cargando energía…', state && pool ? 'error' : 'info');
        return false;
    }
    // Con una orden de producción la energía de sala viaja en la misma
    // escritura que los insumos y el resultado, protegida por la revisión.
    if(updates) updates['playerInventoryState/'+myId+'/energy/rooms/'+room]=next.rooms[room];
    else if(commit) changeEnergy(s=>s && Energy.spend(s,cost,key,end,room) || undefined);
    return true;
}
function startPowerJob(key,end,updates=null){
    return energyAvailable(0,key,end,true,updates);
}
function renderEnergyBar(prefix,p){
    const fill=document.getElementById(prefix+'-energy-fill');
    fill.parentElement.hidden=!p;
    if(!p) return;
    const max=p.maxEnergy||100, value=p.energy??max;
    fill.style.width=Math.min(100,100*value/max)+'%';
    document.getElementById(prefix+'-energy-text').textContent=Math.floor(value)+' / '+fmtNum(max);
}
// Acumular solo subidas observadas en la barra del personaje, sin contar recargas instantáneas.
let energySample=null;
function trackPassiveEnergy(me,pool,now){
    const last=energySample;
    if(!passiveEnergyRate || !pool.regen || !(me.health>0)){
        energySample=null;
        return;
    }
    const sample=energySample={me,at:now,value:pool.value,since:now,gain:0};
    if(last?.me!==me || now<=last.at || now-last.at>1500) return;
    const seconds=(now-last.at)/1000;
    const delta=pool.value-last.value;
    sample.since=last.since;
    sample.gain=last.gain;
    if(delta>0 && delta<=pool.regen*seconds+.001) sample.gain+=delta;
    if(now-sample.since>=1000 || pool.value>=pool.max){
        if(sample.gain>0) passiveGain(me,sample.gain,true);
        sample.gain=0;
        sample.since=now;
    }
}

function updateEnergy(){
    if(!playerReady || powerOwner!==myId || !powerState || !players[myId] || performance.now()<nextPowerFrame) return;
    nextPowerFrame=performance.now()+200;
    const room=activeDungeonId;
    const now=serverNow();
    const s=Energy.advance(powerState,now,room,legacyPowerRoom), me=players[myId];
    trackPassiveEnergy(me,s.character,now);
    const roomPool=s.rooms[room];
    // Barra del personaje: bolsillo de spells. Contador junto al dinero: sala actual.
    const energy=Math.floor(s.character.value), maxEnergy=s.character.max;
    me.energy=energy;
    me.maxEnergy=maxEnergy;
    renderEnergyBar('player',me);
    updateHealthBar(me);
    const key=energy+'/'+maxEnergy;
    const rate=Energy.generation(s,room)-Energy.consumption(roomPool)*Object.keys(roomPool.jobs||{}).length;
    const label=(roomPool.regulator?'❄ ECO ':'')+'⚡ '+(roomPool.value>0 && roomPool.value<1?'<1':Math.floor(roomPool.value))+'/'+roomPool.max+'  '+(rate>=0?'+':'')+Number(rate.toFixed(2))+'/s';
    const hud=document.getElementById('energy-count');
    if(hud.textContent!==label) hud.textContent=label;
    if(lastEnergySent!==key){
        lastEnergySent=key;
        myRef.update({energy,maxEnergy});
    }
}
