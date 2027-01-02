let isAdmin = false;
let canBuild = false, ownsDungeon = false;
let floorLimit = Dungeon.settings.tiles;
let arenaBase=null;
function canEditFloor(){
    return canBuild || (!!arenaBase && ownsDungeon);
}
function placedTiles(){
    const keys=Object.keys(floorTiles);
    return arenaBase ? keys.filter(key=>!arenaBase[key]).length : keys.length;
}
let wallet = Dungeon.initialWallet();
let walletOwner = null;
let tradingNow = false;
const pendingShopItems = new Set();

function updateFloorCount() {
    const balance=document.getElementById('coin-count');
    balance.hidden=!walletOwner;
    balance.textContent=wallet.credits+' CR';
    if (walletOwner && pendingDungeonAccount?.id === walletOwner) {
        document.getElementById('balance').textContent = balance.textContent;
    }
    document.getElementById('floor-budget').textContent = 'Compra única de '+Dungeon.settings.tilePrice + ' CR por diseño · ' + wallet.credits + ' CR disponibles';
    document.getElementById('tile-count').textContent = arenaBase ? 'Losetas adicionales · '+placedTiles() : 'Losetas colocadas · '+placedTiles()+' / '+floorLimit;
}

// Solo se importa una vez. La transacción respeta una sala creada en otra sesión.
async function ensureCharacterLobby(uid,id){
    const target=db.ref('dungeonData/'+Dungeon.lobby(id));
    if((await target.child('initialized').once('value')).val()) return;
    const base='dungeonData/'+Dungeon.lobby(uid)+'/';
    const read=async path=>(await db.ref(base+path).once('value')).val();
    const [player,items]=await Promise.all([read('players/'+id),read('instances/items')]);
    const previous=player || Object.values(items||{}).some(item=>item.ownerId===id);
    const world={};
    let enemies;
    if(previous){
        await Promise.all(['tiles','heights','textures','extraTiles'].map(async key=>{
            const value=await read('world/'+key);
            if(value!=null) world[key]=value;
        }));
        enemies=await read('enemies');
    }
    const seed=Dungeon.initialLobby(id,player,items||{},world,enemies||{});
    if(previous){
        for(const key of ['npcs','craftRecipes']){
            const catalog=await read(key);
            if(catalog) seed[key]=catalog;
        }
    }
    await target.transaction(existing=>existing?.initialized ? undefined : {...seed,...existing,initialized:true},undefined,false);
}

async function configureEditor(roomId) {
    canBuild = false;
    const personal = roomId === Dungeon.lobby(myId);
    const owner = personal ? currentUser.id :
        (await db.ref('dungeonCatalog/' + roomId + '/ownerUserId').once('value')).val();
    canBuild = personal;
    arenaBase = roomId.startsWith('arena_') ? Arenas.floor() : null;
    ownsDungeon = !personal && Dungeon.canEdit(isAdmin, currentUser.id, roomId, owner);
    const extra = (await db.ref('floorAllowances/' + roomId).once('value')).val();
    floorLimit = Dungeon.settings.tiles + (Number.isSafeInteger(extra) && extra > 0 ? extra : 0);
    initFloorLibrary(floorLimit);
    const toggle = document.getElementById('builder-toggle');
    decorLocked = !canBuild || localStorage.getItem('decor_locked:' + currentUser.uid) !== '0';
    document.getElementById('dummy-place').hidden = !canBuild;
    document.getElementById('dummy-remove').hidden = true;
    document.getElementById('builder-tools').classList.toggle('admin',isAdmin);
    toggle.hidden = !canBuild;
    toggle.textContent = '+';
    toggle.title='Más herramientas';
    for (const id of ['creator-toggle','skill-toggle','npc-toggle',
                      'craft-builder-toggle','edit-role-stats']) {
        const button = document.getElementById(id);
        if (button) button.hidden = !isAdmin;
    }
}

async function tradeWithShop(defId) {
    const owner = pendingDungeonAccount && pendingDungeonAccount.id;
    if (tradingNow || !owner || owner !== universalBagOwnerId || owner !== walletOwner ||
        universalBagLoadingId === owner) return;
    tradingNow = true;
    let change;
    try {
        const def = defs[defId];
        if(!Astra.shopSpawn(def)) throw Error('La tienda solo vende spawns.');
        change = Dungeon.exchange({ bag: universalBag, wallet, def, owner,
            id: db.ref('playerInventories/' + owner).push().key, capacity: universalCapacity() });
        const { id, record, delta } = change;
        const updates = {
            ['playerInventories/' + owner + '/' + id]: record,
            ['playerInventoryState/' + owner + '/initialized']: true,
            ['playerInventoryState/' + owner + '/wallet']: change.wallet
        };
        if (window._gameStarted && activeDungeonId && myId === owner) {
            updates['instances/items/' + id] = record;
        }
        // No volver a guardar por separado un evento local de la misma operación.
        pendingShopItems.add(id);
        await db.ref().update(updates);
        if (owner !== universalBagOwnerId) return;
        if (record) universalBag[id] = record;
        else delete universalBag[id];
        wallet = change.wallet;
        globalThis.gameAudio?.play('gold');
        renderStartShop();
        showToast(def.name + ' · ' + (delta >= 0 ? '+' : '') + delta + ' CR', 'info');
    } catch (error) {
        const msg = document.getElementById('start-shop-msg');
        if (change) await loadUniversalBag(owner, false);
        msg.textContent = change ? 'No se guardó el intercambio. Revisa el saldo.' : error.message;
        showToast(msg.textContent);
    } finally {
        if (change) pendingShopItems.delete(change.id);
        tradingNow = false;
    }
}

function rejectSale() {
    const message = Dungeon.saleMessage;
    document.getElementById('start-shop-msg').textContent = message;
    showToast(message);
}

const loadingModels = new Set();
const failedModels = new Set();
function requestModel(id) {
    if (!id || worldModelTemplates[id] || failedModels.has(id)) return false;
    if (Astra.catalog[id]?.model) {
        worldModelTemplates[id] = astraModel(id);
        return false;
    }
    if (loadingModels.has(id)) return true;
    const model = npcModelDefinition(id);
    if (!model) return false;
    loadingModels.add(id);
    const loader = new THREE.GLTFLoader();
    function ready(gltf) {
        loadingModels.delete(id);
        worldModelTemplates[id] = gltf.scene;
        finishPortrait(id,gltf.scene);
        worldModelAnimations[id] = gltf.animations || [];
        if (document.getElementById('npc-model').value === id) {
            populateNpcAnimSelect(id);
            showNpcModelPreview(id);
        }
        if (document.getElementById('item-model').value === id) renderItemModelPreview(id);
        updateWorldItemMeshes();
        updateEnemyMeshes();
    }
    function fail(error) {
        loadingModels.delete(id);
        failedModels.add(id);
        finishPortrait(id,null);
        console.warn('No se pudo cargar ' + id, error);
        updateWorldItemMeshes();
        updateEnemyMeshes();
    }
    if (model.url) loadGameModel(loader,model.url).then(ready,fail);
    else loader.parse(base64ToArrayBuffer(model.glb), '', ready, fail);
    return true;
}
function readPrice(type) {
    const field = document.getElementById(type + '-price');
    return Math.max(1, Math.min(1000000, Math.floor(Number(field.value) || Dungeon.settings.price)));
}

let categoryOptions = {};
const categoryFields = () => [...document.querySelectorAll('#category-options input[data-section]')];
const sectionEnabled = key => categoryFields().find(field => field.dataset.section === key).checked;
function applySections(reset = true) {
    const name = document.getElementById('item-category').value;
    const options = Object.values(categoryOptions).find(entry => entry.name === name);
    for (const field of categoryFields()) {
        const key = field.dataset.section;
        if (reset) field.checked = options?.fields?.[key] !== false;
        document.getElementById('item-' + key).closest('details').hidden = !field.checked;
    }
}
function saveCategoryOptions() {
    const selected = document.getElementById('item-category').value;
    const name = (selected === '__new' ? document.getElementById('item-category-new').value : selected).trim().slice(0,30);
    if (!name || !isAdmin) return showToast('Elige una categoría.');
    const fields = Object.fromEntries(categoryFields().map(field => [field.dataset.section, field.checked]));
    return db.ref('meta/itemCategories/' + accountKeyFor(name)).set({ name, fields }).then(() => true)
        .catch(error => { showToast('No se guardó la categoría. ' + error.message); return false; });
}
function initCategoryOptions() {
    document.getElementById('category-save').onclick = saveCategoryOptions;
    for (const field of categoryFields()) field.onchange = () => applySections(false);
    db.ref('meta/itemCategories').on('value', snap => {
        categoryOptions = snap.val() || {};
        populateCategorySelect();
        populateNpcLootSelects();
    });
}

let workshop = { level:1, xp:0 };
let visitorReputation={},visitorMissions={};
let stationId = null;
function stationReady(id=stationId) {
    const station = items[id], me = players[myId];
    const loc = station?.location;
    return !!(me && station?.craftStation && loc?.type === 'world' && !worldItemStatus(station).busy &&
        (typeof atMachine==="function"?atMachine(station):Math.hypot(loc.x - me.x, loc.z - me.z) <= WORLD_ITEM_UI_RANGE));
}

async function creditNpcGold(owner, amount) {
    const result = await db.ref('playerInventoryState/' + owner + '/wallet').transaction(current => {
        const previous = current || Dungeon.initialWallet();
        const credits = previous.credits + amount;
        if (!Number.isSafeInteger(credits)) return;
        return { ...previous, credits, revision: previous.revision + 1 };
    });
    if (!result.committed) throw new Error('Saldo fuera de rango');
}

function connectWorkshop() {
    db.ref('playerInventoryState/' + myId).on('value', snap => {
        const state = snap.val() || {};
        const selected=state.passives||{};
        if(JSON.stringify(selected)!==JSON.stringify(chosenPassives)){
            chosenPassives=selected;
            if(playerReady && myRef) myRef.child('activePassives').set(selected);
            scheduleRenderUI();
        }
        workshop = state.workshop || {level:1,xp:0};
        visitorReputation=state.visitorReputation || {};
        globalThis.Expedition?.loadCargo(myId,state.expeditionCargo||[]);
        visitorMissions=state.visitorMissions || {};
        capsuleReady=state.capsuleReady || {};
        consumableBar={};
        for(const [slot,entry] of Object.entries(state.consumables||{})){
            if(entry) consumableBar[slot]={...entry,key:barKey(entry.key)};
        }
        renderConsumables();
        wallet = state.wallet || Dungeon.initialWallet();
        walletOwner = myId;
        ownedTiles = state.floorDesigns || {};
        syncTileOwnership();
        renderCraftPlayerPanel();
        updateFloorCount();
    });
}

// Cada operación usa la revisión del saldo para rechazar escrituras concurrentes.
// La máquina ya fabricó sin presencia: al terminar no se exige panel abierto ni estar al lado.
function commitCraft(recipe, updates, announce=true, onSuccess=null) {
    if (!recipe || tradingNow || walletOwner !== myId ||
        workshop.level < recipe.requiredLevel) return false;
    const state = 'playerInventoryState/' + myId + '/';
    updates[state + 'workshop'] = Dungeon.advanceCraft(workshop, recipe.requiredLevel);
    return commitInventory(updates, () => {
        if (announce && defs[recipe.resultId]?.kind==='skill') spawnPickupReceived(craftDefName(recipe.resultId),1);
        onSuccess?.();
    }, 'No se pudo fabricar.');
}

function commitInventory(updates, success, message='No se pudo guardar.', cost=0) {
    if (tradingNow || walletOwner!==myId) return false;
    if (wallet.credits<cost) return showToast('Créditos insuficientes.');
    updates['playerInventoryState/'+myId+'/wallet'] = {...wallet,credits:wallet.credits-cost,revision:wallet.revision+1};
    const records = new Map();
    for (const [path,value] of Object.entries(updates)) {
        if (!path.startsWith('instances/items/')) continue;
        const [,,id,key] = path.split('/');
        if (key==='location') continue;
        const before = records.has(id) ? records.get(id) : instances[id];
        records.set(id, key ? {...before,[key]:value} : value);
    }
    for (const [id,record] of records) {
        // Las unidades nuevas vuelven al espacio asignado aunque la pila se haya agotado.
        if(isInventoryBagItem(record,myId) && typeof consumableSlotFor==='function'){
            const quick=consumableSlotFor(record.defId,updates['playerInventoryState/'+myId+'/consumables']);
            if(quick!==null && record.slot!==quick){
                record.slot=quick;
                const path='instances/items/'+id;
                if(!updates[path]) updates[path+'/slot']=quick;
            }
        }
        pendingShopItems.add(id);
        updates['playerInventories/' + myId + '/' + id] = isInventoryBagItem(record,myId) ? record : null;
        updates['playerEquipment/' + myId + '/' + id] =
            record?.ownerId === myId && record.equipped && defs[record.defId]?.kind !== 'skill' ? record : null;
    }
    tradingNow = true;
    let saved;
    try { saved=db.ref().update(updates); }
    catch(error){ saved=Promise.reject(error); }
    saved.then(() => {
        for (const [id] of records) {
            for (const [path,bag] of [['playerInventories',universalBag],['playerEquipment',universalEquipment]]) {
                const next = updates[path + '/' + myId + '/' + id];
                if (next) bag[id] = next;
                else delete bag[id];
            }
        }
        success();
    },error=>{
        showToast(message+' '+error.message);
    }).finally(() => {
        for (const id of records.keys()) pendingShopItems.delete(id);
        tradingNow = false;
        renderCraftPlayerPanel();
        if (typeof scheduleRenderUI==='function') scheduleRenderUI();
    });
    return true;
}

// Los mapas guardan la clave estable. El catálogo y el terreno usan el mismo dibujo.
const floorCatalog = new Map([
    ['losa',     {name:'Losa gris',  base:'#969997', block:[128,128]}],
    ['pradera',{name:'Pradera sintética',base:'#65ce36',grass:['#33992b','#5ad637','#91ed43','#c0f550']}],
    ['estepa',{name:'Estepa solar',base:'#99bd3e',grass:['#669829','#aaca38','#d4e650','#ffe46b']}],
    ['musgo',{name:'Musgo de reactor',base:'#28bc75',grass:['#138352','#26c575','#4be889','#a2ffad']}],
    ['puerta',{name:'Puerta de contención',base:'#36404a',gate:true}],
    ['caliza',   {name:'Caliza',     base:'#baa98e', block:[64,64]}],
    ['pizarra',  {name:'Pizarra',    base:'#606a76', block:[128,32], offset:true}],
    ['adoquin',  {name:'Adoquín',    base:'#857970', block:[64,32], offset:true}],
    ['basalto',  {name:'Basalto',    base:'#515356', block:[32,32]}],
    ['nexo',     {name:'Nexo',       base:'#374653', light:'#75dce0'}],
    ['muelle',   {name:'Muelle',     base:'#494b4e', light:'#f1b767'}],
    ['pulso',    {name:'Pulso',      base:'#39384a', light:'#ba9cd6'}],
    ['circuito', {name:'Circuito',   base:'#354748', light:'#7cd5b3'}],
    ['blindaje', {name:'Blindaje',   base:'#515864', light:'#c3d6e8'}]
]);

function drawFloorTile(tile) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d');
    const rect=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
    const dark='#20252c', edge='#ffffff33';
    let seed=17;
    const random=()=> (seed=seed*16807%2147483647)/2147483647;
    if(tile.grass){
        rect(0,0,128,128,tile.base);
        for(let x=0;x<128;x+=32) rect(x,0,16,128,'#1044210a');
        for(let i=0;i<850;i++){
            rect(Math.floor(random()*128),Math.floor(random()*128),1,3,i%2?'#ffffff19':'#12371919');
        }
        return canvas;
    }
    rect(0,0,128,128,dark);
    const [w,h]=tile.block || [128,128];
    for(let y=0;y<128;y+=h){
        const shift=tile.offset && y/h%2 ? w/2 : 0;
        for(let x=-shift;x<128;x+=w){
            rect(x+1,y+1,w-2,h-2,tile.base);
            rect(x+1,y+1,w-2,h-2,'rgba(0,0,0,'+(random()*.13)+')');
            rect(x+1,y+1,w-2,2,edge);
            rect(x+1,y+3,2,h-4,edge);
            rect(x+2,y+h-3,w-3,2,'#00000033');
        }
    }
    for(let i=0;i<1800;i++) rect(Math.floor(random()*128),Math.floor(random()*128),2,1,i%2?'#ffffff10':'#00000010');
    if(tile.gate){
        rect(0,49,128,30,dark);
        for(let i=0;i<128;i+=16) rect(i,51,8,26,'#ffc44c');
        rect(0,58,128,12,dark);
        rect(0,63,128,2,'#87f8ff');
    }
    if(!tile.light) return canvas;
    for(let i=0;i<2;i++){
        ctx.translate(128,128);
        ctx.rotate(Math.PI);
        for(const x of [8,116]) rect(x,8,4,4,dark);
        switch(tile.name){
            case 'Nexo':
                rect(22,9,84,4,dark); rect(44,10,40,2,tile.light);
                rect(14,24,2,80,dark); break;
            case 'Muelle':
                rect(4,19,120,2,dark);
                for(let x=24;x<104;x+=12) rect(x,9,7,4,tile.light);
                for(let y=36;y<94;y+=8) rect(18,y,26,3,dark);
                break;
            case 'Pulso':
                ctx.strokeStyle=dark; ctx.lineWidth=3;
                ctx.beginPath();ctx.moveTo(1,42);ctx.lineTo(28,42);ctx.lineTo(50,20);ctx.lineTo(128,20);ctx.stroke();
                rect(56,19,22,2,tile.light); rect(58,25,10,2,tile.light); break;
            case 'Circuito':
                rect(24,0,2,48,dark);rect(24,46,26,2,dark);rect(48,46,2,22,dark);
                rect(46,66,6,6,tile.light);rect(28,0,2,28,tile.light);break;
            case 'Blindaje':
                rect(0,62,128,2,dark);rect(62,0,2,62,dark);
                rect(18,18,18,3,tile.light);rect(18,21,3,14,tile.light);break;
        }
    }
    return canvas;
}

let selectedTexture = '', inspectedTile = '', ownedTiles = {};
function ownsFloorTile(id) {
    return floorCatalog.has(id) && ownedTiles[id] === true;
}

function syncTileOwnership() {
    for (const button of document.querySelectorAll('#tile-library button')) {
        const id=button.dataset.tile;
        const owned=ownsFloorTile(id);
        button.classList.toggle('owned',owned);
        button.setAttribute('aria-pressed',String(inspectedTile===id));
        button.title=floorCatalog.get(id).name+' · '+(owned?'Adquirida':Dungeon.settings.tilePrice+' CR');
    }
    const tile=floorCatalog.get(inspectedTile);
    const owned=ownsFloorTile(inspectedTile);
    const buy=document.getElementById('buy-tile');
    buy.hidden=!tile || owned || !canEditFloor();
    buy.textContent='Comprar · '+Dungeon.settings.tilePrice+' CR';
    document.getElementById('tile-selection').textContent=tile
        ? tile.name+' · '+(owned?'Adquirida':'Sin comprar')+(canEditFloor()?'':' · Solo lectura')
        : canEditFloor()?'Elige una loseta':'Solo lectura en este mapa';
}

function selectFloorTile(id) {
    inspectedTile=id;
    selectedTexture=canEditFloor() && ownsFloorTile(id) ? id : '';
    brushMode=brushTool=selectedTexture ? 'paint' : 'off';
    brushErase=isPainting=false;
    lastPaintKey=null;
    syncTileOwnership();
    updateBrushButton();
}

// Firebase reintenta con el estado vigente si otra pestaña compró antes.
function purchaseTile(state,id) {
    if(!floorCatalog.has(id) || state?.floorDesigns?.[id]) return;
    const balance=state?.wallet || Dungeon.initialWallet();
    if(balance.credits<Dungeon.settings.tilePrice) return;
    return {...state, floorDesigns:{...state?.floorDesigns,[id]:true},
        wallet:{credits:balance.credits-Dungeon.settings.tilePrice,revision:balance.revision+1}};
}

async function buyFloorTile() {
    const id=inspectedTile, owner=myId;
    if(!canEditFloor() || tradingNow || !owner || walletOwner!==owner || !floorCatalog.has(id) || ownsFloorTile(id)) return;
    const button=document.getElementById('buy-tile');
    tradingNow=button.disabled=true;
    try {
        const result=await db.ref('playerInventoryState/'+owner).transaction(state=>purchaseTile(state,id),null,false);
        if(owner!==myId) return;
        if(!result.snapshot.val()?.floorDesigns?.[id]) return showToast('Créditos insuficientes.');
        if(inspectedTile===id) selectFloorTile(id);
    } catch {
        showToast('No se pudo confirmar la compra. Revisa el catálogo.');
    } finally { tradingNow=button.disabled=false; }
}

function renderFloorCatalog(){
    const library = document.getElementById('tile-library');
    selectedTexture=inspectedTile='';
    library.replaceChildren();
    for(const [id,tile] of floorCatalog){
        const button=document.createElement('button');
        button.type='button';
        button.dataset.tile=id;
        button.append(drawFloorTile(tile),tile.name);
        button.onclick=()=>selectFloorTile(id);
        library.append(button);
    }
    document.getElementById('buy-tile').onclick=buyFloorTile;
    syncTileOwnership();
}

function initFloorLibrary(baseLimit) {
    renderFloorCatalog();
    const expand = document.getElementById('expand-floor');
    expand.hidden=document.getElementById('floor-tools-grid').hidden=!canEditFloor();
    document.getElementById('floor-title').textContent='SUELO';
    if(arenaBase){
        floorLimit=Infinity;
        expand.hidden=true;
        updateFloorCount();
        return;
    }
    const { expansionPrice } = Dungeon.settings;
    expand.textContent = 'Ampliar límite +1 · '+expansionPrice+' CR';
    const bonus = db.ref('world/extraTiles');
    bonus.on('value', snap => {
        floorLimit = baseLimit + Math.max(0, Number(snap.val()) || 0);
        updateFloorCount();
    });
    if(!canEditFloor()) return;
    expand.onclick = async () => {
        if (!canEditFloor() || tradingNow || walletOwner!==myId) return;
        if(wallet.credits<expansionPrice) return showToast('Saldo insuficiente.');
        tradingNow=expand.disabled=true;
        try {
            await db.ref().update({
                ['playerInventoryState/'+myId+'/wallet']:{credits:wallet.credits-expansionPrice,revision:wallet.revision+1},
                'world/extraTiles':firebase.database.ServerValue.increment(1)
            });
        }
        catch { showToast('No se pudo ampliar el terreno.'); }
        finally { tradingNow=expand.disabled = false; }
    };
}

async function saveFloorBrush(keys, updates, erase) {
    if (tradingNow || !canEditFloor() || walletOwner !== myId) { lastPaintKey = null; return; }
    if (!erase && !ownsFloorTile(selectedTexture)) return showToast('Elige una loseta adquirida.');
    for (const key of new Set(keys)) {
        const path = 'world/tiles/' + key;
        const old = floorTiles[key];
        if(erase && arenaBase?.[key]) updates[path]=arenaBase[key];
        if (erase && !(path in updates)) continue;
        if (erase || !old || brushHeight!==0) updates['world/heights/'+key]=erase ? null : brushHeight;
        if (!erase) {
            if (old==='t:'+selectedTexture) { delete updates[path]; continue; }
            updates[path]='t:'+selectedTexture;
        }
        // Solo las texturas antiguas sin otras referencias necesitan limpieza.
        if (typeof old==='string' && old.startsWith('t:') && !floorCatalog.has(old.slice(2))
            && Object.values(floorTiles).filter(v=>v===old).length===1)
            updates['world/textures/'+old.slice(2)] = null;
    }
    if (!Object.keys(updates).length) return;
    tradingNow = true;
    try {
        await db.ref().update(updates);
        globalThis.gameAudio?.play(erase ? 'drop' : 'build');
    }
    catch { lastPaintKey = null; showToast('No se guardó el suelo. Reintenta.'); }
    finally { tradingNow = false; }
}

let gridMap;
function gridTexture(){
    if(gridMap) return gridMap;
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d');
    ctx.strokeStyle='#7df9ff';
    ctx.lineWidth=3;
    for(let x=-256;x<256;x+=32){
        ctx.moveTo(x,256);
        ctx.lineTo(x+256,0);
    }
    ctx.stroke();
    ctx.lineWidth=6;
    ctx.strokeRect(3,3,250,250);
    gridMap=new THREE.CanvasTexture(canvas);
    gridMap.userData={hasTransparency:true};
    return gridMap;
}


// Los materiales se reservan al encolar y se reintegran al cancelar.
const craftSeconds=value=>Math.max(0,Math.min(3600,Math.round((Number(value)||0)*10)/10));
function craftTimeLabel(seconds) {
    const minutes=Math.floor(seconds/60);
    const rest=Math.round((seconds-minutes*60)*10)/10;
    return minutes+' min'+(rest?' '+rest+' s':'');
}
function saveMachineJob(work,updates){
    const printing=work.kind==='craft';
    const key=work.powerKey || (printing?'craft_'+stationId:work.kind);
    if(tradingNow || walletOwner!==myId) return false;
    if(printing && work.pausedAt){
        const job=stationJobs.get(stationId),pool=currentRoomPower();
        if(!pool || job?.pausedAt!==work.pausedAt || job.queueEnd!==work.start || pool.jobs?.[key])
            return showToast('La cola cambió. Vuelve a intentar.');
        // El relé debe reanudar también el lote añadido durante un corte.
        if(pool.waiting?.[key]){
            updates['playerInventoryState/'+myId+'/energy/rooms/'+activeDungeonId+'/waiting/'+key+'/end']=work.end;
        }
        return commitInventory(updates,()=>scheduleRenderUI(),'No se pudo guardar la cola en pausa.');
    }
    if(!startPowerJob(key,work.end,updates,work.start)) return false;
    return commitInventory(updates,()=>globalThis.gameAudio?.play('start'),
        'No se pudo iniciar el trabajo.');
}
function printSeconds(recipe,factor=Astra.productionFactor(items[stationId],items)){
    if(typeof Arrival!=='undefined' && Arrival.guided()) return 10;
    return Math.round(recipe.craftTime*factor*Energy.timeFactor(currentRoomPower())*1000)/1000;
}
function waitForCraft(recipe,zone,slot,destination=null,copies=1){
    if(!Number.isSafeInteger(copies) || copies<1 || (copies>1 && (zone!=='auto' || copies>craftAvailability(recipe).maxCopies))) return false;
    if(!stationId || tradingNow) return false;
    const job=stationJobs.get(stationId);
    if(job && (job.kind!=='craft' || instances[job.outputId]?.ownerId!==myId)){
        showToast('La impresora está ocupada por otro trabajo.');
        return false;
    }
    const start=job?.pausedAt ? job.queueEnd : Math.max(serverNow(),job?.queueEnd || job?.end || 0);
    const work={kind:'craft',recipeId:recipe.id,level:recipe.requiredLevel,
        copies,start,boosted:Astra.productionFactor(items[stationId],items)<1,end:start+printSeconds(recipe)*1000*copies,destination};
    if(job?.pausedAt) work.pausedAt=job.pausedAt;
    return finishCraftPending(recipe,zone,slot,stationId,work);
}
function showCraftItem(cell,id){
    cell.replaceChildren();
    cell.className='slot';
    cell.removeAttribute('style');
    const item=defs[id];
    setItemTooltip(cell,item);
    if(!item) return;
    appendSlotIcon(cell,item);
}
function craftSquare(id,count){
    const cell=document.createElement('span');
    showCraftItem(cell,id);
    if(count){
        const badge=document.createElement('span');
        badge.className='slot-stack';
        badge.textContent=count;
        cell.append(badge);
    }
    return cell;
}

// Únicamente las definiciones publicadas conceden habilidades de rol.
let roleSpells=[],chosenPassives={};
const spellStats=Dungeon.spellStats;
function loadSpellFields(skill={}){
    const field=id=>document.getElementById(id);
    const role=field('skill-role'),passive=field('spell-passive');
    const roles=Dungeon.spellRoles(skill);
    for(const input of role.querySelectorAll('input')) input.checked=roles.includes(input.value);
    const condition=field('spell-condition');
    if(!condition.options.length) for(const [key,label] of Object.entries(Dungeon.passiveConditions)) condition.add(new Option(label,key));
    condition.value=skill.passiveCondition||'always';
    const stop=field('spell-stop');
    if(!stop.options.length) for(const [key,label] of Object.entries(Dungeon.passiveStops)) stop.add(new Option(label,key));
    stop.value=skill.passiveStop||'natural';
    passive.checked=!!skill.passive;
    const previous=field('spell-legacy');
    previous.hidden=!skill.passiveStat;
    previous.textContent=skill.passiveStat ? 'Bonificación anterior · '+spellStats[skill.passiveStat]+' '+skill.passiveValue+'. Revisa los efectos y su duración antes de guardar como habilidad automática.' : '';
    field('spell-level').value=skill.unlockLevel||1;
    field('spell-publish').checked=!skill.skillRole || skill.published!==false;
    function sync(){
        const assigned=!!role.querySelector('input:checked');
        field('spell-level').disabled=!assigned;
        field('skill-price-row').hidden=assigned;
        field('spell-publish-label').hidden=!assigned;
        field('spell-bonus').hidden=!passive.checked;
    }
    role.onchange=passive.onchange=sync;
    sync();
}
function readSpellFields(){
    const field=id=>document.getElementById(id);
    const roles=Array.from(field('skill-role').querySelectorAll('input:checked'),input=>input.value);
    const skillRole=roles.length>1 ? roles : roles[0]||'';
    const passive=field('spell-passive').checked;
    const data={skillRole,passive,unlockLevel:Math.max(1,Math.min(Dungeon.settings.maxLevel,Math.floor(+field('spell-level').value||1))),
        passiveCondition:passive?field('spell-condition').value:'always',
        passiveStop:passive?field('spell-stop').value:null,
        automatic:passive,passiveStat:null,passiveValue:null};
    if(skillRole){
        data.published=field('spell-publish').checked;
        data.shopListed=false;
    } else if(defs[editingSkillId]?.skillRole) data.published=false;
    return data;
}
const spellUnlocked=Dungeon.spellUnlocked;
function canUseSpell(d,p){return !d.passive && spellUnlocked(d,p);}
function applyPassives(stats,p,active){
    return Dungeon.passives(stats,p,roleSpells,typeof players==='undefined'?{}:players,typeof serverNow==='function'?serverNow():Date.now(),active);
}
function togglePassive(d){
    const owner=myId,actor=players[owner];
    if(!d.passive || !spellUnlocked(d,actor)) return;
    db.ref('playerInventoryState/'+owner+'/passives').transaction(current=>{
        const next={...current};
        for(const id of Object.keys(next)) if(!defs[id]?.passive || !spellUnlocked(defs[id],actor)) delete next[id];
        if(next[d.id]) delete next[d.id];
        else if(Object.keys(next).length>=3) return;
        else next[d.id]=true;
        return next;
    }).then(result=>{
        if(!result.committed) showToast('Solo puedes activar tres pasivas.');
    }).catch(()=>showToast('No se guardaron las pasivas.'));
}
function spellDescription(d){
    if(d.passive && d.automatic) return 'Automática · '+(Dungeon.passiveConditions[d.passiveCondition]||'Siempre')+
        (d.passiveStop && d.passiveStop!=='natural'?' · Desactivar · '+Dungeon.passiveStops[d.passiveStop]:'')+
        (d.cooldown?' · Recarga '+d.cooldown+' s':'')+(d.energyCost?' · '+d.energyCost+' energía':'');
    return d.passive?'Pasiva · '+(d.passiveValue>0?'+':'')+d.passiveValue+' '+spellStats[d.passiveStat]+' · '+(Dungeon.passiveConditions[d.passiveCondition]||'Siempre'):'Activa · '+(d.castTime?d.castTime+' s':'Instantánea')+(d.energyCost?' · '+d.energyCost+' energía':'');
}
function renderSpells(){
    const p=players[myId],list=document.getElementById('spell-list');
    if(!p || !list) return;
    document.getElementById('spell-role').textContent=(ROLE_LABELS[p.role]||'Sin rol')+' · Nv '+Dungeon.levelLabel(p)+' · Pasivas '+Object.keys(chosenPassives).length+'/3';
    list.replaceChildren();
    const spells=roleSpells.filter(d=>Dungeon.spellRoles(d).includes(p.role)).sort((a,b)=>a.unlockLevel-b.unlockLevel||a.name.localeCompare(b.name));
    if(!spells.length) list.textContent='Todavía no hay habilidades publicadas para este rol.';
    for(const d of spells){
        const open=spellUnlocked(d,p),row=document.createElement('div');
        row.className='spell-row';
        row.dataset.locked=String(!open);
        const name=document.createElement('span');
        name.textContent=d.name+' · Nv '+d.unlockLevel+'\n'+spellDescription(d);
        row.append(craftSquare(d.id),name);
        setItemTooltip(row,d);
        const equipped=actionBarSlots().some(s=>s && items[s.itemId]?.defId===d.id);
        if(canUseSpell(d,p)){
            const button=document.createElement('button');
            button.textContent=equipped?'En barra':'Añadir';
            button.disabled=equipped;
            button.onclick=()=>{
                const slots=actionBarSlots();
                const prior=slots.findIndex(e=>e?.itemId==='spell_'+myId+'_'+d.id);
                const slot=prior>=0?prior:slots.findIndex(e=>!e);
                if(slot<0) return showToast('Barra llena. Arrastra el spell al espacio que quieras reemplazar.');
                copyShopSkillToAction(d.id,slot);
            };
            row.draggable=true;
            row.ondragstart=e=>e.dataTransfer.setData('text/plain',JSON.stringify({from:'spells',itemId:d.id}));
            row.append(button);
        } else if(open && d.passive){
            const button=document.createElement('button');
            const on=!!chosenPassives[d.id];
            button.textContent=on?'Desactivar':'Activar';
            button.setAttribute('aria-pressed',String(on));
            button.onclick=()=>togglePassive(d);
            row.append(button);
        } else row.append('Bloqueada');
        list.append(row);
    }
}
