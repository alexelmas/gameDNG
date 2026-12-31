// Los vínculos son por cuenta. Cada lado guarda la clave pública del personaje que conoció.
let socialState = {};
let friendExpiryTimer;

function friendStatus(message, error=false) {
    const status=document.getElementById('friend-status');
    status.textContent=message;
    status.classList.toggle('error',error);
}

function connectFriends() {
    const search=document.getElementById('friend-search');
    search.onsubmit=async event=>{
        event.preventDefault();
        const input=search.querySelector('input');
        const name=input.value.trim();
        if (!name) return;
        const button=search.querySelector('button');
        if (button.disabled) return;
        button.disabled=true;
        let sending=false;
        friendStatus('Buscando personaje…');
        try {
            const key=accountKeyFor(name);
            const peer=(await db.ref('accounts/'+key+'/ownerUserId').once('value')).val();
            if (!peer) return friendStatus('No se encontró ese personaje.',true);
            if (peer===currentUser.id) return friendStatus('Ese personaje es de tu cuenta.',true);
            const link=socialState.links?.[peer];
            if (link) return friendStatus(link.accepted?'Ya son amigos.':'Ya hay una solicitud pendiente.');
            sending=true;
            await saveFriend(peer,key,false);
            input.value='';
            friendStatus('Solicitud enviada a '+name+'.');
        } catch (error) {
            const action=sending?'enviar la solicitud':'buscar el personaje';
            if (/permission.denied/i.test(error.code || error.message)) {
                friendStatus('Firebase no permite '+action+'. Revisá los permisos de Amigos.',true);
            } else {
                friendStatus('No se pudo '+action+'. Revisá la conexión e intentá de nuevo.',true);
            }
        } finally {
            button.disabled=false;
        }
    };
    db.ref('social/'+currentUser.id).on('value',snapshot=>{
        socialState=snapshot.val()||{};
        renderFriends();
    },()=>friendStatus('No se pudo cargar la lista de amigos. Revisá los permisos de Firebase.',true));
}

function saveFriend(peer,key,accepted) {
    const uid=currentUser.id;
    const from=accepted?peer:uid;
    return db.ref().update({
        ['social/'+uid+'/links/'+peer]:{key,from,accepted},
        ['social/'+peer+'/links/'+uid]:{key:accountKeyFor(myName),from,accepted}
    });
}

function removeFriendUpdates(uid,peer) {
    return {
        ['social/'+uid+'/links/'+peer]:null, ['social/'+peer+'/links/'+uid]:null,
        ['social/'+uid+'/refugeInvites/'+peer]:null, ['social/'+peer+'/refugeInvites/'+uid]:null,
        ['social/'+uid+'/invites/'+peer]:null, ['social/'+peer+'/invites/'+uid]:null
    };
}

async function socialCleanup(uid) {
    const data=(await db.ref('social/'+uid).once('value')).val()||{};
    const updates={};
    for (const peer of new Set([...Object.keys(data.links||{}),...Object.keys(data.invites||{})])) {
        Object.assign(updates,removeFriendUpdates(uid,peer));
    }
    return updates;
}

async function inviteFriend(peer) {
    if (!gameReady || !socialState.links?.[peer]?.accepted || !activeDungeonId) return;
    if(Dungeon.isLobby(activeDungeonId)){
        if(activeDungeonId===Dungeon.lobby(myId)) return inviteToRefuge(peer);
        return;
    }
    const room=(await db.ref('dungeonCatalog/'+activeDungeonId).once('value')).val();
    if (!room?.members?.[myId]) return friendStatus('Todavía no estás en la mazmorra.',true);
    if (Object.values(room.members).some(member=>member.userId===peer)) return friendStatus('Ya está en tu mazmorra.');
    if (Object.keys(room.members).length>=5) return friendStatus('La mazmorra está llena.',true);
    await db.ref('social/'+peer+'/invites/'+currentUser.id).set({
        room:activeDungeonId, name:room.name, member:myId, expires:serverNow()+120000
    });
    friendStatus('Invitación enviada. Dura 2 minutos.');
}

async function acceptInvite(peer,invite) {
    const room=(await db.ref('dungeonCatalog/'+invite.room).once('value')).val();
    if (!socialState.links?.[peer]?.accepted || invite.expires<=serverNow() ||
        room?.members?.[invite.member]?.userId!==peer) {
        await dismissInvite(peer);
        return friendStatus('La invitación ya no está disponible.',true);
    }
    if (!gameReady || !activeCharacterAccount) return friendStatus('Esperá a que termine la carga.');
    if (activeDungeonId===invite.room) {
        await dismissInvite(peer);
        return friendStatus('Ya estás en esa mazmorra.');
    }
    await joinDungeon(invite.room,activeCharacterAccount,friendStatus,()=>dismissInvite(peer));
}

function dismissInvite(peer) {
    return db.ref('social/'+currentUser.id+'/invites/'+peer).remove();
}

function renderFriends() {
    const uid=currentUser.id,links=socialState.links||{};
    const list=document.getElementById('friend-list');
    const toggle=document.getElementById('friends-toggle');
    list.replaceChildren();
    let count=0, nextExpiry=Infinity;
    const sections=new Map();
    function entry(section,text,actions) {
        if (!sections.has(section)) {
            const title=document.createElement('h4');
            title.textContent=section;
            const block=document.createElement('div');
            sections.set(section,block);
            list.append(title,block);
        }
        const row=document.createElement('div'), label=document.createElement('span');
        row.className='friend-entry';
        label.textContent=text;
        row.append(label);
        for (const [caption,run] of actions) {
            const button=document.createElement('button');
            button.textContent=caption;
            button.onclick=async()=>{
                button.disabled=true;
                friendStatus('');
                try { await run(); }
                catch { friendStatus('No se pudo completar la acción.',true); }
                finally { button.disabled=false; }
            };
            row.append(button);
        }
        sections.get(section).append(row);
    }
    const nameOf=link=>decodeURIComponent(link.key);
    const now=serverNow();
    for (const [peer,invite] of Object.entries(socialState.invites||{})) {
        if (!links[peer]?.accepted || invite.expires<=now) continue;
        nextExpiry=Math.min(nextExpiry,invite.expires);
        count++;
        entry('Invitaciones',nameOf(links[peer])+' · '+invite.name,[
            ['Entrar',()=>acceptInvite(peer,invite)],['Rechazar',()=>dismissInvite(peer)]
        ]);
    }
    for(const [peer,invite] of Object.entries(socialState.refugeInvites||{})){
        if(!links[peer]?.accepted || invite.expires<=now) continue;
        nextExpiry=Math.min(nextExpiry,invite.expires);
        count++;
        const ref=db.ref('social/'+uid+'/refugeInvites/'+peer);
        entry('Invitaciones','Refugio de '+invite.name,[
            ['Visitar',()=>acceptRefuge(peer,invite,ref)],['Rechazar',()=>ref.remove()]
        ]);
    }
    clearTimeout(friendExpiryTimer);
    if (Number.isFinite(nextExpiry)) friendExpiryTimer=setTimeout(renderFriends,nextExpiry-now+50);
    for (const [peer,link] of Object.entries(links)) {
        const name=nameOf(link);
        const remove=()=>db.ref().update(removeFriendUpdates(uid,peer));
        if (link.accepted) {
            const actions=[];
            if(activeDungeonId===Dungeon.lobby(myId)) actions.push(['Invitar al refugio',()=>inviteFriend(peer)]);
            else if (activeDungeonId && !Dungeon.isLobby(activeDungeonId)) actions.push(['Invitar',()=>inviteFriend(peer)]);
            actions.push(['Quitar',()=>window.confirm('¿Quitar a '+name+' de tus amigos?') && remove()]);
            entry('Amigos',name,actions);
        } else if (link.from===uid) {
            entry('Enviadas',name,[['Cancelar',remove]]);
        } else {
            count++;
            entry('Solicitudes',name,[['Aceptar',()=>saveFriend(peer,link.key,true)],['Rechazar',remove]]);
        }
    }
    if (!list.childElementCount) list.textContent='Todavía no agregaste amigos.';
    toggle.textContent=count?'AMIGOS ('+count+')':'AMIGOS';
    toggle.classList.toggle('pending',count>0);
}


// Compartir solo la apariencia de los objetos colocados, nunca el inventario.
function refugeView(objects,tiles,heights,textures,locks){
    const structures={};
    for(const o of Object.values(objects)){
        if(!o?.defId || o.location?.type!=='world' || o.expiresAt>0) continue;
        const {x=0,y=0,z=0,rot=0}=o.location;
        structures[o.id]={id:o.id,defId:o.defId,location:{type:'world',x,y,z,rot}};
    }
    return {structures,tiles,heights,textures,locks};
}
const refugeSessions=new Map();
async function inviteToRefuge(peer){
    const uid=currentUser.id,ref=db.ref('visits/'+uid+'/'+peer);
    const invite=db.ref('social/'+peer+'/refugeInvites/'+uid);
    if(refugeSessions.has(peer)) return friendStatus('Ya hay una visita o invitación pendiente.');
    const expires=serverNow()+120000;
    const view=()=>refugeView(instances,floorTiles,floorHeights,floorTextures,gateLocks);
    const position=()=>{const {x,y,z}=players[myId];return {x,y:y||0,z};};
    await ref.onDisconnect().remove();
    await invite.onDisconnect().remove();
    await ref.set({expires,host:{id:myId,name:myName,...position()},map:view()});
    await invite.set({expires,name:myName});
    friendStatus('Invitación al refugio enviada. Dura 2 minutos.');
    const guest=ref.child('guest');
    let actor,previous='',lastMap='',lastCheck=0;
    function close(){
        clearInterval(timer);
        guest.off('value',receive);
        if(actor) scene.remove(actor.mesh);
        refugeSessions.delete(peer);
        ref.remove().catch(()=>{});
        invite.remove().catch(()=>{});
    }
    function receive(snap){
        const p=snap.val();
        if(!p){if(actor) close();return;}
        if(!actor){
            const id='visit_'+peer;
            addPlayer({id,name:p.name,health:1,maxHealth:1,x:p.x,z:p.z});
            actor=players[id];
            delete players[id]; // El visitante no participa en el combate ni en el reparto.
            actor.healthBar.sprite.visible=false;
            if(!globalThis.Expedition?.active) showToast(p.name+' llegó a tu refugio.','info');
        }
        actor.x=p.x;actor.z=p.z;
        actor.y=terrainHeightAt(p.x,p.z);
        actor.mesh.position.set(actor.x,actor.y,actor.z);
    }
    const timer=setInterval(()=>{
        if(!socialState.links?.[peer]?.accepted || (!actor && serverNow()>expires)) return close();
        if(!actor) return;
        const pos=position(),key=JSON.stringify(pos);
        if(previous!==key){previous=key;ref.child('host').update(pos).catch(close);}
        if(serverNow()-lastCheck>2000){
            lastCheck=serverNow();
            const map=view(),value=JSON.stringify(map);
            if(value!==lastMap){lastMap=value;ref.child('map').set(map).catch(close);}
        }
    },150);
    refugeSessions.set(peer,()=>{if(actor) updatePlayerAnimation(actor,frameDelta);});
    guest.on('value',receive,close);
}
async function acceptRefuge(peer,invite,ref){
    if(!gameReady || !activeCharacterAccount || tradingNow) return friendStatus('Esperá a que termine la carga.');
    const path='visits/'+peer+'/'+currentUser.id;
    const expires=(await db.ref(path+'/expires').once('value')).val();
    if(!socialState.links?.[peer]?.accepted || expires!==invite.expires || expires<=serverNow()){
        await ref.remove();
        return friendStatus('La visita ya no está disponible.',true);
    }
    await syncDungeonBagToUniversal(myId,activeDungeonId);
    await ref.remove();
    sessionStorage.setItem('reset_pending_lobby_entry',JSON.stringify({accountKey:activeCharacterAccount.key,peer,expires}));
    window.location.reload();
}
async function startRefugeVisit(account,entry){
    const ref=db.ref('visits/'+entry.peer+'/'+currentUser.id);
    const data=(await ref.once('value')).val();
    if(!data?.host || data.expires!==entry.expires || data.expires<=serverNow()) return startCharacterInLobby(account);
    myId=account.id;myName=account.name;myRole=account.role;
    activeCharacterAccount=account;
    activeDungeonId='visit_'+entry.peer;
    setWelcomeScene(false);
    await initGame({ref,data});
}
async function renderRefugeVisit({ref,data}){
    const guest=ref.child('guest');
    let leaving=false;
    function leave(){
        if(leaving) return;
        leaving=true;
        sessionStorage.setItem('reset_pending_lobby_entry',JSON.stringify({accountKey:activeCharacterAccount.key}));
        window.location.reload();
    }
    document.getElementById('ui').hidden=true;
    const back=document.createElement('button');
    back.textContent='Refugio de '+data.host.name+' · Volver a mi refugio';
    back.style.cssText='position:fixed;left:50%;transform:translateX(-50%);top:14px;z-index:100';
    document.body.append(back);
    back.onclick=leave;
    window.addEventListener('keydown',e=>{if(e.key==='Escape') leave();});
    window.addEventListener('resize',()=>{
        camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);
    });
    await loadCharacterTemplate();
    const saved=(await db.ref('defs/items').once('value')).val()||{};
    defs={...withStarterGear(saved),...Astra.catalog};
    function mapWorld(map){
        if(!map) return leave();
        floorTiles=map.tiles||{};floorHeights=map.heights||{};floorTextures=map.textures||{};gateLocks=map.locks||{};
        floorHeightsVersion++;
        instances=map.structures||{};
        items=Object.fromEntries(Object.values(instances).map(o=>[o.id,runtimeItem(o)]));
        updateFloorTiles();updateWorldItemMeshes();
    }
    mapWorld(data.map);
    const pos=characterEntryPoint();
    addPlayer({...data.host,health:1,maxHealth:1});
    addPlayer({id:myId,name:myName,role:myRole,...pos,health:1,maxHealth:1});
    refreshDesert(scene,players[myId],floorTiles,floorHeights);
    await guest.onDisconnect().remove();
    try{await guest.set({name:myName,x:pos.x,z:pos.z});}catch{return leave();}
    myRef={update:p=>{if(Number.isFinite(p.x)) guest.update({x:p.x,z:p.z}).catch(leave);}};
    ref.child('host').on('value',snap=>{
        const p=snap.val();
        if(!p) return leave();
        Object.assign(players[data.host.id],{targetX:p.x,targetY:p.y||0,targetZ:p.z});
    },leave);
    ref.child('map').on('value',snap=>mapWorld(snap.val()),leave);
    function walk(event){
        event.preventDefault();
        mouseNdc.set(event.clientX/innerWidth*2-1,1-event.clientY/innerHeight*2);
        const point=groundHitPoint();
        if(point) setMoveTarget(point);
    }
    renderer.domElement.addEventListener('click',walk);
    renderer.domElement.addEventListener('contextmenu',walk);
    renderer.domElement.addEventListener('wheel',onCanvasWheel,{passive:false});
    hideGameLoading();
    function frame(){
        if(leaving) return;
        frameDelta=Math.min(clock.getDelta(),.1);
        updateMovement();updateRemotePlayers();
        const me=players[myId];
        for(const p of Object.values(players)) updatePlayerAnimation(p,frameDelta);
        sight.update(me);animateGates(frameDelta);animateFloorDetails();updateWorldItemScale();
        const d=CAMERA_DIAGONAL*cameraZoom;
        camera.position.set(me.x+d,me.y+35*cameraZoom,me.z+d);
        camera.lookAt(me.x,me.y,me.z);
        sight.render(scene,camera,renderer);
        requestAnimationFrame(frame);
    }
    frame();
}
