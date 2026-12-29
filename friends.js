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
    if (!gameReady || !socialState.links?.[peer]?.accepted || !activeDungeonId || Dungeon.isLobby(activeDungeonId)) return;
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
    clearTimeout(friendExpiryTimer);
    if (Number.isFinite(nextExpiry)) friendExpiryTimer=setTimeout(renderFriends,nextExpiry-now+50);
    for (const [peer,link] of Object.entries(links)) {
        const name=nameOf(link);
        const remove=()=>db.ref().update(removeFriendUpdates(uid,peer));
        if (link.accepted) {
            const actions=[];
            if (activeDungeonId && !Dungeon.isLobby(activeDungeonId)) actions.push(['Invitar',()=>inviteFriend(peer)]);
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
