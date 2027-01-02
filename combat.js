// La sala ya sincroniza únicamente jugadores conectados.
let areaRing;
const distanceXZ = (a,b) => Math.hypot(a.x - b.x,a.z - b.z);
function areaPoint(skill) {
    raycaster.setFromCamera(mouseNdc,camera);
    const point = terrainHitPoint();
    if (!point) return null;
    const me = players[myId];
    const radius=Math.min(skill.range,distanceXZ(point,me));
    const yaw=Math.atan2(me.z-point.z,point.x-me.x);
    return {x:me.x+radius*Math.cos(yaw),z:me.z-radius*Math.sin(yaw)};
}

function previewArea(skill) {
    const point = areaPoint(skill);
    if (!point) return;
    if (!areaRing) {
        areaRing = new THREE.Mesh(new THREE.RingGeometry(.96,1,64),
            new THREE.MeshBasicMaterial({transparent:true,opacity:.9,side:THREE.DoubleSide,depthWrite:false}));
        areaRing.rotation.x = -Math.PI/2;
        scene.add(areaRing);
    }
    areaRing.userData.desert=!!globalThis.Expedition?.outside;
    areaRing.visible = true;
    areaRing.material.color.setHex(isSkillOnCooldown(skill) ? 0xff6347 : 0x80ffe7);
    areaRing.position.set(point.x,terrainHeightAt(point.x,point.z)+.12,point.z);
    areaRing.scale.setScalar(skill.skillRadius);
}

function skillTargets(skill, point, ally) {
    const me = players[myId];
    if (skill.targetMode === 'circle') {
        if (!point || distanceXZ(point,me) > skill.range + .001) return [];
        if(globalThis.arenaMode) return Dungeon.nearby(Object.values(players).filter(p=>arenaMode.canHit(p.id) &&
            (!sight || sight.visible(p))),point,skill.skillRadius,skill.targetLimit);
        return Dungeon.nearby(Object.values(enemies).filter(e => !sight || sight.visible(e)),point,skill.skillRadius,skill.targetLimit);
    }
    const group = skill.targetMode === 'party';
    const candidates = group ? Object.values(players) : [players[ally ?? myId]].filter(Boolean);
    const extra = !group && (skill.shield > 0 || (skill.duration > 0 && Dungeon.supportsAllies({...skill,heal:0})));
    return Dungeon.nearby(candidates.filter(p => !globalThis.arenaMode?.rival(p.id) && (extra || p.health < p.maxHealth)),me,skill.range,skill.targetLimit);
}

function noSkillTarget(skill,ally) {
    if (skill.targetMode !== 'ally') return showToast('Sin objetivos válidos en alcance.');
    const target = players[ally];
    if (!target || target.health <= 0) return showToast('El objetivo ya no está disponible.');
    if (distanceXZ(players[myId],target) > skill.range) return showToast('Aliado fuera de alcance ('+skill.range+' m).');
    showToast(ally === myId ? 'Ya tienes la vida completa. Selecciona a un aliado herido.' : 'El aliado ya tiene la vida completa.');
}

function beginTargetCast(skill, point) {
    if (isSkillOnCooldown(skill)) return;
    const ally = selectedPlayerId ?? myId;
    if (!skillTargets(skill,point,ally).length) return noSkillTarget(skill,ally);
    const delay = Math.max(0,skill.castTime * 1000 * (1-getCastSpeedBonus()/100));
    if (skill.targetMode!=='circle') startBuffGesture(delay/1000);
    if (!delay) return resolveTargets(skill,point,ally);
    const now = serverNow();
    casting = { direct:true, skillId:skill.id, point, ally, startsAt:now, endsAt:now+delay, name:skill.name };
    showCastBar(skill.name);
}

function resolveTargets(skill, point, ally) {
    const targets = skillTargets(skill,point,ally);
    if (!targets.length) return noSkillTarget(skill,ally);
    if(skill.energyCost>0 && !energyAvailable(skill.energyCost)) return;
    const offensive = skill.targetMode === 'circle';
    if(offensive && globalThis.arenaMode){
        selectedPlayerId=targets[0].id;
        selectedEnemyId=selectedWorldItemId=null;
    }else if (offensive) {
        selectedEnemyId = targets[0].id;
        selectedPlayerId = selectedWorldItemId = null;
    }
    if(offensive) sendSkillVisual(skill,point);
    for (const target of targets) {
        if(!offensive) sendSkillVisual(skill,target);
        applySkillHit({...skill, targetType:offensive && !globalThis.arenaMode ? 'enemy' : 'player', targetId:target.id,
            damage:offensive ? skill.damage : 0, skillRadius:0});
    }
    const ready = serverNow() + skill.cooldown * 1000;
    cooldowns[skill.id] = ready;
    db.ref('players/' + myId + '/cooldowns/' + skill.id).set(ready).catch(error => showToast(error.message));
    scheduleRenderUI();
}

function renderParty() {
    const list = document.getElementById('party-frames');
    for (const row of [...list.children]) if (!players[row.dataset.id]) row.remove();
    if (!currentUser || Dungeon.isLobby(activeDungeonId)) return;
    for (const p of Object.values(players)) {
        if (p.id === myId) continue;
        const key = 'party-' + p.id;
        let row = document.getElementById(key);
        if (!row) {
            row = document.createElement('button');
            row.id = key;
            row.dataset.id = p.id;
            row.innerHTML = '<span class="level"></span> <strong></strong><div class="plate-health-bar"><div class="plate-health-fill"></div><span class="plate-health-text"></span></div><div></div>';
            row.querySelector('.plate-health-fill').id = key + '-health-fill';
            row.querySelector('.plate-health-text').id = key + '-health-text';
            row.lastElementChild.id = key + '-effects';
            row.onclick = () => {
                selectedWorldItemId = selectedEnemyId = lockedTargetId = lockedTargetType = null;
                selectedPlayerId = p.id;
                scheduleRenderUI();
            };
            list.append(row);
        }
        row.classList.toggle('active', selectedPlayerId === p.id);
        renderPartyRolls(row,p.id);
        const side=globalThis.arenaMode ? (arenaMode.rival(p.id)?'Rival · ':'Aliado · ') : '';
        const signature = JSON.stringify([side,p.role,p.name,p.level,p.resets,p.health,p.maxHealth,effectBadgesFor(p.id,'player')]);
        if (row.dataset.state === signature) continue;
        row.dataset.state = signature;
        row.firstElementChild.textContent = side+'LVL ' + Dungeon.levelLabel(p);
        row.querySelector('strong').textContent = p.name;
        row.querySelector('strong').id=key+'-name';
        showRole(key+'-name',p.role);
        renderPlateHealth(key,p.health,p.maxHealth);
        renderEffectBadges(key + '-effects',p.id,'player');
    }
}

const shapes={circle:'Área circular',wave:'Onda frontal',cone:'Cono',target:'Área bajo el jugador'};
function mechanicSummary(m){
    const parts=[m.name||shapes[m.shape],m.duration+' s'];
    if(+m.damage) parts.push(m.damage+' daño');
    if(+m.slowPct) parts.push('−'+m.slowPct+'% velocidad');
    if(+m.dotDamage) parts.push(m.dotDamage+' daño/s');
    if(+m.stunSeconds) parts.push('Aturde '+m.stunSeconds+' s');
    if(m.interrupt) parts.push('Interrumpe');
    return parts.join(' · ');
}

function addMechanic(data={}){
    const card=document.createElement('details'), summary=document.createElement('summary');
    card.className='npc-loot-card';
    card.open=!data.shape;
    const row=document.createElement('fieldset');
    row.innerHTML='<label>Forma <select name="shape"></select></label><label>Nombre <input name="name" maxlength="32"></label>';
    const shape=row.querySelector('select');
    for(const [value,label] of Object.entries(shapes)) shape.add(new Option(label,value));
    shape.value=data.shape||'circle';
    row.querySelector('input').value=data.name||'';
    visualFields(row,data);
    for(const [key,title,start,min,max] of [
        ['radius','Tamaño (m)',4,.5,40],['damage','Daño',15,0,10000],
        ['duration','Lanzamiento (s)',2,.5,60],['cooldown','Recarga (s)',8,1,600],
        ['slowPct','Ralentización (%)',0,0,100],['slowSeconds','Duración de ralentización (s)',3,.5,120],
        ['dotDamage','Daño por segundo',0,0,10000],['dotSeconds','Duración del daño (s)',3,1,120],
        ['stunSeconds','Aturdimiento (s)',0,0,60]
    ]){
        const label=document.createElement('label');
        label.textContent=title;
        const input=document.createElement('input');
        Object.assign(input,{name:key,type:'number',value:data[key]??start,min,max,step:key==="dotSeconds"?1:.5});
        label.append(input);
        row.append(label);
    }
    const interrupt=document.createElement('label');
    interrupt.className='mechanic-interrupt';
    interrupt.innerHTML='<input type="checkbox" name="interrupt"> Interrumpir casteo';
    interrupt.firstElementChild.checked=!!data.interrupt;
    const remove=document.createElement('button');
    remove.type='button';
    remove.textContent='Quitar mecánica';
    remove.onclick=()=>card.remove();
    row.append(interrupt,remove);
    card.append(summary,row);
    document.getElementById('mechanics').append(card);
    const refresh=()=>{summary.textContent=mechanicSummary(readMechanic(row));};
    row.oninput=row.onchange=refresh;
    refresh();
}
function renderMechanics(list){
    document.getElementById('mechanics').replaceChildren();
    Object.values(list||{}).forEach(addMechanic);
}
function readMechanic(row){
    const data={};
    for(const el of row.elements){
        if(!el.name) continue;
        if(el.type==='checkbox') data[el.name]=el.checked;
        else if(el.type==='number' || el.type==='range') data[el.name]=Math.max(+el.min,Math.min(+el.max,+el.value));
        else data[el.name]=el.value.trim();
    }
    data.dotSeconds=Math.round(data.dotSeconds);
    data.name ||= shapes[data.shape];
    return data;
}
function readMechanics(){
    return [...document.querySelectorAll('#mechanics fieldset')].map(readMechanic);
}
function npcTooltip(d){
    return [d.name+' · Nv '+d.level,(npcModelDefinition(d.model)?.name||'Bípedo')+' · '+(d.role||'Sin rol'),
        'Vida '+d.health+' · Daño '+d.damage+' · XP '+(d.xp ?? 10)+(d.gold > 0 ? ' · Oro '+d.gold : ''),
        'Velocidad '+d.speed+' · Visión '+d.vision+' m'+(d.shooter?' · Disparo '+d.shootRange+' m':''),
        'Patrulla '+(d.patrolDistance??6)+' m · '+d.patrolSpeed+' m/s · Pausa '+(d.patrolPause||0)+' s',
        ...Object.values(d.mechanics||{}).map(m=>mechanicSummary(m)+' · '+shapes[m.shape]+' · '+m.radius+' m · Recarga '+m.cooldown+' s'),
        ...normalizeNpcLoot(d.loot).map(e=>e.category ? lootRuleSummary(e) : (defs[e.itemId]?.name||e.itemId)+' · '+e.chance+'%')].join('\n');
}
function lootRulePool(rule){
    return Object.values(defs).filter(item=>{
        if(!item?.id || item.expeditionOnly || item.skillRole || item.kind==='skill') return false;
        const level=Number(item.levelReq)||0;
        const matches=rule.category==='Armas' ? item.armorPart==='arma' : rule.category==='Restos raros'?item.rarePart:rule.category==='Armaduras' ? item.armorPart && !['arma','holo'].includes(item.armorPart) : itemCategory(item,item.kind)===rule.category;
        return matches && level>=rule.minLevel && level<=rule.maxLevel;
    });
}

function rollLootRule(rule,random=Math.random){
    if(random()*100>=rule.chance) return null;
    if(rule.itemId) return defs[rule.itemId] && !defs[rule.itemId].skillRole ? rule.itemId : null;
    const pool=lootRulePool(rule);
    return pool.length ? pool[Math.floor(random()*pool.length)].id : null;
}

function lootRuleSummary(rule){
    return (rule.category||'Elige categoría')+' · Nv. '+rule.minLevel+'–'+rule.maxLevel+' · '+rule.chance+'%';
}

function addCategoryLootRow(saved){
    const card=document.createElement('details');
    card.className='npc-loot-card';
    card.open=!saved;
    card.innerHTML='<summary></summary><div class="npc-loot-row loot-rule">'+
        '<label>Categoría<select class="loot-category"></select></label>'+
        '<label>Nivel mínimo<input type="number" min="0" step="1" name="minLevel"></label>'+
        '<label>Nivel máximo<input type="number" min="0" step="1" name="maxLevel"></label>'+
        '<label>Probabilidad (%)<input type="number" min="0" max="100" step="0.1" name="chance"></label>'+
        '<small></small><button type="button">Quitar</button></div>';
    const row=card.querySelector('.loot-rule'), category=row.querySelector('select');
    const min=row.querySelector('[name=minLevel]'), max=row.querySelector('[name=maxLevel]'), chance=row.querySelector('[name=chance]');
    min.value=saved?.minLevel??0;
    max.value=saved?.maxLevel??Dungeon.settings.maxLevel;
    chance.value=saved?.chance??20;
    row.readRule=()=>({category:category.value,minLevel:Math.max(0,Math.floor(+min.value)),
        maxLevel:Math.max(0,Math.floor(+max.value)),chance:Math.max(0,Math.min(100,+chance.value))});
    function refresh(){
        const rule=row.readRule();
        card.querySelector('summary').textContent=lootRuleSummary(rule);
        const pool=lootRulePool(rule);
        row.querySelector('small').textContent=rule.minLevel>rule.maxLevel ? 'Revisa el rango de niveles.' :
            pool.length ? 'Se sortea 1 de '+pool.length+' ítems. Nivel 0 incluye ítems sin requisito.' :
            'Sin coincidencias. Esta regla no dará botín.';
    }
    category.refreshLoot=()=>{
        const current=category.value||saved?.category;
        const names=new Set(Object.values(categoryOptions).map(c=>c.name).filter(Boolean));
        for(const item of npcLootDefinitions()) if(item.kind!=='skill') names.add(itemCategory(item,item.kind));
        if(current) names.add(current);
        category.replaceChildren(new Option('Elegir categoría',''));
        for(const name of [...names].sort()) category.add(new Option(name,name));
        category.value=current || (names.has('Armaduras')?'Armaduras':'');
        refresh();
    };
    row.oninput=row.onchange=refresh;
    row.querySelector('button').onclick=()=>card.remove();
    document.getElementById('npc-loot-list').append(card);
    category.refreshLoot();
}

function npcLootLabel(item){
    const level=Number(item.levelReq)>0 ? 'Nv. '+item.levelReq : 'Sin requisito de nivel';
    return level+' · '+(item.name||item.id)+' · '+itemCategory(item,item.kind);
}

function addLootFilters(row,select,itemId,details,updateSummary){
    const search=document.createElement('input'), category=document.createElement('select'), set=document.createElement('select');
    search.placeholder='Buscar ítem';
    category.add(new Option('Todas las categorías',''));
    set.add(new Option('Todos los sets',''));
    const group=d=>itemCategory(d,d.kind);
    let list=[];
    function showDetails(){
        updateSummary();
        const item=defs[select.value];
        details.hidden=!item;
        if(item) fillTooltip(details,'',item);
        else details.replaceChildren();
    }
    select.onchange=showDetails;
    select.refreshLoot=(current=select.value)=>{
        list=npcLootDefinitions();
        const cat=category.value, design=set.value;
        category.length=set.length=1;
        for(const name of new Set(list.map(group))) category.add(new Option(name,name));
        for(const name of new Set(list.map(d=>d.armorDesign).filter(Boolean))) set.add(new Option(name,name));
        category.value=cat;
        set.value=design;
        filter(current);
    };
    function filter(current){
        const options=list.filter(d=> (!category.value || group(d)===category.value) &&
            (!set.value || set.value===d.armorDesign) && (d.name||d.id).toLowerCase().includes(search.value.trim().toLowerCase()));
        select.replaceChildren(new Option('Elegir ítem',''));
        for(const d of options) select.add(new Option(npcLootLabel(d),d.id));
        if(current && !options.some(d=>d.id===current)){
            const label=defs[current] ? npcLootLabel(defs[current]) : current+' (no disponible)';
            select.add(new Option(label,current));
        }
        select.value=current;
        showDetails();
    }
    search.oninput=category.onchange=set.onchange=()=>filter(select.value);
    row.append(search,category,set);
    select.refreshLoot(itemId || '');
}


// Los clientes dibujan la misma zona que evalúa la autoridad de la sala al finalizar.
function remainingSeconds(ms) {
    return (Math.ceil(ms / 100) / 10).toFixed(1) + ' s';
}

// El NPC espera el CD de la última mecánica antes de pasar a la siguiente.
// Las posteriores también dependen de cuándo consiga objetivo y alcance.
function mechanicTimers(enemy, choices, now) {
    const count=choices.length;
    if (!count) return [];
    const next=(enemy.nextMechanic||0)%count;
    const previous=(next+count-1)%count;
    const cycle=choices.reduce((ms,m)=>ms+(Number(m.duration)+Number(m.cooldown))*1000,0);
    let wait=Math.max(0,(enemy.nextCastAt||0)-now);
    const timers=[];
    for (let offset=0;offset<count;offset++) {
        const index=(next+offset)%count;
        const m=choices[index];
        const cast=index===previous && enemy.cast;
        if (cast && cast.end>now) {
            const left=cast.end-now;
            timers[index]={state:'casting',text:'Casteo '+remainingSeconds(left),fraction:left/Math.max(1,cast.end-cast.start)};
        } else if (wait>0) {
            const total=Math.max(1,cycle-m.duration*1000);
            timers[index]={state:'waiting',text:(offset?'≈ ':'')+remainingSeconds(wait),fraction:Math.min(1,wait/total)};
        } else {
            timers[index]={state:'ready',text:'Lista',fraction:1};
        }
        wait+=(Number(m.duration)+Number(m.cooldown))*1000;
    }
    return timers;
}

function renderNpcTimers(enemy) {
    const panel=document.getElementById('npc-status');
    panel.hidden=!enemy;
    if (!enemy) return;
    const list=document.getElementById('npc-timers');
    list.replaceChildren();
    for (const m of Object.values(npcDefs[enemy.defId]?.mechanics||{})) {
        const row=document.createElement('div');
        row.className='npc-timer';
        row.innerHTML='<i></i><span></span><time></time>';
        row.children[1].textContent=m.name || shapes[m.shape];
        row.title=[m.name,shapes[m.shape],'Recarga '+m.cooldown+' s'].filter(Boolean).join(' · ');
        list.append(row);
    }
    updateNpcTimers(enemy,serverNow());
}

function updateNpcTimers(enemy,now) {
    if (!enemy) return;
    const aggro=document.getElementById('npc-aggro');
    const label='Agro · '+(players[enemy.targetId]?.name||'—');
    if (aggro.textContent!==label) aggro.textContent=label;
    const rows=document.getElementById('npc-timers').children;
    const choices=Object.values(npcDefs[enemy.defId]?.mechanics||{});
    if (rows.length!==choices.length) return renderNpcTimers(enemy);
    mechanicTimers(enemy,choices,now).forEach(({state,text,fraction},index)=>{
        const row=rows[index];
        row.dataset.state=state;
        row.firstChild.style.transform='scaleX('+fraction+')';
        row.lastChild.textContent=text;
    });
}

function beginMechanic(enemy,def,target,dist,now){
    if(globalThis.skillKit?.silenced(enemy.id,'enemy')) return false;
    const choices=Object.values(def.mechanics||{});
    if(!choices.length) return false;
    const index=(enemy.nextMechanic||0)%choices.length;
    const m=choices[index];
    if(now<(enemy.nextCastAt||0) || (m.shape!=='target' && dist>m.radius)) return false;
    const angle=Math.atan2(target.x-enemy.x,target.z-enemy.z);
    const center=m.shape==='target'?target:enemy;
    const castSpeed=globalThis.skillKit?.castSpeed(enemy.id)||0;
    const cast={...m,mechanicIndex:index,originX:enemy.x,originZ:enemy.z,x:center.x,z:center.z,angle,start:now,end:now+m.duration*1000*(1-Math.min(100,castSpeed)/100)};
    db.ref('enemies/'+enemy.id).update({cast,rot:angle+Math.PI,targetId:target.id,
        nextMechanic:(index+1)%choices.length,nextCastAt:cast.end+m.cooldown*1000});
    return true;
}
// Un registro por duración. El jugador afectado procesa sus propios pulsos de daño.
function npcStatusEffects(cast){
    const result=[];
    if(cast.slowPct>0 && cast.slowSeconds>0) result.push({moveSpeed:-cast.slowPct,duration:cast.slowSeconds});
    if(cast.dotDamage>0 && cast.dotSeconds>0) result.push({dotDamage:cast.dotDamage,damageType:'physical',duration:cast.dotSeconds});
    if(cast.stunSeconds>0) result.push({stun:cast.stunSeconds*1000,duration:cast.stunSeconds});
    if(cast.interrupt) result.push({interrupt:true,duration:1});
    return result;
}

function applyNpcControl(active){
    const me=players[myId];
    if(!me) return;
    me.stunnedUntil=0;
    for(const ef of active){
        if((!ef.npcSource && ef.param!=='interrupt') || me.revivedAt>ef.startedAt) continue;
        if(ef.stun || ef.interrupt) globalThis.markInterruption?.(myId,0,ef.expiresAt);
        if(ef.stun) me.stunnedUntil=Math.max(me.stunnedUntil,ef.expiresAt);
        if(casting && (ef.stun || (ef.interrupt && casting.startsAt<=ef.startedAt))) interruptCast();
    }
    if(me.stunnedUntil && aimingSlot!==null){
        aimingSlot=null;
        aimingDash=false;
        updateAimCone();
    }
}

const resolvingCasts=new Set();
async function resolveMechanic(enemy,now){
    const {id,cast}=enemy;
    if(now<cast.end || resolvingCasts.has(id)) return;
    resolvingCasts.add(id);
    try{
        const origin={x:cast.originX??cast.x,z:cast.originZ??cast.z};
        const hit=Object.values(players).filter(p=>p.health>0 && !(p.protectedUntil>now || p.revivedAt>cast.start) && Dungeon.inCast(cast,p) &&
            !npcLineBlocked(origin,p) && (cast.shape!=='target' || !npcLineBlocked(cast,p)));
        const result=await db.ref('enemies/'+id).transaction(e=>{
            if(e?.cast?.start!==cast.start || e.health<=0) return;
            return {...e,cast:null,impact:{...cast,at:now},lastAttackAt:Date.now(),lastAttackKind:'cast'};
        });
        if(!result.committed) return;
        const updates={};
        for(const p of hit){
            const damage=cast.damage>0 ? mitigateDamage(cast.damage,p.id,'physical') : 0;
            if(damage>0){
                db.ref('players/'+p.id).transaction(player=>{
                    if(!player || player.health<=0) return;
                    return shieldChange(player,now,damage,'',0,0,{npc:enemy,type:'physical',attack:cast.name || 'Habilidad'});
                });
                publishDamageNumber(p.x,(p.y||0)+.5,p.z,damage,'#ff6666',{damageType:'physical'});
            }
            for(const {duration,...status} of npcStatusEffects(cast)){
                const key=effectKey('npc',id,cast.mechanicIndex||0,p.id,Object.keys(status)[0]);
                updates['runtime/effects/'+key]={...status,id:key,npcSource:id,ownerId:p.id,targetId:p.id,
                    targetType:'player',startedAt:now,expiresAt:now+duration*1000};
                if(status.stun || status.interrupt) globalThis.markInterruption?.(p.id,duration);
                if(status.moveSpeed) publishStatusText(p,'SLOW','#5fd3ff');
            }
        }
        if(Object.keys(updates).length) await db.ref().update(updates);
    } finally {resolvingCasts.delete(id);}
}
function clearCastVisual(group){
    const view=group.userData.castView;
    if(!view) return;
    scene.remove(view.zone);
    group.remove(view.bar.sprite);
    if(view.missile) disposeVisual(view.missile);
    view.zone.geometry.dispose();
    view.zone.material.dispose();
    view.bar.texture.dispose();
    view.bar.sprite.material.dispose();
    delete group.userData.castView;
}
function castZoneMesh(c,heightAt){
    const geometry=zoneGeometry(c,heightAt);
    const zone=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:0xff583d,transparent:true,opacity:.48,side:THREE.DoubleSide,depthWrite:false}));
    zone.position.set(c.x,0,c.z);
    return zone;
}
function showCastZone(group,c){
    if(group.userData.castView?.start===c?.start) return;
    clearCastVisual(group);
    if(!c) return;
    const zone=castZoneMesh(c);
    scene.add(zone);
    const bar=createHealthBar();
    bar.canvas.width=384;
    bar.canvas.height=56;
    bar.sprite.scale.set(2,.29,1);
    bar.sprite.material.depthTest=false;
    bar.sprite.material.depthWrite=false;
    bar.sprite.renderOrder=-1;
    group.add(bar.sprite);
    const missile=c.projectileFx && c.projectileFx!=='none'?makeMissile(c.projectileFx):null;
    if(missile){ missile.visible=false; scene.add(missile); }
    group.userData.castView={start:c.start,zone,bar,c,last:0,missile};
}
function zoneGeometry(c,heightAt=terrainHeightAt){
    const r=c.radius;
    const geometry=c.shape==='wave'
        ? new THREE.PlaneGeometry(r,r,16,16).translate(0,r/2,0)
        : new THREE.RingGeometry(0,r,64,16,c.shape==='cone'?Math.PI/4:0,c.shape==='cone'?Math.PI/2:Math.PI*2);
    geometry.rotateX(Math.PI/2);
    geometry.rotateY(c.angle);
    const a=geometry.attributes.position;
    for(let i=0;i<a.count;i++) a.setY(i,heightAt(c.x+a.getX(i),c.z+a.getZ(i))+.055);
    return geometry;
}
function animateCastBar(group){
    const v=group.userData.castView;
    if(!v) return;
    const now=serverNow();
    if(v.missile){
        const c=v.c, duration=Math.min(650,c.end-c.start);
        const t=1-(c.end-now)/duration;
        v.missile.visible=t>=0 && t<=1;
        if(v.missile.visible){
            if(!v.launched){
                globalThis.gameAudio?.projectile(c,c.originX??c.x,c.originZ??c.z);
                v.launched=true;
            }
            flyVisual(v.missile,c,t);
        }
    }
    if(now-v.last<80) return;
    v.last=now;
    const {c,bar}=v, ctx=bar.ctx;
    bar.sprite.position.y=plateY(PLATE_BAR_Y)+.59;
    ctx.fillStyle='#14191f';
    ctx.fillRect(0,0,384,56);
    ctx.fillStyle='#c54324';
    ctx.fillRect(0,0,384*Math.min(1,Math.max(0,(now-c.start)/(c.end-c.start))),56);
    ctx.fillStyle='white';
    ctx.font='bold 32px sans-serif';
    ctx.textAlign='center';
    ctx.fillText(c.name,192,39,364);
    bar.texture.needsUpdate=true;
}

const LOOT_MS=30000;
let nextLootPaint=0;
function updateLootTimers(){
    const now=serverNow();
    if(now<nextLootPaint) return;
    nextLootPaint=now+100;
    for(const card of document.getElementById('loot-queue').children){
        const left=(lootDrops[card.dataset.key]?.until||0)-now;
        card.style.setProperty('--remaining',Math.min(100,Math.max(0,left*100/LOOT_MS))+'%');
        if(left<=0) for(const button of card.querySelectorAll('button')) button.disabled=true;
    }
}
let lootDrops={};
const lootBusy=new Set();
function renderPartyRolls(row,id){
    const lines=[];
    for(const drop of Object.values(lootDrops)){
        if(drop.personal || drop.votes?.[id]!==2 || (drop.result && serverNow()>drop.finished+7000)) continue;
        const roll=drop.needRolls?.[id] || Object.values(drop.result?.rolls||{}).find(r=>r.id===id)?.value;
        if(roll) lines.push('⚄ '+roll+' · '+(defs[drop.defId]?.name||'Ítem'));
    }
    const text=lines.join('\n');
    if(row.dataset.rolls===text) return;
    row.dataset.rolls=text;
    row.querySelector('.party-rolls')?.remove();
    if(!text) return;
    const badge=document.createElement('span');
    badge.className='party-rolls';
    badge.textContent=text;
    row.insertBefore(badge,row.lastElementChild);
}
function connectLoot(){
    db.ref('runtime/loot').on('value',snap=>{
        lootDrops=snap.val()||{};
        renderParty();
        renderLootCards();
    });
}
function renderLootCards(){
    const panel=document.getElementById('loot-queue'), results=document.getElementById('loot-results');
    const cards=new Map([...panel.children,...results.children].map(el=>[el.dataset.key,el]));
    let choices=0, resultShown=false;
    const now=serverNow();
    // Las claves push ordenan las entregas. Los resultados se ordenan por resolución.
    const keys=Object.keys(lootDrops).sort().reverse().sort((a,b)=>
        (lootDrops[b].finished||0)-(lootDrops[a].finished||0));
    for(const key of keys){
        const d=lootDrops[key];
        const item=defs[d.defId], voted=d.votes?.[myId];
        if(!item || !d.eligible?.[myId] || voted===0) continue;
        const pending=d.result?.winner===myId && !d.delivered;
        if(d.result){
            if(resultShown || (!pending && now>d.finished+7000)) continue;
            if(pending && now-d.finished<1000){
                if(!renderLootCards.retry){
                    renderLootCards.retry=setTimeout(()=>{
                        renderLootCards.retry=null;
                        renderLootCards();
                    },1050-(now-d.finished));
                }
                continue;
            }
            resultShown=true;
        } else {
            if(voted!==undefined || now>=d.until || choices>=2) continue;
            choices++;
        }
        const state=d.result?'result':'choice';
        let card=cards.get(key);
        cards.delete(key);
        if(card?.dataset.state===state && card.dataset.pending===String(pending)){
            if(!d.result && panel.children[choices-1]!==card) panel.insertBefore(card,panel.children[choices-1]||null);
            continue;
        }
        if(!card){
            card=document.createElement('article');
            card.dataset.key=key;

        }
        if(d.result) results.append(card);
        else panel.insertBefore(card,panel.children[choices-1]||null);
        nextLootPaint=0;
        card.dataset.state=state;
        card.dataset.pending=String(pending);
        const text=document.createElement('span');
        text.textContent=item.name;
        card.replaceChildren(text);
        if(d.result){
            const winner=d.result.winner;
            if(d.personal && !pending) text.textContent+=' · Recogido';
            else if(!d.personal) text.textContent+=' · '+(winner?'Ganó '+d.eligible[winner]:'Sin solicitudes');
            if(winner && !d.personal) text.textContent+='\n'+Object.values(d.result.rolls||{}).map(r=>d.eligible[r.id]+' '+r.value).join(' · ');
            if(pending) text.textContent+='\nPendiente de espacio en la mochila';
        } else {
            card.prepend(craftSquare(d.defId));
            const personal=d.personal || Dungeon.isLobby(activeDungeonId);
            const choices=personal?[['Recoger',1],['Pasar',0]]:[['Necesidad',2],['Lo quiero',1],['Pasar',0]];
            for(const [label,vote] of choices){
                const b=document.createElement('button');
                b.textContent=label;
                b.onclick=()=>{
                    if(serverNow()>=d.until || !card.isConnected) return;
                    const value=Math.floor(Math.random()*100)+1;
                    db.ref('runtime/loot/'+key).transaction(drop=>{
                        if(!drop || drop.result || drop.votes?.[myId]!==undefined || !drop.eligible?.[myId] || serverNow()>=drop.until) return;
                        drop.votes={...drop.votes,[myId]:vote};
                        if(vote===2) drop.needRolls={...drop.needRolls,[myId]:value};
                        return drop;
                    }).catch(()=>showToast('No se pudo registrar la elección.'));
                };
                card.append(b);
            }
        }
    }
    for(const card of cards.values()) card.remove();
}
// Una sola reserva de espacios y revisión de billetera para los premios simultáneos.
async function deliverLoot(key,d){
    if(tradingNow || walletOwner!==myId) return;
    const bag=new Map([...Object.entries(universalBag),...getZoneItems('bag').map(i=>[i.id,i])]);
    const used=new Set([...bag.values()].map(i=>Number(i.slot)));
    const records=new Map(),updates={};
    let slot=0;
    const drops=key ? [[key,d]] : Object.entries(lootDrops);
    for(const [k,drop] of drops){
        const def=defs[drop.defId];
        if(!def || drop.result?.winner!==myId || drop.delivered) continue;
        const stack=def.stackable && [...bag].find(([,v])=>v.defId===drop.defId && !v.equipped);
        if(!stack){
            while(used.has(slot)) slot++;
            if(slot>=bagCapacity()) continue;
            used.add(slot);
        }
        const id=stack ? stack[0] : 'loot_'+k;
        const record=stack ? {...(records.get(id)||instances[id]||stack[1]),stackCount:(Number(stack[1].stackCount)||1)+1}
            : {id,defId:drop.defId,ownerId:myId,slot,stackCount:1,equipped:false,location:{type:'inventory'}};
        bag.set(id,record);
        records.set(id,record);
        updates['runtime/loot/'+k+'/delivered']=true;
    }
    if(!records.size) return;
    tradingNow=true;
    for(const [id,record] of records){
        pendingShopItems.add(id);
        updates['playerInventories/'+myId+'/'+id]=record;
        updates['instances/items/'+id]=record;
    }
    try{
        await db.ref().update({...updates,
            ['playerInventoryState/'+myId+'/initialized']:true,
            ['playerInventoryState/'+myId+'/wallet']:{...wallet,revision:wallet.revision+1}
        });
        for(const [id,record] of records) universalBag[id]=record;
    }finally{
        for(const id of records.keys()) pendingShopItems.delete(id);
        tradingNow=false;
    }
}
let lootRetryAt=0;
function tickLoot(){
    const now=serverNow(), host=Dungeon.host(players)===myId;
    if(now>=lootRetryAt && !tradingNow && Object.values(lootDrops).some(d=>d.result?.winner===myId && !d.delivered))
        deliverLoot().catch(error=>{lootRetryAt=serverNow()+5000;console.warn('Botín',error);showToast('Reintentando guardar el botín…');});
    for(const [key,d] of Object.entries(lootDrops)){
        if(lootBusy.has(key)) continue;
        const ref=db.ref('runtime/loot/'+key);
        let work;
        if(!d.result && host && (now>=d.until || Object.keys(d.eligible).every(id=>d.votes?.[id]!==undefined))){
            work=ref.transaction(current=>{
                if(!current || current.result) return;
                return {...current,result:Dungeon.rollLoot(current),finished:now};
            });
        } else if(host && d.result && now>d.finished+7000 && (!d.result.winner || d.delivered)) work=ref.remove();
        if(!work) continue;
        lootBusy.add(key);
        work.catch(()=>showToast('No se pudo actualizar el botín.')).finally(()=>lootBusy.delete(key));
    }
}


// El movimiento visual nunca aplica daño. Cada ataque conserva su resolución original.
const missileNames={orb:'Orbe arcano',fire:'Cometa de fuego',ice:'Lanza de hielo',bolt:'Descarga eléctrica',solar:'Sol cautivo',void:'Singularidad',leaf:'Hoja esmeralda',arrow:'Flecha de luz',disc:'Disco de plasma',venom:'Ácido',star:'Estrella',shard:'Tridente',none:'Sin proyectil'};
const impactNames={pulse:'Onda arcana',embers:'Explosión de brasas',frost:'Escarcha',storm:'Rayos',bloom:'Pulso vital',nova:'Supernova',vortex:'Vórtice',roots:'Espinas',holy:'Sello solar',tide:'Marea',acid:'Corrosión',stars:'Polvo estelar',fracture:'Fractura',none:'Sin efecto'};
const chargeNames={arcane:'Runas',flame:'Llamas',glacier:'Cristales',light:'Ascensión',shadow:'Eclipse',nature:'Espiral vital',none:'Sin carga'};
const fxColors={solar:0xffab29,void:0x923aff,leaf:0x70ff74,arrow:0xffe597,disc:0x00deff,venom:0xb6ff19,star:0xff71b6,shard:0x84afff,
    nova:0xff782a,vortex:0x973cff,roots:0x44d980,holy:0xffdd6f,tide:0x169eff,acid:0xa8f532,stars:0xff67d4,fracture:0xff3449,
    arcane:0x778aff,flame:0xff621c,glacier:0x61eaff,light:0xffde69,shadow:0xad54ff,nature:0x60ff9e,orb:0x698eff,fire:0xff651f,ice:0x70efff,bolt:0xc979ff,pulse:0x669aff,embers:0xff631a,frost:0x58e8ff,storm:0xbb6cff,bloom:0x56ffa5};
const {none:noMissileLabel,...missileSounds}=missileNames;
const projectileSounds={auto:'Automático',none:'Sin sonido',kinetic:'Pulso cinético',...missileSounds};
const bodyStyles={none:'Sin efecto corporal',trail:'Estelas de velocidad',energy:'Espirales de energía',sparks:'Chispas ascendentes',iceBody:'Cuerpo de hielo',fireBody:'Cuerpo en llamas',pulseBody:'Pulso de sanación'};
const chargePreview={arcane:'orb',flame:'fire',glacier:'ice',light:'solar',shadow:'void',nature:'leaf',none:'none'};
function visualFields(root,data={}){
    const skill=root.id==='skill-fx';
    const sounds={...projectileSounds,...impactNames,wardMagic:'Resistencia mágica',wardPhysical:'Resistencia física',wardBoth:'Resistencia doble',none:'Sin sonido'};
    const groups=skill ? [
        ['charge','Lanzamiento',chargeNames,sounds],
        ['projectile','Proyectil',missileNames,sounds],
        ['impact','Impacto',impactNames,sounds],
        ['ward','Resistencia',null,sounds],
        ['body','Efecto corporal',bodyStyles]
    ] : [
        ['projectile','Proyectil',missileNames,projectileSounds],
        ['impact','Impacto',impactNames],
        ['charge','Lanzamiento',chargeNames]
    ];
    // Conservar los controles numéricos al cambiar de habilidad en el editor.
    const extras=skill ? {
        projectile:[document.getElementById('param-speed')?.parentElement,document.getElementById('travel-preview')],
        ward:[document.getElementById('param-opacity')?.parentElement],
        body:['bodySeconds','meleeAnimation'].map(key=>document.getElementById('param-'+key)?.parentElement)
    } : {};
    root.querySelectorAll('[data-fx]').forEach(group=>group.remove());
    for(const [key,title,styles,options] of groups){
        const box=document.createElement('div');
        box.className='fx-group';
        box.dataset.fx=key;
        box.setAttribute('role','group');
        box.setAttribute('aria-label',title);
        const heading=document.createElement('strong');
        heading.textContent=title;
        box.append(heading);
        root.append(box);
        function selector(name,label,choices){
            const row=document.createElement('label'),select=document.createElement('select');
            select.name=name;
            for(const [id,text] of Object.entries(choices)) select.add(new Option(text,id));
            if(choices[data[name]]) select.value=data[name];
            row.append(label,select);
            box.append(row);
            return select;
        }
        const style=styles && selector(key+'Fx','Efecto',styles);
        if(skill && key==='projectile'){
            const path=selector('projectilePath','Trayectoria',{straight:'Recta al objetivo',arc:'Con caída'});
            if(!data.projectilePath && data.projectileFx) path.value='arc';
        }
        if(options){
            const field=selector(key+'Sound','Sonido',options);
            const play=document.createElement('button');
            play.type='button';play.textContent='▶';play.title='Escuchar sonido de '+title.toLowerCase();
            field.parentElement.append(play);
            const row=document.createElement('label');
            row.className='fx-duration';
            row.innerHTML='Duración del sonido <output></output><input type="range" min="0" max="5" step="0.1">';
            const slider=row.querySelector('input'),out=row.querySelector('output');
            slider.name=field.name+'Seconds';
            slider.value=data[slider.name]||0;
            const volumeRow=document.createElement('label');
            volumeRow.className='fx-duration';
            volumeRow.innerHTML='Volumen <output></output><input type="range" min="0" max="100" step="1">';
            const volume=volumeRow.querySelector('input');
            volume.name=field.name+'Volume';
            volume.value=data[volume.name]??100;
            function refresh(){
                play.disabled=row.hidden=volumeRow.hidden=field.value==='none';
                volumeRow.querySelector('output').textContent=volume.value+' %';
                out.textContent=slider.valueAsNumber ? slider.valueAsNumber.toLocaleString('es-AR')+' s' : 'Original';
            }
            slider.oninput=volume.oninput=field.onchange=refresh;
            refresh();
            box.append(row,volumeRow);
            play.onclick=()=>{
                let sound=field.value;
                if(sound==='auto'){
                    if(key==='ward'){
                        const physical=+document.getElementById('param-physicalResist').value>0;
                        const magic=+document.getElementById('param-magicResist').value>0;
                        sound=physical===magic?'wardBoth':physical?'wardPhysical':'wardMagic';
                    }else sound=key==='charge'?chargePreview[style.value]:style.value;
                }
                const audio=globalThis.gameAudio;
                if(key==='charge') audio?.castSound(sound,undefined,undefined,slider.valueAsNumber,volume.valueAsNumber);
                else audio?.spell(sound,undefined,undefined,slider.valueAsNumber,volume.valueAsNumber);
            };
        }
        for(const control of extras[key]||[]) if(control) box.append(control);
    }
}
function readVisuals(id){
    const root=document.getElementById(id);
    const data=Object.fromEntries([...root.querySelectorAll('select')].map(el=>[el.name,el.value]));
    for(const slider of root.querySelectorAll('.fx-duration input')) data[slider.name]=slider.valueAsNumber;
    return data;
}
function disposeVisual(group){
    group.removeFromParent?.();
    if(group.parent) group.parent.remove(group);
    group.traverse(obj=>{
        if(obj.isInstancedMesh) obj.dispose?.();
        obj.geometry?.dispose();
        obj.material?.dispose();
    });
}
function makeMissile(style='orb'){
    const root=new THREE.Group();
    if(style==='none') return root;
    const color=fxColors[style]||fxColors.orb;
    function piece(geo,tint,opacity,z){
        const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:tint,transparent:true,opacity,blending:THREE.AdditiveBlending,depthWrite:false}));
        mesh.position.z=z;
        root.add(mesh);
        return mesh;
    }
    const core=piece(new THREE.OctahedronGeometry(.135),0xf3ffff,1,0);
    if(style==='ice') core.scale.set(.65,.65,3);
    piece(new THREE.IcosahedronGeometry(.215,1),color,.44,0).scale.copy(core.scale);
    for(let i=1;i<=7;i++){
        const tail=piece(new THREE.OctahedronGeometry(.14*(1-i/9)),color,.82-i*.09,-i*.104);
        tail.scale.z=1.8;
        if(style==='fire') tail.scale.set(1.25,1.25,2.15);
        if(style==='void'||style==='leaf') {
            tail.position.x=.12*Math.cos(i*1.4);
            tail.position.y=.12*Math.sin(i*1.4);
        }
        if(style==='venom') tail.scale.setScalar(i%2?.55:1.3);
        if(style==='arrow'||style==='disc') tail.scale.set(.32,.32,2.7);
        if(style==='bolt') tail.position.x=i%2?.095:-.095;
    }
    if(style==='solar'||style==='void'||style==='disc'){
        const disk=style==='disc';
        for(let i=0;i<3;i++){
            const ring=piece(new THREE.TorusGeometry(.25+i*.06,.018,5,32),color,.88,0);
            ring.rotation.x=disk?Math.PI/2:i*1.05;
            ring.rotation.y=disk?0:.5;
        }
        if(style==='void'){core.material.blending=THREE.NormalBlending;core.material.color.setHex(0x110021);core.scale.setScalar(1.4);}
    }
    if(style==='arrow'||style==='shard'||style==='leaf'){
        const blade=style==='leaf';
        for(let i=-1;i<=1;i++){
            const tip=piece(new THREE.OctahedronGeometry(.16),i?color:0xffffff,.92,i?-.12:.04);
            tip.position.x=i*.16;
            tip.scale.set(blade?1.25:.4,.26,blade?1.6:2.55);
            tip.rotation.y=style==='shard'?0:-i*.5;
        }
    }
    if(style==='star') for(let i=0;i<4;i++) piece(new THREE.OctahedronGeometry(.39),color,.82,0).scale.set(.15,1,.15);
    if(style==='star') root.children.slice(-4).forEach((ray,i)=>ray.rotation.z=i*Math.PI/4);
    return root;
}
function flyVisual(mesh,c,t,heightAt=terrainHeightAt){
    const length=['wave','cone'].includes(c.shape)?c.radius*.72:0;
    const x=c.x+Math.sin(c.angle||0)*length,z=c.z+Math.cos(c.angle||0)*length;
    const ox=c.originX??x,oz=c.originZ??z;
    const straight=c.projectilePath==='straight';
    const y0=heightAt(ox,oz)+1.1, y1=heightAt(x,z)+(straight?1.1:.09);
    const arc=straight?0:c.shape==='circle'?2.4:.8;
    mesh.position.set(ox+(x-ox)*t,y0+(y1-y0)*t+4*arc*t*(1-t),oz+(z-oz)*t);
    mesh.lookAt(mesh.position.x+x-ox,mesh.position.y+y1-y0+4*arc*(1-2*t),mesh.position.z+z-oz);
}
const activeVisuals=[];
function groundImpact(data,preview){
    const target=preview?.scene || scene;
    if(!target) return;
    if(data.impactSound && data.impactSound!=='auto' && data.impactSound!=='none') globalThis.gameAudio?.spell(data.impactSound,data.x,data.z,data.impactSoundSeconds,data.impactSoundVolume);
    if(data.impactFx==='none') return;
    const c={...data,angle:data.angle||0,radius:Math.min(40,Math.max(.5,data.radius||1))};
    const style=c.impactFx||'pulse', color=fxColors[style]||fxColors.pulse;
    if(!c.impactSound || c.impactSound==='auto') globalThis.gameAudio?.spell(style,c.x,c.z,c.impactSoundSeconds,c.impactSoundVolume);
    const root=new THREE.Group();
    if(c.desert) root.userData.desert=true;
    root.position.set(c.x,.02,c.z);
    const mat=new THREE.ShaderMaterial({
        transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
        uniforms:{pattern:{value:['nova','vortex','roots','holy','tide','acid','stars','fracture'].indexOf(style)+1},t:{value:0},color:{value:new THREE.Color(color)},size:{value:c.radius},wave:{value:c.shape==='wave'?1:0},angle:{value:c.angle}},
        vertexShader:'varying vec2 p; void main(){p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:`varying vec2 p;
        uniform vec3 color;
        uniform float t,size,wave,angle,pattern;
        void main(){
            float d=mix(length(p),dot(p,vec2(sin(angle),cos(angle))),wave)/size;
            float a=atan(p.y,p.x+.00001);
            float front=1.-pow(1.-t,3.);
            float band=exp(-abs(d-front)*28.);
            float rim=exp(-abs(d-.98)*60.);
            float mark=0.;
            if(pattern==1.) mark=pow(abs(cos(a*9.)),12.)*(1.-d)+exp(-d*5.);
            if(pattern==2.) mark=pow(abs(sin(3.*a+d*9.-t*12.)),6.);
            if(pattern==3.) mark=pow(abs(cos(a*6.+sin(d*10.))),18.);
            if(pattern==4.) mark=exp(-abs(d-.62)*45.)+pow(abs(cos(a*4.)),24.)*step(.32,d);
            if(pattern==5.) mark=pow(abs(cos(d*14.-t*9.)),7.);
            if(pattern==6.) mark=smoothstep(.35,.9,sin(p.x*9.+t*4.)*cos(p.y*9.-t*5.));
            if(pattern==7.) mark=pow(abs(cos(a*5.)),4.)*exp(-abs(d-.48-.21*cos(a*5.))*19.);
            if(pattern==8.) mark=pow(abs(sin(4.*a+sin(25.*d)*.5)),38.);
            float light=(.38+band+.6*rim+mark)*(1.-t);
            gl_FragColor=vec4(color+(band+mark)*.33,light);
        }`
    });
    root.add(new THREE.Mesh(zoneGeometry(c,preview?.heightAt),mat));
    const count=style==='embers'?32:16;
    const sparks=new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),new THREE.MeshBasicMaterial({color,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}),count);
    const cursor=new THREE.Object3D(), points=[];
    for(let i=0;i<count;i++){
        const a=c.angle+(Math.random()-.5)*(c.shape==='cone'?Math.PI/2:Math.PI*2);
        const r=Math.sqrt(Math.random())*.95*c.radius;
        let x=r*Math.sin(a),z=r*Math.cos(a);
        if(c.shape==='wave'){
            const side=(Math.random()-.5)*c.radius;
            x=side*Math.cos(c.angle)+r*Math.sin(c.angle);
            z=r*Math.cos(c.angle)-side*Math.sin(c.angle);
        }
        points.push({x,z,y:(preview?.heightAt || terrainHeightAt)(c.x+x,c.z+z)+.1,h:.4+Math.random()*.9});
    }
    root.add(sparks);
    target.add(root);
    (preview?.effects || activeVisuals).push({root,start:preview?.now ?? serverNow(),duration:style==='frost'?920:680,draw(t){
        mat.uniforms.t.value=t;
        sparks.material.opacity=1-t*t;
        points.forEach(({x,y,z,h},i)=>{
            const spike=['frost','storm','roots','holy','fracture'].includes(style);
            const height=spike?h*(style==='storm'?1.8:.6)*Math.sin(Math.PI*Math.sqrt(t)):.085;
            cursor.position.set(x,y+(spike?height:['bloom','stars','holy'].includes(style)?h*t:h*4*t*(1-t)),z);
            cursor.scale.set(.045,height,.045);
            cursor.rotation.z=style==='pulse'?i+t*6:style==='storm'?.18*Math.sin(60*t+i):style==='roots'||style==='fracture'?.58*Math.sin(i):0;
            cursor.updateMatrix();
            sparks.setMatrixAt(i,cursor.matrix);
        });
        sparks.instanceMatrix.needsUpdate=true;
    }});
}
function updateVisuals(effects=activeVisuals,now=serverNow()){
    for(let i=effects.length-1;i>=0;i--){
        const fx=effects[i],t=Math.max(0,(now-fx.start)/fx.duration);
        if(t>=1){
            effects.splice(i,1);
            disposeVisual(fx.root);
            fx.finish?.();
        } else fx.draw(t);
    }
}
// Efectos locales al lanzador. El reloj de la sala sincroniza la animación.
const bodyTints=new WeakMap();
function showBodyEffect(c,preview){
    const p=preview?.player || players[c.casterId], style=c.bodyFx;
    if(!p || !p.mesh || !Object.hasOwn(bodyStyles,style) || style==='none') return;
    const trail=style==='trail', spiral=style==='energy', sparks=style==='sparks';
    const duration=c.bodyMs || (trail?380:1400);
    const root=new THREE.Group();
    (preview?.scene || scene).add(root);
    if(c.desert) root.userData.desert=true;
    const fx={root,start:c.at,duration};
    if(trail || spiral || sparks){
        const coords=[];
        const polar=(a,y,r)=>coords.push(Math.cos(a)*r,y,Math.sin(a)*r);
        if(trail){
            // El eje Z local apunta hacia atrás desde el destino.
            root.rotation.y=Math.atan2(c.originX-c.x,c.originZ-c.z);
            for(let i=0;i<17;i++){
                const a=i*2.4,x=.42*Math.cos(a),y=.87+.65*Math.sin(a);
                coords.push(x,y,.12,x*1.25,y,1.1+(i%5)*.39);
            }
        }else if(spiral){
            for(let i=0;i<144;i++){
                const turn=Math.floor(i/72)*Math.PI;
                for(const j of [i%72,i%72+1]){
                    const f=j/72;
                    polar(turn+f*8,.08+f*1.6,.37+.19*Math.sin(f*Math.PI));
                }
            }
        }else{
            for(let i=0;i<32;i++) polar(i*2.4,(i%8)*.18,.26+(i%5)*.08);
        }
        const geometry=new THREE.BufferGeometry();
        geometry.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
        const opts={color:trail?0xb3f3ff:spiral?0x67baff:0xffd265,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending};
        const shape=sparks?new THREE.Points(geometry,new THREE.PointsMaterial({...opts,size:.065})):
            new THREE.LineSegments(geometry,new THREE.LineBasicMaterial(opts));
        root.add(shape);
        fx.draw=t=>{
            root.visible=!!preview || players[c.casterId]===p && p.health>0 && (!sight || sight.visible(p));
            root.position.copy(preview?p.group.position:p.mesh.position);
            const age=t*duration/1000;
            shape.material.opacity=Math.min(1,(1-t)*4)*(.8+.17*Math.cos(age*12));
            if(trail) shape.scale.z=Math.min(1,.2+t*5,(1-t)*3);
            else root.rotation.y=age*(spiral?5:2);
            if(sparks) shape.position.y=t*.75;
        };
    }else{
        // Restaurar el tono de cada material incluso al encadenar dos habilidades.
        bodyTints.get(p)?.finish();
        const color=new THREE.Color({iceBody:0x54dcff,fireBody:0xff5422,pulseBody:0x4affa5}[style]);
        const originals=(p.character?.flashMats||[]).filter(m=>m.color).map(m=>[m,m.color.clone()]);
        bodyTints.set(p,fx);
        fx.draw=t=>{
            if(bodyTints.get(p)!==fx) return;
            const strength=Math.min(1,(1-t)*4)*(.64+.26*Math.cos(t*duration*.009));
            for(const [m,base] of originals) m.color.copy(base).lerp(color,strength);
        };
        fx.finish=()=>{
            if(bodyTints.get(p)!==fx) return;
            for(const [m,base] of originals) m.color.copy(base);
            bodyTints.delete(p);
        };
    }
    (preview?.effects || activeVisuals).push(fx);
}
function sendSkillVisual(skill,target){
    if(!scene || !target || !players[myId]) return;
    const me=players[myId];
    const data={originX:me.x,originZ:me.z,x:target.x,z:target.z,radius:skill.skillRadius||.9,
        casterId:myId,ranged:!!skill.ranged,bodyFx:skill.bodyFx||'none',bodyMs:(skill.bodySeconds||0)*1000,
        projectilePath:skill.projectilePath||'arc',projectileFx:skill.projectileFx||'none',projectileSound:skill.projectileSound||'auto',
        projectileSoundVolume:skill.projectileSoundVolume??100,impactSoundVolume:skill.impactSoundVolume??100,
        projectileSoundSeconds:skill.projectileSoundSeconds||0,impactSoundSeconds:skill.impactSoundSeconds||0,
        impactFx:skill.impactFx||'pulse',impactSound:skill.impactSound||'auto',travelMs:skill.travelMs??(skill.projectileFx && skill.projectileFx!=='none'?240:0),at:serverNow()};
    if(globalThis.Expedition?.outside) return receiveSkillVisual({...data,desert:true});
    const ref=db.ref('runtime/visuals').push();
    ref.set(data).then(()=>setTimeout(()=>ref.remove(),2000));
}
function receiveSkillVisual(c){
    if(!scene || serverNow()-c.at>1500 || (globalThis.Expedition?.outside && !c.desert)) return;
    if(c.ranged && c.casterId!==myId && players[c.casterId]){
        const caster=players[c.casterId];
        caster.rangedAt=c.at;
        caster.aimYaw=Math.atan2(c.originZ-c.z,c.x-c.originX);
    }
    if(c.bodyFx && c.bodyFx!=='none') showBodyEffect(c);
    if(c.projectileFx==='none'){
        if(c.projectileSound && c.projectileSound!=='auto' && c.projectileSound!=='none') globalThis.gameAudio?.projectile(c,c.originX,c.originZ);
        const remaining=c.at+(c.travelMs||0)-serverNow();
        if(remaining>0) return setTimeout(()=>groundImpact(c),remaining);
        return groundImpact(c);
    }
    if(c.projectileSound!=='none') globalThis.gameAudio?.projectile(c,c.originX,c.originZ);
    const root=makeMissile(c.projectileFx);
    if(c.desert) root.userData.desert=true;
    scene.add(root);
    activeVisuals.push({root,start:c.at,duration:c.travelMs||240,draw:t=>flyVisual(root,c,t),finish:()=>groundImpact(c)});
}

// Una sola malla por lanzador. El reloj compartido determina el progreso.
const charging=new Map();
function chargeInfo(c){
    const skill=items[c.skillId];
    return {start:c.startsAt,end:c.endsAt,ranged:!!c.ranged,chargeSoundVolume:skill?.chargeSoundVolume??100,manualSound:skill?.chargeSoundSeconds>0 || (!!skill?.chargeSound && skill.chargeSound!=='auto'),style:skill?.chargeFx||'arcane',impactFx:skill?.impactFx||'pulse'};
}
function updateCastEffects(preview){
    const now=preview?.now ?? serverNow();
    const pool=preview?.charging || charging;
    const seen=new Set();
    function draw(id,p,start,end,style='arcane',impactFx,local=false,manualSound=false,level=100){
        if(!start || end<=now || p.health<=0 || style==='none') return;
        seen.add(id);
        let fx=pool.get(id);
        if(!fx || fx.userData.style!==style){
            if(fx) disposeVisual(fx);
            const geo=style==='light'?new THREE.BoxGeometry(1,1,1):new THREE.OctahedronGeometry(1);
            const material=new THREE.MeshBasicMaterial({color:fxColors[style],transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
            fx=new THREE.InstancedMesh(geo,material,36);
            fx.frustumCulled=false;
            fx.userData.style=style;
            fx.userData.cursor=new THREE.Object3D();
            pool.set(id,fx);
            (preview?.scene || scene).add(fx);
        }
        fx.userData.desert=!!globalThis.Expedition?.outside && local;
        fx.userData.chargeEnd=end;
        fx.position.set(p.x,(preview?.heightAt || terrainHeightAt)(p.x,p.z),p.z);
        const t=Math.max(0,(now-start)/(end-start)),sec=(now-start)/1000;
        if(!manualSound) globalThis.gameAudio?.charge(id,impactFx==='vortex'?'vortex':style,t,p.x,p.z,local,level);
        const m=fx.userData.cursor;
        fx.material.opacity=.48+.5*t;
        for(let i=0;i<36;i++){
            const u=(i*.382+sec*(style==='flame'?1.8:.78))%1;
            const a=i*Math.PI/18+sec*(style==='nature'?4:1.8);
            let radius=.83-.32*t,y=.1+u*1.65,w=.034,h=.065;
            if(style==='arcane'){y=i%2?.08:1.8*t;h=.08;m.rotation.set(Math.PI/2,-a,0);}
            if(style==='flame'){radius*=1-u;y*=.87;h=.19*(1-u);w=h*.39;}
            if(style==='glacier'){y=.09+t*.46;h=.12+t*.35;w=.052;m.rotation.z=.42*Math.cos(a);}
            if(style==='light'){w=.012;h=.13+u*.32;}
            if(style==='shadow'){radius+=.18*Math.cos(a*3);y=.85+.64*Math.sin(a*2+sec);w=h=.055;}
            if(style==='nature'){y=.08+(i%18)/10;radius+=.12*Math.sin(i+sec*3);m.rotation.z=a;}
            m.position.set(radius*Math.cos(a),y,radius*Math.sin(a));
            m.scale.set(w,h,w);
            m.updateMatrix();
            fx.setMatrixAt(i,m.matrix);
        }
        fx.instanceMatrix.needsUpdate=true;
    }
    if(preview){
        const p=preview.player,c=p.charge;
        if(c) draw(p.id,p,c.start,c.end,c.style,c.impactFx,false,true);
    }else for(const p of Object.values(players)){
        const c=p.id===myId?(casting && chargeInfo(casting)):p.charge;
        if(c) draw('p'+p.id,p,c.start,c.end,c.style,c.impactFx,p.id===myId,c.manualSound,c.chargeSoundVolume);
    }
    if(!preview) for(const e of Object.values(enemies)) if(e.cast) draw('e'+e.id,e,e.cast.start,e.cast.end,e.cast.chargeFx,e.cast.impactFx);
    for(const [id,fx] of pool) if(!seen.has(id)){
        if(!preview) globalThis.gameAudio?.stopCharge(id,id.startsWith('p') && now>=fx.userData.chargeEnd);
        disposeVisual(fx);
        pool.delete(id);
    }
}

// Una clave por origen, hechizo, objetivo y tipo de efecto. Veneno y
// modificadores conservan sus propios relojes al renovar un lanzamiento.
function effectKey(...parts) {
    return 'fx_'+parts.map(value=>String(value).length+'_'+value).join('_');
}

// Los escudos de hechizos distintos absorben daño de forma independiente.
function shieldChange(player,now,damage=0,key='',amount=0,duration=0,hit=null) {
    if(damage && (player.health<=0 || player.protectedUntil>now)) return player;
    const layers={};
    let legacy=Number(player.shield)||0;
    for (const [id,layer] of Object.entries(player.spellShields || {})) {
        legacy-=layer.amount;
        if (!layer.until || layer.until>now) layers[id]=layer;
    }
    if (key) layers[key]={amount,until:duration?now+duration*1000:0};
    let rest=damage;
    for (const [id,layer] of Object.entries(layers)) {
        const used=Math.min(layer.amount,rest);
        rest-=used;
        if (used===layer.amount) delete layers[id];
        else layers[id]={...layer,amount:layer.amount-used};
    }
    const shield=Math.max(0,legacy-rest)+Object.values(layers).reduce((n,l)=>n+l.amount,0);
    const result={...player,shield,spellShields:layers};
    if (damage>0) {
        result.health=Math.max(0,player.health-Math.max(0,rest-Math.max(0,legacy)));
        if(hit && result.health<player.health){
            const loss=player.health-result.health;
            const recent=Array.isArray(player.combatLog)?player.combatLog.slice(-7):[];
            const {npc,attacker,type,attack}=hit;
            const name=npc ? npc.name || (npc.defId && npcDefs[npc.defId]?.name) || 'Enemigo' : attacker?.name || 'Jugador';
            result.combatLog=[...recent,{name,type,attack,loss}];
        }
        // La vida y el impacto se confirman juntos, incluso si el escudo absorbió todo.
        if(result.health<player.health || shield<(player.shield||0)) result.lastDamageAt=now;
    }
    return result;
}

function chargeDistance(me,target,id) {
    const box=getEnemyHitboxBox(enemyMeshes[id]);
    if (!box) return Math.max(0,Math.hypot(target.x-me.x,target.z-me.z)-.85);
    return Math.max(0,distanceToHitbox2D(box,me.x,me.z)-.36);
}
function prepareRush(skill,arenaId) {
    const id=globalThis.arenaMode ? arenaId : lockedTargetId ? (lockedTargetType==='enemy'?lockedTargetId:null) : selectedEnemyId;
    const me=players[myId], target=globalThis.arenaMode ? (arenaMode.canHit(id) && players[id]) : enemies[id];
    if (!target || target.health<=0 || (sight && !sight.visible(target))) return showToast('Selecciona un enemigo visible.');
    if (chargeDistance(me,target,id)>skill.range) return showToast('Enemigo fuera de alcance.');
    const delay=skill.castTime*1000*(1-getCastSpeedBonus()/100);
    if (!delay) return startRush(skill,id);
    const now=serverNow();
    casting={skillId:skill.id,name:skill.name,targetType:globalThis.arenaMode?'player':'enemy',targetId:id,startsAt:now,endsAt:now+delay,
        aimAngle:Math.PI,aimRange:skill.range,aimDirection:{x:1,z:0}};
    showCastBar(skill.name);
}
function startRush(skill,id) {
    const me=players[myId], target=globalThis.arenaMode ? (arenaMode.canHit(id) && players[id]) : enemies[id];
    if (!target || target.health<=0 || me.stunnedUntil>serverNow() || (sight && !sight.visible(target)) ||
        chargeDistance(me,target,id)>skill.range) return;
    if(skill.energyCost>0 && !energyAvailable(skill.energyCost)) return;
    cancelMyPickup();
    stopMovement();
    me.rush={id,skill,remaining:skill.range};
    if(!skill.projectileSound || skill.projectileSound==='auto') globalThis.gameAudio?.play('dash',undefined,undefined,undefined,0,skill.projectileSoundVolume);
    const ready=serverNow()+1000*(skill.cooldown || 0);
    cooldowns[skill.id]=ready;
    db.ref('players/'+myId+'/cooldowns/'+skill.id).set(ready);
}
function advanceRush(me,dt) {
    const rush=me.rush, {id,skill}=rush;
    const target=globalThis.arenaMode ? (arenaMode.canHit(id) && players[id]) : enemies[id];
    if (!target || target.health<=0 || (sight && !sight.visible(target))) return stopMovement();
    const dx=target.x-me.x,dz=target.z-me.z;
    const distance=Math.hypot(dx,dz);
    const gap=chargeDistance(me,target,id);
    const step=Math.min(gap,distance,rush.remaining,dt*32*(skill.dashSpeed||1));
    me.skillFacing=Math.atan2(-dz,dx);
    // Probar el trayecto completo incluso si el fotograma fue largo.
    const n=Math.ceil(step/.1);
    for(let i=0;i<n;i++){
        const x=me.x+dx/distance*step/n,z=me.z+dz/distance*step/n;
        if (target.expedition ? hasFloorAt(x,z) || desertRockBlocks(me,x,z) : !hasFloorAt(x,z) || blockedByHitbox(x,z,.35)) return stopMovement();
        me.x=x;
        me.z=z;
        me.y=terrainHeightAt(x,z);
    }
    rush.remaining-=step;
    if (chargeDistance(me,target,id)<=.002) {
        stopMovement();
        startPunchGesture(.35);
        sendSkillVisual({...skill,projectileFx:'none'},target);
        applySkillHit({...skill,targetType:globalThis.arenaMode?'player':'enemy',targetId:id});
    } else if (rush.remaining<=0 || !distance) stopMovement();
    else syncMyPosition();
}
