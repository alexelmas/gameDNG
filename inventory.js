// Las instancias de combate son de la sala. El orden, los atajos y las
// referencias a definiciones pertenecen al personaje, incluso con la barra vacía.
function packActionBar(characterId,slots,records,updates={}) {
    const saved={version:1,slots:{}};
    const prefix='spell_'+characterId+'_';
    for (const [index,entry] of Object.entries(slots||{})) {
        const id=entry?.itemId;
        if (!id) continue;
        const record=updates['instances/items/'+id] || records[id];
        if (record && record.ownerId!==characterId) continue;
        const defId=record?.defId || (id.startsWith(prefix) ? id.slice(prefix.length) : null);
        if (defId) saved.slots[index]={itemId:id,key:barKey(entry.key),defId};
    }
    return saved;
}

function starterActionBar(characterId,role,catalog) {
    const player={role,level:1};
    const spells=Object.entries(catalog)
        .filter(([,d])=>d?.kind==='skill' && d.skillRole && canUseSpell(d,player))
        .sort(([,a],[,b])=>a.unlockLevel-b.unlockLevel || a.name.localeCompare(b.name));
    // Respetar el Golpe configurado en el catálogo si ya existe.
    const melee=spells.find(([id,d])=>id!=='astra-golpe' && (d.punch || /^golpe\b/i.test(d.name)));
    const charge=spells.find(([id,d])=>id==='astra-carga' || d.targetMode==='charge' || /^arremetida$/i.test(d.name));
    // Usar primero los hechizos del catálogo del administrador si están habilitados.
    const named=(name,fallback)=>spells.find(([id,d])=>id!==fallback &&
        d.name.trim().localeCompare(name,'es',{sensitivity:'base'})===0)?.[0] || fallback;
    const preferred=role==='caster' ? [named('Pulso','astra-pulso'),named('Área gélida','astra-area-gelida'),'astra-liberacion'] :
        role==='tanque' ? [melee?.[0] || 'astra-golpe',charge?.[0]] :
        role==='healer' ? ['astra-pulso-vital','astra-amparo'] : [];
    const priority=id=>preferred.includes(id)?preferred.indexOf(id):preferred.length;
    const ordered=spells.filter(([id])=>!melee || id!=='astra-golpe')
        .sort(([a],[b])=>priority(a)-priority(b));
    const slots=ordered.slice(0,3).map(([id],i)=>({itemId:'spell_'+characterId+'_'+id,key:'qwe'[i]}));
    return packActionBar(characterId,slots,{});
}

function actionBarPatch(slots,updates={}) {
    updates['players/'+myId+'/actionBar']=slots;
    updates['playerInventoryState/'+myId+'/actionBar']=packActionBar(myId,slots,instances,updates);
    return updates;
}

function isSkillInstance(item) {
    return item?.kind==='skill' || item?.id?.startsWith('spell_') || defs[item?.defId]?.kind==='skill';
}

function restoreActionBar(characterId,dungeonId,saved,roomItems,updates) {
    const root='dungeonData/'+dungeonId+'/';
    const slots={};
    for (const [index,entry] of Object.entries(saved.slots||{})) {
        if (!entry?.defId || !entry.itemId) continue;
        const id=entry.itemId;
        const record=roomItems[id];
        if (record && record.ownerId!==characterId) continue;
        slots[index]={itemId:id,key:barKey(entry.key)};
        updates[root+'instances/items/'+id]={id,ownerId:characterId,defId:entry.defId,
            kind:'skill',equipped:true,slot:0,location:{type:'inventory'}};
    }
    updates[root+'players/'+characterId+'/actionBar']=slots;
}

function isInventoryBagItem(item, characterId) {
    return !!item && item.ownerId === characterId && !item.equipped && Number(item.slot) >= 0 && (!item.location || item.location.type === 'inventory');
}

async function syncDungeonBagToUniversal(characterId, dungeonId) {
    if (!characterId || !dungeonId || !db) return {};
    const snapshot = await db.ref('dungeonData/' + dungeonId + '/instances/items').once('value');
    const bag = {};
    const equipment = {};
    Object.entries(snapshot.val() || {}).forEach(([id, item]) => {
        if (isInventoryBagItem(item, characterId)) {
            bag[id] = Object.assign({}, item, { id: item.id || id, ownerId: characterId, equipped: false, location: { type: 'inventory' } });
        } else if (item && item.ownerId === characterId && item.equipped && !isSkillInstance(item)) {
            equipment[id] = Object.assign({}, item, { id: item.id || id, ownerId: characterId, equipped: true });
        }
    });
    await Promise.all([
        db.ref('playerInventories/' + characterId).set(bag),
        db.ref('playerEquipment/' + characterId).set(equipment),
        db.ref('playerInventoryState/' + characterId + '/initialized').set(true)
    ]);
    if (universalBagOwnerId === characterId) universalBag = bag;
    if (universalEquipmentOwnerId === characterId) universalEquipment = equipment;
    return bag;
}

function syncActiveInstanceToUniversal(instanceId, instance) {
    if (!window._gameStarted || !myId || !instanceId) return;
    if (pendingShopItems.has(instanceId)) return;
    if (instance?.ownerId !== myId && !universalBag[instanceId] && !universalEquipment[instanceId]) return;
    const path = 'playerInventories/' + myId + '/' + instanceId;
    if (isInventoryBagItem(instance, myId)) {
        const record = Object.assign({}, instance, { id: instance.id || instanceId, ownerId: myId, equipped: false, location: { type: 'inventory' } });
        db.ref(path).set(record).catch((error) => console.warn('No se pudo sincronizar la mochila universal.', error));
        if (universalBagOwnerId === myId) universalBag[instanceId] = record;
    } else {
        db.ref(path).remove().catch((error) => console.warn('No se pudo sincronizar la mochila universal.', error));
        if (universalBagOwnerId === myId) delete universalBag[instanceId];
    }
    if (instance && instance.ownerId === myId && instance.equipped && !isSkillInstance(instance)) {
        universalEquipmentOwnerId = myId;
        universalEquipment[instanceId] = instance;
        db.ref('playerEquipment/' + myId + '/' + instanceId).set(instance).catch((error) => console.warn('No se pudo sincronizar el equipo universal.', error));
    } else if (universalEquipmentOwnerId === myId) {
        delete universalEquipment[instanceId];
        db.ref('playerEquipment/' + myId + '/' + instanceId).remove().catch((error) => console.warn('No se pudo sincronizar el equipo universal.', error));
    }
    if (universalBagOwnerId === myId) {
        if (isStartScreenOpen()) renderStartShop();
    }
}

async function syncUniversalBagToDungeon(characterId, dungeonId) {
    if (!characterId || !dungeonId || !db) return;
    const bagRef = db.ref('playerInventories/' + characterId);
    const equipmentRef = db.ref('playerEquipment/' + characterId);
    const state='playerInventoryState/'+characterId+'/';
    const room='dungeonData/'+dungeonId+'/';
    const [bagSnapshot, equipmentSnapshot, roomSnapshot, initialized, barSnapshot, previous, quickSnapshot] = await Promise.all([
        bagRef.once('value'),
        equipmentRef.once('value'),
        db.ref('dungeonData/' + dungeonId + '/instances/items').once('value'),
        db.ref(state+'initialized').once('value'),
        db.ref(state+'actionBar').once('value'),
        db.ref(room+'players/'+characterId+'/actionBar').once('value'),
        db.ref(state+'consumables').once('value')
    ]);
    let bag = bagSnapshot.val();
    let equipment = equipmentSnapshot.val();
    const roomItems = roomSnapshot.val() || {};
    const previousSlots=previous.val()||{};
    const oldIds=new Set(Object.values(previousSlots).map(entry=>entry?.itemId));
    const updates={};
    let saved=barSnapshot.val();
    if (!saved) {
        const legacy=packActionBar(characterId,previousSlots,roomItems);
        if (Object.keys(legacy.slots).length) {
            saved=legacy;
            updates[state+'actionBar']=legacy;
        }
    }
    if (!initialized.val() && !bagSnapshot.exists()) {
        bag = {};
        Object.entries(roomItems).forEach(([id, item]) => {
            if (isInventoryBagItem(item, characterId)) bag[id] = Object.assign({}, item, { id: item.id || id, location: { type: 'inventory' } });
        });
        if (Object.keys(bag).length) await bagRef.set(bag);
    }
    if (!initialized.val() && !equipmentSnapshot.exists()) {
        equipment = Object.fromEntries(Object.entries(roomItems).filter(([id, item]) => !oldIds.has(id) && item && item.ownerId === characterId && item.equipped && !isSkillInstance(item)));
        if (Object.keys(equipment).length) await equipmentRef.set(equipment);
    }
    await db.ref('playerInventoryState/' + characterId + '/initialized').set(true);
    bag = bag || {};
    equipment = equipment || {};
    Object.entries(roomItems).forEach(([id, item]) => {
        if (isInventoryBagItem(item, characterId) && !bag[id]) updates['dungeonData/' + dungeonId + '/instances/items/' + id] = null;
    });
    const shortcuts=quickSnapshot.val()||{};
    Object.entries(bag).forEach(([id, item]) => {
        const quick=consumableSlotFor(item.defId,shortcuts);
        if(quick!==null && item.slot!==quick){
            item={...item,slot:quick};
            updates['playerInventories/'+characterId+'/'+id+'/slot']=quick;
        }
        updates['dungeonData/' + dungeonId + '/instances/items/' + id] = Object.assign({}, item, { id: item.id || id, ownerId: characterId, equipped: false, location: { type: 'inventory' } });
    });
    Object.entries(roomItems).forEach(([id, item]) => {
        if (item && item.ownerId === characterId && item.equipped && !oldIds.has(id) && !isSkillInstance(item) && !equipment[id]) updates['dungeonData/' + dungeonId + '/instances/items/' + id] = null;
    });
    Object.entries(equipment).forEach(([id, item]) => {
        if (isSkillInstance(item) || oldIds.has(id)) return;
        updates['dungeonData/' + dungeonId + '/instances/items/' + id] = Object.assign({}, item, { id: item.id || id, ownerId: characterId, equipped: true });
    });
    if (saved) restoreActionBar(characterId,dungeonId,saved,roomItems,updates);
    if (Object.keys(updates).length) await db.ref().update(updates);
}

async function loadUniversalBag(characterId, syncActiveDungeon) {
    if (!characterId || !db) return;
    if (syncActiveDungeon && window._gameStarted && activeDungeonId && myId === characterId) {
        await syncDungeonBagToUniversal(characterId, activeDungeonId);
    }
    const dungeonId = (myId===characterId && activeDungeonId) || Dungeon.lobby(characterId);
    const [snapshot, storedEquipmentSnapshot, equipmentSnapshot] = await Promise.all([
        db.ref('playerInventories/' + characterId).once('value'),
        db.ref('playerEquipment/' + characterId).once('value'),
        dungeonId ? db.ref('dungeonData/' + dungeonId + '/instances/items').once('value') : Promise.resolve(null)
    ]);
    let bag = snapshot.val() || {};
    const storedWallet = await db.ref('playerInventoryState/' + characterId + '/wallet').once('value');
    const initializedRef = db.ref('playerInventoryState/' + characterId + '/initialized');
    const initializedSnapshot = await initializedRef.once('value');
    if (!initializedSnapshot.val()) {
        let roomItems = (equipmentSnapshot && equipmentSnapshot.val()) || {};
        bag = Object.fromEntries(Object.entries(roomItems).filter(([, item]) => isInventoryBagItem(item, characterId)));
        if (Object.keys(bag).length) await db.ref('playerInventories/' + characterId).set(bag);
        await initializedRef.set(true);
    }
    let equipment = storedEquipmentSnapshot.val() || {};
    if (!initializedSnapshot.val() && !storedEquipmentSnapshot.exists()) {
        equipment = Object.fromEntries(Object.entries((equipmentSnapshot && equipmentSnapshot.val()) || {}).filter(([, item]) => item && item.ownerId === characterId && item.equipped && !isSkillInstance(item)));
        if (Object.keys(equipment).length) await db.ref('playerEquipment/' + characterId).set(equipment);
    }
    if (pendingDungeonAccount && pendingDungeonAccount.id === characterId) {
        walletOwner = characterId;
        wallet = storedWallet.val() || Dungeon.initialWallet();
        universalBagOwnerId = characterId;
        universalBag = bag;
        universalEquipmentOwnerId = characterId;
        universalEquipment = Object.fromEntries(Object.entries(equipment).map(([id, item]) => [id, Object.assign({ id: item.id || id }, item)]));
        renderStartShop();
    }
}

function queueUniversalBagLoad(characterId, syncActiveDungeon) {
    if (tradingNow || !characterId || universalBagLoadingId === characterId) return;
    universalBagLoadingId = characterId;
    loadUniversalBag(characterId, syncActiveDungeon).catch((error) => {
        console.error(error);
        const msg = document.getElementById('start-shop-msg');
        if (msg) msg.textContent = authMessage(error);
    }).finally(() => {
        if (universalBagLoadingId === characterId) universalBagLoadingId = '';
    });
}

async function persistUniversalBag(mirrorToDungeon) {
    const characterId = universalBagOwnerId;
    if (!characterId || !db) return;
    const bagRef = db.ref('playerInventories/' + characterId);
    await Promise.all([
        bagRef.set(universalBag),
        db.ref('playerInventoryState/' + characterId + '/initialized').set(true)
    ]);
    if (mirrorToDungeon && window._gameStarted && activeDungeonId && myId === characterId) {
        const updates = {};
        Object.entries(universalBag).forEach(([id, item]) => {
            updates['dungeonData/' + activeDungeonId + '/instances/items/' + id] = item;
        });
        if (Object.keys(updates).length) await db.ref().update(updates);
    }
    renderStartShop();
}

function purchaseUniversalItem(item) {
    return tradeWithShop(item.defId || item.id);
}
































async function moveUniversalBagItem(itemId, targetSlot) {
    const item = universalBag[itemId];
    if (!item || targetSlot < 0 || targetSlot >= universalCapacity()) return;
    const fromSlot = Number(item.slot);
    if (fromSlot === targetSlot) return;
    const other = Object.values(universalBag).find((entry) => entry.id !== itemId && Number(entry.slot) === targetSlot);
    item.slot = targetSlot;
    if (other) other.slot = fromSlot;
    await persistUniversalBag(true);
}

async function equipUniversalItem(itemId, targetSlot) {
    if (tradingNow) return;
    const characterId = universalBagOwnerId;
    const item = universalBag[itemId];
    const def = item && (defs[item.defId] || items[item.defId] || {});
    if (!characterId || !item || !def.armorPart) return;
    if(def.levelReq>1 || def.requirements){
        const room=(myId===characterId && activeDungeonId) || Dungeon.lobby(characterId);
        const player=players[characterId] || (await db.ref('dungeonData/'+room+'/players/'+characterId).once('value')).val() || {};
        if(characterId!==universalBagOwnerId || item!==universalBag[itemId] || tradingNow) return;
        if(!canUseItemByLevel(def,player)) return;
    }
    if (equipCellsForPart(def.armorPart).indexOf(targetSlot) === -1) {
        showToast('Ese espacio no acepta esta pieza.');
        return;
    }
    const sourceSlot = Number(item.slot);
    if (!Number.isFinite(sourceSlot) || sourceSlot < 0 || sourceSlot >= universalCapacity()) return;
    const occupant = equippedAt(Object.values(universalEquipment),targetSlot);
    const oldItem = Object.assign({}, item);
    const oldOccupant = occupant && Object.assign({}, occupant);
    const nextItem = Object.assign({}, item, { equipped: true, slot: targetSlot, location: { type: 'inventory' } });
    const updates = {};
    updates['playerInventories/' + characterId + '/' + itemId] = null;
    updates['playerEquipment/' + characterId + '/' + itemId] = nextItem;
    delete universalBag[itemId];
    universalEquipment[itemId] = nextItem;
    if (occupant) {
        const returned = Object.assign({}, occupant, { equipped: false, slot: sourceSlot, location: { type: 'inventory' } });
        delete universalEquipment[occupant.id];
        universalBag[occupant.id] = returned;
        updates['playerEquipment/' + characterId + '/' + occupant.id] = null;
        updates['playerInventories/' + characterId + '/' + occupant.id] = returned;
    }
    if (window._gameStarted && activeDungeonId && myId === characterId) {
        updates['dungeonData/' + activeDungeonId + '/instances/items/' + itemId] = nextItem;
        if (occupant) updates['dungeonData/' + activeDungeonId + '/instances/items/' + occupant.id] = universalBag[occupant.id];
    }
    try {
        await db.ref().update(updates);
        renderStartShop();
        showToast('Objeto equipado.', 'info');
    } catch (error) {
        delete universalEquipment[itemId];
        universalBag[itemId] = oldItem;
        if (oldOccupant) {
            delete universalBag[oldOccupant.id];
            universalEquipment[oldOccupant.id] = oldOccupant;
        }
        renderStartShop();
        console.error(error);
        showToast(authMessage(error));
    }
}

async function unequipUniversalItem(itemId, targetSlot) {
    const characterId = universalEquipmentOwnerId;
    const item = universalEquipment[itemId];
    if (!characterId || !item) return;
    const used = new Set(Object.values(universalBag).map((entry) => Number(entry.slot)));
    const freeSlot = targetSlot >= 0 && targetSlot < universalCapacity() && !used.has(targetSlot)
        ? targetSlot
        : Array.from({ length: universalCapacity() }, (_, index) => index).find((slot) => !used.has(slot));
    if (freeSlot === undefined) { showToast('Mochila llena.'); return; }
    const returned = Object.assign({}, item, { equipped: false, slot: freeSlot, location: { type: 'inventory' } });
    const oldItem = Object.assign({}, item);
    const updates = {};
    updates['playerEquipment/' + characterId + '/' + itemId] = null;
    updates['playerInventories/' + characterId + '/' + itemId] = returned;
    if (window._gameStarted && activeDungeonId && myId === characterId) {
        updates['dungeonData/' + activeDungeonId + '/instances/items/' + itemId] = returned;
    }
    delete universalEquipment[itemId];
    universalBag[itemId] = returned;
    try {
        await db.ref().update(updates);
        renderStartShop();
        showToast('Objeto guardado en la mochila.', 'info');
    } catch (error) {
        delete universalBag[itemId];
        universalEquipment[itemId] = oldItem;
        renderStartShop();
        console.error(error);
        showToast(authMessage(error));
    }
}
















function handleUniversalBagDrop(event, slot) {
    if (tradingNow) return;
    event.preventDefault();
    let payload;
    try { payload = JSON.parse(event.dataTransfer.getData('text/plain')); } catch (error) { return; }
    if (payload.from === 'universal-bag') {
        moveUniversalBagItem(payload.itemId, slot).catch((error) => showToast(authMessage(error)));
    } else if (payload.from === 'universal-equipment') {
        unequipUniversalItem(payload.itemId, slot).catch((error) => showToast(authMessage(error)));
    } else if (payload.from === 'universal-shop') {
        const defId = payload.defId;
        const source = defs[defId] || items[defId];
        if (!source) return;
        const msg = document.getElementById('start-shop-msg');
        if (!pendingDungeonAccount) {
            if (msg) msg.textContent = 'Selecciona un personaje antes de comprar.';
            return;
        }
        if (universalBagOwnerId !== pendingDungeonAccount.id || universalBagLoadingId === pendingDungeonAccount.id) {
            queueUniversalBagLoad(pendingDungeonAccount.id, true);
            if (msg) msg.textContent = 'Cargando la mochila del personaje...';
            return;
        }
        purchaseUniversalItem(source);


    }
}

function universalItem(record) {
    const def=defs[record.defId];
    if(!def?.armorPart) return {...def,...record,instId:record.id};
    return {...def,id:record.id,instId:record.id,slot:record.slot,stackCount:record.stackCount,equipped:!!record.equipped};
}

function makeUniversalBagSlot(slot, record) {
    const cell = document.createElement('div');
    const item = record ? universalItem(record) : null;
    cell.className = 'slot';
    applySlotBackground(cell, 'bag', slot, !!item);
    if (item) {
        setItemTooltip(cell,item);
        appendSlotIcon(cell, item);
        if (item.stackable || Number(item.stackCount) > 1) {
            const badge = document.createElement('div');
            badge.className = 'slot-stack';
            badge.textContent = 'x' + Math.max(1, Number(item.stackCount) || 1);
            cell.appendChild(badge);
        }
        cell.draggable = true;
        cell.addEventListener('dragstart', (event) => {
            event.dataTransfer.setData('text/plain', JSON.stringify({ itemId: record.id, from: 'universal-bag', slot: slot }));
            event.dataTransfer.effectAllowed = 'move';
        });
        cell.addEventListener('dblclick', () => {
            const def = defs[record.defId] || items[record.defId] || item;
            if(window._gameStarted && myId===universalBagOwnerId && items[recycleMachine]?.recycler &&
                !document.getElementById('recycler-panel').hidden) return quickRecycle(items[record.id]);
            if (isCapsule(def)) {
                if (window._gameStarted && myId===universalBagOwnerId) return useCapsule(record.id);
                return showToast('Usa la cápsula en la mochila dentro del juego.');
            }
            const compatibleSlots = equipCellsForPart(def.armorPart);
            if (!compatibleSlots.length) {
                showToast('Este objeto no se puede equipar.');
                return;
            }
            const equipped = Object.values(universalEquipment);
            const currentSlot = equipped.find((entry) => (defs[entry.defId]?.armorPart || entry.armorPart) === def.armorPart && compatibleSlots.includes(Number(entry.slot)));
            const occupied = new Set(equipped.map((entry) => Number(entry.slot)));
            const targetSlot = currentSlot
                ? Number(currentSlot.slot)
                : (compatibleSlots.find((candidate) => !occupied.has(candidate)) ?? compatibleSlots[0]);
            equipUniversalItem(record.id, targetSlot);
        });
    }
    cell.addEventListener('dragover', (event) => event.preventDefault());
    cell.addEventListener('drop', (event) => handleUniversalBagDrop(event, slot));
    return cell;
}

function renderUniversalEquipment() {
    const zone = document.getElementById('start-shop-equipped');
    if (!zone) return;
    zone.textContent = '';
    const accountId = pendingDungeonAccount && pendingDungeonAccount.id;
    for (let slot = 0; slot < EQUIP_SLOT_COUNT; slot++) {
        if (!EQUIP_BODY_CELLS[slot].part) { zone.append(equipmentGap()); continue; }
        const record = accountId && universalEquipmentOwnerId === accountId
            ? equippedAt(Object.values(universalEquipment),slot)
            : null;
        const item = record ? universalItem(record) : null;
        const cell = document.createElement('div');
        cell.className = 'slot';
        applySlotBackground(cell, 'equip', slot, !!item);
        if (item) {
            setItemTooltip(cell,{...item,equipped:true});
            appendSlotIcon(cell, item);
            cell.draggable = true;
            cell.addEventListener('dragstart', (event) => {
                event.dataTransfer.setData('text/plain', JSON.stringify({ itemId: record.id, from: 'universal-equipment', slot: slot }));
                event.dataTransfer.effectAllowed = 'move';
            });
        }
        cell.addEventListener('dragover', (event) => event.preventDefault());
        cell.addEventListener('drop', (event) => {
            event.preventDefault();
            let payload;
            try { payload = JSON.parse(event.dataTransfer.getData('text/plain')); } catch (error) { return; }
            if (payload.from === 'universal-bag') equipUniversalItem(payload.itemId, slot);
        });
        zone.appendChild(cell);
    }
}

function renderUniversalBag() {
    const zone = document.getElementById('start-shop-bag');
    if (!zone) return;
    zone.textContent = '';
    const accountId = pendingDungeonAccount && pendingDungeonAccount.id;
    if (!accountId || universalBagOwnerId !== accountId) {
        for (let slot = 0; slot < Dungeon.capacity([],defs); slot++) zone.appendChild(makeUniversalBagSlot(slot, null));
        return;
    }
    const capacity=universalCapacity();
    const count=visibleCapacity(Object.values(universalBag),capacity);
    for (let slot = 0; slot < count; slot++) {
        const record = Object.values(universalBag).find((entry) => Number(entry.slot) === slot);
        const cell=makeUniversalBagSlot(slot, record);
        if(slot>=capacity) cell.classList.add('overflow-slot');
        zone.appendChild(cell);
    }
}

// Mantener la categoría elegida cuando se actualiza el saldo o el catálogo.
function shopCategoryItems(stock, tabsId, refresh) {
    const tabs=document.getElementById(tabsId);
    const panelId=tabsId.replace('-category','-window');
    const panel=document.getElementById(panelId);
    const groups=new Map();
    for (const item of stock) {
        const category=itemCategory(item,item.kind);
        if (!groups.has(category)) groups.set(category,[]);
        groups.get(category).push(item);
    }
    const names=[...groups.keys()].sort((a,b)=>a.localeCompare(b,'es'));
    const signature=JSON.stringify(names.map(name=>[name,groups.get(name).length]));
    if (tabs.dataset.groups!==signature) {
        tabs.dataset.groups=signature;
        tabs.hidden=!names.length;
        if (!groups.has(tabs.dataset.category)) tabs.dataset.category=names[0] || '';
        tabs.replaceChildren(...names.map((name,index)=>{
            const tab=document.createElement('button');
            tab.type='button';
            tab.id=tabsId+'-'+index;
            tab.value=name;
            tab.textContent=name+' ('+groups.get(name).length+')';
            tab.setAttribute('role','tab');
            tab.setAttribute('aria-controls',panelId);
            tab.onclick=()=>{
                if (tabs.dataset.category===name) return;
                tabs.dataset.category=name;
                refresh();
            };
            tab.onkeydown=event=>{
                const next={ArrowLeft:(index+names.length-1)%names.length,ArrowRight:(index+1)%names.length,
                    Home:0,End:names.length-1}[event.key];
                if (!Number.isInteger(next)) return;
                event.preventDefault();
                event.stopPropagation();
                tabs.children[next].focus();
                tabs.children[next].click();
            };
            return tab;
        }));
        if (!names.length) panel.removeAttribute('aria-labelledby');
    }
    for (const tab of tabs.children) {
        const active=tab.value===tabs.dataset.category;
        tab.tabIndex=active?0:-1;
        tab.setAttribute('aria-selected',String(active));
        if (active) panel.setAttribute('aria-labelledby',tab.id);
    }
    return groups.get(tabs.dataset.category) || [];
}

function renderStartShop() {
    const zone = document.getElementById('start-shop-window');
    const bagZone = document.getElementById('start-shop-bag');
    const equipmentZone = document.getElementById('start-shop-equipped');
    const msg = document.getElementById('start-shop-msg');
    if (!zone) return;
    document.getElementById('balance').textContent = pendingDungeonAccount && walletOwner === pendingDungeonAccount.id
        ? wallet.credits + ' CR' : '— CR';
    zone.textContent = '';
    zone.ondragover = (event) => event.preventDefault();
    zone.ondrop = (event) => {
        if (event.target !== zone) return;
        event.preventDefault();
        let payload;
        try { payload = JSON.parse(event.dataTransfer.getData('text/plain')); } catch (error) { return; }
        if (payload.from?.startsWith('universal-')) rejectSale();
        else handleDrop('shop', 0, payload);
    };
    if (bagZone) renderUniversalBag();
    if (equipmentZone) renderUniversalEquipment();
    const source = Object.keys(defs || {}).length ? defs : Object.fromEntries(
        Object.values(items || {}).filter((item) => item && item.isDef).map((item) => [item.defId || item.id, item])
    );
    const stock = Object.entries(source).filter(([,item])=>Astra.shopSpawn(item))
        .sort(([,a],[,b])=>Dungeon.price(a)-Dungeon.price(b))
        .map(([id, item], index) => Object.assign({}, item, { id: item.id || id, defId: item.defId || id, slot: index }));
    const list=shopCategoryItems(stock,'start-shop-category',renderStartShop);
    if (!list.length) {
        if (msg && Object.keys(source).length) msg.textContent = 'Todavía no hay artículos publicados.';
        if (!Object.keys(source).length && db) {
            watchCatalog();
        }
        return;
    }
    if (msg) {
        if (!pendingDungeonAccount) msg.textContent = 'Selecciona un personaje para usar el shop.';
        else if (universalBagOwnerId !== pendingDungeonAccount.id) msg.textContent = 'Cargando la mochila del personaje...';
        else msg.textContent = 'Clic o arrastra a la mochila para comprar.';
    }
    list.forEach((item, index) => {
        const cell = document.createElement('div');
        cell.className = 'slot';
        cell.onclick=()=>purchaseUniversalItem(item);
        applySlotBackground(cell, 'shop', index, true);
        setItemTooltip(cell,item);
        appendSlotIcon(cell, item);
        cell.dataset.itemId = item.id;
        cell.draggable = true;
        cell.addEventListener('dragstart', (event) => {
            event.dataTransfer.setData('text/plain', JSON.stringify({ from: 'universal-shop', defId: item.defId || item.id }));
            event.dataTransfer.effectAllowed = 'copy';
        });
        cell.addEventListener('dragover', (event) => event.preventDefault());
        cell.addEventListener('drop', (event) => {
            event.preventDefault();
            event.stopPropagation();
            let payload;
            try { payload = JSON.parse(event.dataTransfer.getData('text/plain')); } catch (error) { return; }
            if (payload.from?.startsWith('universal-')) rejectSale();
            else handleDrop('shop', index, payload);
        });
        zone.appendChild(cell);
    });
}

function universalCapacity() {
    return Dungeon.capacity(Object.values(universalEquipment),defs);
}
// Al cambiar a una mochila menor se pueden retirar los objetos sobrantes.
function visibleCapacity(list,capacity) {
    return Math.max(capacity,...list.map(item=>item.slot<QUICK_SLOT_BASE ? Number(item.slot)+1 || 0 : 0));
}
const roleSymbols = {
    tanque:'M12 1L22 5V11Q22 18 12 23Q2 18 2 11V5Z M12 5V19Q18 15 18 11V8Z',
    melee:'M22 2L21 8L11 17L14 20L12 22L8 18L4 22L2 20L6 16L2 12L4 10L7 13L16 3Z',
    caster:'M14 1L3 14H10L8 23L21 9H14L17 1Z',
    healer:'M8 2H16V8H22V16H16V22H8V16H2V8H8Z'
};
function showRole(id,role) {
    const name=document.getElementById(id);
    if(!name) return;
    document.getElementById(id+'-role')?.remove();
    if(roleSymbols[role]) name.insertAdjacentHTML('beforebegin','<svg id="'+id+'-role" width="17" height="17" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd"><path d="'+roleSymbols[role]+'"/></svg>');
}
const equipmentLines={
    cabeza:'M5 15V12A11 10 0 0 1 27 12V24L20 29V18L26 15L16 17L6 15L12 18V29L5 24Z M16 2V12',
    torso:'M10 3L3 7L7 15L9 27L16 30L23 27L25 15L29 7L22 3Q16 13 10 3Z M7 15L16 19L25 15M16 19V26',
    hombros:'M3 17Q5 2 20 5L28 12L22 21L3 19Z M5 19L4 24L18 27L22 21M8 14Q10 8 16 9',
    brazos:'M6 6L17 3L26 9L21 25L11 29Z M7 11L17 8L24 13M11 24L22 20M17 8V20',
    mochila:'M11 7V4Q16 0 21 4V7M6 11Q6 6 11 6H21Q26 6 26 11V28H6Z M6 13L16 16L26 13M11 20H21V25H11Z',
    brasalete:'M6 10Q16 1 26 10V23Q16 31 6 23Z M6 10Q16 18 26 10M6 19L12 21M20 21L26 19M16 16L20 20L16 24L12 20Z',
    arma:'M28 3L26 10L12 23L8 19L22 5Z M5 16L16 27M10 21L4 27L5 28L11 22M14 17L24 7',
    piernas:'M8 4L23 3L26 13L21 29H11L8 17Z M8 12L16 16L26 12M10 20L16 23L24 19M16 16V23',
    pies:'M11 4H25L23 19L26 27H3Q2 21 12 18Z M12 10H24M12 18L17 21L23 19M4 24H25'
};
function equipmentSymbol(part) {
    return '<svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+equipmentLines[part]+'"/></svg>';
}
function addDisplayPieces(group,item,side) {
    for(const name of worldArmorPartNames(item)){
        if(side && /[LR]$/.test(name) && !name.endsWith(side)) continue;
        const node=armorNode(item.armorDesign,name);
        if(!node) continue;
        const piece=node.clone(true);
        piece.position.set(0,0,0);
        piece.rotation.set(0,0,0);
        if(name==='holo' && item.armorDesign.startsWith('Astral-')) piece.position.y=.013;
        if(!nativeDesign(item.armorDesign)) applyArmorTune(piece,item.armorPart);
        if(!side && /[LR]$/.test(name)) piece.position.z+=name.endsWith('R') ? -.135 : .135;
        if(/^shin/i.test(name)) piece.position.y-=.46;
        group.add(piece);
    }
}
const portraitCache=new Map(), waitingModels=new Map();
let portraitRenderer;
function finishPortrait(id,model){
    waitingModels.get(id)?.resolve(model);
    waitingModels.delete(id);
}
function loadModelTemplate(id){
    if (Astra.catalog[id]?.model) requestModel(id);
    if(worldModelTemplates[id]) return Promise.resolve(worldModelTemplates[id]);
    if(waitingModels.has(id)) return waitingModels.get(id).promise;
    let resolve;
    const promise=new Promise(done=>{resolve=done;});
    waitingModels.set(id,{promise,resolve});
    if(!requestModel(id)) finishPortrait(id,null);
    return promise;
}
async function capturePiece(item,design,side,preview=false){
    const stage=new THREE.Scene(), group=new THREE.Group();
    if(design){
        await Promise.all(worldArmorPartNames(item).map(name=>loadArmorPiece(design,name)));
        addDisplayPieces(group,item,side);
    } else if(item.modelGlb){
        const gltf=await new Promise((ok,fail)=>new THREE.GLTFLoader().parse(base64ToArrayBuffer(item.modelGlb),'',ok,fail));
        hideExportedConfigBoxes(gltf.scene,item);
        group.add(gltf.scene);
    } else if(item.parts?.length){
        group.add(buildPartsGroup(item.parts.filter(p=>!['hitbox','hoverbox'].includes(p.type)),true));
    } else if(item.shape?.type){
        group.add(buildWorldShape(item.shape));
    } else {
        const model=await loadModelTemplate(item.model);
        if(model) group.add(THREE.SkeletonUtils?.clone(model) || model.clone(true));
    }
    const bounds=new THREE.Box3().setFromObject(group);
    if(bounds.isEmpty()) return '';
    const radius=Math.max(.001,bounds.getBoundingSphere(new THREE.Sphere()).radius);
    group.position.sub(bounds.getCenter(new THREE.Vector3()));
    stage.add(group,new THREE.HemisphereLight(0xffffff,0xaaaacc,1.35));
    const key=new THREE.DirectionalLight(0xffffff,1.65);
    key.position.set(3,5,4);
    stage.add(key);
    const [width,height]=preview ? [440,280] : [144,144];
    const aspect=width/height;
    const camera=new THREE.OrthographicCamera(-radius*aspect,radius*aspect,radius,-radius,.001,10*radius);
    if(preview && item.armorPart==='mochila') camera.position.set(-1,.32,.58);
    else if(design && item.armorPart!=='arma' && !/^(Vanguardia|Pulso)-/.test(design.id)) camera.position.set(1,.32,side==='R'?-.58:.58);
    else camera.position.set(.48,.33,1);
    camera.position.multiplyScalar(4*radius);
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld();
    const size=bounds.translate(group.position).applyMatrix4(camera.matrixWorldInverse).getSize(new THREE.Vector3());
    camera.zoom=1.85*radius/Math.max(size.x/aspect,size.y);
    camera.updateProjectionMatrix();
    return renderPortrait(stage,camera,width,height);
}
function renderPortrait(stage,camera,width,height){
    if(!portraitRenderer){
        portraitRenderer=new THREE.WebGLRenderer({alpha:true,antialias:true});
        portraitRenderer.outputEncoding=THREE.sRGBEncoding;
    }
    if(portraitRenderer.domElement.width!==width || portraitRenderer.domElement.height!==height) portraitRenderer.setSize(width,height);
    portraitRenderer.render(stage,camera);
    return portraitRenderer.domElement.toDataURL();
}
function slotPortrait(cell,item){
    if(!window.WebGLRenderingContext || !THREE.GLTFLoader) return false;
    const design=item.armorDesign && armorDesignById(item.armorDesign);
    const embedded=item.modelGlb || item.parts?.length || item.shape?.type;
    if(!design && !embedded && (!item.model || (!Astra.catalog[item.model]?.model && !npcModelDefinition(item.model)))) return false;
    const side=design && cell.dataset.side;
    const key=design ? [design.id,item.armorPart,side].join('/') : embedded ? item.modelGlb || JSON.stringify(item.parts||item.shape) : item.model;
    if(!portraitCache.has(key)) portraitCache.set(key,capturePiece(item,design,side).catch(()=> ''));
    const img=document.createElement('img');
    img.alt=item.name || '';
    cell.classList.add('has-icon');
    cell.append(img);
    portraitCache.get(key).then(url=>{if(url) img.src=url; else img.replaceWith((item.name||'?').slice(0,2));});
    return true;
}

// Los atajos siguen a la definición, incluso si se vacía o se divide una pila.
const CONSUMABLE_SLOTS=4;
// La mochila admite como máximo 200 espacios. Los cuatro siguientes son de la barra.
const QUICK_SLOT_BASE=200;
function consumableSlotFor(defId,slots=consumableBar){
    if(defId) for(let i=0;i<CONSUMABLE_SLOTS;i++)
        if(slots[i]?.defId===defId) return QUICK_SLOT_BASE+i;
    return null;
}
const MENU_KEYS=Object.freeze({
    z:'dashboard-toggle', x:'shop-toggle', c:'bag-toggle', v:'equip-toggle',
    b:'friends-toggle', n:'spells-toggle', m:'floor-toggle'
});

function barKey(key){
    if(!key) return null;
    const normalized=key.length===1 ? key.toLowerCase() : key;
    return Object.hasOwn(MENU_KEYS,normalized) || ['Tab',' ','y','+'].includes(normalized) ? null : normalized;
}

let consumableBar={};
function saveConsumables(slots,updates={},preferred=null){
    if(actionLocked) return;
    updates['playerInventoryState/'+myId+'/consumables']=slots;
    const changed=Array.from({length:CONSUMABLE_SLOTS},(_,i)=>i).some(i=>slots[i]?.defId!==consumableBar[i]?.defId);
    if(changed){
        const occupied=new Set(),returning=[];
        for(const item of getZoneItems('bag')){
            if(!isInventoryBagItem(item,myId)) continue;
            const next=consumableSlotFor(item.defId,slots);
            if(next!==null){
                if(item.slot!==next) updates['instances/items/'+item.id+'/slot']=next;
            }else if(consumableSlotFor(item.defId)!==null) returning.push(item);
            else occupied.add(Number(item.slot));
        }
        const capacity=bagCapacity();
        for(const item of returning){
            let slot=preferred??0;
            if(preferred!==null && (slot<0 || slot>=capacity || occupied.has(slot)))
                return showToast('Elige un espacio libre de la mochila.');
            while(occupied.has(slot)) slot++;
            if(slot>=capacity) return showToast('Libera espacio en la mochila para retirar el consumible.');
            occupied.add(slot);
            preferred=null;
            updates['instances/items/'+item.id+'/slot']=slot;
        }
        return commitInventory(updates,()=>scheduleRenderUI(),'No se pudo actualizar la barra de consumibles.');
    }
    db.ref().update(updates).catch(()=>showToast('No se pudieron guardar los atajos.'));
}
function returnConsumable(index,slot=null){
    if(actionLocked || !consumableBar[index]) return;
    bindingSlot=null;
    const slots={...consumableBar};
    delete slots[index];
    return saveConsumables(slots,{},slot);
}
function useConsumableSlot(index){
    const defId=consumableBar[index]?.defId;
    if(!defId) return;
    const entry=getZoneItems('bag').find(item=>item.defId===defId && isInventoryBagItem(item,myId));
    if(!entry) return showToast('Sin unidades de '+(defs[defId]?.name||'este consumible')+'.');
    useCapsule(entry.id);
}
function dropConsumable(index,payload){
    if(actionLocked || !payload) return;
    let defId;
    if(payload.from==='consumable') defId=consumableBar[payload.slot]?.defId;
    else if(payload.from==='bag'){
        const item=items[payload.itemId];
        if(!isInventoryBagItem(item,myId) || !isCapsule(item)) return showToast('Esta barra es para consumibles.');
        defId=item.defId;
    }
    if(!defId) return;
    const slots={...consumableBar};
    const old=Object.keys(slots).find(i=>slots[i]?.defId===defId);
    if(Number(old)===index) return;
    const target=slots[index];
    slots[index]={defId,key:target?.key || (!target && slots[old]?.key) || null};
    if(old!==undefined){
        if(target) slots[old]={defId:target.defId,key:consumableBar[old].key||null};
        else delete slots[old];
    }
    bindingSlot=null;
    saveConsumables(slots);
}
function renderConsumables(){
    const bar=document.getElementById('consumable-bar');
    bar.replaceChildren();
    const bag=getZoneItems('bag');
    for(let i=0;i<CONSUMABLE_SLOTS;i++){
        const cell=document.createElement('div'),entry=consumableBar[i],def=defs[entry?.defId];
        cell.className='action-slot';
        applySlotBackground(cell,'action',i,!!def);
        bar.append(cell);
        if(def){
            const amount=bag.reduce((n,item)=>item.defId===entry.defId?n+stackQuantity(item):n,0);
            appendSlotIcon(cell,def);
            setItemTooltip(cell,def);
            cell.classList.toggle('empty-stock',!amount);
            const key=document.createElement('span'),count=document.createElement('span');
            key.className='action-key';
            key.textContent=bindingSlot===ACTION_SLOT_COUNT+i?'TECLA':entry.key||'';
            count.className='slot-stack';
            count.textContent='×'+amount;
            const timer=document.createElement('span');
            timer.className='capsule-time';
            timer.hidden=true;
            cell.capsuleKind=def.supply?null:def.restoreEnergy?'energy':'health';
            cell.append(key,count,timer);
            cell.onclick=()=>{
                if(actionLocked) return useConsumableSlot(i);
                bindingSlot=ACTION_SLOT_COUNT+i;
                renderActionBar();
            };
        }else cell.title='Arrastra una cápsula desde la mochila';
        if(actionLocked){cell.ondragstart=e=>e.preventDefault();continue;}
        cell.ondragover=e=>e.preventDefault();
        cell.ondrop=e=>{
            e.preventDefault();e.stopPropagation();
            let data;
            try {data=JSON.parse(e.dataTransfer.getData('text/plain'));} catch {return;}
            dropConsumable(i,data);
        };
        if(!entry) continue;
        cell.draggable=true;
        cell.ondragstart=e=>e.dataTransfer.setData('text/plain',JSON.stringify({from:'consumable',slot:i}));
        cell.oncontextmenu=e=>{
            e.preventDefault();
            returnConsumable(i);
        };
    }
}

function updateCapsuleLabels(now){
    for(const cell of document.getElementById('consumable-bar').children){
        if(!cell.capsuleKind) continue;
        const left=Math.ceil(((capsuleReady[cell.capsuleKind]||0)-now)/1000);
        const timer=cell.lastElementChild;
        if(timer.hidden!==(left<=0)) timer.hidden=left<=0;
        if(left>0 && timer.textContent!==String(left)) timer.textContent=left;
    }
}
