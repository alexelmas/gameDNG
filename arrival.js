// El prólogo usa copias locales del personaje. Nunca modifica la posición guardada.
const Arrival=(()=>{
    const transit=()=>2*Expedition.crossing+400;
    const runSpeed=()=>movementSpeedFromBonus(0,MOVE_TUNE.moveBase);
    const fightApproach=5/1.5;
    const openingSeconds=6.5;
    function runningFace(t){
        if(t<1.6 || t>=5.8) return -1;
        return Math.min(2,Math.floor((t-1.6)/1.4));
    }
    const story=[
        ['Tierra · 5530 d. C.','Iria','Antes, una carretera unía nuestras ciudades. Hoy la arena cubre hasta los edificios.',5],
        ['Superficie','Gael','El polvo provocó las primeras mutaciones. Quedamos aislados. Construimos estos búnkeres para protegernos.',5],
        // La carrera final y el cruce transcurren en silencio.
        ['', '', ''],
        ['Refugio 07','{nombre}','Aire limpio…',3,2,'close'],
        ['Cubículo 07','{nombre}','¿Todo este espacio es para mí?',3,2],
        ['Patrulla · Fénix','Iria','Sí. Te dejamos cuatro recolectores y una impresora. Ya puedes ponerlos en marcha.',5,0,'close'],
        ['Patrulla · Boreal','Gael','Mi hermana trajo el primer brote de aloe. Hoy lo usamos para fabricar cápsulas médicas.',5.5,1,'close'],
        ['Taller','Iria','El condensador te da agua. La perforadora y el biorreactor producen la mena y la resina que necesita el taller.',7,0],
        ['Cultivo','Gael','En el invernadero puedes cultivar aloe. Combínalo con agua para fabricar un catalizador.',5.5,1],
        ['Mi refugio','Iria','Yo me quedo contigo, {nombre}. Te enseñaré a usar el equipo. Empecemos por el agua.',5,0]
    ];
    const firstRecipe='plano-astra-red-catalizador';
    const guide=[
        ['mod-agua','Camina hasta el condensador con el clic derecho y selecciónalo con el izquierdo.'],
        ['mod-agua','Pulsa RECOLECTAR para poner en marcha el condensador.','¡Muy bien! El condensador ya está produciendo agua.'],
        ['mod-agua','Espera la primera unidad de agua.','¡Perfecto! Ya tienes agua en la bolsa.'],
        ['mod-forja','Selecciona la impresora entre las lámparas para consultar las recetas.','Aquí puedes ver los materiales de cada receta.'],
        ['bag-toggle','Abre Bolsa (C) para revisar tus materiales.','Aquí se guardan los recursos que retiras.','bag-panel'],
        null, // El antiguo paso 5 se omite sin cambiar las partidas guardadas.
        ['equip-toggle','Abre Equipamiento (V) para revisar tu armadura.','Aquí también puedes consultar tus estadísticas.','equip-panel'],
        ['mod-brote','Selecciona el invernadero de cuarzo. Vamos a cultivar dos brotes de aloe.'],
        ['mod-brote','Pulsa RECOLECTAR en el invernadero. Necesitamos dos brotes de aloe.','El invernadero está produciendo aloe.'],
        ['mod-brote','Espera a que estén listos los dos brotes de aloe.','¡Ya tienes los dos brotes de aloe en la bolsa!'],
        ['mod-forja','Vuelve a la impresora. Con el agua y los dos brotes de aloe vamos a fabricar un Catalizador orgánico.','¡Fabricaste tu primer Catalizador orgánico!'],
        [null,'¡Primer objeto listo! Ahora vamos a salir juntos. Acércate a la escotilla y haz clic para entrar.'],
        [null,'Abre Bolsa (C). Te muestro cómo guardar lo que trajimos.'],
        [null,'¡Botín a salvo! Ya puedes explorar por tu cuenta. Tengo que irme, pero volveré cuando haya una misión para ti. ¡Nos vemos pronto!']
    ];
    let confirmed,continueGuide,typed,letters;
    let fullLine,minimized,firstGuide,reducedMotion,notice;
    function craftFinished(){
        const result=Astra.recipes[firstRecipe].resultId;
        return Object.values(instances).some(o=>{
            if(o.ownerId!==myId || o.defId!==result) return false;
            const loc=o.location;
            return loc?.type==='inventory' || (loc?.craftDest && !loc.work?.pausedAt &&
                (!loc.work || loc.work.end<=serverNow()));
        });
    }
    function typeLine(node,text){
        typed=node;
        letters=0;
        fullLine=text;
        // Reservar el espacio de la frase completa para que el globo no salte.
        node.dataset.line=text;
        node.textContent='';
    }
    function typeTick(dt){
        if(!typed || letters>=fullLine.length) return;
        letters+=dt*28;
        typed.textContent=fullLine.slice(0,Math.floor(letters));
        typed.dataset.line=fullLine.slice(Math.floor(letters));
    }
    const byId=id=>document.getElementById(id);
    const key=id=>'arrival:'+id;
    let ui,film,index,elapsed,manual,next,back,skip,mode,caption,name,title,bubble,iria;
    function register(id){localStorage.setItem(key(id),'story');}

    function entrance(){
        const gate=Object.values(items).find(m=>m.utility==='airlock' && m.ownerId===myId &&
            m.location?.type==='world' && m.location.x===1 && m.location.z===9);
        return gate && worldItemMeshes[gate.id];
    }
    function visitGuide(){
        if(ui) return !film && index===guide.length ? 'skip' : 'wait';
        return localStorage.getItem(key(myId))==='done' ? 'ready' : 'skip';
    }
    async function radioPortrait(){
        const design=armorDesignById('Fenix');
        const [ready]=await Promise.all([loadCharacterTemplate(),loadSuit(design)]);
        if(!ready) return '';
        // El retrato se dibuja una sola vez, sin añadir a Iria al refugio.
        const stage=new THREE.Scene(),rig=survivor({},design);
        try{
            const light=new THREE.DirectionalLight(0xffddb1,1.55);
            light.position.set(4,4,3);
            const rim=new THREE.DirectionalLight(0x75ffe0,2);
            rim.position.set(-2,2,-3);
            stage.add(rig.root,light,rim,new THREE.HemisphereLight(0xe4fffb,0x76675b,1.45));
            const center=new THREE.Box3().setFromObject(rig.headG).getCenter(new THREE.Vector3());
            const lens=new THREE.OrthographicCamera(-.39,.39,.39,-.39,.01,12);
            center.y-=.08;
            lens.position.set(4,center.y+.28,1.2);
            lens.lookAt(center);
            return renderPortrait(stage,lens,216,216);
        }finally{disposeActor({character:rig});}
    }
    function canReplay(){
        return !film && gameReady && activeDungeonId===Dungeon.lobby(myId) && !Expedition.active &&
            !isStartScreenOpen() && !!entrance();
    }
    function replay(){
        if(!canReplay()) return;
        if(ui) finish();
        stopMovement(false);
        start(myId,true);
    }
    function loadSuit(design){
        return Promise.all(Object.keys(design.parts).filter(n=>n!=='arma').map(n=>loadArmorPiece(design,n)));
    }
    function start(id,replaying=false){
        if(ui || id!==myId || activeDungeonId!==Dungeon.lobby(id)) return;
        // Los personajes que completaron la guía anterior ya no tienen una marca local.
        const previous=items['starter_'+id+'_astra-red-airlock']?.ownerId===id;
        const step=replaying?'story':localStorage.getItem(key(id)) || (previous?'companion':null);
        if(!step || step==='done') return;
        leaving=shot=null;
        watchOnly=replaying && localStorage.getItem(key(id))==='done';
        minimized=false;
        restoreAt=0;
        firstGuide=!replaying && step!=='companion' && !localStorage.getItem(key(id)+':completed');
        ui=document.createElement('section');
        ui.id='arrival';
        ui.innerHTML=`<article>
            <div aria-live="polite" class="room-bubble"><small></small><strong></strong><p></p></div>
            <footer><button>Omitir</button><button>Pausar</button><button>Atrás</button><button>Siguiente</button></footer></article>`;
        document.body.append(ui);
        [bubble,title,name,caption,skip,mode,back,next]=ui.querySelectorAll('.room-bubble,small,strong,p,button');
        manual=reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
        skip.onclick=()=>teach();
        mode.onclick=()=>{
            manual=!manual;
            mode.textContent=manual?'Continuar':'Pausar';
        };
        back.onclick=()=>show(index===3?1:index-1);
        next.onclick=advance;
        if(step!=='story' && step!=='0') return teach(step==='companion'?guide.length:Number(step.replace('guide:',''))||0);
        window.addEventListener('keydown',keys,true);
        document.body.classList.add('arriving');
        ui.className='arrival-loading';
        film={loading:true};
        show(0);
        let pending=film;
        const suits=['Fenix','Boreal','Recluta'].map(armorDesignById);
        if(typeof failedModels!=='undefined') failedModels.delete('monster-goleling');
        const ready=Promise.all([loadModelTemplate('monster-goleling'),...suits.map(loadSuit)]);
        if(typeof showGameLoading==='function'){
            if(byId('game-loading').hidden) showGameLoading('Preparando la patrulla…');
            gameLoadStep(93,'Preparando la patrulla de Iria y Gael…');
        }
        ready.then(result=>{
            if(film!==pending) return;
            if(!result?.[0] || suits.some(d=>!armorNode(d.id,'casco') || !armorNode(d.id,'torso')))
                throw Error('No se pudieron cargar los modelos de la llegada.');
            const gate=entrance();
            if(!gate) throw Error('No se encontró la escotilla inicial.');
            pending=film=stage(result[0],suits,gate);
            ui.className='arrival-film';
            ui.style.setProperty('--fade',reducedMotion?'0':'1');
            gameLoadStep(100,'Patrulla lista. Entrando al desierto…');
            show(0);
        }).catch(error=>{if(film===pending) fallback(error);});
        return true;
    }
    function fallback(error){
        hideGameLoading();
        console.warn('Prólogo interrumpido',error);
        if(!film) return finish();
        film.dispose?.();
        film={loading:true};
        ui.className='arrival-loading';
        bubble.style.visibility='visible';
        name.textContent='No se pudo iniciar la cinemática';
        caption.textContent='Puedes reintentar o saltar la historia para seguir con la guía.';
        mode.hidden=back.hidden=true;
        next.hidden=next.disabled=false;
        next.textContent='Reintentar';
        next.onclick=()=>{finish();start(myId,true);};
    }
    function keys(e){
        if(!film) return;
        e.stopImmediatePropagation();
        if(e.key==='Tab') return;
        e.preventDefault();
        if(e.repeat) return;
        if(e.key==='Escape') teach();
        else if(e.key==='ArrowLeft' && index && !back.hidden) back.click();
        else if(e.key==='Enter' && ui.contains(e.target)) e.target.click();
        else if(['ArrowRight','Enter',' '].includes(e.key)) next.click();
    }
    function show(i){
        index=i;
        elapsed=0;
        // No mostrar una frase nueva sobre el último fotograma de la anterior.
        bubble.style.visibility='hidden';
        next.hidden=index===2;
        next.disabled=film.loading || index===2 || (i===0 && !reducedMotion);
        const line=story[i],personal=text=>text.replace('{nombre}',()=>myName);
        title.textContent=line[0];
        name.textContent=personal(line[1]);
        typeLine(caption,personal(line[2]));
        if(reducedMotion) typeTick(fullLine.length);
        back.disabled=!i;
        skip.textContent='Saltar historia';
        next.textContent=i<story.length-1?'Siguiente':'Entrar';
        mode.textContent=manual?'Continuar':'Pausar';
    }
    function advance(){
        if(film.loading || index===2) return;
        if(index===1){
            const remaining=Math.max(0,fightApproach-elapsed);
            show(2);
            elapsed=-remaining;
        }else if(index+1<story.length) show(index+1);
        else teach();
    }
    function leaveFilm(){
        if(typeof hideGameLoading==='function') hideGameLoading();
        film?.dispose?.();
        film=null;
        window.removeEventListener('keydown',keys,true);
        document.body.classList.remove('arriving');
        ui.style.removeProperty('--fade');
    }
    function teach(i=0){
        if(watchOnly) return finish();
        leaveFilm();
        ui.className='arrival-guide';
        ui.hidden=true;
        bubble.style.visibility='visible';
        bubble.innerHTML='<strong>Iria</strong><p></p><button type="button" aria-label="Minimizar explicación">×</button><button class="guide-next">Siguiente</button>';
        bubble.querySelector('button').onclick=()=>{
            minimized=true;
            highlightTarget();
            bubble.classList.toggle('quiet',true);
            bubble.title='Reanudar explicación';
        };
        continueGuide=bubble.querySelector('.guide-next');
        continueGuide.onclick=()=>{if(energyLesson) resumeGuide();else if(confirmed){
                if(index===farewellStep){
                    localStorage.setItem(key(myId),'done');
                    leaving={time:0};
                    confirmed=false;
                    bubble.hidden=true;
                }else explain(index+1);
            }};
        bubble.onclick=event=>{
            if(event.target!==bubble) return;
            minimized=false;
            if(!energyLesson && index===guide.length) explain(0);
            else {
                bubble.classList.toggle('quiet',false);
                bubble.title='';
            }
        };
        energyPending=localStorage.getItem(energyKey(myId))==='pending';
        explain(i);
        const current=ui,design=armorDesignById('Fenix');
        loadSuit(design).then(()=>{
            if(current!==ui) return;
            const me=players[myId];
            const safe=nearestSafeNpcPoint({x:.75,z:3.6},.32);
            if(!safe) return finish();
            iria=actorFor(me,design,0);
            iria.home=safe;
            iria.mesh.traverse(node=>{node.raycast=()=>{};});
            walk(iria,safe.x,safe.z,Math.atan2(safe.z-me.z,me.x-safe.x),1/60);
            scene.add(iria.mesh);
        }).catch(error=>{if(current===ui) fallback(error);});
    }
    let highlight,highlightMesh,highlightButton,energyPending=false,energyLesson=false;
    function highlightTarget(id,button){
        const mesh=id && worldItemMeshes[id];
        if(mesh!==highlightMesh){
            if(highlight) removeWorldBox(highlight);
            highlightMesh=mesh;
            highlight=mesh && makeWorldBox(id,0x46ff86);
        }
        if(highlight){
            highlight.visible=mesh.visible && sight.seen(mesh);
            const pulse=reducedMotion ? 1 : .58+.42*Math.cos(performance.now()*Math.PI*2/1100);
            highlight.edges.opacity=pulse;
            highlight.fill.opacity=.18*pulse;
        }
        if(typeof hoverWorldBox!=='undefined' && hoverWorldBox) hoverWorldBox.visible=!highlight || hoverWorldItemId!==id;
        if(highlightButton!==button){
            highlightButton?.classList.remove('arrival-target');
            highlightButton=button;
            button?.classList.add('arrival-target');
        }
    }
    const energyKey=id=>key(id)+':energy';
    function powerLost(id,room){
        if(room!==Dungeon.lobby(id) || localStorage.getItem(energyKey(id))) return;
        localStorage.setItem(energyKey(id),'pending');
        if(id===myId) energyPending=true;
    }
    function showEnergyLesson(){
        energyPending=false;
        energyLesson=true;
        highlightTarget();
        bubble.classList.toggle('quiet',false);
        continueGuide.hidden=false;
        continueGuide.textContent='Entendido';
        typeLine(bubble.querySelector('p'),'Una máquina se detuvo por falta de energía. Mira el rayo en la barra superior. Si gastas más de lo que generas, la reserva baja. Pausa otras máquinas para recargar y pulsa REANUDAR en la que se detuvo. Las baterías aumentan la generación.');
    }
    function resumeGuide(){
        localStorage.setItem(energyKey(myId),'seen');
        energyLesson=false;
        bubble.classList.toggle('quiet',index===guide.length);
        continueGuide.hidden=!confirmed;
        continueGuide.textContent=index===guide.length-1?'Terminar':'Siguiente';
        notice='';
        const step=guide[index];
        typeLine(bubble.querySelector('p'),step ? (confirmed && step[2]) || step[1] : '');
    }
    function explain(i){
        index=i===5 ? 6 : Math.min(guide.length,Math.max(0,i));
        elapsed=0;
        const quiet=index===guide.length;
        if(index>=fieldStep){
            firstGuide=false;
            localStorage.setItem(key(myId)+':completed','1');
        }
        if(index===3 || index===10){
            for(const id of ['bag-panel','floor-panel','equip-panel','container-panel','inspect-panel','recycler-panel'])
                setWindowVisible(id,false);
            syncMenuButtons();
        }
        if(index===6 || index===7){
            setWindowVisible(index===6?'floor-panel':'equip-panel',false);
            syncMenuButtons();
        }
        if(index===fieldStep || index===6){
            setWindowVisible('craft-panel',false);
            setWindowVisible('bag-panel',false);
            manualRecycleOpen=false;
            syncMenuButtons();
        }
        localStorage.setItem(key(myId),quiet?'companion':'guide:'+index);
        highlightTarget();
        bubble.classList.toggle('quiet',quiet || minimized);
        notice='';
        confirmed=index===guide.length-1;
        continueGuide.hidden=!confirmed;
        continueGuide.textContent=index===guide.length-1?'Terminar':'Siguiente';
        typeLine(bubble.querySelector('p'),quiet?'':guide[index][1]);
        bubble.title=minimized?'Reanudar explicación':quiet?'Pedir ayuda a Iria':'';
    }
    function finish(){
        if(leaving?.passage) Expedition.releaseVisit(leaving.passage);
        leaving=shot=null;
        highlightTarget();
        energyLesson=false;
        leaveFilm();
        if(iria){
            scene.remove(iria.mesh);
            delete npcPathCache[iria.id];
            disposeActor(iria);
            iria=null;
        }
        document.body.classList.remove('iria-speaking','iria-printing');
        ui.remove();
        ui=null;
    }
    function guidePosition(guide,me,dt){
        const distance=Math.hypot(me.x-guide.x,me.z-guide.z);
        const fromHome=Math.hypot(me.x-guide.home.x,me.z-guide.home.z);
        // El refugio inicial entero queda dentro del radio de espera.
        if(fromHome<8) guide.following=false;
        else if(distance>12) guide.following=true;
        else if(distance<7) guide.following=false;
        const goal=guide.following?me:fromHome<8?guide.home:guide;
        if(Math.hypot(goal.x-guide.x,goal.z-guide.z)<.12 && !blockedByHitbox(guide.x,guide.z,.32)) return guide;
        return npcNextStep(guide,goal.x,goal.z,dt*.85,.32);
    }
    function sayOnce(text,reopen=false){
        if(notice===text) return;
        notice=text;
        if(reopen){
            minimized=false;
            bubble.classList.toggle('quiet',false);
            bubble.title='';
        }
        typeLine(bubble.querySelector('p'),text);
    }

    function completeStep(){
        confirmed=true;
        highlightTarget();
        continueGuide.hidden=false;
        sayOnce(guide[index][2],true);
    }

    // El progreso depende del inventario y de la máquina, incluso con el diálogo minimizado.
    function resourceStep(machine,selected,base){
        const water=base===0;
        const need=water?1:2;
        const have=craftBagCounts().get(machine.collectInto)||0;
        const stored=Astra.stock(machine.location,serverNow());
        const running=!machine.location.idle;
        const collect=selected?byId('collect-item'):undefined;
        if(have>=need){
            if(index!==base+2) explain(base+2);
            completeStep();
            return;
        }
        if(stored>0 && have+stored>=need){
            if(index!==base+2) explain(base+2);
            sayOnce(water?'¡Ya hay agua! Pulsa RETIRAR. El condensador puede seguir funcionando.':
                '¡El aloe está listo! Pulsa RETIRAR para guardarlo en la bolsa.',true);
            highlightTarget(machine.id,collect);
            return;
        }
        if(running){
            highlightTarget();
            if(index===base) explain(base+1);
            if(index===base+1 && water){
                if(!confirmed) completeStep();
            }else{
                if(index!==base+2) explain(base+2);
                if(machine.location.pausedAt) {
                    sayOnce('La máquina está en pausa. Reanúdala para seguir.');
                    highlightTarget(machine.id,collect);
                }else if(!water){
                    sayOnce(have+stored===1?'Ya hay un brote. Espera el segundo para poder fabricar.':guide[index][1]);
                }
            }
            return;
        }
        if(selected && index===base) explain(base+1);
        if(index===base+2 || confirmed) explain(base+1);
        highlightTarget(machine.id,index===base?undefined:collect);
    }

    function trackStep(){
        if(index>=fieldStep || (confirmed && index!==1)) return;
        const [target,,,panel]=guide[index];
        if(panel){
            const button=byId(target);
            if(!byId(panel).hidden) completeStep();
            else highlightTarget(undefined,button.offsetWidth?button:byId('mobile-menu'));
            return;
        }
        const machine=Object.values(items).find(m=>m.ownerId===myId && m.defId==='astra-'+target && m.location?.type==='world');
        if(!machine){
            highlightTarget();
            sayOnce('Para seguir, vuelve a instalar la máquina en tu refugio.');
            return;
        }
        const controls=byId('world-item-controls');
        const selected=!controls.hidden && controls.controlId===machine.id;
        if(target==='mod-agua' || target==='mod-brote'){
            resourceStep(machine,selected,target==='mod-agua'?0:7);
            return;
        }
        const open=!byId('craft-panel').hidden;
        if(index===10 && craftFinished()){
            minimized=false;
            explain(fieldStep);
            return;
        }
        if(index===3 && open){
            completeStep();
            return;
        }
        if(index===10 && open){
            const printing=Object.values(instances).some(o=>o.ownerId===myId && o.location?.work?.recipeId===firstRecipe);
            sayOnce(printing?'La impresora está trabajando. Espera a que termine.':
                'Elige Catalizador orgánico y pulsa FABRICAR. Necesitas una unidad de agua y dos brotes de aloe.');
            highlightTarget(undefined,printing?undefined:byId('craft-submit'));
        }else{
            if(index===10) sayOnce(guide[index][1]);
            highlightTarget(machine.id);
        }
    }

    const fieldStep=11,storeStep=12,farewellStep=13;
    let shot,leaving,fieldLens,watchOnly;
    function fieldReady(){
        return !!(ui && iria && !film && index===fieldStep && activeDungeonId===Dungeon.lobby(myId));
    }
    function backWithLoot(){
        if(!fieldReady()) return;
        iria.impact=0;
        minimized=false;
        explain(storeStep);
    }
    function hatch(){
        return Object.values(items).find(m=>m.ownerId===myId && m.utility==='airlock' && m.location?.type==='world');
    }
    function atHome(dt){
        if(leaving){
            leaving.time+=dt;
            const now=serverNow();
            if(leaving.passage){
                const t=leaving.passage;
                if(Expedition.passage(t,now,p=>{
                    walk(iria,p.x,p.z,Math.atan2(t.home.z-t.exit.z,t.exit.x-t.home.x),dt);
                    iria.mesh.position.y=.15;
                })) finish();
                return;
            }
            const gate=Expedition.visitorGates()[0];
            const point=gate?.home || iria.home;
            const next=npcNextStep(iria,point.x,point.z,dt*2.7,.32);
            walk(iria,next.x,next.z,Math.atan2(next.z-point.z,point.x-next.x),dt);
            iria.mesh.position.y=terrainHeightAt(next.x,next.z);
            if(gap(point,next)<.3 || leaving.time>7){
                if(gate && gap(point,next)<.3) leaving.passage=Expedition.beginVisit(gate,'Iria',false,now);
                else finish();
            }
            return;
        }
        if(index===fieldStep && !Expedition.cargoCount){
            const gate=hatch();
            highlightTarget(gate?.id);
            sayOnce(gate?guide[fieldStep][1]:'Instala una escotilla en el borde del refugio para que podamos salir.',true);
        }else if(index!==farewellStep){
            if(Expedition.cargoCount===0 && !tradingNow){
                minimized=false;
                explain(farewellStep);
            }else{
                const bag=byId('bag-panel');
                const slot=byId('expedition-slots').firstElementChild;
                highlightTarget(undefined,bag.hidden?byId('bag-toggle'):slot);
                sayOnce(bag.hidden?'Abre Bolsa (C). Te muestro cómo guardar lo que trajimos.':
                    'En EXPEDICIÓN, haz clic en cada objeto para pasarlo a tu bolsa.',true);
            }
        }
    }
    const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    function desertStep(from,goal,step,stop){
        const d=gap(from,goal);
        if(d<=stop) return from;
        const stride=Math.min(step,d-stop);
        return npcNextStep(from,goal.x,goal.z,stride,.31,[]);
    }
    function defend(enemy,now){
        const reach=gap(iria,enemy);
        if(iria.impact && now>=iria.impact){
            iria.impact=0;
            if(iria.target===enemy.id && reach<1.65 && enemy.health>0 && !desertRockBlocks(iria,enemy.x,enemy.z,.1)){
                const damage=Math.max(5,Math.round(enemy.maxHealth*.1));
                damageEnemyById(enemy.id,damage,myId,{companion:true});
            }
        }
        if(enemy.health>0 && reach<1.2 && now>=(iria.cooldown||0)){
            iria.target=enemy.id;
            iria.syncedPunch=now;
            iria.syncedPunchDur=.56;
            iria.syncedPunchSide=iria.syncedPunchSide==='R'?'L':'R';
            iria.impact=now+245;
            iria.cooldown=now+1350;
        }
    }
    // Cámara independiente para no tocar el zoom ni el bloqueo de cámara del jugador.
    function conversation(me,dx,dz,inside,progress){
        if(reducedMotion) return;
        const x=(me.x+iria.x)/2,z=(me.z+iria.z)/2,y=iria.mesh.position.y;
        fieldLens??=new THREE.PerspectiveCamera(47,1,.025,1000);
        const lens=shot=fieldLens;
        lens.aspect=innerWidth/innerHeight;
        lens.fov=inside?Math.min(112,Math.max(69,2*Math.atan(.78/lens.aspect)*180/Math.PI)):47;
        lens.updateProjectionMatrix();
        const distance=inside ? .79:Math.max(3.5,2.2/lens.aspect,gap(me,iria)*1.4);
        const angle=Math.atan2(dz,dx)+(progress-.5)*(inside ? .16:.55);
        lens.position.set(x+Math.cos(angle)*distance,y+(inside?1.06:2.1),z+Math.sin(angle)*distance);
        lens.lookAt(x,y+(inside?1.09:.94),z);
        lens.updateMatrixWorld();
    }
    function excursion(t,me,dt){
        const now=serverNow(),lesson=t.lesson;
        const dx=(t.exit.x-t.out.x)/2,dz=(t.exit.z-t.out.z)/2;
        if(!t.outside){
            highlightTarget();
            const inside=now>=t.entered+Expedition.crossing && now<t.until;
            const sign=t.returning?1:-1;
            const along=inside ? .58:.48;
            const x=me.x+sign*dx*along,z=me.z+sign*dz*along;
            walk(iria,x,z,Math.atan2(z-me.z,me.x-x),dt);
            iria.mesh.position.y=.15;
            bubble.hidden=!inside || t.returning;
            if(!bubble.hidden){
                const u=(now-t.entered-Expedition.crossing)/(t.until-t.entered-Expedition.crossing);
                sayOnce(u<.52?'La esclusa se despresuriza para que el aire contaminado no entre al refugio.':
                    'Te acompañaré al exterior. Si algo se acerca, te cubro. ¡Peleamos juntos!',true);
                conversation(me,dz,-dx,true,u);
            }
            return;
        }
        const enemy=enemies[t.enemyId];
        const fighting=enemy?.health>0 && gap(enemy,me)<9;
        const since=lesson.killedAt?(now-lesson.killedAt)/1000:-1;
        const returning=lesson.retreat || t.cargo.includes(lesson.collected);
        const chest=lesson.chest?.position;
        let goal=me,stop=1.18,speed=4.4,button;
        if(fighting && !lesson.retreat){
            goal=enemy;stop=.85;
            defend(enemy,now);
            sayOnce('¡Un gólem! Atácalo conmigo. Sal de su área cuando prepare un golpe.',true);
        }else if(returning){
            if(fighting) defend(enemy,now);
            const near=gap(me,t.out)<=2.6;
            sayOnce(lesson.retreat?'¡Nos queda poco oxígeno! Regresemos ahora. Sigue la flecha hasta la escotilla.':
                near?'Entra a la escotilla. Voy detrás de ti.':'¡Lo tenemos! Sígueme de regreso al refugio.',true);
            if(gap(iria,me)<3.4){goal=t.exit;stop=.45;speed=2.55;}
            else if(gap(iria,me)<5) goal=iria;
        }else if(since<0){
            sayOnce('Mantente cerca. Si aparece algo, te voy a proteger.',true);
        }else if(since<8){
            sayOnce(since<2.6?'¡Muy bien! Lo vencimos juntos.':
                'Mira la barra de oxígeno. Se agota mientras estamos afuera. Te avisaré cuando sea hora de volver.',true);
        }else if(chest){
            const near=gap(me,chest)<=2.6;
            if(t.viewing){
                sayOnce('Pulsa Recoger todo para llevarte el botín.',true);
                button=byId('salvage-all');
            }else if(near){
                sayOnce(lesson.chest.userData?.unlocked?'Vuelve a abrir la caja para retirar el botín.':'¡Aquí está! Pulsa Abrir caja.',true);
                button=byId('expedition-action');
            }else sayOnce('Encontré un cofre. ¡Sígueme!',true);
            if(gap(iria,me)<3.4){goal=chest;stop=1.15;speed=2.55;}
            else if(gap(iria,me)<5) goal=iria;
        }else sayOnce('Caminemos un poco más para buscar un cofre.',true);
        highlightTarget(undefined,button);
        const pos=desertStep(iria,goal,speed*dt,stop);
        const face=goal===iria?me:goal;
        walk(iria,pos.x,pos.z,Math.atan2(pos.z-face.z,face.x-pos.x),dt);
        iria.mesh.position.y=desertHeight(pos.x,pos.z);
        if(!returning && since>=2.6 && since<8 && gap(iria,me)<4)
            conversation(me,iria.z-me.z,me.x-iria.x,false,(since-2.6)/5.4);
        bubble.hidden=false;
    }

    function point(dt){
        shot=null;
        const trip=Expedition.guidedTrip;
        const me=players[myId];
        ui.hidden=!iria || !me || isStartScreenOpen() || (Expedition.active && !trip) || byId('leave-dungeon').open || me.health<=0;
        if(!iria) return;
        iria.mesh.visible=!ui.hidden;
        if(ui.hidden && leaving?.passage && serverNow()>=leaving.passage.ends) return finish();
        if(ui.hidden){highlightTarget();document.body.classList.remove('iria-printing','iria-speaking');return;}
        iria.expedition=iria.mesh.userData.desert=!!trip;
        if(trip){
            document.body.classList.remove('iria-printing');
            excursion(trip,me,dt);
            document.body.classList.toggle('iria-speaking',!minimized && !bubble.hidden);
            bubble.classList.remove('beside','below');
            if(trip.outside){
                const lens=shot || camera;
                lens.updateMatrixWorld();
                const p=iria.mesh.position.clone();
                p.y+=2.15;
                p.project(lens);
                const half=bubble.offsetWidth/2+6;
                bubble.style.left=Math.max(half,Math.min(innerWidth-half,(1+p.x)*innerWidth/2))+'px';
                bubble.style.top=Math.max(bubble.offsetHeight+8,Math.min(innerHeight-10,(1-p.y)*innerHeight/2-14))+'px';
            }else{
                bubble.style.left='50%';
                bubble.style.top=Math.min(innerHeight-10,Math.max(bubble.offsetHeight+16,innerHeight*.29))+'px';
            }
            if(!minimized && !bubble.hidden) typeTick(dt);
            return;
        }
        if(index>=fieldStep && index<guide.length){
            if(!leaving && !hasFloorAt(iria.x,iria.z)){
                const safe=nearestSafeNpcPoint(me,.32);
                if(safe) walk(iria,safe.x,safe.z,0,dt);
            }
            atHome(dt);
            if(leaving || !ui) return;
        }else{
            if(!minimized && energyPending) showEnergyLesson();
            if(!energyLesson) trackStep();
        }
        document.body.classList.toggle('iria-speaking',!minimized && index<guide.length);
        const step=index===fieldStep && gap(iria,me)>1.3 ?
            npcNextStep(iria,me.x,me.z,dt*3.6,.32) :
            index===fieldStep ? iria : guidePosition(iria,me,dt);
        walk(iria,step.x,step.z,Math.atan2(step.z-me.z,me.x-step.x),dt);
        iria.mesh.position.y=terrainHeightAt(iria.x,iria.z);
        camera.updateMatrixWorld();
        const p=iria.mesh.position.clone();
        p.y+=2.15;
        p.project(camera);
        const printer=byId('craft-panel');
        const beside=(!printer.hidden && guidingPrinter()) ||
            (index>=fieldStep && index<=farewellStep && !byId('bag-panel').hidden);
        bubble.hidden=!!worldPlacement || (!beside && (!sight.visible(iria) || Math.abs(p.x)>1 || Math.abs(p.y)>1 || p.z>1));
        const panels=byId('inventory-panels');
        const rect=beside && panels.getBoundingClientRect();
        const side=beside && rect.right+310<innerWidth;
        bubble.classList.toggle('beside',!!side);
        bubble.classList.toggle('below',!!beside && !side);
        document.body.classList.toggle('iria-printing',beside && !side);
        if(bubble.hidden) return;
        if(beside && !side){
            const available=Math.max(90,innerHeight-rect.top-bubble.offsetHeight-34);
            panels.style.setProperty('--iria-printer-height',available+'px');
        }
        const half=bubble.offsetWidth/2+6;
        const left=side?rect.right+12+half:beside?innerWidth/2:(1+p.x)*innerWidth/2;
        const top=side?Math.min(innerHeight-14,rect.top+48+bubble.offsetHeight):beside?innerHeight-10:(1-p.y)*innerHeight/2-14;
        bubble.style.left=Math.max(half,Math.min(innerWidth-half,left))+'px';
        bubble.style.top=Math.max(bubble.offsetHeight+8,top)+'px';
        if(!minimized && (energyLesson || index<guide.length)) typeTick(dt);
    }
    let restoreAt=0;
    function updateGuide(dt){
        shot=null;
        if(!ui || film) return;
        if(!firstGuide && restoreAt!==Infinity && activeDungeonId===Dungeon.lobby(myId)){
            const now=serverNow();
            if(now>=restoreAt) restoreAt=finishGuidedGrowth(now)?Infinity:now+1000;
        }
        try{point(dt);}catch(error){fallback(error);}
    }
    function render(dt){
        if(!ui) return false;
        try{
            if(!film) return false;
            if(film.loading) return true;
            if(!manual) elapsed+=dt;
            const delta=manual?0:dt;
            const opening=index===0 && !reducedMotion && elapsed<openingSeconds;
            if(index===0){
                next.disabled=opening;
                ui.style.setProperty('--fade',opening?String(Math.max(0,1-elapsed/1.35)):'0');
            }
            if(!opening) typeTick(index===0 && !reducedMotion?Math.min(delta,elapsed-openingSeconds):delta);
            if(index===2){
                const crossing=transit()/1000,seconds=elapsed-1;
                if(seconds<0) film.draw(1,elapsed<0?(fightApproach+elapsed)/5:1+elapsed,delta,true);
                else if(seconds<crossing) film.draw(2,seconds/crossing,delta,true);
                else if(seconds<crossing+2) film.draw(3,(seconds-crossing)/2,delta,true);
                else show(3);
            }else{
                const t=index===0?elapsed:index===3?1:Math.min(1,elapsed/story[index][3]);
                film.draw(index,t,delta,opening);
                if(film.firstFrame){
                    film.firstFrame=false;
                    hideGameLoading();
                }
            }
            return true;
        }catch(error){fallback(error);return false;}
    }
    function actorFor(player,design,j){
        const character=survivor(player,design),mesh=new THREE.Group();
        mesh.add(character.root);
        return {id:'arrival-'+j,npc:true,mesh,character,runPhase:0,runAmp:0};
    }
    function disposeActor({character:rig}){
        clearPlayerArmor(rig);
        rig.flashMats.forEach(m=>m.dispose());
    }
    function survivor(player,design){
        const rig=buildCharacter(player);
        for(const part of ARMOR_PARTS) if(part.id!=='arma') applyArmor(rig,part,design);
        enableShadows(rig.root);
        return rig;
    }
    function walk(actor,x,z,yaw,dt){
        const ramp=Math.max(0,Math.min(1,(z-10)*2));
        const y=z>10 ? .15+(desertHeight(x,z)-.15)*ramp : .15*Math.max(0,Math.min(1,(z-7.5)*2));
        if(actor.lastPosX==null || Math.hypot(actor.x-x,actor.z-z)>1){
            actor.lastPosX=x;
            actor.lastPosZ=z;
            actor.mesh.rotation.y=yaw;
            actor.runAmp=0;
        }
        Object.assign(actor,{x,y,z,standYaw:yaw});
        actor.mesh.position.set(x,y,z);
        if(dt) updatePlayerAnimation(actor,dt);
    }

    const formation=[
        {lane:.45,trail:0,phase:.2,tempo:1.12},
        {lane:2.35,trail:1.3,phase:2.35,tempo:.89},
        {lane:.7,trail:3.05,phase:4.4,tempo:1.34}
    ];
    function positionParty(party,hatch,i,t,dt){
        const spots=[[2.2,.25,-2.55],[-.5,.45,-.55],[1,1.65,Math.PI/2]];
        let door;
        if(i===2) Expedition.passage(hatch,t*transit(),p=>door=p);
        party.forEach((actor,j)=>{
            const side=[1,-1,0][j];
            let [x,z,yaw]=spots[j];
            if(i===0){
                // Variar el paso sin acumular distancia entre los tres durante la lectura.
                const {lane,trail,phase,tempo}=formation[j];
                if(actor.x!==lane) actor.runPhase=phase;
                x=lane;
                z=26+t*runSpeed()-trail+.2*Math.sin(t*tempo+phase);
                yaw=-Math.PI/2;
            }else if(i===1){
                const f=Math.min(1,t*1.5);
                const retreat=Math.max(0,t-1);
                x=1+side*(1.2-.71*retreat);
                z=j===2?23-12*f:21-7*Math.min(1,t*2.5)-3*retreat;
                yaw=j!==2 && z===14?(actor.combatYaw ?? -Math.PI/2):Math.PI/2;
            }else if(i===2){
                x=door.x+side*.49;
                z=door.z;
                yaw=Math.PI/2;
            }else if(i===3){
                x=1+side*.49+(x-1-side*.49)*t;
                z=7+(z-7)*t;
            }else if(i>=7 && j===1){
                const step=i===7?Math.min(1,Math.max(0,(t-.53)*2.5)):1;
                x-=2.35*step;z-=.95*step;
            }
            walk(actor,x,z,yaw,dt);
        });
    }
    // Solo las copias de los personajes reciben los impactos de esta escena.
    function pursue(enemy,party,dt){
        let target,dist=Infinity;
        for(const actor of party){
            if(actor.z<10.8) continue;
            const d=Math.hypot(actor.x-enemy.x,actor.z-enemy.z);
            if(d<dist){dist=d;target=actor;}
        }
        enemy.cooldown=Math.max(0,enemy.cooldown-dt);
        if(!target){
            enemy.victim=null;
            return 'Idle';
        }
        const dx=target.x-enemy.x,dz=target.z-enemy.z;
        enemy.yaw=Math.atan2(dx,dz);
        // Separar los flancos para que los dos gólems no ocupen el mismo espacio.
        const tx=dx+enemy.side*.78,travel=Math.hypot(tx,dz);
        const step=Math.min(enemy.speed*dt,Math.max(0,travel-.68));
        if(step){
            enemy.x+=tx*step/travel;
            enemy.z+=dz*step/travel;
        }
        if(!enemy.cooldown && dist<=1.6){
            enemy.cooldown=1.4;
            enemy.victim=target;
        }
        if(enemy.victim && enemy.cooldown<=1.04){
            if(enemy.victim===target && dist<=1.6) flashPlayerHit(target);
            enemy.victim=null;
        }
        return enemy.cooldown>.43?'Punch':step?'Run':'Idle';
    }
    function pursuer(template,side){
        const root=new THREE.Group(),body=THREE.SkeletonUtils.clone(template);
        normalizeSkinnedModelScale(body);
        enableShadows(body);
        root.add(body);
        const mixer=new THREE.AnimationMixer(body);
        let enemy,current;
        function draw(party,dt,reset){
            if(reset || !enemy){
                const rear=party[2];
                enemy=Expedition.sandEnemy('arrival-mob-'+side,rear,rear.x+side*1.7,rear.z+1.85,0);
                enemy.cooldown=0;
                enemy.side=side;
                root.scale.setScalar(enemy.scale);
                mixer.stopAllAction();
                current=null;
            }
            const guard=party[side===1?0:1];
            const action=pursue(enemy,guard.z>=14?[guard]:[],dt);
            if(dt && guard.z>=14 && Math.hypot(guard.x-enemy.x,guard.z-enemy.z)<1.65){
                guard.combatYaw=Math.atan2(guard.z-enemy.z,enemy.x-guard.x);
                if(serverNow()-(guard.syncedPunch||0)>850){
                    guard.syncedPunch=serverNow();
                    guard.syncedPunchSide=guard.syncedPunchSide==='R'?'L':'R';
                    guard.syncedPunchDur=.52;
                }
            }
            const clip=worldModelAnimations[enemy.model].find(c=>c.name===enemy.animations[action]);
            if(clip && current?.getClip()!==clip){
                current?.fadeOut(.12);
                current=mixer.clipAction(clip).reset().fadeIn(.12).play();
                current.setLoop(action==='Punch'?THREE.LoopOnce:THREE.LoopRepeat,action==='Punch'?1:Infinity);
                current.clampWhenFinished=action==='Punch';
            }
            root.position.set(enemy.x,desertHeight(enemy.x,enemy.z),enemy.z);
            if(enemy.yaw!=null) root.rotation.y=enemy.yaw;
            mixer.update(dt);
        }
        return {root,draw,dispose(){
            mixer.stopAllAction();
            body.traverse(n=>n.skeleton?.dispose?.());
        }};
    }
    function stage(template,suits,gate){
        const lens=new THREE.PerspectiveCamera(40,1,.04,90);
        const player=players[myId],group=new THREE.Group();
        const party=suits.map((design,j)=>actorFor(player,design,j));
        const beasts=[pursuer(template,-1),pursuer(template,1)];
        const sand=desertCache.mesh.material.userData.sand,storm=stormLayer(sand);
        const haze=new THREE.FogExp2(0x98593d,.105);
        function terrainAt(subject){
            refreshDesert(scene,subject,desertCache.tiles,desertCache.heights);
        }
        const rim=new THREE.DirectionalLight(0xffce95,1.1);
        rim.position.set(-4,4,-5);
        const fill=new THREE.PointLight(0x99eaff,.74,10);
        fill.position.set(1,3,1);
        group.add(...party.map(p=>p.mesh),...beasts.map(b=>b.root),storm,rim,fill);
        const doors=['outerDoor','innerDoor'].map(n=>gate.getObjectByName(n));
        const hatch={id:gate.userData.worldItemId,returning:true,entered:0,until:transit()-Expedition.crossing,
            from:{x:1,z:11},out:{x:1,z:9},home:{x:1,z:7}};
        const lamps=Object.values(items).filter(item=>item.decorative && item.location?.type==='world');
        let clock=0,previous=-1;
        function draw(i,t,dt,silent){
            const outside=i<2;
            clock+=dt;
            const speaker=story[i][4],close=story[i][5]==='close';

            const openings=doors.map(d=>d.getObjectByName('iris').opening||0);
            const visibility=doors.map(d=>d.visible);
            try{
                if(i===0) terrainAt({x:1,z:26+t*runSpeed()});
                else if(previous===0) terrainAt(player);
                positionParty(party,hatch,i,t,dt);
                for(const beast of beasts){
                    beast.root.visible=i===1;
                    if(beast.root.visible) beast.draw(party,dt,previous!==i);
                }
                previous=i;
                updatePlayerFlashes();
                lens.aspect=innerWidth/innerHeight;
                const face=i===0 && silent?runningFace(t):-1;
                lens.fov=face>=0?31:close?34:45;
                lens.updateProjectionMatrix();
                const actor=party[speaker??2],bubble=name.parentElement;
                if(face>=0){
                    const runner=party[face].mesh.position;
                    const side=face===1?1:-1;
                    const distance=1.38/Math.min(1,lens.aspect);
                    lens.position.set(runner.x+side*.35,runner.y+1.22,runner.z+distance);
                    lens.lookAt(runner.x,runner.y+1.12,runner.z);
                }else if(i===2){
                    // Desde el pasillo interior, mirando hacia la puerta.
                    lens.position.set(2.4,3.65,3.1);
                    lens.lookAt(1,.95,7.9);
                }else if(close && !silent){
                    const head=actor.mesh.position.clone();
                    head.y+=1.13;
                    const angle=actor.standYaw+(speaker===0 ? .34 : -.34);
                    const distance=1.93/Math.min(1,lens.aspect);
                    const lift=Math.max(.09,(bubble.offsetHeight+20)/innerHeight*.48);
                    lens.position.set(head.x+distance*Math.cos(angle),head.y+lift+distance*.24,head.z-distance*Math.sin(angle));
                    lens.lookAt(head.x,head.y+lift,head.z);
                }else if(i===8){
                    // Centrar el cultivo y reservar el tercio superior para la burbuja.
                    followCamera(lens,{x:-1.6,y:1.05,z:-.2},.26/Math.min(1,lens.aspect));
                }else if(i>=7){
                    followCamera(lens,{x:-.4,y:1,z:.45},.245/Math.min(1,lens.aspect));
                }else{
                    const center=i===0?party[1].z:i===1?party[0].z+.35:i===3?4-3*t:1;
                    followCamera(lens,{x:i===0?1.25:1,y:.5,z:center},(i===1 ? .255 : .205)/Math.min(1,lens.aspect));
                }
                lens.updateMatrixWorld();
                const anchor=actor.mesh.position.clone();
                anchor.y+=1.86;
                anchor.project(lens);
                const half=bubble.offsetWidth/2+10;
                const left=speaker==null || close?innerWidth/2:(anchor.x+1)*innerWidth/2;
                const top=speaker==null || close?innerHeight*.22:(1-anchor.y)*innerHeight/2;
                const shift=i===8?Math.min(half*.68,innerWidth-half-left):0;
                bubble.style.setProperty('--tip-offset',-shift+'px');
                bubble.style.left=Math.max(half,Math.min(innerWidth-half,left+shift))+'px';
                bubble.style.top=Math.max(bubble.offsetHeight+10,top)+'px';
                drawScene(i,dt);
                bubble.style.visibility=silent?'hidden':'visible';
            }finally{
                if(i===2) doors.forEach((d,n)=>{
                    d.visible=visibility[n];
                    updateIris(d.getObjectByName('iris'),openings[n]);
                });
            }
        }
        function drawScene(i,dt){
            const outside=i<2;
            const {background,fog}=scene,visible=player.mesh.visible,exposure=sand.exposure.value;
            try{
                animateFloorDetails();
                for(const item of lamps){
                    const mesh=worldItemMeshes[item.id];
                    if(mesh) Expedition.neon(mesh,item,clock*1000);
                }
                // Mantener el mismo programa de iluminación durante el corte a la escotilla.
                scene.fog=haze;
                haze.density=i===0 ? .105 : i===1 ? .046 : 0;
                if(outside){
                    scene.background=haze.color;
                    sand.exposure.value=1;
                    advanceWind(sand,performance.now(),dt*1000);
                }
                storm.visible=outside;
                rim.intensity=outside?1.1:0;
                fill.intensity=outside ? 0 : .74;
                player.mesh.visible=false;
                scene.add(group);
                renderer.render(scene,lens);
            }finally{
                scene.remove(group);
                player.mesh.visible=visible;
                scene.background=background;
                scene.fog=fog;
                sand.exposure.value=exposure;
            }
        }
        return {draw,firstFrame:true,dispose(){
            if(previous===0) terrainAt(player);
            storm.children[0].material.dispose();
            storm.children[0].geometry.dispose();
            party.forEach(disposeActor);
            beasts.forEach(b=>b.dispose());
        }};
    }
    function guided(){
        return !!(firstGuide && ui && !film && index<guide.length &&
            activeDungeonId===Dungeon.lobby(myId) && !Expedition.active);
    }
    function guidingPrinter(){
        return !!ui && !film && [3,4,10].includes(index);
    }
    function printerRecipe(){
        return guidingPrinter() && index!==4 && !confirmed ? firstRecipe : null;
    }
    return {register,start,render,canReplay,replay,updateGuide,powerLost,guided,printerRecipe,guidingPrinter,fieldReady,backWithLoot,visitGuide,radioPortrait,get shot(){return shot;}};
})();
