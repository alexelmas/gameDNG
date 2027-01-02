function isCapsule(item){
    return item?.restoreHp>0 || item?.restoreEnergy>0 || !!item?.supply;
}
let capsuleReady={};
function useCapsule(id) {
    const item=items[id], me=players[myId];
    if (!me || me.health<=0 || !isCapsule(item) || !isInventoryBagItem(item,myId)) return;
    const level=me.level || 1;
    if (level<(item.levelReq||1) || level>(item.maxLevel||30))
        return showToast('Nivel de uso · '+(item.levelReq||1)+'–'+(item.maxLevel || 30));
    if(item.supply){
        const apply=Expedition.prepareSupply(item);
        if(!apply) return;
        const path='instances/items/'+id;
        return commitInventory(item.stackCount>1?{[path+'/stackCount']:item.stackCount-1}:{[path]:null},apply);
    }
    const kind=item.restoreEnergy?'energy':'health';
    const now=serverNow(), left=Math.ceil(((capsuleReady[kind]||0)-now)/1000);
    if(left>0) return showToast((item.restoreEnergy?'Energía':'Vida')+' disponible en '+left+' s.');
    const updates={}, path='instances/items/'+id;
    updates['playerInventoryState/'+myId+'/capsuleReady/'+kind]=now+(item.restoreEnergy?30000:60000);
    let gain=0;
    if(item.restoreEnergy){
        if(powerOwner!==myId || !powerState) return showToast('Cargando energía…','info');
        const pool=Energy.advance(powerState,serverNow(),activeDungeonId).character;
        gain=Math.min(item.restoreEnergy,pool.max-pool.value);
        if(!(gain>0)) return showToast('Energía completa.','info');
        updates['playerInventoryState/'+myId+'/energy/character']={...pool,value:pool.value+gain};
    }else{
        gain=Math.min(item.restoreHp,me.maxHealth-me.health);
        if(!(gain>0)) return showToast('Vida completa.','info');
        updates['players/'+myId+'/health']=me.health+gain;
    }
    if (item.stackCount>1) updates[path+'/stackCount']=item.stackCount-1;
    else updates[path]=null;
    return commitInventory(updates,()=>publishDamageNumber(me.x,(me.y||0)+.4,me.z,gain,
        item.restoreEnergy?'#ffd342':'#66ff66',{kind:'heal',label:'+'+fmtNum(gain)+(item.restoreEnergy?' EN':'')}));
}

function atMachine(item) {
    const me=players[myId], loc=item?.location;
    return me?.health>0 && loc?.type==='world' && !loc.picking &&
        (typeof CELL_SIZE!=='undefined' && Astra.machine(item) ?
            Math.max(Math.abs(Math.floor(me.x/CELL_SIZE)-Math.floor(loc.x/CELL_SIZE)),Math.abs(Math.floor(me.z/CELL_SIZE)-Math.floor(loc.z/CELL_SIZE)))<=1 :
            Math.hypot(me.x-loc.x,me.z-loc.z)<=PICKUP_RANGE);
}
function controllerUpgradeLabel(item){
    const {cost,next}=Astra.upgrade(item);
    const config=Astra.controller(item,next.tier);
    return 'MEJORAR · '+cost+' CR · '+config.slots+(config.speed?' impresoras +'+config.speed+' %':' enlaces / '+config.active+' activos');
}
function improveMachine() {
    const item=items[selectedWorldItemId];
    if (!item || !(item.renewable || item.battery || Astra.controller(item,(item.location.tier||0)+1) || (item?.utility==='regulator' && (item.location.tier||0)<4)) || item.ownerId!==myId || !atMachine(item) || worldItemStatus(item).busy) return showToast('Acércate a tu módulo.');
    const {cost,next}=Astra.upgrade(item,serverNow());
    if (item.location.claimUntil>serverNow()) return;
    const updates={};
    for (const [key,value] of Object.entries(next)) updates['instances/items/'+item.id+'/location/'+key]=value;
    if(Astra.controller(item)) return commitInventory(updates,()=>{
        syncEnergy();
        showToast(item.name+' · Nivel '+(next.tier+1),'ready');
    },'No se pudo mejorar.',cost);
    if(item.utility==='regulator'){
        const limits=Energy.limits(next.tier);
        return commitInventory(updates,()=>showToast('Regulador · ±'+limits.max+'% · Pasos de '+limits.step+'%', 'ready'),'No se pudo mejorar.',cost);
    }
    if(item.battery) return commitInventory(updates,()=>showToast('Batería · +'+(next.tier+1)+' energía/s', 'info'),'No se pudo mejorar.',cost);
    commitInventory(updates,()=>showToast('Nivel '+(next.tier+1)+' · 1 cada '+
        fmtNum(growthInterval(item,next.tier)/1000)+' s · Máximo '+Astra.capacity, 'info'),'No se pudo mejorar.',cost);
}

// Congelar el reloj del trabajo, no su duración. La pausa también sobrevive al cierre.
function toggleMachinePause(id){
    if(tradingNow || powerOwner!==myId || !powerState) return;
    const now=serverNow();
    if(savingOutage || checkRoomPower(now,true)) return;
    const state=Energy.advance(powerState,now,activeDungeonId,legacyPowerRoom),updates={};
    if(!planMachinePause(id,now,state,updates)) return;
    return commitInventory(updates,()=>scheduleRenderUI(),'No se pudo cambiar la pausa.');
}
function planMachinePause(id,now,state,updates,group=false){
    const item=items[id],loc=item?.location,job=stationJobs.get(id);
    if(tradingNow || !loc || loc.type!=='world' || loc.picking || loc.claimUntil>now ||
        powerOwner!==myId || !powerState) return;
    const growing=item.renewable && !loc.idle && (loc.pausedAt || loc.readyAt>now);
    if(!item.battery && !growing && !job) return;
    const owner=job ? instances[job.outputId]?.ownerId : loc.operator || item.ownerId;
    if(owner!==myId) return showToast('Solo quien inició el trabajo puede pausarlo.');
    const pauseAt=job ? job.pausedAt : loc.pausedAt;
    const shift=pauseAt ? Math.max(0,now-pauseAt) : 0;
    const room=activeDungeonId;
    const pool=state.rooms[room],base='playerInventoryState/'+myId+'/energy/';
    const path='instances/items/'+id+'/location';
    if(item.battery){
        const output=Math.max(0,(state.batteries[room]||0)+(pauseAt?1:-1)*(1+(loc.tier||0)));
        state.batteries[room]=output;
        updates[base+'batteries/'+room]=output||null;
        updates[path+'/pausedAt']=pauseAt?null:now;
    }else{
        const key=job ? job.powerKey || (job.kind==='craft'?'craft_'+id:job.kind) : 'grow_'+id;
        const end=job ? job.queueEnd || job.end : loc.readyAt;
        if(!pauseAt && end<=now) return;
        if(pauseAt){
            const next=Energy.spend(state,0,key,end+shift,room);
            if(!next){
                if(!group) showToast('Energía insuficiente para reanudar.');
                return false;
            }
            state.rooms[room]=next.rooms[room];
        }else if(pool.jobs[key]===end) delete pool.jobs[key];
        if(job){
            for(const record of Object.values(instances)){
                const stored=record.location,work=stored?.work;
                if(stored?.containerId!==id || !stored.pending || !work || work.start<job.start || work.end>end) continue;
                updates['instances/items/'+record.id+'/location/work']={...work,pausedAt:pauseAt?null:now,
                    start:work.start+shift,end:work.end+shift};
            }
        }else{
            const next={...loc,pausedAt:pauseAt?null:now,startAt:loc.startAt+shift,readyAt:end+shift};
            if(loc.unitMs) next.stockAt+=shift;
            updates[path]=next;
        }
    }
    updates[base+'rooms/'+room]=state.rooms[room];
    return true;
}

function ownMachines(){
    return Object.values(items).filter(m=>m.ownerId===myId && m.location?.type==='world' &&
        !m.location.picking && Astra.machine(m) && !m.utility);
}

// Cambiar la escala del reloj alrededor de ahora (o del instante de pausa).
// Así se conservan la fracción producida y las unidades que esperan en el depósito.
// Agrupar los pasos rápidos para recalcular los relojes una sola vez por ajuste.
let pendingRegulation=null;
function regulatorValue(id,pool){
    if(pendingRegulation?.id===id && pendingRegulation.room===activeDungeonId) return pendingRegulation.value;
    return pool?.regulator===id?Energy.percent(pool):0;
}
function stepRegulator(id,direction){
    const panel=items[id],room=activeDungeonId;
    if(panel?.utility!=='regulator' || panel.ownerId!==myId) return;
    const current=regulatorValue(id,currentRoomPower());
    const value=direction===0?0:Energy.adjust(current,direction,Energy.limits(panel.location.tier));
    if(value===current) return;
    if(pendingRegulation) clearTimeout(pendingRegulation.timer);
    const change=pendingRegulation={id,room,value};
    function apply(){
        if(change!==pendingRegulation) return;
        if(room===activeDungeonId && (tradingNow || savingOutage)){
            change.timer=setTimeout(apply,100);
            return;
        }
        pendingRegulation=null;
        if(room===activeDungeonId && items[id]?.ownerId===myId) regulateMachines(id,value);
    }
    change.timer=setTimeout(apply,220);
}
function regulateMachines(id,mode){
    const panel=items[id],room=activeDungeonId;
    if(panel?.utility!=='regulator' || panel.ownerId!==myId || panel.location?.type!=='world' ||
        panel.location.picking || tradingNow || powerOwner!==myId || !powerState) return;
    const now=serverNow();
    if(savingOutage || checkRoomPower(now,true)) return;
    const pool=Energy.advance(powerState,now,room,legacyPowerRoom).rooms[room];
    if(pool.regulator && pool.regulator!==id) return showToast('Ya hay otro regulador activo en esta sala.');
    const previous=Energy.timeFactor(pool);
    if(typeof mode==='number'){
        if(!Number.isInteger(mode) || Math.abs(mode)>Energy.limits(panel.location.tier).max || mode===Energy.percent(pool)) return;
        pool.adjustment=mode;
        mode=mode===0?'Normal':mode<0?'Eco':'Deporte';
    }else{
        if(!['Eco','Normal','Deporte'].includes(mode) || Energy.mode(pool)===mode) return;
        delete pool.adjustment;
    }
    if(mode==='Normal') delete pool.regulator;
    else pool.regulator=id;
    if(mode==='Deporte') pool.sport=true;
    else delete pool.sport;
    const ratio=Energy.timeFactor(pool)/previous;
    const updates={['playerInventoryState/'+myId+'/energy/rooms/'+room]:pool};
    const ends=new Map();
    for(const record of Object.values(instances)){
        const loc=record.location;
        if(!loc) continue;
        const path='instances/items/'+record.id+'/location/';
        const work=loc.work;
        if(loc.type==='world' && loc.unitMs && !loc.idle && (loc.operator||record.ownerId)===myId){
            const pivot=loc.pausedAt||now;
            if(loc.readyAt<=pivot) continue;
            if(loc.claimUntil>now) return showToast('Espera a que termine la recolección.');
            if(!loc.guidedGrowth) scaleGrowth(updates,pool,record.id,loc,pivot,ratio);
        }else if(loc.pending && work && !work.manual && record.ownerId===myId &&
            (work.kind==='craft' || work.kind==='recycle')){
            const pivot=work.pausedAt||now;
            if(work.end<=pivot) continue;
            const end=pivot+(work.end-pivot)*ratio;
            updates[path+'work']={...work,start:pivot+(work.start-pivot)*ratio,end};
            const key=work.powerKey || (work.kind==='craft'?'craft_'+loc.containerId:work.kind);
            ends.set(key,Math.max(ends.get(key)||0,end));
            if(!work.pausedAt) pool.jobs[key]=ends.get(key);
            else if(pool.waiting?.[key]) pool.waiting[key]={at:pivot,end:ends.get(key)};
        }
    }
    return commitInventory(updates,()=>{
        scheduleRenderUI();
        showPowerBalance({...powerState,rooms:{[room]:pool}},room);
    },'No se pudo ajustar el consumo.');
}
function scaleGrowth(updates,pool,id,loc,pivot,ratio){
    const path='instances/items/'+id+'/location/';
    const scale=t=>pivot+(t-pivot)*ratio;
    updates[path+'unitMs']=loc.unitMs*ratio;
    updates[path+'stockAt']=scale(loc.stockAt);
    updates[path+'startAt']=scale(loc.startAt);
    updates[path+'readyAt']=scale(loc.readyAt);
    const key='grow_'+id;
    if(!loc.pausedAt) pool.jobs[key]=scale(loc.readyAt);
    else if(pool.waiting?.[key]) pool.waiting[key]={at:pivot,end:scale(loc.readyAt)};
}

// Al despedirse Iria, conservar tanto las unidades listas como la fracción en curso.
function finishGuidedGrowth(now){
    const room=activeDungeonId;
    if(tradingNow || savingOutage || powerOwner!==myId || !powerState || checkRoomPower(now,true)) return;
    const machines=Object.values(items).filter(m=>m.location?.guidedGrowth && m.location.operator===myId);
    if(!machines.length) return true;
    const pool=Energy.advance(powerState,now,room,legacyPowerRoom).rooms[room];
    const updates={['playerInventoryState/'+myId+'/energy/rooms/'+room]:pool};
    for(const m of machines){
        const loc=m.location;
        if(loc.claimUntil>now) return;
        updates['instances/items/'+m.id+'/location/guidedGrowth']=null;
        if(loc.idle || !loc.unitMs) continue;
        const pivot=loc.pausedAt || now;
        if(loc.readyAt>pivot) scaleGrowth(updates,pool,m.id,loc,pivot,growthInterval(m)/loc.unitMs);
    }
    commitInventory(updates,scheduleRenderUI,'No se pudo restaurar la velocidad de producción.');
}
function guidedGrowth(){
    return typeof Arrival!=='undefined' && Arrival.guided();
}
function growthInterval(item,tier){
    if(guidedGrowth()) return 10000;
    return Astra.unitTime(item,tier,items)*Energy.timeFactor(currentRoomPower());
}
function setAutoStart(id,percent){
    const device=items[id],loc=device?.location;
    if(device?.utility!=='restart' || device.ownerId!==myId || loc?.type!=='world' ||
        loc.picking || tradingNow || powerOwner!==myId || !powerState) return;
    const now=serverNow(),room=activeDungeonId;
    if(savingOutage || checkRoomPower(now,true)) return;
    const pool=Energy.advance(powerState,now,room,legacyPowerRoom).rooms[room];
    if(pool.autoStart && pool.autoStart.id!==id) return showToast('Ya hay un relé activo en esta sala.');
    const setting=percent??loc.restartPercent??20;
    if(!Number.isInteger(setting) || setting<10 || setting>100) return;
    const enabled=percent==null ? !pool.autoStart : !!pool.autoStart;
    if(enabled) pool.autoStart={id,percent:setting};
    else {
        delete pool.autoStart;
        delete pool.waiting;
    }
    return commitInventory({
        ['instances/items/'+id+'/location/restartPercent']:setting,
        ['playerInventoryState/'+myId+'/energy/rooms/'+room]:pool
    },()=>showToast(enabled?'Autoencendido al '+setting+' %.' : 'Autoencendido desactivado.','info'),
        'No se pudo configurar el relé.');
}
function switchMachines(id){
    const panel=items[id],loc=panel?.location;
    if(panel?.utility==='restart') return setAutoStart(id);
    if(panel?.utility!=='switch' || panel.ownerId!==myId || loc?.type!=='world' || tradingNow) return;
    if(powerOwner!==myId || !powerState) return showToast('Cargando energía…','info');
    const now=serverNow(),room=activeDungeonId,on=!loc.switchedOn;
    if(savingOutage || checkRoomPower(now,true)) return;
    const state=Energy.advance(powerState,now,room,legacyPowerRoom),updates={};
    if(!on) delete state.rooms[room].waiting;
    let changed=0,skipped=0;
    // Al encender, conectar baterías antes de asignar carga. Al apagar, liberarla primero.
    const machines=ownMachines().sort((a,b)=>(on?1:-1)*(Number(!!b.battery)-Number(!!a.battery)));
    for(const m of machines){
        const job=stationJobs.get(m.id),l=m.location;
        if((job?instances[job.outputId]?.ownerId:l.operator||m.ownerId)!==myId || l.claimUntil>now) continue;
        if(!!(job?.pausedAt || l.pausedAt)!==on) continue;
        if(!(job || m.battery || (m.renewable && !l.idle && (l.pausedAt || l.readyAt>now)))) continue;
        if(planMachinePause(m.id,now,state,updates,true)) changed++;
        else skipped++;
    }
    if(on){
        // El relé administra sus propios turnos al encender el grupo.
        const automated=new Set(Object.values(items).filter(o=>o.utility==='relay' && o.location?.type==='world')
            .flatMap(o=>Astra.linkedCollectors(o,items)).map(o=>o.id));
        for(const m of machines){
            const l=m.location;
            if(automated.has(m.id) || !m.renewable || !l.idle || l.readyAt>now || l.claimUntil>now || !defs[m.collectInto] || harvestPendingAt(m.id).length) continue;
            const key='grow_'+m.id,unitMs=growthInterval(m);
            const pool=Energy.planGrowth(state,room,key,now,unitMs,Astra.capacity,false);
            if(!pool){skipped++;continue;}
            state.rooms[room]=pool;
            updates['instances/items/'+m.id+'/location']={...m.location,idle:false,startAt:now,stockAt:now,
                unitMs,guidedGrowth:guidedGrowth()||null,boosted:Astra.productionFactor(m,items)<1,operator:myId,readyAt:pool.jobs[key],claimUntil:null};
            changed++;
        }
    }
    if(!changed && skipped) return showToast('Energía insuficiente para cambiar el estado de las máquinas.');
    updates['playerInventoryState/'+myId+'/energy/rooms/'+room]=state.rooms[room];
    for(const other of Object.values(items)){
        if(other.utility==='switch' && other.ownerId===myId && other.location?.type==='world')
            updates['instances/items/'+other.id+'/location/switchedOn']=on;
    }
    commitInventory(updates,()=>{
        globalThis.gameAudio?.play(on?'start':'close');
        showToast((on?'Encendido':'Pausa')+' · '+changed+' máquinas'+(skipped?' · '+skipped+' sin energía':''),'info');
    },'No se pudo accionar el interruptor.');
}

function networkReading(item,now){
    if(item.utility==='restart'){
        const pool=currentRoomPower();
        if(!pool?.autoStart) return 'ACTIVAR AUTO';
        if(pool.autoStart.id!==item.id) return 'OTRO RELÉ ACTIVO';
        return pool.waiting?'RECARGANDO · DESACTIVAR':'AUTO ON · DESACTIVAR';
    }
    if(item.boostTarget){
        const printer=item.boostTarget==='print';
        if(!Astra.boostPartner(item,items)) return printer?'Sin impresora disponible':'Sin recolector compatible';
        const config=Astra.controller(item);
        return printer?'+'+(config?.speed||25)+' % · Hasta '+(config?.slots||1)+' impresora'+(config?.slots>1?'s':''):'+25 % velocidad de recolección';
    }
    if(item.utility==='siphon') return siphonLinks.has(item.id)?'+0,18 ⚡/s':'Sin objetivo';
    if(item.utility==='stabilizer') return 'PRIORIDADES';
    if(item.utility==='switch') return item.location.switchedOn?'PAUSAR TODO':'ENCENDER TODO';
    if(item.utility==='sensor'){
        let units=0,full=0;
        for(const m of ownMachines()){
            if(!m.renewable) continue;
            const count=Astra.stock(m.location,now);
            units+=count;
            if(count===Astra.capacity) full++;
        }
        return units+' para retirar · '+full+' llenos';
    }
    if(!powerState || powerOwner!==myId) return 'Cargando energía…';
    const room=activeDungeonId,state=Energy.advance(powerState,now,room,legacyPowerRoom);
    const supply=Energy.generation(state,room),pool=state.rooms[room];
    return '+'+fmtNum(supply)+'/s · −'+fmtNum(Object.keys(pool.jobs).length*Energy.consumption(pool))+'/s · '+
        Math.floor(pool.value)+' disponibles';
}

// Los tiempos se comparten con la sala. Una actividad vencida nunca deja la luz encendida.
function activeStations(actors,now) {
    const active=new Set();
    for (const actor of Object.values(actors)) {
        if (!actor?.stationWork) continue;
        for (const work of Object.values(actor.stationWork)) {
            if (work?.end>now) active.add(work.id);
        }
    }
    for(const [id,job] of stationJobs) if(!job.pausedAt && job.end>now) active.add(id);
    return active;
}

// Los resultados se guardan junto con el consumo de materiales. El servidor
// conserva la fecha de entrega; vencer el plazo nunca vuelve a fabricar nada.
const stationJobs=new Map();
let nextJobEnd=Infinity, nextJobFrame=0, manualDeliveryPending=false;
function harvestOf(id){
    const job=stationJobs.get(id);
    return job?.kind==='harvest' ? job : null;
}
function restoreStationJobs(now=serverNow()){
    stationJobs.clear();
    recycleJob=null;
    nextJobEnd=Infinity;
    pendingOutputs=null;
    manualDeliveryPending=false;
    for(const record of Object.values(instances)){
        const loc=record.location, work=loc?.work;
        if(!work || !loc.pending || loc.type!=='container') continue;
        if(!work.pausedAt && work.end<=now){
            if(work.manual && record.ownerId===myId && loc.containerId===manualRecycler().id) manualDeliveryPending=true;
            continue;
        }
        const id=loc.containerId;
        const current=stationJobs.get(id);
        if(current && work.kind!=='craft' && work.kind!=='recycle') continue;
        const job={...work,id,duration:work.end-work.start,outputId:record.id};
        if(work.kind==='craft' || work.kind==='recycle'){
            job.queueEnd=Math.max(current?.queueEnd||0,work.end);
            if(current && current.start<=work.start){
                current.queueEnd=job.queueEnd;
                continue;
            }
        }
        stationJobs.set(id,job);
        if(!work.pausedAt) nextJobEnd=Math.min(nextJobEnd,work.end);
        if(record.ownerId!==myId) continue;
        if(work.kind==='recycle' && !work.manual){
            recycleJob=job;
        }
    }
}
function updatePrintProgress(job,now){
    const bar=document.getElementById('craft-timer');
    bar.max=job.duration;
    bar.value=Math.max(0,(job.pausedAt||now)-job.start);
    const copies=job.copies||1;
    const current=Math.min(copies,1+Math.floor(bar.value*copies/job.duration));
    const left=Math.max(0,Math.ceil((job.duration-bar.value)/1000));
    const text=(job.pausedAt?'En pausa':'Imprimiendo')+(copies>1?' · '+current+' de '+copies:'')+' · '+left+' s';
    const status=document.getElementById('craft-job-state');
    if(status.textContent!==text) status.textContent=text;
}
function tickStationJobs(now){
    if(now>=nextJobEnd){
        const done=[...stationJobs.values()].filter(job=>!job.pausedAt && job.end<=now);
        restoreStationJobs(now);
        for(const job of done){
            const output=items[job.outputId];
            if(!output || output.ownerId!==myId) continue;
            if(job.kind==='craft' && deliverCraftDestination(output,job)) continue;
            if(job.manual || globalThis.Expedition?.active) continue;
            const machine=items[job.id];
            const name=machine?.name || ({craft:'Impresora',recycle:'Recicladora',harvest:'Recolectora'})[job.kind];
            const message=({craft:'Impresión lista',recycle:'Materiales listos',harvest:'Cosecha lista'})[job.kind];
            showToast(name+' · '+message+' para recolectar.','ready',true);
        }
        scheduleRenderUI();
    }
    if(now<nextJobFrame) return;
    nextJobFrame=now+100;
    // Una sola tentativa por cambio de inventario, incluso al volver a la sala.
    if(manualDeliveryPending && !tradingNow && walletOwner===myId){
        manualDeliveryPending=false;
        if(!collectRecycleOutputs(manualRecycler().id)) renderManualRecycle(now);
    }
    const printing=stationJobs.get(stationId);
    if(printing?.kind==='craft') updatePrintProgress(printing,now);
    if(stationJobs.has(recycleMachine)) updateRecycleTimer();
}
function scheduleGrowth(item,loc,now,updates,continuing){
    const room=activeDungeonId,key='grow_'+item.id;
    if(powerOwner!==myId || !powerState) return false;
    const state=Energy.advance(powerState,now,room,legacyPowerRoom);
    const pool=Energy.planGrowth(state,room,key,loc.stockAt,loc.unitMs,Astra.capacity,continuing);
    if(!pool) return false;
    loc.readyAt=pool.jobs[key];
    updates['playerInventoryState/'+myId+'/energy/rooms/'+room]=pool;
    return true;
}

async function startGenerator(item,relayId=null) {
    if(tradingNow || !item.location.idle || !defs[item.collectInto]) return;
    const now=serverNow(),room=activeDungeonId,owner=myId;
    if(!relayId){
        for(const m of Object.values(items)){
            if(m.utility!=='relay' || m.location?.type!=='world') continue;
            const links=Astra.linkedCollectors(m,items);
            if(!links.includes(item)) continue;
            if(links.filter(o=>o.location.pausedAt || o.location.readyAt>now).length>=Astra.controller(m).active)
                return showToast('El controlador está usando todos sus turnos.');
            relayId=m.id;
            break;
        }
    }
    const path='instances/items/'+item.id+'/location';
    const updates={},cycle={idle:false,startAt:now,stockAt:now,unitMs:growthInterval(item),guidedGrowth:guidedGrowth()||null,boosted:Astra.productionFactor(item,items)<1,operator:owner};
    if(!scheduleGrowth(item,cycle,now,updates,false)) return showToast('No queda energía en la sala.');
    try {
        const result=await db.ref(path).transaction(loc=>{
            if(!loc?.idle || loc.type!=='world' || loc.picking || loc.readyAt>now ||
                (loc.tier||0)!==(item.location.tier||0) || loc.claimUntil>now) return;
            return {...loc,claimUntil:now+10000};
        },undefined,false);
        if(!result.committed || room!==activeDungeonId || owner!==myId || serverNow()>=now+10000) return;
        if(cycle.guidedGrowth && !guidedGrowth()){
            cycle.guidedGrowth=null;
            cycle.unitMs=growthInterval(item);
            if(!scheduleGrowth(item,cycle,now,updates,false)) return;
        }
        updates[path]={...result.snapshot.val(),...cycle,claimUntil:null};
        if(relayId) updates['instances/items/'+relayId+'/location/last']=item.id;
        commitInventory(updates,()=>globalThis.gameAudio?.play('start'),'No se pudo iniciar la recolección.');
    } catch(error) { showToast('No se pudo iniciar la recolección.'); }
}

function withdrawGrowth(item,loc,now){
    const count=Astra.stock(loc,now);
    const target=defs[item.collectInto];
    if(!count || !target) return;
    const updates={},next={...loc,claimUntil:null};
    if(loc.pausedAt || now<loc.readyAt){
        next.stockAt+=count*loc.unitMs;
        // El retiro parcial conserva la fracción ya producida de la siguiente unidad.
        if(loc.pausedAt){
            next.readyAt=next.stockAt+Astra.capacity*loc.unitMs;
            const key='grow_'+item.id;
            if((loc.operator||item.ownerId)===myId && currentRoomPower()?.waiting?.[key]){
                if(savingOutage || checkRoomPower(now,true)) return false;
                updates['playerInventoryState/'+myId+'/energy/rooms/'+activeDungeonId+'/waiting/'+key+'/end']=next.readyAt;
            }
        }
        else if(loc.operator===myId) scheduleGrowth(item,next,now,updates,true);
    }else{
        Object.assign(next,{idle:true,startAt:0,readyAt:0,stockAt:null,unitMs:null,operator:null});
    }
    updates['instances/items/'+item.id+'/location']=next;
    const pending=[];
    for(let i=0;i<(target.stackable?1:count);i++){
        const {data}=makeCraftInstance(item.collectInto,{type:'inventory'},0,false);
        pending.push({...data,stackable:!!target.stackable,stackCount:target.stackable?count:1});
    }
    return collectMachineOutputs(pending,updates);
}

function beginHarvest(item) {
    if (harvestOf(item.id)) return;
    cancelMyPickup();
    return harvestMachine(item);
}

// Reservar el ciclo en la sala compartida antes de entregar el recurso.
// Si se pierde la conexión, la reserva caduca sin consumir la cosecha.
async function harvestMachine(item) {
    if (tradingNow) return;
    const ref=db.ref('instances/items/'+item.id+'/location');
    const room=activeDungeonId, owner=myId;
    const now=serverNow();
    try {
        const result=await ref.transaction(loc=>{
            if (loc?.type!=='world' || loc.idle || loc.picking || loc.claimUntil>now) return;
            if(loc.unitMs ? !Astra.stock(loc,now) : loc.readyAt>now) return;
            return {...loc,claimUntil:now+10000};
        },undefined,false);
        if (!result.committed || room!==activeDungeonId || owner!==myId || serverNow()>=now+10000) return;
        const target=defs[item.collectInto];
        if (!target) return;
        const loc=result.snapshot.val();
        if(loc.unitMs){
            if(!withdrawGrowth(item,loc,now)){
                // Una mochila llena no consume existencias ni bloquea un nuevo intento.
                await ref.transaction(current=>current?.claimUntil===loc.claimUntil ?
                    {...current,claimUntil:null} : undefined,undefined,false);
            }
            return;
        }
        // Tandas iniciadas antes de la producción continua.
        const count=Astra.harvestAmount(item,loc.yieldTier ?? loc.tier);
        const work=item.collectTime>0 ? {kind:'harvest',start:now,end:now+item.collectTime*1000} : null;
        const updates={['instances/items/'+item.id+'/location']:{...loc,idle:true,startAt:0,readyAt:0,yieldTier:null,claimUntil:null}};
        // La cosecha no va directo a la mochila: queda esperando dentro de la
        // máquina hasta que el jugador la lleve a la mochila.
        const pendingItems=harvestPendingAt(item.id);
        const occupied=new Set(pendingItems.map(entry=>slotOf(entry)));
        const placePending=(slot,amount)=>{
            const made=makeCraftInstance(item.collectInto,{type:'container',containerId:item.id,pending:true,work},slot,false);
            updates['instances/items/'+made.id]={...made.data,stackCount:amount};
        };
        if (target.stackable) {
            const stack=!work && pendingItems.find(entry=>entry.stackable && (entry.defId||entry.id)===item.collectInto);
            if (stack) updates['instances/items/'+stack.id+'/stackCount']=recycleStoredAmount(stack)+count;
            else {
                let slot=-1;
                for(let s=0;s<10;s++) if(!occupied.has(s)) { slot=s; break; }
                if (slot<0) { showToast('La recolectora está llena: pasa la cosecha a la mochila primero.'); return; }
                placePending(slot,count);
            }
        } else {
            for(let i=0;i<count;i++) {
                let slot=-1;
                for(let s=0;s<10;s++) if(!occupied.has(s)) { slot=s; break; }
                if (slot<0) { showToast('La recolectora está llena: pasa la cosecha a la mochila primero.'); return; }
                occupied.add(slot);
                placePending(slot,1);
            }
        }
        commitInventory(updates,()=>{
            if(work) globalThis.gameAudio?.play('start');
            else if(!globalThis.Expedition?.active) showToast((item.name||'Recolectora')+' · Cosecha lista para recolectar.', 'ready',true);
        });
    } catch(error) { showToast('No se pudo recolectar. '+error.message); }
}
// El render consulta este índice por máquina. Solo cambia al entrar o salir productos.
let pendingOutputs=null;
function harvestReady(location,id,now){
    if(!location || location.pausedAt || location.picking || harvestOf(id)) return false;
    if(!location.idle) return now>=location.readyAt;
    return stationOutputReady(id,now);
}
function stationOutputReady(id,now){
    if(!pendingOutputs){
        pendingOutputs=new Set();
        for(const entry of Object.values(instances)){
            const loc=entry.location;
            if(loc?.type==='container' && loc.pending && !loc.work?.pausedAt && !(loc.work?.end>now)) pendingOutputs.add(loc.containerId);
        }
    }
    return pendingOutputs.has(id);
}

function harvestPendingAt(machineId) {
    return machineId ? containerContents(machineId).filter(entry=>entry.location?.pending) : [];
}
// Pasa la cosecha que espera en la máquina a la mochila y avisa sobre la cabeza.
function collectHarvestOutputs(machineId) {
    const machine=items[machineId];
    if (!machine?.renewable || tradingNow) return false;
    return collectMachineOutputs(harvestPendingAt(machineId).sort((a,b)=>slotOf(a)-slotOf(b)));
}
function collectMachineOutputs(pending,updates={}) {
    if (!pending.length) return false;
    const bag=getZoneItems('bag');
    const plannedStacks=new Map();
    const placedByDef=new Map();
    const usedSlots=new Set(bag.map(entry=>slotOf(entry)));
    for (const entry of pending) {
        const qty=recycleStoredAmount(entry);
        const defId=entry.defId||entry.id;
        const bagStack=entry.stackable
            ? bag.find(o=>o.id!==entry.id && (o.defId||o.id)===defId && o.stackable) : null;
        if (bagStack) {
            const next=(plannedStacks.get(bagStack.id)??recycleStoredAmount(bagStack))+qty;
            plannedStacks.set(bagStack.id,next);
            updates['instances/items/'+bagStack.id+'/stackCount']=next;
            updates['instances/items/'+entry.id]=null;
            continue;
        }
        if (entry.stackable && placedByDef.has(defId)) {
            const placed=placedByDef.get(defId);
            updates['instances/items/'+placed.id].stackCount+=qty;
            updates['instances/items/'+entry.id]=null;
            continue;
        }
        let slot=-1;
        for (let s=0;s<bagCapacity();s++) if (!usedSlots.has(s)) { slot=s; break; }
        if (slot<0) { showToast('Mochila llena: no hay espacio para los materiales.'); return false; }
        usedSlots.add(slot);
        const placed={...(instances[entry.id]||entry),ownerId:myId,equipped:false,slot,location:{type:'inventory'}};
        updates['instances/items/'+entry.id]=placed;
        if (entry.stackable) placedByDef.set(defId,placed);
    }
    return commitInventory(updates,()=>scheduleRenderUI(),'No se pudieron pasar los materiales a la mochila.');
}
function addProduct(updates,defId,slot,stackCount) {
    const {id,data}=makeCraftInstance(defId,{type:'inventory'},slot,false);
    updates['instances/items/'+id]={...data,stackCount};
}

let manualRecycleOpen=false;
let handRetryAt=0,handPaintAt=0;
function renderManualRecycle(now){
    const id=manualRecycler().id,job=stationJobs.get(id);
    const button=document.getElementById('manual-recycle');
    const status=document.getElementById('manual-recycle-status');
    const cancel=document.getElementById('manual-recycle-cancel');
    if(cancel){
        cancel.hidden=!job?.manual || !job.inputs?.length;
        if(!cancel.hidden) cancel.disabled=tradingNow;
    }
    button.disabled=!!job || manualDeliveryPending;
    status.hidden=!job;
    if(!job){
        button.style.removeProperty('--progress');
        button.textContent=manualDeliveryPending?'GUARDANDO MATERIALES…':
            stationOutputReady(id,now)?'REINTENTAR GUARDADO':
            recycleInputs(id).length?'RECUPERAR OBJETO ANTERIOR':
            manualRecycleOpen?'SELECCIONA UN ÍTEM A RECICLAR':'RECICLAR A MANO';
        return;
    }
    const fraction=Math.max(0,Math.min(1,((job.pausedAt||now)-job.start)/job.duration));
    button.style.setProperty('--progress',(fraction*100).toFixed(2)+'%');
    const label='RECICLAR A MANO · '+Math.floor(fraction*100)+' %';
    if(button.textContent!==label) button.textContent=label;
    const message=job.pausedAt?'En pausa':'Reciclando…';
    if(status.textContent!==message) status.textContent=message;
}
function updateManualRecycle(now,moving){
    const id=manualRecycler().id,job=stationJobs.get(id);
    if(!job?.manual) return;
    if(now>=handPaintAt){
        handPaintAt=now+100;
        renderManualRecycle(now);
    }
    if(moving===!!job.pausedAt || now<handRetryAt || (!job.pausedAt && now>=job.end)) return;
    // Solo escribir al empezar o terminar el movimiento. También abarca lotes antiguos.
    const shift=moving?0:Math.max(0,now-job.pausedAt);
    const updates={};
    if(tradingNow) return;
    for(const entry of Object.values(instances)){
        if(entry.ownerId!==myId || entry.location?.containerId!==id || !entry.location.pending) continue;
        const work=entry.location.work;
        if(!work?.manual || work.start!==job.start || work.end!==job.end) continue;
        updates['instances/items/'+entry.id+'/location/work']={...work,
            pausedAt:moving?now:null,start:work.start+shift,end:work.end+shift};
    }
    if(!Object.keys(updates).length) return;
    db.ref().update(updates).catch(()=>{
        handRetryAt=serverNow()+3000;
        showToast('No se pudo guardar la pausa del reciclaje.');
    });
}
function cancelManualRecycle(){
    const id=manualRecycler().id,job=stationJobs.get(id);
    if(tradingNow || !job?.manual || !job.inputs?.length || (!job.pausedAt && job.end<=serverNow())) return;
    const updates={};
    for(const entry of Object.values(instances)){
        const loc=entry.location,w=loc?.work;
        if(loc?.containerId!==id || !loc.pending || !w?.manual || w.start!==job.start || w.end!==job.end) continue;
        if(entry.ownerId!==myId) return;
        updates['instances/items/'+entry.id]=null;
    }
    if(!Object.keys(updates).length) return;
    const refund=[];
    for(const input of job.inputs){
        const def=defs[input.defId];
        if(!def || !Number.isSafeInteger(input.amount) || input.amount<1) return showToast('No se pudo recuperar el objeto original.');
        const remaining=instances[input.id];
        if(remaining && remaining.ownerId===myId && remaining.defId===input.defId && def.stackable && isInventoryBagItem(remaining,myId)){
            updates['instances/items/'+input.id+'/stackCount']=(remaining.stackCount||1)+input.amount;
            continue;
        }
        const restored=input.original || makeCraftInstance(input.defId,{type:'inventory'},0,false).data;
        const itemId=remaining ? makeCraftInstance(input.defId,{type:'inventory'},0,false).id : input.id;
        refund.push({...restored,id:itemId,defId:input.defId,stackable:!!def.stackable,stackCount:input.amount});
    }
    // Los resultados y la devolución se guardan juntos. Si falta espacio no se cancela.
    if(refund.length) return collectMachineOutputs(refund,updates);
    return commitInventory(updates,()=>scheduleRenderUI(),'No se pudo cancelar el reciclaje.');
}
function toggleManualRecycle(){
    const id=manualRecycler().id;
    if(stationJobs.has(id) || tradingNow) return;
    if(recyclePending(id).length) return collectRecycleOutputs(id);
    // Permitir retirar las entradas que quedaron en la interfaz anterior.
    const legacy=recycleContents(id)[0];
    if(legacy) return takeFromRecycler(id,legacy);
    manualRecycleOpen=!manualRecycleOpen;
    scheduleRenderUI();
}
function recycleByHand(id){
    const machineId=manualRecycler().id;
    if(!manualRecycleOpen || tradingNow || stationJobs.has(machineId) || recycleContents(machineId).length) return;
    if(!recycleCandidate(id)) return showToast('Elige un objeto reciclable sin contenido.');
    manualRecycleOpen=false;
    const start=serverNow(),inputs=[{id,amount:1,slot:slotOf(items[id]),defId:items[id].defId}];
    return finishRecycling(machineId,inputs,{kind:'recycle',manual:true,start,end:start+30000,inputs});
}
function manualRecycler(){
    return {id:'manual_'+myId,recycler:true,manual:true};
}
function recyclerFor(id){
    const manual=manualRecycler();
    return id===manual.id ? manual : items[id];
}
let recycleMachine=null;
let recycleJob=null;
function recycleSeconds(inputs,manual=false) {
    const units=inputs.reduce((sum,entry)=>sum+entry.amount,0);
    return manual ? 30*units : units ? (5+5*units)*Energy.timeFactor(currentRoomPower()) : 0;
}

function updateRecycleTimer() {
    const job=stationJobs.get(recycleMachine);
    const button=document.getElementById('recycle-confirm');
    const bar=document.getElementById('recycle-timer');
    bar.hidden=!job;
    const pending=recyclePending(recycleMachine);
    const inputs=job ? [] : recycleInputs(recycleMachine);
    const collect=document.getElementById('recycle-collect');
    collect.hidden=!pending.length;
    collect.disabled=tradingNow;
    collect.textContent='RETIRAR · '+pending.reduce((n,item)=>n+recycleStoredAmount(item),0);
    collect.onclick=()=>collectRecycleOutputs(recycleMachine);
    button.disabled=!!job || !inputs.length || tradingNow;
    if (job) {
        bar.max=job.duration;
        bar.value=Math.min(bar.max,Math.max(0,(job.pausedAt||serverNow())-job.start));
        const left=Math.ceil((bar.max-bar.value)/1000);
        button.textContent=(job.pausedAt?'EN PAUSA · ':'RECICLANDO · ')+left+' s';
    } else {
        const seconds=recycleSeconds(inputs,recycleMachine===manualRecycler().id);
        button.textContent=seconds ? 'RECICLAR · '+Math.ceil(seconds)+' s' : 'RECICLAR';
        button.onclick=recycleBatch;
    }
}

// La recicladora guarda los objetos como un contenedor: al soltarlos salen de
// la mochila y quedan dentro (location container), listos para ir llenándola.
function recycleStoredAmount(entry) {
    return Math.max(1,Number(entry?.stackCount)||1);
}
function recycleContents(machineId) {
    if (!machineId) return [];
    return containerContents(machineId).slice().sort((a,b)=>slotOf(a)-slotOf(b));
}
function recyclePending(machineId) {
    return recycleContents(machineId).filter(entry=>entry.location?.pending);
}
function recycleInputs(machineId) {
    return recycleContents(machineId).filter(entry=>!entry.location?.pending)
        .map(entry=>({id:entry.id,amount:recycleStoredAmount(entry)}));
}
const recycleCapacity=10;
const recycleFull='Recicladora llena. Retira materiales.';
function recyclerReservations(id){
    // containerContents solo devuelve lo terminado. Contar también lo que sigue en proceso.
    return Object.values(instances).filter(o=>o.location?.containerId===id && o.location.pending);
}
function recycleCandidate(id,allowChest=false) {
    const entry=items[id];
    if(!entry || entry.permanent || entry.kind==='skill' || containerContents(id).length) return false;
    if(isInventoryBagItem(entry,myId)) return true;
    if(!allowChest || entry.ownerId!==myId || entry.location?.type!=='container' || entry.location.pending) return false;
    const box=items[entry.location.containerId];
    return !!box && box.id===selectedWorldItemId && box.containerSlots>0 && !box.recycler &&
        (!box.ownerId || box.ownerId===myId) && atMachine(box);
}
function quickRecycle(item){
    const contents=recycleContents(recycleMachine);
    const stack=item.stackable && contents.find(o=>!o.location.pending && o.defId===item.defId);
    const used=new Set([...contents,...recyclerReservations(recycleMachine)].map(slotOf));
    let slot=0;
    if(stack) slot=slotOf(stack);
    else while(used.has(slot)) slot++;
    if(slot>=recycleCapacity) return showToast(recycleFull);
    return storeInRecycler(recycleMachine,slot,item);
}
function storeInRecycler(machineId,slot,source,amount) {
    const machine=recyclerFor(machineId);
    if (!machine?.recycler || machine.manual || machine.location?.type!=='world') return false;
    if(tradingNow || !atMachine(machine) || !Number.isInteger(slot) || slot<0 || slot>=recycleCapacity) return false;
    if(!recycleCandidate(source.id,true)){showToast('Elige un objeto de tu mochila o cofre cercano.');return false;}
    const job=stationJobs.get(machineId);
    if(job && (job.pausedAt || instances[job.outputId]?.ownerId!==myId)){
        showToast('Reanuda la recicladora.');return false;
    }
    if(recyclerReservations(machineId).length>=recycleCapacity){showToast(recycleFull);return false;}
    const contents=recycleContents(machineId);
    const qty=recycleStoredAmount(source);
    const take=Math.max(1,Math.min(qty,Math.floor(Number(amount)||qty)));
    if(job) return startRecycleLot(machine,[{id:source.id,amount:take}],Math.max(serverNow(),job.queueEnd || job.end));
    const updates={};
    if (source.stackable) {
        const stack=contents.find(entry=>!entry.location?.pending && entry.id!==source.id && (entry.defId||entry.id)===(source.defId||source.id));
        if (stack) {
            updates['instances/items/'+stack.id+'/stackCount']=recycleStoredAmount(stack)+take;
            if (take>=qty) updates['instances/items/'+source.id]=null;
            else updates['instances/items/'+source.id+'/stackCount']=qty-take;
            return commitInventory(updates,()=>scheduleRenderUI(),'No se pudo guardar en la recicladora.');
        }
    }
    if (contents.some(entry=>slotOf(entry)===slot)) { showToast('Ese casillero está ocupado.'); return false; }
    if (take>=qty) {
        // Registro completo: commitInventory deriva la copia de mochila de esta
        // instancia y por subpath de location no la actualizaría.
        updates['instances/items/'+source.id]={...(instances[source.id]||source),ownerId:myId,equipped:false,slot,location:{type:'container',containerId:machineId}};
    } else {
        updates['instances/items/'+source.id+'/stackCount']=qty-take;
        const made=makeSplitInstanceData(source.defId||source.id,{type:'container',containerId:machineId},slot,false,take);
        updates['instances/items/'+made.id]=made.data;
    }
    return commitInventory(updates,()=>scheduleRenderUI(),'No se pudo guardar en la recicladora.');
}
function takeFromRecycler(machineId,entry,preferred,boxId=null) {
    const machine=recyclerFor(machineId);
    if(!entry || !machine?.recycler || tradingNow || entry.ownerId!==myId || entry.location?.pending ||
        entry.location?.containerId!==machineId || (!machine.manual && !atMachine(machine))) return false;
    if (stationJobs.has(machineId)) { showToast('La recicladora está trabajando.'); return false; }
    const updates={};
    if (boxId!==null) {
        const box=items[boxId];
        if (!box?.containerSlots || box.recycler || box.id===machineId || !atMachine(box) ||
            (box.ownerId && box.ownerId!==myId) || !Number.isInteger(preferred) || preferred<0 || preferred>=box.containerSlots) return false;
        const target=containerContents(boxId).find(o=>slotOf(o)===preferred);
        if (target) {
            if (!entry.stackable || !target.stackable || target.defId!==entry.defId || target.ownerId!==myId)
                return showToast('Espacio ocupado.');
            updates['instances/items/'+target.id+'/stackCount']=recycleStoredAmount(target)+recycleStoredAmount(entry);
            updates['instances/items/'+entry.id]=null;
        } else {
            updates['instances/items/'+entry.id]={...(instances[entry.id]||entry),slot:preferred,location:{type:'container',containerId:boxId}};
        }
        return commitInventory(updates,()=>scheduleRenderUI(),'No se pudo guardar en el cofre.');
    }
    if (entry.stackable) {
        const stack=getZoneItems('bag').find(o=>o.id!==entry.id && (o.defId||o.id)===(entry.defId||entry.id) && o.stackable);
        if (stack) {
            updates['instances/items/'+stack.id+'/stackCount']=recycleStoredAmount(stack)+recycleStoredAmount(entry);
            updates['instances/items/'+entry.id]=null;
            return commitInventory(updates,()=>scheduleRenderUI(),'No se pudo retirar de la recicladora.');
        }
    }
    const free=freeBagSlots(preferred==null?1:bagCapacity());
    if (!free.length) return showToast('Mochila llena: no hay donde ponerlo.');
    updates['instances/items/'+entry.id]={...(instances[entry.id]||entry),ownerId:myId,equipped:false,slot:free.includes(preferred)?preferred:free[0],location:{type:'inventory'}};
    return commitInventory(updates,()=>scheduleRenderUI(),'No se pudo retirar de la recicladora.');
}
// Los materiales terminados esperan dentro de la máquina: al recolectarlos van
// a la mochila y se anuncia sobre la cabeza qué se recibió.
function collectRecycleOutputs(machineId) {
    const machine=recyclerFor(machineId);
    if (!machine?.recycler || tradingNow || (!machine.manual && !atMachine(machine))) return false;
    return collectMachineOutputs(recyclePending(machineId));
}
function renderRecycler(item) {
    const grid=document.getElementById('recycle-slots');
    recycleMachine=item.id;
    const bySlot=new Map(recycleContents(item.id).map(entry=>[slotOf(entry),entry]));
    const reserved=recyclerReservations(item.id);
    grid.replaceChildren();
    for(let i=0;i<recycleCapacity;i++){
        const entry=bySlot.get(i);
        const processing=!entry && reserved.find(o=>slotOf(o)===i);
        const removable=!!entry && !entry.location.pending && !stationJobs.has(item.id);
        const cell=makeSlot(entry || null,i,null,'recycler',removable);
        if(processing){
            cell.classList.add('processing');
            cell.dataset.tooltip='Espacio reservado';
            cell.textContent='…';
        }
        cell.ondragover=e=>e.preventDefault();
        cell.ondrop=e=>{
            e.preventDefault();
            e.stopPropagation();
            let data;
            try { data=JSON.parse(e.dataTransfer.getData('text/plain')); } catch { return; }
            const source=['bag','container'].includes(data.from) ? items[data.itemId] : null;
            if(!source) return;
            if(e.shiftKey) data.split=true;
            const amount=requestedStackAmount(source,data);
            if(amount!==null) storeInRecycler(item.id,i,source,amount);
        };
        cell.onclick=()=>{
            if (!entry) return;
            if(entry.location.pending) return collectMachineOutputs([entry]);
            takeFromRecycler(item.id,entry);
        };
        grid.append(cell);
    }
    document.getElementById('recycle-confirm').onclick=recycleBatch;
    updateRecycleTimer();
}

function recycleBatch() {
    if (stationJobs.has(recycleMachine) || tradingNow) return;
    const machine=recyclerFor(recycleMachine);
    if(!machine?.manual && recycleJob && !recycleJob.manual) return showToast('Ya hay un reciclaje en curso.');
    if (!machine?.recycler || (!machine.manual && (!atMachine(machine) || worldItemStatus(machine).busy)))
        return showToast('Acércate a la recicladora.');
    const inputs=recycleInputs(machine.id);
    if(!inputs.length){
        if(recyclePending(machine.id).length) showToast('Recolecta los materiales de la recicladora primero.');
        return;
    }
    return startRecycleLot(machine,inputs,serverNow());
}

function startRecycleLot(machine,inputs,start){
    const duration=1000*recycleSeconds(inputs,machine.manual);
    const work={kind:'recycle',manual:!!machine.manual,powerKey:'recycle_'+machine.id,start,end:start+duration,inputs:inputs.map(entry=>({
        ...entry,defId:items[entry.id].defId,slot:slotOf(items[entry.id])
    }))};
    return finishRecycling(machine.id,inputs,work);
}

function finishRecycling(machineId,inputs,work) {
    try {
        // Solo las entradas pertenecen al lote. Una pila en la mochila no
        // debe absorber salidas antes de pulsar RECOLECTAR.
        // El resto de una pila parcial sigue en el cofre o mochila y no recibe el premio.
        const stored=inputs.map(entry=>items[entry.id]).filter(Boolean)
            .map(item=>({...item,stackable:false,slot:-1}));
        const {changes,outputs}=Astra.salvage(inputs,stored,recycleCapacity);
        if(work.manual) work.inputs=work.inputs.map(input=>{
            const original=instances[input.id];
            return original ? {...input,original:{...original,stackCount:input.amount}} : input;
        });
        const updates={};
        for (const [id,count] of Object.entries(changes))
            updates['instances/items/'+id+(count===null?'':'/stackCount')]=count;
        // Cada lote conserva su propio reloj. Nunca mezclar una salida nueva con una ya lista.
        const occupied=new Set(work.manual?[]:recyclerReservations(machineId).map(entry=>slotOf(entry)));
        if(occupied.size+outputs.length>recycleCapacity) throw Error(recycleFull);
        for(const {defId,count} of outputs){
            let slot=-1;
            for (let s=0;s<recycleCapacity;s++) if (!occupied.has(s)) { slot=s; break; }
            if (slot<0) throw Error(recycleFull);
            occupied.add(slot);
            const made=makeCraftInstance(defId,{type:'container',containerId:machineId,pending:true,work},slot,false);
            updates['instances/items/'+made.id]={...made.data,stackCount:count};
        }
        if(work.manual) return commitInventory(updates,()=>scheduleRenderUI(),'No se pudo iniciar el reciclaje manual.');
        return saveMachineJob(work,updates);
    } catch(error) { showToast(error.message); }
}


function reorderPrintQueue(source,from,to){
    const job=stationJobs.get(source);
    if(tradingNow || stationId!==source || !stationReady() || job?.kind!=='craft' || from===to) return;
    const pivot=job.pausedAt||serverNow();
    if(job.end<=pivot) return showToast('La cola cambió. Vuelve a seleccionar el trabajo.');
    const batches=new Map();
    for(const row of Object.values(instances)){
        const loc=row.location,w=loc?.work;
        if(loc?.containerId!==source || !loc.pending || w?.kind!=='craft' || w.start<=job.start) continue;
        if(row.ownerId!==myId || w.pausedAt!==job.pausedAt) return;
        if(!batches.has(w.start)) batches.set(w.start,[]);
        batches.get(w.start).push(row);
    }
    const order=[...batches.keys()].sort((a,b)=>a-b);
    if(!batches.has(from) || !batches.has(to) || order[0]!==job.end) return;
    const dest=order.indexOf(to);
    order.splice(order.indexOf(from),1);
    order.splice(dest,0,from);
    // El trabajo activo y el fin de la reserva de energía se mantienen intactos.
    let start=job.end;
    const updates={};
    for(const key of order){
        const batch=batches.get(key),originalEnd=batch[0].location.work.end;
        const end=key===order.at(-1)?job.queueEnd:start+(originalEnd-key);
        if(end<=start || Math.abs(end-start-(originalEnd-key))>.01) return;
        for(const row of batch){
            const w=row.location.work;
            if(w.end!==originalEnd) return;
            if(start!==key) updates['instances/items/'+row.id+'/location/work']={...w,start,end};
        }
        start=end;
    }
    return commitInventory(updates,()=>scheduleRenderUI(),'No se pudo ordenar la cola.');
}

function editPrintQueue(source,start,move){
    if(tradingNow || stationId!==source || !stationReady() || powerOwner!==myId || !powerState) return;
    const now=serverNow(),room=activeDungeonId,job=stationJobs.get(source);
    const pivot=job?.pausedAt||now;
    const current=job && start===job.start;
    if(!job || job.kind!=='craft' || pivot>=job.end || start<job.start || (move && current))
        return showToast('La cola cambió. Vuelve a seleccionar el trabajo.');
    const pool=Energy.advance(powerState,now,room,legacyPowerRoom).rooms[room];
    const key='craft_'+source;
    if(!pool || (!job.pausedAt && pool.jobs?.[key]!==job.queueEnd) || (job.pausedAt && pool.jobs?.[key])) return showToast('Esperando sincronización de la impresora.');
    const pending=Object.values(instances).filter(o=>o.location?.pending && o.location.work?.kind==='craft');
    const rows=pending.filter(o=>o.location.containerId===source && o.location.work.start>=start);
    const work=rows.find(o=>o.location.work.start===start)?.location.work;
    if(!work || rows.some(o=>o.ownerId!==myId || o.location.work.pausedAt!==job.pausedAt)) return;
    // La siguiente impresión comienza ahora o al reanudar.
    const recipe=craftRecipes[work.recipeId],duration=work.end-(current ? pivot : start);
    const updates={['playerInventoryState/'+myId+'/energy/rooms/'+room]:pool};
    let target,next;
    if(move){
        if(!recipe) return showToast('La receta ya no está disponible.');
        if(pool.value<=0) return showToast('No hay energía para iniciar la impresión.');
        target=Object.values(items).find(o=>o.ownerId===myId && o.craftStation && o.location?.type==='world' &&
            !o.location.picking && !worldItemStatus(o).busy && !stationJobs.has(o.id) && !pool.jobs?.['craft_'+o.id]);
        if(!target) return showToast('No hay otra impresora libre.');
        const factor=Astra.productionFactor(target,items);
        next={...work,start:now,end:now+printSeconds(recipe,factor)*1000*(work.copies||1),boosted:factor<1};
        delete next.pausedAt;
        delete next.powerKey;
        pool.jobs??={};
        pool.jobs['craft_'+target.id]=next.end;
    }
    if(current && job.queueEnd===work.end){
        if(pool.jobs) delete pool.jobs[key];
        if(pool.waiting) delete pool.waiting[key];
    }else if(!job.pausedAt) pool.jobs[key]-=duration;
    else if(pool.waiting?.[key]) pool.waiting={...pool.waiting,[key]:{...pool.waiting[key],end:job.queueEnd-duration}};
    for(const row of rows){
        const path='instances/items/'+row.id,loc=row.location,w=loc.work;
        if(w.start>start) updates[path+'/location/work']={...w,start:w.start-duration,end:w.end-duration};
        else if(move) updates[path+'/location']={...loc,containerId:target.id,work:next};
        else updates[path]=null;
    }
    if(move) return commitInventory(updates,()=>scheduleRenderUI(),'No se pudo transferir.');
    const refund=[];
    for(const {defId,count} of work.inputs||recipe?.ingredients||[]){
        if(!defs[defId]) return showToast('Falta la definición de un material.');
        const stackable=!!defs[defId].stackable,n=count*(work.copies||1);
        for(let i=0;i<(stackable?1:n);i++){
            const {data}=makeCraftInstance(defId,{type:'inventory'},0,false);
            refund.push({...data,stackable,stackCount:stackable?n:1});
        }
    }
    if(!refund.length){
        if(!work.inputs && !recipe) return showToast('No se pudieron determinar los materiales.');
        return commitInventory(updates,()=>scheduleRenderUI());
    }
    return collectMachineOutputs(refund,updates);
}
