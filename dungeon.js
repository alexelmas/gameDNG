// Reglas compartidas por el editor y la tienda. Sin dependencias de Three ni Firebase.
const Dungeon = (() => {
    const settings = Object.freeze({ maxSpawns: 10, maxLevel: 30, resetPrice: 10000, credits: 100, tiles: 100, price: 10, tilePrice: 10, expansionPrice: 10, baseXp: 100, xpStep: 40, recipeXp: 20 });
    const lobby = characterId => 'home_' + characterId;
    const isLobby = room => !!room && room.startsWith('home_');

    // Firebase ya protege home_UID/world. Mantener allí las salas privadas sin
    // mezclar sus datos con los de la sala antigua ni cambiar las mazmorras.
    function roomPath(path,uid){
        if(!uid || !path.startsWith('dungeonData/home_')) return path;
        const [,room,...tail]=path.split('/');
        if(!room.startsWith(lobby(uid)+'_')) return path;
        return ['dungeonData',lobby(uid),'world','refuges',room.slice(5),...tail].join('/');
    }

    function newShelter(items){
        const tiles={};
        // Taller al norte, cultivos al oeste y un pasillo despejado hasta la esclusa.
        const plan=[
            'BBNNNBB',
            'BLLLLLB',
            'CCLLLMM',
            'CCLNLMM',
            'CCLLLMM',
            'BLLNLLB',
            'BBBNBBB'
        ];
        const styles={B:'blindaje',N:'nexo',C:'circuito',M:'muelle',L:'losa'};
        plan.forEach((row,z)=>[...row].forEach((type,x)=>{
            tiles[(x-3)+'_'+(z-3)]='t:'+styles[type];
        }));
        return {initialized:true,world:{tiles},instances:{items}};
    }
    function initialLobby(id,player,items={},world={},enemies={}){
        const own={};
        for(const [key,item] of Object.entries(items)){
            if(item.ownerId===id && item.location?.type!=='container') own[key]=item;
        }
        // El contenido sigue al contenedor, incluso si hay cofres anidados.
        let added;
        do {
            added=false;
            for(const [key,item] of Object.entries(items)){
                if(!own[key] && item.location?.type==='container' && own[item.location.containerId]){
                    own[key]=item;
                    added=true;
                }
            }
        } while(added);
        const seed={initialized:true,world:{tiles:{'0_0':'grid'}}};
        if(!player && !Object.keys(own).length){
            const tiles={};
            for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) tiles[x+'_'+z]='t:losa';
            seed.world.tiles=tiles;
            return seed;
        }
        seed.world={...world,tiles:{'0_0':'grid',...world.tiles}};
        if(player) seed.players={[id]:{...player,online:false,stationWork:null}};
        seed.instances={items:own};
        seed.enemies=Object.fromEntries(Object.entries(enemies).filter(([,e])=>
            e.isDummy ? e.creatorId===id : !!own[e.spawnItemId]));
        return seed;
    }
    const canEdit = (admin, user, room, owner) =>
        !!user && !!room && (isLobby(room) ? room === lobby(user) : user === owner);

    function placementError(item, owner, placed) {
        if(item.npcId){
            if(!owner) return 'Solo el dueño de la mazmorra puede colocar spawns.';
            if(placed >= settings.maxSpawns) return 'Máximo de '+settings.maxSpawns+' spawns por mazmorra.';
            return '';
        }
        if(item.armorPart || ['Recursos','Componentes de reciclaje'].includes(item.category)) return '';
        return 'En mazmorras solo puedes soltar armaduras y recursos o colocar spawns propios.';
    }
    const price = def => Number.isSafeInteger(def.price) && def.price > 0 ? def.price : settings.price;
    const saleMessage = 'Los ítems no pueden venderse. Lo que tienes que hacer es reciclarlos.';
    const initialWallet = () => ({ credits: settings.credits, revision: 0 });

    function exchange({ bag, wallet, def, owner, id, sale, capacity }) {
        if (sale) throw Error(saleMessage);
        if (!def || def.skillRole || def.published === false) throw Error('Artículo no disponible.');
        let record;
        const delta = -price(def);
        const entries = Object.values(bag);
        const stack = def.stackable && entries.find(e => e.defId === def.id && e.ownerId === owner);
        if (stack) {
            id = stack.id;
            record = { ...stack, stackCount: (Number(stack.stackCount) || 1) + 1 };
        } else {
            const used = new Set(entries.map(e => Number(e.slot)));
            let slot = 0;
            while (used.has(slot)) slot++;
            if (slot >= capacity) throw Error('Mochila llena.');
            record = { id, defId: def.id, ownerId: owner, equipped: false, slot,
                stackCount: 1, location: { type: 'inventory' } };
        }
        const credits = wallet.credits + delta;
        if (!Number.isSafeInteger(credits) || credits < 0) throw Error('Créditos insuficientes.');
        return { id, record, delta, wallet: { credits, revision: wallet.revision + 1 } };
    }

    function brush(tiles, keys, color, limit, base=null) {
        const updates = {};
        let remaining = limit - Object.keys(tiles).filter(key=>!base?.[key]).length;
        for (const key of new Set(keys)) {
            if (color === null && (!tiles[key] || key === '0_0')) continue;
            if (color !== null && !tiles[key] && !base?.[key] && --remaining < 0) return null;
            if (tiles[key] !== color) updates['world/tiles/' + key] = color;
        }
        return updates;
    }
    const supportsAllies = skill => !!skill && [skill.heal, skill.regen, skill.shield, skill.defense, skill.moveSpeed, skill.resistance, skill.castSpeed].some(v => Number(v) > 0);
    const host = players => Object.keys(players).filter(id => players[id]).sort()[0];
    const recipeLevel = value => Math.max(1, Math.min(999, Math.floor(Number(value) || 1)));
    const nextCraft = level => settings.baseXp + (level - 1) * settings.xpStep;
    const craftReward = (level,required) =>
        Math.max(1, Math.floor(settings.recipeXp * required / (1 + (level - required) ** 2)));
    function advanceCraft({level, xp}, required) {
        if (level < required) throw Error('Nivel de taller insuficiente.');
        xp += craftReward(level,required);
        while (xp >= nextCraft(level)) {
            xp -= nextCraft(level);
            level++;
        }
        return { level, xp };
    }
    function nearby(list, center, radius, limit) {
        if (!center) return [];
        const distance = p => Math.hypot(p.x - center.x, p.z - center.z);
        return list.filter(p => p.health > 0 && distance(p) <= radius)
            .sort((a,b) => distance(a) - distance(b) || a.id.localeCompare(b.id))
            .slice(0,limit || list.length);
    }
    const packSize = n => Math.min(200,Math.max(1,Math.floor(Number(n)||20)));
    function capacity(equipment, defs) {
        const pack = equipment.map(e => defs[e.defId] || e).find(d => d.armorPart === 'mochila');
        return packSize(pack?.backpackSlots);
    }
    function secondaryTargets(enemies,primary,radius,limit){
        if(!primary || !(radius>0) || limit===1) return [];
        return nearby(enemies.filter(e=>e.id!==primary.id),primary,radius,limit>1?limit-1:0);
    }
    function highestThreat(threat,players) {
        return Object.keys(threat||{}).filter(id=>players[id]?.health>0 && threat[id]>0)
            .sort((a,b)=>threat[b]-threat[a] || a.localeCompare(b))[0];
    }
    function inCast(c,p) {
        const x=p.x-c.x, z=p.z-c.z, d=Math.hypot(x,z);
        const forward=x*Math.sin(c.angle)+z*Math.cos(c.angle);
        if(c.shape==='wave') return forward>=0 && forward<=c.radius &&
            Math.abs(x*Math.cos(c.angle)-z*Math.sin(c.angle))<=c.radius/2;
        return d<=c.radius && (c.shape!=='cone' || forward>=d*Math.SQRT1_2-1e-9);
    }
    function rollLoot(drop,random=Math.random) {
        const ids=Object.keys(drop.eligible).filter(id=>[1,2].includes(drop.votes?.[id]));
        const priority=Math.max(0,...ids.map(id=>drop.votes[id]));
        if(drop.personal) return {winner:ids[0]||'',rolls:[]};
        const rolls=ids.filter(id=>drop.votes[id]===priority)
            .map(id=>{
                const roll=drop.needRolls?.[id];
                const valid=priority===2 && Number.isInteger(roll) && roll>=1 && roll<=100;
                return {id,value:valid?roll:Math.floor(random()*100)+1,tie:random()};
            })
            .sort((a,b)=>b.value-a.value || b.tie-a.tie);
        return {winner:rolls[0]?.id||'',rolls:rolls.map(({id,value})=>({id,value}))};
    }
    const spellStats={healthRegen:'Regeneración de vida/s',energy:'Energía máxima',energyRegen:'Regeneración de energía/s',health:'Vida máxima',physicalDamage:'Daño físico',magicDamage:'Daño mágico',
        physicalDefense:'Defensa física',magicDefense:'Defensa mágica',critChance:'Crítico (%)',
        critDamage:'Daño crítico',moveSpeed:'Movimiento (%)',castSpeed:'Velocidad de casteo (%)'};
    function progress(p={}){
        const level=Math.min(settings.maxLevel,Math.max(1,Math.floor(+p.level||1)));
        return {level, resets:Math.max(0,Math.floor(+p.resets||0)),
            xp:level===settings.maxLevel?0:Math.max(0,Math.floor(+p.xp||0)),
            statPoints:Math.max(0,Math.floor(+p.statPoints||0)), allocatedStats:{...p.allocatedStats},
            progressVersion:Math.max(0,Math.floor(+p.progressVersion||0))};
    }
    const levelLabel=p=>Math.min(settings.maxLevel,p?.level||1)+' · R'+(p?.resets||0);
    // La sala mantiene únicamente jugadores conectados. Se reparten puntos enteros
    // sin crear ni perder XP, con prioridad al último golpe para el resto.
    function splitKillXp(players,enemy,killer,total) {
        const ids=Object.keys(players).filter(id=>{
            const p=players[id];
            return p && p.online!==false && Math.hypot(p.x-enemy.x,p.z-enemy.z)<=20;
        }).sort((a,b)=>Number(b===killer)-Number(a===killer)||a.localeCompare(b));
        if (!ids.length || !total) return {};
        const share=Math.floor(total/ids.length), remainder=total%ids.length;
        return Object.fromEntries(ids.map((id,i)=>[id,share+Number(i<remainder)]));
    }

    const levelXp=level=>400*level;
    function playerDamage(amount,defense){
        const hit=Math.max(0,Number(amount)||0);
        if(defense<=0) return hit-defense;
        // A 60 de defensa se absorbe la mitad. Conservar impactos pequeños.
        return Math.min(hit,Math.max(.1,Math.round(10*hit*60/(60+defense))/10));
    }
    function gainXp(player,amount){
        const next=progress(player);
        if(next.level===settings.maxLevel || !(amount>0)) return null;
        const before=next.level;
        next.xp+=Math.floor(amount);
        while(next.level<settings.maxLevel && next.xp>=levelXp(next.level)){
            next.xp-=levelXp(next.level);
            next.level++;
        }
        const gained=amount-(next.level===settings.maxLevel?next.xp:0);
        if(next.level===settings.maxLevel) next.xp=0;
        next.statPoints+=next.level-before;
        return {next,gained};
    }
    function resetPlan(player,wallet){
        if(player.level!==settings.maxLevel || !(wallet?.credits>=settings.resetPrice)) return null;
        const next=progress(player);
        next.level=1;
        next.xp=0;
        next.resets++;
        return {next,wallet:{...wallet,credits:wallet.credits-settings.resetPrice,revision:wallet.revision+1}};
    }
    function spellRoles(d){
        return Array.isArray(d.skillRole) ? d.skillRole : d.skillRole ? [d.skillRole] : [];
    }
    function spellUnlocked(d,p){
        return !!p && d.published!==false && spellRoles(d).includes(p.role) && ((p.level||1)>=(d.unlockLevel||1) || (!!d.passive && p.resets>0 && d.unlockLevel<=settings.maxLevel));
    }
    const passiveConditions={always:'Siempre',combat:'En combate',peace:'Fuera de combate',ally:'Con aliado a 8 m',
        wounded:'Vida inferior al 35 %',exhausted:'Energía inferior al 30 %'};
    const passiveStops={natural:'Al finalizar los efectos',fullHealth:'Vida al 100 %',fullEnergy:'Energía al 100 %',
        death:'Al morir',peace:'Fuera de combate',combat:'Al entrar en combate',lost:'Al perder la condición de activación'};
    function passiveStopped(d,p,nearby,now){
        if(p.health<=0) return true;
        switch(d.passiveStop){
            case 'fullHealth':return p.maxHealth>0 && p.health>=p.maxHealth;
            case 'fullEnergy':return p.maxEnergy>0 && p.energy>=p.maxEnergy;
            case 'peace':return !(p.combatUntil>now);
            case 'combat':return p.combatUntil>now;
            case 'lost':return !passiveReady(d,p,nearby,now);
            default:return false;
        }
    }
    function passiveReady(d,p,nearby,now){
        switch(d.passiveCondition){
            case 'combat': return p.combatUntil>now;
            case 'peace': return !(p.combatUntil>now);
            case 'wounded': return p.health>0 && p.health<p.maxHealth*.35;
            case 'exhausted': return p.energy<p.maxEnergy*.3;
            case 'ally': return Object.values(nearby||{}).some(a=>a.id!==p.id && a.health>0 && Math.hypot(a.x-p.x,a.z-p.z)<=8);
            default:return true;
        }
    }
    function passives(stats,p,definitions,nearby,now=Date.now(),active){
        if(!p) return stats;
        const selected=Object.keys(p.activePassives||{}).filter(id=>p.activePassives[id]).slice(0,3);
        for(const d of definitions){
            const key=d.passiveStat;
            if(d?.kind==='skill' && d.passive && !d.automatic && (!d.id || selected.includes(d.id)) && spellUnlocked(d,p) &&
                passiveReady(d,p,nearby,now) && Object.hasOwn(spellStats,key)){
                const value=Number(d.passiveValue)||0;
                stats[key]=(Number(stats[key])||0)+value;
                if(active && value) active.push({id:d.id,name:d.name,key,value});
            }
        }
        return stats;
    }
    return { newShelter, progress, levelLabel, levelXp, playerDamage, splitKillXp, gainXp, resetPlan, passiveConditions, passiveStops, passiveStopped, passiveReady, spellStats, spellRoles, spellUnlocked, passives, secondaryTargets, highestThreat, inCast, rollLoot, packSize, capacity, craftReward, nearby, recipeLevel, nextCraft, advanceCraft, host, supportsAllies, settings, lobby, isLobby, roomPath, initialLobby, placementError, canEdit, price, saleMessage, initialWallet, exchange, brush };
})();
if (typeof module !== 'undefined') module.exports = Dungeon;
