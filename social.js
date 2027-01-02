// El chat pertenece a la sala. Las visitas pertenecen al refugio de cada personaje.
const Visitors=(()=>{
    const people=[
        ['Vega','Cosmos','Suministros',['Acabo de aterrizar. ¿Te queda agua?','Las nubes de polvo se ven hasta desde órbita.']],
        ['Bruno','Bastion','Armaduras',['Traje equipo de tu talla.','Este maletín pesa más que yo.']],
        ['Tano','Cobre','Armas',['Con un poco de mena arreglo casi cualquier cosa.','¡Qué bien vendría un taller por aquí!']],
        ['Alba','Junco','Cultivos',['Las plantas también necesitan descansar.','Tengo semillas que sobrevivieron a la tormenta.']],
        ['Luz','Eclipse','Compras',['Busco repuestos para el viaje.','¿Te sobran piezas? Pago en créditos.']]
    ];
    // Se conservan los tres primeros ascensos. Después cada nivel cuesta tres puntos más.
    const threshold=r=>3*r+(r>3?3*(r-3)*(r-2)/2:0);
    function rank(points){
        let r=0;
        while(points>=threshold(r+1)) r++;
        return r;
    }
    const routes=[
        [['Reserva de oxígeno','agua','filtro'],['Baliza de emergencia','celda','lente'],['Botiquín orbital','brote','valvula'],['Cisternas de reserva','agua','placa'],['Balizas de rescate','lente','bobina']],
        [['Blindaje de prueba','mena','placa'],['Visor nocturno','lente','chip'],['Arnés reforzado','resina','fibra'],['Sellos del casco','filtro','resina'],['Guanteletes asistidos','servo','mena']],
        [['Generador averiado','mena','bobina'],['Grúa del taller','servo','placa'],['Red de emergencia','chip','celda'],['Mira de precisión','lente','placa'],['Banco de calibración','nucleo','chip']],
        [['Riego por goteo','agua','resina'],['Semillero','brote','agua'],['Invernadero sellado','resina','brote'],['Bomba de riego','valvula','celda'],['Cultivo hidropónico','agua','fibra']],
        [['Radio de campaña','bobina','chip'],['Mapa de las dunas','fibra','lente'],['Motor de regreso','nucleo','servo'],['Refugio de campaña','fibra','placa'],['Purificador portátil','filtro','brote']]
    ];
    function mission(index,done,level,points,defs,offset=0){
        const route=routes[index], [title,a,b]=route[(done+offset)%route.length];
        const difficulty=rank(points)+Math.floor(done/3)+Math.floor((level-1)/5);
        const need=[a,b].map((part,i)=>({
            id:'astra-'+part,qty:Math.min(40,(i?1:2)+Math.floor(difficulty/(i?3:2))+
                (['agua','brote','resina','mena'].includes(part)?2:0))
        }));
        const task={title,need,xp:level*(35+Math.min(35,difficulty*2)),credits:25+5*difficulty+level*3};
        if(index===2){
            const pool=Object.values(defs).filter(d=>d.armorPart==='arma' && d.id.startsWith('astra-arma-') && d.levelReq<=level);
            if(pool.length) task.armor=pool[done%pool.length].id;
        }else if((done+1)%3===0 || index===1){
            const pool=Object.values(defs).filter(d=>!d.expeditionOnly && d.creatorId==='system' &&
                ['cabeza','torso','hombros','brazos','piernas','pies'].includes(d.armorPart) &&
                d.levelReq<=level && d.levelReq>=Math.max(1,level-4)).sort((a,b)=>a.id.localeCompare(b.id));
            if(pool.length) task.armor=pool[(done+index*7)%pool.length].id;
        }
        return task;
    }
    function offers(index,level,defs,astra,random=Math.random,points=0){
        const r=rank(points),bonus=Math.min(3,r);
        const extra=Math.max(0,r-2);
        const amount=Math.min(20,extra);
        const tier=Math.min(5,Math.max(0,Math.floor((level-1)/5)));
        const choose=list=>list[Math.floor(random()*list.length)];
        const [aloe,water,ore,resin]=astra.harvests;
        const med=Math.min(3,1+Math.floor((level-1)/10));
        if(index===0) return [
            {give:'astra-energia-'+med,cost:20*med},{give:'astra-med-'+med,cost:25*med},
            {give:water,cost:5},{give:aloe,cost:6},{give:resin,cost:8}
        ].slice(0,2+bonus);
        if(index===2){
            const pool=astra.weapons.filter(id=>defs[id] && defs[id].levelReq<=level);
            return pool.reverse().slice(0,3+bonus).map(give=>{
                const i=astra.weapons.indexOf(give);
                return {take:astra.relics[i],qty:(i>=5?4:2)+Math.min(6,extra),give};
            });
        }
        if(index===3) return [water,aloe,resin].map((take,i)=>({take,qty:2+amount,cost:-Math.round(([5,6,8][i]+bonus+Math.min(extra,10))*(2+amount)/2)}));
        if(index===4) return Array.from({length:3+bonus},(_,i)=>({take:astra.parts[(tier+i)%astra.parts.length],qty:1+amount,cost:-(3+i+Math.min(extra,10))*(1+amount)}));
        const pool=Object.values(defs).filter(d=>!d.expeditionOnly && d.armorPart && !['arma','holo'].includes(d.armorPart) &&
            (d.levelReq||1)<=level && (d.levelReq||1)>=Math.max(1,level-4));
        const cap=[200,500,900,1400,2000,2700][tier];
        const result=[];
        while(pool.length && result.length<4+bonus){
            const d=choose(pool);
            pool.splice(pool.indexOf(d),1);
            result.push({give:d.id,cost:Math.round(cap*(.65+.35*random()))});
        }
        return result;
    }
    function schedule(now,index,random=Math.random){
        return {index,at:now+600000+Math.floor(random()*301)*1000};
    }
    const stay=300000,gap=120000;
    function spread(plans,now){
        let next=now;
        for(const plan of [...plans].sort((a,b)=>a.at-b.at)){
            if(plan.until) continue;
            plan.at=Math.max(plan.at,next);
            next=plan.at+gap;
        }
    }
    function schedules(now,saved){
        const plans=people.map((_,index)=>{
            const p=saved?.[index];
            if(p?.index!==index || !Number.isFinite(p.at) || p.until<=now) return schedule(now,index);
            return {index,at:p.at,level:p.level,until:p.until,sold:Array.isArray(p.sold)?p.sold:[]};
        });
        spread(plans,now);
        return plans;
    }
    function stock(plan,level,defs,astra,points=0){
        // La misma visita conserva el surtido sin leer precios del almacenamiento local.
        let seed=(plan.at+plan.index*997)|0;
        return offers(plan.index,level,defs,astra,()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296,points);
    }
    return {people,rank,threshold,mission,routes,offers,schedule,schedules,stock,spread,stay,gap};
})();
if(typeof document!=='undefined') (()=>{
    const make=(tag,cls,parent=document.body)=>{
        const el=document.createElement(tag);el.className=cls;parent.append(el);return el;
    };
    const input=make('input','room-chat'),clock=make('div','visit-clock',document.getElementById('status-stack')),shop=make('section','visit-shop');
    const actions=make('div','visit-actions',shop),content=make('div','visit-content',shop);
    const remaining=make('div','visit-clock visit-remaining',document.getElementById('status-stack'));
    const journal=make('details','visit-journal',document.getElementById('status-stack'));
    const summary=make('summary','',journal);
    const activeList=make('div','visit-clock',journal);
    journal.open=false;
    input.hidden=clock.hidden=remaining.hidden=shop.hidden=journal.hidden=true;
    input.maxLength=1008;input.placeholder='Mensaje a la sala · Enter para enviar';
    input.autocomplete='off';
    const bubbles=new Map(),point=new THREE.Vector3();
    const guests=new Map();
    let hovered=null,visitorRing=null,layout='';
    let room='',chat,selected,plans,key,previous=0,second=0,lastSent=0;
    let intro,radioKey,announced;
    function closeIntro(){
        if(!intro) return;
        intro.panel.remove();
        intro.root.parent?.remove(intro.root);
        intro.actor.dispose();
        intro=null;
    }
    let supplyGuideDue=false;
    globalThis.recordSupplyTrip=()=>{
        if(!plans || activeDungeonId!==Dungeon.lobby(myId)) return;
        const countKey=key+'.unprepared';
        if(localStorage.getItem(key+'.supplies')==='done') return;
        const bag=getZoneItems('bag');
        if(Object.values(consumableBar).some(slot=>slot?.defId && bag.some(it=>it.defId===slot.defId && isInventoryBagItem(it,myId)))) return;
        const count=Math.min(3,1+(Number(localStorage.getItem(countKey))||0));
        localStorage.setItem(countKey,String(count));
        supplyGuideDue=count===3;
    };
    function startIntro(me,supplies=false){
        const safe=nearestSafeNpcPoint({x:me.x+1.6,z:me.z+1},.32);
        if(!safe) return;
        const actor=visitorActor('Fenix');
        if(!actor) return;
        const root=actor.root;
        root.position.set(safe.x,terrainHeightAt(safe.x,safe.z),safe.z);
        scene.add(root);
        const progressKey=supplies?key+'.supplies':radioKey;
        const messages=supplies?[
            'Ya saliste tres veces sin consumibles listos. Antes de salir, abre la mochila y busca una cápsula, oxígeno o un filtro.',
            'Abre el candado de la barra inferior y arrastra el consumible desde la mochila hasta una casilla de consumibles.',
            'Haz clic en esa casilla. Cuando diga TECLA, pulsa una tecla libre para asignarla.',
            'Cierra el candado. Usa el consumible con esa tecla o con un clic en la casilla. Antes de salir, comprueba que te queden unidades.'
        ]:[
            'Pronto llegarán visitantes al refugio. Quienes tengan un signo de exclamación amarillo te pedirán materiales.',
            'Habla con ellos y pulsa «Aceptar misión». Sigue el encargo en Misiones y vuelve con los materiales para entregarlos.',
            'Recibirás créditos, reputación y experiencia si aún puedes subir de nivel. Algunos encargos también dan armas o armaduras.',
            'Las entregas y las compras mejoran tu reputación con cada visitante. Así podrás acceder a nuevas y mejores ofertas. ¡Hasta pronto!'
        ];
        const panel=make('div','visit-intro');
        const button=make('button','quest-marker',panel);
        button.textContent='!';
        button.setAttribute('aria-label','Hablar con Iria');
        const bubble=make('div','room-bubble',panel);
        make('strong','',bubble).textContent='Iria';
        const line=make('p','',bubble);
        const next=make('button','',bubble);
        let page=Math.min(messages.length,Number(localStorage.getItem(progressKey))||(supplies?1:0));
        intro={root,actor,panel,button,supplies};
        function show(){
            button.hidden=page>0;
            bubble.hidden=!page;
            line.textContent=messages[page-1]||'';
            next.textContent=page===messages.length?'Entendido':'Siguiente';
        }
        button.onclick=next.onclick=()=>{
            if(intro?.panel!==panel || panel.hidden) return;
            if(page<messages.length){
                localStorage.setItem(progressKey,String(++page));
                show();
                return;
            }
            localStorage.setItem(progressKey,'done');
            if(supplies){
                supplyGuideDue=false;
                closeIntro();
                return;
            }
            announced=true;
            closeIntro();
            Visitors.spread(plans,serverNow()+3000);
            save();
            second=0;
        };
        show();
        globalThis.gameAudio?.play('ready');
    }
    function waitForIntro(me,now){
        if(announced) return false;
        const stage=Arrival.visitGuide();
        if(stage==='skip' || Object.keys(visitorMissions).length || Object.keys(visitorReputation).length){
            closeIntro();
            announced=true;
            return false;
        }
        if(!intro && stage==='ready' && !Expedition.active && me.health>0 && plans.some(plan=>plan.at<=now+30000) && Expedition.visitorGates().length) startIntro(me);
        return true;
    }
    function drawIntro(me,dt){
        const {root,actor,panel}=intro;
        const p=root.position;
        root.visible=(intro.supplies || Arrival.visitGuide()==='ready') && !Expedition.active && me.health>0;
        panel.hidden=!root.visible || !!document.querySelector('dialog[open]');
        if(panel.hidden) return;
        root.rotation.y=Math.atan2(me.x-p.x,me.z-p.z);
        actor.play('Idle',dt);
        point.set(p.x,p.y+1.7,p.z).project(camera);
        panel.hidden=Math.abs(point.z)>1 || Math.abs(point.x)>1 || Math.abs(point.y)>1 || !!(sight && !sight.visible(p));
        const half=panel.offsetWidth/2+8;
        panel.style.left=Math.max(half,Math.min(innerWidth-half,(point.x+1)*innerWidth/2))+'px';
        panel.style.top=Math.max(panel.offsetHeight+8,(1-point.y)*innerHeight/2)+'px';
    }
    function say(id,text,at){
        if(typeof text!=='string' || !Number.isFinite(at) || Math.abs(serverNow()-at)>6000) return;
        const el=bubbles.get(id)?.el || make('div','room-bubble');
        el.textContent=text.slice(0,120);
        bubbles.set(id,{el,until:at+6000});
    }
    function receive(snap){
        const msg=snap.val();
        if(msg) say(snap.key,msg.text,msg.at);
    }
    function hideInput(){input.value='';input.hidden=true;input.blur();}
    window.addEventListener('keydown',e=>{
        if(!room || e.isComposing || intro?.panel.contains(e.target) || e.target.closest?.('#local-changes')) return;
        if(!input.hidden){
            e.stopImmediatePropagation();
            if(e.key==='Escape'){e.preventDefault();hideInput();}
            if(e.key!=='Enter' || e.repeat) return;
            e.preventDefault();
            const raw=input.value.trim();
            if(/^\/change(?:\s|$)/i.test(raw)){
                hideInput();
                if(!isAdmin) return showToast('Solo para administradores.');
                LocalChanges.run(raw.slice(7).trim()).catch(error=>{
                    showToast(error.message);
                    if(room && isAdmin && input.hidden){input.value=raw;input.hidden=false;input.focus();}
                });
                return;
            }
            if(raw.length>120) return showToast('El mensaje de sala admite hasta 120 caracteres.');
            const text=raw,at=serverNow();
            if(text && at-lastSent<850) return;
            hideInput();
            if(!text) return;
            lastSent=at;
            const ref=chat.child(myId);
            ref.set({text,at}).catch(()=>showToast('No se pudo enviar el mensaje.'));
            setTimeout(()=>ref.transaction(m=>m?.at===at?null:undefined).catch(()=>{}),6500);
            return;
        }
        if(e.key==='Escape' && !shop.hidden){
            e.stopImmediatePropagation();e.preventDefault();shop.hidden=true;return;
        }
        if(e.key!=='Enter' || e.repeat || e.target.closest?.('input,textarea,select,[contenteditable=true]') ||
           document.querySelector('dialog[open]')) return;
        e.preventDefault();e.stopImmediatePropagation();input.hidden=false;input.focus();
    },true);
    function leave(v){
        Expedition.releaseVisit(v.transit);
        v.marker.remove();
        v.actor.dispose();
        v.root.parent?.remove(v.root);
        guests.delete(v.id);
        if(hovered===v) hovered=null;
        if(visitorRing && !guests.size) visitorRing.visible=false;
        delete npcPathCache[v.id];
        bubbles.get(v.id)?.el.remove();bubbles.delete(v.id);
        if(selected===v){selected=null;shop.hidden=true;}
    }
    function finish(v,expired=false){
        if(!guests.has(v.id)) return;
        if(tradingNow && !expired) return showToast('Espera a que termine el intercambio.');
        const now=serverNow();
        plans[v.index]=Visitors.schedule(now,v.index);
        Visitors.spread(plans,now);
        save();
        if(selected===v){selected=null;shop.hidden=true;}
        if(hovered===v) hovered=null;
        v.machine=null;
        v.leaving=now;
        v.next=v.talk=Infinity;
        delete npcPathCache[v.id];
        v.goal=null;
        say(v.id,expired?'Bueno, vendré la próxima. ¡Hasta pronto!':['¡Hasta la próxima!','¡Buen viaje!','Nos vemos en la próxima ronda.','¡Cuida esas plantas!','¡Hasta pronto!'][v.index],now);
        second=0;
    }
    function setRoom(id,now){
        closeIntro();
        if(chat){chat.off('child_added',receive);chat.off('child_changed',receive);}
        chat=null;room=id;for(const v of guests.values()) leave(v);
        hideInput();clock.hidden=remaining.hidden=journal.hidden=true;
        for(const b of bubbles.values()) b.el.remove();
        bubbles.clear();plans=null;
        if(!id) return;
        chat=db.ref('runtime/chat');
        chat.on('child_added',receive);chat.on('child_changed',receive);
        if(!Dungeon.isLobby(activeDungeonId)) return;
        key='astra.visits.'+myId;
        let saved;
        try{saved=JSON.parse(localStorage.getItem(key));}catch{}
        plans=Visitors.schedules(now,saved);
        radioKey=key+'.radio';
        supplyGuideDue=activeDungeonId===Dungeon.lobby(myId) && Number(localStorage.getItem(key+'.unprepared'))>=3 &&
            localStorage.getItem(key+'.supplies')!=='done';
        announced=typeof Arrival==='undefined' || activeDungeonId!==Dungeon.lobby(myId) ||
            localStorage.getItem(radioKey)==='done' || plans.some(p=>p.until);
        save();
        second=0;
    }
    function save(){try{localStorage.setItem(key,JSON.stringify(plans));}catch{}}
    function trade(v,offer){
        if(v!==selected || !guests.has(v.id) || tradingNow || !playerReady || shop.hidden) return;
        const plan=plans[v.index],sku=offer.give||offer.take;
        if(v.leaving || plan.sold.includes(sku)) return;
        const updates={};
        if(!exchangeItems(updates,offer.take?[{id:offer.take,qty:offer.qty}]:[],offer.give)) return;
        completeTrade(v,offer,plan,sku,updates);
    }
    function exchangeItems(updates,requirements,give){
        let free;
        for(const req of requirements){
            let need=req.qty;
            for(const entry of getZoneItems('bag')){
                if(entry.defId!==req.id || entry.permanent || !isInventoryBagItem(entry,myId)) continue;
                const count=entry.stackCount||1,path='instances/items/'+entry.id;
                if(count>need) updates[path+'/stackCount']=count-need;
                else {updates[path]=null;free=slotOf(entry);}
                need-=count;
                if(need<=0) break;
            }
            if(need>0) return showToast('Te falta '+need+' × '+defs[req.id].name+'.');
        }
        if(give){
            if(!defs[give]) return;
            const stack=findBagStack(give);
            if(stack) updates['instances/items/'+stack.id+'/stackCount']=(stack.stackCount||1)+1;
            else{
                const slot=free??freeBagSlots(1)[0];
                if(slot==null) return showToast('Necesitas espacio en la mochila.');
                const made=makeCraftInstance(give,{type:'inventory'},slot,false);
                updates['instances/items/'+made.id]=made.data;
            }
        }
        return true;
    }
    function completeTrade(v,offer,plan,sku,updates){
        const person=v.info[0];
        const points=(visitorReputation[person]||0)+1;
        updates['playerInventoryState/'+myId+'/visitorReputation/'+person]=points;
        commitInventory(updates,()=>{
            visitorReputation[person]=points;
            plan.sold.push(sku);
            plan.until=serverNow()+Visitors.stay;
            if(plans?.[v.index]===plan) save();
            if(v===selected && !shop.hidden) openShop(v);
            scheduleRenderUI();showToast('Intercambio completado.','ready');
        },
            'No se pudo completar el intercambio.',offer.cost||0);
    }
    function availableCount(id,bag){
        let count=0;
        for(const item of bag) if(item.defId===id && !item.permanent && isInventoryBagItem(item,myId))
            count+=item.stackCount||1;
        return count;
    }
    function objective(task,bag){
        return task.need.map(req=>defs[req.id]?.name+' '+Math.min(req.qty,availableCount(req.id,bag))+'/'+req.qty).join(' · ');
    }
    function missionCard(v,plan,points){
        const name=v.info[0],state=visitorMissions[name]||{},done=state.done||0;
        if(state.lastVisit===plan.at) return;
        const task=state.active || Visitors.mission(v.index,done,players[myId].level||1,points,defs,state.offset);
        if(task.need.some(req=>!defs[req.id])) return;
        const card=make('div','visit-mission',content);
        make('strong','',card).textContent=(state.active?'En curso · ':'! Misión · ')+task.title;
        card.progress=make('span','',card);
        card.task=task;
        const capped=players[myId].level===Dungeon.settings.maxLevel;
        make('span','mission-pay',card).textContent=(capped?'':task.xp+' XP · ')+task.credits+' CR · +2 reputación';
        if(task.armor){
            const prize=make('div','mission-armor',card);
            prize.append(craftSquare(task.armor));
            make('span','',prize).textContent=defs[task.armor]?.name;
        }
        const decline=make('button','visit-decline',actions);
        decline.textContent='No me interesa';
        const button=make('button','visit-accept',actions);
        button.textContent=state.active?'Entregar materiales':'Aceptar misión';
        decline.onclick=()=>respond(true);
        button.onclick=()=>respond(false);
        function respond(reject){
            if(tradingNow || !playerReady || shop.hidden || selected!==v || v.leaving || plans?.[v.index]!==plan) return;
            const current=visitorMissions[name]||{};
            if((current.done||0)!==done || !!current.active!==!!state.active || current.lastVisit===plan.at) return openShop(v);
            const owner=myId,path='playerInventoryState/'+owner+'/',updates={};
            // Una misión aceptada puede proceder de una versión con menos encargos.
            const route=Visitors.routes[v.index];
            const offered=route.findIndex(([title])=>title===task.title);
            const offset=offered<0 ? (state.offset||0) : (offered+route.length-done%route.length)%route.length;
            const deliver=!reject && !!state.active;
            const next=reject?{done,lastVisit:plan.at,offset:(offset+1)%Visitors.routes[v.index].length}:
                deliver?{done:done+1,offset,lastVisit:plan.at}:{done,offset,active:task};
            updates[path+'visitorMissions/'+name]=next;
            let reward;
            if(deliver){
                if(!exchangeItems(updates,task.need,task.armor)) return;
                reward=Dungeon.gainXp(players[owner],task.xp);
                if(reward) Object.assign(updates,progressPatch(reward.next));
                updates[path+'visitorReputation/'+name]=(visitorReputation[name]||0)+2;
            }
            commitInventory(updates,()=>{
                if(myId!==owner) return;
                visitorMissions[name]=next;
                if(deliver) visitorReputation[name]=updates[path+'visitorReputation/'+name];
                second=0;
                if(v===selected && !shop.hidden) openShop(v);
                if(reject) return say(v.id,'Está bien. La próxima vez te traeré otro encargo.',serverNow());
                const paid=deliver?' · '+task.credits+' CR'+(reward?' · '+reward.gained+' XP':''):'';
                if(deliver) globalThis.gameAudio?.play('mission');
                showToast((deliver?'Misión completada':'Misión aceptada')+paid,deliver?'mission':'ready');
            },'No se pudo guardar la misión.',deliver?-task.credits:0);
        };
    }
    const readyMissions=new Set();
    function updateJournal(){
        readyMissions.clear();
        const active=[],bag=getZoneItems('bag');
        for(const [name] of Visitors.people){
            const task=visitorMissions[name]?.active;
            if(!task) continue;
            if(task.need.every(req=>availableCount(req.id,bag)>=req.qty)) readyMissions.add(name);
            active.push(name+' · '+task.title+'\n'+objective(task,bag));
        }
        journal.hidden=!active.length;
        summary.textContent='Misiones · '+active.length;
        activeList.textContent='Misiones activas\n'+active.join('\n');
    }
    function refreshRequirements(){
        if(shop.hidden) return;
        const bag=getZoneItems('bag');
        for(const btn of content.children){
            if(btn.task) btn.progress.textContent=objective(btn.task,bag);
            const o=btn.requirement;
            if(!o) continue;
            const have=availableCount(o.take,bag);
            // Mantener los slots accesibles al mouse aunque falten materiales.
            btn.setAttribute('aria-disabled',String(have<o.qty));
            btn.notice.hidden=have>=o.qty;
            btn.notice.textContent=have?'Te falta '+(o.qty-have)+' × '+defs[o.take].name:'No tienes '+defs[o.take].name;
        }
    }
    function openShop(v){
        selected=v;
        actions.replaceChildren();content.replaceChildren();shop.hidden=false;
        const plan=plans[v.index];
        plan.until=serverNow()+Visitors.stay;
        second=0;
        if(!plan.level){
            plan.level=players[myId].level||1;
            plan.sold=[];
        }
        save();
        const points=visitorReputation[v.info[0]]||0;
        const rank=Visitors.rank(points);
        const offers=Visitors.stock(plan,plan.level,defs,Astra,points).filter(o=>
            !plan.sold.includes(o.give||o.take) && (!o.take||defs[o.take]) && (!o.give||defs[o.give]));
        const close=make('button','visit-close',actions);close.textContent='×';close.setAttribute('aria-label','Cerrar');close.onclick=()=>shop.hidden=true;
        make('strong','',content).textContent=v.info[0]+' · '+v.info[2];
        make('span','visit-reputation',content).textContent='Reputación · Nv '+(rank+1)+' · '+
            (points-Visitors.threshold(rank))+'/'+(Visitors.threshold(rank+1)-Visitors.threshold(rank))+' para subir';
        make('small','visit-reputation',content).textContent='Compras e intercambios +1 · Misiones +2. Sube tu reputación para desbloquear nuevas y mejores ofertas.';
        missionCard(v,plan,points);
        if(!offers.length) make('p','',content).textContent='Ofertas agotadas.';
        if(offers.length){
            const headings=make('div','visit-headings',content);
            make('span','',headings).textContent='Entregas';
            make('span','',headings).textContent='Recibes';
        }
        for(const o of offers){
            const btn=make('button','visit-offer',content);
            const side=(id,qty,credits)=>{
                const block=make('span','visit-side',btn);
                if(!id){block.textContent=credits+' CR';return;}
                block.append(craftSquare(id,qty>1?qty:null));
                make('span','',block).textContent=defs[id].name;
            };
            side(o.take,o.qty,o.cost);
            make('span','',btn).textContent='→';
            side(o.give,1,-o.cost);
            if(o.take){
                btn.requirement=o;
                btn.notice=make('small','visit-missing',btn);
            }
            btn.onclick=()=>{if(!btn.notice || btn.notice.hidden) trade(v,o);};
        }
        refreshRequirements();
        const end=make('button','visit-end',actions);
        end.textContent='Finalizar';end.onclick=()=>finish(v);
    }
    // Cápsula de selección independiente de los huesos animados del GLB.
    const foot=new THREE.Vector3(),head=new THREE.Vector3();
    function visitorUnderPointer(){
        let best=Infinity,hit=null;
        for(const v of guests.values()){
            const p=v.root.position;
            if(v.transit || v.leaving || (sight && !sight.visible(p))) continue;
            foot.set(p.x,p.y+.14,p.z);
            head.set(p.x,p.y+1.05,p.z);
            const distance=raycaster.ray.distanceSqToSegment(foot,head);
            if(distance<.52**2 && distance<best){best=distance;hit=v;}
        }
        return hit;
    }
    globalThis.hoverVisitor=()=>{hovered=visitorUnderPointer();return hovered?.info[0] || false;};
    globalThis.clickVisitor=()=>{
        const hit=visitorUnderPointer();
        if(!hit) return false;
        openShop(hit);return true;
    };
    function spots(me,visitor){
        const places=[];
        const world=Object.values(items).filter(m=>m.location?.type==='world' && !m.location.picking);
        const tech=world.filter(m=>m.utility!=='airlock' && Astra.machine(m));
        const spawns=world.filter(m=>m.npcId);
        const distance=(p,x,z)=>Math.hypot(p.location.x-x,p.location.z-z);
        for(const key of Object.keys(floorTiles)){
            const [i,j]=key.split('_').map(Number),x=(i+.5)*CELL_SIZE,z=(j+.5)*CELL_SIZE;
            const dist=Math.hypot(x-me.x,z-me.z);
            if([...guests.values()].some(v=>{
                if(v===visitor) return false;
                const p=v.goal||v.root.position;
                return Math.hypot(p.x-x,p.z-z)<1 || Math.hypot(v.root.position.x-x,v.root.position.z-z)<1;
            })) continue;
            if(dist>.8 && !lockedFloor(x,z) && !blockedByHitbox(x,z,.32)){
                const danger=spawns.some(m=>distance(m,x,z)<Math.max(CELL_SIZE*2,(m.npcRadius||0)+1));
                let machine,near=Infinity;
                for(const m of tech){
                    const d=distance(m,x,z);
                    if(d<near){machine=m;near=d;}
                }
                places.push({x,z,dist,danger,machine,near});
            }
        }
        const safe=places.filter(p=>!p.danger);
        return (safe.length?safe:places).sort((a,b)=>a.near-b.near || a.dist-b.dist);
    }
    function arrive(now,plan,id){
        const gate=Expedition.visitorGates()[0];
        if(!gate) return;
        const info=Visitors.people[plan.index],actor=visitorActor(info[1]);
        if(!actor) return;
        const start=gate.exit,root=actor.root;
        root.position.set(start.x,terrainHeightAt(start.x,start.z),start.z);
        scene.add(root);
        const transit=Expedition.beginVisit(gate,info[0],true,now);
        const marker=make('div','quest-marker');
        marker.textContent='!';
        guests.set(id,{id,index:plan.index,root,actor,info,marker,transit});
    }
    function seekExit(v,now){
        const pos=v.root.position;
        const dist=g=>Math.hypot(pos.x-g.home.x,pos.z-g.home.z);
        const gate=Expedition.visitorGates().sort((a,b)=>dist(a)-dist(b))
            .find(g=>!npcLineBlocked(pos,g.home,.32) || npcPath(pos,g.home,.32)?.length);
        v.retry=now+1000;
        v.goal=gate?.home;
        if(gate && dist(gate)<.15){
            v.goal=null;
            v.transit=Expedition.beginVisit(gate,v.info[0],false,now);
        }
    }
    const aloneLines=['Por fin solo.','Qué silencio… Lo necesitaba.','Un rato de paz para mí.','Otra vez el refugio para mí solo.','Ahora sí puedo concentrarme.'];
    let lastAlone=-1;
    function crossGate(v,now,dt){
        const t=v.transit,pos=v.root.position;
        const loc=items[t.id]?.location;
        if(loc?.type!=='world' || loc.x!==t.out.x || loc.z!==t.out.z){
            Expedition.releaseVisit(t);
            v.transit=null;
            if(t.returning) leave(v);
            else pos.set(t.home.x,terrainHeightAt(t.home.x,t.home.z),t.home.z);
            return;
        }
        const target=t.returning?t.home:t.exit;
        v.root.rotation.y=Math.atan2(target.x-t.from.x,target.z-t.from.z);
        const x=pos.x,z=pos.z;
        const done=Expedition.passage(t,now,p=>pos.set(p.x,terrainHeightAt(p.x,p.z),p.z));
        animateVisitor(v,x!==pos.x || z!==pos.z,dt);
        if(!done) return;
        v.transit=null;
        if(!t.returning){
            leave(v);
            if(!guests.size && !intro && !Expedition.active && players[myId]?.health>0 &&
                !Object.values(items).some(m=>m.npcId && m.location?.type==='world' && !m.location.picking)){
                lastAlone=(lastAlone+1+Math.floor(Math.random()*(aloneLines.length-(lastAlone<0?0:1))))%aloneLines.length;
                say(myId,aloneLines[lastAlone],now);
            }
            return;
        }
        const plan=plans[v.index];
        if(!plan.until){
            plan.until=now+Visitors.stay;
            Visitors.spread(plans,now+Visitors.gap);
            save();
        }
        v.next=now;
        v.talk=now+90000+Math.random()*60000;
        say(v.id,v.info[0]+' · '+v.info[2],now);
    }
    function tour(v,me,now){
        const pos=v.root.position;
        const places=spots(me,v).filter(p=>Math.hypot(p.x-pos.x,p.z-pos.z)>.6);
        const nearby=places.filter(p=>p.machine && p.near<=CELL_SIZE*1.3 && Math.hypot(p.x-pos.x,p.z-pos.z)<=CELL_SIZE*2 &&
            !npcLineBlocked(pos,p,.32));
        const choices=nearby.length?nearby:places;
        if(!choices.length){v.next=now+3000;return;}
        const start=Math.floor(Math.random()*choices.length);
        const stop=choices.slice(start).concat(choices.slice(0,start)).find(p=>!npcLineBlocked(pos,p,.32) || npcPath(pos,p,.32)?.length);
        v.next=now+30000+Math.random()*30000;
        if(!stop){v.next=now+3000;return;}
        v.machine=stop.machine?.id;
        v.goal=stop;
        delete npcPathCache[v.id];
    }
    function observation(m){
        if(m.craftStation) return 'Puedes cancelar una impresión en curso y recuperar los materiales. Deja espacio en la mochila.';
        if(m.recycler) return 'La recicladora acepta lotes. Retira los materiales terminados para hacer sitio.';
        if(m.battery) return 'Mejora la batería para generar más energía por segundo y mantener más máquinas en marcha.';
        if(m.renewable) return 'Puedes retirar '+(defs[m.collectInto]?.name||'recursos')+' sin esperar a que se llenen los '+Astra.capacity+' espacios.';
        if(m.boostTarget) return m.name+' acelera la producción. Colocar dos para la misma máquina no suma sus efectos.';
        if(m.utility==='regulator') return 'Si falta energía, baja el consumo con el regulador. Tus máquinas tardarán más en terminar.';
        if(m.utility==='relay') return 'Vincula recolectoras del mismo recurso para retirar la producción desde este controlador.';
        if(m.utility==='restart') return 'El relé puede reanudar el trabajo tras un corte. Las máquinas que pausaste a mano seguirán detenidas.';
        if(m.utility==='stabilizer') return 'Marca las prioridades del estabilizador antes de que la reserva baje al 20 %.';
        if(m.containerSlots) return 'Guarda en '+m.name+' lo que no uses para liberar espacio en la mochila.';
        return m.lore || 'Selecciona '+m.name+' para ver sus controles.';
    }
    function walk(v,me,now,dt){
        const pos=v.root.position;
        if(!v.transit && (!v.checkAt || now>=v.checkAt)){
            v.checkAt=now+1000;
            if(blockedByHitbox(pos.x,pos.z,.32)){
                const safe=nearestSafeNpcPoint(pos,.32);
                if(safe) pos.set(safe.x,terrainHeightAt(safe.x,safe.z),safe.z);
                delete npcPathCache[v.id];
            }
        }
        const paused=v.leaving ? now-v.leaving<1100 : v===selected && !shop.hidden;
        if(v.leaving && !v.transit && !paused && (!v.retry || now>=v.retry)) seekExit(v,now);
        if(v.transit) return crossGate(v,now,dt);
        if(!v.leaving && !paused && now>=v.next) tour(v,me,now);
        if(now>=v.talk && !paused && !v.goal){
            const lines=v.info[3];
            say(v.id,items[v.machine]?observation(items[v.machine]):lines[Math.floor(Math.random()*lines.length)],now);
            v.talk=now+90000+Math.random()*60000;
        }
        let moving=false;
        if(v.goal && !paused){
            const {x,z}=v.goal;
            if(Math.hypot(pos.x-x,pos.z-z)<.14){
                v.goal=null;
                if(v.leaving) v.retry=0;
                else v.next=now+30000+Math.random()*30000;
            }
            else{
                const next=npcNextStep({id:v.id,x:pos.x,z:pos.z},x,z,dt*1.1,.32);
                moving=Math.hypot(next.x-pos.x,next.z-pos.z)>.0001;
                if(moving){
                    v.root.rotation.y=Math.atan2(next.x-pos.x,next.z-pos.z);
                    pos.set(next.x,terrainHeightAt(next.x,next.z),next.z);
                }
            }
        }
        if(!moving && !v.leaving){
            const machine=v.machine && items[v.machine];
            const loc=machine?.location;
            if(paused) v.root.rotation.y=Math.atan2(me.x-pos.x,me.z-pos.z);
            else if(v.machine && !v.goal){
                if(loc?.type==='world' && Math.hypot(loc.x-pos.x,loc.z-pos.z)<=CELL_SIZE*1.3){
                    v.root.rotation.y=Math.atan2(loc.x-pos.x,loc.z-pos.z);
                }else {v.machine=null;}
            }
        }
        animateVisitor(v,moving,dt);
    }
    function animateVisitor(v,moving,dt){
        v.actor.play(moving?'Walk':'Idle',dt);
    }
    let lastPower=null;
    globalThis.updateSocial=now=>{
        const me=players[myId],id=playerReady && me && activeDungeonId && !isStartScreenOpen()?activeDungeonId+'/'+myId:'';
        if(id!==room){lastPower=null;setRoom(id,now);}
        const powered=typeof shelterLightsOn==='function' && !Expedition.active ? shelterLightsOn() : null;
        if(powered!==null && lastPower!==null && powered!==lastPower){
            const lines=powered?['¡Volvió la luz!','¡Eso! ¡Tenemos energía!','¡Por fin! ¡Qué alegría!']:
                ['¡Se cortó la luz!','¿Apagón? No veo nada.','¡Nos quedamos a oscuras!'];
            let i=0;
            for(const v of guests.values()){
                if(v.transit || v.leaving) continue;
                say(v.id,lines[i++%lines.length],now);
                v.talk=Math.max(v.talk||0,now+6000);
            }
        }
        lastPower=powered;
        if(!id) return;
        const dt=Math.min(.1,Math.max(0,now-previous)/1000);previous=now;
        if(now>=second){
            updateJournal();
            if(!plans) second=now+1000;
        }
        if(plans && now>=second){
            second=now+1000;
            const rows=[],here=[];
            const duration=ms=>{
                const seconds=Math.max(0,Math.ceil(ms/1000));
                return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
            };
            refreshRequirements();
            const current=Object.values(items).filter(m=>m.location?.type==='world' && (m.npcId || Astra.machine(m)))
                .map(m=>[m.id,m.location.x,m.location.z].join(':')).join('|');
            if(layout!==current){
                layout=current;
                for(const v of guests.values()) if(!v.leaving) v.next=now;
            }
            const waiting=waitForIntro(me,now);
            if(supplyGuideDue && !waiting && !intro && !Expedition.active && me.health>0 && Arrival.visitGuide()!=='wait')
                startIntro(me,true);
            for(const plan of [...plans].sort((a,b)=>a.at-b.at)){
                const id='@'+plan.index,name=Visitors.people[plan.index][0];
                if(!waiting && now>=plan.at && !guests.has(id)) arrive(now,plan,id);
                const v=guests.get(id);
                if(v && !v.transit && !v.leaving && now>=plan.until && !(tradingNow && selected===v)) finish(v,true);
                if(v?.transit) here.push(name+(v.leaving?' · Saliendo':' · Entrando')+' · '+duration(v.transit.ends-now));
                else if(v?.leaving && v.retry && !v.goal) here.push(name+' · Esperando escotilla');
                else if(v) here.push(name+(v.leaving?' · Despidiéndose':' · '+duration(plan.until-now)));
                else rows.push(name+(waiting && plan.at<=now?' · En espera':plan.at>now?' · '+duration(plan.at-now):' · Esperando escotilla'));
            }
            clock.hidden=!rows.length;
            remaining.hidden=!here.length;
            clock.textContent='Próximas visitas\n'+rows.join('\n');
            remaining.textContent='Tiempo de visita\n'+here.join('\n');
        }
        if(intro) drawIntro(me,dt);
        for(const v of guests.values()){
            walk(v,me,now,dt);
            if(!guests.has(v.id)) continue;
            if(v.transit || Expedition.active){v.marker.hidden=true;continue;}
            const state=visitorMissions[v.info[0]],p=v.root.position;
            const ready=state?.active && readyMissions.has(v.info[0]);
            const offered=!state?.active && state?.lastVisit!==plans[v.index].at;
            const marker=v.marker;
            marker.hidden=v.leaving || (!offered && !ready) || !!(sight && !sight.visible(p));
            if(marker.hidden) continue;
            const symbol=ready?'?':'!';
            if(marker.textContent!==symbol) marker.textContent=symbol;
            point.set(p.x,p.y+1.48,p.z).project(camera);
            marker.hidden=Math.abs(point.z)>1 || Math.abs(point.x)>1 || Math.abs(point.y)>1;
            marker.style.left=(point.x+1)*innerWidth/2+'px';
            marker.style.top=(1-point.y)*innerHeight/2+'px';
        }
        const focus=!shop.hidden?selected:pointerOnCanvas?hovered:null;
        if(focus || visitorRing) visitorRing=placeTargetRing(visitorRing,focus,focus?.root,0x72e8ff,false);
        for(const [key,b] of bubbles){
            const p=guests.get(key)?.root.position||players[key];
            if(!p || now>=b.until){b.el.remove();bubbles.delete(key);continue;}
            point.set(p.x,(p.y||0)+(guests.has(key)?1.94:(p.healthBar?.sprite?.position.y??1.6)+.4),p.z).project(camera);
            b.el.hidden=!!(Expedition.active && guests.has(key)) || !!(key!==myId && sight && !sight.visible(p)) || !!(players[key] && key!==myId && players[key].mesh?.visible===false) || point.z>1 || point.z< -1 || Math.abs(point.x)>1 || Math.abs(point.y)>1;
            b.el.style.left=(point.x+1)*innerWidth/2+'px';b.el.style.top=(1-point.y)*innerHeight/2+'px';
        }
    };
})();
