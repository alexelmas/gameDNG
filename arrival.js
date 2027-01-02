// El prólogo usa copias locales del personaje. Nunca modifica la posición guardada.
const Arrival=(()=>{
    const transit=()=>2*Expedition.crossing+400;
    const runSpeed=()=>movementSpeedFromBonus(0,MOVE_TUNE.moveBase);
    const fightApproach=5/1.5;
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
        ['Cultivo','Gael','Con más losetas podrás instalar otras máquinas. Guarda recursos para mejorar tu armadura.',5.5,1],
        ['Mi refugio','Iria','Yo me quedo contigo, {nombre}. Te enseñaré a usar el equipo. Empecemos por el agua.',5,0]
    ];
    const guide=[
        ['mod-agua','Camina con el clic derecho hasta el condensador. Selecciónalo con el izquierdo.','¡Bien! Encontraste el condensador.'],
        ['mod-agua','Pulsa RECOLECTAR para poner en marcha el condensador.','¡Muy bien! El condensador ya está produciendo agua.'],
        ['mod-agua','Cuando haya agua, pulsa RETIRAR para guardarla en la bolsa.','¡Perfecto! Ya tienes agua en la bolsa.'],
        ['mod-forja','La impresora está entre las lámparas. Selecciónala para consultar las recetas.','¡Bien! Aquí puedes ver los materiales de cada receta.'],
        ['bag-toggle','Abre Bolsa (C) para revisar tus materiales.','¡Muy bien! Aquí se guardan tus recursos.','bag-panel'],
        ['floor-toggle','Abre Losetas (M) para ver cómo ampliar el refugio.','¡Perfecto! Recuerda dejar libre la escotilla.','floor-panel'],
        ['equip-toggle','Abre Equipamiento (V) para revisar tu armadura.','¡Bien! Aquí también puedes consultar tus estadísticas.','equip-panel'],
        ['red-airlock','Puedes salir por la escotilla cuando quieras. Al volver, revisa el botín de Expedición.'],
        ['dashboard-toggle','En Mazmorras (Z) puedes conseguir equipo. En las arenas competirás contra otros jugadores.'],
        ['mod-brote','Selecciona el invernadero para ver cómo cultivar aloe.','¡Bien! Pulsa RECOLECTAR y retira el aloe cuando esté listo.'],
        ['mod-forja','Elige una receta en la impresora y fabrica un objeto. Reúne los materiales que indique la receta.','¡Muy bien! Has fabricado tu primer objeto. Ya puedes continuar por tu cuenta.'],
        [null,'Gracias por dejarme acompañarte. Si necesitas ayuda, pulsa el signo de interrogación. ¡Nos vemos pronto!']
    ];
    let confirmed,continueGuide,typed,letters;
    let fullLine,craftStart,minimized,firstGuide,reducedMotion;
    function craftFinished(stationId){
        // La experiencia también acredita entregas directas o ya retiradas.
        if(workshop.level>craftStart.level || workshop.xp>craftStart.xp) return true;
        return Object.values(instances).some(o=>{
            const loc=o.location;
            return o.ownerId===myId && loc?.containerId===stationId && loc.craftDest &&
                !loc.work?.pausedAt && (!loc.work || loc.work.end<=serverNow());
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
        if(!step) return;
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
        const pending=film;
        const suits=['Fenix','Boreal','Recluta'].map(armorDesignById);
        if(typeof failedModels!=='undefined') failedModels.delete('monster-goleling');
        const ready=Promise.all([loadModelTemplate('monster-goleling'),...suits.map(loadSuit)]);
        const notice=setTimeout(()=>{
            if(film!==pending) return;
            bubble.style.visibility='visible';
            name.textContent='Cargando introducción';
            caption.textContent='Preparando los modelos del refugio…';
            caption.dataset.line='';
        },2500);
        ready.then(result=>{
            if(film!==pending) return;
            if(!result?.[0] || suits.some(d=>!armorNode(d.id,'casco') || !armorNode(d.id,'torso')))
                throw Error('No se pudieron cargar los modelos de la llegada.');
            const gate=entrance();
            if(!gate) throw Error('No se encontró la escotilla inicial.');
            film=stage(result[0],suits,gate);
            ui.className='arrival-film';
            show(0);
        }).catch(error=>{if(film===pending) fallback(error);}).finally(()=>clearTimeout(notice));
    }
    function fallback(error){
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
        next.disabled=film.loading || index===2;
        const line=story[i],personal=text=>text.replace('{nombre}',()=>myName);
        title.textContent=line[0];
        name.textContent=personal(line[1]);
        typeLine(caption,personal(line[2]));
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
        film?.dispose?.();
        film=null;
        window.removeEventListener('keydown',keys,true);
        document.body.classList.remove('arriving');
        ui.style.removeProperty('--fade');
    }
    function teach(i=0){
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
        continueGuide.onclick=()=>{if(energyLesson) resumeGuide();else if(confirmed) explain(index+1);};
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
        const step=guide[index];
        typeLine(bubble.querySelector('p'),step ? (confirmed && step[2]) || step[1] : '');
    }
    function explain(i){
        index=Math.min(guide.length,Math.max(0,i));
        elapsed=0;
        const quiet=index===guide.length;
        if(quiet){
            firstGuide=false;
            localStorage.setItem(key(myId)+':completed','1');
        }
        if(guide[index]?.[0]==='floor-toggle'){
            setWindowVisible('craft-panel',false);
            setWindowVisible('bag-panel',false);
            manualRecycleOpen=false;
            syncMenuButtons();
        }
        localStorage.setItem(key(myId),quiet?'companion':'guide:'+index);
        highlightTarget();
        bubble.classList.toggle('quiet',quiet);
        if(index===10) craftStart={level:workshop.level,xp:workshop.xp};
        confirmed=!quiet && !guide[index][2];
        continueGuide.hidden=!confirmed;
        continueGuide.textContent=index===guide.length-1?'Terminar':'Siguiente';
        typeLine(bubble.querySelector('p'),quiet?'':guide[index][1]);
        bubble.title=quiet?'Pedir ayuda a Iria':'';
    }
    function finish(){
        highlightTarget();
        energyLesson=false;
        leaveFilm();
        if(iria){
            scene.remove(iria.mesh);
            delete npcPathCache[iria.id];
            disposeActor(iria);
            iria=null;
        }
        document.body.classList.remove('iria-speaking');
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
    function point(dt){
        const me=players[myId];
        ui.hidden=!iria || !me || isStartScreenOpen() || Expedition.active || byId('leave-dungeon').open || me.health<=0;
        document.body.classList.toggle('iria-speaking',!ui.hidden && !minimized && index<guide.length);
        if(!iria) return;
        iria.mesh.visible=!ui.hidden;
        if(ui.hidden){highlightTarget();return;}
        const step=guidePosition(iria,me,dt);
        walk(iria,step.x,step.z,Math.atan2(step.z-me.z,me.x-step.x),dt);
        iria.mesh.position.y=terrainHeightAt(iria.x,iria.z);
        camera.updateMatrixWorld();
        const p=iria.mesh.position.clone();
        p.y+=2.15;
        p.project(camera);
        bubble.hidden=!!worldPlacement || !sight.visible(iria) || Math.abs(p.x)>1 || Math.abs(p.y)>1 || p.z>1;
        if(bubble.hidden){highlightTarget();return;}
        if(!minimized && energyPending) showEnergyLesson();
        const half=bubble.offsetWidth/2+6;
        bubble.style.left=Math.max(half,Math.min(innerWidth-half,(1+p.x)*innerWidth/2))+'px';
        bubble.style.top=Math.max(bubble.offsetHeight+8,(1-p.y)*innerHeight/2-14)+'px';
        if(minimized) return;
        if(energyLesson){typeTick(dt);return;}
        if(index===guide.length) return;
        typeTick(dt);
        if(!guide[index][0] || (confirmed && guide[index][2])) return;
        const [target,,success,panel]=guide[index],button=byId(target);
        let done=false;
        if(button){
            highlightTarget(undefined,button.offsetWidth?button:byId('mobile-menu'));
            done=panel && !byId(panel).hidden;
        }else{
            const item=Object.values(items).find(m=>m.ownerId===myId && m.defId==='astra-'+target && m.location?.type==='world');
            if(!item){
                highlightTarget();
                confirmed=true;
                continueGuide.hidden=false;
                return;
            }
            const controls=byId('world-item-controls');
            const selected=!controls.hidden && controls.controlId===item.id;
            if(index===1) done=!item.location.idle;
            else if(index===2) done=Object.values(items).some(o=>o.ownerId===myId && o.defId===item.collectInto && o.location?.type==='inventory');
            else if(index===3) done=!byId('craft-panel').hidden;
            else if(index===10) done=craftFinished(item.id);
            else done=selected;
            highlightTarget(item.id,(index===1 || index===2) && selected?byId('collect-item'):undefined);
        }
        if(done && success){
            confirmed=true;
            highlightTarget();
            continueGuide.hidden=false;
            typeLine(bubble.querySelector('p'),success);
            return;
        }
    }
    let restoreAt=0;
    function updateGuide(dt){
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
            typeTick(delta);
            if(index===2){
                const crossing=transit()/1000,seconds=elapsed-1;
                if(seconds<0) film.draw(1,elapsed<0?(fightApproach+elapsed)/5:1+elapsed,delta,true);
                else if(seconds<crossing) film.draw(2,seconds/crossing,delta,true);
                else if(seconds<crossing+2) film.draw(3,(seconds-crossing)/2,delta,true);
                else show(3);
            }else{
                const t=index===0?elapsed:index===3?1:Math.min(1,elapsed/story[index][3]);
                film.draw(index,t,delta,false);
            }
            return true;
        }catch(error){fallback(error);return false;}
    }
    function actorFor(player,design,j){
        const character=survivor(player,design),mesh=new THREE.Group();
        mesh.add(character.root);
        return {id:'arrival-'+j,mesh,character,runPhase:0,runAmp:0};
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
                lens.fov=close?34:45;
                lens.updateProjectionMatrix();
                const actor=party[speaker??2],bubble=name.parentElement;
                if(i===2){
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
        return {draw,dispose(){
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
    return {register,start,render,canReplay,replay,updateGuide,powerLost,guided};
})();
