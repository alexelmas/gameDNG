// Definiciones nuevas. Las anteriores se convierten al editar, nunca al iniciar sesión.
globalThis.skillKit=(()=>{
    const byId=id=>document.getElementById(id);
    const timed=(key,label,periodic=false,min=null)=>[
        [key,label,0,min],[key+'Seconds','Duración · '+label+' (s)',5],
        ...(periodic?[[key+'Tick','Intervalo · '+label+' (s)',1,.1]]:[])
    ];
    const groups={
        'Ataque':[['physicalHit','Daño físico'],...timed('physicalDot','Daño físico en el tiempo',true,0),
            ['magicHit','Daño mágico'],...timed('magicDot','Daño mágico en el tiempo',true,0)],
        'Contagio':[['spreadCount','Objetivos adicionales'],['spreadRange','Distancia máxima (m)',4],
            ['spreadLoss','Pérdida de intensidad (%)',30,0,100]],
        'Curación y beneficios':[['heal','Curación instantánea'],...timed('shield','Escudo',false,0),...timed('physicalResist','Resistencia física'),
            ...timed('magicResist','Resistencia mágica'),...timed('regen','Regeneración de vida',true),
            ...timed('energyRegen','Regeneración de energía',true)],
        'Movimiento y control':[...timed('moveSpeed','Velocidad de movimiento (%)',false,-100),
            ...timed('castSpeed','Velocidad de lanzamiento (%)'),['silence','Silenciar al objetivo',false],['silenceSeconds','Duración del silencio (s)',3]],
        'Costes y tiempos':[['energyCost','Coste de energía'],['cooldown','Tiempo de recarga (s)'],['castTime','Tiempo de lanzamiento (s)']],
        'Comportamiento':[['range','Alcance (m)',12,.1],['skillRadius','Radio del área libre (m)'],['targetLimit','Máximo de objetivos (0 = todos)'],
            ['dashDistance','Distancia de desplazamiento (m)',6,.5],['dashSpeed','Velocidad de desplazamiento',1,.01],
            ['aimAngle','Ángulo del cono (°)',60,0,360]],
        'Efectos y sonidos':[['speed','Velocidad del proyectil (m/s)',12,.1],['opacity','Visibilidad de resistencia (%)',60,0,100],
            ['bodySeconds','Duración del efecto corporal (s, 0 = automática)'],
            ['meleeAnimation','Animación melee',false]]
    };
    const fields=Object.values(groups).flat(), toggles=['stay','cleanse','interrupt','travel','approach'];
    // Firebase no admite Infinity. -1 se reserva para efectos sin vencimiento.
    const unlimited=-1;
    const hasDuration=key=>key.endsWith('Seconds') && key!=='bodySeconds';
    const modes={self:'A mí mismo',target:'Al objetivo',free:'Objetivo libre',party:'Grupo'};
    function travelTime(d,distance){
        const charge=d.targetMode==='target' && d.travel;
        if(d.projectileFx==='none' && !charge) return 0;
        return distance*1000/d.speed;
    }
    function previewTravel(){
        const d=read();
        byId('skill-approach').parentElement.hidden=d.targetMode!=='target';
        d.projectileFx=byId('skill-fx').querySelector('[name="projectileFx"]')?.value;
        const panel=byId('travel-preview'),slider=byId('travel-distance');
        panel.hidden=!['target','free'].includes(d.targetMode) || !travelTime(d,d.range);
        if(panel.hidden) return;
        slider.max=d.range;
        const distance=slider.valueAsNumber;
        const seconds=m=>Number((travelTime(d,m)/1000).toFixed(3)).toLocaleString('es-AR');
        byId('travel-estimate').textContent=distance+' m → '+seconds(distance)+' s · A '+d.range+' m → '+seconds(d.range)+' s';
    }
    function build(){
        const root=byId('skill-sections');
        root.replaceChildren();
        for(const [title,rows] of Object.entries(groups)){
            const section=document.createElement('details');
            section.className='item-acc';
            section.innerHTML='<summary>'+title.toUpperCase()+'</summary><div class="skill-grid"></div>';
            const grid=section.lastElementChild;
            const grouped=rows.some(([key])=>hasDuration(key));
            let card=grid;
            for(const [key,label,value=0,min=0,max] of rows){
                const input=document.createElement('input'),wrap=document.createElement('label');
                input.type=value===false?'checkbox':'number';
                input.id='param-'+key;
                if(min!==null) input.min=min;
                if(max!=null) input.max=max;
                input.step='any';
                let caption=label;
                if(grouped){
                    if(hasDuration(key)) caption='Duración (s)';
                    else if(key.endsWith('Tick')) caption='Intervalo (s)';
                    else{
                        card=document.createElement('div');
                        card.className='skill-effect';
                        card.setAttribute('role','group');
                        card.setAttribute('aria-label',label);
                        const heading=document.createElement('strong');
                        heading.textContent=label;
                        card.append(heading);
                        grid.append(card);
                        caption=value===false?'Activar':key.endsWith('Dot')||key==='regen'||key==='energyRegen'?'Cantidad por pulso':'Cantidad';
                        if(key==='heal') card.classList.add('instant-heal');
                    }
                }
                wrap.append(caption,input);
                if(hasDuration(key)){
                    const group=document.createElement('div'),option=document.createElement('label');
                    const check=document.createElement('input');
                    check.type='checkbox';
                    check.id='forever-'+key;
                    check.setAttribute('aria-label',label+' sin límite');
                    check.onchange=()=>{input.disabled=check.checked;};
                    option.append(check,'Sin límite');
                    group.className='duration-field';
                    group.append(wrap,option);
                    card.append(group);
                }else card.append(wrap);
            }
            root.append(section);
        }
        const fx=document.createElement('div');
        fx.id='skill-fx';fx.className='visual-fields';
        const preview=document.createElement('div');
        preview.id='travel-preview';
        preview.innerHTML='<label>Distancia de prueba <input id="travel-distance" type="range" min="0" step="0.1" value="6"></label><br><output id="travel-estimate"></output><br><small>Desde el lanzamiento hasta el impacto. Menos velocidad demora más el golpe.</small>';
        root.lastElementChild.append(preview,fx);
        for(const el of [root,byId('skill-mode'),byId('skill-travel')]) el.oninput=previewTravel;
        load();
    }
    function load(d={}){
        if(d.passive && !d.automatic){
            const key={healthRegen:'regen',energyRegen:'energyRegen',physicalDefense:'physicalResist',
                magicDefense:'magicResist',moveSpeed:'moveSpeed',castSpeed:'castSpeed'}[d.passiveStat];
            // Las pasivas antiguas podían guardar campos de ataque ocultos.
            d={targetMode:'self',...(key?{[key]:d.passiveValue}:{})};
        }
        byId('skill-mode').value=modes[d.targetMode]?d.targetMode:d.buff?'self':d.targetMode==='circle'||d.dash?'free':'target';
        for(const key of toggles) byId('skill-'+key).checked=!!d[key] || key==='travel' && !!(d.dash||d.targetMode==='charge');
        const type=d.damageType==='magic'?'magic':'physical';
        const legacy={[type+'Hit']:d.damage,[type+'Dot']:d.poison,physicalResist:(+d.defense||0)+(+d.resistance||0),magicResist:d.resistance};
        for(const [key,,value=0] of fields){
            const input=byId('param-'+key);
            if(hasDuration(key)){
                const check=byId('forever-'+key);
                input.disabled=check.checked=d[key]===unlimited;
                input.value=check.checked?value:(d[key]??(d.duration||value));
            }else if(key==='meleeAnimation') input.checked=d.meleeAnimation ?? (!!d.punch || d.projectileFx==='none');
            else if(value===false) input.checked=!!d[key];
            else input.value=d[key]??legacy[key]??(key.endsWith('Seconds')&&d.duration||value);
        }
        previewTravel();
    }
    function read(){
        const d={skillVersion:2,targetMode:byId('skill-mode').value,buff:false,punch:false,dash:false,
            defense:null,resistance:null,shield:null,poison:null,duration:null,stun:null,damageType:null};
        for(const key of toggles) d[key]=byId('skill-'+key).checked;
        for(const [key,,value=0,min=0,max=Infinity] of fields){
            const input=byId('param-'+key);
            if(hasDuration(key) && byId('forever-'+key).checked){
                d[key]=unlimited;
                continue;
            }
            const number=Number.isFinite(input.valueAsNumber)?input.valueAsNumber:value;
            d[key]=value===false?input.checked:Math.min(max,Math.max(min??-Infinity,number));
        }
        d.targetLimit=Math.floor(d.targetLimit);
        d.spreadCount=Math.floor(d.spreadCount);
        d.damage=d.physicalHit+d.magicHit;
        return d;
    }
    function describe(d){
        const lines=[d.name,modes[d.targetMode]];
        if(d.automatic) lines.push('Activar · '+Dungeon.passiveConditions[d.passiveCondition],
            'Desactivar · '+Dungeon.passiveStops[d.passiveStop||'natural']);
        if(d.targetMode==='target' && d.approach) lines.push('Se acerca hasta estar en rango.');
        if(d.targetMode==='target' && hostile(d) && benefits.some(key=>d[key]>0))
            lines.push('Los beneficios se aplican a vos al impactar.');
        for(const [key,label] of fields){
            if(!d[key] || /Seconds$|Tick$/.test(key)) continue;
            if(['speed','opacity','aimAngle'].includes(key) || key.startsWith('dash')&&!d.travel ||
               key.startsWith('spread')&&!d.spreadCount || key==='skillRadius'&&d.targetMode!=='free') continue;
            const interval=d[key+'Tick'], duration=d[key+'Seconds'];
            lines.push(label+(d[key]===true?'':' '+d[key])+(interval?' cada '+interval+' s':'')+(duration===unlimited?' · Sin límite':duration?' durante '+duration+' s':''));
        }
        if(d.cleanse) lines.push('Elimina aturdimiento, silencio e interrupción.');
        if(d.interrupt) lines.push('Interrumpe el lanzamiento del objetivo');
        return lines.join('\n');
    }
    const benefits=['heal','shield','physicalResist','magicResist','regen','energyRegen','moveSpeed','castSpeed'];
    const hostile=d=>d.damage>0 || d.physicalHit>0 || d.magicHit>0 || d.physicalDot>0 || d.magicDot>0 || d.interrupt || d.silence ||
        ['physicalResist','magicResist','regen','energyRegen','moveSpeed','castSpeed'].some(k=>d[k]<0);
    const stunned=id=>getActiveEffectsFor(id,'enemy').some(e=>e.stun>0 && serverNow()<Number(e.startedAt)+Number(e.stun));
    const silenced=(id,type='player')=>getActiveEffectsFor(id,type).some(e=>e.silence);
    function candidates(attack){
        const arena=globalThis.arenaMode;
        return Object.values(attack&&!arena?enemies:players).filter(p=>p.health>0 && (!sight||sight.visible(p)) &&
            (attack? !arena||arena.canHit(p.id):!arena?.rival(p.id)));
    }
    function castSpeed(id){
        return getActiveEffectsFor(id,'enemy').reduce((sum,e)=>sum+(Number(e.castSpeed)||0),0);
    }
    function coneTarget(d,dir){
        const me=players[myId];
        const pool=candidates(hostile(d)).filter(p=>p.id!==myId &&
            isTargetInCone(p,me,dir,d.range,AIM_ANGLE,players[p.id]?'player':'enemy',p.id));
        const p=Dungeon.nearby(pool,me,d.range,1)[0];
        return p?{id:p.id,type:players[p.id]?'player':'enemy'}:null;
    }
    // Una activación por entrada en la condición. No reescribir efectos cada cuadro.
    const triggered=new Map();
    function equipped(d,me){
        return d.passive && d.automatic && Dungeon.spellUnlocked(d,me) &&
            Object.keys(me.activePassives||{}).filter(id=>me.activePassives[id]).slice(0,3).includes(d.id);
    }
    function automaticPlan(d,me){
        const attack=hostile(d),plan={automatic:true,attack};
        if(d.targetMode==='self' || d.targetMode==='party') return plan;
        const pool=candidates(attack).filter(p=>p.id!==myId);
        const selected=attack && !globalThis.arenaMode ? selectedEnemyId : selectedPlayerId;
        const follow=d.approach && d.targetMode==='target';
        const nearby=Dungeon.nearby(pool,me,follow?Infinity:d.range,0);
        const target=nearby.find(p=>p.id===selected) || nearby[0];
        if(d.targetMode==='free'){
            const center=target || (!attack && me);
            if(!center) return;
            plan.point={x:center.x,z:center.z};
        }else{
            if(!target) return;
            plan.id=target.id;
        }
        return plan;
    }
    // Cada ciclo conserva su identidad incluso si la condición de inicio ya cambió.
    const cycles=new Map();
    function stopPassive(id){
        const cycle=cycles.get(id);
        if(cycle) cycle.cancelled=true;
        cycles.delete(id);
        triggered.delete(id);
        if(approach?.plan.automatic && approach.skillId===id) cancelApproach();
        if(casting?.plan?.automatic && casting.skillId===id) interruptCast();
        if(typeof effects==='undefined') return;
        for(const e of Object.values(effects)){
            if(e.ownerId!==myId || e.passiveId!==id) continue;
            // No borrar un modificador que otra habilidad haya reemplazado.
            db.ref('runtime/effects/'+e.id).transaction(current=>
                current?.ownerId===e.ownerId && current.passiveId===id && current.startedAt===e.startedAt ? null : undefined);
        }
    }
    function alliesFor(d){
        const arena=globalThis.arenaMode;
        return arena && d.passiveCondition==='ally' ? Object.values(players).filter(p=>!arena.rival(p.id)):players;
    }
    function resumePassives(){
        // Al reconectar, recuperar el origen de los efectos que siguen en la sala.
        for(const e of Object.values(effects)){
            if(e.ownerId!==myId || !e.passiveId || cycles.has(e.passiveId) || e.expiresAt<=serverNow()) continue;
            cycles.set(e.passiveId,{cancelled:false});
        }
    }
    function updatePassives(me,definitions,active,now){
        const arena=globalThis.arenaMode;
        if(me.health<=0 || (arena && arena.stage!=='fight')){
            for(const id of cycles.keys()) stopPassive(id);
            triggered.clear();
            return;
        }
        const ready=[],selected=me.activePassives?definitions.filter(d=>equipped(d,me) &&
            !(globalThis.Expedition?.outside && (d.heal>0 || d.regen>0))):[];
        for(const id of cycles.keys()) if(!selected.some(d=>d.id===id)) stopPassive(id);
        for(const d of selected){
            const allies=alliesFor(d);
            if(Dungeon.passiveStopped(d,me,allies,now)){
                if(cycles.has(d.id)) stopPassive(d.id);
                continue;
            }
            const eligible=Dungeon.passiveReady(d,me,allies,now);
            const latched=cycles.has(d.id) && d.passiveStop && d.passiveStop!=='natural';
            if(eligible) ready.push(d);
            else if(!latched) triggered.delete(d.id);
            if(eligible || latched) active.push({id:d.id,name:d.name,key:'automatic',value:0});
        }
        if(!ready.length || casting || approach || aimingSlot!==null || me.rush || me.stunnedUntil>now || silenced(myId)) return;
        for(const d of ready){
            if(now<(triggered.get(d.id)||0) || isSkillOnCooldown(d) || (d.energyCost && !(me.energy>=d.energyCost))) continue;
            const plan=automaticPlan(d,me);
            if(!plan) continue;
            if(!cycles.has(d.id)) cycles.set(d.id,{cancelled:false});
            plan.cycle=cycles.get(d.id);
            // Una orden interrumpida tampoco debe reintentarse en el siguiente cuadro.
            triggered.set(d.id,d.passiveCondition==='always' && d.cooldown>0 ? now+d.cooldown*1000 : Infinity);
            if(plan.id && d.approach){
                const target=(plan.attack&&!arena?enemies:players)[plan.id];
                if(distanceXZ(me,target)>d.range){
                    setMoveTarget(target);
                    if(moveTarget) approach={destination:moveTarget,skillId:d.id,plan};
                    return;
                }
            }
            if(d.stay && moveTarget) stopMovement();
            launch(d,plan);
            return;
        }
    }
    // La orden pertenece a este destino. Otro clic o una frenada la reemplazan.
    let approach=null;
    function cancelApproach(){
        if(!approach) return false;
        const moving=approach.destination===moveTarget;
        approach=null;
        if(moving) stopMovement();
        return moving;
    }
    function updateApproach(){
        if(!approach) return;
        const {destination,skillId,plan}=approach;
        if(destination!==moveTarget){approach=null;return;}
        const me=players[myId],d=items[skillId],now=serverNow();
        const target=(plan.attack&&!globalThis.arenaMode?enemies:players)[plan.id];
        if(!me || me.health<=0 || me.stunnedUntil>now || casting || !d?.approach ||
            (plan.automatic ? !equipped(d,me) : d.ownerId!==myId) || d.targetMode!=='target' || hostile(d)!==plan.attack ||
            !target || target.health<=0 || (sight && !sight.visible(target)) ||
            (globalThis.arenaMode && (arenaMode.stage!=='fight' ||
                (plan.attack ? !arenaMode.canHit(plan.id) : arenaMode.rival(plan.id))))) return cancelApproach();
        if(distanceXZ(me,target)>d.range){
            destination.x=target.x;
            destination.z=target.z;
            return;
        }
        cancelApproach();
        if(isSkillOnCooldown(d) || silenced(myId) ||
            (!plan.automatic && (d.skillRole || d.id.startsWith('spell_')) && !canUseSpell(d,me)) ||
            (d.energyCost && !energyAvailable(d.energyCost,null,null,false))) return;
        launch(d,plan);
    }
    function cast(d){
        const me=players[myId], attack=hostile(d);
        const plan={attack};
        if(d.targetMode==='free'){
            plan.point=areaPoint(d);
            if(!plan.point) return;
        }else if(d.targetMode==='target'){
            const pool=candidates(attack), dir=getAimDirection();
            const preferred=attack&&!globalThis.arenaMode?(pressedEnemyId||selectedEnemyId):
                (d.approach && pressedEnemyId || selectedPlayerId);
            if(d.approach && preferred){
                const target=pool.find(p=>p.id===preferred);
                if(!target) return showToast('Objetivo no disponible.');
                if(distanceXZ(me,target)>d.range){
                    setMoveTarget(target);
                    if(moveTarget){
                        approach={destination:moveTarget,skillId:d.id,plan:{attack,id:target.id}};
                        showToast('Fuera de rango. Acercándose…','info');
                    }
                    return;
                }
            }
            const picked=pool.find(p=>p.id===preferred && distanceXZ(me,p)<=d.range) ||
                Dungeon.nearby(pool.filter(p=>p.id!==myId && dir && isTargetInCone(p,me,dir,d.range,AIM_ANGLE,players[p.id]?'player':'enemy',p.id)),me,d.range,1)[0];
            if(!picked) return showToast('Elegí un objetivo en alcance.');
            plan.id=picked.id;
        }
        launch(d,plan);
    }
    function usesMelee(d,me){
        return d.meleeAnimation ?? (d.projectileFx==='none' && !me.character?.cannon && !me.character?.staff);
    }
    function launch(d,plan){
        const me=players[myId],now=serverNow();
        const ms=d.castTime*1000*(1-getCastSpeedBonus()/100);
        const charge=d.chargeSound==='auto' ? ((!ms || d.chargeSoundSeconds>0) && chargePreview[d.chargeFx]) : d.chargeSound;
        if(charge && charge!=='none') globalThis.gameAudio?.castSound(charge,me.x,me.z,d.chargeSoundSeconds,d.chargeSoundVolume);
        if(!ms) return fire(d,plan);
        casting={skillId:d.id,plan,ranged:!!plan.attack && !['self','party'].includes(d.targetMode) && !usesMelee(d,me),name:d.name,startsAt:now,endsAt:now+ms};
        showCastBar(d.name);
    }
    function attackGesture(me,point,melee){
        if(me.health<=0) return;
        if(distanceXZ(me,point)>.001) me.skillFacing=Math.atan2(me.z-point.z,point.x-me.x);
        if(melee){
            me.rangedAt=0;
            me.aimHoldUntil=0;
            globalThis.startPunchGesture?.(.4,true);
            return;
        }
        me.aimYaw=me.skillFacing ?? me.aimYaw;
        me.rangedAt=serverNow();
        me.aimHoldUntil=0;
    }
    function fire(d,plan){
        const me=players[myId], arena=globalThis.arenaMode;
        if(plan.automatic && me && (plan.cycle?.cancelled || Dungeon.passiveStopped(d,me,alliesFor(d),serverNow()))) return;
        if(!me || me.health<=0 || arena && arena.stage!=='fight') return;
        const attack=plan.attack && !['self','party'].includes(d.targetMode);
        const point=plan.point || (plan.id?candidates(attack).find(p=>p.id===plan.id):me);
        if(!point || distanceXZ(me,point)>d.range+.001) return showToast('Objetivo fuera de alcance.');
        if(d.energyCost && !energyAvailable(d.energyCost)) return;
        cooldowns[d.id]=serverNow()+d.cooldown*1000;
        db.ref('players/'+myId+'/cooldowns/'+d.id).set(cooldowns[d.id]);
        const distance=distanceXZ(me,point), launched=serverNow();
        if(d.travel && distance>.5 && getMoveSpeedFor(myId)>0)
            startDash({x:(point.x-me.x)/distance,z:(point.z-me.z)/distance},Math.min(distance,d.dashDistance),d.dashSpeed,d.projectileSound,d.projectileSoundVolume);
        const travelMs=travelTime(d,distance);
        const projectile=d.projectileFx!=='none';
        const melee=usesMelee(d,me);
        if(attack && (projectile || !melee)) attackGesture(me,point,melee);
        sendSkillVisual({...d,travelMs,ranged:attack && !melee},point);
        function impact(){
            if(plan.automatic && (plan.cycle?.cancelled || Dungeon.passiveStopped(d,me,alliesFor(d),serverNow()))) return;
            if(players[myId]!==me || arena && arena.stage!=='fight') return;
            const pool=candidates(attack);
            let primary;
            if(plan.point) primary=Dungeon.nearby(pool,point,d.skillRadius||.8,d.skillRadius?d.targetLimit:1);
            else if(plan.id) primary=pool.filter(p=>p.id===plan.id);
            else if(d.targetMode==='party') primary=Dungeon.nearby(pool,me,d.range,d.targetLimit);
            else primary=[me];
            if(!primary.length) return;
            let outgoing=d;
            if(attack && d.targetMode==='target'){
                const target=primary[0];
                if(target.revivedAt>launched || arena && target.protectedUntil>serverNow()) return;
                const personal={id:d.id,automatic:d.automatic,impactSound:d.impactSound,impactSoundVolume:d.impactSoundVolume,opacity:d.opacity,
                    wardSound:d.wardSound,wardSoundSeconds:d.wardSoundSeconds,wardSoundVolume:d.wardSoundVolume};
                outgoing={...d};
                for(const key of benefits){
                    if(!(d[key]>0)) continue;
                    personal[key]=d[key];
                    personal[key+'Seconds']=d[key+'Seconds'];
                    personal[key+'Tick']=d[key+'Tick'];
                    outgoing[key]=0;
                }
                if(me.health>0) apply(personal,me,1,launched);
            }
            if(attack && !projectile && melee) attackGesture(me,primary[0],melee);
            for(const p of primary) apply(outgoing,p,1,launched);
            // Solo el primer impacto origina contagios, con un único cupo por lanzamiento.
            if(d.spreadCount && d.spreadLoss<100){
                const extra=Dungeon.nearby(pool.filter(p=>!primary.includes(p)),primary[0],d.spreadRange,d.spreadCount);
                for(const p of extra) apply(outgoing,p,1-d.spreadLoss/100,launched);
            }
        }
        if(travelMs) setTimeout(impact,travelMs);
        else impact();
    }
    function hit(p,type,amount,{crit=false,count=1,silent=false,impactSoundVolume=100}={}){
        if(!(amount>0)) return;
        const n=mitigateDamage(amount,p.id,type)*count;
        if(n<=0) return;
        const meta={damageType:type,crit,silent,impactSoundVolume};
        if(enemies[p.id]) return damageEnemyById(p.id,n,myId,meta);
        if(p.id!==myId && !globalThis.arenaMode?.canHit(p.id)) return;
        db.ref('players/'+p.id).transaction(cur=>cur && shieldChange(cur,serverNow(),n,'',0,0,{attacker:players[myId],type,attack:crit?'Crítico':'Habilidad'}));
        publishDamageNumber(p.x,(p.y||0)+.4,p.z,n,type==='magic'?'#c59cff':'#ff6666',meta);
    }
    function restore(p,n,silent,impactSoundVolume){
        if(!n) return;
        const path=(players[p.id]?'players/':'enemies/')+p.id+'/health';
        const limit=p.maxHealth||npcDefs[p.defId]?.health||p.health;
        let delta;
        db.ref(path).transaction(h=>{
            if(!(h>0) || (n>0 && h>=limit)) return;
            delta=n>0 ? Math.min(n,limit-h) : Math.max(1-h,n);
            if(delta) return h+delta;
        },undefined,false).then(result=>{
            if(result?.committed) publishDamageNumber(p.x,(p.y||0)+.4,p.z,delta>0?'+'+delta:delta,delta>0?'#7dffb0':'#ff6666',{heal:delta>0,silent,impactSoundVolume});
        }).catch(error=>console.warn('No se confirmó el cambio de vida de la habilidad',error));
    }
    function apply(d,p,factor,launched){
        const now=serverNow(), targetType=players[p.id]?'player':'enemy';
        if(p.health<=0 || p.revivedAt>launched || globalThis.arenaMode?.rival(p.id) && (!arenaMode.canHit(p.id)||p.protectedUntil>now)) return;
        const impactSoundVolume=d.impactSoundVolume??100;
        const silent=d.impactSound==='none' || impactSoundVolume===0;
        for(const type of ['physical','magic']){
            if(!d[type+'Hit']) continue;
            const roll=rollPlayerDamage(myId,d[type+'Hit'],type);
            hit(p,type,roll.amount*factor,{crit:roll.crit,silent,impactSoundVolume});
        }
        if(d.shield>0 && targetType==='player'){
            // Una sola transacción para proteger y curar incluso con la vida al máximo.
            const key=effectKey(myId,d.id,'shield');
            let gain=0;
            db.ref('players/'+p.id).transaction(cur=>{
                if(!(cur?.health>0) || cur.revivedAt>launched) return;
                const next=shieldChange(cur,now,0,key,d.shield*factor,d.shieldSeconds===unlimited?0:d.shieldSeconds);
                gain=Math.min((d.heal||0)*factor,Math.max(0,(p.maxHealth||cur.health)-cur.health));
                next.health+=gain;
                return next;
            },undefined,false).then(result=>{
                if(result?.committed && gain) publishDamageNumber(p.x,(p.y||0)+.4,p.z,'+'+gain,'#7dffb0',{heal:true,silent,impactSoundVolume});
            }).catch(error=>console.warn('No se confirmó el escudo',error));
        }else restore(p,d.heal*factor,silent,impactSoundVolume);
        const patch={};
        if(d.cleanse && targetType==='player'){
            for(const [id,ef] of Object.entries(effects||{})){
                if(ef.targetId===p.id && (ef.targetType||'player')==='player' && (ef.stun || ef.silence || ef.interrupt)){
                    patch[id]=null;
                }
            }
            if(p.id===myId) p.stunnedUntil=0;
            globalThis.clearInterruption?.(p.id);
        }
        function effect(key,value,seconds,interval=0){
            if(!value || !seconds) return;
            const id=effectKey(targetType,p.id,key,...(interval?[myId,d.id]:[]));
            patch[id]={id,...(d.automatic?{passiveId:d.id}:{}),silent,impactSoundVolume,ownerId:myId,targetType,targetId:p.id,startedAt:now,
                unlimited:seconds===unlimited,expiresAt:seconds===unlimited?Number.MAX_SAFE_INTEGER:now+seconds*1000,
                [key]:value,interval,param:key,opacity:d.opacity??60};
        }
        for(const key of ['physicalDot','magicDot','regen','energyRegen','physicalResist','magicResist','moveSpeed','castSpeed','silence']){
            if(key==='energyRegen' && targetType==='enemy') continue;
            const seconds=d[key+'Seconds'];
            const duration=key==='silence' && seconds!==unlimited ? seconds*factor : seconds;
            effect(key,key==='silence'?!!d[key]:d[key]*factor,duration,d[key+'Tick']);
        }
        if(d.interrupt && p.id!==myId){
            if(targetType==='enemy' && p.cast){
                globalThis.markInterruption?.(p.id,1);
                const start=p.cast.start;
                db.ref('enemies/'+p.id+'/cast').transaction(c=>c?.start===start?null:undefined);
            }else if(targetType==='player') effect('interrupt',true,1);
        }
        if(p.expedition) Object.assign(effects,patch);
        else if(Object.keys(patch).length) db.ref('runtime/effects').update(patch);
        if(d.wardSound!=='none' && (d.physicalResist>0 || d.magicResist>0)){
            const style=d.physicalResist>0?(d.magicResist>0?'wardBoth':'wardPhysical'):'wardMagic';
            globalThis.gameAudio?.spell(d.wardSound==='auto'?style:d.wardSound,p.x,p.z,d.wardSoundSeconds,d.wardSoundVolume);
        }
    }
    const pulses=new Map();
    function tick(){
        const now=serverNow();
        for(const id of pulses.keys()) if(!effects[id]) pulses.delete(id);
        for(const e of Object.values(effects)){
            if(!e.param || !(e.interval>0) || (e.param==='energyRegen'?e.targetId:e.ownerId)!==myId) continue;
            const count=Math.floor((Math.min(now,e.expiresAt)-e.startedAt)/Math.round(1000*e.interval));
            const last=pulses.get(e.id);
            // No recuperar horas de pulsos acumulados al volver a una sala.
            const pending=count-(last?.start===e.startedAt?last.count:0);
            const due=e.unlimited ? Math.min(1,pending) : pending;
            if(due<=0) continue;
            pulses.set(e.id,{start:e.startedAt,count});
            const p=(e.targetType==='enemy'?enemies:players)[e.targetId];
            if(!p || p.health<=0 || p.revivedAt>e.startedAt || globalThis.arenaMode && arenaMode.stage!=='fight') continue;
            if(globalThis.arenaMode?.rival(p.id) && (!arenaMode.canHit(p.id) || p.protectedUntil>now)) continue;
            const amount=e[e.param]*due;
            if(e.param==='energyRegen') changeEnergy(state=>{
                if(!state) return;
                const pool=state.character;
                pool.value=Math.max(0,Math.min(pool.max,pool.value+amount));
                return state;
            });
            else if(e.param==='regen'){
                if(!(e.passiveId && p.id===myId && amount>0 && globalThis.Expedition?.outside))
                    restore(p,amount,e.silent,e.impactSoundVolume);
            }
            else {
                const type=e.param==='magicDot'?'magic':'physical';
                hit(p,type,e[e.param],{count:due,silent:e.silent,impactSoundVolume:e.impactSoundVolume});
            }
        }
    }
    const spheres=new Map();
    function createWard(){
        const material=new THREE.ShaderMaterial({
            transparent:true,depthWrite:false,
            uniforms:{tint:{value:new THREE.Color()},strength:{value:0},flash:{value:0}},
            vertexShader:`
                varying vec3 viewNormal, toEye;
                void main(){
                    vec4 pos=modelViewMatrix*vec4(position,1.0);
                    viewNormal=normalMatrix*normal;
                    toEye=-pos.xyz;
                    gl_Position=projectionMatrix*pos;
                }`,
            fragmentShader:`
                uniform vec3 tint;
                uniform float strength, flash;
                varying vec3 viewNormal, toEye;
                void main(){
                    vec3 n=normalize(viewNormal);
                    float edge=1.0-clamp(dot(n,normalize(toEye)),0.0,1.0);
                    float rim=edge*edge;
                    float light=dot(n,normalize(vec3(-0.5,0.75,0.45)));
                    float gleam=pow(max(light,0.0),24.0);
                    vec3 color=tint*(0.72+0.48*light+rim);
                    color=mix(color,vec3(1.0),min(1.0,0.5*rim+0.8*gleam+0.55*flash));
                    float alpha=strength*(0.25+0.65*edge+2.6*rim+1.6*gleam+1.8*flash);
                    gl_FragColor=vec4(color,min(0.95,alpha));
                    #include <encodings_fragment>
                }`
        });
        return new THREE.Mesh(new THREE.SphereGeometry(.725,32,24),material);
    }
    const activeWards=new Map();
    function wards(){
        const now=serverNow(), active=activeWards;
        active.clear();
        for(const id in effects){
            const e=effects[id];
            if(!(e.physicalResist>0||e.magicResist>0) || !e.opacity || e.expiresAt<=now) continue;
            const p=(e.targetType==='player'?players:enemies)[e.targetId];
            if(!p || p.health<=0 || sight && !sight.visible(p)) continue;
            const w=active.get(p.id)||{p,alpha:0,start:0};
            w.start=Math.max(w.start,Number(e.startedAt)||0);
            w[e.param]=true;
            w.alpha=Math.max(w.alpha,e.opacity/100*Math.min(.85,.14+Math.sqrt(e[e.param])*.07));
            active.set(p.id,w);
        }
        for(const [id,mesh] of spheres) if(!active.has(id)){
            disposeVisual(mesh);
            spheres.delete(id);
        }
        for(const [id,w] of active){
            let mesh=spheres.get(id);
            if(!mesh){
                mesh=createWard();
                scene.add(mesh);
                spheres.set(id,mesh);
            }
            mesh.userData.desert=!!globalThis.Expedition?.outside;
            const uniforms=mesh.material.uniforms;
            uniforms.tint.value.setHex(w.magicResist?(w.physicalResist?0xffffff:0x369bff):0xff852b);
            uniforms.strength.value=w.alpha;
            uniforms.flash.value=Math.max(0,1-Math.max(0,now-w.start)/550)**2;
            mesh.position.set(w.p.x,(w.p.y||0)+1,w.p.z);
        }
    }
    return {build,load,read,describe,cast,fire,equipped,resumePassives,updatePassives,updateApproach,cancelApproach,stunned,silenced,coneTarget,castSpeed,tick,wards,hostile};
})();
