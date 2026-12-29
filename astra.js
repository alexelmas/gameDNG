// Catálogo local. Las modificaciones guardadas por el editor tienen prioridad.
const Astra = (() => {
    const catalog = {}, recipes = {};
    function item(code, name, category, lore, fields = {}) {
        const id = 'astra-' + code;
        catalog[id] = { id, defId:id, model:id, kind:'item', creatorId:'system', name, category,
            lore, rarity:'Común', price:10, published:false, shopListed:false, stackable:true, ...fields };
        return id;
    }
    // Enemigos del catálogo base. El editor puede sobrescribirlos conservando su id.
    const npcs={};
    function encounter(code,name,level,price,role,model,color,projectileFx,impactFx,chargeFx,attacks){
        const id='astra-npc-'+code, shooter=role==='caster';
        const damage=3+Math.floor(level*1.25);
        const mechanics=attacks.map(([name,shape,effect,radius],index)=>{
            const cast={name,shape,radius,projectileFx,impactFx,chargeFx,projectileSound:'auto',
                duration:[2,1.5,2.5][index],cooldown:Math.max(3,7-Math.floor(level/6)),
                damage:Math.round(damage*[1.1,.85,1.6][index])};
            if(effect==='slow') Object.assign(cast,{slowPct:20+level,slowSeconds:3});
            if(effect==='dot') Object.assign(cast,{dotDamage:Math.ceil(damage*.24),dotSeconds:3});
            if(effect==='stun') cast.stunSeconds=level>=20?1:.5;
            if(effect==='interrupt') cast.interrupt=true;
            return cast;
        });
        npcs[id]={id,name,level,role,model:'monster-'+model,creatorId:'system',mechanics,
            health:Math.round((45+level*18+level*level*1.6)*(role==='tanque'?1.15:1)),
            damage,speed:role==='tanque'?1.9:role==='melee'?3.1:2.4,vision:10,shortSight:true,
            loot:[{category:'Componentes de reciclaje',chance:32},{category:'Recursos',chance:2},
                {category:'Armaduras',minLevel:Math.max(1,level-4),maxLevel:level,chance:72}],
            patrolSpeed:1,patrolDistance:1,patrolPause:1.5,shooter,shootRange:6,
            scale:.86+level*.014,animSpeed:1,modelYaw:180,xp:10+level*4,gold:2+Math.floor(level/2),
            projectileFx,impactFx,chargeFx,projectileSound:'auto'};
        item('spawn-'+code,'Spawn · '+name+' · Nv '+level,'Spawns',mechanics.map(m=>m.name).join(' · '),{
            npcId:id,npcCount:1,npcInterval:60,npcRadius:1.25,npcRegen:0,noHitbox:true,gridWidth:1,
            price,stackable:false,published:true,shopListed:true,beaconColor:color
        });
    }
    encounter('baba','Baba de neón',1,5,'melee','green-blob',0x82ef44,'venom','acid','nature',[
        ['Salpicadura','cone','slow',3],['Charco ácido','target','dot',1.4],['Rebote','circle','hit',2.4]]);
    encounter('espora','Micelio errante',4,10,'caster','mushnub',0xe1a960,'leaf','roots','nature',[
        ['Esporas','target','dot',2],['Raíces','wave','slow',7],['Floración','circle','interrupt',6.5]]);
    encounter('aguijon','Avispa de cobre',7,20,'melee','armabee',0xffc323,'bolt','storm','light',[
        ['Aguijón','wave','dot',5],['Aleteo','cone','interrupt',4],['Descarga','target','stun',1.8]]);
    encounter('roca','Centinela de escoria',10,35,'tanque','goleling',0xff783e,'shard','fracture','flame',[
        ['Fisura','wave','slow',6],['Derrumbe','target','interrupt',2],['Temblor','circle','stun',3]]);
    encounter('anima','Ánima del vacío',13,55,'caster','ghost-skull',0x4ef6d0,'void','vortex','shadow',[
        ['Pozo espectral','target','slow',2.3],['Lamento','cone','interrupt',8],['Marchitez','wave','dot',8]]);
    encounter('filo','Filo de plasma',16,80,'melee','ninja',0xe85c99,'disc','stars','shadow',[
        ['Corte veloz','cone','dot',4],['Sello silencioso','target','interrupt',2],['Tajo radial','circle','stun',3.4]]);
    encounter('hielo','Coloso boreal',19,115,'tanque','yeti',0x8edfff,'ice','frost','glacier',[
        ['Ventisca','cone','slow',6],['Estalagmita','target','stun',2.2],['Avalancha','wave','hit',8]]);
    encounter('runa','Oráculo fractal',22,160,'caster','wizard',0xc183ff,'star','stars','arcane',[
        ['Prisión astral','target','stun',2],['Haz prismático','wave','interrupt',9],['Constelación','target','dot',3]]);
    encounter('abismo','Demonio del abismo',26,225,'melee','blue-demon',0x416bff,'orb','storm','shadow',[
        ['Garra eléctrica','cone','interrupt',5],['Sobrecarga','circle','slow',4],['Falla abisal','wave','stun',8]]);
    encounter('draco','Dragón del ocaso',30,320,'tanque','dragon-evolved',0xff3028,'fire','nova','flame',[
        ['Aliento solar','cone','dot',8],['Meteorito','target','stun',2.8],['Cataclismo','circle','interrupt',5.5]]);

    // Conservar las ediciones del NPC y completar los premios de las balizas antiguas.
    function npcCatalog(legacy,shared){
        const all={...npcs,...legacy,...shared};
        for(const [id,base] of Object.entries(npcs)){
            const saved=all[id];
            if(saved===base) continue;
            // Sustituir la regla antigua, incluso en copias guardadas por el editor.
            const loot=Object.values(saved.loot||{}).filter(r=>r && (r.itemId || !base.loot.some(b=>b.category===r.category)));
            loot.push(...base.loot);
            all[id]={...base,...saved,loot,vision:base.vision,shortSight:true,
                patrolDistance:Math.min(saved.patrolDistance??base.patrolDistance,base.patrolDistance)};
        }
        return all;
    }
    function shopSpawn(def){
        return !!def?.npcId && !def.skillRole && def.kind!=='skill' && def.published!==false && def.shopListed!==false;
    }

    const parts = [
        ['bobina','Bobina de cobre','Hilo aislado recuperado de motores de tracción.'],
        ['chip','Microcontrolador','Aún conserva el programa de una esclusa.'],
        ['celda','Celda iónica','Almacena la carga de las tormentas de polvo.'],
        ['lente','Lente de cuarzo','Óptica de un visor de reconocimiento.'],
        ['placa','Placa de titanio','Blindaje ligero de una cápsula orbital.'],
        ['filtro','Filtro de carbono','Retiene las cenizas del aire exterior.'],
        ['servo','Servomotor','Actuador de precisión de un exoesqueleto.'],
        ['fibra','Fibra óptica','Conducto de datos de la antigua red subterránea.'],
        ['valvula','Microválvula','Regula la presión de los inyectores médicos.'],
        ['nucleo','Núcleo de plasma','Reactor sellado de un dron industrial.']
    ].map(args => item(args[0],args[1],'Componentes de reciclaje',args[2]));
    // Las recetas llegan con una fila por material. Las dos primeras unidades
    // y los dos primeros materiales entran en el minuto básico.
    function craftDuration(ingredients,level=1,minimum=0) {
        const units=ingredients.reduce((sum,row)=>sum+row.count,0);
        const extra=Math.max(0,units-2)+Math.max(0,ingredients.length-2);
        return Math.max(minimum,60+15*extra+30*(level-1));
    }
    function recipe(resultId,name,inputs,requiredLevel=1) {
        const id = 'plano-' + resultId;
        const ingredients=inputs.map(([defId,count=1]) => ({defId,count}));
        recipes[id] = {id,resultId,name,source:'craftRecipes',requiredLevel,ingredients,
            minimumTime:0,craftTime:craftDuration(ingredients,requiredLevel)};
    }
    const harvests = [
        ['brote','Brote de aloe','Invernadero de cuarzo','Cultiva aloe bajo una campana presurizada.'],
        ['agua','Agua destilada','Condensador de niebla','Destila el vapor de las noches ácidas.'],
        ['mena','Mena ferrosa','Perforadora de escoria','Extrae hierro bajo los escombros.'],
        ['resina','Resina sintética','Biorreactor de polímeros','Fermenta residuos para fabricar sellos flexibles.']
    ].map(([code,name,machine,lore]) => {
        const collectInto = item(code,name,'Recursos',lore);
        item('mod-'+code,machine,'Recolectores',lore,{published:true,shopListed:true,
            stackable:false,renewable:true,collectInto,collectAmount:1,harvestTime:60,collectTime:0,gridWidth:1});
        return collectInto;
    });
    item('mod-forja','Forja de arco','Crafteo','Un cabezal de plasma ensambla piezas recuperadas sobre una mesa magnética.',
        {craftStation:true,stackable:false,published:true,shopListed:true,gridWidth:1});
    item('bateria','Batería de flujo','Energía','Alimenta tu cuenta desde cualquier sala. Cada nivel aporta 1 de energía por segundo.',
        {battery:true,stackable:false,published:true,shopListed:true,gridWidth:1});
    item('recicladora','Recicladora de arco','Reciclaje','Desmonta objetos para recuperar componentes aleatorios.',
        {recycler:true,stackable:false,published:true,shopListed:true});
    const [aloe,water,ore,resin] = harvests;
    const [coil,chip,cell,lens,plate,filter,servo,fiber,valve,core] = parts;
    // Una ruta de impresión para cada pieza del reciclaje, sin depender del azar.
    for(const [part,inputs] of [
        [coil,  [[ore,2],[resin]]],
        [chip,  [[ore,2],[resin,2],[water]]],
        [cell,  [[ore],[water,2],[aloe]]],
        [lens,  [[resin,2],[water]]],
        [plate, [[ore,3],[water]]],
        [filter,[[aloe,2],[resin]]],
        [servo, [[ore,3],[resin,2],[water]]],
        [fiber, [[resin],[aloe],[water]]],
        [valve, [[ore],[resin],[water]]],
        [core,  [[ore,3],[resin,2],[water,2],[aloe,2]]]
    ]) recipe(part,catalog[part].name,inputs);
    for (const [tier,name,levelReq,maxLevel,restoreHp,inputs] of [
        [1,'Auxilio',1,10,300,[[aloe],[filter]]],
        [2,'Rescate',10,20,1000,[[aloe,2],[water],[valve],[cell]]],
        [3,'Renacer',20,30,5000,[[aloe,3],[water,2],[resin],[chip],[core]]]
    ]) {
        const title = 'Cápsula · '+name;
        const id = item('med-'+tier,title,'Cápsulas médicas','Gel regenerativo de los refugios orbitales.',
            {levelReq,maxLevel,restoreHp,rarity:['Común','Raro','Épico'][tier-1]});
        recipe(id,title,inputs,[1,3,5][tier-1]);
    }
    for(const [tier,name,levelReq,maxLevel,restoreEnergy,inputs] of [
        [1,'Chispa',1,10,30,[[water],[coil]]],
        [2,'Impulso',10,20,60,[[water,2],[cell],[fiber]]],
        [3,'Sobrecarga',20,30,120,[[cell,2],[chip],[core],[water,2]]]
    ]){
        const title='Cápsula de energía · '+name;
        const id=item('energia-'+tier,title,'Cápsulas de energía','Recupera '+restoreEnergy+' de energía del personaje.',
            {levelReq,maxLevel,restoreEnergy,rarity:['Común','Raro','Épico'][tier-1]});
        recipe(id,title,inputs,[1,3,5][tier-1]);
    }
    recipe('ceniza-cabeza','Casco de Ceniza',[[ore],[lens],[fiber]]);
    recipe('ceniza-torso','Peto de Ceniza',[[ore,2],[plate],[coil]]);
    recipe('junco-piernas','Grebas de Junco',[[resin,2],[servo],[plate]]);
    // Nivel del equipo y nivel de la impresora son progresiones independientes.
    for(const [tier,design,title] of [
        [1,'ceniza','Ceniza'],[2,'boreal','Boreal'],[3,'bastion','Bastión'],
        [4,'tempestad','Tempestad'],[5,'vitral','Vitral'],[6,'leviatan','Leviatán'],[7,'umbral','Umbral']
    ]){
        const rare=tier<3 ? [] : [[core,Math.floor(tier/3)]];
        if(tier>1){
            recipe(design+'-cabeza','Casco de '+title,[[lens,tier],[fiber,tier],[chip],...rare],tier);
            recipe(design+'-torso','Peto de '+title,[[plate,tier+1],[coil,tier],[cell],...rare],tier);
        }
        recipe(design+'-piernas','Grebas de '+title,[[servo,tier],[plate,tier],[resin,2],...rare],tier);
    }
    for(const [slots,name,price,inputs] of [
        [8,'Caja de campo',10,[[plate],[resin,2]]],
        [16,'Caja reforzada',25,[[plate,2],[fiber,2],[coil]]],
        [32,'Caja de carga',50,[[plate,4],[servo,2],[chip],[cell]]]
    ]){
        const id=item('caja-'+slots,name,'Cajas','Almacenamiento de '+slots+' espacios. Colocala en el suelo para guardar objetos.',
            {containerSlots:slots,price,stackable:false,gridWidth:1,published:true,shopListed:true});
        recipe(id,name+' · '+slots+' espacios',inputs,slots===8?1:slots===16?3:5);
    }
    for(const [code,inputs] of [
        ['brote',[[plate,2],[filter],[valve]]],['agua',[[coil,2],[filter],[plate]]],
        ['mena',[[servo,2],[plate,2],[coil]]],['resina',[[valve,2],[fiber],[plate]]]
    ]){
        const id='astra-mod-'+code;
        recipe(id,catalog[id].name,inputs);
    }
    for(const [utility,name,lore,inputs] of [
        ['switch','Interruptor general','Enciende recolectores y reanuda trabajos propios de la sala. También permite pausarlos.',[[coil],[plate],[chip]]],
        ['restart','Relé de autoencendido','Reanuda tus máquinas tras un corte de energía. Elegí la carga necesaria desde el módulo. Las pausas manuales se respetan.',[[coil],[chip],[cell]]],
        ['regulator','Regulador de consumo','Activá el ahorro en esta sala. Tus máquinas consumen 0,25 de energía/s y tardan cuatro veces más. Conservan el progreso. No se acumula.',[[coil],[cell],[plate]]],
        ['stabilizer','Estabilizador de energía','Desconecta las máquinas por etapas al bajar del 20 % de energía. Elegí hasta tres prioridades.',[[chip,3],[cell,2],[coil,3],[plate,2]]],
        ['siphon','Antena de absorción','Extrae 0,18 de energía/s de un único enemigo a 6 m. Cada enemigo alimenta una sola antena.',[[core,5],[lens,4],[coil,6],[cell,4],[chip,4]]]
    ]){
        const id=item('red-'+utility,name,'Tecnología',lore,{utility,stackable:false,gridWidth:1});
        recipe(id,name,inputs,utility==='siphon'?5:utility==='stabilizer'?3:1);
    }
    for(const [code,name,target,task,inputs,color] of [
        ['riego','Riego por goteo',aloe,'cultivo de aloe',[[water,2],[resin]],0x70ed80],
        ['frio','Serpentín frío',water,'condensación de agua',[[ore,2],[water]],0x35caff],
        ['broca','Broca de refuerzo',ore,'extracción de mena',[[ore,2],[resin]],0xff974c],
        ['catalizador','Catalizador orgánico',resin,'producción de resina',[[aloe,2],[water]],0xda7bff],
        ['turbo','Controlador de impresión','print','impresión 3D',[[coil],[chip]],0xffdc50]
    ]){
        const lore='+25 % de velocidad de '+task+'.';
        const id=item('red-'+code,name,'Tecnología',lore,{utility:code,boostTarget:target,boostColor:color,stackable:false,gridWidth:1});
        recipe(id,name,inputs);
    }
    recipe('astra-bateria','Batería de flujo',[[cell,4],[coil,3],[plate,3],[chip]],2);
    recipe('astra-recicladora','Recicladora de arco',[[servo,4],[plate,4],[chip,2],[valve,2]],2);
    recipe('astra-mod-forja','Impresora 3D · Forja de arco',[[core,2],[lens,3],[chip,4],[plate,5],[servo,2]],3);
    for(const [code,name,description,range,sightBonus,healing,inputs] of [
        ['faro','Faro de ámbar','Amplía la visión hasta 6 m si estás a menos de 6 m.',6,6,0,[[lens],[coil],[cell]]],
        ['tubo','Tubo de suero','Regenera 3 de vida por segundo a 4 m. No se acumula.',4,0,3,[[aloe,3],[filter],[valve],[cell]]],
        ['aurora','Baliza aurora','A 5 m amplía la visión hasta 4 m y regenera 2 de vida por segundo. No se acumula.',5,4,2,[[core],[lens,2],[filter,2],[cell,2],[fiber]]]
    ]){
        const id=item(code,name,'Decoración',description,{decorative:true,stackable:false,noHitbox:true,
            gridWidth:1,auraRadius:range,sightBonus,healing});
        recipe(id,name,inputs);
    }
    // Una sola entrega al crear el personaje. La mochila viaja entre salas.
    function starterMachines(ownerId){
        const machines=['astra-mod-forja',...Object.keys(catalog).filter(id=>catalog[id].renewable)];
        return Object.fromEntries(machines.map((defId,slot)=>{
            const id='starter_'+ownerId+'_'+defId;
            return [id,{id,defId,ownerId,slot,equipped:false,permanent:true,location:{type:'inventory'}}];
        }));
    }
    function machine(def){
        return !!(def?.renewable || def?.craftStation || def?.battery || def?.recycler || def?.utility);
    }
    for(const def of Object.values(catalog)) if(machine(def)) def.published=def.shopListed=false;

    function craftGroup(recipe,defs){
        const result=defs[recipe.resultId];
        if(result?.containerSlots && !machine(result)) return 'storage';
        if(result?.restoreHp || result?.restoreEnergy) return 'consumables';
        if(machine(result)) return 'tech';
        if(result?.armorPart) return 'armor';
        if(result?.decorative) return 'decor';
        if(parts.includes(recipe.resultId) || (recipe.ingredients?.length && recipe.ingredients.every(i=>harvests.includes(i.defId)))) return 'basic';
        return 'tech';
    }
    function auraAt(player,devices,visible,now){
        let vision=0,heal=0;
        for(const device of devices){
            const loc=device.location;
            if(!loc || loc.type!=='world' || loc.picking || loc.readyAt>now) continue;
            const d=Math.hypot(player.x-loc.x,player.z-loc.z);
            if(d>device.auraRadius || !visible(loc)) continue;
            vision=Math.max(vision,device.sightBonus*Math.min(1,(device.auraRadius-d)/2));
            heal=Math.max(heal,device.healing);
        }
        return {vision,heal};
    }
    const id = 'astra-carga';
    catalog[id] = {id,defId:id,name:'Arremetida',kind:'skill',creatorId:'system',category:'Combate',
        skillRole:['tanque','caster','healer'],unlockLevel:1,published:true,shopListed:false,
        targetMode:'charge',range:12,dashSpeed:1,damage:30,damageType:'physical',cooldown:6,castTime:0,
        impactFx:'pulse',aimAngle:360};

    // Antes los módulos usaban collectTime para el crecimiento y se recogían al instante.
    function migrateHarvest(def) {
        if (!def?.renewable || def.harvestTime!=null) return;
        def.harvestTime=def.collectTime || 60;
        def.collectTime=0;
    }
    function growthSeconds(item,tier=item.location?.tier || 0) {
        return Math.max(1,item.harvestTime || 60)*(1+tier/2);
    }
    function harvestAmount(item,tier=item.location?.yieldTier ?? item.location?.tier ?? 0) {
        const base=Math.max(1,Math.min(99,Math.floor(item.collectAmount || 1)));
        return base*(1+tier);
    }
    function cycle(item, now, tier = item.location?.tier || 0) {
        const duration = growthSeconds(item,tier)*1000;
        return {idle:false,tier,yieldTier:tier,startAt:now,readyAt:now+duration};
    }
    const capacity=5;
    // El orden por ID conserva las parejas aunque Firebase entregue otra enumeración.
    function boostPartner(item,devices){
        const target=item?.boostTarget || (item?.craftStation?'print':item?.collectInto);
        if(!target || !item.ownerId || !devices) return;
        const machines=[],modules=[];
        for(const d of Object.values(devices)){
            if(d.ownerId!==item.ownerId || d.location?.type!=='world' || d.location.picking) continue;
            if(d.boostTarget===target) modules.push(d);
            else if((d.craftStation?'print':d.collectInto)===target) machines.push(d);
        }
        const [own,other]=item.boostTarget?[modules,machines]:[machines,modules];
        const sort=(a,b)=>String(a.id).localeCompare(String(b.id));
        const index=own.sort(sort).findIndex(d=>d.id===item.id);
        return other.sort(sort)[index<0 && !item.location ? 0 : index];
    }
    function productionFactor(machine,devices){
        return boostPartner(machine,devices) ? .8 : 1;
    }
    function unitTime(item,tier=item.location?.tier ?? item.machineTier ?? 0,devices){
        return Math.max(1,Math.round(1000*growthSeconds(item,tier)*productionFactor(item,devices)/harvestAmount(item,tier)));
    }
    // stockAt conserva el inicio de la unidad en curso al retirar las terminadas.
    function stock(loc,now){
        if(!loc?.unitMs || loc.idle) return 0;
        return Math.max(0,Math.min(capacity,Math.floor((Math.min(loc.pausedAt||now,loc.readyAt)-loc.stockAt)/loc.unitMs)));
    }
    const upgradeCost = (tier,battery=false) => battery ? 100*3**tier : 10*2**tier;
    function upgrade(item,now) {
        const {tier=0,readyAt=now,startAt=readyAt-growthSeconds(item,tier)*1000}=item.location;
        if(item.battery || item.location.idle || item.location.unitMs) return {cost:upgradeCost(tier,item.battery),next:{tier:tier+1}};
        const next=cycle(item,now,tier+1);
        if (readyAt<=now) {
            // La tanda madura sigue disponible con su rendimiento original.
            next.startAt=startAt;
            next.readyAt=readyAt;
            next.yieldTier=item.location.yieldTier ?? tier;
        } else {
            // Conservar el avance proporcional y cualquier construcción pendiente.
            const duration=next.readyAt-next.startAt;
            const progress=Math.max(0,now-startAt)/Math.max(1,readyAt-startAt);
            next.startAt=Math.max(startAt,now)-Math.round(progress*duration);
            next.readyAt=next.startAt+duration;
        }
        return {cost:upgradeCost(tier), next};
    }
    function salvage(inputs,bag,capacity,random=Math.random) {
        const changes = {}, rewards = {};
        const remaining = new Map(bag.map(entry=>[entry.id,entry]));
        for (const {id,amount} of inputs) {
            const entry = remaining.get(id);
            const count = entry?.stackCount || 1;
            if (!entry || id in changes || !Number.isSafeInteger(amount) || amount<1 || amount>count)
                throw Error('Revisá los objetos seleccionados.');
            changes[id] = count===amount ? null : count-amount;
            if (count===amount) remaining.delete(id);
            for (let i=0;i<amount;i++) {
                const part = parts[Math.floor(random()*parts.length)];
                rewards[part] = (rewards[part]||0)+1;
            }
        }
        const used = new Set([...remaining.values()].map(o=>o.slot));
        const outputs = [];
        for (const [defId,count] of Object.entries(rewards)) {
            const stack = [...remaining.values()].find(o=>o.defId===defId && o.stackable);
            if (stack) changes[stack.id] = (changes[stack.id] ?? stack.stackCount ?? 1)+count;
            else {
                let slot=0;
                while (used.has(slot)) slot++;
                if (slot>=capacity) throw Error('Falta espacio para los componentes.');
                used.add(slot);
                outputs.push({defId,count,slot});
            }
        }
        return {changes,outputs,rewards};
    }
    return {catalog,npcs,npcCatalog,shopSpawn,recipes,machine,starterMachines,parts,harvests,craftGroup,auraAt,craftDuration,migrateHarvest,growthSeconds,harvestAmount,cycle,capacity,boostPartner,productionFactor,unitTime,stock,upgrade,upgradeCost,salvage};
})();
if (typeof module!=='undefined') module.exports=Astra;
