// Dos bolsillos separados, misma cuenta:
// - character: energía del personaje; solo baja al usar spells y se regenera sola.
// - rooms[room]: energía del lugar (lobby o cada mazmorra); la gastan los trabajos
//   de las máquinas de esa sala y la regeneran sus baterías (más la base).
// La cuenta guarda el saldo al cambiar la carga. No hace falta escribir cada segundo.
const Energy = (() => {
    const drain=.625;
    const queuedJob=key=>key.startsWith('craft_') || key.startsWith('recycle_');
    const mode=pool=>!pool?.regulator?'Normal':pool.adjustment!=null?(pool.adjustment>0?'+':'')+pool.adjustment+'%':pool.sport?'Deporte':'Eco';
    const limits=(tier=0)=>{const n=Math.min(4,Math.max(0,tier));return {max:20+10*n,step:[10,5,4,2,1][n]};};
    const percent=pool=>!pool?.regulator?0:pool.adjustment??(pool.sport?100:-60);
    const adjust=(value,dir,{max,step})=>Math.max(-max,Math.min(max,value+dir*step));
    const consumption=pool=>pool?.regulator && pool.adjustment!=null ? drain/2*(1+pool.adjustment/100) : !pool?.regulator ? drain/2 : pool.sport ? drain : drain/5;
    const consumptionLabel=pool=>String(Math.round(consumption(pool)*1000)/1000).replace('.',',');
    const timeFactor=pool=>pool?.regulator && pool.adjustment!=null ? 2/(1+pool.adjustment/100) : !pool?.regulator ? 2 : pool.sport ? 1 : 4;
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
    function production(pool,battery,now){
        return (pool?.regen||0)+(battery||0)+(pool?.linkUntil>now ? pool.links*.18 : 0);
    }
    function generation(state,room) {
        const s=state?.character?state:normalize(state,room,Date.now());
        if (!s) return 0;
        if (!room) return s.character.regen||0;
        const pool=s.rooms?.[room];
        if(pool?.restartAt>pool?.at) return 0;
        return production(pool,s.batteries?.[room],pool?.at);
    }
    function usage(pool,jobs=pool?.jobs||{}){
        const keys=Object.keys(jobs);
        if(!keys.length) return 0;
        // El controlador consume una sola vez aunque acelere varias impresoras.
        const active=new Set();
        for(const key of keys){
            const module=pool.boosters?.[key];
            if(module) active.add(module===true?key:module);
        }
        const modules=(pool.controls||0)+active.size;
        return consumption(pool)*keys.length+modules*.01;
    }
    function advancePool(pool,now,production,shelter=false) {
        const jobs={...(pool.jobs||{})};
        let value=num(pool.value,0),at=num(pool.at,now);
        let restartAt=pool.restartAt||0;
        if(!restartAt && !pool.waiting && !Object.keys(jobs).length){
            value=Math.max(0,Math.min(pool.max,value+production*Math.max(0,now-at)/1000));
            return {...pool,jobs,value,at:Math.max(at,now)};
        }

        // La espera persiste entre sesiones. outages sólo contiene los cambios
        // pendientes de aplicar a los relojes de las máquinas de esta sala.
        const waiting={...pool.waiting}, outages={...pool.outages};
        const target=pool.autoStart ? pool.max*pool.autoStart.percent/100 : 0;
        while(true){
            // Durante el apagón tampoco cargan las baterías ni las antenas.
            if(restartAt>at && now>at) at=Math.min(now,restartAt);
            for(const [key,end] of Object.entries(jobs)) if(!(end>at)) delete jobs[key];
            if(target>0 && value>=target){
                for(const [key,stop] of Object.entries(waiting)){
                    const shift=at-stop.at;
                    jobs[key]=stop.end+shift;
                    const original=outages[key]?.end ?? stop.end;
                    const previous=outages[key];
                    outages[key]={end:original,shift:jobs[key]-original};
                    if(queuedJob(key)){
                        // Un corte posterior no debe retrasar los pedidos que ya terminaron.
                        outages[key].delays=[...(previous?.delays||[]),{at:stop.at,shift}];
                    }
                    delete waiting[key];
                }
            }
            if(!(at<now)) break;
            const ends=Object.values(jobs);
            const rate=production-usage(pool,jobs);
            const recharge=rate>0 && target>value && Object.keys(waiting).length
                ? at+(target-value)*1000/rate : Infinity;
            // Con estabilizador, desconectar primero las cargas menos importantes.
            const reserve=pool.stabilizer && ends.length>1 ?
                Math.min(pool.max*.20,target?target*.8:Infinity)*(1-1/ends.length) : 0;
            const cut=rate<0 && ends.length ? at+Math.max(0,value-reserve)*1000/(-rate) : Infinity;
            const until=Math.min(now,cut,recharge,...ends);
            value=Math.min(pool.max,Math.max(0,value+rate*(until-at)/1000));
            at=until;
            if(at===recharge) value=target;
            if(at===cut){
                if(shelter && reserve===0){
                    value=0;
                    restartAt=at+4000;
                }
                const order=pool.priority||[];
                const rank=key=>order.findIndex(id=>['grow_'+id,'craft_'+id,'recycle_'+id].includes(key));
                const weight=k=>rank(k)<0?4:rank(k);
                const loads=Object.entries(jobs);
                if(reserve>0) loads.sort(([a],[b])=>weight(b)-weight(a));
                if(loads.some(([,end])=>end<=at) && reserve>0) continue;
                for(const [key,end] of loads){
                    if(end>at){
                        const original=outages[key]?.end ?? end;
                        const delays=outages[key]?.delays;
                        outages[key]={at,end:original,shift:end-original};
                        if(delays) outages[key].delays=delays;
                        if(target>0) waiting[key]={at,end};
                    }
                    delete jobs[key];
                    if(reserve>0) break;
                }
            }
        }
        const next={...pool,value,at,jobs};
        if(restartAt>at) next.restartAt=restartAt;
        else delete next.restartAt;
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
        for(const [id,pool] of Object.entries(rooms)){
            const shelter=typeof Dungeon!=='undefined' && Dungeon.isLobby(id);
            let p=pool;
            if(pool.linkUntil>pool.at && pool.linkUntil<now)
                p=advancePool(pool,pool.linkUntil,production(pool,batteries[id],pool.at),shelter);
            next.rooms[id]=advancePool(p,now,production(p,batteries[id],p.at),shelter);
        }
        return next;
    }
    function poolOf(state,room) {
        return room ? state.rooms?.[room] : state.character;
    }
    // Sin key gasta del personaje (spells); con key gasta de la sala indicada (máquinas).
    function spend(state,cost,key,end,room,extendFrom) {
        const pool=poolOf(state,key?room:null);
        if (!pool) return null;
        if (key && (pool.value<=0 || (pool.jobs?.[key] && !(queuedJob(key) &&
            pool.jobs[key]===extendFrom && end>extendFrom)))) return null;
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
    return {limits,percent,adjust,advance,spend,generation,drain,usage,consumption,consumptionLabel,mode,timeFactor,planGrowth};
})();

let powerState=null, powerOwner=null, powerRef=null, roomPowerReady=false;
let nextPowerFrame=0, lastEnergySent='', deficitRoom=null;
let legacyPowerRoom=null;
let lightCharge=1, lightingRoom=null, restoringSince=null;
function updateShelterCharge(room,pool){
    const wasOn=lightCharge>0;
    lightCharge=pool.max>0?Math.min(1,Math.max(0,pool.value/pool.max)):1;
    const on=lightCharge>0;
    if(lightingRoom!==room || globalThis.Expedition?.active || typeof Dungeon==='undefined' || !Dungeon.isLobby(room)){
        restoringSince=null;
    }else if(on!==wasOn){
        restoringSince=on?performance.now():null;
        globalThis.gameAudio?.play(on?'powerOn':'powerOff');
    }
    lightingRoom=room;
}
// Dos intentos breves del relé antes de recuperar la luz de manera progresiva.
function shelterFade(now){
    if(!Dungeon.isLobby(activeDungeonId) || globalThis.Expedition?.exterior) return 1;
    if(lightCharge===0) return 0;
    if(restoringSince===null) return 1;
    const ms=now-restoringSince;
    if(ms<950){
        const pulse=ms<290?ms/200:(ms-305)/230;
        return pulse>=0 && pulse<1 ? .68*Math.sin(Math.PI*pulse)**2 : 0;
    }
    const t=Math.min(1,(ms-950)/1200);
    if(t===1) restoringSince=null;
    return t*t*(3-2*t);
}
function shelterLightsOn(){
    return lightCharge>0 || !Dungeon.isLobby(activeDungeonId);
}
function shelterAmbient(){
    if(!Dungeon.isLobby(activeDungeonId) || globalThis.Expedition?.exterior) return 1;
    return lightCharge;
}
function showPowerBalance(state,room){
    const rate=Energy.generation(state,room)-Energy.usage(state.rooms[room]);
    if(rate< -1e-9) showToast('Déficit','deficit',true);
    else if(rate>1e-9) showToast('Superávit','surplus',true);
    else showToast('Estable','stable',true);
}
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
    deficitRoom=null;
    lightCharge=1;
    lightingRoom=restoringSince=null;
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
        if(!cut || work.end>cut.end) continue;
        const queued=(work.kind==='craft' || work.kind==='recycle') && work.end<cut.end;
        let shift=cut.shift||0;
        if(queued){
            shift=0;
            for(const delay of cut.delays||[]){
                if(work.end+shift<=delay.at) break;
                shift+=delay.shift;
            }
            if(!shift && !(work.end>cut.at)) continue;
        }
        if(!queued || work.pausedAt || work.end+shift>cut.at)
            updates[path+'work/pausedAt']=cut.at??null;
        if(shift){
            updates[path+'work/start']=work.start+shift;
            updates[path+'work/end']=work.end+shift;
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
    const owner=myId;
    db.ref().update(outagePatch(pool,instances,myId,room)).then(()=>{
        if(typeof Arrival!=='undefined' && Object.values(pool.outages).some(o=>o.at!=null)) Arrival.powerLost(owner,room);
        const message=pool.stabilizer && Object.values(pool.outages).some(o=>o.at) && pool.value>0 ?
            'El estabilizador pausó una máquina para conservar energía.' : pool.waiting ? 'Sin energía. Reencendido al '+pool.autoStart.percent+' %.' :
            pool.autoStart ? 'Se reanudó la producción automática.' : 'Se agotó la energía. Las máquinas quedaron en pausa.';
        if(!globalThis.Expedition?.active) showToast(message,'info',true);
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
    let output=0,controls=0,links=0,stabilizer='',priority=[];
    const boosters={},devices=Object.values(items);
    let pairs;
    for(const item of devices){
        if(item.ownerId===myId && item.location?.type==='world' && !item.location.picking){
            if(item.craftStation || item.collectInto){
                pairs ??= Astra.boostPairs(devices);
                const module=pairs.get(item.id);
                if(module) boosters[(item.craftStation?'craft_':'grow_')+item.id]=module.id;
            }
            if(item.utility && !item.boostTarget){
                const pool=powerState?.rooms?.[room];
                if(item.utility==='regulator'?pool?.regulator===item.id:
                   item.utility==='restart'?pool?.autoStart?.id===item.id:
                   item.utility==='siphon'?siphonLinks.has(item.id):true) controls++;
            }
            if(item.utility==='siphon' && siphonLinks.has(item.id)) links++;
            if(item.utility==='stabilizer' && (!stabilizer || item.id<stabilizer)){
                stabilizer=item.id;
                priority=item.location.priority||[];
            }
        }
        if(item.battery && item.ownerId===myId && item.location?.type==='world' && !item.location.picking && !item.location.pausedAt)
            output+=1+(item.location.tier||0);
    }
    const roomPool=powerState?.rooms?.[room];
    const sameNetwork=(roomPool?.controls||0)===controls && !roomPool?.standby &&
        Object.keys(roomPool?.boosters||{}).length===Object.keys(boosters).length && Object.keys(boosters).every(k=>roomPool.boosters[k]===boosters[k]) && (roomPool?.stabilizer||'')===stabilizer &&
        JSON.stringify(roomPool?.priority||[])===JSON.stringify(priority) && (roomPool?.links||0)===links &&
        (!links || roomPool.linkUntil>serverNow()+2000);
    if(sameNetwork && powerState?.character?.max===max && powerState?.character?.regen===regen &&
        roomPool?.max===max && roomPool?.regen===regen && (powerState.batteries?.[room]||0)===output) return;
    changeEnergy((s,at)=>{
        const batteries={...s?.batteries};
        if(output) batteries[room]=output;
        else delete batteries[room];
        const character=s?.character || {value:max,at};
        const currentRoom=s?.rooms?.[room]||{value:max,at,jobs:{}};
        return {...s,batteries,
            character:{...character,max,regen,value:Math.min(max,Math.max(0,character.value))},
            rooms:{...s?.rooms,[room]:{...currentRoom,max,regen,standby:null,controls,boosters,stabilizer,priority,links,linkUntil:links?at+6000:0,value:Math.min(max,Math.max(0,currentRoom.value))}}};
    });
}
function energyAvailable(cost,key,end,commit=true,updates=null,extendFrom){
    const room=activeDungeonId;
    const state=powerOwner===myId && powerState && Energy.advance(powerState,serverNow(),room,legacyPowerRoom);
    const next=state && Energy.spend(state,cost,key,end,room,extendFrom);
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
function startPowerJob(key,end,updates=null,extendFrom){
    return energyAvailable(0,key,end,true,updates,extendFrom);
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
    updateShelterCharge(room,roomPool);
    // Barra del personaje: bolsillo de spells. Contador junto al dinero: sala actual.
    const energy=Math.floor(s.character.value), maxEnergy=s.character.max;
    me.energy=energy;
    me.maxEnergy=maxEnergy;
    renderEnergyBar('player',me);
    updateHealthBar(me);
    const key=energy+'/'+maxEnergy;
    const rate=Energy.generation(s,room)-Energy.usage(roomPool);
    const deficit=rate < -1e-9 && Dungeon.isLobby(room);
    if(deficit && deficitRoom!==room && !globalThis.Expedition?.active) showPowerBalance(s,room);
    deficitRoom=deficit?room:null;
    const label=(roomPool.regulator?Energy.percent(roomPool)+'% ':'')+'⚡ '+(roomPool.value>0 && roomPool.value<1?'<1':Math.floor(roomPool.value))+'/'+roomPool.max+'  '+(rate>=0?'+':'')+Number(rate.toFixed(2))+'/s';
    const hud=document.getElementById('energy-count');
    if(hud.textContent!==label) hud.textContent=label;
    if(hud.style){
        const strength=Math.min(1,Math.abs(rate)/2);
        hud.style.color=Math.abs(rate)<1e-9?'':('hsl('+(rate<0?0:138)+' 95% '+Math.round(91-32*strength)+'%)');
    }
    if(lastEnergySent!==key){
        lastEnergySent=key;
        myRef.update({energy,maxEnergy});
    }
}
