const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const rules = require('./dungeon');
const read = name => fs.readFileSync(name, 'utf8');
const powerDefaults={Energy:vm.runInNewContext(read('energy.js')+';Energy;'),currentRoomPower:()=>null};
const game = read('index.html').split('<script>').pop().split('</script>')[0];

test('Quitar dummy respeta la selección, los permisos y los NPC normales', async () => {
    const enemies = {
        mine: {id:'mine', creatorId:'me', isDummy:true, health:0, createdAt:1},
        other: {id:'other', creatorId:'another', isDummy:true, createdAt:2},
        npc: {id:'npc', creatorId:'me', health:100}
    };
    const ctx = vm.createContext({enemies, myId:'me', canBuild:false, selectedEnemyId:'other',
        showToast(){}, db:{ref:path=>({transaction:async fn=>{
            const id = path.split('/')[1];
            const committed = fn(enemies[id]) === null;
            if (committed) delete enemies[id];
            return {committed};
        }})}});
    vm.runInContext(game.slice(game.indexOf('function ownDummy()'), game.indexOf('async function placeOrResetDummy()')),ctx);
    await ctx.removeDummy();
    assert.ok(enemies.other);
    ctx.canBuild = true;
    await ctx.removeDummy();
    assert.ok(!enemies.other && enemies.mine);
    ctx.selectedEnemyId = 'npc';
    await ctx.removeDummy();
    await ctx.removeDummy();
    assert.deepEqual(Object.keys(enemies), ['npc']);
});

test('Scripts y reglas de Firebase', () => {
    new vm.Script(['firebase-config.js','auth.js','friends.js','dungeon.js','vision.js','astra.js','astra-models.js','energy.js','production.js','walls.js','services.js','combat.js','inventory.js','character.js'].map(read).join('\n') + '\n' + game);
    const policy = JSON.parse(read('database.rules.json')).rules;
    for (const node of [policy.defs.items, policy.npcs, policy.meta, policy.floorAllowances]) {
        assert.match(node['.write'], /auth.uid/);
    }
    assert.equal(policy['.write'],false);
});

test('Lobby por personaje y editor por propietario', () => {
    assert.notEqual(rules.lobby('a_1'),rules.lobby('a_2'));
    const path=(id,suffix)=>rules.roomPath('dungeonData/'+rules.lobby(id)+'/'+suffix,'a');
    for(const suffix of ['world/tiles/0_0','players/a_1','instances/items/x','enemies/e','runtime/effects','trades/t']){
        assert.equal(path('a_1',suffix),'dungeonData/home_a/world/refuges/a_1/'+suffix);
        assert.notEqual(path('a_1',suffix),path('a_2',suffix));
    }
    assert.equal(rules.roomPath('dungeonData/shared/world','a'),'dungeonData/shared/world');
    assert.equal(rules.roomPath('dungeonData/home_a/world','a'),'dungeonData/home_a/world');
    assert.ok(rules.canEdit(false,'a',rules.lobby('a')));
    assert.ok(!rules.canEdit(false,'a',rules.lobby('b')));
    assert.ok(rules.canEdit(false,'a','sala','a'));
    assert.ok(!rules.canEdit(false,'a','sala','b'));
    assert.ok(!rules.canEdit(true,'a','sala','b'));
});

test('Mazmorras personales: diez spawns y solo botín para visitantes',()=>{
    const spawn={npcId:'baba'};
    assert.ok(rules.placementError(spawn,false,0));
    assert.equal(rules.placementError(spawn,true,9),'');
    assert.ok(rules.placementError(spawn,true,10));
    for(const owner of [true,false]){
        for(const item of [{armorPart:'pecho'},{category:'Recursos'},{category:'Componentes de reciclaje'}])
            assert.equal(rules.placementError(item,owner,10),'');
        assert.ok(rules.placementError({category:'Piezas',stackable:true},owner,0));
    }
});

test('La espada sincroniza tres ataques y suelta la izquierda solo al volver',()=>{
    const src=read('character.js'), sent=[];
    const me={character:{twoHanded:true}};
    const ctx=vm.createContext({myId:'p',players:{p:me},myRef:{update:v=>sent.push(v.punchSide)},serverNow:()=>100});
    vm.runInContext(src.slice(src.indexOf('function startPunchGesture'),src.indexOf('const runFlight')),ctx);
    function pose(side,u){
        const c={twoHanded:me.character.twoHanded,weapon:{},releaseGrip:0};
        for(const key of ['shoulderR','shoulderL','elbowR','elbowL','pelvisG','torsoG','headG'])
            c[key]={rotation:{x:0,y:0,z:0,set(x,y,z){Object.assign(this,{x,y,z});}}};
        ctx.applyPunchAnimation(c,u,side);
        return c;
    }
    for(let i=0;i<4;i++) ctx.startPunchGesture(.4);
    assert.deepEqual(sent,['alto','barrido','vuelta','alto']);
    ctx.startPunchGesture(.4,true);
    assert.equal(sent.at(-1),'barrido');
    assert.ok(pose('alto',.31).shoulderR.rotation.z>2);
    assert.ok(pose('alto',.73).shoulderR.rotation.z<.5);
    assert.equal(pose('barrido',.5).releaseGrip,0);
    assert.equal(pose('vuelta',.5).releaseGrip,1);
    assert.ok(pose('barrido',.31).swingYaw*pose('barrido',.73).swingYaw<0);
    me.character.twoHanded=false;
    assert.equal(pose('R',.5).elbowR.rotation.x,-Math.PI/2);
    assert.equal(pose('L',.5).elbowL.rotation.x,Math.PI/2);
});

test('Límite de pincel, repintado, borrado, mapas anteriores y origen', () => {
    const initial = {'0_0':true,'0_1':true};
    assert.equal(rules.brush(initial,['0_2','0_3'],'#fff',3),null);
    assert.deepEqual(rules.brush(initial,['0_2','0_2'],'#fff',3),{'world/tiles/0_2':'#fff'});
    assert.deepEqual(rules.brush(initial,['0_1'],'transparent',1),{'world/tiles/0_1':'transparent'});
    assert.deepEqual(rules.brush(initial,['0_0','0_1'],null,2),{'world/tiles/0_1':null});
});

const base = { capacity:1, bag:{}, owner:'p', wallet:rules.initialWallet(),
    def:{id:'a',price:15,stackable:true}, id:'i' };
test('Compras, pilas y rechazo de venta sin mutar el inventario', () => {
    const first = rules.exchange(base);
    assert.deepEqual(base.bag,{});
    assert.equal(first.wallet.credits,85);
    const second = rules.exchange({...base, id:'j',bag:{i:first.record},wallet:first.wallet});
    assert.equal(second.record.stackCount,2);
    assert.equal(second.id,'i');
    assert.throws(()=>rules.exchange({...base,sale:true,bag:{i:second.record},wallet:second.wallet}),/reciclarlos/);
    assert.equal(second.record.stackCount,2);
});
test('Rechazar falta de saldo o espacio, borradores y ventas inválidas', () => {
    for (const patch of [{capacity:0},{sale:true},{wallet:{credits:3}},
        {def:{published:false}},{sale:true,bag:{i:{ownerId:'otro',defId:'a'}}}]) {
        assert.throws(()=>rules.exchange({...base,...patch}));
    }
});
test('Una autoridad por sala y asistencia PvE', () => {
    assert.equal(rules.host({b:{},a:{}}),'a');
    assert.equal(rules.host({b:{}}),'b');
    assert.ok(!rules.supportsAllies({damage:10,poison:1}));
    assert.ok(rules.supportsAllies({heal:5}));
});
test('Catálogo web y GLB locales coinciden', () => {
    const models = vm.runInNewContext(read('assets/models/catalog.js')+';[...WORLD_MODELS,...MONSTER_MODELS,...PERSONAJE_MODELS]');
    assert.equal(new Set(models.map(m=>m.id)).size,models.length);
    for (const model of models) assert.ok(fs.existsSync(decodeURIComponent(model.url)), model.url);
    const parts = vm.runInNewContext(read('assets/armor/armor-assets.js')+';ARMOR_PARTS');
    const pieces = parts.flatMap(part=>part.replace || part.attach.map(a=>a.node));
    assert.equal(pieces.length,19);
    for(const name of [...pieces,'survivor']) {
        const data = fs.readFileSync(name==='survivor'?'assets/survivor.glb':'assets/armor/Ceniza/'+name+'.glb');
        assert.equal(data.toString('ascii',0,4),'glTF');
        assert.equal(data.readUInt32LE(8),data.length);
        const json = JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
        if (name==='survivor') assert.equal(json.nodes.length,16);
        else assert.equal(json.nodes[0].name,name);
    }
});
test('Orden de carga de los dos HTML y equipo inicial', () => {
    for (const file of ['index.html','index-personaje.html']) {
        const html = read(file);
        const ctx = vm.createContext({});
        for (const tag of html.matchAll(/<script src="([^"]+)"><\/script>/g)) {
            const script = tag[1];
            if (script.startsWith('https:')) continue;
            if (script === 'gear.js') vm.runInContext(read('assets/armor/catalog.js'), ctx);
            if (['gear.js','firebase-config.js','auth.js','dungeon.js','services.js','character.js','inventory.js'].includes(script))
                vm.runInContext(read(script),ctx);
        }
        assert.equal(vm.runInContext('Object.keys(starterGear).length',ctx),249);
        for (const block of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(block[1]);
    }
});

test('Una bolsa vacía no recupera objetos vendidos al regresar a una sala',async () => {
    let patch;
    const state = {
        'playerInventoryState/p/initialized':true,
        'dungeonData/room/instances/items':{ old:{id:'old',ownerId:'p',slot:1,equipped:false} }
    };
    const ctx = vm.createContext({db:{ref:key=>({
        once:async()=>({val:()=>state[key],exists:()=>key in state}),
        update:async changes=>{patch=changes}, set:async value=>{state[key]=value}
    })}});
    vm.runInContext(read('inventory.js'),ctx);
    await ctx.syncUniversalBagToDungeon('p','room');
    assert.equal(patch['dungeonData/room/instances/items/old'],null);
    assert.equal(state['playerInventories/p'],undefined);
});


test('Alfa aislada, sin acceso heredado ni permisos globales', () => {
    const policy = JSON.parse(read('database.rules.json')).rules;
    const ctx = vm.createContext({});
    vm.runInContext(read('firebase-config.js'),ctx);
    assert.equal(policy['.read'],false);
    assert.equal(policy.gameUsers,undefined);
    assert.equal(policy.accounts,undefined);
    for (const root of ['accounts','profiles','playerInventories','playerEquipment','playerInventoryState','dungeonData','dungeonCatalog']) {
        assert.equal(vm.runInContext("gamePath('"+root+"/x')",ctx),'alpha/'+root+'/x');
        assert.ok(policy.alpha[root]);
    }
    assert.match(policy.alpha.accounts['.read'],/query.equalTo === auth.uid/);
    assert.match(policy.alpha.playerInventories.$id['.write'],/beginsWith/);
    assert.ok(policy.npcs['.write'].includes(vm.runInContext('ADMIN_UID',ctx)));
    assert.doesNotMatch(game+read('auth.js')+read('inventory.js'),/friendlyAuthError|userAccounts|gameUsers|passwordHash/);
});

test('Solo usuarios verificados o el UID administrador abren perfil', async () => {
    const user={uid:'nuevo',email:'a@example.invalid',emailVerified:false};
    const paths=[];
    const ctx=vm.createContext({firebase:{auth:()=>({currentUser:user})},authOperation:0,normalizeEmail:x=>x,
        db:{ref:path=>{paths.push(path);return {once:async()=>({val:()=>null}),set:async p=>assert.equal(p.characterCount,0)}}}});
    vm.runInContext(read('firebase-config.js')+'\n'+read('auth.js'),ctx);
    await assert.rejects(ctx.openProfile(user,0),/correo/);
    assert.deepEqual(paths,[]);
    user.emailVerified=true;
    assert.equal(await ctx.openProfile(user,0),true);
    assert.equal(ctx.isAdmin,false);
    assert.equal(ctx.currentUser.id,user.uid);
    assert.deepEqual(paths,['profiles/nuevo']);
    user.uid=vm.runInContext('ADMIN_UID',ctx);
    user.emailVerified=false;
    await ctx.openProfile(user,0);
    assert.equal(ctx.isAdmin,true);
});

test('Taller independiente, bloqueo y rendimientos decrecientes', () => {
    const start = {level:1,xp:80};
    assert.throws(() => rules.advanceCraft(start,2));
    assert.deepEqual(rules.advanceCraft(start,1),{level:2,xp:0});
    assert.deepEqual(start,{level:1,xp:80});
    assert.ok(rules.advanceCraft({level:8,xp:0},8).xp > rules.advanceCraft({level:8,xp:0},1).xp);
    assert.equal(rules.recipeLevel(undefined),1);
});

test('Área circular ordenada desde el centro y limitada a objetivos vivos', () => {
    const targets = [4,1,3,2].map(x => ({x,z:0,id:String(x),health:x===1 ? 0 : 10}));
    assert.deepEqual(rules.nearby(targets,{x:1,z:0},2,0).map(p=>p.id),['2','3']);
    assert.deepEqual(rules.nearby(targets,{x:1,z:0},2,1).map(p=>p.id),['2']);
});

test('Catálogo compartido y persistencia de sesión por pestaña', async () => {
    const calls=[];
    const auth = Object.assign(()=>({setPersistence:async mode=>calls.push(mode)}),{Auth:{Persistence:{SESSION:'session'}}});
    const ctx = vm.createContext({firebase:{auth},Dungeon:rules,ARMOR_PARTS:[{id:'a',name:'A'}]});
    vm.runInContext(read('gear.js')+'\n'+read('auth.js'),ctx);
    await Promise.all([ctx.sessionPersistence(),ctx.sessionPersistence()]);
    assert.deepEqual(calls,['session']);
    const saved = {'ceniza-a':{published:false}};
    assert.equal(ctx.withStarterGear(saved)['ceniza-a'].published,false);
    assert.equal(ctx.withStarterGear({})['ceniza-a'].published,false);
    assert.match(game,/rawDb.ref\('\.info\/serverTimeOffset'\)/);
});

test('Cada diseño se compra una vez y colocarlo o reemplazar suelo es gratis', async () => {
    const patches=[], messages=[];
    const ctx=vm.createContext({Dungeon:rules,myId:'p',brushHeight:0,floorTiles:{a:'t:losa',b:true},
        showToast:m=>messages.push(m),db:{ref:()=>({update:async changes=>patches.push(changes)})}});
    vm.runInContext(read('services.js')+"\ncanBuild=true;walletOwner='p';",ctx);
    const paint = keys=>ctx.saveFloorBrush(keys,rules.brush(ctx.floorTiles,keys,'grid',100),false);
    await paint(['c']);
    assert.equal(patches.length,0);
    assert.match(messages.pop(),/adquirida/);
    vm.runInContext("selectedTexture='losa'",ctx);
    await paint(['b']);
    assert.equal(patches.length,0);
    const before={wallet:{credits:10,revision:4},initialized:true};
    const after=ctx.purchaseTile(before,'losa');
    assert.equal(after.wallet.credits,0);
    assert.equal(after.wallet.revision,5);
    assert.equal(after.initialized,true);
    assert.equal(after.floorDesigns.losa,true);
    assert.equal(ctx.purchaseTile(after,'nexo'),undefined);
    assert.equal(ctx.purchaseTile(before,'falsa'),undefined);
    assert.equal(ctx.purchaseTile({...after,wallet:before.wallet},'losa'),undefined);
    ctx.state=after;
    vm.runInContext('ownedTiles=state.floorDesigns;wallet=state.wallet',ctx);
    await paint(['a']);
    assert.equal(patches.length,0);
    await paint(['a','b','c','c']);
    assert.equal(patches[0]['world/tiles/b'],'t:losa');
    assert.equal(patches[0]['world/tiles/c'],'t:losa');
    assert.ok(!('playerInventoryState/p/wallet' in patches[0]));
    await ctx.saveFloorBrush(['a'],rules.brush(ctx.floorTiles,['a'],null,100),true);
    assert.equal(patches[1]['world/tiles/a'],null);
    assert.ok(!('playerInventoryState/p/wallet' in patches[1]));
});

test('Una fabricación agrupa bolsa, equipo, XP y revisión. Un rechazo no entrega nada', async () => {
    const patches=[], messages=[];
    const ctx=vm.createContext({ Dungeon:rules, myId:'p', players:{p:{x:0,z:0}},
        WORLD_ITEM_UI_RANGE:7, worldItemStatus:()=>({busy:false}),serverNow:()=>1000,
        items:{desk:{craftStation:true,location:{type:'world',x:1,z:1}}},
        instances:{ore:{id:'ore',ownerId:'p',slot:0,stackCount:3}}, defs:{},
        document:{getElementById:()=>({hidden:false})}, showToast:m=>messages.push(m),
        renderCraftPlayerPanel(){}, db:{ref:()=>({update:async patch=>{
            patches.push(patch);throw Error('rechazada');
        }})}
    });
    vm.runInContext(read('inventory.js')+'\n'+read('services.js')+
        "\nwalletOwner='p';stationId='desk';",ctx);
    const updates={'instances/items/ore/stackCount':1,
        'instances/items/bar':{id:'bar',ownerId:'p',slot:1,defId:'metal'}};
    assert.equal(ctx.commitCraft({requiredLevel:2},updates),false);
    assert.equal(ctx.commitCraft({requiredLevel:1},updates),true);
    assert.equal(ctx.commitCraft({requiredLevel:1},updates),false);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(patches.length,1);
    assert.equal(patches[0]['playerInventoryState/p/workshop'].xp,20);
    assert.equal(patches[0]['playerInventoryState/p/wallet'].revision,1);
    assert.equal(patches[0]['playerInventories/p/ore'].stackCount,1);
    assert.equal(patches[0]['playerInventories/p/bar'].defId,'metal');
    assert.equal(patches[0]['playerEquipment/p/bar'],null);
    assert.equal(ctx.instances.ore.stackCount,3);
    assert.equal(vm.runInContext('workshop.xp + pendingShopItems.size',ctx),0);
    assert.match(messages[0],/rechazada/);
});

test('La mochila equipada define el cupo y cambiar de mochila conserva el acceso al excedente',()=>{
    const defs={a:{armorPart:'mochila',backpackSlots:34}, b:{armorPart:'mochila',backpackSlots:6}};
    assert.equal(rules.capacity([],defs),20);
    for(const id of ['a','b']) assert.equal(rules.capacity([{defId:id}],defs),defs[id].backpackSlots);
    const ctx=vm.createContext({Dungeon:rules,defs});
    vm.runInContext(read('inventory.js'),ctx);
    assert.equal(ctx.visibleCapacity([{slot:32}],6),33);
    assert.equal(ctx.visibleCapacity([],6),6);
    assert.equal(rules.packSize(1000),200);
});

test('Las dos celdas de una hombrera representan una sola instancia',()=>{
    const ctx=vm.createContext({defs:{d:{armorPart:'hombros'}}});
    vm.runInContext(game.slice(game.indexOf('function equippedAt'),game.indexOf('const EQUIP_SLOT_COUNT')),ctx);
    const item={defId:'d',slot:3};
    for(const slot of [3,5]) assert.equal(ctx.equippedAt([item],slot),item);
    assert.equal(ctx.equippedAt([item],1),undefined);
});

test('La amenaza se acumula sin límite de distancia y descarta muertos y desconectados',()=>{
    const players={a:{health:30,x:0},b:{health:15,x:100},c:{health:0}};
    const threat={a:15,b:10,c:100,d:200};
    assert.equal(rules.highestThreat(threat,players),'a');
    threat.b+=10;
    assert.equal(rules.highestThreat(threat,players),'b');
    assert.equal(rules.highestThreat({},players),undefined);
});

test('Los límites de las cuatro zonas coinciden con el alcance y la orientación',()=>{
    const cast={x:2,z:1,radius:4,angle:0};
    const inside=(shape,x,z)=>rules.inCast({...cast,shape},{x,z});
    for(const shape of ['circle','target']){
        assert.ok(inside(shape,2,-3));
        assert.ok(!inside(shape,2,-3.01));
    }
    assert.ok(inside('cone',4,3));
    assert.ok(!inside('cone',4,2));
    assert.ok(!inside('cone',2,5.01));
    assert.ok(inside('wave',4,5));
    assert.ok(!inside('wave',4.01,5));
    assert.ok(!inside('wave',2,0));
    cast.angle=Math.PI/2;
    assert.ok(inside('wave',5,1));
    assert.ok(!inside('cone',1,1));
});

test('Necesidad tiene prioridad y cada participante elegible de esa prioridad tira un dado',()=>{
    const eligible={a:'A',b:'B',c:'C'};
    const values=[0,.3,.999,.5];
    const result=rules.rollLoot({eligible,votes:{a:2,b:1,c:2,d:2}},()=>values.shift());
    assert.equal(result.winner,'c');
    assert.deepEqual(result.rolls,[{id:'c',value:100},{id:'a',value:1}]);
    assert.equal(rules.rollLoot({eligible,votes:{b:1}}).winner,'b');
    assert.equal(rules.rollLoot({eligible}).winner,'');
});

test('Una mecánica se resuelve al terminar, absorbe escudo y no golpea dos veces',async()=>{
    let enemy={id:'one',health:10,cast:{start:10,end:100,x:0,z:0,angle:0,shape:'circle',radius:3,damage:15,impactFx:'storm'}};
    let player={id:'p',x:0,z:0,health:100,shield:5};
    const ctx=vm.createContext({npcLineBlocked:()=>false,Dungeon:rules,players:{p:player},mitigateDamage:n=>n,publishDamageNumber(){},
        db:{ref:path=>({transaction:async fn=>{
            const isEnemy=path==='enemies/one';
            const value=fn(isEnemy?enemy:player);
            if(value && isEnemy) enemy=value;
            else if(value) player=value;
            return {committed:!!value};
        }})}});
    vm.runInContext(read('combat.js'),ctx);
    const before=enemy;
    await ctx.resolveMechanic(before,99);
    assert.equal(player.health,100);
    await ctx.resolveMechanic(before,100);
    await ctx.resolveMechanic(before,105);
    assert.equal(enemy.impact.at,100);
    assert.equal(enemy.impact.impactFx,'storm');
    assert.equal(player.health,90);
    assert.equal(player.shield,0);
});

test('Premio pendiente con mochila llena y entrega conjunta en sala e inventario personal',async()=>{
    let capacity=1;
    const writes=[];
    const ctx=vm.createContext({Dungeon:rules,tradingNow:false,myId:'me',walletOwner:'me',wallet:{credits:21,revision:8},
        defs:{gem:{name:'Gema'}},pendingShopItems:new Set(),universalBag:{a:{slot:0}},getZoneItems:()=>[],
        bagCapacity:()=>capacity,spawnPickupReceived(){},db:{ref:()=>({update:async patch=>writes.push(patch)})}});
    vm.runInContext(read('combat.js'),ctx);
    const d={defId:'gem',result:{winner:'me'}};
    await ctx.deliverLoot('win',d);
    assert.equal(writes.length,0);
    capacity=2;
    await ctx.deliverLoot('win',d);
    const record=writes[0]['playerInventories/me/loot_win'];
    assert.equal(record.slot,1);
    assert.equal(record.location.type,'inventory');
    assert.equal(writes[0]['instances/items/loot_win'],record);
    assert.equal(writes[0]['runtime/loot/win/delivered'],true);
    assert.equal(writes[0]['playerInventoryState/me/wallet'].credits,21);
});

test('La ampliación cuesta 10 CR por pieza y no se compra sin fondos',async()=>{
    const writes=[], elements={};
    const ctx=vm.createContext({Dungeon:rules,myId:'me',floorTiles:{},showToast(){},Option:class{},
        document:{getElementById:id=>elements[id]??={}},firebase:{database:{ServerValue:{increment:n=>n}}},
        db:{ref:()=>({on(){},update:async patch=>writes.push(patch)})}});
    vm.runInContext(read('services.js')+"\ncanBuild=true;walletOwner='me';renderFloorCatalog=()=>{};initFloorLibrary(100);",ctx);
    await elements['expand-floor'].onclick();
    assert.equal(writes[0]['world/extraTiles'],1);
    assert.equal(writes[0]['playerInventoryState/me/wallet'].credits,90);
    vm.runInContext('wallet.credits=9',ctx);
    await elements['expand-floor'].onclick();
    assert.equal(writes.length,1);
});

test('Restaurar lleva las cuatro esquinas a cero sin eliminar alturas contiguas',()=>{
    const floorHeights={'0_0':4,'0_1':6,'1_0':7,'1_1':8};
    const ctx=vm.createContext({floorHeights,canEditFloor:()=>true,CELL_SIZE:2,brushSize:1,floorTiles:{'0_0':'grid'},
        tileKey:(x,z)=>x+'_'+z,db:{ref:()=>({update:patch=>{
            for(const [key,value] of Object.entries(patch)) floorHeights[key.split('/').pop()]=value;
        }})}});
    for(const name of ['restoreHeightAt','cornerHeight']){
        const pos=game.indexOf('function '+name+'(');
        vm.runInContext(game.slice(pos,game.indexOf('\n        }',pos)+10),ctx);
    }
    ctx.restoreHeightAt({x:1.95,z:1.95});
    for(const x of [0,1]) for(const z of [0,1]) assert.equal(ctx.cornerHeight(x,z),0);
    assert.equal(floorHeights['1_1'],8);
});

test('Radio y límite total incluyen al principal una sola vez',()=>{
    const primary={id:'a',x:0,z:0,health:10};
    const others=[primary,{...primary,id:'b',x:2},{...primary,id:'c',x:1},{...primary,id:'d',x:4}];
    const ids=(r,n)=>rules.secondaryTargets(others,primary,r,n).map(p=>p.id);
    assert.deepEqual(ids(0,0),[]);
    assert.deepEqual(ids(3,1),[]);
    assert.deepEqual(ids(3,2),['c']);
    assert.deepEqual(ids(3,0),['c','b']);
});

test('La textura de suelo transparente funciona en Three r128 sin userData inicial',()=>{
    const drawing={moveTo(){},lineTo(){},stroke(){},strokeRect(){this.border=true;}};
    const ctx=vm.createContext({Dungeon:rules,THREE:{CanvasTexture:class{}},
        document:{createElement:()=>({getContext:()=>drawing})}});
    vm.runInContext(read('services.js'),ctx);
    assert.equal(ctx.gridTexture().userData.hasTransparency,true);
    assert.ok(drawing.border);
    assert.equal(ctx.gridTexture(),ctx.gridTexture());
});

test('Tab muestra los radios solo mientras se mantiene pulsada en el juego',()=>{
    const handlers={};
    const ctx=vm.createContext({window:{_gameStarted:true,addEventListener:(k,f)=>handlers[k]=f},
        document:{getElementById:()=>({open:false})},isStartScreenOpen:()=>false,bindingSlot:null,aimingSlot:null,showEnemyVision:false});
    vm.runInContext(game.slice(game.indexOf("window.addEventListener('keydown'"),game.indexOf("window.addEventListener('resize', onWindowResize)")),ctx);
    const tab={key:'Tab',preventDefault(){}};
    handlers.keydown(tab);
    assert.equal(ctx.showEnemyVision,true);
    handlers.keyup(tab);
    assert.equal(ctx.showEnemyVision,false);
    handlers.keydown(tab);
    handlers.blur();
    assert.equal(ctx.showEnemyVision,false);
    handlers.keydown({...tab,target:{closest:()=>true}});
    assert.equal(ctx.showEnemyVision,false);
});

test('Las losetas del lobby se ven sin malla ni metadatos de transparencia',()=>{
    const tileMeshes={'0_0':{material:{color:{set(){}}},userData:{},visible:false}};
    const ctx=vm.createContext({scene:{},sight:null,players:{},myId:'me',floorMeshVisible:false,
        tileMeshes,floorTiles:{'0_0':'t:losa'},floorCatalog:new Map([['losa',{}]]),
        floorHeightsVersion:1,applyTileHeights(){},refreshMachineCables(){},updateTileWalls(){},floorTextureById:id=>({uuid:id})});
    vm.runInContext(game.slice(game.indexOf('function updateFloorTiles('),game.indexOf('function firstTileHit(')),ctx);
    ctx.updateFloorTiles();
    assert.equal(tileMeshes['0_0'].visible,true);
    assert.equal(tileMeshes['0_0'].material.map.uuid,'losa');
    assert.equal(tileMeshes['0_0'].material.transparent,false);
});

test('El catálogo público contiene catorce diseños y preserva texturas anteriores',()=>{
    const ctx=vm.createContext({Dungeon:rules});
    vm.runInContext(read('services.js'),ctx);
    assert.equal(vm.runInContext('floorCatalog.size',ctx),14);
    assert.equal(vm.runInContext('Array.from(floorCatalog.values()).filter(t=>t.light).length',ctx),5);
    const pos=game.indexOf('function decodePixelArt(');
    vm.runInContext(game.slice(pos,game.indexOf('\n        }',pos)+10),ctx);
    assert.deepEqual(Array.from(ctx.decodePixelArt('2|#ffffff|0,.,0,.').cells),['#ffffff','','#ffffff','']);
});

test('Veinte etapas, dotación inicial con equipo completo y compatibilidad para piezas retiradas',()=>{
    const ctx=vm.createContext({Dungeon:rules});
    vm.runInContext(read('assets/armor/catalog.js')+'\n'+read('gear.js'),ctx);
    const gear=ctx.withStarterGear({old:{armorPart:'torso',armorDesign:'hierro'}});
    assert.equal(Object.keys(gear).length,249);
    assert.equal(gear.old.published,false);
    assert.equal(Object.keys(gear).includes('old'),false);
    const designs=vm.runInContext('armorStages',ctx);
    assert.equal(designs.length,21);
    for(const [i,design] of designs.entries()){
        const set=Object.values(gear).filter(d=>d.armorDesign===design);
        const level=design==='Recluta'?1:i<10?i+1:12+2*(i-10);
        assert.equal(set.length,9);
        assert.ok(set.every(d=>d.levelReq===level && d.rarity && d.lore.length>50 && !d.lore.includes('undefined')));
        assert.ok(set.every(d=>!!d.requirements===(level>10)));
        const sum=k=>set.reduce((total,d)=>total+(d[k]||0),0);
        assert.ok(sum('health')>0);
        assert.equal(sum('backpackSlots'),20+(level-1)*4);
        if(design==='Cosmos') assert.ok(sum('magicDamage')>sum('physicalDamage'));
        if(design==='Cobre') assert.ok(sum('physicalDamage')>sum('magicDamage'));
        const folder='assets/armor/'+design+'/';
        for(const file of Object.values(vm.runInContext('ARMOR_DESIGNS.find(d=>d.id==="'+design+'").parts',ctx)))
            assert.ok(fs.existsSync(file),file);
        if(i) for(const part of ['upperArm','shin','shoe'])
            assert.ok(!fs.readFileSync(folder+part+'L.glb').equals(fs.readFileSync(folder+part+'R.glb')));
    }
});

test('El puño se dispara al pulsar y soltar no repite ni corta el golpe',()=>{
    const ctx=vm.createContext({
        myId:'me',players:{me:{health:100}},items:{a:{id:'a',ownerId:'me',kind:'skill',punch:true}},
        enemies:{npc:{health:2}},aimingSlot:null,casting:null,lockedTargetId:null,cooldowns:{},
        actionBarSlots:()=>[{itemId:'a'}],isSupportSpell:()=>false,isSkillOnCooldown:()=>false,configureAimForSkill(){},updateAimCone(){},serverNow:()=>5000,
        getAimDirection:()=>({x:1,z:0}),getTargetInCone:()=>({id:'npc',type:'enemy'}),
        getCastSpeedBonus:()=>0,scheduleRenderUI(){},applySkillHit(){hits++},sendSkillVisual(){},
        db:{ref:()=>({set(){}})},performance:{now:()=>1},startPunchGesture:dur=>{
            gestures++;Object.assign(ctx.players.me,{punchAt:5000,punchDur:dur});
        }
    });
    let gestures=0,hits=0;
    vm.runInContext(game.slice(game.indexOf('function beginAim('),game.indexOf('function showCastBar(')),ctx);
    ctx.beginAim(0);
    assert.equal(hits,1);
    assert.equal(ctx.aimingSlot,null);
    ctx.releaseAim();
    ctx.beginAim(0);
    assert.equal(hits,1);
    assert.equal(gestures,1);
    assert.equal(ctx.players.me.punchDur,.4);
    ctx.players.me.punchAt=0;
    ctx.getTargetInCone=()=>null;
    ctx.clearAimTargetSelection=()=>{};
    ctx.beginAim(0);
    assert.equal(gestures,1);
    assert.equal(hits,1);
});

test('La mesa restaura el pedido desde los datos de sala y no consume de nuevo al vencer',()=>{
    const output={id:'made',ownerId:'p',location:{type:'container',containerId:'desk',pending:true,
        work:{kind:'craft',start:1000,end:61000,recipeId:'r'}}};
    const saved=JSON.stringify({made:output});
    const loadAt=now=>{
        const instances=JSON.parse(saved);
        const ctx=vm.createContext({myId:'p',instances,items:instances,serverNow:()=>now,
            scheduleRenderUI(){},deliverCraftDestination:()=>false,showToast(){},document:{getElementById:()=>({})}});
        vm.runInContext('let craftJob=null;\n'+read('production.js')+'\n'+
            game.slice(game.indexOf('function containerContents('),game.indexOf('function findFreeSlot('))+
            '\nrestoreStationJobs();',ctx);
        return ctx;
    };
    const active=loadAt(31000);
    assert.equal(active.containerContents('desk').length,0);
    assert.equal(vm.runInContext("stationJobs.get('desk').end",active),61000);
    assert.ok(active.activeStations({},31000).has('desk'));
    const later=loadAt(3601000);
    assert.equal(vm.runInContext("stationJobs.has('desk')",later),false);
    assert.equal(later.containerContents('desk').length,1);
    later.restoreStationJobs();
    assert.equal(later.containerContents('desk').length,1);
    assert.equal(JSON.stringify(later.instances),saved);
});

test('Arsenal con diez pares por familia y archivos independientes para cada mano',()=>{
    const ctx=vm.createContext({Dungeon:rules});
    vm.runInContext(read('assets/armor/catalog.js')+'\n'+read('gear.js'),ctx);
    const gear=ctx.withStarterGear({});
    for(const family of ['Vanguardia','Pulso','Astral']){
        for(let n=1;n<=10;n++){
            const name=family+'-'+n;
            const pair=Object.values(gear).filter(d=>d.armorDesign===name);
            assert.deepEqual(pair.map(p=>p.armorPart).sort(),['arma','brasalete']);
            assert.ok(pair.every(p=>p.levelReq===n && !p.published));
            for(const part of ['arma','brasalete','holo']){
                const file=fs.readFileSync('assets/armor/'+name+'/'+part+'.glb');
                assert.equal(file.toString('ascii',0,4),'glTF');
                assert.equal(file.readUInt32LE(8),file.length);
            }
        }
    }
});

test('Apuntar hacia atrás invierte la carrera y conserva el ángulo al frenar',()=>{
    const ctx=vm.createContext({myId:'me',myRef:null,ARMOR_PARTS:[],RUN_TUNE:{turnSpeed:10},Dungeon:rules});
    const rig=read('character.js');
    vm.runInContext(read('gear.js')+rig.slice(rig.indexOf('function angleDelta('),rig.indexOf('function updatePlayerAnimation(')),ctx);
    const p={id:'me',mesh:{rotation:{y:0}},aimYaw:2.9};
    ctx.updateFacing(p,1/60,0,0,true);
    assert.equal(p.aimYaw,2.9);
    assert.equal(p.backpedal,true);
    for(let n=0;n<55;n++) ctx.updateFacing(p,1/60,0,0,true);
    assert.ok(p.backWeight>.99);
    assert.ok(Math.abs(p.mesh.rotation.y-Math.PI)<.01);
    ctx.updateFacing(p,1/60,null,null,true);
    assert.equal(p.aimYaw,2.9);
    assert.equal(p.backpedal,false);
    assert.ok(p.mesh.rotation.y>2.9 && p.mesh.rotation.y<Math.PI);
    for(let i=0;i<80;i++){
        p.aimYaw=1;
        ctx.updateFacing(p,1/60,null,null,true);
    }
    assert.ok(Math.abs(p.mesh.rotation.y-2.9)<.001);
    p.skillFacing=.5;
    for(let i=0;i<80;i++) ctx.updateFacing(p,1/60,null,null,false);
    assert.ok(Math.abs(p.mesh.rotation.y-.5)<.001);
});

test('La dirección de carrera admite 360 grados y respeta el cono y alcance de cada habilidad',()=>{
    const ctx=vm.createContext({Dungeon:rules,ARMOR_PARTS:[],myId:'p',players:{p:{x:0,z:0}},moveTarget:{x:1,z:0}});
    vm.runInContext(read('gear.js')+game.slice(game.indexOf('function walkingYaw('),game.indexOf('function getAimDirection('))+
        game.slice(game.indexOf('function isTargetInCone('),game.indexOf('function clearAimTargetSelection(')),ctx);
    const check=(x,z)=>ctx.isTargetInCone({x,z},ctx.players.p,null,8,Math.PI,'player','other');
    assert.ok(check(0,4)&&check(0,-4)&&check(3,0));
    assert.ok(check(-1,1));
    assert.equal(check(-9,0),false);
    const rear=dir=>ctx.isTargetInCone({x:-3,z:0},ctx.players.p,{x:dir,z:0},8,.2,'player','other');
    assert.ok(rear(-1));
    assert.ok(!rear(1));
    ctx.moveTarget=null;
    assert.ok(check(-1,1));
});

test('Moverse interrumpe un buff que exige quedarse quieto y conserva una curación móvil',()=>{
    const bar={style:{}},writes=[];
    const ctx=vm.createContext({players:{me:{buffCastAt:300}},myId:'me',cooldowns:{},
        casting:{skillId:'s'},isSupportSpell:()=>true,items:{s:{buff:true,stay:true}},myRef:{update:v=>writes.push(v)},
        ensureMoveMarker(){},cancelMyPickup(){},placeMoveMarker(){},setTimeout(){},
        document:{getElementById:()=>bar},THREE:{Vector3:class{constructor(x,y,z){Object.assign(this,{x,y,z})}}}});
    vm.runInContext(game.slice(game.indexOf('function setMoveTarget('),game.indexOf('function startDash('))+
        game.slice(game.indexOf('function interruptCast('),game.indexOf('function updateCasting(')),ctx);
    ctx.setMoveTarget({x:2,z:3});
    assert.equal(ctx.casting,null);
    assert.equal(ctx.cooldowns.s,undefined);
    assert.equal(ctx.players.me.buffCastAt,0);
    assert.ok(writes.some(v=>v.charge===null));
    assert.equal(ctx.moveTarget.z,3);
    const heal={skillId:'heal',direct:true,ally:'me'};
    ctx.items.heal={stay:false,targetMode:'ally'};
    ctx.casting=heal;
    ctx.setMoveTarget({x:4,z:6});
    ctx.setMoveTarget({x:2,z:5});
    assert.equal(ctx.moveTarget.z,5);
    assert.equal(ctx.casting,heal);
});

test('Spells por rol y nivel, pasivas publicadas sin apilar copias del inventario',()=>{
    const ctx=vm.createContext({Dungeon:rules});
    vm.runInContext(read('services.js'),ctx);
    const active={kind:'skill',skillRole:'caster',unlockLevel:4,published:true};
    const passive={...active,passive:true,passiveStat:'health',passiveValue:12};
    const p={level:4,role:'caster'};
    ctx.data=[active,passive,{...passive,published:false},{...passive,skillRole:'healer'}];
    vm.runInContext('roleSpells=data',ctx);
    assert.ok(ctx.canUseSpell(active,p));
    assert.equal(ctx.canUseSpell(passive,p),false);
    assert.equal(ctx.applyPassives({health:100},p).health,112);
    for(const other of [{...p,level:3},{...p,role:'tanque'}]){
        assert.equal(ctx.canUseSpell(active,other),false);
        assert.equal(ctx.applyPassives({health:100},other).health,100);
    }
});

test('El fondo de botín se vacía a los treinta segundos y desactiva votos vencidos',()=>{
    let now=10000,percent;
    const button={},card={dataset:{key:'a'},style:{setProperty:(_,value)=>percent=value},querySelectorAll:()=>[button]};
    const ctx=vm.createContext({serverNow:()=>now,document:{getElementById:()=>({children:[card]})}});
    vm.runInContext(read('combat.js')+'\nlootDrops.a={until:serverNow()+LOOT_MS}',ctx);
    ctx.updateLootTimers();assert.equal(percent,'100%');
    now+=15000;ctx.updateLootTimers();assert.equal(percent,'50%');
    now+=15000;ctx.updateLootTimers();assert.equal(percent,'0%');
    assert.ok(button.disabled);
});

test('La tienda comienza vacía y solo recupera las publicaciones explícitas, sin tocar Spells',()=>{
    const ctx=vm.createContext({Dungeon:rules});
    vm.runInContext(read('assets/armor/catalog.js')+'\n'+read('gear.js'),ctx);
    const initial=ctx.withStarterGear({old:{id:'old',published:true},a:{id:'a'}});
    assert.ok(Object.values(initial).every(d=>d.published===false));
    const next=ctx.withStarterGear({'ceniza-torso':{shopListed:true,published:true},a:{shopListed:false,published:true},
        p:{kind:'skill',skillRole:'healer',published:true}});
    assert.deepEqual(Object.keys(next).filter(id=>next[id].published&&!next[id].skillRole),['ceniza-torso']);
    assert.ok(next.p.published);
    assert.throws(()=>rules.exchange({def:next.p}),/disponible/);
    assert.throws(()=>rules.exchange({def:initial.old}),/disponible/);
});

test('Fichas sin tiempos de construcción ni valores nulos y comparación por pieza bilateral',()=>{
    const ctx=vm.createContext({fmtNum:String,defs:{h:{name:'Actual',armorPart:'hombros',health:8}},
        isStartScreenOpen:()=>true,document:{getElementById:()=>({hidden:false})},
        pendingDungeonAccount:{id:'p'},universalEquipmentOwnerId:'p',universalEquipment:{x:{slot:5,defId:'h'}}});
    vm.runInContext(game.slice(game.indexOf('function itemTooltip('),game.indexOf('function fillTooltip(')),ctx);
    const prop={name:'Mesa',health:0,damage:0,moveSpeed:0,defense:0,buildTime:10,collectTime:3};
    assert.equal(ctx.itemTooltip(prop),'Mesa');
    assert.equal(ctx.itemTooltip({...prop,moveSpeed:-5}),'Mesa\nVelocidad de movimiento: -5%');
    assert.equal(ctx.comparisonPiece({armorPart:'hombros'}).name,'Actual');
    assert.equal(ctx.comparisonPiece({armorPart:'hombros',equipped:true}),null);
    assert.equal(ctx.comparisonPiece({armorPart:'arma'}),null);
});

test('La ficha de personaje comparte la bonificación pasiva de la partida',()=>{
    const html=read('index-personaje.html');
    const ctx=vm.createContext({Dungeon:rules,PREVIEW_ROLE_LABELS:{caster:'DPS'},PREVIEW_DEFAULT_ROLE_STATS:{caster:{health:70}},PREVIEW_BASE_STATS:{}});
    vm.runInContext(html.slice(html.indexOf('function computePreviewStats('),html.indexOf('return stats;',html.indexOf('function computePreviewStats(')))+'return stats;}',ctx);
    const player={role:'caster',level:3},spells=[{kind:'skill',skillRole:'caster',passive:true,passiveStat:'health',passiveValue:6,unlockLevel:3}];
    assert.equal(ctx.computePreviewStats({player,spells}).health,76);
});

test('Cancelar un personaje nuevo restaura al personaje del lobby incluso si era el único',()=>{
    const nodes={};
    function node(){
        return {children:[],dataset:{},classList:{remove(){},toggle(){}},addEventListener(){},focus(){},
            appendChild(el){this.children.push(el)},append(...els){this.children.push(...els)},setAttribute(){},set textContent(v){this.children=[];this.text=v}};
    }
    const document={createElement:node,querySelectorAll:()=>[],getElementById:id=>nodes[id]??=node()};
    const selected={id:'p',key:'p',name:'Luna',role:'caster',level:7};
    const ctx=vm.createContext({document,window:{_gameStarted:true},Dungeon:rules,currentUser:{id:'u',characterCount:1},
        activeDungeonId:rules.lobby('u'),myId:'p',characterAccounts:[selected],previewAccount:selected,previewAccountKey:'p',
        pendingDungeonAccount:selected,pendingRole:'tanque',ROLE_IDS:['caster'],ROLE_LABELS:{caster:'DPS'},setCharacterStatus(){},
        setStartScreenTab(){},renderCharacterSummary(){},previewNewCharacter(){}});
    const section=(a,b)=>game.slice(game.indexOf('function '+a+'('),game.indexOf('function '+b+'('));
    vm.runInContext(section('clearCharacterPreview','previewCharacter')+section('renderCharacterList','setDungeonStatus')+
        section('showCharacterForm','selectCharacter').trimEnd().replace(/async$/,''),ctx);
    for(const count of [1,2]){
        if(count===2) ctx.characterAccounts.push({id:'q',key:'q',name:'Sol'});
        ctx.showCharacterForm();
        assert.ok(nodes['character-list'].hidden);
        ctx.hideCharacterForm();
        assert.equal(nodes['character-list'].hidden,false);
        assert.equal(nodes['character-form'].hidden,true);
        assert.equal(nodes['character-list'].children.length,count);
        const row=nodes['character-list'].children[0];
        assert.equal(row.dataset.accountKey,'p');
        assert.equal(row.children[1].children[0].text,'Luna');
        assert.equal(row.children[2].children[1].text,'7');
    }
});

test('Una recompensa por muerte, también al reaparecer en el mismo punto', async () => {
    const labels = [];
    let hp = 5, wallet = null, xp = 0;
    const ctx = vm.createContext({
        serverNow:Date.now,Dungeon:rules, myId:'me', players:{me:{x:1,z:1}}, enemies:{spawn:{defId:'a',health:5,x:1,y:1,z:1}},
        npcDefs:{a:{gold:12,xp:0}}, publishDamageNumber(){},claimEnemyLoot(){},
        spawnDamageNumberSprite(x,y,z,label){ labels.push(label); },
        grantXp:async amount=>{ xp+=amount; },
        db:{ref(path){
            if (path === 'playerInventoryState/me/wallet') return {async transaction(fn){
                wallet = fn(wallet);
                return {committed:true};
            }};
            assert.equal(path,'enemies/spawn/health');
            return {transaction(fn,done){
                const next = fn(hp);
                hp = next ?? hp;
                done(null,next!==undefined,{val:()=>hp});
            }};
        }}
    });
    const services = read('services.js');
    vm.runInContext(services.slice(services.indexOf('async function creditNpcGold'),services.indexOf('function connectWorkshop')),ctx);
    vm.runInContext(game.slice(game.indexOf('function rewardAmount('),game.indexOf('function applySkillHit(')),ctx);
    const kill = () => ctx.damageEnemyById('spawn',5,'me');
    kill();
    kill();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(xp,0);
    assert.equal(wallet.credits,rules.initialWallet().credits+12);
    assert.deepEqual(labels,['+12 ORO']);
    hp=5;
    ctx.npcDefs.a.xp=25;
    kill();
    hp=5;
    ctx.enemies.spawn.isDummy=true;
    kill();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(xp,25);
    assert.equal(wallet.credits,rules.initialWallet().credits+24);
    assert.equal(wallet.revision,2);
    assert.deepEqual(labels,['+12 ORO','+25 XP','+12 ORO']);
});

test('El texto flotante mantiene el brillo inicial y termina a los 2,4 segundos', () => {
    let time=1000;
    const sprite={position:{copy(origin){return Object.assign(this,origin)}},material:{map:{dispose(){}},dispose(){}}};
    const ctx=vm.createContext({scene:{remove(){}},performance:{now:()=>time},damageSprites:[{sprite,origin:{x:0,y:2},born:0}]});
    vm.runInContext(game.slice(game.indexOf('function updateDamageNumbers()'),game.indexOf('let npcLastDamageCleanup')),ctx);
    ctx.updateDamageNumbers();
    const height=sprite.position.y;
    ctx.updateDamageNumbers();
    assert.equal(sprite.position.y,height);
    assert.equal(sprite.material.opacity,1);
    time=1800;
    ctx.updateDamageNumbers();
    assert.equal(sprite.material.opacity,0.5);
    time=2400;
    ctx.updateDamageNumbers();
    assert.equal(ctx.damageSprites.length,0);
});

test('La visión se corta en la primera pared y se abre al acercarse al pasillo', () => {
    const ctx=vm.createContext({});
    vm.runInContext(read('vision.js'),ctx);
    const walls=[
        {id:'frente',left:3,right:4,top:-10,bottom:2},
        {id:'fondo',left:5,right:6,top:-10,bottom:2}
    ];
    const view=z=>ctx.traceSight({x:0,z},16,walls,2,()=>true);
    assert.equal(view(0).visible({x:2,z:0}),true);
    assert.equal(view(0).visible({x:7,z:0}),false);
    assert.equal(view(0).visible({x:8,z:3}),false);
    assert.equal(view(3).visible({x:8,z:3}),true);
    assert.equal(view(3).visible({x:17,z:3}),false);
    assert.equal(view(0).walls.has('frente'),true);
    assert.equal(view(0).walls.has('fondo'),false);
    const gap=ctx.traceSight({x:1,z:1},16,[],2,(x,z)=>x!==1);
    assert.equal(gap.visible({x:5,z:1}),false);
    assert.equal(gap.visible({x:-5,z:1}),true);
});

test('Mover libera el origen y conserva altura y grilla sin duplicar', () => {
    const item={id:'a',location:{type:'world',x:1,z:1,y:3}};
    const ctx=vm.createContext({CELL_SIZE:2,sight:null,items:{a:item},isArmorItem:()=>false,
        floorTiles:{'0_0':true,'1_0':true},terrainHeightAt:x=>x,draggingItemId:null});
    const part=(a,b)=>game.slice(game.indexOf('function '+a+'('),game.indexOf('function '+b+'('));
    vm.runInContext(part('tileKey','decodePixelArt') + part('worldItemElev','worldItemDespawns')
        + part('worldDestination','beginWorldPlacement'),ctx);
    const place=x=>ctx.worldDestination(item,{x,z:1});
    assert.equal(place(1).valid,true);
    assert.deepEqual({...place(2.6)},{x:3,y:5,z:1,valid:true});
    assert.equal(place(5).valid,false);
    ctx.items.b={id:'b',location:{type:'world',x:3,z:1}};
    assert.equal(place(3).valid,false);
    assert.doesNotMatch(read('index.html'),/world-duplicate|duplicateWorldItem/);
});

test('El tope corta XP sobrante y cada reset conserva los puntos y las pasivas',()=>{
    const p={level:29,xp:11599,resets:9,statPoints:5,allocatedStats:{health:81}};
    const {next,gained}=rules.gainXp(p,200);
    assert.equal(next.level,30);
    assert.equal(gained,1);
    assert.equal(next.xp,0);
    assert.equal(next.statPoints,6);
    assert.equal(rules.gainXp(next,100),null);
    const wallet={credits:10001,revision:3};
    assert.equal(rules.resetPlan(p,wallet),null);
    assert.equal(rules.resetPlan(next,{credits:9999}),null);
    const reset=rules.resetPlan(next,wallet);
    assert.equal(rules.levelLabel(reset.next),'1 · R10');
    assert.deepEqual(reset.wallet,{credits:1,revision:4});
    assert.equal(reset.next.statPoints,6);
    assert.equal(reset.next.allocatedStats.health,81);
    assert.equal(rules.spellUnlocked({skillRole:'caster',passive:true,unlockLevel:30},{...reset.next,role:'caster'}),true);
    assert.equal(rules.resetPlan(reset.next,wallet),null);
    assert.equal(rules.gainXp(reset.next,400).next.statPoints,7);
});

test('Equipo de ingreso completo y comparación de atributos que desaparecen',()=>{
    const ctx=vm.createContext({Dungeon:rules});
    vm.runInContext(read('assets/armor/catalog.js')+'\n'+read('gear.js')+'\n'+
        game.slice(game.indexOf('const EQUIP_BODY_CELLS'),game.indexOf('const CELL_SIZE')),ctx);
    const outfit=Object.values(ctx.recruitEquipment('p'));
    assert.equal(outfit.length,9);
    assert.equal(new Set(outfit.map(i=>i.slot)).size,9);
    assert.ok(outfit.every(i=>i.ownerId==='p' && i.equipped && i.defId.startsWith('recluta-')));
    const catalog=ctx.withStarterGear({});
    const rows=ctx.gearRows(catalog['umbral-arma'],catalog['recluta-arma']);
    assert.ok(rows.some(r=>r.label==='Daño físico' && r.delta===-1));
    assert.ok(rows.some(r=>r.label==='Daño mágico' && r.delta>0));
    assert.equal(ctx.gearRows({physicalDamage:4},{damage:4})[0].delta,0);
});

test('Los requisitos excluyen equipo y pasivas, incluso al volver al nivel uno',()=>{
    const player={id:'me',role:'caster',level:30,allocatedStats:{magicDefense:21}};
    const ctx=vm.createContext({Dungeon:rules,players:{me:player},myId:'me',showToast(){},fmtNum:String,
        statLayers:[stats=>({...stats,magicDamage:stats.magicDamage+99})]});
    vm.runInContext(read('assets/armor/catalog.js')+'\n'+read('gear.js')+'\n'+
        game.slice(game.indexOf('const BASE_STATS ='),game.indexOf('let pendingRole'))+
        game.slice(game.indexOf('function computeStatsFor('),game.indexOf('function computeStats()'))+
        game.slice(game.indexOf('function canUseItemByLevel('),game.indexOf('function containerContents(')),ctx);
    const item=ctx.withStarterGear({})['umbral-torso'];
    assert.equal(ctx.canUseItemByLevel(item),true);
    assert.equal(ctx.canUseItemByLevel({...item,requirements:{magicDamage:41}}),false);
    player.allocatedStats.magicDamage=1;
    assert.equal(ctx.canUseItemByLevel({...item,requirements:{magicDamage:41}}),true);
    const before=ctx.computeStatsFor('me');
    Object.assign(player,rules.resetPlan(player,{credits:10000,revision:0}).next);
    assert.deepEqual(ctx.computeStatsFor('me'),before);
    assert.equal(ctx.canUseItemByLevel(item),false);
});

test('Reset y pago comparten la misma escritura que la ficha de la sala',async()=>{
    const writes=[];
    const ctx=vm.createContext({Dungeon:rules,myId:'p',walletOwner:'p',playerReady:true,tradingNow:false,
        wallet:{credits:11000,revision:2},players:{p:{level:30,allocatedStats:{health:17},statPoints:7,progressVersion:12}},
        db:{ref:()=>({update:async data=>writes.push(data)})},showToast(){},confirm:()=>false});
    vm.runInContext(game.slice(game.indexOf('function saveProgress('),game.indexOf('function grantXp(')),ctx);
    await ctx.resetCharacterLevel();
    assert.equal(writes.length,0);
    ctx.confirm=()=>true;
    await Promise.all([ctx.resetCharacterLevel(),ctx.resetCharacterLevel()]);
    assert.equal(writes.length,1);
    const patch=writes[0];
    assert.equal(patch['playerInventoryState/p/wallet'].credits,1000);
    assert.equal(patch['playerInventoryState/p/wallet'].revision,3);
    assert.equal(patch['playerInventoryState/p/progress'].progressVersion,13);
    assert.equal(patch['players/p/resets'],1);
    assert.equal(patch['players/p/level'],1);
    assert.equal(patch['players/p/statPoints'],7);
    assert.equal(patch['players/p/allocatedStats'].health,17);
});


test('La portada conecta cada refugio al centro y reserva la escotilla exterior',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('welcome.js'),ctx);
    let count=0;
    for(const level of [0,1,2,3,4,5]){
        const {world:{tiles},instances:{items}}=ctx.welcomePlan(level);
        if(level<3) assert.ok(Object.keys(tiles).length>count);
        count=Object.keys(tiles).length;
        if(level) assert.ok(Object.values(tiles).includes('t:puerta'));
        const seen=new Set(['0_0']);
        for(const key of seen){
            const [x,z]=key.split('_').map(Number);
            for(const k of [x+1+'_'+z,x-1+'_'+z,x+'_'+(z+1),x+'_'+(z-1)]) if(tiles[k]) seen.add(k);
        }
        assert.equal(seen.size,count);
        const occupied=new Set(['0_0']);
        for(const {location:{x,z},defId} of Object.values(items)){
            const key=Math.floor(x/2)+'_'+Math.floor(z/2);
            assert.equal(occupied.has(key),false);
            occupied.add(key);
            assert.equal(!!tiles[key],defId!=='astra-red-airlock');
            assert.notEqual(tiles[key],'t:puerta');
        }
    }
});

test('La demostración sale del área antes del impacto y recupera visión con oxígeno',()=>{
    const Astra=require('./astra.js');
    const ctx=vm.createContext({Astra,easePose:t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);}});
    vm.runInContext(read('welcome.js'),ctx);
    const mechanics=Astra.npcs['astra-npc-filo'].mechanics;
    mechanics.forEach((m,i)=>{
        const start=10.6*i+2.35;
        const cast=ctx.welcomeDuel(start+.01,mechanics);
        const hit=ctx.welcomeDuel(start+m.duration+.01,mechanics);
        assert.ok(cast.warning && hit.impact);
        assert.equal(cast.area.shape,m.shape);
        assert.ok(Math.hypot(hit.area.x-hit.player.x,hit.area.z-hit.player.z)>m.radius);
        assert.ok(Math.hypot(hit.enemy.x-cast.enemy.x,hit.enemy.z-cast.enemy.z)<.01);
    });
    assert.ok(ctx.welcomeAir(0)>ctx.welcomeAir(3));
    assert.ok(ctx.welcomeAir(3)>ctx.welcomeAir(6));
    assert.ok(Math.abs(ctx.welcomeAir(8)-ctx.welcomeAir(0))<.01);
});

test('El cambio de equipo preserva todas las piezas salvo la enfocada',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('welcome.js'),ctx);
    const suit=id=>['cabeza','arma','brasalete','pies','piernas','torso','hombros'].map(armorPart=>({armorPart,armorDesign:id}));
    const first=suit('A'),next=suit('B');
    for(const item of next){
        const mixed=ctx.welcomeSwap(first,next,item.armorPart);
        assert.deepEqual(mixed.filter((p,i)=>p!==first[i]),[item]);
    }
    const sets=['A','B','C','D','E','F'].map(suit);
    let previous=sets[0];
    const order=Array.from(ctx.welcomeAscent(sets,sets),({gear})=>{
        const changes=gear.filter((piece,i)=>piece!==previous[i]);
        assert.equal(changes.length,1);
        previous=gear;
        return changes[0].armorPart;
    });
    assert.deepEqual(order,['pies','piernas','arma','torso','cabeza','hombros']
        .flatMap((part,i)=>Array([2,1,2,1,1,1][i]).fill(part)));
});

test('La portada recorre el catálogo construible y todas las familias de efectos',()=>{
    const Astra=require('./astra.js');
    const ctx=vm.createContext({Astra,floorCatalog:new Map([['losa',{}],['puerta',{gate:true}]])});
    vm.runInContext(read('combat.js')+read('welcome.js'),ctx);
    const {buildings,tiles,spawns,supplies}=ctx.welcomeCatalog();
    const all=Object.values(Astra.catalog);
    assert.deepEqual(Array.from(buildings,d=>d.id),all.filter(d=>Astra.machine(d)||d.containerSlots||d.decorative).map(d=>d.id));
    assert.equal(spawns.length,all.filter(d=>d.npcId).length);
    assert.equal(supplies.length,all.filter(d=>d.restoreHp||d.restoreEnergy||d.supply).length);
    assert.deepEqual(Array.from(tiles),['losa']);
    const rounds=ctx.welcomeCombat().rounds;
    for(const [field,catalog] of Object.entries({missile:'missileNames',impactFx:'impactNames',bodyFx:'bodyStyles',style:'chargeNames'})){
        const keys=Object.keys(vm.runInContext(catalog,ctx)).filter(k=>k!=='none');
        assert.deepEqual(new Set(rounds.map(r=>r[field])),new Set(keys));
    }
});

test('Montaje de portada: una salida, un cofre y tiempos reales por escena',()=>{
    const ctx=vm.createContext({Astra:require('./astra.js'),ARMOR_PARTS:[],floorCatalog:new Map()});
    vm.runInContext(read('welcome.js'),ctx);
    const catalog=ctx.welcomeCatalog();
    const shots=ctx.welcomeShots(catalog,Array(21),Array(6),Array(4),Array(8),Array(5),['filo','hielo','abismo']);
    const count=name=>shots.filter(([id])=>id===name).length;
    const seconds=name=>shots.find(([id])=>id===name)[1];
    for(const name of ['base','exit','scout','supply','resources','weapon']) assert.equal(count(name),1);
    for(const name of ['parts','relic']) assert.equal(count(name),0);
    const plans=shots.filter(([name])=>name==='plan');
    assert.equal(plans.length,2);
    assert.ok(plans.every(([,time,list])=>time===2 && list.length===3));
    assert.equal(seconds('fight'),4);
    const builds=shots.find(([id])=>id==='build')[2];
    assert.equal(seconds('build'),.44);
    assert.deepEqual(builds,catalog.buildings.slice(0,Math.ceil(catalog.buildings.length/2)));
    for(const [name,time] of Object.entries({mix:1.13,cabeza:.84,arma:1.65,ascent:.74,set:.94,brasalete:1.55}))
        assert.equal(seconds(name),time);
    const length=name=>ctx.welcomeShotDuration(shots.find(([id])=>id===name));
    assert.equal(length('cabeza'),7*.84);
    assert.equal(length('arma'),2*1.65);
    assert.equal(length('weapon'),6*1.77);
    assert.equal(length('plan'),6);
    const {x,z}=vm.runInContext('welcomeChest',ctx);
    const arena=vm.runInContext('welcomeArena',ctx);
    assert.ok(Math.hypot(x-arena.x,z-arena.z)-arena.radius>2);
});

test('La bienvenida incluye cada set completo del catálogo y separa las armas sueltas',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('assets/armor/catalog.js')+read('welcome.js'),ctx);
    const designs=vm.runInContext('ARMOR_DESIGNS',ctx);
    const sets=ctx.welcomeSets();
    assert.ok(sets.length);
    for(const design of designs){
        assert.equal(sets.includes(design),!!design.parts.thighL,design.id);
    }
    const extra={id:'Nuevo',parts:{...sets[0].parts}};
    designs.push(extra);
    assert.ok(ctx.welcomeSets().includes(extra));
});

test('La bienvenida ocupa los paneles hasta elegir personaje y cancela cargas pendientes',async()=>{
    const nodes={},cancelled=[];
    let resolve,reads=0;
    const ctx=vm.createContext({
        document:{getElementById:id=>nodes[id]??={classList:{remove(){}}}},
        currentUser:{id:'u'},ROLE_IDS:[],ROLE_LABELS:{},renderLobbyStats(){},renderUniversalEquipment(){},renderUniversalBag(){},
        db:{ref:()=>({once:()=>{reads++;return new Promise(done=>{resolve=done})}})},
        cancelAnimationFrame:id=>cancelled.push(id)
    });
    vm.runInContext(read('welcome.js')+game.slice(game.indexOf('function renderCharacterSummary('),game.indexOf('function renderLobbyStats(')),ctx);
    ctx.renderCharacterSummary(null);
    ctx.renderCharacterSummary({name:'Nuevo personaje'});
    assert.equal(reads,1);
    assert.equal(nodes['welcome-scene'].hidden,false);
    for(const id of ['character-inventory','character-preview']) assert.equal(nodes[id].hidden,true);
    vm.runInContext('welcomeView.frame=27',ctx);
    ctx.renderCharacterSummary({id:'uno',name:'Nova'});
    assert.equal(nodes['welcome-scene'].hidden,true);
    for(const id of ['character-inventory','character-preview']) assert.equal(nodes[id].hidden,false);
    assert.deepEqual(cancelled,[27]);
    resolve({val:()=>({})});
    await new Promise(done=>setImmediate(done));
    assert.equal(vm.runInContext('welcomeView',ctx),null);
});


test('La entrada comienza en el alejamiento máximo y la rueda respeta ambos topes',()=>{
    const ctx=vm.createContext({camera:{updateProjectionMatrix(){}},cameraMode:'follow',freeCamera:false,visualSettings:{zoomSpeed:100}});
    const part=(a,b)=>game.slice(game.indexOf(a),game.indexOf(b,game.indexOf(a)));
    vm.runInContext(part('const DEFAULT_CAMERA_ZOOM','const VISUAL_SETTINGS_DEFAULTS')+
        part('function updateEntryZoom(','function updateFreeCamera('),ctx);
    const zoom=()=>vm.runInContext('cameraZoom',ctx);
    ctx.updateEntryZoom(.1);
    assert.equal(zoom(),.8);
    vm.runInContext('entryZoomElapsed=0',ctx);
    ctx.updateEntryZoom(.45);
    assert.equal(zoom(),.5875);
    ctx.Expedition={exterior:true};
    assert.equal(ctx.updateExteriorZoom(3,true),.8);
    ctx.onCanvasWheel({preventDefault(){},deltaY:1000});
    assert.equal(zoom(),.5875);
    ctx.Expedition.exterior=false;
    assert.equal(ctx.updateExteriorZoom(3,false),.5875);
    ctx.updateEntryZoom(.46);
    assert.equal(zoom(),.375);
    vm.runInContext('entryZoomElapsed=0',ctx);
    ctx.updateEntryZoom(.2);
    ctx.onCanvasWheel({preventDefault(){},deltaY:-100});
    const manual=zoom();
    ctx.updateEntryZoom(1);
    assert.equal(zoom(),manual);
    ctx.onCanvasWheel({preventDefault(){},deltaY:-50000});
    assert.equal(zoom(),.25);
    ctx.onCanvasWheel({preventDefault(){},deltaY:50000});
    assert.equal(zoom(),.8);
});

test('El botín muestra el requisito antes de elegir y distingue ítems sin nivel',()=>{
    const ctx=vm.createContext({itemCategory:()=> 'Armaduras'});
    const src=read('combat.js');
    vm.runInContext(src.slice(src.indexOf('function npcLootLabel('),src.indexOf('function addLootFilters(')),ctx);
    assert.match(ctx.npcLootLabel({name:'Casco',levelReq:21}),/^Nv. 21 · Casco/);
    assert.match(ctx.npcLootLabel({name:'Losa'}),/^Sin requisito de nivel/);
});


test('La entrada usa la primera loseta y busca espacio si hay un obstáculo',()=>{
    let blocked=false;
    const ctx=vm.createContext({CELL_SIZE:2,hasFloorAt:()=>true,blockedByHitbox:()=>blocked,
        nearestSafeNpcPoint:(p,r)=>blocked?{x:p.x+2,z:p.z}:p});
    vm.runInContext(game.slice(game.indexOf('function characterEntryPoint('),game.indexOf('function occupiedTileKeys(')),ctx);
    assert.deepEqual({...ctx.characterEntryPoint()},{x:1,z:1});
    blocked=true;
    assert.deepEqual({...ctx.characterEntryPoint()},{x:3,z:1});
});

test('El botín sortea la probabilidad antes de elegir un ítem elegible de la categoría',()=>{
    const defs={
        a:{id:'a',category:'Forja',levelReq:1},b:{id:'b',category:'Forja',levelReq:2},
        c:{id:'c',category:'Forja',levelReq:3},d:{id:'d',category:'Otra',levelReq:1},
        s:{id:'s',kind:'skill',category:'Forja',levelReq:1},e:{id:'e',category:'Forja'}
    };
    const ctx=vm.createContext({defs,Dungeon:rules,itemCategory:d=>d.category});
    vm.runInContext(read('combat.js')+game.slice(game.indexOf('function normalizeNpcLoot('),game.indexOf('function addNpcLootRow(')),ctx);
    const [specific,rule]=ctx.normalizeNpcLoot([{itemId:'c',chance:100},{category:'Forja',minLevel:1,maxLevel:2,chance:20}]);
    assert.equal(ctx.rollLootRule(specific,()=>.9),'c');
    const rolls=[.2,.19,0,.15,.999];
    const roll=()=>ctx.rollLootRule(rule,()=>rolls.shift());
    assert.equal(roll(),null);
    assert.equal(roll(),'a');
    assert.equal(roll(),'b');
    assert.equal(rolls.length,0);
    assert.equal(ctx.rollLootRule({...rule,category:'Vacía'},()=>0),null);
    assert.equal(ctx.lootRulePool({...rule,minLevel:0}).length,3);
});

test('Las barras conservan el ancho y escalan las marcas para 100, 1000 y 10000',()=>{
    const ctx=vm.createContext({roleSymbols:{},setNameRole(){}});
    vm.runInContext(game.slice(game.indexOf('function healthScale('),game.indexOf('function makeAlertSprite(')),ctx);
    for(const max of [100,1000,10000]){
        const rects=[];
        const healthBar={texture:{},ctx:{fillRect(...args){rects.push([this.fillStyle,...args])}}};
        ctx.updateHealthBar({healthBar,maxHealth:max,health:max/2});
        assert.equal(ctx.healthScale(max).step,max/10);
        assert.equal(rects[1][0],'#000');
        assert.equal(rects[2][3],61);
        assert.equal(rects.filter(([color])=>color===ctx.healthScale(max).color).length,9);
    }
});

test('Una mecánica sin daño directo combina estados y solo interrumpe el lanzamiento en curso',async()=>{
    const cast={start:1,end:100,x:0,z:0,shape:'circle',radius:2,damage:0,
        slowPct:40,slowSeconds:3,dotDamage:5,dotSeconds:4,stunSeconds:1,interrupt:true};
    const enemy={id:'npc',cast,health:10};
    const players={p:{id:'p',health:100,x:1,z:0},q:{id:'q',health:100,x:9,z:0}};
    let effects={},count=0;
    const ctx=vm.createContext({npcLineBlocked:()=>false,players,Dungeon:rules,myId:'p',casting:{startsAt:10},aimingSlot:null,
        interruptCast(){ctx.casting=null;},publishStatusText(){},db:{ref:()=>({
            transaction:async fn=>({committed:!!fn(enemy)}),push:()=>({key:'fx'+count++}),
            update:async changes=>{effects=changes;}
        })}});
    vm.runInContext(read('combat.js'),ctx);
    await ctx.resolveMechanic(enemy,100);
    const list=Object.values(effects);
    assert.equal(list.length,4);
    assert.ok(list.every(s=>s.targetId==='p' && s.npcSource==='npc'));
    assert.equal(list.find(s=>s.moveSpeed===-40).expiresAt,3100);
    assert.equal(list.find(s=>s.dotDamage===5).expiresAt,4100);
    ctx.applyNpcControl(list);
    assert.equal(ctx.casting,null);
    assert.equal(players.p.stunnedUntil,1100);
    ctx.casting={startsAt:150};
    ctx.applyNpcControl(list.filter(s=>s.interrupt));
    assert.ok(ctx.casting);
});

test('Al reconectar se ignoran coordenadas anteriores y se conserva el progreso',async()=>{
    const old={online:true,x:45,y:7,z:99,health:38,maxHealth:120,actionBar:['a'],level:5,xp:10};
    let joined,cleanup;
    const ctx=vm.createContext({arenaBase:null,myId:'p',myName:'P',myRole:null,currentUser:null,ROLE_IDS:[],
        BASE_STATS:{health:100,damage:1},Dungeon:rules,updateFloorTiles(){},terrainHeightAt:()=>2,
        chosenPassives:{},characterEntryPoint:()=>({x:1,z:1}),syncStats(){},syncPlayerFromDb(){},applyNpcControl(){},
        getActiveEffectsFor:()=>[],document:{getElementById:()=>({})},
        db:{ref:path=>({
            once:async()=>({val:()=>path==='players/p'?old:path==='world/tiles'?{'0_0':true}:null}),
            on(){},set(){},update(data){joined=data;},onDisconnect:()=>({update(data){cleanup=data;}})
        })}});
    vm.runInContext(game.slice(game.indexOf('function connectFirebaseMultiplayer('),game.indexOf('function syncPlayerFromDb(')),ctx);
    await ctx.connectFirebaseMultiplayer();
    assert.deepEqual([joined.x,joined.y,joined.z],[1,2,1]);
    assert.deepEqual([joined.level,joined.xp,joined.health,joined.actionBar[0]],[5,10,38,'a']);
    assert.deepEqual([cleanup.online,cleanup.x,cleanup.y,cleanup.z],[false,null,null,null]);
});

test('Intercambiar habilidades conserva ambas instancias y las teclas de cada posición',()=>{
    const a={id:'a',ownerId:'p',kind:'skill'}, b={...a,id:'b'};
    let writes;
    const ctx=vm.createContext({myId:'p',ACTION_SLOT_COUNT:3,items:{a,b},instances:{a:{ownerId:'p',defId:'one'},b:{ownerId:'p',defId:'two'}},
        players:{p:{actionBar:[{itemId:'a',key:'q'},{itemId:'b',key:'w'}]}},
        db:{ref:()=>({update(data){writes=JSON.parse(JSON.stringify(data));}})}});
    vm.runInContext(read('inventory.js')+game.slice(game.indexOf('function actionBarSlots('),game.indexOf('function renderActionBar('))+
        game.slice(game.indexOf('function assignActionSlot('),game.indexOf('function copyShopSkillToAction(')),ctx);
    ctx.assignActionSlot('a',1,'action');
    assert.deepEqual(writes['players/p/actionBar'],[{itemId:'b',key:'q'},{itemId:'a',key:'w'},null]);
    assert.deepEqual(writes['playerInventoryState/p/actionBar'].slots[0],{itemId:'b',key:'q',defId:'two'});
    ctx.assignActionSlot('a',2,'action');
    assert.deepEqual(writes['players/p/actionBar'],[null,{itemId:'b',key:'w'},{itemId:'a',key:'q'}]);
});

test('Una misma habilidad activa o pasiva se desbloquea para varios roles',()=>{
    const d={kind:'skill',skillRole:['caster','healer'],unlockLevel:3,passiveStat:'health',passiveValue:10};
    for(const role of ['caster','healer','tanque']){
        const p={role,level:3};
        assert.equal(rules.spellUnlocked(d,p),role!=='tanque');
        assert.equal(rules.spellUnlocked(d,{role,level:2}),false);
        assert.equal(rules.passives({health:100},p,[{...d,passive:true}]).health,role==='tanque'?100:110);
    }
});

test('Cura corta se aplica a uno mismo sin selección y mantiene el objetivo al terminar',()=>{
    const me={id:'p',health:100,maxHealth:100,x:0,z:0};
    const ally={...me,id:'q',health:50,x:8};
    const skill={id:'cura',targetMode:'ally',heal:50,regen:2,duration:5,range:12,castTime:5,cooldown:10};
    const ctx=vm.createContext({Dungeon:rules,players:{p:me,q:ally},myId:'p',selectedPlayerId:null,
        isSkillOnCooldown:()=>false,startBuffGesture(){},getCastSpeedBonus:()=>0,serverNow:()=>1000,casting:null,cooldowns:{},showCastBar(){}});
    vm.runInContext(read('combat.js'),ctx);
    ctx.beginTargetCast(skill,null);
    assert.equal(ctx.casting.endsAt,6000);
    ctx.selectedPlayerId='q';
    assert.equal(ctx.skillTargets(skill,null,ctx.casting.ally)[0],me);
    ctx.beginTargetCast(skill,null);
    assert.equal(ctx.skillTargets(skill,null,ctx.casting.ally)[0],ally);
    ally.x=13;
    assert.equal(ctx.skillTargets(skill,null,ctx.casting.ally).length,0);
});

test('Quedar quieto frena al pulsar solo si está lista y cancela la mira al volver a correr',()=>{
    const slot={itemId:'a'};
    const ctx=vm.createContext({myId:'p',players:{p:{health:100,actionBar:[slot],x:0,z:0}},
        moveTarget:{x:1,z:0},items:{a:{id:'a',ownerId:'p',kind:'skill',stay:true,targetMode:'circle'}},
        serverNow:()=>5000,isSupportSpell:()=>false,cooldowns:{a:6000},casting:null,configureAimForSkill(){},getAimDirection:()=>null,
        stopMovement(){ctx.moveTarget=null},previewArea(){ctx.areaRing.visible=true},
        actionBarSlots:()=>[slot],aimingSlot:null,aimCone:{visible:true},areaRing:{visible:true}});
    vm.runInContext(game.slice(game.indexOf('function walkingYaw('),game.indexOf('function getAimDirection('))+
        game.slice(game.indexOf('function beginAim('),game.indexOf('function showCastBar('))+
        game.slice(game.indexOf('function cooldownReadyAt('),game.indexOf('function ',game.indexOf('function updateAimCone(')+10)),ctx);
    ctx.beginAim(0);
    assert.equal(ctx.aimingSlot,null);
    assert.ok(ctx.moveTarget);
    ctx.cooldowns.a=5000;
    ctx.beginAim(0);
    assert.equal(ctx.moveTarget,null);
    assert.equal(ctx.aimingSlot,0);
    assert.equal(ctx.areaRing.visible,true);
    ctx.moveTarget={x:5,z:0};
    ctx.updateAimCone();
    assert.equal(ctx.aimingSlot,null);
    assert.equal(ctx.aimCone.visible||ctx.areaRing.visible,false);
});


test('La niebla del inicio sigue al personaje y usa sólo los obstáculos de su plano',()=>{
    let now=0;
    const canvas={fillRect(){},beginPath(){},lineTo(){},closePath(){},fill(){},drawImage(){}};
    const ctx=vm.createContext({CELL_SIZE:2,tileKey:(x,z)=>x+'_'+z,
        performance:{now:()=>now},document:{createElement:()=>({getContext:()=>canvas})},
        THREE:{CanvasTexture:class{},Vector2:class{set(x,y){this.x=x;this.y=y;}}}});
    vm.runInContext(read('vision.js'),ctx);
    const tiles={'0_0':true,'1_0':true,'2_0':true,'3_0':true};
    const boxes=[{id:'printer',left:2.4,right:3.6,top:.3,bottom:1.7}];
    const view=ctx.createDungeonSight(16,tiles,boxes);
    const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <dithering_fragment>'};
    view.shadeFloor(shader);
    view.update({x:1,z:1});
    assert.equal(view.visible({x:7,z:1}),false);
    assert.equal(shader.uniforms.sightRadius.value,16);
    now+=50;
    view.update({x:5,z:1});
    assert.equal(view.visible({x:7,z:1}),true);
    assert.equal(view.visible({x:1,z:1}),false);
    assert.equal(shader.uniforms.sightCenter.value.x,5);
    assert.equal(shader.uniforms.sightRadius.value,16);
    boxes.length=0;
    view.invalidate();
    view.update({x:5,z:1});
    assert.equal(view.visible({x:1,z:1}),true);
    assert.equal(view.visible({x:5,z:3}),false);
});

test('La niebla permanece al abrir Más y al pintar y se recalcula al ampliar el suelo',()=>{
    const cells=new Set(['0_0','1_0','3_0']);
    const canvas={fillRect(){},beginPath(){},lineTo(){},closePath(){},fill(){},drawImage(){}};
    const ctx=vm.createContext({CELL_SIZE:2,sightBoxes:[],tileKey:(x,z)=>x+'_'+z,
        floorTiles:new Proxy({},{get:(_,key)=>cells.has(key)}),
        performance:{now:()=>100},document:{createElement:()=>({getContext:()=>canvas})},
        THREE:{CanvasTexture:class{},Color:class{},Vector2:class{set(){}}}});
    const view=vm.runInContext(read('vision.js')+'\ncreateDungeonSight(16)',ctx);
    const me={x:1,z:1};
    view.update(me,true);
    assert.equal(view.visible({x:7,z:1}),false);
    const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <dithering_fragment>'};
    view.shadeFloor(shader);
    assert.ok(shader.fragmentShader.includes('mix(0.45 * sightAmbient, 1.0, light)'));
    view.setAmbient(.05);
    assert.equal(shader.uniforms.sightAmbient.value,.05);
    assert.equal(view.visible({x:7,z:1}),false);
    const tile={visible:true,userData:{appliedKey:'losa'},position:{x:7,z:1}};
    const actors=['enemy','player','visitor'].map(type=>({visible:true,userData:{type},position:{x:7,z:1}}));
    Object.assign(ctx,{players:{},myId:'p',brushPreviewGroup:null,brushCircle:null,placementPreview:null,
        hoverWorldBox:null,aimCone:null,rangeIndicator:null});
    view.render({children:[tile,...actors]},null,{render(){
        assert.equal(tile.visible,true);
        assert.ok(actors.every(a=>!a.visible));
    }});
    assert.ok(actors.every(a=>a.visible));
    cells.add('2_0');
    view.invalidate();
    view.update(me,true);
    assert.equal(view.visible({x:7,z:1}),true);
    assert.equal(view.visible({x:25,z:1}),false);
    assert.match(game,/sight\.update\(players\[myId\]\);/);
});

test('Cada refugio importa una sola vez sus construcciones, cofres y NPC del mapa anterior',async()=>{
    const previous={
        'players/a_1':{name:'Luna'},'players/a_2':{name:'Sol'},
        'world/tiles':{'0_0':'grid','1_0':'t:arena'},'world/extraTiles':3,
        'instances/items':{
            chest:{ownerId:'a_1',location:{type:'world'}},
            ore:{ownerId:'a_2',location:{type:'container',containerId:'chest'}},
            lab:{ownerId:'a_2',location:{type:'world'}}
        },
        enemies:{wolf:{spawnItemId:'lab'},dummy:{isDummy:true,creatorId:'a_1'}}
    };
    const data={};
    const ctx=vm.createContext({Dungeon:rules,db:{ref:path=>({
        child:key=>({once:async()=>({val:()=>data[path]?.[key]})}),
        once:async()=>({val:()=>structuredClone(previous[path.slice('dungeonData/home_a/'.length)])}),
        transaction:async fn=>{data[path]=fn(data[path])||data[path];}
    })}});
    vm.runInContext(read('services.js'),ctx);
    for(const id of ['a_1','a_2','a_3']) await ctx.ensureCharacterLobby('a',id);
    const first=data['dungeonData/home_a_1'],second=data['dungeonData/home_a_2'];
    assert.deepEqual(Object.keys(first.instances.items),['chest','ore']);
    assert.deepEqual(Object.keys(second.instances.items),['lab']);
    assert.deepEqual(Object.keys(first.enemies),['dummy']);
    assert.deepEqual(Object.keys(second.enemies),['wolf']);
    const fresh=data['dungeonData/home_a_3'];
    assert.equal(Object.keys(fresh.world.tiles).length,9);
    for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) assert.equal(fresh.world.tiles[x+'_'+z],'t:losa');
    assert.equal(fresh.world.tiles['2_0'],undefined);
    assert.equal(fresh.instances,undefined);
    first.world.tiles['1_0']='basalto';
    await ctx.ensureCharacterLobby('a','a_1');
    assert.equal(data['dungeonData/home_a_1'].world.tiles['1_0'],'basalto');
    assert.equal(second.world.tiles['1_0'],'t:arena');
});

test('El contador incluye ampliaciones aunque el catálogo sea de solo lectura',()=>{
    const nodes={},ctx=vm.createContext({Dungeon:rules,floorTiles:{'0_0':true,'1_0':true},
        document:{getElementById:id=>nodes[id]??={}},renderFloorCatalog(){},
        db:{ref:()=>({on:(_,callback)=>callback({val:()=>7})})}});
    const src=read('services.js');
    vm.runInContext(src.slice(0,src.indexOf('async function configureEditor'))+
        src.slice(src.indexOf('function initFloorLibrary('),src.indexOf('async function saveFloorBrush(')),ctx);
    ctx.initFloorLibrary(100);
    assert.match(nodes['tile-count'].textContent,/2 \/ 107/);
    assert.equal(nodes['expand-floor'].hidden,true);
});

test('Invitar requiere amistad, mazmorra y cupo. Aceptar usa el personaje activo y comprueba al anfitrión',async()=>{
    let write,join;
    const room={name:'Cueva',members:{a_1:{userId:'a'}}};
    const ctx=vm.createContext({Dungeon:rules,currentUser:{id:'a'},activeDungeonId:'home_a',myId:'a_1',
        gameReady:true,activeCharacterAccount:{id:'b_1'},serverNow:()=>300,
        joinDungeon:(id,account)=>join=[id,account.id],document:{getElementById:()=>({classList:{toggle(){}}})},
        db:{ref:path=>({once:async()=>({val:()=>room}),set:v=>write={path,v},remove(){}})}});
    vm.runInContext(read('friends.js')+"; socialState={links:{b:{accepted:true}}}",ctx);
    await ctx.inviteFriend('b');
    ctx.activeDungeonId='cueva';
    await ctx.inviteFriend('c');
    assert.equal(write,undefined);
    await ctx.inviteFriend('b');
    assert.equal(write.path,'social/b/invites/a');
    const invite=write.v;
    assert.equal(invite.expires,120300);
    room.members={...room.members,c:{},d:{},e:{},f:{}};
    write=null;
    await ctx.inviteFriend('b');
    assert.equal(write,null);
    ctx.currentUser.id='b';
    ctx.activeDungeonId='home_b';
    vm.runInContext("socialState={links:{a:{accepted:true}}}",ctx);
    await ctx.acceptInvite('a',{...invite,expires:250});
    await ctx.acceptInvite('a',{...invite,member:'otro'});
    assert.equal(join,undefined);
    room.members={a_1:{userId:'a'}};
    await ctx.acceptInvite('a',invite);
    assert.deepEqual(join,['cueva','b_1']);
});


test('El rojo, el tiempo restante y el bloqueo de la tecla usan el mismo fin de recarga',()=>{
    let now=1000,red;
    const skill={id:'a',cooldown:5,stay:true};
    const row={dataset:{skill:'a',slot:'0'},hidden:true,children:[{}, {firstChild:{style:{}}}],lastChild:{}};
    const cell={classList:{toggle:(_,value)=>red=value}};
    const ctx=vm.createContext({serverNow:()=>now,myId:'p',players:{p:{cooldowns:{a:0},stunnedUntil:9999}},
        items:{a:skill},cooldowns:{},casting:{skillId:'a'},moveTarget:{x:1,z:1},
        document:{getElementById:id=>({children:[id==='action-bar'?cell:row]})}});
    vm.runInContext(read('combat.js')+
        game.slice(game.indexOf('function cooldownReadyAt('),game.indexOf('function updateAimCone('))+
        game.slice(game.indexOf('function updateCooldownLabels('),game.indexOf('function bindActionKey(')),ctx);
    function check(locked){
        ctx.updateCooldownLabels();
        assert.equal(red,locked);
        assert.equal(ctx.isSkillOnCooldown(skill),locked);
        assert.equal(row.hidden,!locked);
    }
    check(false);
    ctx.casting=null;
    ctx.cooldowns.a=5900;
    ctx.players.p.cooldowns.a=6000;
    now=3500;
    check(true);
    assert.equal(row.lastChild.textContent,'2.5 s');
    assert.equal(row.children[1].firstChild.style.transform,'scaleX(0.500)');
    now=5999;
    check(true);
    assert.equal(row.lastChild.textContent,'0.1 s');
    now=6000;
    check(false);
});

test('Los tiempos de la placa NPC respetan el casteo y el orden de la rotación',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('combat.js'),ctx);
    const choices=[{duration:2,cooldown:4},{duration:3,cooldown:1},{duration:1,cooldown:3}];
    const enemy={nextMechanic:1,nextCastAt:7000,cast:{start:1000,end:3000}};
    const timers=ctx.mechanicTimers(enemy,choices,2000);
    assert.equal(timers[0].state,'casting');
    assert.equal(timers[0].fraction,.5);
    assert.equal(timers[1].text,'5.0 s');
    assert.equal(timers[2].text,'≈ 9.0 s');
    enemy.cast=null;
    assert.equal(ctx.mechanicTimers(enemy,choices,7000)[1].state,'ready');
    assert.equal(ctx.mechanicTimers({nextCastAt:7000},[choices[0]],5000)[0].fraction,.5);
});

test('El borde rojo se activa solo al recibir impactos y se apaga al vencer el aviso',()=>{
    let detected;
    const ctx=vm.createContext({myId:'p',players:{p:{health:10}},enemies:{npc:{health:1,x:0,z:0,targetId:'p'}},
        serverNow:()=>1000,document:{getElementById:()=>({classList:{toggle:(name,on)=>detected=on}})}});
    const start=game.indexOf('function updateDetectedWarning(');
    vm.runInContext(game.slice(start,game.indexOf('\n        }',start)+10),ctx);
    ctx.updateDetectedWarning();
    assert.equal(detected,false);
    ctx.players.p.hitWarningUntil=1200;
    ctx.updateDetectedWarning();
    assert.equal(detected,true);
    ctx.serverNow=()=>1201;
    ctx.updateDetectedWarning();
    assert.equal(detected,false);
});


test('El requisito se marca en rojo solo por debajo del nivel del personaje activo',()=>{
    const lines=[];
    const ctx=vm.createContext({players:{p:{level:4},q:{level:5}},myId:'p',pendingDungeonAccount:{id:'q'},
        isStartScreenOpen:()=>false,document:{createElement:()=>({style:{}})},Dungeon:rules,
        fmtNum:String,defs:{},rarityColors:{}});
    const tip={replaceChildren(){lines.length=0},append(node){lines.push(node)}};
    vm.runInContext(game.slice(game.indexOf('function itemTooltip('),game.indexOf('function initTooltips(')),ctx);
    const item={name:'Luz',levelReq:5,price:100};
    ctx.fillTooltip(tip,'',item);
    assert.ok(!lines.some(n=>n.className==='tip-cost' || /100 CR/.test(n.textContent)));
    assert.equal(lines.find(n=>n.className==='tip-down').textContent,'Nivel requerido: 5\nNo tienes el nivel para usar este ítem.');
    ctx.isStartScreenOpen=()=>true;
    ctx.fillTooltip(tip,'',item);
    assert.equal(lines.find(n=>n.className==='tip-requirement').textContent,'Nivel requerido: 5');
    assert.ok(!lines.some(n=>n.className==='tip-down'));
    ctx.fillTooltip(tip,'',{name:'Luz'});
    assert.ok(!lines.some(n=>n.textContent.includes('Nivel requerido')));
});

test('Las solicitudes distinguen los permisos de búsqueda y de escritura',async()=>{
    const nodes={'friend-status':{classList:{toggle(){}}}};
    const input={value:'Luna'},button={};
    const form=nodes['friend-search']={querySelector:tag=>tag==='input'?input:button};
    const denied=()=>{throw Object.assign(Error(),{code:'PERMISSION_DENIED'})};
    let lookup=true;
    const ctx=vm.createContext({document:{getElementById:id=>nodes[id]},currentUser:{id:'a'},myName:'Ana',
        db:{ref:()=>({on(){},once:async()=>lookup?denied():{val:()=> 'b'},update:denied})},accountKeyFor:String});
    vm.runInContext(read('friends.js'),ctx);
    ctx.connectFriends();
    const event={preventDefault(){}};
    await form.onsubmit(event);
    assert.match(nodes['friend-status'].textContent,/buscar el personaje/);
    lookup=false;
    await form.onsubmit(event);
    assert.match(nodes['friend-status'].textContent,/enviar la solicitud/);
    assert.equal(button.disabled,false);
});


test('La XP se reparte en 20 m alrededor de la baja sin duplicar el resto',()=>{
    const room={a:{x:12,z:16},b:{x:-20,z:0},c:{x:20.01,z:0},d:{x:1,z:1,online:false}};
    assert.deepEqual(rules.splitKillXp(room,{x:0,z:0},'b',25),{a:12,b:13});
    assert.deepEqual(rules.splitKillXp(room,{x:32,z:16},'b',25),{a:13,c:12});
    assert.deepEqual(rules.splitKillXp(room,{x:100,z:0},'b',25),{});
});

test('La barra migra entre salas sin copiar habilidades ajenas ni recuperar una barra vaciada',async()=>{
    const data={
        'dungeonData/home/players/p/actionBar':{2:{itemId:'spell_p_heal',key:'q'},4:{itemId:'crafted',key:'w'},6:{itemId:'other'}},
        'dungeonData/home/instances/items':{
            crafted:{ownerId:'p',equipped:true,defId:'buff'},
            other:{ownerId:'b',equipped:true,defId:'fire'}
        }
    };
    const db={ref:path=>({
        once:async()=>({val:()=>data[path]??null,exists:()=>data[path]!=null}),
        set:async value=>{data[path]=value},
        update:async patch=>{Object.assign(data,patch)}
    })};
    const ctx=vm.createContext({db,defs:{}});
    vm.runInContext(read('inventory.js'),ctx);
    await ctx.syncUniversalBagToDungeon('p','home');
    assert.equal(data['playerEquipment/p'],undefined);
    await ctx.syncUniversalBagToDungeon('p','room');
    const bar=data['dungeonData/room/players/p/actionBar'];
    assert.equal(bar[2].key,'q');
    assert.equal(bar[4].key,'w');
    assert.equal(bar[6],undefined);
    assert.equal(data['dungeonData/room/instances/items/crafted'].defId,'buff');
    assert.equal(data['dungeonData/room/instances/items/spell_p_heal'].defId,'heal');
    data['playerInventoryState/p/actionBar']={version:1};
    await ctx.syncUniversalBagToDungeon('p','home');
    assert.equal(Object.keys(data['dungeonData/home/players/p/actionBar']).length,0);
});

test('El compañero cobra la XP y consume el aviso en la misma escritura',async()=>{
    let listen;
    const writes=[],labels=[];
    const db={ref:path=>({
        on:(event,callback)=>{
            assert.equal(path,'runtime/partyXp/p');
            assert.equal(event,'child_added');
            listen=callback;
        },
        update:async patch=>{writes.push(patch)}
    })};
    const ctx=vm.createContext({db,Dungeon:rules,myId:'p',myRef:{},players:{p:{level:1,xp:10}},
        spawnDamageNumberSprite:(x,y,z,label)=>labels.push(label),showToast:assert.fail});
    vm.runInContext(game.slice(game.indexOf('function saveProgress('),game.indexOf('function syncStats(')),ctx);
    ctx.connectPartyXp();
    listen({key:'kill',val:()=>({amount:12,x:0,y:1,z:0})});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(writes.length,1);
    assert.equal(writes[0]['players/p/xp'],22);
    assert.equal(writes[0]['playerInventoryState/p/progress'].xp,22);
    assert.equal(writes[0]['runtime/partyXp/p/kill'],null);
    assert.deepEqual(labels,['+12 XP']);
});

test('Las tiradas visibles de necesidad determinan el ganador y el refugio no tira dados',()=>{
    const drop={eligible:{a:'A',b:'B'},votes:{a:2,b:2},needRolls:{a:36,b:89}};
    const result=rules.rollLoot(drop,()=>0);
    assert.equal(result.winner,'b');
    assert.deepEqual(result.rolls,[{id:'b',value:89},{id:'a',value:36}]);
    assert.deepEqual(rules.rollLoot({personal:true,eligible:{a:'A'},votes:{a:1}},assert.fail),{winner:'a',rolls:[]});
});

test('Escape cierra las ventanas y el diálogo sin cambiar de sala',()=>{
    const events={};
    let windows=1,exits=0;
    const dialog={classList:{toggle(){}},open:false,close(){this.open=false},showModal(){this.open=true}};
    const ctx=vm.createContext({
        window:{_gameStarted:true,addEventListener:(k,f)=>events[k]=f},
        document:{getElementById:id=>id==='leave-dungeon'?dialog:{click:()=>exits++}},
        isStartScreenOpen:()=>false,bindingSlot:null,worldPlacement:null,gameReady:true,
        activeDungeonId:'room',currentUser:{id:'a'},Dungeon:rules,closeTopWindow:()=>windows-->0
    });
    vm.runInContext(game.slice(game.indexOf("window.addEventListener('keydown'"),game.indexOf("window.addEventListener('resize', onWindowResize)")),ctx);
    const esc={key:'Escape',preventDefault(){}};
    events.keydown(esc);
    assert.equal(dialog.open,false);
    events.keydown(esc);
    assert.equal(dialog.open,true);
    events.keydown({...esc,repeat:true});
    assert.equal(exits,0);
    events.keydown(esc);
    assert.equal(exits,0);
    assert.equal(dialog.open,false);
});

test('Una baja de un invitado reparte una sola tarjeta aunque el coordinador también la reclame',async()=>{
    let mark=null;
    const writes=[];
    const db={ref:path=>({
        async transaction(fn){
            assert.equal(path,'enemies/slime/lootRolledAt');
            const next=fn(mark);
            if(next!==undefined) mark=next;
            return {committed:next!==undefined};
        },
        push:()=>({key:'reward'}),
        update:async patch=>writes.push(patch)
    })};
    const ctx=vm.createContext({db,Dungeon:rules,myId:'z',currentUser:{id:'guest'},activeDungeonId:'room',
        catalogReady:true,npcCatalogReady:true,serverNow:()=>1000,LOOT_MS:20000,
        players:{a:{name:'Ana'},z:{name:'Zoe'}},npcDefs:{slug:{loot:[{itemId:'hat',chance:100}]}},
        defs:{hat:{id:'hat'}},showToast:assert.fail});
    const combat=read('combat.js');
    vm.runInContext(combat.slice(combat.indexOf('function rollLootRule('),combat.indexOf('function lootRuleSummary('))+
        game.slice(game.indexOf('function normalizeNpcLoot('),game.indexOf('function addNpcLootRow('))+
        game.slice(game.indexOf('const npcLootPending'),game.indexOf('function npcTick(')),ctx);
    const enemy={id:'slime',defId:'slug'};
    await ctx.claimEnemyLoot(enemy,true);
    ctx.myId='a';
    await ctx.claimEnemyLoot(enemy);
    assert.equal(writes.length,1);
    const card=writes[0]['runtime/loot/reward'];
    assert.equal(card.defId,'hat');
    assert.deepEqual(Object.keys(card.eligible),['a','z']);
    assert.equal(card.personal,false);
});

test('La carrera recoge el talón, mantiene el vuelo y apoya con las piernas alternadas',()=>{
    const source=read('character.js'), ctx=vm.createContext({});
    vm.runInContext(source.slice(source.indexOf('function easePose('),source.indexOf('function poseDefeat(')),ctx);
    function leg(cycle,height){
        const [hip,knee,shoe]=Array.from({length:3},()=>({rotation:{}}));
        ctx.poseLeg(hip,knee,shoe,2*Math.PI*cycle,1,height,0);
        const thigh=hip.rotation.z, bend=-knee.rotation.z;
        return {thigh,bend,ankle:height-.06-.46*Math.cos(thigh)-.34*Math.cos(thigh-bend)};
    }
    assert.ok(leg(.30,.87).bend>1.9 && leg(.30,.87).bend<2.2);
    const front=leg(.5,1.022), rear=leg(0,1.022);
    assert.ok(front.thigh>1 && front.thigh<1.2);
    assert.ok(front.ankle>.3 && rear.ankle>.25);
    assert.equal(leg(.05,1.01).thigh,rear.thigh);
    assert.ok(Math.abs(leg(.75,.852).ankle-.09)<.001);
});

test('La bienvenida selecciona sin entrar y el segundo clic usa solo el último personaje',async()=>{
    const entered=[],pending=[];
    const ctx=vm.createContext({window:{},characterAccounts:[],catalogReady:true,defs:{},Dungeon:rules,
        loadCharacterTemplate:async()=>true,renderCharacterList(){},selectCharacter:a=>entered.push(a.id),
        db:{ref:path=>({once:async()=>path.startsWith('playerEquipment/')?
            new Promise(resolve=>pending.push(resolve)):{val:()=>null}})}});
    vm.runInContext(read('welcome.js')+";welcomeView={user:'user'}",ctx);
    const first=ctx.selectWelcomeRunner({id:'a'});
    const second=ctx.selectWelcomeRunner({id:'b'});
    assert.deepEqual(entered,[]);
    assert.equal(vm.runInContext('welcomeView.selection.id',ctx),'b');
    await ctx.selectWelcomeRunner({id:'b'});
    assert.deepEqual(entered,[]);
    let sounds=0;
    ctx.gameAudio={characterAppeared(){sounds++}};
    vm.runInContext('finishWelcomeSelection(welcomeView,true);finishWelcomeSelection(welcomeView,true)',ctx);
    assert.equal(sounds,1);
    await ctx.selectWelcomeRunner({id:'b'});
    assert.deepEqual(entered,['b']);
    vm.runInContext('clearWelcomeRunner(welcomeView)',ctx);
    pending.forEach(done=>done({val:()=>({})}));
    await Promise.all([first,second]);
    assert.equal(vm.runInContext('welcomeView.selection',ctx),null);
    assert.ok(!vm.runInContext('welcomeView.runner',ctx));
});

test('Escape en Mi refugio regresa a la selección sin abrir el panel de tienda ni reentrar con un personaje',async()=>{
    const events={},nodes={};
    const calls=[],pending=new Map([['reset_pending_lobby_entry','{}'],['reset_pending_dungeon_entry','{}']]);
    const dialog=nodes['leave-dungeon']={classList:{toggle(){}},showModal(){this.open=true},close(){this.open=false}};
    const ctx=vm.createContext({
        window:{_gameStarted:true,addEventListener:(key,fn)=>events[key]=fn},
        document:{getElementById:id=>nodes[id]??={}},
        isStartScreenOpen:()=>false,bindingSlot:null,worldPlacement:null,gameReady:true,
        activeDungeonId:rules.lobby('a'),currentUser:{id:'a'},Dungeon:rules,closeTopWindow:()=>false,
        toggleStartScreen:assert.fail,selectCharacter:assert.fail,myId:'p',
        showGameLoading(){},hideGameLoading(){},showToast:assert.fail,
        sessionStorage:{getItem:key=>pending.get(key),removeItem:key=>pending.delete(key)},
        syncDungeonBagToUniversal:async(id,room)=>calls.push([id,room]),
        showCharacterPanel:()=>calls.push('selección')
    });
    ctx.window.location={reload:()=>calls.push('recarga')};
    const auth=read('auth.js');
    vm.runInContext(auth.slice(auth.indexOf('async function resumeCharacter('),auth.indexOf('async function readCharacter(')),ctx);
    vm.runInContext(game.slice(game.indexOf("const leave=document.getElementById('leave-dungeon')"),game.indexOf("document.getElementById('return-home').onclick"))+
        game.slice(game.indexOf("window.addEventListener('keydown'"),game.indexOf("window.addEventListener('resize', onWindowResize)")),ctx);
    const esc=()=>events.keydown({key:'Escape',preventDefault(){}});
    esc();
    assert.equal(dialog.open,true);
    assert.equal(nodes['leave-title'].textContent,'¿Quieres cambiar de personaje?');
    assert.equal(nodes['leave-cancel'].textContent,'No');
    assert.equal(nodes['leave-confirm'].textContent,'Sí');
    nodes['leave-cancel'].onclick();
    assert.equal(dialog.open,false);
    esc();esc();
    assert.equal(dialog.open,false);
    assert.deepEqual(calls,[]);
    esc();await nodes['leave-confirm'].onclick();
    assert.equal(dialog.open,false);
    assert.equal(pending.size,0);
    await ctx.resumeCharacter();
    assert.deepEqual(calls,[['p',rules.lobby('a')],'recarga','selección']);
});

test('Al cruzar el lateral se estabiliza el paso atrás y al soltar vuelve a correr de frente',()=>{
    const ctx=vm.createContext({myId:'p',myRef:null,RUN_TUNE:{turnSpeed:10}});
    const src=read('character.js');
    vm.runInContext(src.slice(src.indexOf('function angleDelta('),src.indexOf('function updatePlayerAnimation(')),ctx);
    const p={id:'p',mesh:{rotation:{y:0}}};
    for(const side of [1,-1]){
        for(const [degrees,back] of [[89,false],[92,false],[110,true],[89,true],[179,true]]){
            p.aimYaw=side*degrees*Math.PI/180;
            for(let n=0;n<60;n++) ctx.updateFacing(p,1/60,0,0,true);
            assert.equal(p.backpedal,back);
            assert.ok(Math.abs(p.backWeight-Number(back))<.01);
        }
        for(let n=0;n<60;n++) ctx.updateFacing(p,1/60,0,0,false);
        assert.ok(p.backWeight<.01);
        assert.ok(Math.abs(ctx.angleDelta(p.mesh.rotation.y,0))<.01);
    }
});

test('Apuntar un área detrás al correr respeta el alcance sin girarla hacia un lateral',()=>{
    const ctx=vm.createContext({myId:'p',players:{p:{x:0,z:0}},moveTarget:{x:1,z:0},mouseNdc:{},camera:{},
        raycaster:{setFromCamera(){}},terrainHitPoint:()=>({x:-10,z:0})});
    const src=read('combat.js');
    vm.runInContext(src.slice(0,src.indexOf('function previewArea(')),ctx);
    const p=ctx.areaPoint({range:4});
    assert.equal(p.x,-4);
    assert.ok(Math.abs(p.z)<.001);
});

const Astra=require('./astra');
test('Astra: cuatro módulos fabricables, diez componentes y recetas con destinos válidos',()=>{
    const ctx=vm.createContext({Dungeon:rules});
    vm.runInContext(read('assets/armor/catalog.js')+'\n'+read('gear.js'),ctx);
    const catalog={...ctx.withStarterGear({}),...Astra.catalog};
    const modules=Object.values(catalog).filter(o=>o.renewable);
    assert.equal(modules.length,4);
    assert.equal(new Set(Astra.parts).size,10);
    assert.equal(Object.values(Astra.catalog).filter(d=>d.model).length,76);
    for(const m of modules){
        assert.equal(m.published,false);
        assert.ok(Astra.recipes["plano-"+m.id]);
        assert.equal(m.collectAmount,1);
        assert.ok(catalog[m.collectInto].stackable);
    }
    assert.equal(Object.keys(Astra.recipes).length,78);
    const used=new Set();
    for(const recipe of Object.values(Astra.recipes)){
        const result=catalog[recipe.resultId];
        assert.ok(result.component || result.armorPart || result.containerSlots || result.supply || result.restoreEnergy || result.restoreHp || result.decorative || result.utility || result.renewable || result.battery || result.recycler || result.craftStation || Astra.parts.includes(recipe.resultId));
        for(const {defId} of recipe.ingredients){
            assert.ok(catalog[defId]);
            used.add(defId);
        }
    }
    assert.deepEqual(used,new Set([...Astra.parts,...Astra.harvests,...Astra.relics.slice(0,3),...Object.keys(catalog).filter(id=>catalog[id].component)]));
    const groups={basic:0,tech:0,armor:0,decor:0,storage:0,consumables:0},bands=new Set();
    for(const recipe of Object.values(Astra.recipes)){
        const group=Astra.craftGroup(recipe,catalog);
        groups[group]++;
        if(group==='armor') bands.add(Math.ceil(catalog[recipe.resultId].levelReq/5));
    }
    assert.deepEqual(groups,{basic:14,tech:19,armor:27,decor:3,storage:3,consumables:12});
    assert.equal(bands.size,6);
});
test('Una mejora duplica el coste siguiente, conserva el progreso y mantiene la cosecha madura',()=>{
    const m={...Astra.catalog['astra-mod-brote']};
    m.location=Astra.cycle(m,1000);
    assert.equal(m.location.readyAt,61000);
    const first=Astra.upgrade(m,21000);
    assert.equal(first.cost,10);
    assert.equal(first.next.readyAt,81000);
    m.location=first.next;
    assert.equal(Astra.harvestAmount(m),2);
    assert.equal(Astra.cycle(m,81000).readyAt,171000);
    const second=Astra.upgrade(m,90000);
    assert.equal(second.cost,20);
    assert.equal(second.next.readyAt,81000);
    m.location=second.next;
    assert.equal(Astra.harvestAmount(m),2);
    m.location=Astra.cycle(m,90000);
    assert.equal(m.location.readyAt,210000);
    assert.equal(Astra.harvestAmount(m),3);
    assert.equal(Astra.upgradeCost(m.location.tier),40);
});
test('Reciclar ocupa las casillas liberadas, suma pilas y rechaza faltantes y duplicados',()=>{
    const bag=[{id:'a',slot:0,stackCount:2},{id:'b',slot:1,stackable:true,stackCount:3,defId:Astra.parts[0]}];
    const input={id:'a',amount:2};
    const rolls=[0,.999];
    const plan=Astra.salvage([input],bag,2,()=>rolls.shift());
    assert.deepEqual(plan.changes,{a:null,b:4});
    assert.deepEqual(plan.outputs,[{slot:0,count:1,defId:Astra.parts[9]}]);
    assert.throws(()=>Astra.salvage([input,input],bag,2));
    assert.throws(()=>Astra.salvage([{...input,amount:1}],bag,2,()=>.7),/espacio/);
    assert.equal(bag[0].stackCount,2);
});
test('Las cápsulas respetan ambos niveles límite, la vida máxima y el consumo unitario',()=>{
    const me={health:1,maxHealth:7000}, items={}, writes=[];
    const ctx=vm.createContext({players:{p:me},myId:'p',items,serverNow:()=>100,showToast(){},
        commitInventory:update=>writes.push(update)});
    vm.runInContext(read('inventory.js')+'\n'+read('production.js'),ctx);
    for(const [tier,low,high,hp] of [[1,1,10,300],[2,10,20,1000],[3,20,30,5000]]){
        items.i={...Astra.catalog['astra-med-'+tier],ownerId:'p',slot:0,stackCount:2};
        for(const level of [low,high]){
            me.level=level;
            ctx.useCapsule('i');
            const patch=writes.pop();
            assert.equal(patch['players/p/health'],1+hp);
            assert.equal(patch['instances/items/i/stackCount'],1);
        }
        me.level=high+1;
        ctx.useCapsule('i');
        assert.equal(writes.length,0);
    }
    me.level=25;
    me.health=6999;
    ctx.useCapsule('i');
    assert.equal(writes.pop()['players/p/health'],7000);
    for(const hp of [7000,0]){
        me.health=hp;
        ctx.useCapsule('i');
    }
    assert.equal(writes.length,0);
});
test('Repetir el mismo spell renueva slow y veneno sin multiplicarlos, otros spells se conservan',()=>{
    let now=1000;
    const effects={};
    const ctx=vm.createContext({myId:'p',items:{},effects,serverNow:()=>now,enemies:{e:{id:'e'}},
        db:{ref:()=>({set(){}})},rollPlayerDamage:()=>({amount:0}),publishStatusText(){}});
    vm.runInContext(read('combat.js')+'\n'+game.slice(game.indexOf('function applySkillHit('),game.indexOf('function updateProjectiles('))+
        game.slice(game.indexOf('function getEnemySpeedFactor('),game.indexOf('function rewardAmount(')),ctx);
    const skill={targetType:'enemy',targetId:'e',id:'a',defId:'slow',duration:4,moveSpeed:-40,damage:2,poison:3};
    ctx.applySkillHit(skill);
    now=3000;
    ctx.applySkillHit({...skill,skillId:'other-copy'});
    assert.equal(ctx.getEnemySpeedFactor('e'),.6);
    assert.deepEqual(Object.values(effects).map(e=>e.expiresAt).sort(),[6000,7000]);
    ctx.applySkillHit({...skill,defId:'ice',poison:0});
    assert.equal(ctx.getEnemySpeedFactor('e'),.36);
    now=7100;
    assert.equal(ctx.getEnemySpeedFactor('e'),1);
});
test('El escudo se repone sin sumarse y cada fuente se agota por separado',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('combat.js'),ctx);
    let p=ctx.shieldChange({health:50},1,0,'a',30,5);
    p=ctx.shieldChange(p,2,10);
    p=ctx.shieldChange(p,3,0,'a',30,5);
    p=ctx.shieldChange(p,4,0,'b',20,10);
    assert.equal(p.shield,50);
    assert.equal(ctx.shieldChange(p,6000,25).health,45);
});
test('Arremetida exige selección y alcance, se detiene ante muros y golpea una vez al contacto',()=>{
    const me={health:100,x:0,z:0},enemy={health:10,x:14,z:0};
    let hits=0,wall=false;
    const ctx=vm.createContext({myId:'p',players:{p:me},enemies:{e:enemy},enemyMeshes:{},sight:null,
        selectedEnemyId:null,lockedTargetId:null,serverNow:()=>1,cooldowns:{},getCastSpeedBonus:()=>0,
        getEnemyHitboxBox:()=>null,db:{ref:()=>({set(){}})},showToast(){},syncMyPosition(){},
        hasFloorAt:()=>true,terrainHeightAt:()=>0,blockedByHitbox:x=>wall&&x>=2,stopMovement(){delete me.rush;},
        startPunchGesture(){},applySkillHit(){hits++;},cancelMyPickup(){}});
    vm.runInContext(read('combat.js'),ctx);
    ctx.sendSkillVisual=()=>{};
    const skill=Astra.catalog['astra-carga'];
    ctx.prepareRush(skill);
    assert.ok(!me.rush);
    ctx.selectedEnemyId='e';
    ctx.prepareRush(skill);
    assert.ok(!me.rush);
    enemy.x=8;
    wall=true;
    ctx.prepareRush(skill);
    ctx.advanceRush(me,.1);
    assert.ok(!me.rush && me.x<2);
    assert.equal(hits,0);
    wall=false;
    ctx.prepareRush(skill);
    for(let i=0;me.rush && i<10;i++) ctx.advanceRush(me,.1);
    assert.equal(hits,1);
    assert.ok(Math.abs(me.x-7.15)<.001);
});

test('Dos recolectores simultáneos reciben una sola tanda de dos brotes y el módulo conserva su mejora',async()=>{
    const moduleDef=Astra.catalog['astra-mod-brote'];
    const machine={...moduleDef,id:'station',location:{type:'world',x:2,z:1,tier:1,readyAt:30000}};
    const writes=[];
    const ctx=vm.createContext({Astra,items:{station:machine},myId:'p',players:{p:{health:100,x:100,z:100}},
        PICKUP_RANGE:4,activeDungeonId:'room',defs:Astra.catalog,tradingNow:false,serverNow:()=>30000,
        slotOf:o=>o.slot??0,containerContents:()=>[],
        findBagStack:()=>null,freeBagSlots:()=>[2],makeCraftInstance:(defId,location,slot)=>({id:'sprout',data:{defId,location,slot}}),
        db:{ref:()=>({transaction:async fn=>{
            const next=fn(machine.location);
            if (!next) return {committed:false};
            machine.location=next;
            return {committed:true,snapshot:{val:()=>next}};
        }})},commitInventory:updates=>writes.push(updates),showToast:m=>assert.fail(m)});
    vm.runInContext(read('production.js'),ctx);
    await Promise.all([ctx.harvestMachine(machine),ctx.harvestMachine(machine)]);
    assert.equal(writes.length,1);
    const loc=writes[0]['instances/items/station/location'];
    assert.equal(loc.readyAt,0);
    assert.equal(loc.idle,true);
    assert.equal(loc.tier,1);
    assert.equal(loc.x,2);
    assert.equal(loc.z,1);
    assert.equal(writes[0]['instances/items/sprout'].defId,'astra-brote');
    assert.equal(writes[0]['instances/items/sprout'].stackCount,2);
    assert.equal(writes[0]['instances/items/sprout'].location.type,'container');
    assert.equal(writes[0]['instances/items/sprout'].location.containerId,'station');
    assert.equal(writes[0]['instances/items/sprout'].location.pending,true);
    assert.equal(writes[0]['instances/items/sprout'].slot,0);
});

test('Cosecha: pasar lo que espera en la máquina a la mochila avisa sobre la cabeza',async()=>{
    const machine={id:'station',renewable:true,location:{type:'world',x:0,z:0,idle:true}};
    const sprout={id:'sprout',defId:'astra-brote',ownerId:'p',slot:0,stackCount:2,stackable:true,location:{type:'container',containerId:'station',pending:true}};
    const writes=[],messages=[],overhead=[];
    let bagItems=Array.from({length:10},(_,i)=>({id:'fill'+i,defId:'relleno',ownerId:'p',slot:i,location:{type:'inventory'}}));
    const ctx=vm.createContext({Dungeon:rules,Astra,items:{station:machine,sprout},instances:{sprout},
        myId:'p',players:{p:{health:100,x:0,z:0}},activeDungeonId:'room',
        slotOf:o=>o.slot??0,getZoneItems:()=>bagItems,freeBagSlots:()=>[0],bagCapacity:()=>10,
        containerContents:id=>Object.values(ctx.items).filter(o=>o.location?.containerId===id),
        universalBag:{},universalEquipment:{},defs:{'astra-brote':{name:'Brote'}},
        spawnPickupReceived:(name,count)=>overhead.push([name,count]),
        db:{ref:()=>({update:async patch=>writes.push(patch)})},showToast:m=>messages.push(m),scheduleRenderUI(){},renderCraftPlayerPanel(){}});
    vm.runInContext(read('inventory.js')+'\n'+read('services.js')+'\n'+read('production.js')+"\nwalletOwner='p';",ctx);
    assert.equal(ctx.collectHarvestOutputs('station'),false);
    assert.equal(writes.length,0);
    assert.ok(messages.some(m=>/Mochila llena/.test(m)));
    bagItems=[];
    assert.ok(ctx.collectHarvestOutputs('station'));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(writes.length,1);
    assert.equal(writes[0]['instances/items/sprout'].location.type,'inventory');
    assert.equal(writes[0]['instances/items/sprout'].slot,0);
    assert.equal(writes[0]['instances/items/sprout'].location.pending,undefined);
    simulateReceipt(ctx,[]);
    assert.deepEqual(overhead,[['Brote',2]]);
});

test('Recicladora: la armadura guardada dentro y su componente se intercambian en una escritura de sala y mochila',async()=>{
    const plate={id:'armor',defId:'ceniza-torso',ownerId:'p',slot:0,stackCount:1,location:{type:'container',containerId:'recycler'}};
    const machine={id:'recycler',location:{type:'world',x:1,z:1},recycler:true};
    const writes=[];
    let now=2000,tick,activity;
    const controls={};
    const ctx=vm.createContext({...powerDefaults,Dungeon:rules,Astra,universalBag:{},universalEquipment:{},items:{recycler:machine,armor:plate},instances:{armor:plate},
        myId:'p',players:{p:{health:100,x:0,z:0}},startPowerJob:()=>true,stopPowerJob(){}, selectedWorldItemId:'recycler',PICKUP_RANGE:4,defs:Astra.catalog,serverNow:()=>now,activeDungeonId:'room',
        myRef:{child:()=>({set:v=>activity=v,remove:()=>activity=null})},
        setInterval:fn=>{tick=fn;},clearInterval(){},scheduleRenderUI(){},slotOf:o=>o.slot??0,
        makeSlot:()=>({}),document:{getElementById:id=>controls[id]||={replaceChildren(){},append(){}}},
        worldItemStatus:()=>({busy:false}),getZoneItems:()=>Astra.parts.map((defId,i)=>({id:'bag'+i,defId,stackable:true,stackCount:2})),containerContents:id=>id==='recycler'?[plate]:[],bagCapacity:()=>1,
        makeCraftInstance:(defId,location,slot)=>({id:'new',data:{id:'new',ownerId:'p',defId,location,slot}}),
        db:{ref:()=>({update:async patch=>writes.push(patch)})},showToast(){},renderCraftPlayerPanel(){}});
    vm.runInContext(read('inventory.js')+'\n'+read('services.js')+'\n'+read('production.js')+
        "\nwalletOwner='p';recycleMachine='recycler';",ctx);
    ctx.recycleBatch();
    ctx.recycleBatch();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(writes.length,1);
    const result=writes[0]['instances/items/new'];
    assert.equal(result.location.work.end,22000);
    ctx.instances={new:JSON.parse(JSON.stringify(result))};
    ctx.items.new=ctx.instances.new;
    ctx.restoreStationJobs();
    now=21000;ctx.tickStationJobs(now);
    assert.equal(controls['recycle-confirm'].textContent,'RECICLANDO · 1 s');
    now=22000;ctx.tickStationJobs(now);
    assert.equal(vm.runInContext('recycleJob',ctx),null);
    assert.equal(writes.length,1);
    const patch=writes[0];
    assert.equal(patch['instances/items/armor'],null);
    assert.equal(patch['playerInventories/p/armor'],null);
    assert.ok(Astra.parts.includes(patch['instances/items/new'].defId));
    assert.equal(patch['instances/items/new'].location.type,'container');
    assert.equal(patch['instances/items/new'].location.containerId,'recycler');
    assert.equal(patch['instances/items/new'].location.pending,true);
    assert.equal(patch['instances/items/new'].slot,0);
    assert.equal(patch['playerInventories/p/new'],null);
    assert.equal(patch['playerInventoryState/p/wallet'].credits,100);
});

test('Recicladora: colocar guarda el objeto dentro y lo saca de la mochila',async()=>{
    const ore={id:'ore',defId:'mineral',ownerId:'p',slot:0,stackCount:3,stackable:true,location:{type:'inventory'}};
    const plate={id:'plate',defId:'ceniza-torso',ownerId:'p',slot:1,stackCount:1,location:{type:'inventory'}};
    const machine={id:'recycler',location:{type:'world',x:1,z:1},recycler:true};
    const stored={id:'stored',defId:'comida',ownerId:'p',slot:2,stackCount:1,stackable:true,location:{type:'container',containerId:'recycler'}};
    const writes=[],messages=[];
    const ctx=vm.createContext({Dungeon:rules,Astra,universalBag:{},universalEquipment:{},items:{recycler:machine,ore,plate,stored},instances:{ore,plate,stored},
        myId:'p',players:{p:{health:100,x:0,z:0}},selectedWorldItemId:'recycler',PICKUP_RANGE:4,activeDungeonId:'room',
        slotOf:o=>o.slot??0,getZoneItems:()=>[ore,plate],freeBagSlots:()=>[3],
        containerContents:id=>Object.values(ctx.items).filter(o=>o.location?.containerId===id),
        makeSplitInstanceData:(defId,location,slot,equipped,amount)=>({id:'split1',data:{id:'split1',defId,ownerId:'p',equipped:false,slot,stackCount:amount,location}}),
        db:{ref:()=>({update:async patch=>writes.push(patch)})},showToast:m=>messages.push(m),scheduleRenderUI(){},renderCraftPlayerPanel(){}});
    vm.runInContext(read('inventory.js')+'\n'+read('services.js')+'\n'+read('production.js')+"\nwalletOwner='p';",ctx);
    // Casillero ocupado: no pisa lo guardado ni consume nada.
    assert.ok(!ctx.storeInRecycler('recycler',2,plate,1));
    assert.equal(writes.length,0);
    // Parte de una pila: queda adentro y el resto sigue en la mochila.
    assert.ok(ctx.storeInRecycler('recycler',0,ore,1));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(writes[0]['instances/items/ore/stackCount'],2);
    assert.equal(writes[0]['instances/items/split1'].location.containerId,'recycler');
    assert.equal(writes[0]['instances/items/split1'].slot,0);
    assert.equal(writes[0]['instances/items/split1'].stackCount,1);
    // Objeto entero: sale de la mochila y queda guardado en el casillero.
    assert.ok(ctx.storeInRecycler('recycler',1,plate,1));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(writes[1]['instances/items/plate'].location.type,'container');
    assert.equal(writes[1]['instances/items/plate'].location.containerId,'recycler');
    assert.equal(writes[1]['instances/items/plate'].slot,1);
    assert.equal(writes[1]['instances/items/plate'].equipped,false);
    assert.equal(writes[1]['playerInventories/p/plate'],null);
});

test('Crafteo: al terminar el item espera en la mesa y recolectar lo pasa a la mochila',async()=>{
    const station={id:'desk',craftStation:true,location:{type:'world',x:0,z:0}};
    const writes=[],messages=[],overhead=[];
    const ctx=vm.createContext({...powerDefaults,Astra,Dungeon:rules,startPowerJob:()=>true,serverNow:()=>1000,stationJobs:new Map(),items:{desk:station},instances:{},myId:'p',players:{p:{health:100,x:0,z:0}},
        universalBag:{},universalEquipment:{},slotOf:o=>o.slot??0,freeBagSlots:()=>[1,2],bagCapacity:()=>10,
        defs:{resultado:{name:'Barra',kind:'item',stackable:true}},
        containerContents:id=>Object.values(ctx.items).filter(o=>o.location?.containerId===id),
        getZoneItems:()=>[],planCraftConsumption:()=>({'instances/items/ore/stackCount':0}),
        craftAvailability:()=>({canCraft:true,rows:[]}),craftMissingText:()=>'',craftDefName:id=>ctx.defs[id]?.name||id,
        makeCraftInstance:(defId,location,slot,equipped)=>({id:'made1',data:{id:'made1',defId,ownerId:'p',equipped:!!equipped,slot,stackCount:1,location}}),
        spawnPickupReceived:(name,count)=>overhead.push([name,count]),
        db:{ref:()=>({update:async patch=>writes.push(patch),push:()=>({key:'made1'})})},
        showToast:m=>messages.push(m),scheduleRenderUI(){},renderCraftPlayerPanel(){}});
    const game=read('index.html');
    const slice=game.slice(game.indexOf('// Lo crafteado queda esperando'),game.indexOf('function craftToWorld('));
    vm.runInContext(read('inventory.js')+'\n'+read('services.js')+'\n'+slice+"\nwalletOwner='p';stationId='desk';",ctx);
    assert.ok(ctx.waitForCraft({id:'r1',resultId:'resultado',requiredLevel:1,craftTime:60},'bag',1));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(writes.length,1);
    assert.equal(writes[0]['instances/items/made1'].location.pending,true);
    assert.equal(writes[0]['instances/items/made1'].location.containerId,'desk');
    assert.equal(writes[0]['instances/items/made1'].location.craftDest,'bag');
    assert.equal(writes[0]['instances/items/made1'].location.bagSlot,1);
    assert.equal(writes[0]['instances/items/ore/stackCount'],0);
    assert.deepEqual(overhead,[]);
    assert.equal(writes[0]['instances/items/made1'].location.work.end,121000);
    assert.equal(messages.length,0);
    ctx.serverNow=()=>121000;
    ctx.items.made1={...writes[0]['instances/items/made1'],stackable:true};
    assert.ok(ctx.collectCrafted('desk'));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(writes.length,2);
    assert.equal(writes[1]['playerInventoryState/p/workshop'].xp,20);
    assert.equal(writes[1]['instances/items/made1'].location.type,'inventory');
    assert.equal(writes[1]['instances/items/made1'].slot,1);
    assert.equal(writes[1]['instances/items/made1'].location.pending,undefined);
    simulateReceipt(ctx,[]);
    assert.deepEqual(overhead,[['Barra',1]]);
});

test('Recicladora: lo terminado espera adentro y al recolectar avisa sobre la cabeza',async()=>{
    const machine={id:'recycler',location:{type:'world',x:1,z:1},recycler:true};
    const bobina={id:'bobina',defId:'astra-bobina',ownerId:'p',slot:0,stackCount:2,stackable:true,location:{type:'container',containerId:'recycler',pending:true}};
    const chip={id:'chip',defId:'astra-chip',ownerId:'p',slot:1,stackCount:1,stackable:true,location:{type:'container',containerId:'recycler',pending:true}};
    const chipBag={id:'chipBag',defId:'astra-chip',ownerId:'p',slot:5,stackCount:1,stackable:true,location:{type:'inventory'}};
    const writes=[],messages=[],overhead=[];
    let activity;
    const ctx=vm.createContext({Dungeon:rules,Astra,items:{recycler:machine,bobina,chip,chipBag},instances:{bobina,chip,chipBag},
        myId:'p',players:{p:{health:100,x:1,z:1}},selectedWorldItemId:'recycler',PICKUP_RANGE:4,activeDungeonId:'room',
        slotOf:o=>o.slot??0,getZoneItems:()=>[chipBag],bagCapacity:()=>10,
        containerContents:id=>Object.values(ctx.items).filter(o=>o.location?.containerId===id),
        worldItemStatus:()=>({busy:false}),startPowerJob:()=>true,stopPowerJob(){},
        myRef:{child:()=>({set:v=>activity=v,remove:()=>activity=null})},
        spawnPickupReceived:(name,count)=>overhead.push([name,count]),
        universalBag:{},universalEquipment:{},
        defs:{'astra-bobina':{name:'Bobina de cobre'},'astra-chip':{name:'Microcontrolador'}},
        db:{ref:()=>({update:async patch=>writes.push(patch)})},showToast:m=>messages.push(m),scheduleRenderUI(){},renderCraftPlayerPanel(){}});
    vm.runInContext(read('inventory.js')+'\n'+read('services.js')+'\n'+read('production.js')+
        "\nwalletOwner='p';recycleMachine='recycler';",ctx);
    // Con materiales esperando no arranca otro reciclaje.
    ctx.recycleBatch();
    assert.ok(messages.some(m=>/Recolecta los materiales/.test(m)));
    assert.equal(activity,undefined);
    assert.equal(writes.length,0);
    // Recolectar: todo a la mochila en una escritura y aviso sobre la cabeza.
    assert.ok(ctx.collectRecycleOutputs('recycler'));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(writes.length,1);
    const patch=writes[0];
    assert.equal(patch['instances/items/bobina'].location.type,'inventory');
    assert.equal(patch['instances/items/bobina'].slot,0);
    assert.equal(patch['instances/items/bobina'].location.pending,undefined);
    assert.equal(patch['instances/items/chipBag/stackCount'],2);
    assert.equal(patch['instances/items/chip'],null);
    simulateReceipt(ctx,[chipBag]);
    assert.deepEqual(overhead,[['Bobina de cobre',2],['Microcontrolador',1]]);
});

test('El crecimiento se configura por ítem y la recogida conserva su duración al mejorar',()=>{
    const old={renewable:true,collectTime:90};
    Astra.migrateHarvest(old);
    assert.equal(old.harvestTime,90);
    assert.equal(old.collectTime,0);
    const m={renewable:true,harvestTime:124,collectTime:5,location:{tier:1}};
    Astra.migrateHarvest(m);
    assert.equal(Astra.cycle(m,1000).readyAt,187000);
    assert.equal(m.collectTime,5);
    const single={collectTime:3};
    Astra.migrateHarvest(single);
    assert.equal(single.collectTime,3);
});
test('Dos cosechas conservan sus tiempos de entrega al reconectar',async()=>{
    let now=1000;
    const ctx=vm.createContext({Astra,myId:'p',activeDungeonId:'room',items:{},instances:{},defs:Astra.catalog,
        serverNow:()=>now,cancelMyPickup(){},containerContents:()=>[],slotOf:o=>o.slot,
        db:{ref:path=>({transaction:async fn=>{
            const loc=fn(ctx.items[path.split('/')[2]].location);
            return {committed:!!loc,snapshot:{val:()=>loc}};
        }})},makeCraftInstance:(defId,location,slot)=>{
            const id='out'+location.containerId;
            return {id,data:{id,ownerId:'p',location,slot,defId}};
        },commitInventory:updates=>{for(const [path,value] of Object.entries(updates)){
            if(value.location)ctx.instances[value.id]=value;
        }},showToast:m=>assert.fail(m)});
    vm.runInContext('let craftJob=null,tradingNow=false;\n'+read('production.js'),ctx);
    for(const seconds of [5,10]){
        const id='m'+seconds;
        ctx.items[id]={...Astra.catalog['astra-mod-brote'],id,collectTime:seconds,location:{type:'world',readyAt:1}};
        await ctx.beginHarvest(ctx.items[id]);
    }
    ctx.instances=JSON.parse(JSON.stringify(ctx.instances));
    ctx.restoreStationJobs();
    assert.equal(ctx.harvestOf('m5').end,6000);
    assert.equal(ctx.harvestOf('m10').end,11000);
    now=8000;ctx.restoreStationJobs();
    assert.equal(ctx.harvestOf('m5'),null);
    assert.equal(ctx.harvestOf('m10').end,11000);
    now+=3600000;ctx.restoreStationJobs();
    assert.equal(ctx.harvestOf('m10'),null);
    assert.equal(Object.keys(ctx.instances).length,2);
});

test('Controles del item: recoger, mover y girar quedan bajo el botón desplegable',()=>{
    const makeEl=()=>({hidden:false,textContent:'',disabled:false,style:{},classList:{toggle(){}}});
    const els={};
    for(const id of ['world-item-controls','power-modes','machine-heading','machine-name','machine-rate','network-control','restart-percent','pause-machine','upgrade-machine','world-controls-expand','collect-item','world-rot-left','world-rot-right','world-up','world-down','world-reposition','delete-world-item'])
        els[id]=makeEl();
    const ctx=vm.createContext({
        document:{getElementById:id=>els[id]},
        items:{it:{id:'it',name:'Cofre',ownerId:'p',location:{type:'world',x:0,z:0}}},
        players:{p:{x:0,z:0}},myId:'p',selectedWorldItemId:'it',worldPlacement:null,camera:{},
        atMachine:()=>true,isDecorLocked:()=>false,WORLD_ITEM_UI_RANGE:7,visualSettings:{buildingHover:true},hoverControlId:null,worldControlsMouseOver:true,worldControlsHoverUntil:0,worldControlsExpandedFor:null,
        performance:{now:()=>1000},serverNow:()=>1000,
        THREE:{Vector3:class{project(){return{x:0,y:0,z:0};}}},worldItemElev:()=>0,
        canBuild:true,worldItemDespawns:()=>false,isAdmin:false,
        stationJobs:new Map(),worldItemStatus:()=>({busy:false}),harvestOf:()=>null,
        recyclePending:()=>[],craftPendingAt:()=>[],harvestPendingAt:()=>[],recycleStoredAmount:e=>e.stackCount||1,
        Astra,...powerDefaults,fmtNum:String,renderPriorities(){},
        window:{innerWidth:800,innerHeight:600}});
    const game=read('index.html');
    vm.runInContext(game.slice(game.indexOf('function updateWorldItemControlsPosition'),game.indexOf('function findBagStack')),ctx);
    ctx.updateWorldItemControlsPosition();
    assert.equal(els['world-item-controls'].hidden,false);
    assert.equal(els['machine-name'].textContent,'Cofre');
    ctx.items.far={id:'far',location:{type:'world',x:50,z:0}};
    ctx.hoverControlId='far';
    ctx.worldControlsHoverUntil=4000;
    ctx.worldControlsMouseOver=false;
    ctx.updateWorldItemControlsPosition();
    ctx.updateWorldItemControlsPosition();
    assert.equal(els['world-item-controls'].hidden,true);
    ctx.worldControlsMouseOver=true;
    ctx.updateWorldItemControlsPosition();
    assert.equal(els['machine-rate'].hidden,true);
    assert.equal(els['world-controls-expand'].textContent,'>');
    assert.equal(els['collect-item'].hidden,true);
    assert.equal(els['world-rot-left'].hidden,true);
    assert.equal(els['world-reposition'].hidden,true);
    assert.equal(els['delete-world-item'].hidden,true);
    ctx.worldControlsExpandedFor='it';
    ctx.updateWorldItemControlsPosition();
    assert.equal(els['world-controls-expand'].textContent,'<');
    assert.equal(els['collect-item'].hidden,false);
    assert.equal(els['world-rot-left'].hidden,false);
    assert.equal(els['world-up'].hidden,false);
    // El hover conserva la selección. El clic abre los controles sin temporizador.
    let t=1200;
    ctx.stationId=null;
    ctx.items.printer={id:'printer',name:'Impresora 3D',ownerId:'p',craftStation:true,location:{type:'world',x:1,z:1}};
    Object.assign(ctx,{Astra,Arrival:{guidingPrinter:()=>false},looseItem:()=>false,performance:{now:()=>t},worldControlsMouseOver:false,scene:{},pointerOnCanvas:true,
        _hoverCheckAt:0,mouseNdc:{},hoverEnemyId:null,draggingItemId:null,isStartScreenOpen:()=>false,
        sight:null,worldItemMeshes:{printer:{}},worldItemRootOf:()=>'printer',enemyUnderPointer:()=>null,
        setHoveredWorldItem(){},worldControlsDismissed:false,WORLD_CONTROLS_HIDE_MS:3000,raycaster:{setFromCamera(){},intersectObjects:()=>[{object:{}}]}});
    vm.runInContext(game.slice(game.indexOf('function dismissWorldControls('),game.indexOf('function onMouseMove(')),ctx);
    ctx.updateHoveredWorldItem();
    assert.notEqual(ctx.hoverControlId,'printer');
    ctx.hoverControlId='printer';
    ctx.worldControlsHoverUntil=Infinity;
    t+=2999;
    ctx.updateWorldItemControlsPosition();
    assert.equal(els['world-item-controls'].hidden,false);
    assert.equal(els['world-item-controls'].controlId,'printer');
    assert.equal(els['machine-name'].textContent,'Impresora 3D');
    assert.equal(els['machine-rate'].textContent,'0,313 ⚡/s');
    ctx.instances={job:{ownerId:'p'}};
    ctx.stationJobs.set('printer',{end:6000,outputId:'job'});
    ctx.updateWorldItemControlsPosition();
    assert.equal(els['machine-rate'].textContent,'0,313 ⚡/s');
    ctx.stationJobs.get('printer').pausedAt=900;
    ctx.updateWorldItemControlsPosition();
    assert.equal(els['machine-rate'].textContent,'0,313 ⚡/s');
    assert.equal(ctx.selectedWorldItemId,'it');
    t+=2;
    ctx.updateWorldItemControlsPosition();
    assert.equal(els['world-item-controls'].hidden,false);
    ctx.dismissWorldControls();
    ctx.worldControlsDismissed=false;
    t+=100;
    ctx.updateHoveredWorldItem();
    ctx.updateWorldItemControlsPosition();
    assert.equal(els['world-item-controls'].hidden,true);
    ctx.worldControlsHoverUntil=Infinity;
    t+=60000;
    ctx.updateHoveredWorldItem();
    ctx.updateWorldItemControlsPosition();
    assert.equal(els['world-item-controls'].controlId,'it');
    assert.equal(els['world-item-controls'].hidden,false);
    ctx.dismissWorldControls();
    assert.equal(els['world-item-controls'].hidden,true);
    t+=100;
    ctx.updateHoveredWorldItem();
    ctx.updateWorldItemControlsPosition();
    assert.equal(els['world-item-controls'].hidden,true);
});

test('La tienda conserva la categoría elegida sin vender recursos básicos ni máquinas',()=>{
    const tabs={dataset:{},replaceChildren(...children){this.children=children;}};
    const panel={setAttribute(key,val){this[key]=val;},removeAttribute(key){delete this[key];}};
    const ctx=vm.createContext({document:{
        getElementById:id=>id==='shop-category'?tabs:panel,
        createElement:()=>({setAttribute:panel.setAttribute,click(){this.onclick();},focus(){}})
    }});
    vm.runInContext(read('inventory.js')+'\n'+game.slice(game.indexOf('function itemCategory('),game.indexOf('function normalizeCraftRecipe(')),ctx);
    const stock=Object.values(Astra.catalog).filter(d=>d.published && d.shopListed && !d.npcId);
    for(const id of Astra.harvests){
        const def=Astra.catalog[id];
        assert.ok(!def.published && !def.shopListed);
        assert.throws(()=>rules.exchange({...base,def}));
    }
    stock.push({id:'demo',name:'Foco',kind:'item',category:'Luces'});
    const options=()=>ctx.shopCategoryItems(stock,'shop-category',options);
    options();
    assert.deepEqual(tabs.children.map(o=>o.value),['Cajas','Luces']);
    assert.equal(tabs.children[0]['aria-selected'],'true');
    assert.deepEqual(Array.from(options(),d=>d.containerSlots),[8,16,32]);
    for(const box of options()){
        assert.ok(!box.stackable && box.model && Astra.recipes['plano-'+box.id]);
        assert.equal(rules.exchange({...base,def:box}).record.defId,box.id);
    }
    tabs.children[1].click();
    assert.equal(options()[0].id,'demo');
    assert.ok(!stock.some(Astra.machine));
    for(const def of Object.values(Astra.catalog).filter(Astra.machine))
        assert.throws(()=>rules.exchange({...base,def}));
    tabs.children[1].onkeydown({key:'ArrowRight',preventDefault(){},stopPropagation(){}});
    assert.equal(tabs.children[0]['aria-selected'],'true');
    assert.equal(panel['aria-labelledby'],tabs.children[0].id);
    assert.equal(ctx.shopCategoryItems([],'shop-category',options).length,0);
    assert.equal(tabs.hidden,true);
});

test('Energía separada: spells gastan del personaje y las máquinas de la sala, sin tocarse',()=>{
    const ctx=vm.createContext({});
    const Energy=vm.runInContext(read('energy.js')+'\nEnergy;',ctx);
    const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
    // Migra el estado viejo y crea la sala actual llena, sin tocar al personaje.
    const legacy={value:40,at:0,max:100,regen:1,batteries:{lobby:3},jobs:{craft:5000}};
    const s=Energy.advance(legacy,1000,'lobby');
    close(s.character.value,41);
    close(s.rooms.lobby.value,100);
    assert.equal(Energy.generation(s),1);
    assert.equal(Energy.generation(s,'lobby'),4);
    // Gasto de spell: solo baja el personaje.
    const spell=Energy.spend(s,10,null,null,'lobby');
    close(spell.character.value,31);
    close(spell.rooms.lobby.value,100);
    assert.equal(spell.rooms.lobby.jobs.craft,5000);
    // Trabajo de máquina: solo baja la sala y drena hasta su fin.
    let st=Energy.advance({character:{value:50,at:0,max:100,regen:1},
        rooms:{lobby:{value:100,at:0,max:100,regen:0,jobs:{}}},batteries:{lobby:0}},0,'lobby');
    const started=Energy.spend(st,0,'craft',10000,'lobby');
    assert.ok(started);
    close(started.rooms.lobby.value,100);
    close(started.character.value,50);
    const done=Energy.advance(started,10000,'lobby');
    close(done.rooms.lobby.value,96.875);
    assert.equal(Object.keys(done.rooms.lobby.jobs).length,0);
    close(done.character.value,60);
    // Otra sala nace llena y no hereda el gasto de la anterior.
    const elsewhere=Energy.advance(done,10000,'dungeon');
    close(elsewhere.rooms.dungeon.value,100);
    close(elsewhere.rooms.lobby.value,96.875);
    // Sin energía en la sala no arranca la máquina, pero el spell sí puede salir.
    const dry={character:{value:90,at:0,max:100,regen:1},
        rooms:{lobby:{value:10,at:0,max:100,regen:0,jobs:{}}},batteries:{}};
    assert.ok(Energy.spend(dry,0,'craft',3600000,'lobby'));
    dry.rooms.lobby.value=0;
    assert.equal(Energy.spend(dry,0,'craft',3600000,'lobby'),null);
    assert.ok(Energy.spend(dry,10,null,null,'lobby'));
});

test('La energía del refugio se traslada una sola vez sin afectar a las mazmorras',()=>{
    const Energy=vm.runInNewContext(read('energy.js')+';Energy;');
    const pool={value:50,at:0,max:100,regen:1,jobs:{grow_1:5000}};
    const state={character:{...pool,jobs:{}},rooms:{home_a:pool,cueva:pool},batteries:{home_a:2}};
    const next=Energy.advance(state,1000,'home_a_1','home_a');
    assert.equal(next.rooms.home_a_1.value,52.6875);
    assert.equal(next.rooms.cueva.value,50.6875);
    assert.equal(next.rooms.home_a,undefined);
    assert.equal(next.batteries.home_a_1,2);
    assert.equal(Energy.advance(next,2000,'home_a_1','home_a').rooms.home_a_1.value,55.375);
});

test('Una estación compartida sigue activa hasta que termina el último trabajo',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('production.js'),ctx);
    const players={
        a:{stationWork:{craft:{id:'forge',end:100},recycle:{id:'recycler',end:120}}},
        b:{stationWork:{craft:{id:'forge',end:200}}},
        c:{}
    };
    assert.deepEqual([...ctx.activeStations(players,50)],['forge','recycler']);
    assert.deepEqual([...ctx.activeStations(players,150)],['forge']);
    assert.equal(ctx.activeStations(players,200).size,0);
});

test('La luz, la broca y el cabezal vuelven al reposo al detenerse la estación',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('astra-models.js'),ctx);
    function component(name){
        const color=()=>({setHex(value){this.value=value;}});
        return {name,rotation:{},position:{},material:{color:color(),emissive:color()}};
    }
    const parts=['baliza','piloto','broca','cabezal','pieza'].map(component);
    const animate=ctx.stationAnimator({traverse:fn=>parts.forEach(fn)});
    const [lamp,top,drill,head]=parts;
    head.position.y=0;
    animate(true,.1,null);
    assert.equal(lamp.material.emissive.value,0x00ff32);
    assert.equal(top.material.color.value,0x00ff32);
    assert.equal(head.position.y,0);
    assert.ok(head.position.x && drill.rotation.y);
    animate(false,.1,null);
    animate(false,.1,null);
    assert.equal(lamp.material.emissive.value,0xff1010);
    animate(false,.1,null,true);
    assert.equal(lamp.material.emissive.value,0x0a91ff);
    assert.equal(top.material.color.value,0x0a91ff);
    animate(false,.1,null,false);
    assert.equal(top.material.emissive.value,0xff1010);
    assert.equal(head.position.y,0);
    assert.equal(drill.rotation.y,0);
    assert.equal(head.position.x,0);
});

test('Reciclaje normal: veinte segundos por la primera unidad y diez por cada una adicional, incluidas las pilas',()=>{
    const ctx=vm.createContext({...powerDefaults,});
    vm.runInContext(read('production.js'),ctx);
    assert.equal(ctx.recycleSeconds([]),0);
    assert.equal(ctx.recycleSeconds([{amount:1}]),20);
    assert.equal(ctx.recycleSeconds([{amount:1},{amount:1}]),30);
    assert.equal(ctx.recycleSeconds([{amount:3},{amount:1}]),50);
    assert.equal(ctx.recycleSeconds([{amount:10}]),110);
});

test('Los muros siguen el perímetro de la sala y cambian al ampliar o borrar losetas',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('walls.js'),ctx);
    const tiles={'0_0':'t:basalto'};
    const edges=(x,z)=>ctx.exposedEdges(tiles,x,z);
    const perimeter=()=>Object.keys(tiles).reduce((sum,key)=>sum+edges(...key.split('_').map(Number)).length,0);
    assert.equal(perimeter(),4);
    assert.ok(edges(0,0).every(e=>e.left===1 && e.right===1));
    tiles['-1_0']='t:nexo';
    assert.equal(perimeter(),6);
    assert.ok(!edges(0,0).some(e=>e.nx===-1));
    assert.ok(!edges(-1,0).some(e=>e.nx===1));
    tiles['-1_1']='grid';
    assert.equal(perimeter(),8);
    assert.ok(edges(0,0).some(e=>e.left===-1 || e.right===-1));
    delete tiles['-1_0'];
    assert.equal(perimeter(),8);
    assert.ok(edges(0,0).some(e=>e.nx===-1));
    for (let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) tiles[x+'_'+z]='t:losa';
    assert.equal(perimeter(),12);
    assert.equal(edges(0,0).length,0);
    delete tiles['0_0'];
    assert.equal(perimeter(),16);
});

test('El tiempo del taller sube por unidades, variedad y nivel y respeta el mínimo manual',()=>{
    const ctx=vm.createContext({Astra,Dungeon:rules});
    vm.runInContext(read('services.js')+'\n'+game.slice(game.indexOf('function normalizeCraftRecipe('),game.indexOf('function craftDefinitionList(')),ctx);
    assert.deepEqual([1,2,3].map(i=>Astra.recipes['plano-astra-med-'+i].craftTime),[60,195,315]);
    const duration=(ids,requiredLevel=1,craftTime=2)=>ctx.normalizeCraftRecipe('test',{
        resultId:'out',ingredients:ids.map(defId=>({defId})),requiredLevel,craftTime
    }).craftTime;
    assert.equal(duration(['a']),60);
    assert.equal(duration(['a','a','b']),75);
    assert.equal(duration(['a','b','c']),90);
    assert.equal(duration(['a','b','c'],2),120);
    assert.equal(duration(['a'],1,180),180);
    assert.equal(ctx.craftTimeLabel(135),'2 min 15 s');
});

test('Primer acceso sin registro de energía inicializa ambos saldos y conserva el gasto al sincronizar',()=>{
    let state=null,listener,writes=0;
    const ref={
        on(type,cb){listener=cb;cb({val:()=>state});},
        transaction(fn){
            state=fn(state);
            assert.ok(++writes<5);
            listener({val:()=>state});
            return Promise.resolve({committed:true});
        }
    };
    const ctx=vm.createContext({myId:'p',playerReady:true,players:{p:{}},activeDungeonId:'home',
        items:{},db:{ref:()=>ref},serverNow:()=>1000,computeStats:()=>({energy:120,energyRegen:1})});
    vm.runInContext(read('energy.js')+'\nconnectEnergy();roomPowerReady=true;syncEnergy();',ctx);
    assert.equal(state.character.value,120);
    assert.equal(state.rooms.home.value,120);
    assert.ok(ctx.energyAvailable(15));
    ctx.syncEnergy();
    assert.equal(state.character.value,105);
    assert.equal(writes,2);
});

test('Añadir un spell repara una referencia sin instancia y conserva la tecla y la barra global',async()=>{
    const id='spell_p_astra-carga',skill=Astra.catalog['astra-carga'];
    const writes=[];
    const ctx=vm.createContext({myId:'p',ACTION_SLOT_COUNT:3,items:{[skill.id]:skill},instances:{},
        players:{p:{actionBar:[null,{itemId:id,key:'q'}]}},canUseSpell:()=>true,
        db:{ref:()=>({update:async patch=>writes.push(patch)})}});
    vm.runInContext(read('inventory.js')+game.slice(game.indexOf('function actionBarSlots('),game.indexOf('function renderActionBar('))+
        game.slice(game.indexOf('function copyShopSkillToAction('),game.indexOf('function handleActionDrop(')),ctx);
    await ctx.copyShopSkillToAction(skill.id,1);
    const [patch]=writes;
    assert.equal(patch['instances/items/'+id].equipped,true);
    assert.equal(patch['players/p/actionBar'][1].key,'q');
    assert.equal(patch['playerInventoryState/p/actionBar'].slots[1].defId,skill.id);
});

test('Impresora: cada componente se fabrica con materiales recolectables y sin reciclado previo',()=>{
    const bag=Astra.harvests.map((defId,i)=>({id:'bag'+i,defId,stackable:true,stackCount:20}));
    const ctx=vm.createContext({Astra,defs:Astra.catalog,getZoneItems:()=>bag,workshop:{level:1},craftJob:null,tradingNow:false});
    vm.runInContext(game.slice(game.indexOf('function craftBagQuantity('),game.indexOf('function bagAfterCraftUpdates(')),ctx);
    for(const id of Astra.parts){
        const recipe=Astra.recipes['plano-'+id];
        assert.equal(recipe.resultId,id);
        assert.ok(recipe.craftTime>=60);
        assert.ok(recipe.ingredients.every(row=>Astra.harvests.includes(row.defId)));
        assert.ok(ctx.craftAvailability(recipe).canCraft);
        const consumption=ctx.planCraftConsumption(recipe);
        for(const row of recipe.ingredients){
            const slot=Astra.harvests.indexOf(row.defId);
            assert.equal(consumption['instances/items/bag'+slot+'/stackCount'],20-row.count);
        }
    }
});

test('El índice de colisiones incluye los bordes, los cuadrantes negativos y las estructuras grandes',()=>{
    const grid=vm.runInNewContext(read('vision.js')+'\ncreateObstacleGrid(4);');
    grid.add({left:-8,right:-4,top:-3,bottom:2});
    assert.ok(grid.blocked(-4,0,0));
    assert.ok(grid.blocked(-3.5,0,.5));
    assert.ok(!grid.blocked(-3.4,0,.5));
    grid.add({left:10,right:1010,top:-100,bottom:300});
    assert.ok(grid.blocked(990,30,0));
    assert.ok(!grid.blocked(8,10,1));
});

test('La distancia solo descarga la representación del NPC y conserva su estado en la sala',()=>{
    const actors={a:{x:10,z:0},b:{x:90,z:0}},loaded={};
    const ctx=vm.createContext({players:{p:{x:0,z:0}},myId:'p',VIEW_RANGE:16,enemies:actors,enemyMeshes:loaded,
        releaseEnemyMesh:id=>delete loaded[id],
        updateEnemyMesh:e=>{loaded[e===actors.a?'a':'b']=true;}});
    vm.runInContext(game.slice(game.indexOf('function refreshNearbyEnemies('),game.indexOf('function updateEnemyMeshes(')),ctx);
    ctx.refreshNearbyEnemies();
    assert.deepEqual(loaded,{a:true});
    ctx.players.p.x=90;
    ctx.refreshNearbyEnemies();
    assert.deepEqual(loaded,{b:true});
    assert.equal(Object.keys(actors).length,2);
});

test('El recolector queda listo al terminar y mientras haya cosecha pendiente',()=>{
    const ctx=vm.createContext({instances:{}});
    vm.runInContext(read('production.js'),ctx);
    const loc={idle:false,readyAt:5000};
    assert.equal(ctx.harvestReady(loc,'a',4999),false);
    assert.equal(ctx.harvestReady(loc,'a',5000),true);
    loc.idle=true;
    ctx.instances.brote={location:{type:'container',containerId:'a',pending:true}};
    assert.equal(ctx.harvestReady(loc,'a',5001),true);
    assert.equal(ctx.harvestReady(loc,'b',5001),false);
    delete ctx.instances.brote;
    vm.runInContext('pendingOutputs=null',ctx);
    assert.equal(ctx.harvestReady(loc,'a',5002),false);
});

test('Audio de máquinas atenúa, sigue la cámara y detiene los motores fuera de alcance', () => {
    let clock=0;
    const sources=[],events={};
    const param=()=>({value:0,setTargetAtTime(v){this.value=v}});
    const node=()=>({connect(next){this.next=next;return next},disconnect(){}});
    class AudioContext {
        currentTime=0;
        sampleRate=16000;
        createGain(){return {...node(),gain:param()}}
        createStereoPanner(){return {...node(),pan:param()}}
        createBuffer(_,size){return {duration:1,getChannelData:()=>new Float32Array(size)}}
        createBufferSource(){
            const src={...node(),playbackRate:param(),start(){},stop(){this.stopped=true}};
            sources.push(src);
            return src;
        }
    }
    const sandbox={atob,AudioContext,performance:{now:()=>clock},document:{
        getElementById:()=>({value:55}),addEventListener:(key,fn)=>{events[key]=fn}
    }};
    vm.runInNewContext(read('motor.js')+read('power-fx.js')+read('audio.js'),sandbox);
    assert.equal(atob(sandbox.astraPowerOffPCM).length,53760);
    assert.equal(atob(sandbox.astraPowerOnPCM).length,31200);
    sandbox.gameAudio.init();
    events.pointerdown();
    const camera={matrixWorld:{elements:[1,0,0]}};
    const station={location:{type:'world',x:2,z:0}};
    const tick=(active=true)=>{
        clock+=100;
        sandbox.gameAudio.update({x:0,z:0},camera,{a:station},{a:{}},new Set(active?['a']:[]),clock);
    };
    tick(false);
    assert.equal(sources.length,0);
    tick();
    const out=sources[0].next,near=out.gain.value;
    assert.ok(near>.34 && out.next.pan.value>0);
    camera.matrixWorld.elements[0]=-1;
    station.location.x=9;
    tick();
    assert.ok(out.gain.value<near && out.next.pan.value<0);
    assert.equal(sources.length,1);
    station.location.x=16;
    tick();
    assert.ok(sources[0].stopped);
    station.location.x=2;
    tick();
    tick(false);
    assert.ok(sources[1].stopped);
    station.craftStation=true;
    tick();
    const servo=sources.at(-1);
    assert.equal(servo.loop,false);
    tick();tick();
    assert.equal(sources.at(-1),servo);
    tick(false);
    assert.ok(servo.stopped);
    station.craftStation=false;
    station.recycler=true;
    tick();
    assert.ok(sources.at(-2).loop && !sources.at(-1).loop);
    tick(false);
    station.recycler=false;
    station.renewable=true;
    station.location.readyAt=1e6;
    station.model='astra-mod-resina';
    tick();
    const pump=sources.at(-1);
    for(let i=0;i<8;i++) tick();
    assert.notEqual(pump.buffer,sources.at(-1).buffer);
    assert.equal(sources.at(-1).loop,false);
    for(const model of ['astra-mod-mena','astra-mod-agua']){
        station.location.idle=true;tick(false);
        station.location.idle=false;station.model=model;tick();
        const src=sources.at(-1);
        assert.ok(src.loop && src.next.gain.value<.3);
        for(let n=0;n<25;n++) tick();
        assert.equal(sources.at(-1),src);
    }
});

test('La música de combate requiere que un NPC vivo apunte al jugador y luego retoma la pista normal',()=>{
    const audio=[],events={};
    let clock=10000;
    class Audio {
        constructor(src){this.src=src;this.currentTime=0;this.paused=true;audio.push(this)}
        async play(){this.paused=false;this.currentTime=14}
        pause(){this.paused=true}
    }
    class AudioContext {
        sampleRate=16000;
        createGain(){return {gain:{setTargetAtTime(){}},connect(){}}}
        createBuffer(_,n){return {getChannelData:()=>new Float32Array(n)}}
    }
    const sandbox={Audio,AudioContext,atob,performance:{now:()=>clock},document:{
        getElementById:()=>({value:50}),addEventListener:(key,fn)=>events[key]=fn}};
    vm.runInNewContext(read('audio.js'),sandbox);
    sandbox.gameAudio.init();
    events.pointerdown();
    const me={id:'p',x:0,z:0,health:30},npc={x:1,z:0,health:10,isDummy:true,targetId:'p'};
    const tick=n=>{for(let i=0;i<n;i++){
        clock+=100;
        sandbox.gameAudio.update(me,null,{},{},new Set(),clock,{npc});
    }};
    tick(2);
    npc.isDummy=false;npc.targetId=null;tick(2);
    npc.targetId='other';tick(2);
    assert.equal(audio.length,1);
    npc.x=11;npc.targetId='p';tick(16);
    const [normal,battle]=audio;
    assert.ok(normal.paused && battle.loop && !battle.paused && fs.existsSync(battle.src));
    assert.equal(battle.volume,.18);
    npc.health=0;me.combatUntil=clock+3000;tick(25);
    assert.ok(normal.paused);
    tick(30);
    assert.ok(!normal.paused && battle.paused);
    assert.equal(normal.volume,.25);
});

test('La música intenta arrancar de inmediato, respeta ambos volúmenes y pausa en segundo plano', () => {
    const events={}, controls={};
    let track,fade,waiting;
    class Audio {
        paused=true;
        duration=80;
        constructor(url){ track=this; this.src=url; }
        set src(url){ this.url=url; this.currentTime=0; this.paused=true; }
        get src(){return this.url}
        async play(){ this.paused=false; this.onplaying?.(); }
        pause(){ this.paused=true; this.onpause?.(); }
    }
    class AudioContext {
        sampleRate=16000;
        createGain(){return {gain:{setTargetAtTime(){}},connect(){}}}
        createBuffer(_,size){return {getChannelData:()=>new Float32Array(size)}}
        async suspend(){}
    }
    const document={
        getElementById:id=>controls[id]??={value:id==='music-volume'?40:50},
        addEventListener:(key,fn)=>{events[key]=fn}
    };
    const sandbox={atob,document,Audio,AudioContext,
        setInterval(fn){fade=fn;return 1},clearInterval(){},
        setTimeout(fn,ms){assert.equal(ms,4000);waiting=fn;return 2},clearTimeout(){}
    };
    vm.runInNewContext(read('music-list.js'),sandbox);
    vm.runInNewContext(read('audio.js'),sandbox);
    sandbox.gameAudio.init();
    assert.ok(track && !track.paused);
    events.pointerdown();
    assert.ok(track.loop && !track.paused && fs.existsSync(track.src));
    const start=track.src;
    assert.ok(sandbox.musicLists.intro.includes(start));
    const count=sandbox.musicLists.normal.length;
    track.currentTime=12;
    document.hidden=true;
    sandbox.gameAudio.setStage('login');
    sandbox.gameAudio.characterAppeared();
    document.hidden=false;
    events.visibilitychange();
    assert.equal(track.src,start);
    assert.equal(track.currentTime,12);
    for(const time of [0,79.99]){
        track.currentTime=time;
        fade();
        assert.equal(track.volume,.2);
    }
    sandbox.gameAudio.setStage('normal');
    assert.ok(!track.loop && !track.paused && fs.existsSync(track.src));
    const playlist=[track.src];
    for(let i=1;i<count*3;i++){
        for(const [time,volume] of [[0,0],[3.5,i===1 ? .2 : .1],[7,.2],[76.5,.1]]){
            track.currentTime=time;
            fade();
            assert.equal(track.volume,volume);
        }
        track.paused=true;
        track.onended();
        events.pointerdown();
        assert.ok(track.paused);
        waiting();
        assert.ok(!track.paused && fs.existsSync(track.src));
        assert.notEqual(track.src,playlist.at(-1));
        playlist.push(track.src);
    }
    for(let i=0;i<playlist.length;i+=count){
        assert.equal(new Set(playlist.slice(i,i+count)).size,count);
    }
    const before=track.src;
    document.hidden=true;
    sandbox.gameAudio.characterAppeared();
    document.hidden=false;
    events.visibilitychange();
    assert.equal(track.src,before);
    track.currentTime=7;
    fade();
    assert.equal(track.volume,.2);
    const current=track.src;
    track.currentTime=10;
    sandbox.gameAudio.changeTrack();
    track.currentTime=17;
    fade();
    assert.notEqual(track.src,current);
    document.hidden=true;
    events.visibilitychange();
    assert.ok(track.paused);
    document.hidden=false;
    events.visibilitychange();
    assert.ok(!track.paused);
    controls['music-volume'].value=0;
    controls['music-volume'].oninput();
    assert.ok(track.paused);
    assert.equal(controls['sound-volume'].value,50);
});

test('El audio cubre los efectos del editor y corta las dos capas al cancelar una carga', () => {
    const combat=read('combat.js');
    const names=vm.runInNewContext(combat.slice(combat.indexOf('const missileNames='),combat.indexOf('const fxColors='))+
        '({missileNames,impactNames,chargeNames})');
    const events={},sources=[];
    const peaks=[];
    const param=()=>({setValueAtTime(){},linearRampToValueAtTime(n){peaks.push(n)},exponentialRampToValueAtTime(){},setTargetAtTime(){}});
    const node=()=>({connect(dest){return dest},disconnect(){},gain:param(),frequency:param(),pan:param()});
    function source(){
        const src={...node(),playbackRate:param(),start(){sources.push(this)},stop(at){this.stopped=true;this.stopAt=at}};
        return src;
    }
    let audioTime=0;
    class AudioContext {
        get currentTime(){return audioTime;}
        sampleRate=16000;
        createGain(){return node()}
        createBiquadFilter(){return node()}
        createStereoPanner(){return node()}
        createOscillator(){return source()}
        createBufferSource(){return source()}
        createBuffer(_,size){return {getChannelData:()=>new Float32Array(size)}}
    }
    const sandbox={atob,AudioContext,document:{
        getElementById:()=>({value:55}),addEventListener:(key,fn)=>{events[key]=fn}
    }};
    vm.runInNewContext(['soul.js','impact.js','audio.js'].map(read).join('\n'),sandbox);
    const audio=sandbox.gameAudio;
    audio.init();
    events.pointerdown();
    audio.play('death');
    assert.equal(sources.filter(src=>src.buffer).length,1);
    assert.equal(sources[0].buffer.getChannelData(0).length,35200);
    for(const src of sources.splice(0)) src.onended();
    audio.projectile({projectileFx:'orb',projectileSound:'none'});
    assert.equal(sources.length,0);
    audio.projectile({projectileFx:'orb',damageType:'physical'});
    assert.ok(sources.length>0);
    for(const src of sources.splice(0)) src.onended();
    for(const key of Object.keys({...names.missileNames,...names.impactNames})){
        audio.spell(key);
        assert.equal(sources.length>0,key!=='none',key);
        for(const src of sources.splice(0)) src.onended();
    }
    audio.castSound('fire',undefined,undefined,1,0);
    audio.spell('tide',undefined,undefined,.5,0);
    audio.projectile({projectileFx:'orb',projectileSoundVolume:0});
    audio.charge('muted','arcane',.4,0,0,true,0);
    audio.castSound('none');
    assert.equal(sources.length,0);
    audio.castSound('tide');
    assert.ok(sources.length && sources.every(src=>Math.abs(src.stopAt-1.21)<.001));
    for(const src of sources.splice(0)) src.onended();
    for(const [style,seconds] of [['fire',.1],['bolt',.8],['orb',3.5]]){
        audio.castSound(style,undefined,undefined,seconds);
        assert.ok(sources.length && sources.every(src=>Math.abs(src.stopAt-seconds-.01)<.001));
        for(const src of sources.splice(0)) src.onended();
    }
    audioTime=1;
    for(const [style,seconds] of [['acid',.1],['wardMagic',2.3],['vortex',5]]){
        audio.spell(style,undefined,undefined,seconds);
        assert.ok(Math.abs(Math.max(...sources.map(src=>src.stopAt))-audioTime-seconds-.01)<.001);
        for(const src of sources.splice(0)) src.onended();
    }
    audio.projectile({projectileSound:'arrow',projectileSoundSeconds:1.7});
    assert.ok(Math.abs(Math.max(...sources.map(src=>src.stopAt))-audioTime-1.71)<.001);
    for(const src of sources.splice(0)) src.onended();
    peaks.length=0;
    audio.spell('wardPhysical',undefined,undefined,0,25);
    assert.ok(peaks.includes(.22*.25));
    for(const src of sources.splice(0)) src.onended();
    audio.charge('finished','arcane',.5,0,0,true);
    audio.stopCharge('finished',true);
    assert.ok(sources.splice(0).every(src=>src.stopAt===audioTime+1.2));
    for(const key of Object.keys({...names.chargeNames,vortex:true})){
        audio.charge('caster',key,.1,0,0,true);
        audio.charge('caster',key,.2,0,0,true);
        assert.equal(sources.length,key==='none'?0:2,key);
        audio.stopCharge('caster');
        assert.ok(sources.splice(0).every(src=>src.stopped),key);
    }
});

test('Los neones no amplían la visión y curan sin acumularse ni actuar detrás de muros',()=>{
    const me={x:0,z:0};
    const devices=['faro','tubo','aurora'].map(code=>({...Astra.catalog['astra-'+code],location:{type:'world',x:2,z:0}}));
    const aura=()=>Astra.auraAt(me,devices,()=>true,100);
    assert.deepEqual(aura(),{vision:0,heal:3});
    assert.deepEqual(Astra.auraAt(me,devices,()=>false,100),{vision:0,heal:0});
    devices[0].location.picking=true;
    devices[1].location.readyAt=200;
    assert.deepEqual(aura(),{vision:0,heal:2});
    me.x=10;
    assert.deepEqual(aura(),{vision:0,heal:0});
});

test('El faro extiende la visión y al retirarlo vuelve la niebla',()=>{
    const canvas={fillRect(){},beginPath(){},lineTo(){},closePath(){},fill(){},drawImage(){}};
    const ctx=vm.createContext({CELL_SIZE:2,sightBoxes:[],tileKey:()=>0,floorTiles:{0:true},
        performance:{now:()=>100},document:{createElement:()=>({getContext:()=>canvas})},
        THREE:{CanvasTexture:class{},Color:class{},Vector2:class{set(){}}}});
    const view=vm.runInContext(read('vision.js')+'\ncreateDungeonSight(16)',ctx);
    const me={x:1,z:1},target={x:21,z:1};
    for(const bonus of [0,6,0]){
        view.setBonus(bonus);
        view.update(me);
        assert.equal(view.visible(target),bonus===6);
    }
});

test('El tubo médico respeta el máximo, el intervalo y la muerte',async()=>{
    let now=1000,hp=96;
    const ctx=vm.createContext({Astra,applyPassives:()=>({}),myId:'p',serverNow:()=>now,sight:{visible:()=>true,setBonus(){}},
        auraDevices:[{...Astra.catalog['astra-tubo'],location:{type:'world',x:0,z:0}}],
        db:{ref:path=>({transaction:async fn=>{hp=fn(hp)??hp}})}});
    vm.runInContext(game.slice(game.indexOf('let nextAuraCheck='),game.indexOf('function connectEffects()')),ctx);
    const tick=()=>ctx.updateDecorAuras({x:0,z:0,health:hp,maxHealth:100});
    tick();assert.equal(hp,99);
    await new Promise(resolve=>setImmediate(resolve));
    now+=500;tick();assert.equal(hp,99);
    now+=500;tick();assert.equal(hp,100);
    hp=0;now+=1000;tick();assert.equal(hp,0);
});

test('La mochila avisa una vez por entrada real, sin repetir por mover, dividir o volver a dibujar',()=>{
    let now=100, shown=[];
    const panel={hidden:true},zone={children:[]};
    const ctx=vm.createContext({myId:'p',performance:{now:()=>now},document:{
        getElementById:id=>id==='bag-panel'?panel:zone
    }});
    vm.runInContext(game.slice(game.indexOf('let bagSnapshot=null;'),game.indexOf("document.addEventListener('visibilitychange',()=>{if(!document.hidden) showBagReceipts();")),ctx);
    const item=(id,defId,stackCount=1)=>({id,defId,stackCount});
    const cell=bagId=>({dataset:{bagId},animate(){const anim={id:bagId};shown.push(anim);return anim}});
    const gear=item('helmet','hat'),ore=item('stack','ore',5);
    ctx.trackBagReceipts([gear,ore]);
    ctx.trackBagReceipts([ore,gear]);
    ctx.trackBagReceipts([item('stack','ore',3),item('split','ore',2),gear]);
    assert.equal(vm.runInContext('bagReceipts.size',ctx),0);
    ctx.trackBagReceipts([item('stack','ore',4),item('split','ore',2),gear]);
    zone.children=[cell('helmet'),cell('stack')];
    ctx.showBagReceipts();
    assert.equal(shown.length,0);
    panel.hidden=false;
    ctx.showBagReceipts();
    assert.deepEqual(shown.map(a=>a.id),['stack']);
    now+=420;
    zone.children.reverse();
    ctx.showBagReceipts();
    assert.equal(shown[1].currentTime,420);
    shown[1].onfinish();
    ctx.showBagReceipts();
    assert.equal(shown.length,2);
    ctx.trackBagReceipts([gear]);
    ctx.trackBagReceipts([gear,item('new','hat')]);
    ctx.trackBagReceipts([gear]);
    assert.equal(vm.runInContext('bagReceipts.size',ctx),0);
});

test('La vista diagonal conserva la distancia y el desplazamiento libre sigue los ejes de pantalla',()=>{
    const ctx=vm.createContext({frameDelta:.04,mouseNdc:{x:1,y:0},window:{innerWidth:900,innerHeight:500},
        camera:{position:{add(){}},lookAt(){}},freeLookTarget:{add(v){this.delta=v}},
        THREE:{Vector3:class{constructor(x,y,z){this.x=x;this.z=z}multiplyScalar(n){this.x*=n;this.z*=n;return this}}}});
    vm.runInContext(game.match(/const CAMERA_DIAGONAL = [^;]+;/)[0]+game.slice(game.indexOf('function updateFreeCamera('),game.indexOf('function updateRemotePlayers(')),ctx);
    const offset=vm.runInContext('CAMERA_DIAGONAL',ctx);
    assert.ok(Math.abs(Math.hypot(offset,offset)-28)<1e-6);
    ctx.updateFreeCamera();
    const {x,z}=ctx.freeLookTarget.delta;
    assert.ok(x>0 && Math.abs(x+z)<1e-6);
});

test('Las últimas casillas de mochila y caja aceptan objetos y pilas sin solaparlos',()=>{
    const writes=[],messages=[];
    const bag=(id,slot,stackCount=1)=>({id,instId:id,defId:id,ownerId:'p',slot,stackCount,stackable:stackCount>1,location:{type:'inventory'}});
    const ctx=vm.createContext({myId:'p',selectedWorldItemId:'box',CONSUMABLE_SLOTS:4,ZONE_SLOT_COUNT:24,bagCapacity:()=>32,
        items:{a:bag('a',0,5),b:bag('b',31),box:{id:'box',ownerId:'p',containerSlots:32,slot:-1,location:{type:'world'}}},
        db:{ref:()=>({push:()=>({key:'split'}),update:patch=>writes.push(patch)})},showToast:m=>messages.push(m)});
    vm.runInContext(game.slice(game.indexOf('function stackQuantity('),game.indexOf('function makeSlot('))+
        game.slice(game.indexOf('const SLOT_HARD_MAX'),game.indexOf('function copyShopItemToZone(')),ctx);
    ctx.assignItemSlot('a','bag',31);
    assert.equal(writes[0]['instances/items/a/slot'],31);
    assert.equal(writes[0]['instances/items/b/slot'],0);
    ctx.assignItemSlot('a','bag',32);
    assert.equal(writes.length,1);
    ctx.prompt=()=> '2';
    ctx.handlePartialStackDrop(ctx.items.a,'bag',31,{from:'bag',split:true});
    assert.equal(writes[1]['instances/items/split'].slot,31);
    assert.equal(writes[1]['instances/items/b/slot'],1);
    assert.equal(writes[1]['instances/items/a/stackCount'],3);
    const loc={type:'container',containerId:'box'};
    ctx.items.a.location=loc;
    ctx.items.b.location=loc;
    ctx.splitStackInPlace(ctx.items.a,1,'container');
    assert.equal(writes[2]['instances/items/split'].slot,1);
    for(let i=1;i<31;i++)ctx.items[i]={...bag('item'+i,i),location:loc};
    assert.equal(ctx.splitStackInPlace(ctx.items.a,1,'container'),false);
    assert.equal(writes.length,3);
    assert.match(messages.at(-1),/lleno/);
});

test('Círculos y golpes con radio aplican un tercio con bonos y crítico antes de la defensa',()=>{
    const hits=[];
    const ctx=vm.createContext({Dungeon:rules,myId:'p',items:{},sight:null,serverNow:()=>1000,
        enemies:{a:{id:'a',x:0,z:0,health:100},b:{id:'b',x:1,z:0,health:100}},
        computeStatsFor:()=>({physicalDamage:30,magicDamage:60,critChance:100,critDamage:30}),
        players:{},getDefenseFor:id=>id==='a'?5:10,damageEnemyById:(id,n)=>hits.push([id,n])});
    vm.runInContext(game.slice(game.indexOf('function rollPlayerDamage('),game.indexOf('function publishStatusText('))+
        game.slice(game.indexOf('function applySkillHit('),game.indexOf('function updateProjectiles(')),ctx);
    const shot={targetType:'enemy',targetId:'a',damage:90};
    ctx.applySkillHit(shot);
    ctx.applySkillHit({...shot,skillRadius:3});
    ctx.applySkillHit({...shot,targetMode:'circle',skillRadius:0,damageType:'magic'});
    assert.deepEqual(hits,[['a',145],['a',45],['b',40],['a',55]]);
});

test('El atajo conserva la cápsula con energía llena y recarga solo al personaje', () => {
    const state={character:{value:100,max:100,regen:1,at:1000},rooms:{}};
    const cap={id:'cap',defId:'astra-energia-1',ownerId:'p',slot:0,stackCount:2,restoreEnergy:30};
    const writes=[];
    const sandbox={state,myId:'p',activeDungeonId:'home',serverNow:()=>1000,
        players:{p:{health:100,level:1}},items:{cap},getZoneItems:()=>[cap],showToast(){},
        commitInventory:patch=>writes.push(patch),actionLocked:true};
    vm.runInNewContext(['inventory.js','energy.js','production.js'].map(readFile=>read(readFile)).join('\n')+
        "\npowerOwner='p';powerState=state;consumableBar={0:{defId:'astra-energia-1',key:'q'}};",sandbox);
    sandbox.useConsumableSlot(0);
    assert.equal(writes.length,0);
    state.character.value=95;
    sandbox.useConsumableSlot(0);
    assert.equal(writes.length,1);
    assert.equal(writes[0]['playerInventoryState/p/energy/character'].value,100);
    assert.equal(writes[0]['instances/items/cap/stackCount'],1);
    assert.equal(writes[0]['playerInventoryState/p/capsuleReady/energy'],31000);
});

function npcArena(){
    const floorTiles={};
    for(let x=-5;x<=5;x++) for(let z=-5;z<=5;z++) floorTiles[x+'_'+z]=true;
    const ctx=vm.createContext({floorTiles,CELL_SIZE:2,tileKey:(x,z)=>x+'_'+z,npcPathCache:{}});
    vm.runInContext(read('vision.js')+'\nvar obstacleGrid=createObstacleGrid(),coverGrid=obstacleGrid;\n'+
        game.slice(game.indexOf('function hasFloorAt('),game.indexOf('function placementCells('))+
        game.slice(game.indexOf('function blockedByHitbox('),game.indexOf('function setMoveTarget(')),ctx);
    return ctx;
}

test('Los muros bajos, finos y las esquinas de losetas bloquean el ataque en ambos sentidos',()=>{
    const ctx=npcArena(),a={x:-2,z:1,y:10},b={x:3,z:1,y:10};
    assert.equal(ctx.npcLineBlocked(a,b),false);
    ctx.coverGrid.add({left:.12,right:.13,top:0,bottom:2});
    assert.ok(ctx.npcLineBlocked(a,b) && ctx.npcLineBlocked(b,a));
    assert.equal(ctx.npcLineBlocked({x:-2,z:3},{x:3,z:3}),false);
    delete ctx.floorTiles['0_1'];
    assert.ok(ctx.npcLineBlocked({x:-2,z:3},{x:3,z:3}));
    assert.ok(ctx.npcLineBlocked({x:-1,z:3},{x:1,z:5}));
});

test('El tirador rodea el obstáculo antes de lanzar un proyectil',()=>{
    const ctx=npcArena();
    const enemy={id:'e',defId:'n',x:-3,z:1,health:100,spawnItemId:'spawn'};
    const player={id:'p',x:3,z:1,mesh:{},health:100};
    const shots=[];
    Object.assign(ctx,{gameReady:true,myId:'p',players:{p:player},enemies:{e:enemy},items:{},
        Dungeon:{host:()=> 'p',highestThreat:()=>null},npcDefs:{n:{shooter:true,damage:15}},
        tickLoot(){},npcLastDamageCleanup:Date.now(),npcChaseSince:{},npcLastHitAt:{},npcLastAttack:{},
        npcVisionRadius:()=>15,npcOuterVisionRadius:()=>30,getEnemySpeedFactor:()=>1,terrainHeightAt:()=>0,
        serverNow:Date.now,beginMechanic(){assert.ok(!ctx.npcLineBlocked(enemy,player));return false},
        db:{ref:path=>({push:()=>({key:'shot'}),set:s=>shots.push(s),update:u=>Object.assign(enemy,u)})}});
    vm.runInContext(game.slice(game.indexOf('function separateNpc('),game.indexOf('function npcNextStep('))+
        game.slice(game.indexOf('function npcTick('),game.indexOf('function connectNPCs(')),ctx);
    ctx.coverGrid.add({left:-.5,right:.5,top:-2,bottom:4});
    for(let i=0;i<40 && !shots.length;i++){
        const previous={...enemy};
        ctx.npcTick();
        assert.ok(!ctx.npcLineBlocked(previous,enemy,.9));
        if(!i) assert.equal(shots.length,0);
    }
    assert.equal(shots.length,1);
    assert.ok(!ctx.npcLineBlocked(enemy,player));
});

test('Un proyectil enemigo se detiene al encontrar cobertura incluso en el último paso',()=>{
    const ctx=npcArena();
    ctx.coverGrid.add({left:1.8,right:1.81,top:0,bottom:2});
    const projectiles=[{skillId:'enemy',targetId:'p',damageOwner:'p',speed:8,mesh:{position:{x:1,z:1}}}];
    let removed=false;
    Object.assign(ctx,{projectiles,players:{p:{x:2,z:1}},myId:'p',frameDelta:.1,
        THREE:{Vector3:class {sub(){return this} length(){return 1}}},
        applySkillHit(){assert.fail('Daño a través del muro')},
        db:{ref:()=>({remove(){removed=true}})},removeProjectileMesh(id,blocked){assert.ok(blocked);projectiles.pop()}});
    vm.runInContext(game.slice(game.indexOf('function updateProjectiles('),game.indexOf('function updateEntryZoom(')),ctx);
    ctx.updateProjectiles();
    assert.ok(removed && !projectiles.length);
});

test('Cubrirse durante una canalización enemiga evita el daño y los estados al finalizar',async()=>{
    const ctx=npcArena();
    const cast={start:1,end:10,x:0,z:0,shape:'circle',radius:4,damage:20,stunSeconds:1};
    const enemy={id:'e',health:100,cast};
    Object.assign(ctx,{Dungeon:rules,players:{p:{id:'p',x:2,z:0,health:100}},
        db:{ref(path){
            assert.equal(path,'enemies/e');
            return {transaction:async fn=>({committed:!!fn(enemy)})};
        }}});
    vm.runInContext(read('combat.js'),ctx);
    assert.ok(rules.inCast(cast,ctx.players.p));
    ctx.coverGrid.add({left:1,right:1.05,top:-1,bottom:1});
    await ctx.resolveMechanic(enemy,10);
});

test('La impresora señala el resultado listo solo hasta retirarlo',()=>{
    const instances={piece:{id:'piece',location:{type:'container',containerId:'desk',pending:true,
        work:{kind:'craft',start:1,end:100,recipeId:'part'}}}};
    const ctx=vm.createContext({instances,myId:'p',craftJob:null,recycleJob:null});
    vm.runInContext(read('production.js'),ctx);
    ctx.restoreStationJobs(99);
    assert.equal(ctx.stationOutputReady('desk',99),false);
    ctx.restoreStationJobs(100);
    assert.equal(ctx.stationOutputReady('desk',100),true);
    assert.equal(ctx.stationOutputReady('other',100),false);
    delete instances.piece;
    ctx.restoreStationJobs(101);
    assert.equal(ctx.stationOutputReady('desk',101),false);
});

test('Sacar un hechizo de rol respeta el candado y conserva los otros atajos',async()=>{
    const id='spell_p_ice',spell={id,instId:id,ownerId:'p',kind:'skill',skillRole:'caster',defId:'ice'};
    const other={itemId:'spell_p_fire',key:'f'};
    const slots=[{itemId:id,key:'q'},other];
    let patch;
    const ctx=vm.createContext({myId:'p',actionLocked:true,bindingSlot:null,items:{[id]:spell},
        instances:{[id]:spell},actionBarSlots:()=>slots.slice(),db:{ref:()=>({update:async u=>{patch=u}})}});
    vm.runInContext(read('inventory.js')+'\n'+game.slice(game.indexOf('function releaseActionSpell('),game.indexOf('function removeFromActionBar(')),ctx);
    await ctx.releaseActionSpell(id);
    assert.equal(patch,undefined);
    ctx.actionLocked=false;
    await ctx.releaseActionSpell(id);
    assert.deepEqual(patch['players/p/actionBar'],[null,other]);
    assert.equal(patch['instances/items/'+id],null);
    assert.equal(patch['playerInventoryState/p/actionBar'].slots[1].key,'f');
    assert.ok(!('defs/items/ice' in patch));
});

test('Cinco premios simultáneos se guardan sin pisar slots ni duplicar entregas',async()=>{
    const patches=[],drops={};
    for(let i=0;i<5;i++)drops[i]={result:{winner:'p'},defId:i<3?'metal':'armor'};
    const ctx=vm.createContext({myId:'p',walletOwner:'p',tradingNow:false,wallet:{credits:50,revision:1},drops,
        universalBag:{a:{slot:0}},instances:{},defs:{metal:{stackable:true},armor:{}},
        pendingShopItems:new Set(),getZoneItems:()=>[],bagCapacity:()=>4,spawnPickupReceived(){},
        db:{ref:()=>({update:async data=>patches.push(data)})}});
    vm.runInContext(read('combat.js')+';lootDrops=drops;',ctx);
    await Promise.all([ctx.deliverLoot(),ctx.deliverLoot()]);
    assert.equal(patches.length,1);
    const updates=patches[0];
    assert.equal(Object.keys(updates).filter(k=>k.endsWith('/delivered')).length,5);
    const outputs=Object.entries(updates).filter(([k])=>k.startsWith('instances/items/')).map(([,v])=>v);
    assert.equal(outputs.reduce((n,item)=>n+item.stackCount,0),5);
    assert.deepEqual(outputs.map(item=>item.slot),[1,2,3]);
});

test('Al reaparecer la protección evita daño y un aturdimiento cancela el casteo en curso',()=>{
    const enemy={id:'e',cast:{start:123}};
    const ctx=vm.createContext({myId:'p',players:{},enemies:{e:enemy},items:{},serverNow:()=>1000,
        effects:{},rollPlayerDamage:()=>({amount:0}),publishStatusText(){},
        db:{ref:path=>({set(){},transaction(fn){assert.equal(path,'enemies/e/cast');enemy.cast=fn(enemy.cast)}})}});
    vm.runInContext(read('combat.js')+'\n'+game.slice(game.indexOf('function applySkillHit('),game.indexOf('function updateProjectiles(')),ctx);
    const p={health:100,protectedUntil:5000};
    assert.equal(ctx.shieldChange(p,4000,500).health,100);
    assert.equal(ctx.shieldChange(p,5000,20).health,80);
    ctx.applySkillHit({targetId:'e',targetType:'enemy',id:'charge',stun:1000});
    assert.equal(enemy.cast,null);
    assert.equal(Object.values(ctx.effects)[0].expiresAt,2000);
});

test('La puerta bloquea la ruta y los disparos del NPC sin retirar el suelo del jugador',()=>{
    const ctx=npcArena();
    ctx.floorTiles={'0_0':'t:losa','1_0':'t:puerta','2_0':'t:losa'};
    const start={x:1,z:1,id:'e'},target={x:5,z:1};
    assert.ok(ctx.hasFloorAt(3,1));
    assert.ok(ctx.npcLineBlocked(start,target));
    assert.equal(ctx.npcPath(start,target,.9),null);
    assert.equal(ctx.npcNextStep(start,5,1,6,.9).x,1);
});

test('Pasivas de personaje con máximo de tres y umbrales de combate, recursos y aliados',()=>{
    const p={id:'p',role:'tanque',x:0,z:0,health:20,maxHealth:100,level:5,energy:28,maxEnergy:100,
        activePassives:{a:true,b:true,c:true,d:true},combatUntil:10};
    const list=['a','b','c','d'].map(id=>({id,kind:'skill',passive:true,skillRole:'tanque',published:true,
        unlockLevel:1,passiveStat:'healthRegen',passiveValue:2,passiveCondition:'wounded'}));
    assert.equal(rules.passives({},p,list).healthRegen,6);
    assert.equal(rules.passives({}, {...p,health:90},list).healthRegen,undefined);
    for(const [passiveCondition,expected] of [['peace',false],['combat',true],['ally',true],['exhausted',true]])
        assert.equal(rules.passiveReady({passiveCondition},p,{q:{id:'q',x:7,z:0,health:1}},9),expected);
});

test('El cubículo nuevo tiene un pasillo libre, cuatro recolectores, impresora y salida al desierto',()=>{
    const seed=Astra.starterMachines('p');
    const room=rules.newShelter(seed),tiles=room.world.tiles;
    assert.equal(Object.keys(tiles).length,49);
    assert.equal(new Set(Object.values(tiles)).size,5);
    assert.equal(room.instances.items,seed);
    const machines=Object.values(seed);
    assert.equal(machines.length,6);
    assert.equal(machines.filter(m=>Astra.catalog[m.defId].decorative).length,0);
    const occupied=new Set();
    assert.ok(Astra.catalog[machines[0].defId].craftStation);
    assert.deepEqual(new Set(machines.filter(m=>m.location.idle).map(m=>Astra.catalog[m.defId].collectInto)),new Set(Astra.harvests));
    for(const m of machines){
        const {x,z}=m.location,key=Math.floor(x/2)+'_'+Math.floor(z/2);
        assert.ok(!occupied.has(key));
        occupied.add(key);
        if(Astra.catalog[m.defId].utility==='airlock'){
            assert.equal(key,'0_4');
            assert.ok(!tiles[key] && !tiles['0_5']);
        }else assert.ok(tiles[key]);
        assert.ok(m.permanent && m.ownerId==='p' && m.location.type==='world' && !m.equipped);
        assert.equal(seed[m.id],m);
        assert.ok(!Astra.starterMachines('q')[m.id]);
    }
    for(let z=-2;z<=3;z++) assert.ok(tiles['0_'+z] && !occupied.has('0_'+z));
});

test('Solo inicia para el personaje nuevo. Al saltar queda Iria y se puede repetir su explicación',()=>{
    const saved=new Map(),buttons=Array.from({length:9},()=>({style:{},dataset:{}}));
    const help={},speech={dataset:{}},guideNext={},bubble=buttons[1];
    bubble.querySelector=selector=>selector==='button'?help:selector==='.guide-next'?guideNext:speech;
    bubble.classList={toggle(){}};
    const panel={querySelectorAll:()=>buttons.slice(1),style:{removeProperty(){},setProperty(){}}};
    let opened=0;
    const ctx=vm.createContext({
        localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)},
        Dungeon:rules,myId:'p',myName:'Paz',activeDungeonId:'home_p',players:{p:{}},items:{},
        matchMedia:()=>({matches:false}),window:{addEventListener(){},removeEventListener(){}},
        document:{createElement:()=>panel,body:{append(){opened++},classList:{add(){},remove(){}}}},
        armorDesignById:id=>({id,parts:{torso:true}}),loadModelTemplate:()=>new Promise(()=>{}),
        loadArmorPiece:()=>new Promise(()=>{}),setTimeout(){}
    });
    const shots=[];
    ctx.shots=shots;
    ctx.Expedition={crossing:1400};
    const arrival=vm.runInContext(read('arrival.js').replace('return {register,start,render','return {runningFace,showEnergyLesson,farewell:()=>explain(guide.length-1),register,start,render').replace('film={loading:true};','film={draw:(...args)=>shots.push(args)};')+';Arrival',ctx);
    arrival.start('p');
    arrival.register('q');
    arrival.start('q');
    assert.equal(opened,0);
    arrival.register('p');
    arrival.start('p');
    assert.equal(opened,1);
    assert.match(buttons[2].textContent,/5530/);
    const next=buttons[8];
    assert.deepEqual([0,1.7,3.1,4.5,5.8,6.5].map(arrival.runningFace),[-1,0,1,2,-1,-1]);
    arrival.render(.2);
    assert.equal(buttons[4].textContent,'');
    assert.equal(shots.at(-1)[3],true);
    assert.equal(next.disabled,true);
    arrival.render(6.3);
    assert.equal(shots.at(-1)[3],false);
    assert.equal(next.disabled,false);
    arrival.render(.2);
    assert.equal(buttons[4].textContent,'Antes');
    arrival.render(60);
    arrival.render(1);
    assert.ok(shots.at(-1)[1]>60);
    assert.equal(shots.at(-1)[0],0);
    next.onclick();
    arrival.render(60);
    assert.equal(shots.at(-1)[0],1);
    next.onclick();
    assert.equal(next.hidden,true);
    for(const [seconds,shot] of [[.5,1],[1,2],[3,3]]){
        arrival.render(seconds);
        assert.equal(shots.at(-1)[0],shot);
        assert.equal(shots.at(-1)[3],true);
    }
    arrival.render(3);
    arrival.render(60);
    assert.match(buttons[4].textContent,/Aire limpio/);
    assert.equal(shots.at(-1)[3],false);
    for(let i=3;i<9;i++) next.onclick();
    assert.equal(buttons[3].textContent,'Iria');
    arrival.render(60);
    assert.match(buttons[4].textContent,/Paz/);
    buttons[5].onclick();
    assert.match(speech.dataset.line,/condensador/);
    assert.equal(guideNext.hidden,true);
    arrival.powerLost('p','other');
    assert.equal(saved.has('arrival:p:energy'),false);
    arrival.powerLost('p',rules.lobby('p'));
    assert.equal(saved.get('arrival:p:energy'),'pending');
    arrival.showEnergyLesson();
    assert.match(speech.dataset.line,/energía/);
    assert.equal(guideNext.textContent,'Entendido');
    guideNext.onclick();
    assert.match(speech.dataset.line,/condensador/);
    assert.equal(guideNext.hidden,true);
    arrival.powerLost('p',rules.lobby('p'));
    assert.equal(saved.get('arrival:p:energy'),'seen');
    assert.equal(arrival.guided(),true);
    arrival.farewell();
    const farewell=speech.dataset.line;
    help.onclick();
    bubble.onclick({target:bubble});
    assert.equal(speech.dataset.line,farewell);
    assert.equal(saved.get('arrival:p'),'guide:13');
    assert.match(speech.dataset.line,/Nos vemos pronto/);
    assert.equal(guideNext.textContent,'Terminar');
    assert.equal(guideNext.hidden,false);
    guideNext.onclick();
    assert.equal(arrival.guided(),false);
    assert.equal(saved.get('arrival:p'),'done');
    assert.equal(bubble.hidden,true);
    arrival.start('p');
    assert.equal(opened,1);
    assert.equal(saved.get('arrival:q'),'story');
});

test('Pantalla: los valores iniciales respetan las preferencias guardadas',()=>{
    const html=read('index.html');
    const src=html.slice(html.indexOf('const VISUAL_SETTINGS_DEFAULTS'),html.indexOf('function updateHelmetLight'));
    const settings=values=>vm.runInNewContext(src+
        '[visualSettings.fps,visualSettings.antialias,visualSettings.shadowQuality,visualSettings.renderScale,visualSettings.ambient,visualSettings.machineLight]',
        {localStorage:{getItem:key=>JSON.stringify(values[key])}});
    assert.deepEqual(Array.from(settings({})),[true,true,'high',120,100,100]);
    assert.deepEqual(Array.from(settings({reset_color_filter:{enabled:true},reset_visual_quality:{
        fps:false,antialias:false,shadowQuality:'low',renderScale:80,ambient:75,machineLight:0
    }})),[false,false,'low',80,75,0]);
});

test('Al terminar la guía se conservan dos unidades y la mitad de la tercera',()=>{
    const now=100000,loc={type:'world',operator:'p',guidedGrowth:true,unitMs:10000,startAt:75000,stockAt:75000,readyAt:125000};
    const pool={jobs:{grow_water:loc.readyAt}};
    const src=read('production.js');
    const ctx=vm.createContext({myId:'p',activeDungeonId:'home',items:{water:{id:'water',location:loc}},legacyPowerRoom:'home',
        tradingNow:false,savingOutage:false,powerOwner:'p',powerState:{rooms:{home:pool}},
        checkRoomPower:()=>false,Energy:{advance:state=>state},growthInterval:()=>60000,
        scheduleRenderUI(){},commitInventory(updates){
            for(const [path,value] of Object.entries(updates)){
                if(path.startsWith('instances/')) loc[path.split('/').at(-1)]=value;
            }
        }});
    vm.runInContext(src.slice(src.indexOf('function scaleGrowth('),src.indexOf('function guidedGrowth(')),ctx);
    ctx.finishGuidedGrowth(now);
    const Astra=require('./astra.js');
    assert.equal(loc.guidedGrowth,null);
    assert.equal(Astra.stock(loc,now),2);
    assert.equal(Astra.stock(loc,now+29999),2);
    assert.equal(Astra.stock(loc,now+30000),3);
    assert.equal(pool.jobs.grow_water,now+150000);
});

test('El prólogo encuentra la escotilla instalada aunque la definición aparezca primero',()=>{
    const items={...Astra.catalog};
    const worldItemMeshes={};
    for(const m of Object.values(Astra.starterMachines('p'))){
        items[m.id]={...Astra.catalog[m.defId],...m};
        worldItemMeshes[m.id]={};
    }
    const ctx={items,worldItemMeshes,Dungeon:rules,gameReady:true,myId:'p',activeDungeonId:'home_p',
        Expedition:{active:false},isStartScreenOpen:()=>false};
    const arrival=vm.runInNewContext(read('arrival.js')+';Arrival',ctx);
    assert.equal(arrival.canReplay(),true);
    const gate=Object.values(items).find(m=>m.utility==='airlock' && m.location);
    gate.ownerId='q';
    assert.equal(arrival.canReplay(),false);
    gate.ownerId='p';
    delete worldItemMeshes[gate.id];
    assert.equal(arrival.canReplay(),false);
});

test('La patrulla entra una sola vez en grupo por las dos puertas y termina adentro',()=>{
    const ctx=vm.createContext({worldItemMeshes:{},MOVE_TUNE:{moveBase:.12},desertHeight:()=>0,updatePlayerAnimation(actor){actor.frames++;}});
    vm.runInContext(game.slice(game.indexOf('function movementSpeedFromBonus('),game.indexOf('function getMoveSpeedFor(')),ctx);
    vm.runInContext(read('expedition.js'),ctx);
    const src=read('arrival.js');
    const move=vm.runInContext(src.replace(/return \{register,start,render.*$/m,'return positionParty;')+';Arrival',ctx);
    const hatch={id:'door',returning:true,entered:0,until:ctx.Expedition.crossing+400,
        from:{x:1,z:11},out:{x:1,z:9},home:{x:1,z:7}};
    const party=Array.from({length:3},()=>({mesh:{rotation:{},position:{set(){}}},frames:0,z:50}));
    const entries=[],exits=[];
    for(let i=0;i<10;i++) for(let frame=0;frame<=240;frame++){
        const before=party.map(p=>p.z);
        move(party,hatch,i,frame/240,1/60);
        if(i===0 && frame>0){
            assert.equal(new Set(party.map(actor=>actor.x)).size,3);
            assert.equal(new Set(party.map(actor=>actor.runPhase)).size,3);
            const speeds=party.map((actor,j)=>(actor.z-before[j])*240);
            assert.ok(speeds.every(speed=>Math.abs(speed-3.6)<.3));
            assert.ok(Math.max(...speeds)-Math.min(...speeds)>.01);
        }
        party.forEach(({z},j)=>{
            if(before[j]>=10 && z<10) entries.push(j);
            if(before[j]>=8 && z<8) exits.push(j);
            if(i>=1 && i<=3) assert.ok(z<=before[j]+1e-6);
            if(i>=4) assert.ok(z<7);
        });
        if(i===2) assert.equal(new Set(party.map(p=>p.z)).size,1);
    }
    assert.deepEqual(entries,[0,1,2]);
    assert.deepEqual(exits,[0,1,2]);
    assert.ok(party.every(p=>p.frames===2410));
    assert.equal(ctx.Expedition.active,false);
});

test('Iria reconoce el Catalizador terminado o retirado, no otro trabajo ni una impresión en curso',()=>{
    const ctx={Astra:require('./astra.js'),myId:'p',instances:{},serverNow:()=>100};
    const done=vm.runInNewContext(read('arrival.js').replace('return {register,start,render','return {craftFinished,register,start,render')+';Arrival.craftFinished',ctx);
    const work={end:101};
    ctx.instances.a={ownerId:'p',defId:'astra-red-catalizador',location:{containerId:'printer',craftDest:'bag',work}};
    assert.equal(done(),false);
    work.end=99;
    assert.equal(done(),true);
    ctx.instances.a.location={type:'inventory'};
    assert.equal(done(),true);
    ctx.instances.a.defId='astra-filtro';
    assert.equal(done(),false);
});

test('Un clic en una máquina distante muestra el aviso rojo sin abrir sus controles',()=>{
    const events=[],Astra=require('./astra.js');
    const ctx=vm.createContext({Astra,CELL_SIZE:2,myId:'p',players:{p:{health:100,x:1,z:1}},items:{},
        worldPlacement:null,sight:null,worldItemMeshes:{m:{}},enemyUnderPointer:()=>null,worldItemRootOf:()=>'m',
        renderer:{domElement:{getBoundingClientRect:()=>({left:0,top:0,width:100,height:100})}},
        THREE:{Vector2:class{}},camera:{},raycaster:{setFromCamera(){},intersectObjects:()=>[{object:{}}]},
        showToast:(msg,type)=>events.push([msg,type]),Expedition:{click:()=>false,interact(){events.push('interact');return true;}}});
    const production=read('production.js');
    vm.runInContext(production.slice(production.indexOf('function atMachine('),production.indexOf('function controllerUpgradeLabel('))+
        game.slice(game.indexOf('function onCanvasClick('),game.indexOf('function playerAtPointer(')),ctx);
    for(const kind of [{renewable:true},{craftStation:true},{recycler:true},{battery:true},{utility:'airlock'}]){
        ctx.items.m={...kind,location:{type:'world',x:5,z:1}};
        ctx.onCanvasClick({clientX:50,clientY:50});
        assert.deepEqual(events.pop(),['Tienes que acercarte más.','error']);
        ctx.items.m.location.x=3;
        ctx.onCanvasClick({clientX:50,clientY:50});
        assert.equal(events.pop(),'interact');
    }
    assert.equal(events.length,0);
});

test('Iria sigue la recolección minimizada y espera una unidad de agua y dos de aloe',()=>{
    const Astra=require('./astra.js'),bag=new Map(),saved=new Map(),els={};
    const classes=()=>({values:new Set(),toggle(k,v){if(v)this.values.add(k);else this.values.delete(k);},
        add(k){this.values.add(k);},remove(k){this.values.delete(k);}});
    const el=id=>els[id]??={classList:classes(),hidden:true,style:{},dataset:{},offsetWidth:100};
    const bubble=el('bubble'),speech=el('speech'),button=el('next');
    bubble.querySelector=query=>query==='button'?el('help'):query==='.guide-next'?button:speech;
    const water={id:'w',defId:'astra-mod-agua',ownerId:'p',collectInto:'astra-agua',location:{type:'world',idle:true}};
    const aloe={id:'a',defId:'astra-mod-brote',ownerId:'p',collectInto:'astra-brote',location:{type:'world',idle:true}};
    const printer={id:'p1',defId:'astra-mod-forja',ownerId:'p',location:{type:'world'}};
    const panel={style:{removeProperty(){}},querySelectorAll:()=>[bubble,...Array.from({length:7},(_,i)=>el(i))]};
    let now=100;
    const ctx={myId:'p',Astra,Dungeon:rules,activeDungeonId:'home_p',items:{water,aloe,printer},instances:{},
        worldItemMeshes:{},document:{getElementById:el,createElement:()=>panel,body:{append(){},classList:classes()}},
        localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},matchMedia:()=>({matches:false}),
        window:{removeEventListener(){}},craftBagCounts:()=>bag,serverNow:()=>now,
        armorDesignById:()=>({parts:{torso:true}}),loadArmorPiece:()=>new Promise(()=>{}),
        setWindowVisible(id,v){el(id).hidden=!v;},syncMenuButtons(){}};
    saved.set('arrival:p','guide:0');
    const api=vm.runInNewContext(read('arrival.js').replace('return {register,start,render','return {trackStep,register,start,render')+';Arrival',ctx);
    api.start('p');
    const controls=el('world-item-controls'),tick=api.trackStep;
    Object.assign(controls,{hidden:false,controlId:'w'});
    tick();
    assert.equal(saved.get('arrival:p'),'guide:1');
    assert.equal(button.hidden,true);
    const start=m=>Object.assign(m.location,{idle:false,stockAt:now,unitMs:10000,readyAt:now+50000});
    start(water);tick();
    el('help').onclick();
    now+=10000;tick();
    assert.match(speech.dataset.line,/RETIRAR/);
    assert.ok(el('collect-item').classList.values.has('arrival-target'));
    el('help').onclick();
    bag.set('astra-agua',1);tick();
    assert.equal(bubble.classList.values.has('quiet'),false);
    assert.equal(button.hidden,false);
    button.onclick();
    el('craft-panel').hidden=false;tick();button.onclick();tick();
    assert.ok(el('bag-toggle').classList.values.has('arrival-target'));
    el('bag-panel').hidden=false;tick();button.onclick();tick();
    assert.ok(!el('floor-toggle').classList.values.has('arrival-target'));
    assert.ok(el('equip-toggle').classList.values.has('arrival-target'));
    assert.ok(el('craft-panel').hidden);
    assert.ok(el('bag-panel').hidden);
    assert.ok(el('floor-panel').hidden);
    assert.equal(saved.get('arrival:p'),'guide:6');
    assert.doesNotMatch(read('arrival.js'),/losetas?/i);
    el('equip-panel').hidden=false;tick();button.onclick();
    assert.equal(saved.get('arrival:p'),'guide:7');
    controls.controlId='a';tick();start(aloe);tick();
    now+=10000;tick();
    assert.equal(button.hidden,true);
    bag.set('astra-brote',1);
    aloe.location.stockAt+=10000;
    el('help').onclick();tick();
    assert.equal(saved.get('arrival:p'),'guide:9');
    now+=10000;tick();
    assert.match(speech.dataset.line,/RETIRAR/);
    bag.set('astra-brote',2);tick();button.onclick();
    const recipe=Astra.recipes[api.printerRecipe()];
    assert.equal(recipe.requiredLevel,1);
    assert.ok(recipe.ingredients.every(i=>bag.get(i.defId)>=i.count));
    assert.equal(recipe.resultId,'astra-red-catalizador');
    ctx.instances.job={defId:recipe.resultId,ownerId:'p',location:{type:'inventory'}};
    tick();
    assert.equal(saved.get('arrival:p:completed'),'1');
    assert.equal(saved.get('arrival:p'),'guide:11');
    assert.match(speech.dataset.line,/escotilla/);
    assert.equal(button.hidden,true);
    assert.ok(el('craft-panel').hidden);
});

test('Iria acompaña la salida, golpea a distancia de puño y espera al guardado del botín',()=>{
    const saved=new Map([['arrival:p','guide:11']]),els={};
    const node=id=>els[id]??={hidden:true,dataset:{},style:{},classList:{add(){},remove(){},toggle(){}}};
    const bubble=node('bubble'),speech=node('speech'),next=node('next');
    bubble.querySelector=q=>q==='button'?node('x'):q==='.guide-next'?next:speech;
    const ui={style:{removeProperty(){}},querySelectorAll:()=>[bubble,...Array.from({length:7},(_,i)=>node(i))]};
    const me={x:1,z:9},actor={id:'iria',mesh:{rotation:{},position:{set(){}}}};
    const trip={lesson:{},entered:0,until:11400,exit:{x:1,z:11},out:{x:1,z:9},cargo:[]};
    let now=2000,hits=0;
    const ctx={myId:'p',Dungeon:rules,activeDungeonId:'home_p',items:{},worldItemMeshes:{},enemies:{},
        document:{getElementById:node,createElement:()=>ui,body:{append(){},classList:node('body').classList}},
        localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},matchMedia:()=>({matches:false}),
        window:{removeEventListener(){}},serverNow:()=>now,Expedition:{crossing:1400,cargoCount:0},
        armorDesignById:()=>({parts:{torso:true}}),loadArmorPiece:()=>new Promise(()=>{}),
        setWindowVisible(){},syncMenuButtons(){},tradingNow:false,innerWidth:1280,innerHeight:720,
        THREE:{PerspectiveCamera:class{position={set(){}};lookAt(){} updateMatrixWorld(){} updateProjectionMatrix(){}}},
        updatePlayerAnimation(){},desertHeight:()=>0,desertRockBlocks:()=>false,npcNextStep:p=>p,
        damageEnemyById(id,n,source,meta){assert.equal(id,'g');assert.ok(meta.companion);hits++;}};
    const api=vm.runInNewContext(read('arrival.js').replace('return {register,start,render',
        'return {setActor:a=>iria=a,excursion,atHome,register,start,render')+';Arrival',ctx);
    api.start('p');
    api.setActor(actor);
    const tick=()=>api.excursion(trip,me,.05);
    assert.ok(api.fieldReady());
    tick();
    assert.match(speech.dataset.line,/despresuriza/);
    assert.ok(api.shot);
    now=8000;tick();
    assert.match(speech.dataset.line,/te cubro/);
    trip.outside=true;me.z=11;actor.x=1;actor.z=11;
    ctx.enemies.g={id:'g',x:1,z:12,health:65,maxHealth:65};
    trip.enemyId='g';
    now=15000;tick();
    assert.equal(hits,0);
    now+=300;tick();
    assert.equal(hits,1);
    now+=1500;tick();
    ctx.enemies.g.z=15;
    now+=300;tick();
    assert.equal(hits,1);
    ctx.enemies.g.health=0;
    trip.lesson.killedAt=now;tick();
    assert.match(speech.dataset.line,/vencimos/);
    now+=3000;tick();
    assert.match(speech.dataset.line,/oxígeno/);
    now+=6000;trip.lesson.chest={position:{x:1,z:17}};tick();
    assert.match(speech.dataset.line,/cofre/);
    me.z=16;tick();
    assert.match(speech.dataset.line,/Abrir caja/);
    trip.viewing=trip.lesson.chest;tick();
    assert.match(speech.dataset.line,/Recoger todo/);
    trip.cargo.push({id:'parte'});
    ctx.Expedition.cargoCount=1;
    api.atHome(.1);
    assert.equal(saved.get('arrival:p'),'guide:11');
    trip.lesson.collected={id:'agua'};
    trip.cargo.push(trip.lesson.collected);tick();
    assert.match(speech.dataset.line,/regreso al refugio/);
    trip.lesson.retreat=true;tick();
    assert.match(speech.dataset.line,/poco oxígeno/);
    api.backWithLoot();
    api.atHome(.1);
    assert.equal(saved.get('arrival:p'),'guide:12');
    assert.match(speech.dataset.line,/Bolsa/);
    ctx.Expedition.cargoCount=0;
    ctx.tradingNow=true;
    api.atHome(.1);
    assert.equal(saved.get('arrival:p'),'guide:12');
    ctx.tradingNow=false;
    api.atHome(.1);
    assert.equal(saved.get('arrival:p'),'guide:13');
    next.onclick();
    assert.equal(saved.get('arrival:p'),'done');
});

test('Iria espera en el centro y solo sigue a distancia y a paso lento',()=>{
    const steps=[];
    const ctx={blockedByHitbox:()=>false,npcNextStep:(actor,x,z,d)=>steps.push({x,z,d})};
    const src=read('arrival.js');
    const move=vm.runInNewContext(src.slice(src.indexOf('function guidePosition('),src.indexOf('function point(dt)'))+';guidePosition',ctx);
    const guide={x:.75,z:3.6,home:{x:.75,z:3.6}};
    for(const x of [-5.9,2.2,7.9]) for(const z of [-5.9,.25,7.9]) move(guide,{x,z},.1);
    assert.equal(steps.length,0);
    move(guide,{x:17,z:1},.1);
    assert.deepEqual(steps.pop(),{x:17,z:1,d:.085});
    guide.x=11;
    move(guide,{x:17,z:1},.1);
    assert.equal(steps.length,0);
    move(guide,{x:1,z:1},.1);
    assert.deepEqual(steps.pop(),{x:.75,z:3.6,d:.085});
});

test('Los perseguidores alcanzan a la patrulla, golpean y se detienen ante la escotilla',()=>{
    const hits=[],src=read('arrival.js');
    const pursue=vm.runInNewContext(src.slice(src.indexOf('function pursue('),src.indexOf('function pursuer('))+';pursue',
        {flashPlayerHit:actor=>hits.push(actor.id)});
    const enemy={side:1,x:1.7,z:26,speed:3.1,cooldown:0};
    const actor={id:'recluta',x:0,z:24,health:100};
    const states=new Set();
    for(let i=0;i<300;i++){
        actor.z-=2.52/60;
        states.add(pursue(enemy,[actor],1/60));
    }
    assert.ok(states.has('Run') && states.has('Punch'));
    assert.ok(hits.length>=1 && hits.every(id=>id===actor.id));
    const count=hits.length;
    actor.z=9;
    for(let i=0;i<120;i++) assert.equal(pursue(enemy,[actor],1/60),'Idle');
    assert.equal(hits.length,count);
    assert.equal(actor.health,100);
});

test('El lote no supera recursos ni cupos',()=>{
    const bag=Astra.parts.map(defId=>({id:defId,defId,stackable:true,stackCount:5}));
    const ctx=vm.createContext({Astra,myId:'p',items:{},defs:Astra.catalog,workshop:{level:5},tradingNow:false,getZoneItems:()=>bag});
    vm.runInContext(game.slice(game.indexOf('function machineRoom('),game.indexOf('function bagAfterCraftUpdates(')),ctx);
    const recipe=Astra.recipes['plano-astra-mod-agua'];
    assert.equal(ctx.craftAvailability(recipe).maxCopies,2);
    assert.equal(ctx.planCraftConsumption(recipe,3),null);
    assert.equal(ctx.planCraftConsumption(recipe,2)['instances/items/astra-bobina/stackCount'],1);
    for(let i=0;i<4;i++)ctx.items[i]={instId:'m'+i,ownerId:'p',defId:recipe.resultId};
    assert.equal(ctx.craftAvailability(recipe).canCraft,false);
});

test('Reaparecer actualiza las dos barras, limpia la amenaza y conserva objetivos ajenos',()=>{
    const me={health:0,stunnedUntil:9000};
    let update,plate,bar;
    const ctx=vm.createContext({myId:'p',serverNow:()=>3000,computeStats:()=>({health:350}),
        enemies:{e:{id:'e',targetId:'p',threat:{p:40},spawnAggroTargetId:'p'},other:{id:'other',targetId:'q'}},
        effects:{slow:{targetId:'p',npcSource:'e'},buff:{targetId:'p',ownerId:'p'}},
        npcPathCache:{},npcChaseSince:{},characterEntryPoint:()=>({x:1,z:1}),terrainHeightAt:()=>0,
        db:{ref:()=>({update:async u=>{update=u}})},scheduleRenderUI(){},
        updateHealthBar:p=>bar=p.health,renderPlateHealth:(id,hp)=>plate=hp});
    vm.runInContext(game.slice(game.indexOf('function respawnPlayer('),game.indexOf('function animate() {')),ctx);
    ctx.respawnPlayer(me);
    assert.equal(plate,350);
    assert.equal(bar,plate);
    assert.equal(update['players/p/health'],plate);
    assert.equal(me.protectedUntil,7000);
    assert.equal(me.stunnedUntil,0);
    for(const path of ['enemies/e/targetId','enemies/e/threat/p','enemies/e/cast','runtime/effects/slow'])
        assert.equal(update[path],null);
    assert.equal(update['enemies/other/targetId'],undefined);
    assert.equal(update['runtime/effects/buff'],undefined);
});

test('Atajos fijos de menú reservados en ambas barras incluso con ventanas ocultas',()=>{
    const shortcuts={z:'dashboard',x:'shop',c:'bag',v:'equip',b:'friends',n:'spells',m:'floor'};
    let saved, warnings=0;
    const slots=[{itemId:'spell'}];
    const ctx=vm.createContext({
        document:{getElementById:id=>({id,offsetWidth:10})},actionLocked:false,bindingSlot:0,ACTION_SLOT_COUNT:1,
        actionBarSlots:()=>slots,showToast:()=>warnings++,renderActionBar(){},
        capture:(quick,bar)=>saved={quick,bar}
    });
    vm.runInContext(read('inventory.js')+'\n'+game.slice(game.indexOf('function menuShortcut('),game.indexOf('function syncDummySwitch('))+
        game.slice(game.indexOf('function bindActionKey('),game.indexOf('function getCastSpeedBonus('))+
        "\nconsumableBar={0:{defId:'potion'}};actionBarPatch=s=>s;saveConsumables=capture;",ctx);
    for(const [key,name] of Object.entries(shortcuts)){
        assert.equal(ctx.menuShortcut(key.toUpperCase()).id,name+'-toggle');
        assert.equal(ctx.barKey(key),null);
    }
    ctx.document.getElementById=()=>({offsetWidth:0});
    for(const slot of [0,1]){
        ctx.bindingSlot=slot;
        for(const key of 'ZXCVBNM')ctx.bindActionKey(key);
        assert.equal(ctx.bindingSlot,slot);
        ctx.bindActionKey('I');
        assert.equal((slot?saved.quick:saved.bar)[0].key,'i');
    }
    assert.equal(warnings,14);
    for(const key of 'qerti'){
        assert.equal(ctx.barKey(key),key);
        assert.equal(ctx.menuShortcut(key),null);
    }
});

test('El recolector de una mochila anterior se instala en casa y permite cosechar sin recoger la máquina',()=>{
    const seed=Astra.starterMachines('p'), record=Object.values(seed)[1], id=record.id;
    Object.assign(record,{slot:1,location:{type:'inventory'}});
    const item={...Astra.catalog[record.defId],...record,instId:id};
    let patch,started=0,harvested=0;
    const ctx=vm.createContext({Astra,Dungeon:rules,myId:'p',activeDungeonId:'other',canBuild:true,
        instances:seed,defs:Astra.catalog,items:{[id]:item},players:{p:{x:1,z:1,health:100}},CELL_SIZE:2,
        terrainHeightAt:()=>0,canPlaceOnTiles:()=>true,placementOverlapsItem:()=>false,isArmorItem:()=>false,
        serverNow:()=>5,showToast(){},commitInventory:u=>{patch=u;return true}});
    vm.runInContext(read('inventory.js')+'\n'+read('production.js')+'\n'+
        game.slice(game.indexOf('function looseItem('),game.indexOf('function handleDrop('))+
        game.slice(game.indexOf('function machineRoom('),game.indexOf('function craftAvailability('))+
        game.slice(game.indexOf('function startPickup('),game.indexOf('function worldItemDespawnTick(')),ctx);
    assert.equal(ctx.recycleCandidate(id),false);
    assert.equal(ctx.craftBagQuantity(item),0);
    ctx.placeItemInWorld(item,'bag',{x:3,z:1});
    assert.equal(patch,undefined);
    ctx.activeDungeonId=rules.lobby('p');
    assert.ok(ctx.placeItemInWorld(item,'bag',{x:3,z:1}));
    Object.assign(item,patch['instances/items/'+id]);
    assert.ok(item.permanent && item.location.idle && item.location.type==='world');
    assert.equal(ctx.isInventoryBagItem(item,'p'),false);
    Object.assign(ctx,{isDecorLocked:()=>false,worldItemStatus:()=>({busy:false}),harvestPendingAt:()=>[],
        startGenerator:()=>started++,beginHarvest:()=>harvested++});
    ctx.startPickup(id,'pickup');
    ctx.startPickup(id,'collect');
    item.location.idle=false;
    ctx.startPickup(id,'collect');
    assert.equal(started,1);
    assert.equal(harvested,1);
});

test('El neón aparece en esquinas interiores, no en tramos rectos ni en huecos de la escotilla',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('walls.js'),ctx);
    const tiles={'0_0':true,'1_0':true,'0_1':true,'1_1':true};
    const edges=()=>ctx.exposedEdges(tiles,0,0);
    assert.equal(JSON.stringify(ctx.wallCorners(edges())),'[{"x":-1,"z":-1}]');
    assert.equal(ctx.wallCorners(edges().filter(e=>!e.nx)).length,0);
    tiles['-1_0']=true;
    assert.equal(ctx.wallCorners(edges()).length,0);
    delete tiles['0_1'];
    assert.equal(ctx.wallCorners(edges()).length,0);
    delete tiles['-1_0'];
    assert.equal(ctx.wallCorners(edges()).length,2);
});

test('Los muros mantienen una altura común y actualizan los neones al editar',()=>{
    const ctx=vm.createContext({CELL_SIZE:2,floorTiles:{'0_0':'t:losa'},cornerHeight:()=>0,
        performance:{now:()=>0},tileMeshes:{},sight:null,visualSettings:{neonRange:100,neonColor:'#31edff'},
        Expedition:{opening:()=>false},
        floorCatalog:new Map([['losa',{}],['blindaje',{wallHeight:.8}]]),THREE:{
            Color:class{set(c){this.value=c}},BoxGeometry:class{dispose(){}},
            MeshBasicMaterial:class{color={copy(){return this},lerp(){}};dispose(){}},
            BufferGeometry:class{setAttribute(k,v){this[k]=v;} setIndex(){} computeVertexNormals(){} dispose(){}},
            Float32BufferAttribute:class{constructor(values){this.values=values;}},
            Mesh:class{constructor(geometry,material){this.geometry=geometry;this.material=material;}position={set(){}};add(){}}
        }});
    vm.runInContext(read('walls.js'),ctx);
    const tile={userData:{},material:{},visible:true,add(){},remove(){}};
    ctx.updateTileWalls(tile,0,0,'t:losa');
    assert.equal(tile.cornerLights.length,4);
    const light=tile.cornerLights[0];
    ctx.shelterLightsOn=()=>true;
    ctx.animateCornerLights(0);
    assert.equal(light.tube.visible,true);
    ctx.visualSettings.neonRange=200;
    ctx.visualSettings.neonColor='#ff8800';
    ctx.animateCornerLights(1);
    assert.equal(Math.round(tile.neon.lamps[3]*100),660);
    assert.equal(tile.neon.tint.value,'#ff8800');
    ctx.shelterLightsOn=()=>false;
    ctx.animateCornerLights(2);
    assert.equal(light.tube.visible,false);
    assert.equal(tile.neon.lamps[3],0);
    ctx.shelterLightsOn=()=>true;
    ctx.animateCornerLights(3);
    assert.equal(light.tube.visible,true);
    assert.equal(Math.round(tile.neon.lamps[3]*100),660);
    ctx.visualSettings.neonRange=0;
    ctx.animateCornerLights(300);
    assert.equal(light.tube.visible,false);
    ctx.floorTiles['1_0']=true;
    ctx.updateTileWalls(tile,0,0,'t:losa');
    assert.equal(tile.cornerLights.length,2);
    ctx.floorTiles['-1_0']=true;
    ctx.updateTileWalls(tile,0,0,'t:losa');
    assert.equal(tile.details.length,1);
    assert.equal(Math.max(...tile.wall.geometry.position.values.filter((_,i)=>i%3===2)),1.28);
    tile.userData.appliedKey='t:blindaje';
    ctx.updateTileWalls(tile,0,0,'t:blindaje');
    assert.equal(Math.max(...tile.wall.geometry.position.values.filter((_,i)=>i%3===2)),1.28);
});

test('La puerta abre a una loseta, se cierra al alejarse y se libera al borrar',()=>{
    const ctx=vm.createContext({CELL_SIZE:2,players:{p:{x:3,z:1}},tile:{
        position:{x:1,z:1},slideAxis:'x',leaves:[{scale:{}},{scale:{}}],openAmount:0}});
    vm.runInContext(read('walls.js')+'\nactiveGates.add(tile);',ctx);
    ctx.animateGates(.1);
    assert.ok(ctx.tile.leaves.every(l=>l.scale.x>0 && l.scale.x<1));
    ctx.animateGates(.3);
    assert.ok(ctx.tile.leaves.every(l=>!l.visible));
    ctx.hasFloorAt=()=>true;
    ctx.npcLineBlocked=()=>false;
    const npc={id:'n',x:1,z:4};
    assert.equal(ctx.npcGateExit(npc,ctx.players.p).z,-1);
    npc.z=-.5;
    assert.equal(ctx.npcGateExit(npc,ctx.players.p),undefined);
    ctx.players.p.x=3.1;
    ctx.animateGates(.4);
    assert.ok(ctx.tile.leaves.every(l=>l.visible && l.scale.x===1));
    ctx.clearTileDetails(ctx.tile);
    assert.equal(vm.runInContext('activeGates.size',ctx),0);
});

test('Las etiquetas distinguen pasivas del mismo tipo y la curación se muestra una sola vez tras confirmar',async()=>{
    let now=1000,commit=true,labels=[];
    const numbers=[];
    const p={id:'p',role:'tanque',level:2,health:98,maxHealth:100,activePassives:{a:true,b:true}};
    const ctx=vm.createContext({Dungeon:rules,Astra,myId:'p',players:{p},serverNow:()=>now,
        auraDevices:[],sight:{visible:()=>true,setBonus(){}},scheduleRenderUI(){},
        document:{createElement:()=>({}),getElementById:()=>({replaceChildren(...tags){labels=tags.map(t=>t.textContent)}})},
        spawnDamageNumberSprite:(x,y,z,label)=>numbers.push(label),
        db:{ref:()=>({transaction:async fn=>{
            fn(95);
            const result=fn(99);
            return {committed:commit,snapshot:{val:()=>result}};
        }})}});
    vm.runInContext(read('services.js')+'\n'+game.slice(game.indexOf('let nextAuraCheck='),game.indexOf('function connectEffects()'))+
        "\nroleSpells=['a','b','c'].map(id=>({id,name:id,kind:'skill',passive:true,skillRole:'tanque',passiveCondition:'peace',passiveStat:'healthRegen',passiveValue:3}));",ctx);
    ctx.updateDecorAuras(p);
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(numbers,['+1']);
    assert.deepEqual(labels,['a · Regenerando vida +3/s','b · Regenerando vida +3/s']);
    now+=1000;commit=false;ctx.updateDecorAuras(p);
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(numbers,['+1']);
    now+=1000;p.health=100;ctx.updateDecorAuras(p);
    assert.deepEqual(labels,[]);
    now+=1000;p.combatUntil=now+2000;ctx.updateDecorAuras(p);
    assert.deepEqual(labels,[]);
});

test('La energía regenerada se agrupa sin contar cápsulas ni gasto de hechizos',()=>{
    const gains=[],me={health:100};
    const ctx=vm.createContext({passiveEnergyRate:2,passiveGain:(p,n)=>gains.push(n)});
    vm.runInContext(read('energy.js'),ctx);
    const tick=(now,value)=>ctx.trackPassiveEnergy(me,{value,regen:3,max:100},now);
    tick(0,50);tick(500,51.5);tick(1000,53);
    tick(1200,90);tick(1400,80);tick(2000,80);
    tick(2200,99.5);tick(2400,100);tick(3500,100);
    ctx.passiveEnergyRate=0;tick(4100,80);tick(5100,83);
    assert.deepEqual(gains,[3,.5]);
});

test('El retiro parcial conserva el avance y permite volver a llenar el depósito',async()=>{
    let now=1000,capacity=0;
    const machine={...Astra.catalog['astra-mod-agua'],id:'well',location:{type:'world',idle:true,tier:0}};
    const path='instances/items/well/location',energyPath='playerInventoryState/p/energy/rooms/home';
    const pool={regulator:'r',sport:true,value:100,max:100,regen:.5,at:now,jobs:{}};
    const state={character:pool,rooms:{home:pool},batteries:{}};
    const bag=[],messages=[];
    const ctx=vm.createContext({Astra,myId:'p',activeDungeonId:'home',tradingNow:false,instances:{},items:{well:machine},
        defs:Astra.catalog,state,serverNow:()=>now,showToast:t=>messages.push(t),cancelMyPickup(){},
        scheduleRenderUI(){},spawnPickupReceived(){},getZoneItems:()=>bag,bagCapacity:()=>capacity,slotOf:o=>o.slot,
        makeCraftInstance:(defId,location,slot)=>({data:{id:bag.length?'water2':'water',defId,location,slot}}),
        db:{ref:()=>({transaction:async fn=>{
            const loc=fn(machine.location);
            if(loc) machine.location=loc;
            return {committed:!!loc,snapshot:{val:()=>loc}};
        }})},
        commitInventory:(updates,done)=>{
            if(updates[path])machine.location=updates[path];
            if(updates[energyPath])state.rooms.home=updates[energyPath];
            if(updates['instances/items/water'])bag.push(updates['instances/items/water']);
            if(updates['instances/items/water/stackCount'])bag[0].stackCount=updates['instances/items/water/stackCount'];
            done();
            return true;
        }});
    vm.runInContext(read('energy.js')+'\n'+read('production.js')+"\npowerOwner='p';powerState=state;",ctx);
    await ctx.startGenerator(machine);
    assert.equal(machine.location.readyAt,301000);
    assert.equal(state.rooms.home.value,100);
    now+=150000;
    assert.equal(Astra.stock(machine.location,now),2);
    await ctx.beginHarvest(machine);
    assert.match(messages[0],/Mochila llena/);
    assert.equal(Astra.stock(machine.location,now),2);
    assert.ok(!machine.location.claimUntil);
    capacity=1;
    await ctx.beginHarvest(machine);
    assert.equal(bag[0].stackCount,2);
    assert.equal(machine.location.idle,false);
    assert.equal(machine.location.readyAt,421000);
    assert.equal(state.rooms.home.value,81.25);
    assert.equal(state.rooms.home.jobs.grow_well,421000);
    assert.equal(Astra.stock(machine.location,180999),0);
    assert.equal(Astra.stock(machine.location,181000),1);
    now=191000;
    ctx.toggleMachinePause('well');
    now+=10000;
    ctx.withdrawGrowth(machine,machine.location,now);
    assert.equal(bag[0].stackCount,3);
    assert.equal(machine.location.readyAt,481000);
    ctx.toggleMachinePause('well');
    assert.equal(state.rooms.home.jobs.grow_well,491000);
    now+=3600000;
    machine.location=JSON.parse(JSON.stringify(machine.location));
    assert.equal(Astra.stock(machine.location,now),5);
    await ctx.beginHarvest(machine);
    assert.equal(bag[0].stackCount,8);
    assert.equal(machine.location.idle,true);
    await ctx.beginHarvest(machine);
    assert.equal(bag[0].stackCount,8);
});

test('El depósito se limita a cinco y las baterías y recolectores mantienen sus precios',()=>{
    const loc={stockAt:10,unitMs:60000,readyAt:300010};
    assert.equal(Astra.stock(loc,60009),0);
    assert.equal(Astra.stock(loc,60010),1);
    assert.equal(Astra.stock(loc,3600010),5);
    assert.equal(Astra.unitTime({harvestTime:60},1),45000);
    for(const tier of [0,1,2]){
        const location={tier,idle:true};
        assert.equal(Astra.upgrade({battery:true,location},0).cost,[100,300,900][tier]);
        assert.equal(Astra.upgrade({renewable:true,location},0).cost,[10,20,40][tier]);
    }
});

test('Pausar congela el trabajo y el gasto aunque se reconecte tras la entrega original',()=>{
    let now=3000;
    const work={kind:'craft',start:1000,end:11000};
    const result={id:'out',ownerId:'p',location:{type:'container',pending:true,containerId:'desk',work}};
    const pool={max:100,value:80,at:1000,regen:0,jobs:{craft_desk:11000}};
    const state={character:{...pool,jobs:{}},rooms:{home:pool},batteries:{}};
    const ctx=vm.createContext({myId:'p',activeDungeonId:'home',state,instances:{out:result},
        items:{desk:{craftStation:true,location:{type:'world'}}},tradingNow:false,serverNow:()=>now,
        commitInventory:updates=>{
            state.rooms.home=updates['playerInventoryState/p/energy/rooms/home'];
            result.location.work=updates['instances/items/out/location/work'];
        }});
    vm.runInContext(read('energy.js')+'\n'+read('production.js')+"\npowerOwner='p';powerState=state;",ctx);
    ctx.restoreStationJobs();
    ctx.toggleMachinePause('desk');
    assert.equal(state.rooms.home.value,79.375);
    assert.equal(state.rooms.home.jobs.craft_desk,undefined);
    now=103000;
    ctx.restoreStationJobs();
    assert.ok(!ctx.activeStations({},now).has('desk'));
    assert.ok(!ctx.stationOutputReady('desk',now));
    ctx.toggleMachinePause('desk');
    assert.equal(result.location.work.end,111000);
    assert.equal(state.rooms.home.jobs.craft_desk,111000);
    assert.equal(state.rooms.home.value,79.375);
    ctx.restoreStationJobs();
    assert.ok(ctx.activeStations({},now).has('desk'));
    assert.equal(Astra.stock({pausedAt:3000,unitMs:1500,stockAt:1000,readyAt:8500},now),1);
});

test('La tienda admite spawns publicados anteriores y diez balizas con NPC, modelos y precios progresivos',()=>{
    const stock=Object.values(Astra.catalog).filter(Astra.shopSpawn);
    assert.equal(stock.length,10);
    assert.ok(Astra.shopSpawn({npcId:'legacy',published:true}));
    assert.ok(!Astra.shopSpawn({npcId:'private',published:false}));
    assert.ok(!Astra.shopSpawn({npcId:'off',shopListed:false}));
    assert.ok(!Astra.shopSpawn({containerSlots:8,published:true}));
    const models=vm.runInNewContext(read('assets/models/catalog.js')+'\nMONSTER_MODELS');
    const spawned=[],items={};
    const ctx=vm.createContext({gameReady:true,myId:'p',players:{p:{id:'p',online:true,health:100}},
        items,npcDefs:Astra.npcs,enemies:{},Dungeon:rules,serverNow:Date.now,npcLastSpawn:{},npcLastDamageCleanup:Date.now(),
        tickLoot(){},worldItemElev:()=>0,terrainHeightAt:()=>0,nearestSafeNpcPoint:pos=>pos,
        db:{ref:()=>({update:patch=>{
            for(const [path,value] of Object.entries(patch)){
                if(path.startsWith('enemies/')) spawned.push(value);
                else items[path.split('/')[2]].location.lastSpawnEventAt=value;
            }
        }})}});
    vm.runInContext(game.slice(game.indexOf('function separateNpc('),game.indexOf('function npcNextStep('))+
        game.slice(game.indexOf('function npcTick('),game.indexOf('function connectNPCs(')),ctx);
    const seen=new Set();
    let price=0,level=0;
    for(const def of stock){
        const npc=Astra.npcs[def.npcId];
        assert.ok(npc.level>level && def.price>price);
        assert.ok(npc.mechanics.length>=3);
        assert.equal(new Set(npc.mechanics.map(m=>m.name)).size,3);
        for(const m of npc.mechanics) assert.ok(m.duration>0 && m.cooldown>0 && m.radius>0 && m.damage>0);
        assert.ok(fs.existsSync(decodeURI(models.find(m=>m.id===npc.model).url)));
        seen.add(npc.model);
        const {record,wallet}=rules.exchange({...base,def,id:'instance-'+def.id,wallet:{credits:500,revision:0}});
        assert.equal(wallet.credits,500-def.price);
        items[record.id]={...Astra.catalog[record.defId],...record};
        level=npc.level;
        price=def.price;
    }
    assert.equal(seen.size,10);
    assert.equal(Astra.npcs[stock[0].npcId].level,1);
    assert.equal(level,30);
    ctx.npcTick();
    assert.equal(spawned.length,0);
    for(const item of Object.values(items))item.location={type:'world',x:1,z:1};
    ctx.npcTick();
    assert.equal(spawned.length,10);
    for(const npc of spawned){
        assert.equal(npc.defId,items[npc.spawnItemId].npcId);
        assert.equal(npc.level,Astra.npcs[npc.defId].level);
    }
});

test('Defensa progresiva y un punto por nivel sin perder la inversión tras el reset',()=>{
    const hit=Astra.npcs['astra-npc-roca'].damage;
    assert.equal(hit,15);
    assert.equal(rules.playerDamage(hit,0),15);
    assert.equal(rules.playerDamage(hit,15),12);
    assert.equal(rules.playerDamage(hit,60),7.5);
    assert.ok(rules.playerDamage(hit,500)>0);
    assert.equal(rules.gainXp({level:1},399).next.level,1);
    const tank=rules.gainXp({level:1},8400).next;
    assert.equal(tank.level,7);
    assert.equal(tank.statPoints,6);
    assert.equal(rules.playerDamage(hit,tank.statPoints),13.6);
    assert.equal(rules.levelXp(7),2800);
    for(const enemy of Object.values(Astra.npcs)) assert.equal(enemy.modelYaw,180);
});

test('Los cables respetan huecos y comparten recorrido sobre el suelo',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('walls.js'),ctx);
    const tiles={'0_0':true,'0_1':true,'1_1':true,'2_1':true,'2_0':true,'4_0':true};
    const paths=ctx.cablePaths(tiles,[[0,0]],[[2,0],[1,1],[4,0]]);
    assert.equal(paths.length,4);
    for(const [a,b] of paths){
        assert.ok(tiles[a.join('_')] && tiles[b.join('_')]);
        assert.equal(Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]),1);
    }
});

test('Interruptor general arranca, pausa y reanuda sin cobrar dos veces ni afectar a otros',()=>{
    let now=1000;
    const pool={max:100,value:100,at:now,regen:1,jobs:{}};
    const state={character:{...pool},rooms:{home:pool},batteries:{home:1}};
    const items={};
    for(const [id,model] of Object.entries({s:'red-switch',b:'bateria',m:'mod-agua',o:'mod-brote',p:'mod-forja'})){
        items[id]={...Astra.catalog['astra-'+model],id,ownerId:id==='o'?'other':'p',location:{type:'world',idle:true}};
    }
    const ctx=vm.createContext({Astra,myId:'p',activeDungeonId:'home',state,items,instances:{},defs:Astra.catalog,
        serverNow:()=>now,tradingNow:false,containerContents:()=>[],showToast(){},commitInventory:updates=>{
            for(const [path,value] of Object.entries(updates)){
                const parts=path.split('/');
                if(parts[0]==='instances'){
                    const m=items[parts[2]];
                    if(parts[4]) m.location[parts[4]]=value;
                    else m.location=value;
                }else state[parts[3]].home=value;
            }
        }});
    vm.runInContext(read('energy.js')+'\n'+read('production.js')+"\npowerOwner='p';powerState=state;",ctx);
    ctx.switchMachines('s');
    assert.equal(items.m.location.readyAt,601000);
    assert.equal(state.rooms.home.value,100);
    assert.ok(items.o.location.idle && items.p.location.idle);
    now=11000;
    ctx.switchMachines('s');
    assert.equal(items.m.location.pausedAt,now);
    assert.equal(items.b.location.pausedAt,now);
    assert.deepEqual(Object.keys(state.rooms.home.jobs),[]);
    now=81000;
    ctx.switchMachines('s');
    assert.equal(items.m.location.readyAt,671000);
    assert.equal(state.rooms.home.jobs.grow_m,671000);
    assert.equal(state.rooms.home.value,100);
    assert.equal(state.batteries.home,1);
    assert.equal(Astra.stock(items.m.location,now),0);
});

test('Cada inicio sortea entre las pistas existentes y recuerda menú y personaje por separado',()=>{
    const memory=new Map();
    const localStorage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
    const source=read('audio.js');
    const start=sample=>{
        const ctx=vm.createContext({localStorage,Math:{floor:Math.floor,random:()=>sample}});
        vm.runInContext(source.slice(source.indexOf('const tracks='),source.indexOf('const samples='))+
            source.slice(source.indexOf('function nextTrack('),source.indexOf('function characterAppeared(')),ctx);
        return [ctx.nextTrack('intro'),ctx.nextTrack('character')];
    };
    const first=start(0),second=start(0);
    assert.notEqual(first[0],second[0]);
    assert.notEqual(first[1],second[1]);
    assert.notEqual(second[0],second[1]);
    const openings=new Set();
    for(let i=0;i<5;i++){
        memory.clear();
        const [url]=start((i+.5)/5);
        assert.ok(fs.existsSync(url) && !url.includes('combate'));
        openings.add(url);
    }
    assert.equal(openings.size,5);
});

test('Las máquinas se cablean sin batería ni interruptor en cada isla de suelo',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('walls.js'),ctx);
    const tiles={'0_0':true,'1_0':true,'2_0':true,'4_0':true,'5_0':true};
    const paths=ctx.cablePaths(tiles,[],[[0,0],[2,0],[4,0],[5,0]]);
    assert.equal(paths.length,3);
    assert.ok(paths.every(([a,b])=>tiles[a.join('_')] && tiles[b.join('_')]));
    assert.equal(ctx.cablePaths(tiles,[],[[0,0]]).length,0);
    assert.equal(ctx.cablePaths(tiles,[[0,0],[2,0]],[]).length,2);
});

test('Sobrecarga: arranque con saldo mínimo, corte preciso y recarga sin reanudar tareas',()=>{
    const ctx=vm.createContext({});
    const E=vm.runInContext(read('energy.js')+'\nEnergy;',ctx);
    const pool={regulator:'r',sport:true,value:1,at:1000,max:100,regen:1,jobs:{}};
    let state={character:{...pool,value:60},rooms:{r:pool},batteries:{}};
    for(const key of ['craft_d','grow_h','recycle_b','grow_g','craft_2','grow_2','grow_3','recycle_2']){
        state=E.spend(state,0,key,60000,'r');
        assert.equal(state.rooms.r.value,1);
    }
    assert.ok(E.advance(state,1249,'r').rooms.r.value>0);
    const cut=E.advance(state,1250,'r');
    assert.equal(cut.rooms.r.value,0);
    assert.equal(E.spend(cut,0,'grow_z',60000,'r'),null);
    assert.ok(E.spend(cut,10,null,null,'r'));
    const saved=E.advance(state,11250,'r');
    assert.equal(saved.rooms.r.value,10);
    assert.deepEqual(Object.keys(saved.rooms.r.jobs),[]);
    const offline=E.advance(JSON.parse(JSON.stringify(saved)),150000,'r');
    assert.equal(offline.rooms.r.value,100);
    const records={
        h:{ownerId:'p',location:{type:'world',readyAt:60000}},
        g:{ownerId:'p',location:{type:'world',readyAt:60001}},
        s:{ownerId:'p',location:{type:'world',switchedOn:true}},
        c:{ownerId:'p',location:{pending:true,containerId:'d',work:{kind:'craft',end:60000}}},
        other:{ownerId:'q',location:{pending:true,containerId:'d',work:{kind:'craft',end:60000}}}
    };
    for(const id of ['a','b']) records[id]={ownerId:'p',location:{pending:true,containerId:'b',work:{kind:'recycle',powerKey:'recycle_b',end:60000}}};
    const updates=ctx.outagePatch(offline.rooms.r,records,'p','r');
    assert.equal(updates['instances/items/h/location/pausedAt'],1250);
    for(const id of ['c','a','b']) assert.equal(updates['instances/items/'+id+'/location/work/pausedAt'],1250);
    assert.equal(updates['instances/items/s/location/switchedOn'],false);
    assert.equal(updates['instances/items/g/location/pausedAt'],undefined);
    assert.equal(updates['instances/items/other/location/work/pausedAt'],undefined);
    assert.ok(!updates['playerInventoryState/p/energy/rooms/r'].outages);
});

test('Los trabajos que terminan antes del corte reducen el consumo y conservan su resultado',()=>{
    const E=vm.runInNewContext(read('energy.js')+'\nEnergy;');
    const pool={regulator:'r',sport:true,value:5,at:1000,max:100,regen:0,jobs:{short:2000,long:30000}};
    const state={character:{...pool,jobs:{}},rooms:{r:pool}};
    const result=E.advance(state,60000,'r').rooms.r;
    assert.equal(result.outages.long.at,8000);
    assert.equal(result.outages.short,undefined);
    assert.equal(result.value,0);
});

test('Al recargar se reanuda desde el corte sin perder el lote',async()=>{
    let now=5000;
    const pool={regulator:'r',sport:true,value:.5,at:1000,max:50,regen:.5,jobs:{craft_desk:11000}};
    const state={character:{...pool,jobs:{}},rooms:{home:pool},batteries:{}};
    const out={id:'out',ownerId:'p',location:{type:'container',containerId:'desk',pending:true,work:{kind:'craft',start:1000,end:11000}}};
    const writes=[];
    function apply(updates){
        const path='instances/items/out/location/work';
        if(updates[path+'/pausedAt']) out.location.work.pausedAt=updates[path+'/pausedAt'];
        if(updates[path]) out.location.work=updates[path];
        state.rooms.home=updates['playerInventoryState/p/energy/rooms/home'];
        writes.push(updates);
    }
    const ctx=vm.createContext({myId:'p',activeDungeonId:'home',state,instances:{out},
        items:{desk:{craftStation:true,location:{type:'world'}}},tradingNow:false,serverNow:()=>now,
        showToast:()=>{},db:{ref:()=>({update:async u=>apply(u)})},commitInventory:apply});
    vm.runInContext(read('energy.js')+'\n'+read('production.js')+"\npowerOwner='p';powerState=state;roomPowerReady=true;",ctx);
    ctx.restoreStationJobs();
    assert.ok(ctx.checkRoomPower(now,true));
    await new Promise(resolve=>setImmediate(resolve));
    ctx.restoreStationJobs();
    assert.equal(out.location.work.pausedAt,5000);
    ctx.toggleMachinePause('desk');
    assert.equal(writes.length,1);
    now=25000;
    ctx.restoreStationJobs();
    assert.ok(!ctx.stationOutputReady('desk',now));
    ctx.toggleMachinePause('desk');
    assert.equal(out.location.work.end,31000);
    assert.equal(state.rooms.home.value,10);
    assert.equal(state.rooms.home.jobs.craft_desk,31000);
    ctx.restoreStationJobs();
    assert.ok(ctx.activeStations({},now).has('desk'));
    now=31000;
    ctx.restoreStationJobs();
    assert.ok(ctx.stationOutputReady('desk',now));
});

test('Las balizas dan componentes al 32 %, recursos al 2 % y detectan a ocho metros',()=>{
    const ctx=vm.createContext({defs:Astra.catalog,Dungeon:rules,itemCategory:d=>d.category});
    vm.runInContext(read('combat.js')+game.slice(game.indexOf('function normalizeNpcLoot('),game.indexOf('function addNpcLootRow('))+
        game.slice(game.indexOf('function npcVisionRadius('),game.indexOf('}',game.indexOf('function npcOuterVisionRadius('))+1),ctx);
    const id='astra-npc-baba';
    const all=Astra.npcCatalog({}, {[id]:{name:'Editado',vision:5,loot:[{itemId:'extra',chance:50},{category:'Recursos',chance:100}]}});
    assert.equal(all[id].name,'Editado');
    assert.equal(Astra.npcCatalog({},all)[id].loot.length,6);
    for(const npc of Object.values(all)){
        assert.equal(ctx.npcVisionRadius(npc),8);
        assert.equal(ctx.npcOuterVisionRadius(npc),8);
        const drops=ctx.normalizeNpcLoot(npc.loot).map(r=>ctx.rollLootRule(r,()=>.99999));
        assert.ok(!drops.some(d=>Astra.parts.includes(d)));
        const parts=ctx.normalizeNpcLoot(npc.loot).find(r=>r.category==='Componentes de reciclaje');
        assert.ok(Astra.parts.includes(ctx.rollLootRule(parts,()=>.31)));
        assert.equal(ctx.rollLootRule(parts,()=>.32),null);
        assert.ok(!drops.some(d=>Astra.harvests.includes(d)));
        const rule=ctx.normalizeNpcLoot(npc.loot).find(r=>r.category==='Recursos');
        assert.equal(ctx.rollLootRule(rule,()=>.02),null);
        assert.ok(Astra.harvests.includes(ctx.rollLootRule(rule,()=>.019)));
    }
    assert.equal(ctx.npcOuterVisionRadius({vision:10}),16);
});

test('Cinco módulos económicos aceleran solo el proceso correspondiente sin acumularse',()=>{
    const modules=Object.values(Astra.catalog).filter(d=>d.boostTarget);
    assert.equal(modules.length,5);
    const ctx=vm.createContext({...powerDefaults,Astra,Dungeon:rules});
    vm.runInContext(read('services.js'),ctx);
    for(const mod of modules){
        const recipe=Astra.recipes['plano-'+mod.id];
        assert.equal(recipe.requiredLevel,1);
        assert.equal(Astra.craftGroup(recipe,Astra.catalog),'tech');
        const machines=Object.values(Astra.catalog).filter(d=>d.renewable || d.craftStation);
        const boost={...mod,ownerId:'p',location:{type:'world'}};
        for(const base of machines){
            const machine={...base,ownerId:'p'};
            const matches=(base.craftStation?'print':base.collectInto)===mod.boostTarget;
            const items={boost,duplicate:{...boost}};
            assert.equal(Astra.productionFactor(machine,items),matches ? .8 : 1);
            assert.equal(Astra.productionFactor({...machine,ownerId:'q'},items),1);
            if(base.renewable) assert.equal(Astra.unitTime(machine,0,items),matches?48000:60000);
            else assert.equal(ctx.printSeconds({craftTime:60},Astra.productionFactor(machine,items)),matches?96:120);
        }
    }
});

test('El reciclaje manual persiste en la sala, demora 30 s por pieza y no requiere energía',()=>{
    const writes=[];
    const scrap={id:'scrap',ownerId:'p',defId:'astra-placa',stackCount:2,slot:0,location:{type:'container',containerId:'manual_p'}};
    const ctx=vm.createContext({Astra,myId:'p',tradingNow:false,items:{scrap},instances:{scrap},slotOf:e=>e.slot,
        serverNow:()=>1000,containerContents:key=>key==='manual_p'?[scrap]:[],
        makeCraftInstance:(defId,location,slot)=>({id:'out'+slot,data:{id:'out'+slot,ownerId:'p',defId,location,slot}}),
        commitInventory:updates=>writes.push(updates),showToast:assert.fail});
    vm.runInContext(read('production.js')+"\nrecycleMachine=manualRecycler().id;recycleBatch();",ctx);
    assert.equal(writes.length,1);
    assert.equal(writes[0]['instances/items/scrap'],null);
    const outputs=Object.values(writes[0]).filter(Boolean);
    assert.equal(outputs.reduce((n,o)=>n+o.stackCount,0),2);
    ctx.instances=JSON.parse(JSON.stringify(outputs));
    ctx.restoreStationJobs(60999);
    assert.ok(!ctx.stationOutputReady('manual_p',60999));
    assert.ok(vm.runInContext("stationJobs.get('manual_p').manual",ctx));
    ctx.restoreStationJobs(61000);
    assert.ok(ctx.stationOutputReady('manual_p',61000));
    assert.ok(!ctx.stationOutputReady('manual_q',61000));
});

const cableTestRenderer={
    THREE:{MeshLambertMaterial:class{constructor(options){Object.assign(this,options);}}},
    sight:{shadeFloor(){}},
    facets(){
        const points=[];
        return {quad:(a,b,c,d)=>points.push(a,b,c,d),mesh:()=>Object.assign(points,{
            geometry:{computeVertexNormals(){this.normals=true;},getAttribute(){}}
        })};
    }
};

test('Sin suelo exterior, las cuatro conexiones se mantienen sobre las bases',()=>{
    const items={},tileMeshes={},floorTiles={};
    for(const x of [0,1]) for(const z of [0,1]){
        const key=x+'_'+z,position={x:2*x+1,z:2*z+1};
        items[key]={id:key,renewable:true,location:{type:'world',...position}};
        tileMeshes[key]={position,add(){}};
        floorTiles[key]='grid';
    }
    const ctx=vm.createContext({items,tileMeshes,floorTiles,Astra,CELL_SIZE:2,terrainHeightAt:()=>0,
        ...cableTestRenderer});
    const walls=read('walls.js');
    vm.runInContext(walls.slice(walls.indexOf('function cablePaths('))+'\nrefreshMachineCables();',ctx);
    for(const tile of Object.values(tileMeshes)){
        assert.ok(tile.cable.material instanceof cableTestRenderer.THREE.MeshLambertMaterial);
        assert.ok(tile.cable.geometry.normals);
        assert.equal(tile.cable.material.onBeforeCompile,cableTestRenderer.sight.shadeFloor);
        const edges=new Set(tile.cable.filter(p=>p[2]>.04 && p[2]<.06).map(([x,z])=>Math.abs(x)===1?'x':Math.abs(z)===1?'z':null));
        assert.ok(edges.has('x') && edges.has('z'));
    }
});

test('Las máquinas vecinas comparten una U sobre el suelo frontal o el libre detrás',()=>{
    const source=read('walls.js');
    for(const row of [true,false]) for(const side of [1,-1]){
        const items={},tileMeshes={},floorTiles={};
        for(let i=0;i<4;i++){
            const x=row?i:0,z=row?0:i,key=x+'_'+z,position={x:2*x+1,z:2*z+1};
            items[key]={id:key,renewable:true,location:{type:'world',...position}};
            tileMeshes[key]={position,add(){}};
            floorTiles[key]='grid';
            floorTiles[row?i+'_'+side:side+'_'+i]='grid';
        }
        const ctx=vm.createContext({items,tileMeshes,floorTiles,Astra,CELL_SIZE:2,terrainHeightAt:()=>0,
            ...cableTestRenderer});
        vm.runInContext(source.slice(source.indexOf('function cablePaths('))+'\nrefreshMachineCables();',ctx);
        for(const [i,tile] of Object.values(tileMeshes).entries()){
            const ends=new Set();
            for(const [x,y,h] of tile.cable){
                assert.ok(h<.05);
                const along=row?x:-y,out=row?-y:x;
                if(Math.abs(along)===1){
                    assert.ok(out*side>1.5 && out*side<1.7);
                    ends.add(along);
                }
            }
            assert.equal(ends.has(1),i<3);
            assert.equal(ends.has(-1),i>0);
        }
    }
});

test('Los dos extremos del cable del controlador entran en las bases en ambos ejes',()=>{
    const source=read('walls.js');
    for(const row of [true,false]){
        const tileMeshes={},floorTiles={},items={};
        for(let i=0;i<2;i++){
            const x=row?i:0,z=row?0:i,key=x+'_'+z,position={x:2*x+1,z:2*z+1};
            items[i]={id:String(i),utility:i?'':'relay',renewable:!!i,ownerId:'p',
                location:{type:'world',...position,links:i?[]:['1']}};
            tileMeshes[key]={position,add(){}};
            floorTiles[key]=floorTiles[row?i+'_1':'1_'+i]='grid';
        }
        const ctx=vm.createContext({items,tileMeshes,floorTiles,Astra,CELL_SIZE:2,terrainHeightAt:()=>0,
            ...cableTestRenderer});
        vm.runInContext(source.slice(source.indexOf('function cablePaths('))+'\nrefreshMachineCables();',ctx);
        for(const tile of Object.values(tileMeshes)){
            const ends=tile.cable.filter(([x,y])=>Math.abs(row?y:x)<.2);
            assert.ok(ends.length>=4);
            assert.ok(ends.every(([x,y])=>Math.hypot(x,y)<.49 && Math.abs(x)<.47 && Math.abs(y)<.47));
        }
    }
});

test('Regulador de consumo conserva avances, pausas y entregas al cambiar de velocidad',()=>{
    let now=101000;
    const pool={value:80,max:100,at:now,regen:0,jobs:{grow_g:104000,craft_d:106000}};
    const state={character:{...pool,jobs:{}},rooms:{home:pool},batteries:{}};
    const panel={id:'r',utility:'regulator',ownerId:'p',location:{type:'world'}};
    const g={id:'g',ownerId:'p',renewable:true,harvestTime:60,location:{
        type:'world',startAt:99000,stockAt:99000,readyAt:104000,unitMs:1000}};
    const records={r:panel,g};
    function output(id,containerId,work,ownerId='p'){
        records[id]={id,ownerId,location:{type:'container',containerId,pending:true,work}};
    }
    for(const id of ['a','b']) output(id,'d',{kind:'craft',start:96000,end:106000});
    output('c','bin',{kind:'recycle',start:95000,end:105000,pausedAt:100000,powerKey:'recycle_bin'});
    output('hand','manual_p',{kind:'recycle',manual:true,start:99000,end:129000});
    output('other','otherDesk',{kind:'craft',start:96000,end:106000},'q');
    output('done','doneDesk',{kind:'craft',start:90000,end:101000});
    const ctx=vm.createContext({Astra,myId:'p',activeDungeonId:'home',items:records,instances:records,
        serverNow:()=>now,state,tradingNow:false,scheduleRenderUI(){},showToast:assert.fail,
        commitInventory:updates=>{
            for(const [path,value] of Object.entries(updates)){
                const parts=path.split('/');
                if(parts[0]==='instances') records[parts[2]].location[parts[4]]=value;
                else state.rooms.home=JSON.parse(JSON.stringify(value));
            }
        }});
    vm.runInContext(read('energy.js')+'\n'+read('production.js')+'\n'+
        read('services.js').split('function waitForCraft(')[0].slice(read('services.js').indexOf('function printSeconds('))+
        "\npowerOwner='p';powerState=state;roomPowerReady=true;",ctx);
    ctx.regulateMachines('r','Eco');
    assert.equal(state.rooms.home.regulator,'r');
    assert.equal(Astra.stock(g.location,now),2);
    assert.equal(state.rooms.home.jobs.grow_g,107000);
    assert.equal(state.rooms.home.jobs.craft_d,111000);
    assert.equal(records.a.location.work.start,91000);
    assert.equal(records.b.location.work.end,111000);
    assert.equal(records.c.location.work.end,110000);
    assert.equal(records.c.location.work.pausedAt,100000);
    assert.equal(state.rooms.home.jobs.recycle_bin,undefined);
    assert.equal(records.other.location.work.end,106000);
    assert.equal(records.done.location.work.end,101000);
    assert.equal(records.hand.location.work.end,129000);
    ctx.Arrival={guided:()=>true};
    assert.equal(ctx.growthInterval(g),10000);
    assert.equal(ctx.printSeconds({craftTime:60},.75),10);
    ctx.Arrival.guided=()=>false;
    assert.equal(ctx.growthInterval(g),240000);
    assert.equal(ctx.printSeconds({craftTime:60},.75),180);
    assert.equal(ctx.recycleSeconds([{amount:2}]),60);
    assert.equal(ctx.recycleSeconds([{amount:2}],true),60);
    const offline=powerDefaults.Energy.advance(JSON.parse(JSON.stringify(state)),130000,'home');
    assert.equal(offline.rooms.home.value,78);
    now+=2000;
    ctx.regulateMachines('r','Deporte');
    assert.equal(state.rooms.home.value,79.5);
    assert.equal(state.rooms.home.sport,true);
    assert.equal(g.location.unitMs,500);
    ctx.regulateMachines('r','Normal');
    assert.equal(state.rooms.home.regulator,undefined);
    assert.equal(g.location.unitMs,1000);
    assert.equal(Astra.stock(g.location,now),3);
    assert.equal(Astra.stock(g.location,now+500),3);
    assert.equal(state.rooms.home.jobs.grow_g,105000);
    assert.equal(records.a.location.work.end,107000);
    assert.equal(records.c.location.work.end,105000);
});

test('Cuatro máquinas en modo ECO gastan juntas media unidad por segundo sin alterar la energía del personaje',()=>{
    const E=powerDefaults.Energy;
    const room={value:20,max:100,at:1000,regen:0,regulator:'reg',jobs:{}};
    let state={character:{value:10,max:100,at:1000,regen:1},rooms:{home:room}};
    for(let i=0;i<4;i++) state=E.spend(state,0,'grow_'+i,101000,'home');
    const next=E.advance(state,11000,'home');
    assert.equal(next.character.value,20);
    assert.equal(next.rooms.home.value,15);
    const off=E.advance(state,61000,'home').rooms.home;
    assert.equal(off.value,0);
    assert.equal(Object.keys(off.outages).length,4);
    assert.equal(off.outages.grow_0.at,41000);
    assert.equal(off.regulator,'reg');
    assert.equal(E.advance({...state,batteries:{home:.5}},61000,'home').rooms.home.value,20);
});

test('La impresora cuenta las piezas pendientes una sola vez sin sumarlas a la mochila',()=>{
    const output=(id,qty,start)=>({ownerId:'p',defId:'part',stackCount:qty,
        location:{pending:true,containerId:id,work:{kind:'craft',copies:3,start}}});
    const ctx=vm.createContext({myId:'p',items:{a:{craftStation:true},b:{craftStation:true}},
        instances:{one:output('a',1,10),two:output('a',1,10),three:output('a',1,10),
            queue:output('a',3,20),otherPrinter:output('b',1,5),
            otherPlayer:{...output('a',2,50),ownerId:'q'},unrelated:output('recycler',9,1)}});
    vm.runInContext(game.slice(game.indexOf('function pendingMaterials('),game.indexOf('function ownedCraftResults(')),ctx);
    assert.equal(ctx.pendingMaterials().get('part'),7);
    const badge={},classes={};
    const cell={dataset:{},querySelector:()=>badge,classList:{toggle:(key,val)=>classes[key]=val}};
    const row={have:1};
    ctx.materialProgress(cell,row,2,1);
    assert.equal(badge.textContent,'2/2');
    assert.equal(classes['print-pending'],true);
    assert.equal(row.have,1);
    ctx.materialProgress(cell,row,3,1);
    assert.equal(badge.textContent,'2/3');
    assert.equal(classes['print-pending'],true);
    ctx.materialProgress(cell,{have:0},2,1);
    assert.equal(cell.dataset.materialStatus,'Mochila 0 · Impresoras 1 · Falta 1');
    assert.equal(badge.textContent,'1/2');
    assert.equal(classes['print-pending'],true);
    ctx.materialProgress(cell,row,2,0);
    assert.equal(badge.textContent,'1/2');
    assert.equal(classes['print-pending'],false);
});

test('La impresora conserva búsqueda, ingredientes e historial al terminar otro trabajo',()=>{
    const node=()=>({
        children:[],dataset:{},classList:{add(){},toggle(){}},value:'',scrollTop:0,
        append(...entries){this.children.push(...entries)},appendChild(el){this.append(el)},
        replaceChildren(){this.children=[]},setAttribute(){},addEventListener(k,fn){this['on'+k]=fn},
        querySelector(){return null},set textContent(v){this.text=v;this.children=[]},get textContent(){return this.text}
    });
    const els={},el=id=>els[id]??=node(),tab=node();
    tab.dataset.group='tech';
    const pending=[],collected=[];
    const job={recipeId:'a',start:1000,duration:60000,copies:2};
    const ctx=vm.createContext({document:{getElementById:el,createElement:node,querySelectorAll:()=>[tab]},
        ...powerDefaults,Astra,Dungeon:rules,workshop:{level:1,xp:0},craftGroup:'basic',selectedCraftRecipeId:'a',
        items:{},myId:'p',instances:{},defs:{part:{name:'Bobina'},device:{name:'Medidor',utility:'meter'},box:{name:'Caja',containerSlots:8}},
        craftRecipes:{a:{id:'a',name:'Caja',resultId:'box'},b:{id:'b',name:'Medidor',resultId:'device'},
            c:{id:'c',name:'Bobina',resultId:'part'}},
        craftDragging:false,stationId:'desk',stationJobs:new Map([['desk',job]]),serverNow:()=>2000,
        craftPendingAt:()=>pending,craftAvailability:r=>({canCraft:true,maxCopies:2,limit:1,resultDef:{},
            rows:r.id==='b'?[{defId:'part',need:1,have:1}]:[]}),craftBagCounts:()=>new Map(),
        craftSquare:node,craftDefName:id=>id,craftTimeLabel:String,printSeconds:()=>60,craftSearchText:String,
        setItemTooltip(){},appendSlotIcon(){},tradingNow:false,recycleStoredAmount:()=>2,collectCrafted:id=>collected.push(id)});
    const prod=read('production.js');
    vm.runInContext(prod.slice(prod.indexOf('function updatePrintProgress'),prod.indexOf('function tickStationJobs'))+
        game.slice(game.indexOf('const craftHistory=[]'),game.indexOf('function craftToBag(')),ctx);
    ctx.renderCraftPlayerPanel();
    tab.onclick();
    assert.equal(ctx.craftGroup,'tech');
    el('craft-search').value='medidor';
    el('craft-search').oninput();
    el('craft-recipes').children[0].onclick();
    assert.equal(ctx.selectedCraftRecipeId,'b');
    assert.ok(el('craft-result-slot').children[0].draggable);
    assert.equal(el('craft-submit').hidden,false);
    assert.match(el('craft-submit').textContent,/PONER EN COLA/);
    el('craft-ingredients').children[0].onclick();
    assert.equal(ctx.selectedCraftRecipeId,'c');
    assert.equal(el('craft-job-name').textContent,'Caja × 2');
    job.pausedAt=1500;
    ctx.renderCraftPlayerPanel();
    assert.match(el('craft-job-state').textContent,/pausa/);
    assert.equal(el('craft-submit').disabled,false);
    assert.equal(el('craft-result-slot').children[0].draggable,true);
    ctx.stationJobs.clear();
    pending.push({defId:'box'});
    ctx.renderCraftPlayerPanel();
    assert.equal(ctx.selectedCraftRecipeId,'c');
    assert.equal(el('print-ready').hidden,false);
    assert.equal(el('print-output-icon').children.length,1);
    el('craft-collect').onclick();
    assert.deepEqual(collected,['desk']);
    pending[0].id='first';
    pending.push({id:'second',defId:'device'});
    ctx.collectCrafted=(source,id)=>collected.push([source,id]);
    ctx.renderCraftPlayerPanel();
    assert.equal(el('print-picker').hidden,false);
    el('print-prev').onclick();
    assert.equal(el('print-position').textContent,'2/2');
    ctx.renderCraftPlayerPanel();
    el('craft-collect').onclick();
    assert.deepEqual(collected[1],['desk','second']);
    el('print-next').onclick();
    assert.equal(el('print-position').textContent,'1/2');
    pending.pop();
    ctx.renderCraftPlayerPanel();
    assert.equal(el('print-picker').hidden,true);
    el('craft-back').onclick();
    assert.equal(el('craft-search').value,'medidor');
    assert.equal(ctx.selectedCraftRecipeId,'b');
    ctx.instances.deployed={ownerId:'p',defId:'device',location:{type:'world'}};
    ctx.instances.other={ownerId:'q',defId:'new'};
    ctx.defs.new={name:'Zeta',utility:'switch'};
    ctx.craftRecipes.z={id:'z',name:'Zeta',resultId:'new'};
    ctx.craftRecipes.old={id:'old',name:'Antigua',resultId:'missing'};
    ctx.defs.bad={name:'-P8Y9RCZ_1'};
    ctx.craftRecipes.bad={id:'bad',name:'Test',resultId:'bad'};
    tab.onclick();
    const rows=el('craft-recipes').children;
    assert.equal(rows.length,4);
    assert.equal(rows[0].children[2],'part');
    assert.equal(rows[1].children[2],'new');
    assert.equal(rows[2].textContent,'Ya tienes');
    assert.equal(rows[3].children[2],'device');
    ctx.instances.print={ownerId:'p',defId:'new',location:{work:{end:3000}}};
    assert.ok(!ctx.ownedCraftResults(2999).has('new'));
    assert.ok(ctx.ownedCraftResults(3000).has('new'));
    const saved=new Map();
    ctx.localStorage={setItem:(k,v)=>saved.set(k,v),getItem:k=>saved.get(k)};
    el('craft-search').value='medidor';
    el('craft-search').oninput();
    el('recipe-star').onclick();
    assert.equal(saved.get('craftFavorites:p'),'["b"]');
    el('craft-search').value='';
    el('favorite-filter').onclick();
    assert.equal(ctx.selectedCraftRecipeId,'b');
    el('craft-ingredients').children[0].onclick();
    assert.equal(ctx.selectedCraftRecipeId,'c');
    el('craft-back').onclick();
    assert.equal(ctx.selectedCraftRecipeId,'b');
    assert.equal(el('craft-recipes').children.length,2);
    ctx.stationReady=id=>id!=='far';
    for(const id of ['desk','desk2','far']) ctx.items[id]={id,craftStation:true};
    ctx.renderCraftPlayerPanel();
    el('printer-next').onclick();
    assert.equal(ctx.stationId,'desk2');
    assert.equal(ctx.selectedCraftRecipeId,'b');
    el('printer-next').onclick();
    assert.equal(ctx.stationId,'desk');
    el('recipe-star').onclick();
    assert.equal(saved.get('craftFavorites:p'),'[]');
    assert.equal(ctx.selectedCraftRecipeId,null);
});

test('Autoencendido al 20 % solo para los trabajos interrumpidos por energía',()=>{
    const ctx=vm.createContext({});
    const E=vm.runInContext(read('energy.js')+'\nEnergy;',ctx);
    const home={regulator:'r',sport:true,at:1000,value:1.5,max:50,regen:.5,jobs:{grow_g:7000,craft_d:41000},autoStart:{id:'relay',percent:20}};
    const state={character:{...home,jobs:{}},rooms:{home}};
    const records={
        g:{ownerId:'p',location:{type:'world',startAt:1000,stockAt:1000,unitMs:1200,readyAt:7000}},
        h:{ownerId:'p',location:{type:'world',pausedAt:2000,readyAt:7000}},
        other:{ownerId:'q',location:{pending:true,containerId:'d',work:{kind:'craft',start:1000,end:41000}}},
        manual:{ownerId:'p',location:{pending:true,containerId:'b',work:{kind:'recycle',manual:true,end:41000}}}
    };
    for(const id of ['a','b']) records[id]={ownerId:'p',location:{pending:true,containerId:'d',work:{kind:'craft',start:1000,end:41000}}};
    const path='playerInventoryState/p/energy/rooms/home';
    const before=E.advance(state,22999,'home').rooms.home;
    assert.equal(before.waiting.grow_g.at,3000);
    assert.deepEqual(Object.keys(before.jobs),[]);
    const stop=ctx.outagePatch(before,records,'p','home');
    assert.equal(stop['instances/items/g/location/pausedAt'],3000);
    records.g.location.pausedAt=records.a.location.work.pausedAt=records.b.location.work.pausedAt=3000;
    const saved={...state,rooms:{home:stop[path]}};
    const after=E.advance(JSON.parse(JSON.stringify(saved)),23000,'home').rooms.home;
    assert.equal(after.value,10);
    assert.equal(after.jobs.grow_g,27000);
    assert.equal(after.jobs.craft_d,61000);
    assert.equal(after.waiting,undefined);
    const resume=ctx.outagePatch(after,records,'p','home');
    assert.equal(resume['instances/items/g/location/stockAt'],21000);
    assert.equal(resume['instances/items/g/location/pausedAt'],null);
    assert.equal(resume['instances/items/h/location/pausedAt'],undefined);
    assert.equal(resume['instances/items/other/location/work/end'],undefined);
    for(const id of ['a','b']){
        assert.equal(resume['instances/items/'+id+'/location/work/end'],61000);
        assert.equal(resume['instances/items/'+id+'/location/work/pausedAt'],null);
    }
    const offline=E.advance(state,71000,'home').rooms.home;
    assert.equal(offline.value,7.75);
    assert.deepEqual(Object.keys(offline.jobs),[]);
    assert.equal(offline.outages.grow_g.shift,20000);
    assert.equal(offline.outages.craft_d.shift,20000);
    assert.equal(home.jobs.grow_g,7000);
});

test('El relé conserva varios ciclos offline y permite cancelar la espera o reanudar a mano',()=>{
    const E=powerDefaults.Energy;
    const home={regulator:'r',sport:true,at:1000,value:1.5,max:50,regen:.5,jobs:{grow_g:51000,recycle_d:51000},autoStart:{id:'relay',percent:30}};
    const state={character:{...home,jobs:{}},rooms:{home}};
    const saved=E.advance(state,60000,'home');
    assert.equal(saved.rooms.home.waiting.grow_g.at,53000);
    const offline=E.advance(JSON.parse(JSON.stringify(saved)),141000,'home').rooms.home;
    assert.equal(offline.outages.grow_g.shift,90000);
    assert.equal(offline.outages.recycle_d.shift,90000);
    assert.equal(offline.value,9);
    assert.deepEqual(Object.keys(offline.jobs),[]);
    const resumed=E.spend(saved,0,'grow_g',88000,'home');
    assert.equal(resumed.rooms.home.waiting.grow_g,undefined);
    assert.ok(resumed.rooms.home.waiting.recycle_d);
    const relay={id:'relay',ownerId:'p',utility:'restart',location:{type:'world'}};
    const data={character:state.character,rooms:{home:{...home,jobs:{}}}};
    const ctx=vm.createContext({myId:'p',activeDungeonId:'home',items:{relay},data,serverNow:()=>1000,
        tradingNow:false,commitInventory:u=>{
            data.rooms.home=u['playerInventoryState/p/energy/rooms/home'];
            relay.location.restartPercent=u['instances/items/relay/location/restartPercent'];
        }});
    delete data.rooms.home.autoStart;
    vm.runInContext(read('energy.js')+'\n'+read('production.js')+"\npowerState=data;powerOwner='p';",ctx);
    ctx.switchMachines('relay');
    assert.equal(data.rooms.home.autoStart.percent,20);
    ctx.setAutoStart('relay',50);
    assert.equal(data.rooms.home.autoStart.percent,50);
    data.rooms.home.waiting={grow_g:{at:1000,end:8000}};
    ctx.switchMachines('relay');
    assert.equal(data.rooms.home.waiting,undefined);
    assert.equal(data.rooms.home.autoStart,undefined);
    assert.equal(relay.location.restartPercent,50);
});

test('El modo ECO recalcula el tiempo en espera y apagar todo cancela el reinicio',()=>{
    const home={at:5000,value:1,max:100,regen:1,jobs:{},waiting:{grow_g:{at:4000,end:9000}},autoStart:{id:'relay',percent:20}};
    const data={character:{at:5000,value:100,max:100,regen:1},rooms:{home}};
    const items={
        g:{id:'g',ownerId:'p',renewable:true,location:{type:'world',startAt:4000,stockAt:4000,readyAt:9000,unitMs:1000,pausedAt:4000}},
        eco:{id:'eco',ownerId:'p',utility:'regulator',location:{type:'world'}},
        s:{id:'s',ownerId:'p',utility:'switch',location:{type:'world',switchedOn:true}}
    };
    const ctx=vm.createContext({Astra,myId:'p',activeDungeonId:'home',items,instances:items,data,
        serverNow:()=>5000,tradingNow:false,commitInventory:u=>{
            data.rooms.home=u['playerInventoryState/p/energy/rooms/home'];
            for(const [key,value] of Object.entries(u)){
                const path=key.split('/');
                if(path[0]==='instances') items[path[2]].location[path[4]]=value;
            }
        }});
    vm.runInContext(read('energy.js')+'\n'+read('production.js')+"\npowerState=data;powerOwner='p';roomPowerReady=true;",ctx);
    ctx.regulateMachines('eco','Eco');
    assert.equal(data.rooms.home.waiting.grow_g.end,14000);
    assert.equal(powerDefaults.Energy.advance(data,24000,'home').rooms.home.jobs.grow_g,34000);
    ctx.switchMachines('s');
    assert.equal(data.rooms.home.waiting,undefined);
    assert.equal(data.rooms.home.autoStart.percent,20);
    assert.equal(powerDefaults.Energy.advance(data,24000,'home').rooms.home.jobs.grow_g,undefined);
});

test('La Baba de neón golpea, canaliza y espera un minuto desde su muerte',()=>{
    let now=200000,casts=0;
    const player={id:'p',health:100,mesh:{},x:1,z:0};
    const def=Astra.npcs['astra-npc-baba'];
    const enemy={id:'spawn_b',defId:def.id,spawnItemId:'b',health:10,x:0,z:0};
    const spawn={id:'b',npcId:def.id,npcInterval:15,location:{type:'world',lastSpawnEventAt:10000}};
    const ctx=vm.createContext({gameReady:true,myId:'p',players:{p:player},items:{b:spawn},enemies:{spawn_b:enemy},
        npcDefs:Astra.npcs,Date:{now:()=>now},serverNow:()=>now,Dungeon:{host:()=> 'p',highestThreat:()=>null},
        npcLastDamageCleanup:now,npcChaseSince:{},npcLastHitAt:{},npcLastAttack:{},tickLoot(){},
        worldItemElev:()=>0,getEnemySpeedFactor:()=>1,terrainHeightAt:()=>0,nearestSafeNpcPoint:p=>p,
        npcVisionRadius:()=>8,npcOuterVisionRadius:()=>8,npcLineBlocked:()=>false,
        beginMechanic:()=>{casts++;return true},mitigateDamage:d=>d,shieldChange:(p,t,d)=>({...p,health:p.health-d}),
        publishDamageNumber(){},catalogReady:true,npcCatalogReady:true,claimEnemyLoot(){},normalizeNpcLoot:()=>[],
        npcLootPending:new Set(),db:{ref:path=>({
            transaction:fn=>Object.assign(player,fn(player)),remove:()=>delete ctx.enemies.spawn_b,
            update:u=>{
                if(path) return Object.assign(enemy,u);
                for(const [key,v] of Object.entries(u)){
                    if(key.endsWith('/deathAt')) enemy.deathAt=v;
                    else if(key.endsWith('/lastSpawnEventAt')) spawn.location.lastSpawnEventAt=v;
                    else ctx.enemies.spawn_b=v;
                }
            }})}});
    vm.runInContext(game.slice(game.indexOf('function separateNpc('),game.indexOf('function npcNextStep('))+
        game.slice(game.indexOf('function npcTick('),game.indexOf('function connectNPCs(')),ctx);
    ctx.npcTick();
    assert.equal(enemy.lastAttackKind,'punch');
    assert.equal(player.health,100-def.damage);
    now+=400;ctx.npcTick();
    assert.equal(casts,1);
    enemy.health=0;
    ctx.npcTick();
    assert.equal(spawn.location.lastSpawnEventAt,now);
    now+=1200;ctx.npcTick();
    assert.ok(!ctx.enemies.spawn_b);
    now=enemy.deathAt+59999;ctx.npcLastDamageCleanup=now;ctx.npcTick();
    assert.ok(!ctx.enemies.spawn_b);
    now++;ctx.npcTick();
    assert.equal(ctx.enemies.spawn_b.defId,def.id);
});

test('La corriente conserva los tramos compartidos, respeta pausas y señala el potenciador correcto',()=>{
    const ctx=vm.createContext({});
    const walls=read('walls.js');
    vm.runInContext(walls.slice(walls.indexOf('const cableGrid='),walls.indexOf('const wiredTiles='))+
        '\nthis.grid=cableGrid;',ctx);
    const node=(key,fields)=>({key,item:{ownerId:'p',location:{},...fields}});
    const battery=node('b',{battery:true}),press=node('p',{craftStation:true});
    const well=node('w',{renewable:true,collectInto:'agua'});
    const nodes=[battery,press,well,node('cold',{boostTarget:'agua'}),node('plants',{boostTarget:'brote'})];
    const trunk=ctx.cableEdge('b','fork',true),printer=ctx.cableEdge('fork','p',true);
    const water=ctx.cableEdge('fork','w',true),cold=ctx.cableEdge('w','cold',true);
    ctx.cableEdge('w','plants',true);
    const flow=()=>ctx.cableFlow(ctx.grid,nodes);
    assert.equal(flow().size,0);
    press.running=true;
    assert.equal(flow().size,2);
    assert.equal(flow().get(printer),'fork');
    well.running=well.boosted=true;
    assert.equal(flow().size,4);
    assert.equal(flow().get(cold),'cold');
    press.running=false;
    assert.ok(!flow().has(printer));
    assert.equal(flow().get(trunk),'b');
    assert.equal(flow().get(water),'fork');
    well.running=false;
    assert.equal(flow().size,0);
});

test('ECO tiñe ambas mitades y conserva el celeste en reposo hasta volver al modo normal',()=>{
    const ctx=vm.createContext({items:{r:{ownerId:'p',utility:'regulator',location:{type:'world'}},
        d:{ownerId:'p',craftStation:true,location:{type:'world'}}},stationJobs:new Map(),currentRoomPower:()=>({regulator:'r'})});
    const walls=read('walls.js');
    vm.runInContext(walls.slice(walls.indexOf('const cableGrid='),walls.indexOf('const wiredTiles='))+
        "\ncableGrid.nodes=[['r','0'],['d','1']];this.edge=cableEdge('0','1',true);",ctx);
    for(const key of ['0','1']) ctx.edge.parts.push({key,start:0,end:24,rgb:{set:r=>({r})},
        colors:{setXYZ(i,r){this[i]=r}}});
    const working=new Set(['d']);
    ctx.updateCableFlow(working,1000);
    for(const part of ctx.edge.parts) assert.ok([0x68eaff,0xf0fdff].includes(part.colors[0]));
    ctx.stationJobs.set('d',{pausedAt:1020});
    ctx.updateCableFlow(working,1100);
    for(const part of ctx.edge.parts) assert.equal(part.colors[0],0x459ecb);
    ctx.currentRoomPower=()=>({});
    ctx.updateCableFlow(working,1200);
    for(const part of ctx.edge.parts) assert.equal(part.colors[0],0xfab142);
});

test('El contador muestra el ajuste del regulador activo',()=>{
    const hud={},home={max:100,value:35,at:1000,regen:1,jobs:{},regulator:'r'};
    const ctx=vm.createContext({playerReady:true,myId:'p',players:{p:{}},activeDungeonId:'home',
        state:{character:{...home},rooms:{home}},performance:{now:()=>1000},serverNow:()=>1000,
        document:{getElementById:()=>hud},myRef:{update(){}},updateHealthBar(){},passiveEnergyRate:0});
    vm.runInContext(read('energy.js')+"\npowerState=state;powerOwner='p';renderEnergyBar=()=>{};updateEnergy();",ctx);
    assert.match(hud.textContent,/-60% ⚡ 35\/100/);
    delete home.regulator;
    vm.runInContext('nextPowerFrame=0;updateEnergy()',ctx);
    assert.ok(hud.textContent.startsWith('⚡ 35/100'));
});

test('El estabilizador conserva la primera prioridad y la antena deja de aportar sin enlace',()=>{
    const {Energy}=powerDefaults;
    const pool={at:0,max:100,value:11,regen:0,stabilizer:'s',priority:['p'],
        jobs:{craft_p:50000,grow_b:50000}};
    const state={character:{at:0,max:100,value:100,regen:0},rooms:{home:pool}};
    const after=Energy.advance(state,2000,'home').rooms.home;
    assert.equal(after.jobs.craft_p,50000);
    assert.ok(after.outages.grow_b);
    Object.assign(pool,{jobs:{},links:1,linkUntil:1000,standby:.01});
    assert.ok(Math.abs(Energy.advance(state,2000,'home').rooms.home.value-11.18)<1e-6);
});

test('Dos antenas no comparten enemigo y descartan objetivos fuera de alcance',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('technology.js'),ctx);
    const antennas=['a','b'].map(id=>({id,location:{x:0,z:0}}));
    const targets=[{id:'n',x:1,z:0,health:3},{id:'far',x:7,z:0,health:2}];
    const links=ctx.antennaTargets(antennas,targets);
    assert.equal(links.size,1);
    assert.equal(links.get('a'),'n');
    targets[1].x=4;
    assert.equal(ctx.antennaTargets(antennas,targets).size,2);
});

test('Cada mejora tiene una máquina propia y las sobrantes quedan apagadas',()=>{
    const machine=id=>({id,craftStation:true,ownerId:'p',location:{type:'world'}});
    const mod=id=>({id,boostTarget:'print',ownerId:'p',location:{type:'world'}});
    const list={a:machine('a'),b:machine('b'),u:mod('u')};
    assert.equal(Astra.productionFactor(list.a,list),.8);
    assert.equal(Astra.productionFactor(list.b,list),1);
    list.v=mod('v');list.w=mod('w');
    assert.equal(Astra.boostPartner(list.v,list),list.b);
    assert.equal(Astra.boostPartner(list.w,list),undefined);
});
test('El consumo de módulos termina exactamente con cada trabajo incluso sin conexión',()=>{
    const {Energy}=powerDefaults;
    const pool={regulator:'r',sport:true,at:0,max:100,value:80,regen:0,controls:1,boosters:{craft_p:true},jobs:{craft_p:1000,grow_b:2000}};
    const state={character:{at:0,max:100,value:100,regen:0},rooms:{home:pool}};
    const after=Energy.advance(state,60000,'home').rooms.home;
    assert.ok(Math.abs(after.value-(80-1.27-.635))<1e-6);
    assert.equal(Energy.usage(after),0);
});
test('Visitas escalonadas, ofertas válidas y armaduras de nivel 1 a 30',()=>{
    const ctx=vm.createContext({Dungeon:rules});
    vm.runInContext(read('assets/armor/catalog.js')+'\n'+read('gear.js'),ctx);
    const catalog={...ctx.withStarterGear({}),...Astra.catalog};
    const V=vm.runInNewContext(read('social.js')+';Visitors');
    assert.equal(V.schedule(0,2,()=>0).at,600000);
    assert.equal(V.schedule(0,2,()=>.99999).at,900000);
    for(let level=1;level<=30;level++) for(let i=0;i<5;i++){
        const offers=V.offers(i,level,catalog,Astra);
        assert.ok(offers.length);
        for(const o of offers){
            if(o.take) assert.ok(catalog[o.take]);
            if(o.give) assert.ok(catalog[o.give]);
            if(i===1){
                const d=catalog[o.give];
                assert.ok(d.armorPart && d.levelReq<=level && d.levelReq>=level-4);
                assert.ok(o.cost<=[200,500,900,1400,2000,2700][Math.floor((level-1)/5)]);
            }
        }
    }
});
test('El reciclaje a mano descuenta una unidad y jamás permite usar la bandeja de depósito',()=>{
    const ore={id:'ore',ownerId:'p',defId:'astra-mena',stackCount:3,slot:1,location:{type:'inventory'}};
    let changes;
    const ctx=vm.createContext({Astra,items:{ore},instances:{ore},myId:'p',tradingNow:false,serverNow:()=>100,
        containerContents:()=>[],isInventoryBagItem:()=>true,slotOf:e=>e.slot,showToast:assert.fail,
        scheduleRenderUI(){},makeCraftInstance:(defId,location,slot)=>({id:'out',data:{defId,location,slot}}),
        commitInventory:updates=>{changes=updates;}});
    vm.runInContext(read('production.js'),ctx);
    assert.equal(ctx.storeInRecycler('manual_p',0,ore,2),false);
    ctx.toggleManualRecycle();ctx.recycleByHand('ore');
    assert.equal(changes['instances/items/ore/stackCount'],2);
    assert.equal(changes['instances/items/out'].location.work.end,30100);
});

function visitorRoom(firstVisit=false){
    const nodes=[],models={},listeners={},scene=new Set(),storage=new Map();
    if(!firstVisit) storage.set('astra.visits.p',JSON.stringify(Array.from({length:5},(_,index)=>({index,at:620000+index*1000,until:1211000}))));
    let now=10000;
    class Node {
        constructor(){this.children=[];this.style={};nodes.push(this);}
        append(el){this.children.push(el);}
        replaceChildren(){this.children=[];}
        remove(){this.removed=true;}
        focus(){} blur(){} setAttribute(){} contains(){return false;}
    }
    class Point{
        set(x,y,z){Object.assign(this,{x,y,z});return this;}
        project(){return this.set(0,0,0);}
    }
    class Group{
        constructor(){this.position=new Point();this.rotation={};this.scale={setScalar:n=>this.size=n};}
        add(){} traverse(){}
    }
    const chat={on:(type,fn)=>listeners[type]=fn,off(){},child:id=>({set:async msg=>listeners.child_added({key:id,val:()=>msg})})};
    const ctx=vm.createContext({
        document:{body:new Node(),getElementById:()=>new Node(),createElement:()=>new Node(),querySelector:()=>null},
        window:{addEventListener:(type,cb)=>listeners[type]=cb},setTimeout(){},camera:{},innerWidth:800,innerHeight:600,
        localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},
        THREE:{Vector3:Point,Group,SkeletonUtils:{clone:()=>({})},AnimationMixer:class{update(){}stopAllAction(){}}},
        scene:{add(root){scene.add(root);root.parent={remove:r=>scene.delete(r)};}},
        visitorActor(design){
            const root=new Group();
            root.suit=design;
            return {root,dispose(){},play(){}};
        },isStartScreenOpen:()=>false,serverNow:()=>now,
        myId:'p',players:{p:{x:1,z:1,level:1},q:{x:1,z:2}},activeDungeonId:'home_p',playerReady:true,
        db:{ref:path=>{assert.equal(path,'runtime/chat');return chat;}},Dungeon:rules,defs:Astra.catalog,Astra,
        items:{},getZoneItems:()=>[],isInventoryBagItem:()=>true,floorTiles:{},terrainHeightAt:()=>0,npcPathCache:{},tradingNow:false,
        pointerOnCanvas:true,sight:null,raycaster:{ray:{distanceSqToSegment:()=>.2}},setItemTooltip(){},
        placeTargetRing:(ring,actor)=>({visible:!!actor}),findBagStack:()=>null,freeBagSlots:()=>[1],
        visitorReputation:{},visitorMissions:{},craftSquare:(id,count)=>({id,count,className:'slot'}),
        makeCraftInstance:defId=>({id:'item',data:{defId}}),commitInventory:(updates,done)=>{
            assert.equal(updates['playerInventoryState/p/visitorReputation/Vega'],(ctx.visitorReputation.Vega||0)+1);
            done();
        },scheduleRenderUI(){},showToast(){},
        CELL_SIZE:2,lockedFloor:()=>false,blockedByHitbox:()=>false,npcLineBlocked:()=>false,
        npcNextStep:(actor,x,z)=>({x,z})
    });
    Object.assign(ctx,{tileKey:(x,z)=>x+'_'+z,worldItemMeshes:{},worldItemStatus:()=>({busy:false})});
    vm.runInContext(read('desert.js')+';'+read('expedition.js')+';'+read('social.js'),ctx);
    return {nodes,models,listeners,scene,storage,ctx,advance(ms){now+=ms;ctx.updateSocial(now);},setTime(value){now=value;}};
}

test('Iria explica los encargos antes de que cruce la primera visita',()=>{
    const {ctx,scene,nodes,advance,storage}=visitorRoom(true);
    ctx.Arrival={visitGuide:()=>'ready'};
    ctx.nearestSafeNpcPoint=p=>p;
    ctx.players.p.health=100;
    ctx.floorTiles={'0_0':1,'1_0':1};
    ctx.items.gate={id:'gate',ownerId:'p',utility:'airlock',location:{type:'world',x:1,z:-1}};
    advance(0);
    advance(901000);
    assert.deepEqual([...scene].map(a=>a.suit),['Fenix']);
    const [marker,bubble]=nodes.find(n=>n.className==='visit-intro').children;
    assert.equal(marker.textContent,'!');
    marker.onclick();
    const next=bubble.children.at(-1);
    for(let i=0;i<3;i++) next.onclick();
    assert.match(bubble.children[1].textContent,/reputación/);
    advance(15000);
    assert.equal(scene.size,1);
    next.onclick();
    assert.equal(storage.get('astra.visits.p.radio'),'done');
    assert.equal(scene.size,0);
    advance(3001);
    assert.equal(scene.size,1);
    assert.notEqual([...scene][0].suit,'Fenix');
});

test('/change no publica mensajes y solo el administrador accede al tablero',()=>{
    const {ctx,nodes,listeners,advance}=visitorRoom();
    advance(0);
    const commands=[];
    ctx.LocalChanges={run:async text=>commands.push(text)};
    const input=nodes.find(n=>n.className==='room-chat');
    const enter=()=>listeners.keydown({key:'Enter',target:{},preventDefault(){},stopImmediatePropagation(){}});
    for(const admin of [false,true]){
        ctx.isAdmin=admin;
        for(const command of ['/change','/change revisar luces']){
            enter();input.value=command;enter();
            assert.ok(!nodes.some(n=>n.textContent===command));
        }
    }
    assert.deepEqual(commands,['','revisar luces']);
});

test('Los cinco visitantes pueden coincidir, cerrar conserva la visita y Finalizar despide solo a uno',()=>{
    const {nodes,models,listeners,scene,storage,ctx,setTime}=visitorRoom();
    let now=10000;
    const update=ctx.updateSocial;
    ctx.updateSocial=time=>{setTime(time);update(time);};
    ctx.updateSocial(now);
    assert.equal(scene.size,0);
    now+=901000;ctx.updateSocial(now);
    assert.equal(scene.size,0,'sin escotilla las visitas esperan afuera');
    ctx.floorTiles={'0_0':1};
    ctx.items.gate={id:'gate',ownerId:'p',utility:'airlock',location:{type:'world',x:1,z:-1}};
    const advance=ms=>{now+=ms;ctx.updateSocial(now);};
    advance(1001);
    assert.equal(scene.size,1);
    assert.equal([...scene][0].position.z,-3);
    advance(1400);
    assert.equal([...scene][0].position.z,-1);
    assert.equal(ctx.clickVisitor(),false);
    advance(11400);
    assert.equal([...scene][0].position.z,1);
    for(let i=0;i<4;i++){advance(1001);advance(12800);}
    assert.equal(scene.size,5);
    assert.deepEqual(new Set([...scene].map(g=>g.suit)),new Set(['Cosmos','Bastion','Cobre','Junco','Eclipse']));
    now=1091000;ctx.updateSocial(now);
    assert.equal(scene.size,5);
    let power=true;
    ctx.shelterLightsOn=()=>power;
    advance(1);
    power=false;
    advance(1);
    const reactions=pattern=>nodes.filter(n=>n.className==='room-bubble' && pattern.test(n.textContent)).length;
    assert.equal(reactions(/Se cortó|Apagón|a oscuras/),5);
    power=true;
    advance(1);
    assert.equal(reactions(/Volvió|Tenemos energía|Qué alegría/),5);
    ctx.sight={visible:()=>false};
    assert.equal(ctx.hoverVisitor(),false);
    assert.equal(ctx.clickVisitor(),false);
    ctx.sight=null;
    assert.ok(ctx.hoverVisitor());
    assert.ok(ctx.clickVisitor());
    const shop=nodes.find(n=>n.className==='visit-shop'),[actions,content]=shop.children;
    const labels=content.children.find(n=>n.className==='visit-headings');
    assert.deepEqual(labels.children.map(n=>n.textContent),['Entregas','Recibes']);
    const offers=()=>content.children.filter(n=>n.className==='visit-offer');
    assert.equal(offers().length,2);
    const purchased=offers()[0].children[2].children[0].id;
    offers()[0].onclick();
    assert.equal(offers().length,1);
    assert.notEqual(offers()[0].children[2].children[0].id,purchased);
    assert.equal(ctx.visitorReputation.Vega,1);
    actions.children.find(n=>n.className==='visit-close').onclick();
    assert.equal(scene.size,5);
    ctx.clickVisitor();
    assert.equal(offers().length,1);
    offers()[0].onclick();
    assert.equal(offers().length,0);
    assert.equal(scene.size,5);
    const card=()=>content.children.find(n=>n.className==='visit-mission');
    const missionButton=()=>actions.children.find(n=>n.className==='visit-accept');
    const commits=[];
    ctx.commitInventory=(updates,ok,msg,cost)=>{commits.push({updates,cost});ok();};
    vm.runInContext(game.slice(game.indexOf('function progressPatch('),game.indexOf('async function resetCharacterLevel(')),ctx);
    assert.equal(missionButton().textContent,'Aceptar misión');
    missionButton().onclick();
    assert.equal(commits.length,1);
    assert.ok(commits[0].updates['playerInventoryState/p/visitorMissions/Vega'].active);
    ctx.visitorMissions=JSON.parse(JSON.stringify(ctx.visitorMissions));
    ctx.updateSocial(now);
    assert.ok(nodes.some(n=>n.className==='quest-marker' && n.hidden));
    assert.ok(nodes.some(n=>n.textContent?.includes('Misiones activas')));
    const submit=missionButton().onclick;
    submit();
    assert.equal(commits.length,1);
    const task=ctx.visitorMissions.Vega.active;
    ctx.getZoneItems=()=>task.need.map((req,i)=>({id:'part'+i,defId:req.id,stackCount:req.qty+1}));
    ctx.isInventoryBagItem=()=>true;
    now+=1001;ctx.updateSocial(now);
    const marker=nodes.find(n=>n.className==='quest-marker' && n.textContent==='?');
    assert.ok(marker && !marker.hidden);
    ctx.isInventoryBagItem=()=>false;
    now+=1001;ctx.updateSocial(now);
    assert.ok(marker.hidden);
    ctx.isInventoryBagItem=()=>true;
    now+=1001;ctx.updateSocial(now);
    assert.equal(marker.hidden,false);
    submit();submit();
    ctx.updateSocial(now);
    assert.ok(marker.hidden);
    assert.equal(commits.length,2);
    const payout=commits[1];
    assert.equal(payout.cost,-task.credits);
    assert.equal(payout.updates['playerInventoryState/p/progress'].xp,task.xp);
    assert.equal(payout.updates['players/p/xp'],task.xp);
    assert.equal(payout.updates['instances/items/part0/stackCount'],1);
    assert.equal(payout.updates['instances/items/part1/stackCount'],1);
    assert.equal(ctx.visitorMissions.Vega.done,1);
    assert.equal(ctx.visitorReputation.Vega,4);
    assert.equal(card(),undefined);
    ctx.floorTiles={'0_0':1,'1_0':1};
    ctx.items.gate.location.x=3;
    const departing=[...scene][0];
    nodes.filter(n=>n.textContent==='Finalizar').at(-1).onclick();
    assert.equal(scene.size,5);
    assert.ok(nodes.some(n=>n.textContent==='¡Hasta la próxima!'));
    now+=1500;ctx.updateSocial(now);
    assert.equal(departing.position.x,3);
    now+=200;ctx.updateSocial(now);
    now+=1200;ctx.updateSocial(now);
    assert.equal(scene.size,5);
    advance(12800);
    assert.equal(scene.size,4);
    ctx.playerReady=false;ctx.updateSocial(now);
    assert.equal(scene.size,0);
    ctx.playerReady=true;ctx.updateSocial(now);
    advance(12800);
    for(let i=0;i<3;i++){advance(1001);advance(12800);}
    assert.equal(scene.size,4);
    const event={key:'Enter',target:{},preventDefault(){},stopImmediatePropagation(){}};
    listeners.keydown(event);
    const input=nodes.find(n=>n.className==='room-chat');
    assert.equal(input.hidden,false);
    input.value='¡Hola!';listeners.keydown(event);
    assert.ok(nodes.some(n=>n.textContent==='¡Hola!'));
    listeners.child_added({key:'q',val:()=>({text:'Hola de vuelta',at:now})});
    const bubble=nodes.find(n=>n.textContent==='Hola de vuelta');
    assert.ok(bubble);
    now+=6100;ctx.updateSocial(now);
    assert.ok(bubble.removed);
    ctx.floorTiles={'0_0':1,'1_0':1,'2_0':1,'3_0':1,'4_0':1};
    ctx.items.printer={id:'printer',craftStation:true,location:{type:'world',x:11,z:1}};
    now+=15000;ctx.updateSocial(now);
    now+=500;ctx.updateSocial(now);
    assert.ok([...scene].some(v=>v.position.x===9));
    assert.ok(!nodes.some(n=>n.textContent?.includes('esta impresora')));
    ctx.clickVisitor();
    now=1211100;ctx.updateSocial(now);
    assert.ok(nodes.some(n=>n.textContent?.includes('vendré la próxima')));
    assert.equal(shop.hidden,false);
    for(let i=0;i<55;i++) advance(1000);
    assert.equal(scene.size,1);
    now+=901000;ctx.updateSocial(now);
    assert.ok(scene.size<=2);
});

test('Reciclaje manual: dos caminatas congelan la barra y solo cuentan los 30 s quieto',()=>{
    let now=1000,moving=false,writes=0;
    const work={manual:true,kind:'recycle',start:1000,end:31000,inputs:[]};
    const out={id:'out',ownerId:'p',location:{type:'container',containerId:'manual_p',pending:true,work}};
    const button={style:{setProperty(k,v){this[k]=v;},removeProperty(k){delete this[k];}}},status={};
    const actor={x:0,z:0};
    const ctx=vm.createContext({myId:'p',players:{p:actor},instances:{out},serverNow:()=>now,
        playerReady:true,tradingNow:false,updateMovement(){if(moving) actor.x++;},
        document:{getElementById:id=>id==='manual-recycle'?button:status},
        db:{ref:()=>({update:async changes=>{
            writes++;
            out.location.work=changes['instances/items/out/location/work'];
            ctx.restoreStationJobs(now);
        }})}});
    vm.runInContext(read('production.js')+game.slice(game.indexOf('function moveAndRecycle()'),game.indexOf('function updateMovement()')),ctx);
    ctx.restoreStationJobs();
    now=8500;moving=true;ctx.moveAndRecycle();
    now=38500;ctx.moveAndRecycle();
    assert.equal(button.style['--progress'],'25.00%');
    assert.equal(status.textContent,'En pausa');
    assert.equal(writes,1);
    moving=false;ctx.moveAndRecycle();
    now=46000;moving=true;ctx.moveAndRecycle();
    now=51000;moving=false;ctx.moveAndRecycle();
    assert.equal(button.style['--progress'],'50.00%');
    assert.equal(writes,4);
    now=52000;ctx.moveAndRecycle();
    assert.equal(status.textContent,'Reciclando…');
    assert.equal(out.location.work.end,66000);
    assert.equal(ctx.stationOutputReady('manual_p',65999),false);
    ctx.restoreStationJobs(66000);
    ctx.renderManualRecycle(66000);
    assert.equal(status.hidden,true);
    assert.equal(button.textContent,'GUARDANDO MATERIALES…');
});

test('Inicio: versión y correcciones separadas de los consejos',()=>{
    const createElement=tag=>({tag,children:[],append(...els){this.children.push(...els);}});
    const panel=createElement('aside');
    const ctx=vm.createContext({document:{createElement,addEventListener(){}}});
    vm.runInContext(read('updates.js'),ctx);
    ctx.renderWelcomeReleases(panel);
    const first=panel.children[0];
    assert.equal(first.tag,'details');
    assert.equal(first.open,true);
    assert.equal(first.children[0].textContent,'Release '+JSON.parse(read('package.json')).version);
    assert.equal(first.children[1].textContent,'Cambios');
    assert.equal(first.children[3].textContent,'Correcciones');
    assert.ok(ctx.astraTips.length>1);
});

test('El enemigo apuntado gana al más cercano solamente si sigue vivo y dentro del cono',()=>{
    const ctx=vm.createContext({myId:'p',players:{p:{x:0,z:0}},enemies:{near:{x:1,z:0,health:1},far:{x:6,z:0,health:1}},
        AIM_RANGE:8,AIM_ANGLE:.3,Dungeon:rules,sight:null,enemyMeshes:{},getEnemyHitRadius:()=>0,
        getEnemyHitboxBox:()=>null,pressedEnemyId:null});
    vm.runInContext(game.slice(game.indexOf('function isTargetInCone('),game.indexOf('function cooldownReadyAt(')),ctx);
    const choose=()=>ctx.getTargetInCone({x:1,z:0},{targetMode:'charge'}).id;
    assert.equal(choose(),'near');
    ctx.pressedEnemyId='far';
    assert.equal(choose(),'far');
    ctx.enemies.far.z=5;
    assert.equal(choose(),'near');
    ctx.enemies.far.z=0;ctx.enemies.far.health=0;
    assert.equal(choose(),'near');
});

test('Se separan las llegadas vencidas sin extender una visita en curso',()=>{
    const V=vm.runInNewContext(read('social.js')+';Visitors');
    const now=900000;
    const saved=V.people.map((_,index)=>({index,at:5000+index*20}));
    saved[1].until=now+40000;
    const plans=V.schedules(now,saved);
    assert.equal(plans[1].until,now+40000);
    const pending=plans.filter(p=>!p.until);
    for(let i=1;i<pending.length;i++) assert.ok(pending[i].at-pending[i-1].at>=120000);
    assert.equal(V.stay,300000);
});

// Reproducir la actualización agrupada de mochila tras la confirmación de Firebase.
function simulateReceipt(ctx,before){
    vm.runInContext(game.slice(game.indexOf('let bagSnapshot=null;'),game.indexOf('function showBagReceipts(')),ctx);
    ctx.trackBagReceipts(before);
    ctx.trackBagReceipts(Object.values(ctx.universalBag));
    ctx.announceBagGains();
}

test('Los avisos de obtención esperan la compra y muestran cantidades sin repetir equipo ni bolsas',()=>{
    const shown=[];
    const ctx=vm.createContext({myId:'p',players:{p:{x:2,z:3,y:0}},scene:{},document:{hidden:false},
        damageSprites:[],tradingNow:false,defs:{iron:{name:'Hierro'},helm:{name:'Casco'}},
        spawnDamageNumberSprite:(x,y,z,label)=>shown.push(label)});
    vm.runInContext(game.slice(game.indexOf('let bagSnapshot=null;'),game.indexOf('function showBagReceipts('))+
        game.slice(game.indexOf('function spawnPickupReceived('),game.indexOf('function damageNumberLabel(')),ctx);
    const ore={id:'stack',defId:'iron',stackCount:2},hat={id:'hat',defId:'helm'};
    function receive(list){ctx.trackBagReceipts(list);ctx.announceBagGains();ctx.displayPickupQueue();}
    receive([ore]);
    ctx.tradingNow=true;
    receive([ore,hat]);
    ctx.tradingNow=false;
    receive([ore]);
    assert.deepEqual(shown,[]);
    receive([hat,{...ore,stackCount:5}]);
    receive([{...hat,equipped:true},ore,{...ore,id:'split',stackCount:3}]);
    assert.deepEqual(shown,['+1 × Casco','+3 × Hierro']);
});

test('Caja abierta: pila entera, separación con Shift y doble clic antes de equipar o consumir',()=>{
    const panel={hidden:false},writes=[],messages=[];
    const box={id:'box',containerSlots:2,ownerId:'p',location:{type:'world'}};
    const ore={id:'ore',instId:'ore',defId:'plate',stackable:true,stackCount:9,ownerId:'p',slot:0};
    const coat={id:'coat',ownerId:'p',slot:1,armorPart:'torso',armorDesign:'Cobre'};
    const potion={id:'med',ownerId:'p',slot:2};
    const stored={...ore,id:'stored',slot:1,stackCount:4,location:{type:'container',containerId:'box'}};
    const items={box,ore,coat,med:potion,stored};
    let data,answer,consumed=0;
    const ctx=vm.createContext({items,myId:'p',selectedWorldItemId:'box',CONSUMABLE_SLOTS:4,draggingItemId:null,
        document:{getElementById:()=>panel,createElement:()=>({dataset:{},appendChild(){},addEventListener(k,f){this[k]=f;}})},
        applySlotBackground(){},appendSlotIcon(){},setItemTooltip(){},showToast:m=>messages.push(m),
        isCapsule:o=>o===potion,useCapsule:()=>consumed++,prompt:()=>answer,
        db:{ref:()=>({push:()=>({key:'split'}),update:patch=>writes.push(patch)})}});
    const section=(a,b)=>game.slice(game.indexOf(a),game.indexOf(b,game.indexOf(a)));
    vm.runInContext(section('function stackQuantity(','function statsText(')+
        section('const SLOT_HARD_MAX','function copyShopItemToZone(')+section('function handleDrop(','function runtimeItem('),ctx);
    const event={preventDefault(){},stopPropagation(){},dataTransfer:{setData:(k,v)=>data=v,getData:()=>data}};
    const cell=o=>ctx.makeSlot(o,o.slot,'bag','bag',true);
    const src=cell(ore),dest=ctx.makeSlot(null,0,'container','container',false);
    assert.equal(src.contextmenu,undefined);
    src.dragstart(event);dest.drop(event);
    assert.equal(writes[0]['instances/items/ore/location'].containerId,'box');
    assert.equal(writes[0]['instances/items/ore/stackCount'],undefined);
    src.dragstart({...event,shiftKey:true});answer=null;dest.drop(event);
    assert.equal(writes.length,1);
    answer='3';dest.drop(event);
    assert.equal(writes[1]['instances/items/ore/stackCount'],6);
    assert.equal(writes[1]['instances/items/split'].stackCount,3);
    ctx.recycleMachine='r';
    items.r={id:'r',recycler:true};
    let recycled;
    ctx.quickRecycle=item=>recycled=item.id;
    src.dblclick(event);
    assert.equal(recycled,ore.id);
    assert.equal(writes.length,2);
    ctx.recycleMachine=null;
    src.dblclick(event);
    assert.equal(writes[2]['instances/items/stored/stackCount'],13);
    cell(coat).dblclick(event);
    assert.equal(writes[3]['instances/items/coat/location'].containerId,'box');
    assert.equal(writes[3]['instances/items/coat/equipped'],false);
    cell(potion).dblclick(event);
    assert.equal(writes[4]['instances/items/med/location'].containerId,'box');
    items.extra={id:'extra',slot:0,location:stored.location};
    cell(potion).dblclick(event);
    assert.equal(writes.length,5);
    assert.match(messages.at(-1),/llena/);
    assert.equal(consumed,0);
    panel.hidden=true;
    cell(potion).dblclick(event);
    assert.equal(consumed,1);
});

test('Vida baja: descarta el pulso fallido y recalcula sin pisar el daño ni la curación concurrente',async()=>{
    const p={id:'p',role:'tanque',level:2,health:28,maxHealth:100,activePassives:{a:true}};
    let now=10000,hp=28,attempts=0;
    const numbers=[],writes=[],warnings=[];
    const ctx=vm.createContext({Dungeon:rules,Astra,myId:'p',players:{p},serverNow:()=>now,console:{warn(){}},
        auraDevices:[],sight:{visible:()=>true,setBonus(){}},scheduleRenderUI(){},showToast:msg=>warnings.push(msg),
        document:{createElement:()=>({}),getElementById:()=>({replaceChildren(){}})},
        spawnDamageNumberSprite:(x,y,z,label)=>numbers.push(label),
        db:{ref:()=>({transaction:async fn=>{
            if(++attempts===1){hp=p.health=20;throw Error('maxretry');}
            const next=fn(hp);
            if(next===undefined) return {committed:false};
            hp=p.health=next;
            writes.push(hp);
            return {committed:true,snapshot:{val:()=>hp}};
        }})}});
    vm.runInContext(read('services.js')+'\n'+game.slice(game.indexOf('let nextAuraCheck='),game.indexOf('function connectEffects()'))+
        "\nroleSpells=[{id:'a',name:'Recuperación',kind:'skill',passive:true,skillRole:'tanque',passiveCondition:'wounded',passiveStat:'healthRegen',passiveValue:4}];",ctx);
    async function tick(){ctx.updateDecorAuras(p);await new Promise(resolve=>setImmediate(resolve));now+=1000;}
    await tick();await tick();await tick();
    assert.deepEqual(writes,[24,28]);
    assert.deepEqual(numbers,['+4','+4']);
    assert.equal(attempts,3);
    assert.equal(warnings.length,1);
    p.health=20;hp=90;await tick();
    hp=0;await tick();
    assert.deepEqual(writes,[24,28]);
});


test('Impresora: dos recetas descuentan materiales al confirmar y comparten un único consumo',async()=>{
    let now=1000;
    const room={value:100,max:100,at:now,regen:1,jobs:{}};
    const state={rooms:{home:room},character:{...room}};
    const instances={ore:{id:'ore',defId:'ore',ownerId:'p',slot:0,stackable:true,stackCount:3,location:{type:'inventory'}}};
    const ctx=vm.createContext({Astra,Dungeon:rules,myId:'p',state,activeDungeonId:'home',instances,
        items:{desk:{craftStation:true}},defs:{cell:{stackable:true},chip:{stackable:true}},
        universalBag:{},universalEquipment:{},serverNow:()=>now,showToast:assert.fail,
        renderCraftPlayerPanel(){},scheduleRenderUI(){},getZoneItems:()=>instances.ore?[instances.ore]:[],
        makeCraftInstance:(id,location)=>({id,data:{id,defId:id,ownerId:'p',location}}),
        db:{ref:()=>({update:async updates=>{
            state.rooms.home=updates['playerInventoryState/p/energy/rooms/home'];
            instances.ore=updates['playerInventories/p/ore'];
            for(const id of ['cell','chip']){
                const record=updates['instances/items/'+id];
                if(record) instances[id]=record;
            }
        }})}});
    vm.runInContext(['inventory.js','energy.js','production.js','services.js'].map(read).join('\n')+
        game.slice(game.indexOf('function craftBagQuantity('),game.indexOf('function bagAfterCraftUpdates('))+
        game.slice(game.indexOf('function finishCraftPending('),game.indexOf('function collectCrafted('))+
        "stationId='desk';powerState=state;powerOwner=walletOwner='p';",ctx);
    const order=(id,count)=>ctx.waitForCraft({id,resultId:id,craftTime:10,requiredLevel:1,ingredients:[{defId:'ore',count}]},'auto');
    assert.ok(order('cell',1));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(instances.ore.stackCount,2);
    ctx.restoreStationJobs();
    now=2000;
    assert.ok(order('chip',2));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(instances.ore,null);
    assert.equal(instances.cell.location.work.end,21000);
    assert.equal(instances.chip.location.work.start,21000);
    assert.deepEqual({...state.rooms.home.jobs},{craft_desk:41000});
    ctx.instances={chip:instances.chip,cell:instances.cell};
    const active=()=>vm.runInContext("stationJobs.get('desk')",ctx);
    ctx.restoreStationJobs();
    assert.equal(active().recipeId,'cell');
    assert.equal(active().queueEnd,41000);
    ctx.restoreStationJobs(21000);
    assert.equal(active().recipeId,'chip');
    ctx.restoreStationJobs(41000);
    assert.equal(active(),undefined);
});

test('Placas, bobinas y núcleos caen sin grilla ni tiempo de construcción',()=>{
    let result;
    const ctx=vm.createContext({Astra,Dungeon:rules,myId:'p',activeDungeonId:'home_p',items:{},canBuild:true,
        isArmorItem:i=>!!i.armorPart,CELL_SIZE:2,serverNow:()=>100,terrainHeightAt:()=>0,WORLD_ITEM_LIFETIME_MS:120000,
        db:{ref:()=>({update:async changes=>{result=changes['instances/items/id'];}})}});
    vm.runInContext(game.slice(game.indexOf('function looseItem('),game.indexOf('function handleDrop(')),ctx);
    for(const code of ['placa','bobina','nucleo']){
        const item={...Astra.catalog['astra-'+code],id:'id',instId:'id',buildTime:15};
        assert.ok(ctx.placeItemInWorld(item,'bag',{x:1.3,z:2.7}));
        assert.equal(result.location.x,1.3);
        assert.equal(result.location.z,2.7);
        assert.equal(result.location.readyAt,100);
        assert.equal(result.expiresAt,120100);
    }
    assert.ok(!ctx.looseItem(Astra.catalog['astra-mod-agua']));
});


test('Una cola sin conexión conserva entregas previas al corte y desplaza solo las pendientes',()=>{
    const ctx=vm.createContext({});
    const E=vm.runInContext(read('energy.js')+';Energy;',ctx);
    const room={value:1.5,at:1000,max:50,regen:.5,regulator:'r',sport:true,
        jobs:{craft_d:41000,grow_g:7000},autoStart:{id:'relay',percent:20}};
    const pool=E.advance({character:{...room,jobs:{}},rooms:{home:room}},23000,'home').rooms.home;
    const output=(start,end)=>({ownerId:'p',location:{pending:true,containerId:'d',work:{kind:'craft',start,end}}});
    const patch=ctx.outagePatch(pool,{done:output(1000,2000),active:output(2000,10000),last:output(10000,41000)},'p','home');
    assert.equal(patch['instances/items/done/location/work/end'],undefined);
    assert.equal(patch['instances/items/active/location/work/end'],30000);
    assert.equal(patch['instances/items/last/location/work/start'],30000);
    assert.equal(patch['instances/items/last/location/work/end'],61000);
});

test('Arma a dos manos: espera, apoyo horizontal y suelta sin girar el brazo hacia atrás',()=>{
    const src=read('character.js');
    const c={twoHanded:true,weapon:{},holstered:0,stow:0,gripUntil:2400,swingTilt:0};
    const ctx=vm.createContext({c});
    vm.runInContext(src.slice(src.indexOf('function easePose'),src.indexOf('function applyPunchAnimation'))+
        'function frame(now,amp,phase=0){const step=.01,combat=false,recycling=false,work=0,aimHold=false,aimA=0,twist=0,striking=false,channel=false,recoil=0;'+
        'c.shoulderR={rotation:{x:0,y:0,z:0}};c.elbowR={rotation:{z:0}};'+
        src.slice(src.indexOf('if(c.weapon){',src.indexOf('const combat=aimHold')),src.indexOf('alignWeapon(c,(aimHold'))+'}',ctx);
    ctx.frame(1000,1);
    assert.equal(c.holstered,0);
    assert.ok(Math.abs(c.bladeTilt+.26+Math.PI/2)<1e-6);
    assert.ok(Math.sin(c.shoulderR.rotation.z)>.95);
    const tilt=c.bladeTilt, elbow=c.elbowR.rotation.z;
    ctx.frame(1100,1,Math.PI/4);
    assert.ok(c.elbowR.rotation.z>elbow);
    assert.ok(Math.abs(c.bladeTilt-tilt+c.elbowR.rotation.z-elbow)<1e-6);
    c.shoulderCarry=true;
    ctx.frame(1200,0);
    assert.ok(Math.abs(c.bladeTilt+.26+Math.PI/2)<1e-6);
    c.shoulderCarry=false;
    ctx.frame(2399,0);
    assert.equal(c.stow,0);
    let highest=0;
    for(let t=2400;t<2900;t+=10){
        ctx.frame(t,0);
        highest=Math.max(highest,c.shoulderR.rotation.z);
    }
    assert.ok(Math.abs(highest-1.41)<.01);
    assert.equal(c.shoulderR.rotation.z,0);
    assert.equal(c.holstered,1);
    Object.assign(c,{staff:true,twoHanded:false,stow:0,holstered:0,gripUntil:0});
    ctx.frame(3000,0);
    assert.equal(c.holstered,0);
    for(let t=3010;t<3250;t+=10) ctx.frame(t,0);
    assert.ok(c.shoulderR.rotation.z>1.3 && c.elbowR.rotation.z>2);
    assert.equal(c.holstered,0);
    for(let t=3250;t<3500;t+=10) ctx.frame(t,0);
    assert.equal(c.holstered,1);
    assert.equal(c.shoulderR.rotation.z,0);
});


test('Cofre y recicladora permanecen abiertos y una pila se transfiere sin pasar por la mochila',()=>{
    const els={'container-panel':{},'recycler-panel':{}};
    const machine={id:'r',recycler:true,location:{type:'world',x:0,z:1}};
    const chest={id:'box',ownerId:'p',containerSlots:8,location:{type:'world',x:1,z:0}};
    const ore={id:'ore',defId:'astra-mena',ownerId:'p',slot:0,stackable:true,stackCount:5,location:{type:'container',containerId:'box'}};
    const writes=[],items={r:machine,box:chest,ore};
    const ctx=vm.createContext({Astra,items,instances:{ore},document:{getElementById:id=>els[id]},
        selectedWorldItemId:'box',containerPanelClosedId:null,worldItemMeshes:{},isContainerItem:o=>o?.containerSlots>0,
        myId:'p',players:{p:{x:0,z:0,health:1}},PICKUP_RANGE:4,containerContents:()=>[],tradingNow:false,
        isInventoryBagItem:()=>false,slotOf:o=>o.slot,showToast:assert.fail,
        makeSplitInstanceData:(defId,location,slot,equipped,stackCount)=>({id:'part',data:{defId,location,slot,stackCount}}),
        commitInventory:changes=>writes.push(changes)});
    vm.runInContext(read('production.js')+game.slice(game.indexOf('function updateContainerPanel('),game.indexOf('function renderPlateHealth('))+
        "recycleMachine='r';updateContainerPanel();",ctx);
    assert.equal(els['container-panel'].hidden,false);
    assert.equal(els['recycler-panel'].hidden,false);
    ctx.storeInRecycler('r',1,ore,2);
    assert.equal(writes[0]['instances/items/ore/stackCount'],3);
    assert.equal(writes[0]['instances/items/part'].location.containerId,'r');
    assert.equal(writes[0]['instances/items/part'].stackCount,2);
    items.part={...writes[0]['instances/items/part'],id:'part',ownerId:'p',stackable:true};
    ctx.containerContents=()=>[ore];
    vm.runInContext(game.slice(game.indexOf('function handleDrop('),game.indexOf("if(zone==='bag' && payload?.from==='universal-shop')"))+'}',ctx);
    const payload={from:'recycler',itemId:'part'};
    ctx.handleDrop('container',3,payload);
    assert.equal(writes[1]['instances/items/part'].location.containerId,'box');
    assert.equal(writes[1]['instances/items/part'].slot,3);
    ctx.handleDrop('container',0,payload);
    assert.equal(writes[2]['instances/items/ore/stackCount'],7);
    assert.equal(writes[2]['instances/items/part'],null);
    items.part.location.pending=true;
    ctx.handleDrop('container',2,payload);
    assert.equal(writes.length,3);
    ctx.players.p.x=10;
    ctx.updateContainerPanel();
    assert.equal(els['recycler-panel'].hidden,true);
});

test('Recicladora activa reserva la última salida y rechaza el siguiente objeto sin descontarlo',()=>{
    const now=1500,writes=[],messages=[];
    const home={value:100,max:100,at:now,regen:1,jobs:{recycle_r:5000}};
    const state={character:{...home,jobs:{}},rooms:{home}};
    const items={r:{id:'r',recycler:true,location:{type:'world',x:0,z:1}},
        box:{id:'box',ownerId:'p',containerSlots:8,location:{type:'world',x:1,z:0}}};
    const instances={};
    for(let i=0;i<9;i++){
        const work={kind:'recycle',powerKey:'recycle_r',start:1000,end:5000,inputs:[]};
        instances[i]={id:String(i),slot:i,ownerId:'p',location:{type:'container',containerId:'r',pending:true,work}};
    }
    const source=items.ore={id:'ore',defId:'astra-bobina',ownerId:'p',slot:0,stackCount:3,stackable:true,location:{type:'container',containerId:'box'}};
    const ctx=vm.createContext({Astra,items,instances,state,tradingNow:false,activeDungeonId:'home',serverNow:()=>now,
        myId:'p',walletOwner:'p',players:{p:{x:0,z:0,health:1}},PICKUP_RANGE:4,selectedWorldItemId:'box',
        containerContents:()=>[],isInventoryBagItem:()=>false,slotOf:o=>o.slot,showToast:m=>messages.push(m),
        makeCraftInstance:(defId,location,slot)=>({id:'last',data:{id:'last',ownerId:'p',defId,location,slot}}),
        commitInventory:changes=>writes.push(changes)});
    const services=read('services.js');
    vm.runInContext(read('energy.js')+'\n'+read('production.js')+'\n'+
        services.slice(services.indexOf('function saveMachineJob('),services.indexOf('function printSeconds('))+
        "powerState=state;powerOwner='p';restoreStationJobs();",ctx);
    ctx.storeInRecycler('r',9,source,1);
    const patch=writes[0],last=patch['instances/items/last'];
    assert.equal(last.slot,9);
    assert.equal(last.location.work.start,5000);
    assert.equal(last.location.work.end,25000);
    assert.equal(patch['playerInventoryState/p/energy/rooms/home'].jobs.recycle_r,25000);
    assert.equal(patch['instances/items/ore/stackCount'],2);
    instances.last=last;
    ctx.restoreStationJobs();
    assert.equal(ctx.storeInRecycler('r',0,source,1),false);
    assert.match(messages[0],/Retira materiales/);
    assert.equal(writes.length,1);
    ctx.restoreStationJobs(5000);
    assert.equal(vm.runInContext("stationJobs.get('r').outputId",ctx),'last');
});


test('Cada visitante amplía sus ofertas sin cambiar los precios ni repetir productos',()=>{
    const V=vm.runInNewContext(read('social.js')+';Visitors');
    const catalog={...Astra.catalog};
    for(let i=0;i<9;i++) catalog['armor'+i]={id:'armor'+i,levelReq:1,armorPart:'torso'};
    for(let index=0;index<V.people.length;index++){
        const plan={index,at:600000};
        const base=V.stock(plan,1,catalog,Astra,0);
        for(const points of [2,3,6,9,30]){
            const offers=V.stock(plan,1,catalog,Astra,points);
            if(index===3){
                assert.deepEqual(Array.from(offers,o=>o.take),[Astra.harvests[1],Astra.harvests[0],Astra.harvests[3]]);
                assert.ok(offers.every(o=>!o.give && o.cost<0));
                continue;
            }
            if(index===2){
                assert.equal(offers.length,3);
                assert.ok(offers.every(o=>catalog[o.take].rarePart && catalog[o.give].armorPart==='arma'));
                continue;
            }
            assert.equal(offers.length,base.length+Math.min(3,Math.floor(points/3)));
            if(index===4 && points>=9){
                assert.ok(offers[0].qty>base[0].qty && offers[0].cost<base[0].cost);
            }else assert.deepEqual(offers.slice(0,base.length),base);
            assert.equal(new Set(offers.map(o=>o.give||o.take)).size,offers.length);
            for(const o of offers) assert.ok((!o.take||catalog[o.take]) && (!o.give||catalog[o.give]));
        }
    }
});


test('Antes de reciclar se puede devolver un objeto a la casilla elegida sin retirar trabajos en curso',()=>{
    const writes=[],machine={id:'r',recycler:true,location:{type:'world',x:0,z:1}};
    const entry={id:'plate',ownerId:'p',defId:'armor',slot:1,location:{type:'container',containerId:'r'}};
    const ctx=vm.createContext({myId:'p',items:{r:machine,plate:entry},instances:{plate:entry},tradingNow:false,
        players:{p:{health:1,x:0,z:0}},PICKUP_RANGE:4,bagCapacity:()=>8,freeBagSlots:()=>[0,5],
        commitInventory:updates=>writes.push(updates),showToast:()=>{}});
    vm.runInContext(read('production.js')+"\nrecycleMachine='r';"+
        game.slice(game.indexOf('function handleDrop('),game.indexOf('function runtimeItem(')),ctx);
    const drop=()=>ctx.handleDrop('bag',5,{from:'recycler',itemId:'plate'});
    drop();
    assert.equal(writes[0]['instances/items/plate'].slot,5);
    assert.equal(writes[0]['instances/items/plate'].location.type,'inventory');
    entry.location.pending=true;
    drop();
    entry.location.pending=false;
    vm.runInContext("stationJobs.set('r',{end:1000});",ctx);
    drop();
    assert.equal(writes.length,1);
});

test('Botín muestra las dos últimas elecciones y un único resultado por hora de resolución',()=>{
    function node(){
        return {children:[],dataset:{},getBoundingClientRect:()=>({top:0}),
            replaceChildren(...nodes){this.children=nodes;},
            prepend(n){this.children.unshift(n);},
            append(n){this.insertBefore(n,null);},
            insertBefore(n,before){
                n.remove?.();
                this.children.splice(before?this.children.indexOf(before):this.children.length,0,n);
                n.remove=()=>this.children.splice(this.children.indexOf(n),1);
            }};
    }
    const queue=node(),results=node();
    const ctx=vm.createContext({myId:'p',serverNow:()=>100,defs:{x:{name:'X'}},craftSquare:node,
        document:{createElement:node,getElementById:id=>id==='loot-queue'?queue:results}});
    const src=read('combat.js');
    vm.runInContext(src.slice(src.indexOf('function renderLootCards'),src.indexOf('async function deliverLoot')),ctx);
    const drops=ctx.lootDrops={};
    const keys=n=>n.children.map(el=>el.dataset.key).join('');
    for(const k of 'cabd') drops[k]={defId:'x',personal:true,eligible:{p:true},until:200};
    ctx.renderLootCards();
    assert.equal(keys(queue),'dc');
    for(const [k,t] of [['d',80],['c',90]]){
        Object.assign(drops[k],{votes:{p:1},result:{winner:'p'},delivered:true,finished:t});
        ctx.renderLootCards();
        assert.equal(keys(results),k);
    }
    assert.equal(keys(queue),'ba');
});

test('Borrar mazmorra exige dueño, sala vacía y confirmación antes de eliminar ambas rutas',async()=>{
    const writes=[];
    const ctx=vm.createContext({currentUser:{id:'u'},Dungeon:rules,window:{confirm:()=>false},
        db:{ref:()=>({update:patch=>writes.push(patch)})},loadDungeonList(){},setDungeonStatus(){}});
    vm.runInContext(game.slice(game.indexOf('async function deleteDungeon('),game.indexOf('async function loadDungeonList(')),ctx);
    const room={id:'r',name:'Sala',ownerUserId:'u'};
    await ctx.deleteDungeon(room);
    ctx.window.confirm=()=>true;
    await ctx.deleteDungeon({...room,ownerUserId:'otro'});
    await ctx.deleteDungeon({...room,members:{p:true}});
    await ctx.deleteDungeon({...room,id:'home_u'});
    assert.equal(writes.length,0);
    await ctx.deleteDungeon(room);
    assert.deepEqual({...writes[0]},{'dungeonCatalog/r':null,'dungeonData/r':null});
});

test('Soltar en un slot limpia el círculo en captura aunque el slot detenga el evento',()=>{
    const events={};
    const ctx=vm.createContext({document:{addEventListener:(name,fn,capture)=>{if(capture) events[name]=fn;}},
        window:{addEventListener(){}},draggingItemId:'ore',rangeIndicator:{visible:true},placementPreview:{visible:true}});
    const start=game.indexOf('function clearPlacementDrag()');
    vm.runInContext(game.slice(start,game.indexOf("document.addEventListener('drop', (event)",start)),ctx);
    events.drop();
    assert.equal(ctx.draggingItemId,null);
    assert.equal(ctx.rangeIndicator.visible,false);
    assert.equal(ctx.placementPreview.visible,false);
});

const arenas=require('./arena');
test('Arenas equilibran equipos, comparan niveles con todos y esperan el último jugador listo',()=>{
    for(const mode of ['1','2','5','free']){
        let group={};
        const n=arenas.modes[mode];
        for(let i=0;i<n;i++){
            group=arenas.reserve(mode,group,{id:'p'+i,level:i%2?8:10,readyAt:1000+i},1100);
            assert.equal(group['p'+i].slot,i);
            if(i===0) assert.equal(arenas.reason(mode,group,7,1100),mode==='free'?'':'Fuera de nivel');
            if(i<n-1 && mode!=='free') assert.equal(arenas.phase(mode,group,99999).stage,'waiting');
        }
        assert.equal(arenas.reserve(mode,group,{id:'more',level:9},1500),undefined);
        const start=1000+(mode==='free'?1:n-1);
        assert.equal(arenas.phase(mode,group,start+29999).stage,'prepare');
        assert.equal(arenas.phase(mode,group,start+30000).left,5);
        assert.equal(arenas.phase(mode,group,start+34999).stage,'freeze');
        assert.equal(arenas.phase(mode,group,start+35000).stage,'fight');
        assert.equal(arenas.rival(mode,group.p0,group.p1),true);
        assert.equal(arenas.rival(mode,group.p0,group.p2),mode==='free');
        const positions=Object.values(group).map(m=>JSON.stringify(arenas.spawn(m.slot)));
        assert.equal(new Set(positions).size,n);
    }
});
test('En arena el ataque solo resta vida al rival tras la señal, incluso con radio',()=>{
    const players={p:{health:100,x:0,z:0},a:{health:100,x:1,z:0},b:{health:100,x:1,z:1}};
    const arenaMode={rival:id=>id==='b',canHit:id=>arenaMode.stage==='fight' && id==='b'};
    const ctx=vm.createContext({arenaMode,players,myId:'p',items:{},serverNow:()=>500,
        rollPlayerDamage:(_,amount)=>({amount}),mitigateDamage:n=>n,publishDamageNumber(){},
        shieldChange:(p,now,d)=>({...p,health:p.health-d}),
        db:{ref:path=>({transaction:fn=>{const id=path.split('/')[1];players[id]=fn(players[id]);}})}});
    vm.runInContext(game.slice(game.indexOf('function applySkillHit('),game.indexOf('function updateProjectiles(')),ctx);
    const attack={damage:30,targetType:'player',targetId:'b',skillRadius:2};
    ctx.applySkillHit(attack);
    assert.equal(players.b.health,100);
    arenaMode.stage='fight';
    ctx.applySkillHit(attack);
    assert.equal(players.b.health,90);
    assert.equal(players.a.health,100);
    assert.equal(players.p.health,100);
});
test('Consumibles comparten el tiempo por categoría entre calidades y respetan el instante límite',()=>{
    const writes=[],items={};
    const ctx=vm.createContext({myId:'p',players:{p:{level:10,health:10,maxHealth:2000}},items,
        serverNow:()=>1000,isInventoryBagItem:()=>true,commitInventory:update=>writes.push(update),showToast(){}});
    vm.runInContext(read('production.js'),ctx);
    items.a={restoreHp:300};items.b={restoreHp:1000};
    ctx.useCapsule('a');
    assert.equal(writes[0]['playerInventoryState/p/capsuleReady/health'],61000);
    vm.runInContext('capsuleReady={health:61000}',ctx);
    ctx.useCapsule('b');
    assert.equal(writes.length,1);
    ctx.serverNow=()=>61000;
    ctx.useCapsule('b');
    assert.equal(writes.length,2);
});
test('Enemigos superpuestos se separan en sentidos opuestos y conservan la distancia libre',()=>{
    const {separateNpc}=npcArena(),a={id:'a',health:1,x:0,z:0},b={...a,id:'b'};
    assert.ok(separateNpc(a,{a,b}).x<0 && separateNpc(b,{a,b}).x>0);
    b.x=2;
    assert.equal(separateNpc(a,{a,b}),null);
});

test('Dos clientes vuelven a sus posiciones a 50 metros durante el conteo, y vuelven a esperar al salir el rival',()=>{
    const members={p:{slot:0,id:'p',readyAt:100},b:{slot:1,id:'b',readyAt:1000}};
    const floorTiles=Object.fromEntries(Array.from({length:26},(_,i)=>[(i-13)+'_0','t:losa']));
    const clients=['p','b'].map(myId=>{
        const hud={querySelector:()=>({querySelectorAll:()=>[]}),classList:{toggle(){}}};
        const ctx=vm.createContext({players:{p:{},b:{}},myId,floorTiles,CELL_SIZE:2,scene:{add(){}},document:{getElementById:()=>hud},
            serverNow:()=>1001,stopMovement(){},syncMyPosition(){},ownsDungeon:myId==='p',casting:null,
            terrainHeightAt:()=>0,THREE:{Mesh:class{rotation={};position={set(){}}},RingGeometry:class{},MeshBasicMaterial:class{}},
            db:{ref:path=>({on:(_,fn)=>{
                if(path.endsWith('/members')){ctx.receive=fn;fn({val:()=>members});}
                else fn({val:()=>[{x:-5,z:3},{x:7,z:1}]});
            }})}});
        vm.runInContext(read('arena.js')+";connectArena({id:'arena_test',arena:'1'})",ctx);
        const state=ctx.arenaMode;
        state.tick();
        assert.equal(state.stage,'prepare');
        assert.equal(state.canHit('b'),false);
        ctx.serverNow=()=>31000;
        state.tick();
        assert.equal(state.stage,'freeze');
        assert.equal(ctx.players[myId].x,myId==='p'?-25:25);
        assert.ok(floorTiles[Math.floor(ctx.players[myId].x/2)+'_0']);
        ctx.serverNow=()=>36000;
        state.tick();
        assert.equal(state.stage,'fight');
        return ctx;
    });
    assert.equal(clients[0].arenaMode.canHit('b'),true);
    clients[0].receive({val:()=>({p:members.p})});
    clients[0].arenaMode.tick();
    assert.equal(clients[0].arenaMode.stage,'waiting');
    assert.equal(clients[0].arenaMode.canHit('b'),false);
});

test('El dueño puede extender la arena sin límite y recuperar el diseño guardado',async()=>{
    const base=arenas.floor(),floorTiles={...base},nodes={},writes=[];
    const ctx=vm.createContext({Dungeon:rules,Arenas:arenas,floorTiles,myId:'p',base,pendingDungeonAccount:null,
        document:{getElementById:id=>nodes[id]??={}},brushHeight:0,showToast:assert.fail,
        db:{ref:()=>({update:async patch=>writes.push(patch)})}});
    vm.runInContext(read('services.js')+";arenaBase=base;walletOwner='p';selectedTexture='losa';ownedTiles={losa:true};",ctx);
    ctx.updateFloorCount();
    assert.deepEqual(base,{'0_0':'grid'});
    vm.runInContext('renderFloorCatalog=()=>{};initFloorLibrary(100)',ctx);
    assert.equal(nodes['expand-floor'].hidden,true);
    assert.equal(nodes['tile-count'].textContent,'Losetas adicionales · 0');
    assert.equal(ctx.canEditFloor(),false);
    vm.runInContext('ownsDungeon=true',ctx);
    assert.equal(ctx.canEditFloor(),true);
    assert.equal(vm.runInContext('canBuild',ctx),false);
    const brush=(keys,value='t:losa')=>rules.brush(floorTiles,keys,value,vm.runInContext('floorLimit',ctx),base);
    await ctx.saveFloorBrush(['18_0'],brush(['18_0']),false);
    assert.equal(writes[0]['world/tiles/18_0'],'t:losa');
    for(let i=0;i<100;i++) floorTiles['18_'+i]='t:losa';
    assert.equal(ctx.placedTiles(),100);
    assert.ok(brush(['19_0']));
    assert.ok(brush(['2_2']));
    await ctx.saveFloorBrush(['18_0'],brush(['18_0'],null),true);
    assert.equal(writes[1]['world/tiles/18_0'],null);
    const saved=arenas.floor({'0_0':'grid','1_0':'grid','0_1':'t:losa','0_2':'t:azul'});
    assert.deepEqual(saved,{'0_0':'grid','0_1':'t:losa','0_2':'t:azul'});
    assert.deepEqual(arenas.entry(0,saved,2),{x:1,z:1});
    assert.deepEqual(arenas.entry(1,saved,2),{x:1,z:5});
    assert.deepEqual(arenas.entry(1,base,2),{x:1,z:1});
});
test('La arena libre acepta niveles 1 y 30 y conserva el máximo de diez',()=>{
    const group=arenas.reserve('free',{a:{id:'a',level:1,slot:0}},{id:'b',level:30},100);
    assert.equal(group.b.level,30);
    assert.equal(arenas.modes.free,10);
    for(const mode of ['1','2','5']) assert.equal(arenas.reserve(mode,{a:group.a},group.b,100),undefined);
});

test('Visitas comparten construcciones sin inventario, botín ni contenido de cofres',()=>{
    const source=read('friends.js');
    const view=vm.runInNewContext(source.slice(source.indexOf('function refugeView('),source.indexOf('const refugeSessions'))+';refugeView');
    const location={type:'world',x:2,z:3};
    const map=view([{id:'box',defId:'chest',location,contents:['private']},
        {id:'loot',defId:'coin',location,expiresAt:1000},{id:'bag',defId:'sword',location:{type:'inventory'}}],{},{},{},{});
    assert.deepEqual(Object.keys(map.structures),['box']);
    assert.equal(map.structures.box.contents,undefined);
    assert.equal(map.structures.box.location.z,3);
});

test('Habilidades combinan daños, contagian una vez y reemplazan resistencias sin duplicar pulsos',()=>{
    let now=1000;
    const effects={},hits=[],enemies={};
    for(const [id,x] of [['a',1],['b',3],['c',5]]) enemies[id]={id,x,z:0,health:500};
    const ctx=vm.createContext({myId:'me',players:{me:{id:'me',health:100,x:0,z:0}},enemies,effects,sight:null,
        serverNow:()=>now,Dungeon:rules,cooldowns:{},scene:null,
        rollPlayerDamage:(id,amount)=>({amount}),mitigateDamage:(n)=>n,
        damageEnemyById:(id,n,owner,meta)=>{assert.equal(meta.silent,true);hits.push([id,n,meta.damageType]);},
        db:{ref:()=>({set(){},update:patch=>Object.assign(effects,patch)})}});
    vm.runInContext(read('combat.js')+'\n'+read('skills.js'),ctx);
    const d={id:'one',targetMode:'target',range:12,cooldown:0,projectileFx:'none',impactSound:'none',physicalHit:20,magicHit:10,
        spreadCount:3,spreadRange:2.5,spreadLoss:50,magicResist:-10,magicResistSeconds:1000,
        physicalDot:4,physicalDotTick:1,physicalDotSeconds:2,magicDot:6,magicDotTick:2,magicDotSeconds:2};
    const plan={id:'a',attack:true};
    ctx.skillKit.fire(d,plan);
    assert.deepEqual(hits,[['a',20,'physical'],['a',10,'magic'],['b',10,'physical'],['b',5,'magic']]);
    now+=1000;
    ctx.skillKit.tick();ctx.skillKit.tick();
    assert.deepEqual(hits.slice(4),[['a',4,'physical'],['b',2,'physical']]);
    now+=1000;
    ctx.skillKit.tick();
    assert.deepEqual(hits.slice(6),[['a',4,'physical'],['a',6,'magic'],['b',2,'physical'],['b',3,'magic']]);
    ctx.skillKit.fire({...d,id:'two',magicResist:-20},plan);
    const res=Object.values(effects).filter(e=>e.magicResist);
    assert.deepEqual(res.map(e=>e.magicResist),[-20,-10]);
    assert.equal(res[0].expiresAt-now,1000000);
});

test('Al objetivo reparte el ataque y concede los beneficios una sola vez al lanzador',()=>{
    const me={id:'me',health:50,maxHealth:100,x:0,z:0},effects={},hits=[],heals=[];
    const enemies={a:{id:'a',x:1,z:0,health:100},b:{id:'b',x:2,z:0,health:100}};
    const ctx=vm.createContext({myId:'me',players:{me},enemies,effects,sight:null,scene:null,
        serverNow:()=>1000,Dungeon:rules,cooldowns:{},rollPlayerDamage:(id,amount)=>({amount}),
        mitigateDamage:n=>n,damageEnemyById:(id,n)=>hits.push([id,n]),
        db:{ref:path=>({set(){},update:patch=>Object.assign(effects,patch),
            transaction:async fn=>{heals.push([path,fn(50)]);return {committed:false};}})}});
    vm.runInContext(read('combat.js')+'\n'+read('skills.js'),ctx);
    const d={id:'mix',targetMode:'target',range:12,cooldown:0,projectileFx:'none',physicalHit:20,
        spreadCount:2,spreadRange:3,spreadLoss:50,heal:15,physicalResist:8,physicalResistSeconds:5,
        energyRegen:3,energyRegenSeconds:4,energyRegenTick:2,moveSpeed:-50,moveSpeedSeconds:3};
    ctx.skillKit.fire(d,{id:'a',attack:ctx.skillKit.hostile(d)});
    assert.deepEqual(hits,[['a',20],['b',10]]);
    assert.deepEqual(heals,[['players/me/health',65]]);
    assert.deepEqual(Object.values(effects).map(e=>[e.targetId,e.param,e[e.param]]),
        [['me','energyRegen',3],['me','physicalResist',8],['a','moveSpeed',-50],['b','moveSpeed',-25]]);
});

test('Arremetida invisible a 6 m y 12 m/s demora el impacto y el daño medio segundo',()=>{
    const timers=[],events=[];
    const ctx=vm.createContext({myId:'me',players:{me:{id:'me',health:100,x:0,z:0}},
        enemies:{a:{id:'a',health:100,x:6,z:0}},sight:null,scene:{},serverNow:()=>1000,
        cooldowns:{},getMoveSpeedFor:()=>1,startDash:()=>events.push('dash'),startPunchGesture:()=>events.push('punch'),
        setTimeout:(fn,ms)=>timers.push({fn,ms}),rollPlayerDamage:(id,amount)=>({amount}),
        mitigateDamage:n=>n,damageEnemyById:()=>events.push('hit'),
        db:{ref:()=>({set(){},push:()=>({set:data=>{ctx.receiveSkillVisual(data);return {then(){}};}})})}});
    vm.runInContext(read('combat.js')+'\n'+read('skills.js'),ctx);
    ctx.groundImpact=()=>events.push('fx');
    ctx.skillKit.fire({id:'rush',targetMode:'target',travel:true,dashDistance:6,dashSpeed:1,
        speed:12,range:10,cooldown:0,projectileFx:'none',physicalHit:5},{id:'a',attack:true});
    assert.deepEqual(events,['dash']);
    assert.deepEqual(timers.map(t=>t.ms),[500,500]);
    timers.forEach(t=>t.fn());
    assert.deepEqual(events,['dash','fx','punch','hit']);
});

test('Arremetida con Marea y cuatro sonidos desactivados conserva el impacto sin emitir audio',()=>{
    const audio=[],hits=[],timers=[],visuals=[];
    class Stub {position={set(){}};add(){}}
    const ctx=vm.createContext({myId:'me',players:{me:{id:'me',health:100,x:0,z:0}},
        enemies:{a:{id:'a',health:100,x:6,z:0}},sight:null,scene:{add:m=>visuals.push(m)},
        gameAudio:{play:s=>audio.push(s),spell:s=>audio.push(s),projectile:()=>audio.push('projectile')},
        selectedEnemyId:'a',pressedEnemyId:null,getAimDirection:()=>null,getCastSpeedBonus:()=>0,
        serverNow:()=>1000,cooldowns:{},getMoveSpeedFor:()=>1,performance,DASH_TUNE:{time:.15},
        THREE:new Proxy({},{get:()=>Stub}),terrainHeightAt:()=>0,cancelMyPickup(){},
        ensureMoveMarker(){},placeMoveMarker(){},syncMyPosition(){},setTimeout:fn=>timers.push(fn),
        rollPlayerDamage:(id,amount)=>({amount}),mitigateDamage:n=>n,
        damageEnemyById:(id,n,owner,meta)=>hits.push([id,n,meta.silent]),
        db:{ref:()=>({set(){},update(){},push:()=>({set:data=>{ctx.receiveSkillVisual(data);return {then(){}};}})})}});
    vm.runInContext(read('combat.js')+'\n'+read('skills.js')+'\n'+
        game.slice(game.indexOf('function startDash('),game.indexOf('function moveAndRecycle(')),ctx);
    ctx.zoneGeometry=()=>({});
    ctx.skillKit.cast({id:'rush',targetMode:'target',travel:true,dashDistance:6,dashSpeed:1,
        speed:12,range:10,cooldown:0,castTime:0,projectileFx:'none',impactFx:'tide',physicalHit:5,
        physicalResist:4,physicalResistSeconds:3,chargeSound:'none',projectileSound:'none',impactSound:'none',wardSound:'none'});
    timers.forEach(fn=>fn());
    assert.equal(visuals.length,1);
    assert.deepEqual(hits,[['a',5,true]]);
    assert.deepEqual(audio,[]);
    ctx.groundImpact({impactFx:'tide',impactSound:'auto',x:0,z:0});
    assert.deepEqual(audio,['tide']);
});

test('Acercarse conserva el enemigo señalado, sigue su posición y solo consume al entrar en rango',()=>{
    const me={id:'me',x:0,z:0,health:100};
    const far={id:'far',x:10,z:0,health:50},near={id:'near',x:2,z:0,health:50};
    const d={id:'bolt',ownerId:'me',targetMode:'target',physicalHit:10,range:4,approach:true,
        stay:true,castTime:0,chargeSound:'none',projectileFx:'none',cooldown:5,energyCost:3};
    const events=[];
    const ctx=vm.createContext({players:{me},myId:'me',items:{bolt:d},enemies:{far,near},pressedEnemyId:'far',
        selectedEnemyId:'near',startPunchGesture:()=>events.push('punch'),getAimDirection:()=>null,scene:null,sight:null,casting:null,moveTarget:null,
        setMoveTarget:p=>{ctx.moveTarget={x:p.x,z:p.z};},stopMovement:()=>{ctx.moveTarget=null;},
        serverNow:()=>1000,showToast:msg=>events.push(msg),cooldowns:{},isSkillOnCooldown:()=>false,
        getActiveEffectsFor:()=>[],getCastSpeedBonus:()=>0,energyAvailable:(n,k,t,commit=true)=>{
            if(commit) events.push(n);return true;
        },db:{ref:()=>({set(){}})},rollPlayerDamage:(id,amount)=>({amount}),mitigateDamage:n=>n,
        damageEnemyById:id=>events.push(id)});
    vm.runInContext(read('combat.js')+'\n'+read('skills.js'),ctx);
    const kit=ctx.skillKit;
    kit.cast(d);
    assert.match(events.shift(),/Fuera de rango/);
    far.x=12;me.x=6;
    kit.updateApproach();
    assert.equal(ctx.moveTarget.x,12);
    assert.deepEqual(events,[]);
    assert.equal(ctx.cooldowns.bolt,undefined);
    me.x=8;
    kit.updateApproach();kit.updateApproach();
    assert.equal(ctx.moveTarget,null);
    assert.deepEqual(events,[3,'punch','far']);
    assert.equal(ctx.cooldowns.bolt,6000);
    me.x=0;kit.cast(d);events.length=0;
    ctx.setMoveTarget({x:1,z:2});me.x=8;
    kit.updateApproach();
    assert.equal(ctx.moveTarget.z,2);
    assert.deepEqual(events,[]);
    me.x=0;kit.cast(d);events.length=0;
    far.health=0;kit.updateApproach();
    assert.equal(ctx.moveTarget,null);
    assert.deepEqual(events,[]);
});

test('Animación melee alterna ganchos sin arma y sincroniza el lado',()=>{
    const src=read('character.js'),sent=[];
    const ctx=vm.createContext({myId:'p',players:{p:{character:{}}},serverNow:()=>100,
        myRef:{update:d=>sent.push(d.punchSide)}});
    vm.runInContext(src.slice(src.indexOf('function startPunchGesture'),src.indexOf('const runFlight')),ctx);
    ctx.startPunchGesture(.4,true);
    ctx.startPunchGesture(.4,true);
    assert.deepEqual(sent,['hookR','hookL']);
    const sides=[];
    ctx.applyHook=(c,u,side)=>sides.push(side);
    for(const side of sent) ctx.applyPunchAnimation({},.5,side);
    assert.deepEqual(sides,['R','L']);
});

test('Pasiva automática usa el lanzamiento común una vez por condición, con energía, recarga y objetivo',()=>{
    let now=1000;
    const events=[],me={id:'p',role:'caster',health:20,maxHealth:100,energy:0,level:1,x:0,z:0,activePassives:{a:true}};
    const d={id:'a',name:'Reacción',kind:'skill',skillVersion:2,automatic:true,passive:true,skillRole:'caster',
        published:true,unlockLevel:1,passiveCondition:'wounded',targetMode:'target',physicalHit:9,range:6,
        castTime:1,cooldown:4,energyCost:5,chargeSound:'none',projectileFx:'none',physicalResist:4,physicalResistSeconds:10};
    const ctx=vm.createContext({myId:'p',players:{p:me},enemies:{first:{id:'first',x:2,z:0,health:100},second:{id:'second',x:4,z:0,health:100}},
        selectedEnemyId:'second',selectedPlayerId:null,scene:null,sight:null,Dungeon:rules,items:{a:d},effects:{},
        casting:null,aimingSlot:null,moveTarget:null,serverNow:()=>now,cooldowns:{},getActiveEffectsFor:()=>[],
        getCastSpeedBonus:()=>0,isSkillOnCooldown:d=>ctx.cooldowns[d.id]>now,energyAvailable:n=>{events.push(n);return true;},
        showCastBar(){},updateCastBar(){},hideCastBar(){},interruptCast(){ctx.casting=null;},
        rollPlayerDamage:(id,amount)=>({amount}),mitigateDamage:n=>n,damageEnemyById:(id,n)=>events.push([id,n]),
        db:{ref:()=>({set(){},update:patch=>Object.assign(ctx.effects,patch)})}});
    const start=game.indexOf('function updateCasting()');
    const end=game.indexOf('\n        }',start)+10;
    vm.runInContext(read('combat.js')+'\n'+read('skills.js')+'\n'+game.slice(start,end),ctx);
    const tick=()=>ctx.skillKit.updatePassives(me,[d],[],now);
    tick();
    assert.equal(ctx.casting,null);
    me.energy=20;tick();
    assert.equal(ctx.casting.endsAt,2000);
    assert.deepEqual(events,[]);
    now=2000;ctx.updateCasting();
    assert.deepEqual(events,[5,['second',9]]);
    assert.equal(Object.values(ctx.effects)[0].targetId,'p');
    assert.equal(ctx.cooldowns.a,6000);
    me.health=60;tick();me.health=25;tick();
    assert.equal(ctx.casting,null);
    now=6100;tick();now=7100;ctx.updateCasting();
    assert.equal(events.length,4);
    now=20000;tick();tick();
    assert.equal(ctx.casting,null);
    me.health=80;tick();me.health=15;tick();
    assert.ok(ctx.casting);
    me.activePassives={};ctx.updateCasting();
    assert.equal(ctx.casting,null);
    assert.equal(events.length,4);
});

test('Siempre sin recarga se ejecuta una vez y con recarga respeta el intervalo',()=>{
    let now=1000;
    const me={id:'p',role:'caster',health:80,level:1,x:0,z:0,activePassives:{a:true}};
    const d={id:'a',name:'Aura',kind:'skill',automatic:true,passive:true,skillRole:'caster',unlockLevel:1,
        passiveCondition:'always',targetMode:'self',castTime:0,cooldown:0,chargeSound:'none',projectileFx:'none',
        regen:3,regenSeconds:5,regenTick:1};
    const writes=[];
    const ctx=vm.createContext({myId:'p',players:{p:me},enemies:{},scene:null,sight:null,Dungeon:rules,
        casting:null,aimingSlot:null,moveTarget:null,serverNow:()=>now,cooldowns:{},getActiveEffectsFor:()=>[],
        getCastSpeedBonus:()=>0,isSkillOnCooldown:d=>ctx.cooldowns[d.id]>now,
        db:{ref:()=>({set(){},update:patch=>writes.push(Object.values(patch)[0])})}});
    vm.runInContext(read('combat.js')+'\n'+read('skills.js'),ctx);
    const tick=()=>ctx.skillKit.updatePassives(me,[d],[],now);
    tick();now=20000;tick();
    assert.equal(writes.length,1);
    assert.equal(writes[0].expiresAt,6000);
    me.activePassives={};tick();
    d.cooldown=5;me.activePassives.a=true;tick();now=24999;tick();
    assert.equal(writes.length,2);
    now=25000;tick();
    assert.equal(writes.length,3);
});

test('La pasiva sin límite conserva la regeneración hasta el 100 % y respeta otros efectos y la recarga',()=>{
    let now=1000,casts=0;
    const me={id:'p',role:'caster',health:18,maxHealth:100,x:0,z:0,activePassives:{a:true}};
    const d={id:'a',kind:'skill',automatic:true,passive:true,skillRole:'caster',unlockLevel:1,
        passiveCondition:'wounded',passiveStop:'fullHealth',targetMode:'self',castTime:0,cooldown:10,
        chargeSound:'none',projectileFx:'none',regen:3,regenSeconds:-1,regenTick:1,
        physicalResist:4,physicalResistSeconds:-1,magicResist:5,magicResistSeconds:0};
    const effects={};
    const ctx=vm.createContext({myId:'p',players:{p:me},enemies:{},scene:null,sight:null,Dungeon:rules,
        casting:null,aimingSlot:null,moveTarget:null,serverNow:()=>now,cooldowns:{},effects,getActiveEffectsFor:()=>[],
        getCastSpeedBonus:()=>0,isSkillOnCooldown:d=>ctx.cooldowns[d.id]>now,
        db:{ref:path=>({set(){casts++},update:patch=>Object.assign(effects,patch),transaction:fn=>{
            const id=path.split('/').pop();
            if(fn(effects[id])===null) delete effects[id];
        }})}});
    vm.runInContext(read('combat.js')+'\n'+read('skills.js'),ctx);
    const tick=()=>ctx.skillKit.updatePassives(me,[d],[],now);
    ctx.Expedition={outside:true};
    tick();
    assert.equal(Object.keys(effects).length,0);
    ctx.Expedition.outside=false;
    tick();
    assert.equal(Object.keys(effects).length,2);
    const regen=Object.values(effects).find(e=>e.regen);
    assert.equal(regen.unlimited,true);
    assert.equal(regen.expiresAt,Number.MAX_SAFE_INTEGER);
    const resistance=Object.values(effects).find(e=>e.physicalResist);
    effects[resistance.id]={...resistance,passiveId:'other',ownerId:'q'};
    now=3000;me.health=70;tick();
    assert.ok(effects[regen.id]);
    me.health=100;tick();
    assert.equal(effects[regen.id],undefined);
    assert.ok(effects[resistance.id]);
    me.health=15;tick();assert.equal(casts,1);
    now=11000;tick();assert.equal(casts,2);
    me.health=0;tick();
    assert.equal(Object.keys(effects).length,0);
});

test('Las condiciones de apagado distinguen energía, combate, muerte y pérdida del disparador',()=>{
    const me={health:70,maxHealth:100,energy:100,maxEnergy:100,combatUntil:500};
    const off=(passiveStop,now=100)=>rules.passiveStopped({passiveStop,passiveCondition:'wounded'},me,{},now);
    assert.equal(off('fullEnergy'),true);
    assert.equal(off('fullHealth'),false);
    assert.equal(off('lost'),true);
    assert.equal(off('combat'),true);
    assert.equal(off('peace'),false);
    assert.equal(off('peace',501),true);
    assert.equal(off('death'),false);
    me.health=0;
    assert.equal(off('death'),true);
});

test('Una corrección de vida tras regenerar no reactiva combate ni el aviso rojo',()=>{
    let now=10000,flashes=0;
    const me={id:'p',health:40,maxHealth:100};
    const ctx=vm.createContext({players:{p:me},myId:'p',playerReady:true,Dungeon:rules,serverNow:()=>now,
        updateHealthBar(){},flashPlayerHit(){flashes++;}});
    vm.runInContext(read('combat.js')+'\n'+game.slice(game.indexOf('function syncPlayerFromDb('),game.indexOf('function addPlayer(')),ctx);
    const sync=data=>ctx.syncPlayerFromDb('p',{online:true,maxHealth:100,...data});
    sync({health:40,lastDamageAt:1000});
    sync({health:45,lastDamageAt:1000});
    sync({health:40,lastDamageAt:1000});
    assert.equal(flashes,0);
    assert.ok(!me.combatUntil);
    const hit=ctx.shieldChange({health:40},now,7);
    sync(hit);
    assert.equal(me.health,33);
    assert.equal(flashes,1);
    assert.equal(me.combatUntil,16000);
    now=17000;
    sync({...hit,health:38});
    sync(hit);
    assert.equal(flashes,1);
    assert.ok(me.hitWarningUntil<now);
    assert.equal(rules.passiveReady({passiveCondition:'peace'},me,{},now),true);
    const absorbed=ctx.shieldChange({health:33,shield:10},now,5);
    sync(absorbed);
    assert.equal(me.health,33);
    assert.equal(flashes,2);
    assert.equal(ctx.shieldChange({health:33,protectedUntil:now+1},now,8).lastDamageAt,undefined);
});

test('Regeneración automática espera confirmación y no reduce salud por un máximo desactualizado',async()=>{
    const me={id:'p',x:0,z:0,health:50,maxHealth:100},numbers=[];
    let now=1000,committed=false;
    const ctx=vm.createContext({myId:'p',players:{p:me},serverNow:()=>now,
        effects:{r:{id:'r',targetId:'p',targetType:'player',ownerId:'p',startedAt:0,expiresAt:10000,interval:1,param:'regen',regen:4}},
        publishDamageNumber:(x,y,z,label)=>numbers.push(label),
        db:{ref:()=>({transaction:async (fn,callback,local)=>{
            assert.equal(local,false);
            assert.equal(fn(101),undefined);
            assert.equal(fn(50),54);
            assert.equal(fn(99),100);
            return {committed};
        }})}});
    vm.runInContext(read('skills.js'),ctx);
    ctx.skillKit.tick();
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(numbers,[]);
    now=2000;committed=true;
    ctx.skillKit.tick();
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(numbers,['+1']);
});

test('El desierto queda fuera de los muros y respeta patios interiores',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('desert.js'),ctx);
    const tiles={};
    for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) if(x||z) tiles[x+'_'+z]=true;
    const mask=ctx.exteriorCells(tiles,-2,-2,5);
    assert.equal(mask[0],1);
    assert.equal(mask[7],2);
    assert.equal(mask[12],0);
    delete tiles['0_-1'];
    assert.equal(ctx.exteriorCells(tiles,-2,-2,5)[12],1);
});

test('El terreno marciano reutiliza una malla al caminar y libera la anterior al construir',()=>{
    let builds=0,disposed=0;
    const scene={add(){builds++},remove(){}};
    const ctx=vm.createContext({CELL_SIZE:2,cornerHeight:()=>0,THREE:{MeshBasicMaterial:class{}},
        facets:()=>({tri(){},mesh:material=>({material,userData:{},geometry:{dispose(){disposed++}}})})});
    const walls=read('walls.js');
    vm.runInContext(walls.slice(walls.indexOf('function tileRandom'),walls.indexOf('function grassPatch'))+read('desert.js'),ctx);
    const heights={},tiles={'0_0':true};
    ctx.refreshDesert(scene,{x:0,z:0},tiles,heights);
    ctx.refreshDesert(scene,{x:7,z:1},tiles,heights);
    assert.equal(builds,1);
    ctx.refreshDesert(scene,{x:7,z:1},{...tiles,'1_0':true},heights);
    assert.deepEqual([builds,disposed],[2,1]);
});

test('Disparo: carga, medio segundo arriba, segundo tiro y retorno al reposo',()=>{
    const src=read('character.js');
    const ctx=vm.createContext({});
    vm.runInContext(src.slice(src.indexOf('function rangedPose('),src.indexOf('function applyPunchAnimation(')),ctx);
    const c={};
    function frames(start,end,charging=false){
        for(let ms=start;ms<end;ms+=10) ctx.rangedPose(c,charging,ms,.01);
    }
    frames(0,500,true);
    assert.deepEqual([c.shotWeight,c.shotBend,c.shotDrop],[1,0,0]);
    frames(0,700);
    assert.deepEqual([c.shotBend,c.shotDrop],[1,0]);
    frames(0,100);
    assert.ok(c.shotBend<.001 && c.shotDrop===0 && c.shotWeight===1);
    frames(100,1000);
    assert.deepEqual([c.shotBend,c.shotDrop],[1,1]);
    frames(1000,1300);
    assert.equal(c.shotWeight,0);
    frames(0,300,true);
    ctx.rangedPose(c,false,Infinity,.05);
    assert.equal(c.shotBend,0);
});

test('Trayectoria recta a la altura del torso y caída original al suelo',()=>{
    const src=read('combat.js');
    const ctx=vm.createContext({terrainHeightAt:x=>x/10});
    vm.runInContext(src.slice(src.indexOf('function flyVisual('),src.indexOf('const activeVisuals=',src.indexOf('function flyVisual('))),ctx);
    const mesh={position:{set(x,y,z){Object.assign(this,{x,y,z});}},lookAt(){}};
    const c={originX:0,originZ:0,x:10,z:0,projectilePath:'straight'};
    for(const t of [0,.5,1]){
        ctx.flyVisual(mesh,c,t);
        assert.equal(mesh.position.y,1.1+t);
    }
    for(const path of ['arc',undefined]){
        c.projectilePath=path;
        ctx.flyVisual(mesh,c,.5);
        assert.ok(mesh.position.y>1.6);
        ctx.flyVisual(mesh,c,1);
        assert.equal(mesh.position.y,1.09);
    }
});

test('Rotación musical independiente por entorno y persistente entre sesiones',()=>{
    const src=read('audio.js'),memory=new Map();
    const localStorage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
    const ctx=vm.createContext({localStorage});
    vm.runInContext(read('music-list.js'),ctx);
    const pick=stage=>{
        const session=vm.createContext({localStorage,musicLists:ctx.musicLists});
        vm.runInContext(src.slice(src.indexOf('const tracks='),src.indexOf('const samples='))+
            src.slice(src.indexOf('function nextTrack('),src.indexOf('function setStage(')),session);
        return session.nextTrack(stage);
    };
    for(const stage of ['normal','combate']){
        const all=Array.from(ctx.musicLists[stage]);
        const round=all.map(()=>pick(stage));
        assert.deepEqual(new Set(round),new Set(all));
        assert.notEqual(pick(stage),round.at(-1));
        for(const path of all) assert.ok(fs.existsSync(path));
    }
});

test('Equipamiento mantiene abierto el reparto hasta gastar los puntos y conserva el reset',()=>{
    const me={level:5,statPoints:2},summary={};
    const node=()=>({dataset:{},children:[],appendChild(el){this.children.push(el);},
        append(el){this.appendChild(el);},replaceChildren(){this.children=[];}});
    const rows=node(),panel={dataset:{},open:false,querySelector:key=>key==='summary'?summary:rows};
    const ctx=vm.createContext({players:{p:me},myId:'p',ROLE_IDS:[],resetCharacterLevel(){},
        Dungeon:{settings:{maxLevel:10,resetPrice:50}},document:{getElementById:()=>panel,createElement:node}});
    vm.runInContext(game.slice(game.indexOf('const STAT_ALLOC_FIELDS ='),game.indexOf('function allocateStatPoint(')),ctx);
    const render=()=>ctx.renderStatPointsPanel('');
    render();
    assert.equal(summary.textContent,'Puntos disponibles: 2');
    assert.equal(panel.open,false);
    panel.open=true;
    me.statPoints=1;
    render();
    assert.ok(panel.open && rows.children.every(row=>!row.children[1].disabled));
    me.statPoints=0;
    render();
    assert.ok(panel.hidden && !panel.open);
    me.level=10;
    render();
    assert.ok(!panel.hidden && rows.children.at(-1).className==='reset-level');
});

test('Misiones de cada visitante escalan con el nivel, el historial y la reputación',()=>{
    const ctx=vm.createContext({Dungeon:rules});
    vm.runInContext(read('assets/armor/catalog.js')+'\n'+read('gear.js'),ctx);
    const catalog={...ctx.withStarterGear({}),...Astra.catalog};
    const V=vm.runInNewContext(read('social.js')+';Visitors');
    assert.equal(V.rank(9),3);
    assert.ok(V.rank(100)>4);
    for(let index=0;index<5;index++){
        const titles=new Set();
        for(let i=0;i<30;i++){
            const task=V.mission(index,i,i+1,i*4,catalog);
            titles.add(task.title);
            assert.ok(task.need.every(req=>catalog[req.id] && req.qty>0));
            if(i%3===2 || index===1) assert.ok(catalog[task.armor]?.levelReq<=i+1,'Armadura de nivel '+(i+1));
        }
        assert.equal(titles.size,5);
    }
    for(const index of [3,4]){
        const offer=n=>V.offers(index,4,catalog,Astra,Math.random,n)[0];
        assert.ok(offer(30).qty>offer(9).qty && offer(30).cost<offer(9).cost);
    }
});

test('En reposo el arma conserva el eje del antebrazo aunque cambie la orientación del jugador',()=>{
    const src=read('gear.js'),ctx=vm.createContext({});
    vm.runInContext(src.slice(src.indexOf('function alignWeapon('),src.indexOf('function supportGrip(')),ctx);
    const quaternion={set(x,y,z,w){Object.assign(this,{x,y,z,w});}};
    const position={set(x,y,z){Object.assign(this,{x,y,z});return this;},applyQuaternion(){return this;}};
    const c={weapon:{quaternion,position,userData:{}}};
    for(const cannon of [false,true]){
        c.cannon=cannon;
        for(const yaw of [0,1,-2]){
            ctx.alignWeapon(c,yaw);
            const {z,w}=quaternion;
            assert.ok(Math.abs(1-2*z*z)<1e-8);
            assert.ok(Math.abs(2*z*w+1)<1e-8);
        }
    }
});


test('Regulador: los cuatro precios visibles coinciden con el cobro',()=>{
    for(const [tier,cost] of [30,60,120,240].entries()){
        const item={utility:'regulator',location:{tier}};
        assert.equal(Astra.regulatorCost(tier),cost);
        assert.deepEqual(Astra.upgrade(item,0),{cost,next:{tier:tier+1}});
    }
});

test('Regulador máximo: los clics rápidos durante el guardado llegan a −60 y permiten volver a cero',()=>{
    const panel={id:'r',ownerId:'p',utility:'regulator',location:{type:'world',tier:4}};
    const pool={value:50,max:100,regen:1,at:1000,jobs:{},regulator:'r',adjustment:60};
    const state={character:{...pool},rooms:{home:pool}};
    const timers=new Set(),writes=[];
    const ctx=vm.createContext({myId:'p',items:{r:panel},instances:{r:panel},state,activeDungeonId:'home',
        serverNow:()=>1000,tradingNow:true,showToast:assert.fail,
        clearTimeout:fn=>timers.delete(fn),setTimeout:fn=>{timers.add(fn);return fn;},
        commitInventory:updates=>{
            state.rooms.home=updates['playerInventoryState/p/energy/rooms/home'];
            writes.push(state.rooms.home.adjustment);
        }});
    vm.runInContext(read('energy.js')+'\n'+read('production.js')+"\npowerOwner='p';powerState=state;roomPowerReady=true;",ctx);
    const flush=()=>{assert.equal(timers.size,1);const [fn]=timers;timers.clear();fn();};
    for(let i=0;i<125;i++) ctx.stepRegulator('r',-1);
    assert.equal(ctx.regulatorValue('r',pool),-60);
    flush();
    assert.equal(writes.length,0);
    ctx.tradingNow=false;
    flush();
    ctx.stepRegulator('r',1);
    flush();
    ctx.stepRegulator('r',0);
    flush();
    assert.deepEqual(writes,[-60,-59,0]);
    assert.equal(state.rooms.home.regulator,undefined);
});

test('Déficit: un aviso por transición dentro del refugio, ninguno fuera ni en mazmorras',()=>{
    const messages=[],pool={value:50,max:100,at:1000,regen:.3125,jobs:{grow_a:5000}};
    const state={character:{...pool,jobs:{}},rooms:{home:pool,cave:pool}};
    const ctx=vm.createContext({state,playerReady:true,myId:'p',players:{p:{}},activeDungeonId:'home',
        Dungeon:{isLobby:id=>id==='home'},Expedition:{active:false},passiveEnergyRate:0,
        performance:{now:()=>1000},serverNow:()=>1000,document:{getElementById:()=>({})},
        myRef:{update(){}},updateHealthBar(){},showToast:text=>messages.push(text)});
    vm.runInContext(read('energy.js')+"\npowerState=state;powerOwner='p';renderEnergyBar=()=>{};",ctx);
    const tick=()=>vm.runInContext('nextPowerFrame=0;updateEnergy()',ctx);
    tick();
    assert.equal(messages.length,0);
    pool.jobs.craft_b=5000;
    tick();tick();
    assert.equal(messages.length,1);
    assert.match(messages[0],/Déficit/);
    ctx.Expedition.active=true;tick();
    ctx.Expedition.active=false;tick();
    assert.equal(messages.length,1);
    delete pool.jobs.craft_b;tick();
    pool.jobs.recycle_c=5000;tick();
    assert.equal(messages.length,2);
    ctx.activeDungeonId='cave';tick();
    ctx.activeDungeonId='home';ctx.Expedition.active=true;tick();
    assert.equal(messages.length,2);
});

test('Regulador: cinco rangos simétricos, pasos más finos y coste proporcional',()=>{
    const E=vm.runInNewContext(read('energy.js')+';Energy');
    for(const [tier,step] of [10,5,4,2,1].entries()){
        const limits=E.limits(tier);
        assert.equal(limits.max,20+tier*10);
        assert.equal(limits.step,step);
        for(const sign of [-1,1]){
            let pct=0;
            for(let i=0;i<100;i++) pct=E.adjust(pct,sign,limits);
            assert.equal(pct,sign*limits.max);
            const pool={regulator:'r',adjustment:pct};
            assert.ok(Math.abs(E.timeFactor(pool)*E.consumption(pool)-.625)<1e-8);
        }
    }
    assert.ok(!Astra.recipes['plano-astra-red-switch']);
});

test('Cola: cancelar devuelve la reserva completa, transferir cambia el consumo y una mochila llena no pierde nada',()=>{
    const jobs=[0,1,2].map(i=>({id:'out'+i,ownerId:'p',location:{type:'container',pending:true,containerId:'a',
        work:{kind:'craft',start:i*10000,end:(i+1)*10000,copies:2,recipeId:'test',inputs:[{defId:'iron',count:3}]}}}));
    const instances=Object.fromEntries(jobs.map(o=>[o.id,o]));
    const printer=id=>({id,ownerId:'p',craftStation:true,location:{type:'world'}});
    let patch,capacity=0;
    const ctx=vm.createContext({Astra,instances,items:{a:printer('a'),b:printer('b')},defs:{iron:{stackable:true}},
        Energy:{advance:()=>({rooms:{home:{value:10,jobs:{craft_a:30000}}}})},tradingNow:false,
        stationId:'a',stationReady:()=>true,myId:'p',powerOwner:'p',activeDungeonId:'home',powerState:{},legacyPowerRoom:null,
        craftRecipes:{test:{ingredients:[{defId:'iron',count:1}]}},serverNow:()=>5000,worldItemStatus:()=>({busy:false}),
        printSeconds:()=>4,getZoneItems:()=>[],bagCapacity:()=>capacity,makeCraftInstance:defId=>({data:{id:'refund',defId}}),
        commitInventory:u=>{patch=u;return true;},showToast(){},scheduleRenderUI(){}});
    vm.runInContext(read('production.js')+';restoreStationJobs()',ctx);
    ctx.editPrintQueue('a',0,false);
    ctx.editPrintQueue('a',10000,false);
    assert.equal(patch,undefined);
    capacity=1;
    ctx.editPrintQueue('a',10000,false);
    const path='instances/items/',energy='playerInventoryState/p/energy/rooms/home';
    assert.equal(patch[path+'refund'].stackCount,6);
    assert.equal(patch[path+'out1'],null);
    assert.equal(patch[path+'out2/location/work'].start,10000);
    assert.equal(patch[energy].jobs.craft_a,20000);
    ctx.editPrintQueue('a',0,false);
    assert.equal(patch[path+'out0'],null);
    assert.equal(patch[path+'refund'].stackCount,6);
    assert.equal(patch[path+'out1/location/work'].start,5000);
    assert.equal(patch[path+'out2/location/work'].end,25000);
    assert.equal(patch[energy].jobs.craft_a,25000);
    instances.done={id:'done',ownerId:'p',location:{type:'container',pending:true,containerId:'b',
        work:{kind:'craft',start:0,end:5000}}};
    vm.runInContext('restoreStationJobs()',ctx);
    ctx.editPrintQueue('a',10000,true);
    assert.equal(patch[path+'done'],undefined);
    assert.equal(patch[path+'out1/location'].containerId,'b');
    assert.equal(patch[path+'out1/location'].work.end,13000);
    assert.equal(patch[energy].jobs.craft_b,13000);
    assert.equal(patch[path+'refund'],undefined);
    patch=undefined;
    instances.done.location.work.pausedAt=3000;
    vm.runInContext('restoreStationJobs()',ctx);
    const messages=[];
    ctx.showToast=text=>messages.push(text);
    ctx.editPrintQueue('a',10000,true);
    assert.equal(patch,undefined);
    assert.equal(messages.pop(),'No hay otra impresora libre.');
    ctx.Energy.advance=()=>({rooms:{home:{value:0,jobs:{craft_a:30000}}}});
    ctx.editPrintQueue('a',10000,true);
    assert.equal(messages.pop(),'No hay energía para iniciar la impresión.');
    delete instances.out1;
    delete instances.out2;
    instances.out0.location.work.pausedAt=2000;
    ctx.Energy.advance=()=>({rooms:{home:{value:0,waiting:{craft_a:{at:2000,end:10000}}}}});
    vm.runInContext('restoreStationJobs()',ctx);
    ctx.editPrintQueue('a',0,false);
    assert.equal(patch[path+'out0'],null);
    assert.equal(patch[energy].waiting.craft_a,undefined);
});

test('Escotilla: excluye patios, reserva la salida y solo permite máquinas a una loseta',()=>{
    const floorTiles={},loc={type:'world',x:-1,z:1};
    for(let x=0;x<5;x++) for(let z=0;z<5;z++) if(x!==2 || z!==2) floorTiles[x+'_'+z]=1;
    const hatch={utility:'airlock',id:'gate',location:loc};
    const ctx=vm.createContext({Astra,CELL_SIZE:2,players:{p:{health:10,x:-1,z:-1}},myId:'p',
        floorTiles,items:{gate:hatch},tileKey:(x,z)=>x+'_'+z});
    vm.runInContext(read('desert.js')+';'+read('expedition.js')+';'+read('production.js'),ctx);
    for(const [x,z] of [[5,3],[5,5],[-1,-1],[-3,1]]) assert.equal(ctx.Expedition.edge(x,z),undefined);
    for(const [x,z] of [[-1,1],[1,-1],[11,9],[9,11]]){
        const back=ctx.Expedition.edge(x,z);
        assert.ok(back && Math.hypot(back.x-x,back.z-z)===2);
    }
    assert.ok(ctx.Expedition.reserved(['-1_0'],false));
    assert.ok(ctx.Expedition.reserved(['0_0'],true));
    assert.ok(ctx.atMachine(hatch));
    ctx.players.p.x=-5;
    assert.equal(ctx.atMachine(hatch),false);
});

test('Armas, restos y Liberación disponibles para los tres roles',()=>{
    const d=Astra.catalog['astra-liberacion'];
    for(const role of ['tanque','caster','healer']) assert.ok(rules.spellUnlocked(d,{role,level:1}));
    assert.ok(d.cleanse && d.cooldown===180);
    assert.equal(Astra.weapons.length,10);
    assert.equal(Astra.relics.length,10);
    const recipes=Object.values(Astra.recipes);
    assert.equal(recipes.filter(r=>Astra.weapons.includes(r.resultId)).length,5);
    assert.ok(recipes.every(r=>!Astra.relics.includes(r.resultId)));
    const ctx=vm.createContext({defs:Astra.catalog});
    vm.runInContext(read('combat.js'),ctx);
    const low=Astra.npcs['astra-npc-baba'];
    const rule=low.loot.find(r=>r.category==='Armas');
    const pool=ctx.lootRulePool(rule);
    assert.ok(pool.some(w=>w.armorDesign.startsWith('Astral')));
    assert.ok(pool.every(w=>w.levelReq<=low.level));
});


test('Cada tubo representa su propio recolector y cambia con el nivel y las pausas',()=>{
    const items={},parts={};
    const relay={utility:'relay',ownerId:'p',location:{tier:0,links:['a','b','c','d']}};
    for(const [i,id] of relay.location.links.entries()){
        items[id]={ownerId:'p',renewable:true,id,location:{type:'world',idle:true}};
        parts['tube'+i]={name:'tube'+i,position:{set(){}}};
        const color={setHex(value){this.hex=value;}};
        parts['linkLight'+i]={name:'linkLight'+i,material:{color,emissive:color}};
    }
    Object.assign(items.b.location,{idle:false,startAt:1,readyAt:100});
    Object.assign(items.c.location,{idle:false,startAt:1,readyAt:5});
    const ctx=vm.createContext({Astra,items,harvestReady:(l,id,now)=>!l.pausedAt && !l.idle && l.readyAt<=now});
    vm.runInContext(read('astra-models.js'),ctx);
    const animate=ctx.stationAnimator({traverse:fn=>Object.values(parts).forEach(fn)});
    const update=()=>animate(false,0,null,false,0,relay,50);
    for(const tier of [0,1,2]){
        relay.location.tier=tier;
        update();
        assert.equal(Object.values(parts).filter(p=>p.visible).length,2+tier);
    }
    assert.equal(parts.linkLight0.lastColor,0xff1010);
    assert.equal(parts.linkLight1.lastColor,0x00ff32);
    assert.equal(parts.linkLight2.lastColor,0x0a91ff);
    items.b.location.pausedAt=10;
    update();
    assert.equal(parts.linkLight1.lastColor,0xff1010);
    assert.equal(parts.linkLight2.lastColor,0x0a91ff);
});

test('Controladores: dos mejoras, precios y límite por nivel',()=>{
    for(const utility of ['relay','turbo']){
        const device={utility,location:{type:'world'}};
        for(const price of [500,1500]){
            const upgrade=Astra.upgrade(device,0);
            assert.equal(upgrade.cost,price);
            Object.assign(device.location,upgrade.next);
        }
        assert.equal(Astra.upgrade(device,0),null);
        assert.equal(Astra.controller(device).slots,utility==='relay'?4:3);
    }
    assert.equal(Astra.catalog['astra-red-relay'].noHitbox,false);
    assert.equal(Astra.catalog['astra-red-airlock'].noHitbox,true);
});

test('Impresión: cada controlador consume una vez y acelera solo las impresoras asignadas',()=>{
    const machine=id=>({id,ownerId:'p',location:{type:'world'},craftStation:true});
    const module={...Astra.catalog['astra-red-turbo'],id:'t',ownerId:'p',location:{type:'world'}};
    const printers=['a','b','c','d'].map(machine);
    const room={jobs:{craft_a:1,craft_b:1,craft_c:1},boosters:{craft_a:'t',craft_b:'t',craft_c:'t'}};
    const {Energy}=powerDefaults;
    assert.equal(Energy.usage(room),Energy.usage({...room,boosters:{craft_a:true}}));
    for(const [tier,speed] of [25,40,50].entries()){
        module.location.tier=tier;
        const all=[module,...printers];
        printers.forEach((printer,i)=>{
            assert.equal(Astra.productionFactor(printer,all),i<=tier?100/(100+speed):1);
        });
    }
});

test('Recolección: dos de tres se alternan y el último nivel activa los cuatro',()=>{
    const machines=['a','b','c','d'].map(id=>({id,ownerId:'p',renewable:true,collectInto:'water',location:{type:'world',idle:true}}));
    const relay={id:'r',utility:'relay',ownerId:'p',location:{type:'world',links:['a','b','c'],tier:1}};
    const starts=[];
    const ctx=vm.createContext({Astra,items:Object.fromEntries(machines.map(m=>[m.id,m])),tradingNow:false,
        myId:'p',powerOwner:'p',roomPowerReady:true,powerState:{},activeDungeonId:'home',legacyPowerRoom:null,
        Energy:{advance:()=>({rooms:{home:{value:20}}})},startGenerator(m){
            starts.push(m.id);
            relay.location.last=m.id;
            Object.assign(m.location,{idle:false,readyAt:5000});
        }});
    vm.runInContext(read('expedition.js'),ctx);
    const scan=()=>ctx.Expedition.scan([relay],1000);
    scan();scan();scan();
    assert.deepEqual(starts,['a','b']);
    Object.assign(machines[0].location,{idle:true,readyAt:0});
    scan();
    assert.deepEqual(starts,['a','b','c']);
    relay.location.tier=2;
    relay.location.links.push('d');
    scan();scan();scan();
    assert.deepEqual(starts,['a','b','c','d','a']);
});

test('Los cables del controlador tienen flujo propio y no sustituyen a la red eléctrica',()=>{
    const ctx=vm.createContext({});
    const walls=read('walls.js');
    vm.runInContext(walls.slice(walls.indexOf('const cableGrid='),walls.indexOf('const wiredTiles='))+';this.grid=cableGrid;',ctx);
    const node=(id,fields)=>({key:id,item:{id,ownerId:'p',location:{},...fields}});
    const collector=node('a',{renewable:true}),relay=node('r',{utility:'relay',location:{links:['a']}});
    const wire=ctx.cableEdge('r','a','relay');
    assert.notEqual(wire,ctx.cableEdge('r','a',true));
    assert.notEqual(wire,ctx.cableEdge('r','a',false));
    collector.running=true;
    assert.equal(ctx.cableFlow(ctx.grid,[collector,relay]).get(wire),'r');
    collector.running=false;
    assert.equal(ctx.cableFlow(ctx.grid,[collector,relay]).size,0);
});

test('Controlador: respeta el último turno, las pausas y el tipo de recurso',()=>{
    const machine=id=>({id,renewable:true,collectInto:'water',ownerId:'p',location:{type:'world',x:1,z:1,idle:true}});
    const a=machine('a'),b=machine('b'),relay={id:'r',utility:'relay',ownerId:'p',
        location:{type:'world',x:3,z:1,links:['a','b'],last:'a'}};
    const starts=[],ctx=vm.createContext({Astra,items:{a,b,r:relay},myId:'p',powerOwner:'p',roomPowerReady:true,powerState:{},
        activeDungeonId:'home',legacyPowerRoom:null,Energy:{advance:()=>({rooms:{home:{value:20}}})},
        THREE:{Group:class{traverse(){} }},scene:{add(o){o.parent=this;},remove(){}},floorHeights:{},floorTiles:{},CELL_SIZE:2,
        cablePaths:()=>[],tradingNow:false,startGenerator:(o,id)=>starts.push([o.id,id])});
    vm.runInContext(read('expedition.js'),ctx);
    const scan=()=>ctx.Expedition.scan([a,b,relay],1000);
    scan();
    assert.deepEqual(starts,[['b','r']]);
    Object.assign(b.location,{readyAt:3000,idle:false});
    scan();
    Object.assign(b.location,{readyAt:800,pausedAt:500});
    scan();
    assert.equal(starts.length,1);
    delete b.location.pausedAt;
    scan();
    assert.deepEqual(starts[1],['a','r']);
    b.collectInto='resin';
    scan();
    assert.equal(starts.length,2);
});

test('Escotilla: espera diez segundos al salir y volver, orienta al refugio, daña sin filtro y mata sin aire',()=>{
    let now=1000;
    const me={id:'p',health:100,x:1,z:1};
    const hatch={id:'gate',utility:'airlock',ownerId:'p',location:{type:'world',x:1,z:-1}};
    const button={},air={},filter={},arrow={parentNode:{},style:{}},label={};
    const hud={classList:{toggle(){},remove(){}},style:{setProperty(){}},querySelectorAll:()=>[air,filter],querySelector:q=>({b:arrow,strong:label,button,small:{style:{}}})[q]};
    const ctx=vm.createContext({Astra,CELL_SIZE:2,players:{p:me},myId:'p',items:{gate:hatch},worldItemMeshes:{},getMoveSpeedFor:()=>3,
        myRef:{child:()=>({transaction:async fn=>{me.health=fn(me.health);},set:async n=>{me.health=n;}})},activeDungeonId:'home',
        floorTiles:{'0_0':true},tileKey:(x,z)=>x+'_'+z,terrainHeightAt:()=>0,casting:null,blockedByHitbox:()=>false,
        atMachine:()=>true,worldItemStatus:()=>({busy:false}),Dungeon:{isLobby:()=>true},dismissWorldControls(){},
        serverNow:()=>now,stopMovement(){},syncMyPosition(){},document:{getElementById:()=>null,createElement:()=>hud,body:{append(){}}},
        scene:{},floorHeights:{},requestModel:()=>true,tileRandom:()=>()=>1,showToast(){}});
    vm.runInContext(read('desert.js')+';refreshDesert=()=>{};'+read('expedition.js')+
        '\nconst obstacleGrid={},coverGrid={};'+game.slice(game.indexOf('function hasFloorAt('),game.indexOf('function placementCells('))+
        game.slice(game.indexOf('function npcLineBlocked('),game.indexOf('function separateNpc(')),ctx);
    const gate=ctx.Expedition;
    const notices=[];
    ctx.showToast=message=>notices.push(message);
    const arriving=gate.beginVisit(gate.visitorGates()[0],'Vega',true,now);
    assert.ok(gate.interact(hatch));
    assert.equal(gate.active,false);
    assert.match(notices.pop(),/Vega está entrando/);
    assert.equal(gate.visitorGates().length,0);
    ctx.items.other={...hatch,id:'other',location:{type:'world',x:-1,z:1}};
    assert.deepEqual(Array.from(gate.visitorGates(),g=>g.id),['other']);
    delete ctx.items.other;
    now+=12800;
    assert.ok(gate.passage(arriving,now,()=>{}));
    assert.ok(gate.interact(hatch));
    assert.equal(gate.visitorGates().length,0);
    now+=1400;gate.tick();
    assert.equal(me.z,-1);
    assert.ok(gate.sealed && button.hidden);
    now+=9999;gate.tick();
    assert.ok(gate.sealed && me.z===-1);
    now+=1401;gate.tick();
    now+=150;gate.tick();
    assert.ok(gate.outside && air.value>140 && filter.value>90 && me.z===-3);
    assert.equal(gate.prepareSupply(Astra.catalog['astra-oxygen-1']),undefined);
    assert.equal(gate.prepareSupply(Astra.catalog['astra-filter-1']),undefined);
    const departing=gate.beginVisit(gate.visitorGates()[0],'Vega',false,now);
    button.onclick();
    assert.ok(gate.outside);
    assert.match(notices.pop(),/Vega está saliendo/);
    now+=12800;
    assert.ok(gate.passage(departing,now,()=>{}));
    button.onclick();now+=1400;gate.tick();
    assert.ok(gate.sealed && me.z===-1);
    now+=11400;gate.tick();
    assert.ok(!gate.active && me.x===1 && me.z===1);
    me.x=3;ctx.blockedByHitbox=()=>true;
    gate.interact(hatch);now+=12800;gate.tick();
    me.x=100;
    now+=130000;gate.tick();
    assert.ok(gate.outside && me.health<100 && me.health>0 && !filter.value && air.value>0);
    assert.match(label.textContent,/Escotilla · \d+ m/);
    const remaining=me.health;
    gate.prepareSupply(Astra.catalog['astra-filter-2'])();
    gate.prepareSupply(Astra.catalog['astra-oxygen-1'])();
    now+=21000;gate.tick();
    assert.equal(me.health,remaining);
    assert.equal(filter.value,39);
    assert.equal(air.value,29);
    now+=30000;gate.tick();
    assert.equal(me.health,0);
    now+=150;gate.tick();
    assert.ok(!gate.active && me.x===100);
});


test('Escotilla: mover conserva la celda exterior marcada incluso detrás del muro',()=>{
    const hatch={utility:'airlock',id:'gate',location:{type:'world',x:1,z:1}};
    const ctx=vm.createContext({CELL_SIZE:2,floorTiles:{'0_0':true,'1_0':'transparent'},tileKey:(x,z)=>x+'_'+z,
        isArmorItem:()=>false,worldItemElev:()=>0,terrainHeightAt:()=>0,sight:{visible:()=>false},placementOverlapsItem:()=>false});
    vm.runInContext(read('desert.js')+';'+read('expedition.js')+';'+
        game.slice(game.indexOf('function supportsPlacement('),game.indexOf('function worldItemDespawns('))+
        game.slice(game.indexOf('function worldDestination('),game.indexOf('function beginWorldPlacement(')),ctx);
    const target=(x,z)=>ctx.worldDestination(hatch,{x,z});
    const dest=target(-.4,1.4);
    assert.ok(dest.valid && dest.x===-1 && dest.z===1);
    for(const [x,z] of [[1,1],[-1,-1],[-3,1],[3,-1]]) assert.ok(!target(x,z).valid);
    ctx.placementOverlapsItem=()=>true;
    assert.ok(!target(-1,1).valid);
});


test('Túnel: reemplaza solo la pared elegida y la restaura al retirar la escotilla',()=>{
    const ctx=vm.createContext({CELL_SIZE:2,tileKey:(x,z)=>x+'_'+z,floorTiles:{'0_0':true},
        items:{g:{utility:'airlock',location:{type:'world',x:-1,z:1}}},
        worldItemMeshes:{g:{rotation:{}}},tileMeshes:{'0_0':{}},calls:0});
    vm.runInContext('function updateTileWalls(){calls++}'+read('desert.js')+';'+read('expedition.js'),ctx);
    const e=ctx.Expedition;
    e.syncDoors();
    assert.equal(ctx.worldItemMeshes.g.rotation.y,-Math.PI/2);
    assert.ok(e.opening(0,0,-1,0));
    assert.ok(!e.opening(0,0,0,1));
    assert.ok(e.reserved(['-2_0'],false));
    delete ctx.worldItemMeshes.g;
    e.syncDoors();
    assert.equal(ctx.calls,2);
    assert.ok(!e.opening(0,0,-1,0));
});

test('Desierto: los restos mantienen su posición y dejan al menos veinte metros entre cofres',()=>{
    const walls=read('walls.js');
    const e=vm.runInNewContext(walls.slice(walls.indexOf('function tileRandom'),walls.indexOf('function grassPatch'))+read('expedition.js')+';Expedition');
    const sites=[];
    for(let i=-5;i<=5;i++) for(let j=-5;j<=5;j++){
        const site=e.wreckSite(i,j,1234);
        if(!site) continue;
        assert.equal(e.wreckSite(i,j,1234).x,site.x);
        for(const p of sites) assert.ok(Math.hypot(site.x-p.x,site.z-p.z)>=20);
        sites.push(site);
    }
    assert.ok(sites.length>50 && sites.length<110);
});


test('Bolsa de expedición: diez casillas, entrega atómica al retirar y protección con mochila llena',()=>{
    const slots={children:[],replaceChildren(){this.children=[];},append(node){this.children.push(node);}};
    const panel={querySelector:()=>({})},cell=()=>({classList:{add(){}}});
    let patch,capacity=0;
    const ctx=vm.createContext({myId:'p',Astra,defs:Astra.catalog,instances:{},tradingNow:false,craftSquare:cell,
        document:{createElement:cell,getElementById:id=>id==='expedition-bag'?panel:slots},
        makeCraftInstance:defId=>({data:{id:'item',defId,ownerId:'p'}}),getZoneItems:()=>[],bagCapacity:()=>capacity,
        showToast(){},commitInventory:u=>{patch=u;return true;}});
    vm.runInContext(read('production.js')+';'+read('expedition.js'),ctx);
    ctx.Expedition.loadCargo('p',[Astra.parts[0],Astra.weapons[0]]);
    assert.equal(slots.children.length,10);
    slots.children[0].onclick();
    assert.equal(patch,undefined);
    capacity=1;
    slots.children[1].onclick();
    assert.equal(patch['instances/items/item'].defId,Astra.weapons[0]);
    assert.deepEqual(JSON.parse(JSON.stringify(patch['playerInventoryState/p/expeditionCargo'])),[{id:Astra.parts[0],count:1}]);
    ctx.Expedition.loadCargo('p',[{id:Astra.parts[0],count:4}]);
    slots.children[0].onclick();
    assert.equal(patch['instances/items/item'].stackCount,4);
    assert.equal(patch['playerInventoryState/p/expeditionCargo'],null);
});

test('Cajas: un lote base, equipo adicional y legendarios escasos del nivel actual',()=>{
    const walls=read('walls.js'),defs={...Astra.catalog},p={level:17};
    const e=vm.runInNewContext(walls.slice(walls.indexOf('function tileRandom'),walls.indexOf('function grassPatch'))+read('expedition.js')+';Expedition',
        {Astra,defs,myId:'p',players:{p}});
    e.addRewards(defs,30);
    const trip={seed:876,rolls:new Map()};
    let gear=0,legend=0,units=0,stacks=0;
    for(let i=0;i<3000;i++){
        const slots=e.rewardFor(trip,i);
        assert.equal(slots.length,6);
        assert.equal(e.rewardFor(trip,i),slots);
        assert.ok(slots[0]);
        units+=slots.reduce((sum,o)=>sum+(o?.count||0),0);
        stacks+=slots.filter(Boolean).length;
        for(const item of slots.filter(Boolean)){
            const def=defs[item.id];
            assert.ok(def && !Astra.relics.slice(0,3).includes(item.id));
            if(def.rarity==='Legendario'){legend++;assert.equal(def.levelReq,p.level);}
            else if(def.armorPart) gear++;
        }
    }
    assert.ok(gear>600 && gear<900);
    assert.ok(legend>10 && legend<55);
    assert.ok(units/3000>2.5 && units/3000<3.1);
    assert.ok(stacks/3000>1.2 && stacks/3000<1.4);
    const loot=[{id:'a'},{id:'b'},{id:'c'}],cargo=Array(9).fill({});
    e.takeLoot(cargo,loot);
    assert.equal(cargo.length,10);
    assert.ok(loot[1] && loot[2]);
});

test('Desde el desierto no se dibujan máquinas ni interiores y al terminar se restaura la escena',()=>{
    const body={visible:true,userData:{}},tile={visible:true,userData:{appliedKey:'t:losa'}};
    const station={visible:true,userData:{worldItemId:'taller'}},sand={visible:true,userData:{desert:true}};
    const ctx=vm.createContext({players:{p:{mesh:body}},myId:'p',moveMarker:null,Expedition:{exterior:true},
        THREE:{CanvasTexture:class{},Vector2:class{}},document:{createElement:()=>({getContext:()=>({})})},
        brushPreviewGroup:null,brushCircle:null,placementPreview:null,hoverWorldBox:null,aimCone:null,rangeIndicator:null});
    const sight=vm.runInContext(read('vision.js')+';createDungeonSight(8)',ctx);
    sight.update({x:10,z:10});
    assert.equal(sight.visible({x:10,z:10}),false);
    ctx.moveMarker={visible:true,userData:{desert:true}};
    const scene={children:[body,tile,station,sand,ctx.moveMarker]};
    sight.render(scene,{}, {render(){
        assert.deepEqual(scene.children.map(o=>o.visible),[true,false,false,true,true]);
    }});
    assert.ok(scene.children.every(o=>o.visible));
});

test('La semilla cambia el mapa entre excursiones y el botín de una misma caja se resuelve una sola vez',()=>{
    const walls=read('walls.js');
    const e=vm.runInNewContext(walls.slice(walls.indexOf('function tileRandom'),walls.indexOf('function grassPatch'))+read('expedition.js')+';Expedition',
        {Astra,defs:Astra.catalog,myId:'p',players:{p:{level:1}}});
    const layout=seed=>Array.from({length:20},(_,i)=>e.wreckSite(i,2,seed)?.x);
    assert.notDeepEqual(layout(125),layout(126));
    assert.ok(Array.from({length:100},(_,seed)=>e.wreckSite(0,0,seed)).some(site=>site && (site.x<10 || site.x>22)));
    assert.deepEqual(layout(125),layout(125));
    const trip={seed:125,rolls:new Map()};
    const first=e.rewardFor(trip,'a');
    e.rewardFor(trip,'b');
    assert.equal(e.rewardFor(trip,'a'),first);
    assert.equal(trip.rolls.size,2);
});


test('Desierto: omite búsquedas lejanas y conserva la luz en bordes y diagonales',()=>{
    const ctx=vm.createContext({CELL_SIZE:2,THREE:{BufferAttribute:class{constructor(array){this.array=array;}}}});
    vm.runInContext(read('desert.js'),ctx);
    const points=[[0,0],[-5.9,0],[7.9,1],[5,6],[10,0],[19,0],[20,0],[-21,0]];
    const position={count:points.length,getX:i=>points[i][0],getZ:i=>points[i][1]};
    const geometry={attributes:{position},setAttribute(k,v){this.attributes[k]=v;}};
    const distance=ctx.wallDistance;
    let calls=0;
    ctx.wallDistance=(...args)=>{calls++;return distance(...args);};
    ctx.setWallDistances(geometry,{'0_0':true,'5_0':'transparent','9_0':true},-10,-10,20);
    assert.deepEqual(Array.from(geometry.attributes.wallDistance.array),[0,Math.fround(5.9),Math.fround(5.9),5,6,5,6,6]);
    assert.equal(calls,5);
});

test('Desierto interior: el alcance de la luz se mide desde cada pared y el viento queda quieto',()=>{
    let time=0,mesh;
    const ctx=vm.createContext({CELL_SIZE:2,cornerHeight:()=>0,performance:{now:()=>time},
        Expedition:{exterior:false},THREE:{DataTexture:class{},MeshBasicMaterial:class{userData={}}},
        facets:()=>({tri(){},quad(){},mesh:material=>({material,userData:{},geometry:{dispose(){}}})})});
    const walls=read('walls.js');
    vm.runInContext(walls.slice(walls.indexOf('function tileRandom'),walls.indexOf('function grassPatch'))+read('desert.js'),ctx);
    const solid=(x,z)=>x===0 && z===0;
    assert.equal(ctx.wallDistance(2,1,solid),0);
    assert.equal(ctx.wallDistance(-3,1,solid),3);
    assert.equal(ctx.wallDistance(5,6,solid),5);
    assert.equal(ctx.wallDistance(20,1,solid),6);
    const scene={add(m){mesh=m;},remove(){}},tiles={'0_0':true},heights={};
    const frame=()=>{time+=100;mesh.onBeforeRender();};
    for(const away of [false,true,false]){
        ctx.Expedition.exterior=away;
        ctx.refreshDesert(scene,{x:1,z:1},tiles,heights);
        const state=mesh.material.userData.sand,initial=state.wind.value[0];
        for(let i=0;i<15;i++) frame();
        assert.equal(state.exposure.value,Number(away));
        assert.equal(state.wind.value[0]!==initial,away);
    }
});


test('Consumo mostrado: hasta tres decimales sin alterar el gasto real',()=>{
    const E=powerDefaults.Energy;
    for(let adjustment=-60;adjustment<=60;adjustment++){
        const pool={regulator:'r',adjustment};
        assert.match(E.consumptionLabel(pool),/^[0-9]+(,[0-9]{1,3})?$/);
        assert.ok(Math.abs(E.consumption(pool)-.3125*(1+adjustment/100))<1e-10);
    }
});

test('El registro conserva ocho pérdidas reales y respeta escudos, protección y vida restante',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('combat.js'),ctx);
    const hit={attacker:{name:'Rival'},type:'magic',attack:'Crítico'};
    const damage=(p,n)=>ctx.shieldChange(p,20,n,'',0,0,hit);
    let p=damage({health:50,shield:12},10);
    assert.equal(p.combatLog,undefined);
    assert.equal(damage({...p,protectedUntil:21},8).combatLog,undefined);
    p=damage(p,5);
    assert.equal(p.combatLog[0].loss,3);
    for(let i=0;i<7;i++) p=damage(p,1);
    p=damage(p,100);
    assert.equal(p.combatLog.length,8);
    assert.equal(p.combatLog[0].loss,1);
    assert.equal(p.combatLog[7].loss,40);
    assert.equal(p.combatLog[7].name,'Rival');
});

test('Exterior: las cajas normales y la de Iria bloquean el recorrido mientras están presentes',()=>{
    const ctx=vm.createContext({trip:{outside:true},boxes:new Map()});
    const src=read('expedition.js');
    vm.runInContext(read('desert.js')+'\n'+src.slice(src.indexOf('function chestBlocks('),src.indexOf('function oldChest('))+
        '\nglobalThis.Expedition={chestBlocks};',ctx);
    for(const key of ['iria','wreck_1_2']){
        ctx.boxes.set(key,{position:{x:1,z:0}});
        assert.equal(ctx.desertRockBlocks({x:-2,z:0},4,0),true);
        assert.equal(ctx.desertRockBlocks({x:-2,z:1},4,1),false);
        assert.equal(ctx.desertRockBlocks({x:1,z:.2},1,2),false);
        ctx.boxes.clear();
        assert.equal(ctx.desertRockBlocks({x:-2,z:0},4,0),false);
    }
});

test('Exterior: una roca bloquea cruces largos, permite bordearla y salir desde dentro',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('desert.js')+';desertCache={rocks:[{x:0,z:0,radius:1}]}',ctx);
    assert.ok(ctx.desertRockBlocks({x:-3,z:0},3,0));
    assert.ok(ctx.desertRockBlocks({x:0,z:2},0,1.25));
    assert.ok(!ctx.desertRockBlocks({x:-3,z:1.4},3,1.4));
    assert.ok(!ctx.desertRockBlocks({x:0,z:.5},0,1));
});

test('La caja de Iria evita las rocas, espera al diálogo y aparece una sola vez',()=>{
    let now=1000,blocked=true;
    const me={x:1,z:11},lesson={killedAt:now},added=[];
    const trip={lesson,out:{x:1,z:9},exit:{x:1,z:11},seed:20};
    const ctx={serverNow:()=>now,trip,boxes:new Map(),scene:{add:b=>added.push(b)},
        THREE:{Group:class{userData={};position={set(x,y,z){Object.assign(this,{x,y,z});}};traverse(){}}},
        oldChest(){},desertHeight:()=>2,tileRandom:()=>()=>.5,
        distance:(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),
        npcLineBlocked(from,to,r){assert.ok(from.expedition);assert.equal(r,.7);return blocked || to.x<2;}};
    const src=read('expedition.js');
    const salvage=vm.runInNewContext(src.slice(src.indexOf('function placeLessonChest('),src.indexOf('function click(ray)'))+';salvage',ctx);
    salvage(me);
    assert.equal(added.length,0);
    now+=8001;
    salvage(me);
    assert.equal(added.length,0);
    blocked=false;
    salvage(me);
    salvage(me);
    assert.equal(added.length,1);
    assert.equal(ctx.boxes.get('iria'),lesson.chest);
    assert.ok(lesson.chest.position.x>=2);
    assert.equal(lesson.chest.position.y,2);
});

test('Exterior: los restos se desvanecen antes de la carga a 16 m con pasos de 2 m',()=>{
    const e=vm.runInNewContext(read('expedition.js')+';Expedition');
    assert.deepEqual([0,9,11,13,14,16].map(e.salvageOpacity),[1,1,.5,0,0,0]);
});

test('Los seis suministros se imprimen y consumen una unidad solo al confirmar inventario',()=>{
    let allowed=false,gains=0;
    const writes=[],ctx=vm.createContext({myId:'p',players:{p:{health:10}},items:{},
        Expedition:{prepareSupply:item=>allowed?()=>{gains+=item.seconds}:null},
        commitInventory:(patch,done)=>writes.push({patch,done})});
    vm.runInContext(read('inventory.js')+'\n'+read('production.js'),ctx);
    const list=Object.values(Astra.catalog).filter(d=>d.supply);
    assert.equal(list.length,6);
    for(const d of list){
        assert.equal(Astra.craftGroup(Astra.recipes['plano-'+d.id],Astra.catalog),'consumables');
        ctx.items.cap={...d,ownerId:'p',slot:0,stackCount:2};
        allowed=false;ctx.useCapsule('cap');
        assert.equal(writes.length,0);
        allowed=true;ctx.useCapsule('cap');
        const {patch,done}=writes.pop();
        assert.equal(patch['instances/items/cap/stackCount'],1);
        assert.equal(gains,0);
        done();assert.equal(gains,d.seconds);gains=0;
    }
});

test('El NPC exterior persigue, ataca, recibe daño, entrega una vez en la bolsa y se retira',()=>{
    let now=100000;
    const me={id:'p',health:100,maxHealth:100,x:0,z:0,level:12},trip={outside:true,seed:42,spawnAt:1,out:{x:12,z:0},cargo:[]};
    const ctx=vm.createContext({myId:'p',players:{p:me},trip,enemies:{},enemyMeshes:{},Astra,npcDefs:Astra.npcs,
        Date:{now:()=>now},serverNow:()=>now,mitigateDamage:n=>n,defs:Astra.catalog,
        terrainHeightAt:()=>0,hasFloorAt:()=>false,desertRockBlocks:()=>false,requestModel:()=>false,
        npcLastAttack:{},npcLastHitAt:{},npcPathCache:{},effects:{},obstacleGrid:{},coverGrid:{},
        showToast(){},renderCargo(){},publishDamageNumber(){},getEnemySpeedFactor:()=>1,
        selectedEnemyId:null,lockedTargetId:null,updateEnemyMesh:e=>ctx.enemyMeshes[e.id]={},
        releaseEnemyMesh:id=>delete ctx.enemyMeshes[id],db:{ref:path=>{
            assert.equal(path,'players/p');
            return {transaction:fn=>Object.assign(me,fn(me))};
        }}});
    const src=read('expedition.js');
    vm.runInContext(read('combat.js')+'\nconst distance=distanceXZ;'+src.slice(src.indexOf('function clearSandEnemy('),src.indexOf('function updateTrip('))+
        game.slice(game.indexOf('function npcLineBlocked('),game.indexOf('function setMoveTarget('))+
        game.slice(game.indexOf('function fightNpc('),game.indexOf('function connectNPCs('))+
        game.slice(game.indexOf('function damageEnemyById('),game.indexOf('function applySkillHit(')),ctx);
    ctx.Expedition={outside:true,enemyDrop:ctx.enemyDrop};
    assert.equal(ctx.sandEnemy('test',{level:1},0,0,now).level,1);
    ctx.sandNpcTick(ctx.fightNpc);
    const e=ctx.enemies[trip.enemyId];
    assert.equal(e.level,10);
    for(let i=0;i<14;i++){now+=200;ctx.sandNpcTick(ctx.fightNpc);}
    assert.ok(Math.hypot(e.x,e.z)<=1.6);
    assert.ok(me.health<100);
    ctx.damageEnemyById(e.id,10,'p');
    assert.equal(e.health,e.maxHealth-10);
    ctx.damageEnemyById(e.id,e.health,'p');
    ctx.damageEnemyById(e.id,5,'p');
    assert.equal(trip.cargo.length,1);
    assert.equal(trip.cargo[0].count,1);
    now+=1300;ctx.sandNpcTick(ctx.fightNpc);
    assert.equal(ctx.enemies[e.id],undefined);
    assert.equal(ctx.enemyMeshes[e.id],undefined);
});

test('Caja exterior: doble clic, cerrar, reabrir y recoger todo sin duplicar',()=>{
    const nodes={},cargo=[],loot=[{id:'a',count:2},{id:'b',count:1},null,null,null,null];
    const box={position:{},userData:{key:'k',unlocked:true,loot}};
    const trip={outside:true,cargo,opened:new Set()},node=()=>({classList:{add(){}},replaceChildren(){this.children=[]},append(slot){this.children.push(slot)}});
    const ctx=vm.createContext({trip,boxes:new Map([['k',box]]),openingBox:null,players:{p:{health:10}},myId:'p',
        distance:()=>0,document:{getElementById:id=>nodes[id]??=node(),createElement:node},
        craftSquare:node,openPanel:p=>p.hidden=false,renderCargo(){},showToast(){}});
    const src=read('expedition.js');
    vm.runInContext(src.slice(src.indexOf('function inspect(box)'),src.indexOf('function animateLid(')),ctx);
    ctx.inspect(box);
    const slots=nodes['salvage-slots'];
    assert.equal(slots.children.length,6);
    slots.children[0].ondblclick();
    assert.equal(cargo.length,1);
    nodes['salvage-close'].onclick();
    ctx.inspect(box);
    assert.equal(slots.children[0].ondblclick,undefined);
    nodes['salvage-all'].onclick();
    assert.deepEqual(cargo.map(o=>o.id),['a','b']);
    assert.ok(nodes['salvage-panel'].hidden && trip.opened.has('k'));
});

test('Cada clase empieza con dos teclas activas. Golpe va en Q y Arremetida en W',()=>{
    const src=read('inventory.js'),{catalog}=require('./astra.js');
    const starter=vm.runInNewContext(src.slice(0,src.indexOf('function actionBarPatch'))+';starterActionBar',
        {barKey:k=>k,canUseSpell:(d,p)=>!d.passive && rules.spellUnlocked(d,p)});
    const first=(role,defs=catalog)=>Object.values(starter('p',role,defs).slots).slice(0,2).map(slot=>{
        assert.ok(!defs[slot.defId].passive && rules.spellUnlocked(defs[slot.defId],{role,level:1}));
        return [slot.key,slot.defId];
    });
    assert.deepEqual(first('tanque'),[['q','astra-golpe'],['w','astra-carga']]);
    assert.deepEqual(first('healer'),[['q','astra-pulso-vital'],['w','astra-amparo']]);
    assert.deepEqual(first('caster').map(([key])=>key),['q','w']);
    const custom={...catalog,hit:{...catalog['astra-golpe'],id:'hit',name:'Golpe básico'}};
    assert.deepEqual(first('tanque',custom),[['q','hit'],['w','astra-carga']]);
});

test('Healer: el impacto cura al tirador. Amparo cura hasta el máximo y absorbe daño por seis segundos',()=>{
    const {catalog}=require('./astra.js'),timers=[],hits=[];
    const me={id:'me',health:30,maxHealth:70,x:0,z:0},mob={id:'mob',health:100,x:9,z:0};
    const ctx=vm.createContext({myId:'me',players:{me},enemies:{mob},effects:{},scene:null,sight:null,
        Expedition:{outside:true},serverNow:()=>1000,cooldowns:{},setTimeout:fn=>timers.push(fn),
        rollPlayerDamage:(id,amount)=>({amount}),mitigateDamage:n=>n,damageEnemyById:(id,n)=>hits.push([id,n]),
        db:{ref:path=>({set(){},transaction:async fn=>{
            if(path==='players/me/health') me.health=fn(me.health)??me.health;
            else {assert.equal(path,'players/me');Object.assign(me,fn(me));}
            return {committed:false};
        }})}});
    vm.runInContext(read('combat.js')+'\n'+read('skills.js'),ctx);
    const shoot=()=>ctx.skillKit.fire(catalog['astra-pulso-vital'],{attack:true,id:'mob'});
    shoot();
    assert.equal(me.health,30);
    timers.shift()();
    assert.deepEqual(hits,[['mob',18]]);
    assert.equal(me.health,35);
    shoot();mob.health=0;timers.shift()();
    assert.equal(me.health,35);
    ctx.skillKit.fire(catalog['astra-amparo'],{attack:false});
    assert.equal(me.health,70);
    assert.equal(me.shield,25);
    assert.equal(ctx.shieldChange(me,6999,30).health,65);
    assert.equal(ctx.shieldChange(me,7000,30).health,40);
    ctx.skillKit.fire(catalog['astra-amparo'],{attack:false});
    assert.equal(me.shield,25);
});

test('Personaje nuevo recibe en Q W E los primeros hechizos activos de su lista',()=>{
    const src=read('inventory.js');
    const starter=vm.runInNewContext(src.slice(0,src.indexOf('function actionBarPatch'))+';starterActionBar',
        {barKey:k=>k,canUseSpell:(d,p)=>!d.passive && rules.spellUnlocked(d,p)});
    const base={kind:'skill',skillRole:'caster',unlockLevel:1,published:true};
    const catalog={z:{...base,name:'Zeta'},a:{...base,name:'Aura'},b:{...base,name:'Bola'},c:{...base,name:'Carga'},
        passive:{...base,name:'A',passive:true},locked:{...base,name:'A',unlockLevel:2},
        hidden:{...base,name:'A',published:false},other:{...base,name:'A',skillRole:'tanque'}};
    const slots=starter('p','caster',catalog).slots;
    assert.deepEqual(Object.values(slots).map(s=>[s.key,s.itemId]),[['q','spell_p_a'],['w','spell_p_b'],['e','spell_p_c']]);
    assert.equal(Object.keys(starter('p','tanque',catalog).slots).length,1);
});


test('Sala: el visitante comparte solo su aspecto, incluso si los ítems llegan después',()=>{
    const gear={ownerId:'visita',equipped:true,armorPart:'cabeza',armorDesign:'Boreal',damage:100,id:'privado'};
    const players={visita:{id:'visita'},yo:{id:'yo'}},items={};
    const seen=[];
    const ctx=vm.createContext({players,items,myId:'yo',Dungeon:rules,serverNow:()=>100,
        ARMOR_PARTS:[{id:'cabeza'}],ARMOR_DESIGNS:[{id:'Boreal'},{id:'Fenix'}],updateHealthBar(){},
        refreshPlayerArmor:p=>seen.push(ctx.equippedArmorFor(p.id).map(i=>i.armorDesign).join())});
    const rig=read('character.js');
    vm.runInContext(rig.slice(rig.indexOf('function armorPartById('),rig.indexOf('function clearPlayerArmor('))+
        game.slice(game.indexOf('function syncPlayerFromDb('),game.indexOf('function addPlayer(')),ctx);
    const sync=outfit=>ctx.syncPlayerFromDb('visita',{online:true,outfit,health:100});
    const outfit=ctx.outfitSignature([gear]);
    assert.equal(outfit,'Boreal:cabeza');
    sync(outfit);
    items.stale={...gear,armorDesign:'Fenix'};
    sync(outfit);
    sync('Fenix:cabeza|Inexistente:torso');
    sync('');
    sync(undefined);
    assert.deepEqual(seen,['Boreal','Fenix','','Fenix']);
    assert.equal(ctx.equippedArmorFor('yo').length,0);
});

test('Una descarga fallida no bloquea la pieza ni su ranura al reconectar',async()=>{
    const design={id:'Boreal',urls:true,parts:{casco:'casco.glb'}};
    let requests=0;
    const ctx=vm.createContext({ARMOR_DESIGNS:[design],armorTemplates:{},AbortController,
        THREE:{GLTFLoader:class{parse(bytes,path,ok){ok({scene:{getObjectByName:()=>null}})}}},
        worldArmorPartNames:()=>['casco'],refreshAllArmor(){},updateWorldItemMeshes(){},
        console:{warn(){}},setTimeout(fn,ms){if(ms<20000)queueMicrotask(fn);},clearTimeout(){},
        fetch:async()=>({ok:++requests>3,status:503,arrayBuffer:async()=>new ArrayBuffer(8)})});
    vm.runInContext(read('character.js'),ctx);
    const item={armorDesign:'Boreal',armorPart:'cabeza'};
    await Promise.all([ctx.requestArmor(item),ctx.requestArmor(item)]);
    assert.equal(requests,3);
    assert.equal(ctx.armorNode('Boreal','casco'),null);
    await ctx.requestArmor(item);
    assert.ok(ctx.armorNode('Boreal','casco'));
    await ctx.requestArmor(item);
    assert.equal(requests,4);
});

test('/change vincula un JSON local, conserva cambios externos y protege contra escrituras simultáneas',async()=>{
    let raw='[]',concurrent=false,aborted=false,granted=false;
    const file={
        name:'changes.json',
        queryPermission:async()=>granted?'granted':'prompt',
        requestPermission:async()=>{granted=true;return 'granted';},
        getFile:async()=>({text:async()=>raw}),
        isSameEntry:async other=>other===file,
        async createWritable(){
            let buffer;
            return {
                async write(data){buffer=data;if(concurrent) raw+=' ';},
                async close(){raw=buffer;},
                async abort(){aborted=true;}
            };
        }
    };
    const buttons=[{},{},{}];
    const dialog={
        style:{},setAttribute(){},querySelectorAll:()=>buttons,querySelector:()=>({}),
        showModal(){queueMicrotask(async()=>{await buttons[1].onclick();await buttons[2].onclick();});},
        close(){this.onclose();},remove(){}
    };
    const ctx=vm.createContext({
        isAdmin:false,ADMIN_UID:'admin',firebase:{auth:()=>({currentUser:{uid:'admin'}})},
        navigator:{},window:{showOpenFilePicker:async()=>[file]},showToast(){},
        document:{body:{append(){}},createElement:()=>dialog}
    });
    const api=vm.runInContext(read('changes.js').replace('return {run};','return {run,request,readRows};')+';LocalChanges',ctx);
    await assert.rejects(api.run('privada'),/administradores/);
    ctx.isAdmin=true;
    await api.run('Revisar iluminación');
    const [task]=JSON.parse(raw);
    assert.deepEqual(task,{id:1,text:'Revisar iluminación',priority:'Media',done:false});
    const other={...task,id:2,text:'Otra tarea'};
    raw=JSON.stringify([task,other]);
    await api.request({...task,priority:'Alta',done:true},task,file);
    const [saved,unchanged]=JSON.parse(raw);
    assert.equal(saved.done,true);
    assert.equal(saved.priority,'Alta');
    assert.deepEqual(unchanged,other);
    await assert.rejects(api.request(task,task,file),/tarea cambió/);
    concurrent=true;
    await assert.rejects(api.run('Se solapa'),/archivo cambió/);
    assert.ok(aborted);
    assert.equal(JSON.parse(raw).length,2);
    raw='{"otro":1}';
    await assert.rejects(api.run('No sobrescribir'),/formato/);
    assert.equal(raw,'{"otro":1}');
    delete ctx.window.showOpenFilePicker;
    await assert.rejects(api.run('Sin soporte'),/navegador/);
});

test('DPS nuevo: Q Pulso, W Área gélida y E Liberación, con preferencia por el catálogo publicado',()=>{
    const src=read('inventory.js');
    const starter=vm.runInNewContext(src.slice(0,src.indexOf('function actionBarPatch'))+';starterActionBar',
        {barKey:k=>k,canUseSpell:(d,p)=>!d.passive && rules.spellUnlocked(d,p)});
    const keys=defs=>Object.values(starter('p','caster',defs).slots).map(s=>[s.key,s.defId]);
    assert.deepEqual(keys(Astra.catalog),[['q','astra-pulso'],['w','astra-area-gelida'],['e','astra-liberacion']]);
    const base={kind:'skill',skillRole:'caster',unlockLevel:1,published:true};
    assert.deepEqual(keys({...Astra.catalog,p:{...base,name:'PULSO'},w:{...base,name:'Area gelida'}}),
        [['q','p'],['w','w'],['e','astra-liberacion']]);
});

test('Caminata del NPC: un pie permanece en el suelo y el talón trasero sube menos de 9 cm',()=>{
    const source=read('character.js'),ctx=vm.createContext({});
    vm.runInContext(source.slice(source.indexOf('function easePose('),source.indexOf('function poseDefeat(')),ctx);
    function ankle(phase){
        const [hip,knee,shoe]=Array.from({length:3},()=>({rotation:{}}));
        const height=.892+.036*Math.sin(phase)**2;
        ctx.poseWalkingLeg(hip,knee,shoe,phase,1,height,0);
        const thigh=hip.rotation.z,shin=thigh+knee.rotation.z;
        assert.ok(Math.abs(shin+shoe.rotation.z)<1e-7);
        return height-.06-.46*Math.cos(thigh)-.34*Math.cos(shin);
    }
    for(let i=0;i<120;i++){
        const phase=Math.PI*i/60;
        const feet=[ankle(phase),ankle(phase+Math.PI)];
        assert.ok(Math.abs(Math.min(...feet)-.09)<.001);
        assert.ok(Math.max(...feet)<.18);
    }
});

test('Rechazar un encargo conserva al visitante y sus ofertas, sin cobrar ni sumar reputación',()=>{
    for(const accept of [false,true]){
        const {ctx,advance,nodes,scene}=visitorRoom();
        ctx.floorTiles={'0_0':1};
        ctx.items.gate={id:'gate',ownerId:'p',utility:'airlock',location:{type:'world',x:1,z:-1}};
        advance(0);advance(901000);advance(12800);
        assert.ok(ctx.clickVisitor());
        const shop=nodes.find(n=>n.className==='visit-shop'),[actions,content]=shop.children;
        const card=()=>content.children.find(n=>n.className==='visit-mission');
        const first=card().task;
        ctx.commitInventory=(updates,ok,msg,cost)=>{
            assert.deepEqual(Object.keys(updates),['playerInventoryState/p/visitorMissions/Vega']);
            assert.equal(cost||0,0);ok();
        };
        if(accept) actions.children.find(n=>n.className==='visit-accept').onclick();
        actions.children.find(n=>n.textContent==='No me interesa').onclick();
        assert.ok(!shop.hidden && !card());
        assert.ok(content.children.some(n=>n.className==='visit-offer'));
        assert.ok(nodes.some(n=>n.textContent?.includes('otro encargo')));
        assert.equal(ctx.visitorReputation.Vega,undefined);
        const next=ctx.visitorMissions.Vega;
        assert.equal(next.done,0);
        assert.equal(next.active,undefined);
        const v=vm.runInContext('Visitors',ctx);
        assert.notEqual(v.mission(0,0,1,0,ctx.defs,next.offset).title,first.title);
        assert.ok(scene.size>=1);
        ctx.clickVisitor();
        assert.equal(card(),undefined);
    }
});

test('Refugio: solo baja la luz ambiente, las lámparas se apagan sin parpadeo y el exterior conserva su luz',()=>{
    const ctx=vm.createContext({Dungeon:rules,activeDungeonId:'home_p',Expedition:{exterior:false},
        ambientLightRef:{},hemisphereLightRef:{},visualSettings:{ambient:80},mainDirectionalLight:{},
        scene:null,sight:null,performance:{now:()=>0},renderer:{domElement:{style:{}}},sceneFilter:'',lastSceneFade:1});
    vm.runInContext(read('energy.js')+'\n'+game.slice(game.indexOf('function updateAmbientLight('),game.indexOf('function applyVisualSettings(')),ctx);
    const sample=value=>vm.runInContext('lightCharge='+value+';updateAmbientLight();ambientLightRef.intensity',ctx);
    const full=sample(1);
    assert.ok(Math.abs(full-.44)<1e-9);
    assert.equal(ctx.hemisphereLightRef.intensity,.4);
    assert.ok(sample(.5)<full && sample(.01)<sample(.5));
    assert.equal(ctx.shelterLightsOn(),true);
    assert.equal(sample(0),0);
    assert.equal(ctx.mainDirectionalLight.intensity,0);
    assert.equal(ctx.renderer.domElement.style.filter,' brightness(0)');
    assert.equal(ctx.shelterLightsOn(),false);
    ctx.Expedition.exterior=true;
    assert.equal(sample(0),full);
    ctx.Expedition.exterior=false;
    ctx.activeDungeonId='cave';
    assert.equal(sample(0),full);
    assert.equal(ctx.shelterLightsOn(),true);
});

test('Corte y retorno: un sonido por transición, dos intentos y subida progresiva sin repetir al entrar',()=>{
    let now=0;
    const sounds=[];
    const ctx=vm.createContext({Dungeon:rules,activeDungeonId:'home_p',Expedition:{active:false,exterior:false},
        gameAudio:{play:name=>sounds.push(name)},performance:{now:()=>now}});
    vm.runInContext(read('energy.js'),ctx);
    const charge=value=>ctx.updateShelterCharge('home_p',{value,max:100});
    charge(20);
    charge(.01);
    assert.equal(ctx.shelterLightsOn(),true);
    assert.equal(sounds.length,0);
    charge(0);charge(0);
    assert.equal(ctx.shelterFade(3500),0);
    now=4000;charge(.1);charge(.2);
    assert.deepEqual(sounds,['powerOff','powerOn']);
    const fade=t=>ctx.shelterFade(now+t);
    assert.equal(fade(0),0);
    assert.ok(fade(95)>.5 && fade(280)===0 && fade(420)>.5 && fade(750)===0);
    assert.ok(fade(1100)<fade(1500) && fade(1750)<fade(2100));
    assert.equal(fade(2150),1);
    assert.equal(ctx.shelterAmbient(),.002);
    ctx.Expedition.active=ctx.Expedition.exterior=true;
    charge(0);charge(2);
    assert.equal(fade(0),1);
    assert.equal(sounds.length,2);
});

test('Pilotos: los halos siguen el color de cada máquina y se apagan al detenerse',()=>{
    const canvas={getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})};
    class Material{color={copy(c){this.hex=c.getHex();}}}
    class Sprite{constructor(material){this.material=material;}userData={};scale={setScalar(){}}}
    class Mesh extends Sprite{constructor(g,m){super(m);}rotation={};position={}}
    const api=vm.runInNewContext(read('expedition.js')+';Expedition',{
        document:{createElement:()=>canvas},
        THREE:{Sprite,Mesh,CanvasTexture:class{},PlaneGeometry:class{},MeshBasicMaterial:Material,SpriteMaterial:Material}});
    function station(){
        const led={name:'baliza',isMesh:true,add(){},material:{emissiveIntensity:.75,emissive:{getHex:()=>0x00ff32}}};
        return {led,add(){},traverse:fn=>fn(led)};
    }
    const a=station(),b=station();
    api.stationGlow(a,true,1);api.stationGlow(b,false,1);
    assert.equal(a.lighting.halos.length,2);
    for(const {mesh} of a.lighting.halos){
        const shader={uniforms:{},vertexShader:'#include <logdepthbuf_vertex>'};
        mesh.material.onBeforeCompile(shader);
        assert.equal(shader.uniforms.haloReach.value,mesh instanceof Mesh ? .12 : .78);
        assert.match(shader.vertexShader,/gl_Position\.z = front\.z/);
        assert.ok(shader.vertexShader.includes('#include <logdepthbuf_vertex>'));
    }
    assert.equal(a.led.material.emissiveIntensity,.75);
    assert.equal(b.led.material.emissiveIntensity,0);
    assert.ok(a.lighting.halos.every(h=>h.mesh.visible && h.mesh.material.color.getHex()===0x00ff32));
    a.led.material.emissive.getHex=()=>0xff1010;
    api.stationGlow(a,true,1);
    assert.ok(a.lighting.halos.every(h=>h.mesh.material.color.getHex()===0xff1010));
    api.stationGlow(a,true,.5);
    assert.ok(a.lighting.halos.every(h=>h.mesh.material.opacity===h.strength*.5));
    for(const level of [0,.5,1,2]){
        api.stationGlow(a,true,1,level);
        assert.equal(a.led.material.emissiveIntensity,.75*level);
        for(const h of a.lighting.halos){
            assert.equal(h.mesh.visible,level>0);
            if(level) assert.equal(h.mesh.material.opacity,h.strength*level);
        }
    }
    api.stationGlow(a,false,1,2);
    assert.ok(a.lighting.halos.every(h=>!h.mesh.visible));
    a.led.material.emissive.getHex=()=>0x0a91ff;
    api.stationGlow(a,true,1);
    assert.ok(a.lighting.halos.every(h=>h.mesh.material.color.getHex()===0x0a91ff));
    assert.equal(a.led.material.emissiveIntensity,.75);
    assert.equal(a.lighting.halos.length,2);
});

test('Lámpara: al volver la carga recupera el halo y la emisión sin alterar la portada',()=>{
    const ctx=vm.createContext({Dungeon:rules,activeDungeonId:'home_p',
        document:{createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})},
        THREE:{CanvasTexture:class{},SpriteMaterial:class{color={setHex(){}}},
            Sprite:class{constructor(material){this.material=material;}scale={setScalar(){}};position={}}}});
    vm.runInContext(read('energy.js')+'\n'+read('expedition.js'),ctx);
    const material={emissiveIntensity:1.25};
    const lamp={children:[{rotation:{}}],add(){},traverse(fn){fn({material});}};
    function draw(charge,preview=false){
        vm.runInContext('lightCharge='+charge,ctx);
        ctx.Expedition.neon(lamp,{defId:'astra-faro',location:{}},2000,preview);
        assert.equal(lamp.neon.position.y,1.6);
        return [lamp.neon.visible,material.emissiveIntensity,lamp.neon.material.opacity];
    }
    const full=draw(1);
    assert.deepEqual(draw(.001),full);
    assert.deepEqual(draw(0).slice(0,2),[false,0]);
    assert.deepEqual(draw(.01),full);
    assert.deepEqual(draw(0,true),full);
});

test('Apagón: cuatro segundos sin generación en el refugio incluso al recargar y al vencer una antena',()=>{
    const E=vm.runInNewContext(read('energy.js')+';Energy',{Dungeon:rules});
    const room={at:1000,max:100,value:1,regen:.25,jobs:{grow_1:50000,grow_2:50000,grow_3:50000,grow_4:50000}};
    const state={character:{at:1000,max:100,value:0,regen:1},rooms:{home_p:room,cave:room}};
    const cut=E.advance(state,2000,'home_p');
    assert.equal(cut.rooms.home_p.value,0);
    assert.equal(cut.rooms.home_p.restartAt,6000);
    assert.equal(E.generation(cut,'home_p'),0);
    assert.equal(cut.rooms.cave.restartAt,undefined);
    const saved=JSON.parse(JSON.stringify(E.advance(cut,3500,'home_p')));
    saved.batteries.home_p=2;
    Object.assign(saved.rooms.home_p,{links:1,linkUntil:4500});
    const before=E.advance(saved,5999,'home_p');
    assert.equal(before.rooms.home_p.value,0);
    assert.equal(before.rooms.home_p.restartAt,6000);
    assert.equal(before.rooms.cave.value,.99975);
    assert.ok(Math.abs(before.character.value-4.999)<1e-9);
    const resumed=E.advance(before,6000,'home_p');
    assert.equal(resumed.rooms.home_p.value,0);
    assert.equal(resumed.rooms.home_p.restartAt,undefined);
    assert.equal(E.generation(resumed,'home_p'),2.25);
    assert.equal(E.advance(saved,7000,'home_p').rooms.home_p.value,2.25);
    assert.equal(E.advance(state,7000,'home_p').rooms.home_p.value,.25);
});

test('El relé espera el apagón completo antes de cargar hasta su umbral y conserva los relojes',()=>{
    const E=vm.runInNewContext(read('energy.js')+';Energy',{Dungeon:rules});
    const room={at:0,max:10,value:1,regen:.25,jobs:{craft_d:60000,grow_b:60000},
        autoStart:{id:'relay',percent:20},regulator:'r',sport:true};
    const state={character:{at:0,max:10,value:3,regen:1},rooms:{home_p:room}};
    const advance=t=>E.advance(state,t,'home_p').rooms.home_p;
    assert.equal(advance(4999).value,0);
    assert.equal(advance(12999).waiting.craft_d.at,1000);
    assert.equal(advance(13000).jobs.craft_d,72000);
    assert.equal(advance(15000).restartAt,19000);
    assert.equal(advance(27000).jobs.craft_d,84000);
});

test('Avisos al salir: omite los del refugio y mantiene los de la expedición',()=>{
    const toast={},sounds=[];
    const ctx=vm.createContext({Expedition:{active:false},gameAudio:{play:k=>sounds.push(k)},
        document:{getElementById:()=>toast},setTimeout(){},clearTimeout(){}});
    vm.runInContext(game.slice(game.indexOf('const toastTimers ='),game.indexOf('function applyPlateOffsets(')),ctx);
    ctx.showToast('Cosecha','ready',true);
    assert.equal(toast.textContent,'Cosecha');
    ctx.Expedition.active=true;
    ctx.showToast('Oxígeno','ready');
    ctx.showToast('Materiales','ready',true);
    assert.equal(toast.textContent,'Oxígeno');
    assert.deepEqual(sounds,['ready','ready']);
    assert.match(read('index.html'),/top: calc\(max\(56px, env\(safe-area-inset-top\)\) \+ 50px\)/);
});

test('El círculo de destino cambia de capa al salir y al regresar al refugio',()=>{
    const marker={userData:{},position:{set(){}}};
    const ctx=vm.createContext({moveMarker:marker,ensureMoveMarker(){},terrainHeightAt:()=>0,
        deformPaintedFloorMesh(){},Expedition:{outside:true}});
    const src=game.slice(game.indexOf('function placeMoveMarker('));
    vm.runInContext(src.slice(0,src.indexOf('\n        }')+10),ctx);
    ctx.placeMoveMarker(5,7);
    assert.ok(marker.visible && marker.userData.desert);
    ctx.Expedition.outside=false;
    ctx.placeMoveMarker(0,1);
    assert.equal(marker.userData.desert,false);
});

test('El recuadro de un edificio mide solo el modelo, sin luces ni hitboxes',()=>{
    const model={isMesh:true,userData:{},matrixWorld:3,
        geometry:{getAttribute:()=>({count:2,vertices:[-1,1]})}};
    const root={updateWorldMatrix(){},traverseVisible(fn){
        fn(model);
        for(const flag of ['stationGlow','isHitbox','isHoverBox','isPaintedFloor'])
            fn({isMesh:true,userData:{[flag]:true}});
        fn({isSprite:true});
    }};
    class Vector3{
        fromBufferAttribute(p,i){this.x=p.vertices[i];return this;}
        applyMatrix4(offset){this.x+=offset;return this;}
    }
    class Box3{xs=[];expandByPoint(p){this.xs.push(p.x);}}
    const source=game.slice(game.indexOf('function worldModelBounds('),game.indexOf('function setHoveredWorldItem('));
    const box=vm.runInNewContext(source+';worldModelBounds(root)',{THREE:{Vector3,Box3},root});
    assert.deepEqual(box.xs,[2,4]);
});

test('La luz de las recolectoras se mantiene en espera, salvo pausa, retiro o apagón',()=>{
    const source=game.slice(game.indexOf('const growing=item?.renewable'),game.indexOf('if(mesh.userData.floating)',game.indexOf('Expedition.stationGlow(')));
    for(const loc of [{idle:true},{},{pausedAt:10},{picking:true}]){
        for(const power of [true,false]){
            let lit;
            vm.runInNewContext(source,{loc,now:100,startAt:0,readyAt:30,item:{renewable:true},
                id:'r',working:new Set(),mesh:{},fadeOpacity:1,visualSettings:{machineLight:100},Astra,shelterLightsOn:()=>power,
                Expedition:{stationGlow:(mesh,on)=>{lit=on;}}});
            assert.equal(lit,power && !loc.pausedAt && !loc.picking);
        }
    }
});

test('Las carcasas se agrupan por vértices sin mezclar los pilotos ni los pivotes',()=>{
    class BufferGeometry{
        attributes={};
        setAttribute(key,attr){this.attributes[key]=attr;}
        setIndex(indices){this.indices=indices;}
    }
    class Mesh{
        isMesh=true;
        constructor(geometry,material){Object.assign(this,{geometry,material});}
        updateMatrix(){}
    }
    const THREE={BufferGeometry,Mesh,FrontSide:0,Float32BufferAttribute:class{constructor(array){this.array=array;}}};
    const ctx=vm.createContext({THREE});
    vm.runInContext(read('astra-models.js'),ctx);
    const geo={applyMatrix4(){return this;},attributes:{
        position:{count:3,array:[0,0,0,1,0,0,0,1,0]},normal:{array:[]},uv:{array:[]}}};
    const part=(r,g,b)=>new Mesh(geo,{color:{r,g,b},side:0,clone:()=>({color:{setHex(){}}})});
    const led=part(0,1,0),pivot=part(0,0,1);
    led.material.emissiveIntensity=.5;
    pivot.name='aguja';
    const group={children:[part(1,0,0),part(0,1,0),led,pivot],
        remove(m){this.children.splice(this.children.indexOf(m),1);},add(m){this.children.push(m);}};
    ctx.batchStation(group);
    const merged=group.children[2];
    assert.deepEqual(group.children,[led,pivot,merged]);
    assert.ok(merged.material.vertexColors);
    assert.deepEqual([...merged.geometry.attributes.color.array],[1,0,0,1,0,0,1,0,0,0,1,0,0,1,0,0,1,0]);
    assert.deepEqual([...merged.geometry.indices],[0,1,2,3,4,5]);
});

test('Los emisores conservan contraste y comparten textura según la superficie',()=>{
    class DataTexture{constructor(data,width,height){this.image={data,width,height};}}
    class Group{children=[];add(child){this.children.push(child);}}
    class Mesh{constructor(geometry,material){Object.assign(this,{geometry,material});}position={set(){}};rotation={};}
    const THREE={DataTexture,Group,Mesh,MeshStandardMaterial:class{constructor(opts){Object.assign(this,opts);}}};
    for(const type of ['CylinderGeometry','BoxGeometry','TorusGeometry']) THREE[type]=class{type=type;};
    const ctx=vm.createContext({THREE,Astra});
    vm.runInContext(read('astra-models.js'),ctx);
    const lamp=ctx.astraModel('astra-faro'),coil=ctx.astraModel('astra-red-frio');
    const tubes=lamp.children.filter(n=>n.material.emissiveIntensity);
    const rings=coil.children.filter(n=>n.geometry.type==='TorusGeometry');
    assert.equal(rings.length,6);
    assert.equal(tubes.length,2);
    assert.equal(tubes[0].material.map,tubes[1].material.map);
    assert.notEqual(tubes[0].material.map,rings[0].material.map);
    for(const {material:m} of [...rings,...tubes]){
        assert.equal(m.map,m.emissiveMap);
        assert.ok(m.emissiveIntensity>0 && m.emissiveIntensity<1);
        const values=m.map.image.data.filter((_,i)=>i%4===0);
        assert.ok(Math.max(...values)-Math.min(...values)>100);
    }
    assert.equal(lamp.children[0].material.map,null);
});

test('La barra libera espacios, intercambia pilas y conserva el consumible si no cabe',()=>{
    const cap={id:'c',defId:'cura',slot:0,ownerId:'p',stackCount:5};
    const bag=[cap],messages=[];
    const ctx=vm.createContext({myId:'p',actionLocked:false,bindingSlot:null,
        items:{c:cap},isCapsule:()=>true,bagCapacity:()=>1,getZoneItems:()=>bag,
        showToast:m=>messages.push(m),commitInventory:updates=>ctx.patch=updates});
    vm.runInContext(read('inventory.js')+game.slice(game.indexOf('const SLOT_HARD_MAX'),game.indexOf('function zoneSlotCapacity')),ctx);
    function apply(){
        const patch=ctx.patch;
        ctx.slots=patch['playerInventoryState/p/consumables'];
        vm.runInContext('consumableBar=slots',ctx);
        for(const item of bag) item.slot=patch['instances/items/'+item.id+'/slot']??item.slot;
        ctx.patch=null;
    }
    ctx.dropConsumable(0,{from:'bag',itemId:'c'});
    apply();
    assert.equal(ctx.slotOf(cap),200);
    assert.equal(ctx.visibleCapacity(bag,1),1);
    const other=ctx.items.e={id:'e',defId:'energia',slot:0,ownerId:'p'};
    bag.push(other);
    ctx.returnConsumable(0);
    assert.equal(ctx.patch,null);
    assert.equal(messages.length,1);
    ctx.dropConsumable(0,{from:'bag',itemId:'e'});
    apply();
    assert.equal(cap.slot,0);
    assert.equal(other.slot,200);
    ctx.dropConsumable(1,{from:'bag',itemId:'c'});
    apply();
    ctx.dropConsumable(0,{from:'consumable',slot:1});
    apply();
    assert.equal(cap.slot,200);
    assert.equal(other.slot,201);
    ctx.returnConsumable(0,0);
    apply();
    assert.equal(cap.slot,0);
    assert.equal(cap.stackCount,5);
});

test('Las barras se dibujan sobre cables y muestran cinco espacios desde la izquierda',()=>{
    const blocks=[];
    class Group{children=[];position={set(){}};add(n){this.children.push(n);}}
    class Mesh{constructor(g,m){this.geometry=g;this.material=m;}scale={};position={set(x,y){this.x=x;this.y=y;}}}
    const progressBars={};
    const ctx=vm.createContext({progressBars,scene:{add(){}},camera:null,Astra,
        document:{createElement:()=>({getContext:()=>({fillRect(){blocks.push(this.fillStyle);}})})},
        THREE:{Group,Mesh,PlaneGeometry:class{},CanvasTexture:class{},MeshBasicMaterial:class{constructor(o){Object.assign(this,o);this.color={setHex(v){this.hex=v;}}}}}});
    vm.runInContext(game.slice(game.indexOf('const stockTextures='),game.indexOf('// Los items con caducidad')),ctx);
    const draw=(progress,count)=>ctx.updateMachineBar('x',{position:{x:1,z:2}},3,progress,count);
    draw(.25,3);
    const bar=progressBars.x;
    assert.ok(bar.group.renderOrder>0 && bar.group.children.every(n=>n.material.transparent && !n.material.depthTest && !n.material.depthWrite));
    assert.equal(bar.stock.position.x,-.2);
    ctx.updateMachineBar('x',{position:{x:1,z:2}},3,.25,3,true);
    assert.equal(bar.fill.material.color.hex,0xff4141);
    draw(.25,3);
    assert.equal(bar.fill.material.color.hex,0xffffff);
    assert.equal(blocks.length,10);
    assert.equal(blocks.filter(c=>c==='#60e7bd').length,3);
    draw(.5,3);
    assert.equal(blocks.length,10);
    draw(null,5);
    assert.equal(bar.fill.scale.x,1);
    draw(null,null);
    assert.equal(bar.group.visible,false);
});

test('Iria proyecta su diálogo exterior con la cámara activa y la placa ubica el daño bajo la energía',()=>{
    const src=read('arrival.js'),start=src.indexOf('if(trip.outside){',src.indexOf('function point(dt)'));
    const bubble={offsetWidth:180,offsetHeight:50,style:{}},shot={updateMatrixWorld(){}};
    const position={clone:()=>({y:1,project(lens){assert.equal(lens,shot);this.x=.4;this.y=.2;}})};
    vm.runInNewContext(src.slice(start,src.indexOf('if(!minimized && !bubble.hidden) typeTick',start)),
        {trip:{outside:true},shot,bubble,iria:{mesh:{position}},innerWidth:1000,innerHeight:600});
    assert.equal(bubble.style.left,'700px');
    assert.equal(bubble.style.top,'226px');
    assert.ok(!read('expedition.js').includes('Caja vacía.'));
    const html=read('index.html');
    assert.ok(html.indexOf('id="combat-history"')>html.indexOf('id="player-energy-bar"'));
});

test('Regreso: la guía mide el rodeo y dirige al primer giro libre junto al refugio',()=>{
    const ctx=npcArena();
    ctx.floorTiles={};
    for(let x=-2;x<=2;x++) for(let z=-2;z<=2;z++) ctx.floorTiles[x+'_'+z]=1;
    const src=read('expedition.js');
    vm.runInContext(read('desert.js')+';const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);'+
        src.slice(src.indexOf('function returnGuide('),src.indexOf('function updateTrip(')),ctx);
    const trip={out:{x:1,z:-5}},me={x:1,z:9,expedition:true};
    const g=ctx.returnGuide(trip,me,100);
    assert.ok(g.detour && g.meters>14 && g.target.x!==1);
    assert.ok(!ctx.npcLineBlocked(me,g.target,.35));
    assert.equal(ctx.returnGuide(trip,{x:1,z:-7},510).meters,2);
    const open=ctx.returnGuide(trip,{x:1,z:-14},1000);
    assert.equal(open.meters,9);
    assert.equal(open.target,trip.out);
});

test('Desierto: el techo cubre las losetas y las paredes exteriores superan los cuatro metros',()=>{
    const quads=[],receivers=[];
    const ctx=vm.createContext({CELL_SIZE:2,cornerHeight:()=>0,Expedition:{exterior:true},
        THREE:{MeshBasicMaterial:class{},ShadowMaterial:class{},Mesh:class{}},
        facets:()=>({tri(){},quad:(...p)=>quads.push(p),
            mesh:material=>({material,userData:{},geometry:{computeVertexNormals(){}},add:n=>receivers.push(n)})})});
    const walls=read('walls.js');
    vm.runInContext(walls.slice(walls.indexOf('function tileRandom'),walls.indexOf('function grassPatch'))+read('desert.js'),ctx);
    ctx.refreshDesert({add(){}},{x:1,z:1},{'0_0':true,'1_0':true},{});
    assert.equal(receivers[0].receiveShadow,true);
    const roofs=quads.filter(q=>q[4]===0x394550 || q[4]===0x35404b);
    assert.equal(roofs.length,2);
    assert.ok(roofs.every(q=>q.slice(0,4).every(v=>v[1]>4)));
    assert.equal(quads.filter(q=>q[4]===0x886448).length,6);
});

test('La experiencia anima ganancias y cambios de nivel una vez, sin parpadear al abrir otro personaje',()=>{
    const animations=[],fill={style:{},animate(frames){animations.push(frames);return {cancel(){}};}};
    const ctx=vm.createContext({window:{}});
    vm.runInContext(game.slice(game.indexOf('function updateExperienceFill('),game.indexOf('function renderUI()')),ctx);
    const draw=(xp,level=1,owner='p')=>ctx.updateExperienceFill(fill,owner,level,xp,xp);
    draw(10);draw(20);draw(20);draw(9);draw(5,2);draw(60,2,'q');
    assert.equal(animations.length,2);
    assert.equal(animations[0][0].width,'10%');
    assert.equal(animations[1][1].width,'100%');
    assert.equal(fill.style.width,'60%');
});

test('Reciclaje manual: entrega automática al cargar, sin duplicar y con reintento tras liberar espacio',()=>{
    const loc={type:'container',containerId:'manual_p',pending:true,work:{kind:'recycle',manual:true,start:1,end:100}};
    const out={id:'out',ownerId:'p',defId:'iron',stackCount:3,location:loc};
    const commits=[],messages=[],button={style:{removeProperty(){}}};
    let capacity=0;
    const ctx=vm.createContext({items:{out},instances:{out},myId:'p',walletOwner:'p',stationId:null,tradingNow:false,
        serverNow:()=>200,bagCapacity:()=>capacity,getZoneItems:()=>[],slotOf:o=>o.slot,containerContents:()=>[out],
        showToast:t=>messages.push(t),document:{getElementById:()=>button},
        commitInventory:changes=>{commits.push(changes);return true;}});
    vm.runInContext(read('production.js'),ctx);
    ctx.restoreStationJobs(200);ctx.tickStationJobs(201);ctx.tickStationJobs(400);
    assert.equal(commits.length,0);
    assert.equal(messages.length,1);
    capacity=1;
    ctx.restoreStationJobs(500);ctx.tickStationJobs(501);ctx.tickStationJobs(800);
    assert.equal(commits.length,1);
    const result=commits[0]['instances/items/out'];
    assert.equal(result.location.type,'inventory');
    assert.equal(result.stackCount,3);
});

test('Los visitantes explican la máquina y el diario y las visitas siguen visibles afuera',()=>{
    const {ctx,nodes,advance}=visitorRoom();
    advance(0);
    ctx.visitorMissions.Vega={active:{title:'Agua',need:[]}};
    Object.defineProperty(ctx.Expedition,'active',{value:true});
    advance(2000);
    assert.equal(nodes.find(n=>n.className==='visit-journal').hidden,false);
    assert.equal(nodes.find(n=>n.className==='visit-clock').hidden,false);
    const code=read('social.js');
    const tip=vm.runInContext(code.slice(code.indexOf('function observation('),code.indexOf('function walk(v,'))+';observation',ctx);
    assert.match(tip({utility:'regulator'}),/consumo/);
    assert.match(tip({craftStation:true}),/cancelar/);
    const boosts=Object.values(Astra.catalog).filter(m=>m.boostTarget);
    assert.equal(boosts.length,5);
    for(const m of boosts){
        assert.match(m.lore,/no se acumulan/);
        assert.match(tip(m),/no suma/);
    }
});

test('El nombre de un edificio lejano aparece sin abrir controles y se oculta al salir del lienzo',()=>{
    const label={style:{}},ctx=vm.createContext({
        window:{innerWidth:1200,innerHeight:800},document:{getElementById:()=>label},scene:{},camera:{},
        playerAtPointer:()=>null,players:{},raycaster:{setFromCamera(){},intersectObjects:()=>[{object:{}}]},
        sight:null,worldItemMeshes:{pump:{}},worldItemRootOf:()=>'pump',items:{pump:{name:'Condensador',location:{x:150,z:200}}},
        draggingItemId:null,worldPlacement:null,pointerOnCanvas:true,isStartScreenOpen:()=>false,enemyUnderPointer:()=>null,
        setHoveredWorldItem(){},isDecorLocked:()=>true,visualSettings:{buildingHover:false},hoverControlId:null,
        _hoverCheckAt:0,performance:{now:()=>200},mouseNdc:{x:.8,y:-.2}
    });
    vm.runInContext(game.slice(game.indexOf('function showWorldName('),game.indexOf('function onMouseMove(')),ctx);
    ctx.updateHoveredWorldItem();
    assert.equal(label.textContent,'Condensador');
    assert.equal(label.hidden,false);
    assert.equal(ctx.hoverControlId,null);
    ctx.pointerOnCanvas=false;
    ctx.updateHoveredWorldItem();
    assert.equal(label.hidden,true);
});

test('El aviso de fin identifica la máquina y respeta el silencio de las expediciones',()=>{
    const notices=[];
    const loc={type:'container',containerId:'r',pending:true,work:{kind:'recycle',start:1,end:200}};
    const out={ownerId:'p',id:'out',location:loc};
    const ctx=vm.createContext({items:{r:{name:'Recicladora de arco'},out},instances:{out},myId:'p',
        Expedition:{active:false},stationId:null,showToast:t=>notices.push(t),scheduleRenderUI(){}});
    vm.runInContext(read('production.js'),ctx);
    ctx.restoreStationJobs(10);
    ctx.tickStationJobs(210);
    assert.deepEqual(notices,['Recicladora de arco · Materiales listos para recolectar.']);
    ctx.Expedition.active=true;
    ctx.restoreStationJobs(10);ctx.tickStationJobs(220);
    assert.equal(notices.length,1);
});

test('Cola pausada: reserva materiales sin gastar energía y conserva los tiempos al reanudar',()=>{
    const old={kind:'craft',start:1000,end:11000,pausedAt:4000};
    const loc={type:'container',containerId:'desk',pending:true,work:old};
    const instances={first:{id:'first',ownerId:'p',location:loc}};
    const pool={value:40,max:100,at:30000,jobs:{},waiting:{craft_desk:{at:4000,end:11000}}};
    const ctx=vm.createContext({myId:'p',activeDungeonId:'home',Astra,Dungeon:rules,instances,
        items:{desk:{id:'desk',craftStation:true,location:{type:'world'}}},serverNow:()=>30000,
        scheduleRenderUI(){},showToast:assert.fail,stationReady:()=>true,pool,startPowerJob:assert.fail});
    vm.runInContext(['energy.js','production.js','services.js'].map(read).join('\n')+
        "stationId='desk'; powerOwner=walletOwner='p'; powerState={rooms:{home:pool}}; restoreStationJobs();",ctx);
    let written;
    ctx.commitInventory=updates=>{written=updates;return true;};
    ctx.finishCraftPending=(recipe,zone,slot,id,work)=>{
        instances.second={id:'second',ownerId:'p',location:{...loc,work}};
        return ctx.saveMachineJob(work,{'instances/items/iron':null});
    };
    assert.ok(ctx.waitForCraft({id:'chip',craftTime:10,requiredLevel:1},'auto'));
    const second=instances.second.location.work;
    assert.equal(second.pausedAt,4000);
    assert.equal(second.start,11000);
    assert.equal(written['instances/items/iron'],null);
    assert.equal(written['playerInventoryState/p/energy/rooms/home/waiting/craft_desk/end'],second.end);
    assert.deepEqual(pool.jobs,{});
    ctx.restoreStationJobs();
    const patch={},state={rooms:{home:pool}};
    ctx.planMachinePause('desk',30000,state,patch);
    assert.equal(patch['instances/items/second/location/work'].start,37000);
    assert.equal(patch['instances/items/second/location/work'].pausedAt,null);
    assert.equal(state.rooms.home.jobs.craft_desk,second.end+26000);
});

test('Faros: el dueño puede retirar el inicial con la decoración fija sin desbloquear otras máquinas',()=>{
    const starter={id:'starter_p_astra-faro_-3_-5',defId:'astra-faro',ownerId:'p',permanent:true,location:{type:'world',x:-3,z:-5}};
    const item={...Astra.catalog[starter.defId],...starter};
    const writes=[];
    const ctx=vm.createContext({myId:'p',items:{lamp:item},Astra,canBuild:true,decorLocked:true,
        players:{p:item.location},serverNow:()=>5000,stationJobs:new Map(),worldItemStatus:()=>({busy:false}),
        PICKUP_RANGE:4,freeBagSlots:()=>[0],cancelMyPickup(){},worldItemElev:()=>0,isContainerItem:()=>false,
        db:{ref:path=>({set:value=>writes.push({path,value})})},startHandsGesture(){},scheduleRenderUI(){}});
    vm.runInContext(game.slice(game.indexOf('function isDecorLocked('),game.indexOf('function syncDecorLockButton('))+
        game.slice(game.indexOf('function startPickup('),game.indexOf('// Caducidad de items')),ctx);
    assert.ok(ctx.isDecorLocked(item));
    assert.equal(ctx.isDecorLocked(item,true),false);
    item.ownerId='other';
    ctx.startPickup('lamp','collect');
    assert.equal(writes.length,0);
    item.ownerId='p';
    ctx.startPickup('lamp','collect');
    assert.equal(writes.length,1);
    assert.ok(writes[0].value.picking);
    assert.equal(writes[0].value.collectInto,null);
});

test('La luz se comparte desde meta solo por el administrador y preserva la configuración del dispositivo',()=>{
    const elements={},writes=[],visualSettings={machineLight:100,ambient:95,neonRange:90,neonColor:'#012345',fps:true};
    let listener;
    const ctx=vm.createContext({currentUser:{uid:'p'},isAdmin:false,visualSettings,
        document:{getElementById:id=>elements[id]??={}},applyVisualSettings(){},showToast:assert.fail,
        db:{ref:path=>{assert.equal(path,'meta/shelterLighting');return {
            on:(type,fn)=>listener=fn,set:async payload=>writes.push(payload)
        };}}});
    vm.runInContext(game.slice(game.indexOf('let lightingRef='),game.indexOf('function syncHeaderAccount(')),ctx);
    ctx.syncShelterLighting();
    assert.ok(elements['settings-toggle'].hidden && elements['color-filter-toggle'].hidden);
    listener({val:()=>({machineLight:0,ambient:500,neonRange:35,neonColor:'#abbccd',fps:false})});
    assert.equal(visualSettings.machineLight,0);
    assert.equal(visualSettings.ambient,150);
    assert.equal(visualSettings.fps,true);
    ctx.publishShelterLighting();
    assert.equal(writes.length,0);
    ctx.isAdmin=true;
    ctx.syncShelterLighting();
    assert.ok(!elements['settings-toggle'].hidden && !elements['color-filter-toggle'].hidden);
    ctx.publishShelterLighting();
    assert.deepEqual({...writes[0]},{machineLight:0,ambient:150,neonRange:35,neonColor:'#abbccd'});
});

test('La selección prioriza el equipo actual frente al último atuendo guardado',()=>{
    const ctx=vm.createContext({readOutfit:()=>[{armorDesign:'Anterior',armorPart:'torso'}]});
    vm.runInContext(read('welcome.js'),ctx);
    const gear=ctx.welcomeOutfit({a:{defId:'duna-reliquia-1'}},
        {'duna-reliquia-1':{armorDesign:'Ceniza',armorPart:'torso'}},'Anterior:torso');
    assert.equal(gear.length,1);
    assert.equal(gear[0].armorDesign,'Ceniza');
});

test('La linterna sigue al casco por debajo de 40 % y se apaga afuera',()=>{
    const ctx=vm.createContext({Expedition:{active:false}});
    vm.runInContext(game.slice(game.indexOf('function updateHelmetLight'),game.indexOf('function updateAmbientLight')),ctx);
    const position={set(){}},light={position,target:{position,updateMatrixWorld(){}}};
    const actor={health:10,character:{headG:{localToWorld(){}}}};
    ctx.updateHelmetLight(light,actor,.4);
    assert.equal(light.intensity,0);
    ctx.updateHelmetLight(light,actor,.39);
    assert.ok(light.intensity>0);
    ctx.Expedition.active=true;
    ctx.updateHelmetLight(light,actor,.2);
    assert.equal(light.intensity,0);
});

test('Balance del regulador usa tres avisos prioritarios',()=>{
    const notices=[],source=read('energy.js');
    const ctx=vm.createContext({Energy:{generation:()=>10,usage:x=>x},showToast:(...a)=>notices.push(a)});
    vm.runInContext(source.slice(source.indexOf('function showPowerBalance'),source.indexOf('function currentRoomPower')),ctx);
    for(const a of [9,10,11]) ctx.showPowerBalance({rooms:{a}},'a');
    assert.deepEqual(notices,[['Superávit','surplus',true],['Estable','stable',true],['Déficit','deficit',true]]);
});

test('El apagón pausa ambas pistas y la recuperación y el oxígeno ajustan la velocidad',()=>{
    const track=()=>({paused:false,currentTime:60,playbackRate:1,pause(){this.paused=true;},async play(){this.paused=false;}});
    const main=track(),fight=track(),ctx=vm.createContext({document:{hidden:false},main,fight});
    vm.runInContext(read('audio.js').replace('function combatMusic(', 'globalThis.condition=musicCondition; music=main; battle=fight; function combatMusic('),ctx);
    ctx.condition(true,150,100);
    assert.ok(!main.paused && !fight.paused);
    ctx.condition(true,150,1300);
    assert.ok(main.playbackRate<1 && main.playbackRate>.55);
    ctx.condition(true,150,2500);
    assert.ok(main.paused && fight.paused);
    ctx.condition(false,150,4100);
    ctx.condition(false,150,4200);
    assert.ok(!main.paused && main.playbackRate<1);
    ctx.condition(false,150,6500);
    const volume=main.volume;
    assert.equal(main.playbackRate,1);
    ctx.condition(false,6,8500);
    assert.ok(main.volume<volume && main.playbackRate<1 && fight.playbackRate<1);
    ctx.condition(false,150,9000);
    assert.equal(main.playbackRate,1);
    assert.equal(main.volume,volume);
});

test('Cancelar reciclaje devuelve el original o repone la pila sin entregar materiales',()=>{
    const input={id:'a',amount:1,defId:'metal',original:{id:'a',ownerId:'p',defId:'metal',quality:77}};
    const work={manual:true,kind:'recycle',start:10,end:30010,inputs:[input]};
    const out={id:'out',ownerId:'p',location:{type:'container',containerId:'manual_p',pending:true,work}};
    const instances={out},defs={metal:{stackable:false}};
    let changes,capacity=0;
    const ctx=vm.createContext({myId:'p',instances,defs,tradingNow:false,serverNow:()=>500,
        getZoneItems:()=>[],bagCapacity:()=>capacity,isInventoryBagItem:()=>true,showToast(){},
        commitInventory:updates=>{changes=updates;}});
    vm.runInContext(read('production.js'),ctx);
    ctx.restoreStationJobs();
    ctx.cancelManualRecycle();
    assert.equal(changes,undefined);
    capacity=1;
    ctx.cancelManualRecycle();
    assert.equal(changes['instances/items/out'],null);
    assert.equal(changes['instances/items/a'].quality,77);
    defs.metal.stackable=true;
    instances.a={...input.original,stackCount:2};
    work.pausedAt=100;
    ctx.restoreStationJobs();
    ctx.cancelManualRecycle();
    assert.equal(changes['instances/items/a/stackCount'],3);
    assert.equal(changes['instances/items/out'],null);
});

test('Arrastrar lotes de impresión conserva la duración, la pausa y todas las salidas',()=>{
    for(const pausedAt of [undefined,500]){
        const instances={};
        for(const [id,start,end] of [['active',0,1000],['a',1000,3200],['b',3200,4100],['b2',3200,4100],['c',4100,6000]]){
            instances[id]={id,ownerId:'p',location:{containerId:'printer',pending:true,work:{kind:'craft',start,end,pausedAt}}};
        }
        let updates;
        const ctx=vm.createContext({myId:'p',instances,tradingNow:false,stationReady:()=>true,serverNow:()=>600,
            commitInventory:u=>{updates=u;}});
        vm.runInContext(read('production.js')+";stationJobs.set('printer',{...instances.active.location.work,queueEnd:6000});",ctx);
        ctx.stationId='printer';
        ctx.reorderPrintQueue('printer',1000,4100);
        const job=id=>updates['instances/items/'+id+'/location/work'];
        assert.equal(job('active'),undefined);
        assert.equal(job('b').start,1000);
        assert.deepEqual(job('b2'),job('b'));
        assert.equal(job('c').start,1900);
        assert.equal(job('a').start,3800);
        assert.equal(job('a').end,6000);
        assert.equal(job('a').pausedAt,pausedAt);
    }
});
test('El Control RGB se fabrica y guarda el pulso y los colores solo en el refugio elegido',()=>{
    assert.ok(Astra.recipes['plano-astra-red-rgb']);
    const inputs={},memory=new Map();
    const ctx=vm.createContext({myId:'p',activeDungeonId:'home',visualSettings:{neonColor:'#abcdef'},
        document:{getElementById:id=>inputs[id]??={}},localStorage:{getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)}});
    vm.runInContext(read('expedition.js'),ctx);
    const open=()=>{ctx.loadRoomRGB();ctx.updateRGBPanel({utility:'rgb'},true);};
    open();
    inputs['rgb-wall'].value='#cafefe';
    inputs['rgb-wall'].onchange();
    inputs['rgb-pulse'].checked=true;
    inputs['rgb-pulse'].onchange();
    ctx.activeDungeonId='other';open();
    assert.equal(inputs['rgb-wall'].value,'#abcdef');
    assert.equal(inputs['rgb-pulse'].checked,false);
    ctx.activeDungeonId='home';open();
    assert.equal(inputs['rgb-wall'].value,'#cafefe');
    assert.equal(inputs['rgb-pulse'].checked,true);
});
