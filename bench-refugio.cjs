const fs=require('node:fs');
const assert=require('node:assert/strict');
const vm=require('node:vm');

function extract(file,name,next){
    const text=fs.readFileSync(file,'utf8');
    const start=text.indexOf('function '+name+'(');
    const end=text.indexOf('function '+next+'(',start);
    assert.ok(start>=0 && end>start);
    return vm.runInThisContext('('+text.slice(start,end).trim()+')');
}
const partner=extract('astra.js','boostPartner','productionFactor');
const separate=extract('index.html','separateNpc','npcNextStep');

function median(fn){
    for(let i=0;i<6;i++) fn();
    const samples=[];
    for(let i=0;i<21;i++){
        const t=performance.now();
        for(let j=0;j<4;j++) fn();
        samples.push((performance.now()-t)/4);
    }
    return samples.sort((a,b)=>a-b)[10].toFixed(3);
}
function compare(title,before,after){
    assert.deepEqual(before(),after());
    console.log(title,median(before),median(after));
}

const Astra=require('./astra');
function machines(n){
    const items={},active=[];
    for(let i=0;i<n;i++){
        const target='resource'+(i%4),location={type:'world'};
        const m={id:'m'+i,ownerId:'p',location,collectInto:target};
        active.push(m);
        items[m.id]=m;
        if(i%3===0) items['b'+i]={id:'b'+i,ownerId:'p',location,boostTarget:target};
    }
    for(let i=0;i<200;i++) items['other'+i]={id:'other'+i,location:{type:'inventory'}};
    compare('Máquinas '+n,()=>active.map(m=>partner(m,items)?.id),()=>{
        const pairs=Astra.boostPairs(Object.values(items));
        return active.map(m=>pairs.get(m.id)?.id);
    });
}
function npcs(n,step){
    const list=Array.from({length:n},(_,i)=>({id:'e'+i,health:10,x:i%10*step-5,z:Math.floor(i/10)*step-5}));
    const all=Object.fromEntries(list.map(e=>[e.id,e]));
    compare('NPC '+n+' paso '+step,()=>list.map(e=>separate(e,all)),()=>{
        const group=Object.values(all);
        return group.map(e=>separate(e,group));
    });
}
console.log('Mediana en ms por pasada: individual / agrupado');
for(const n of [20,60,120,240]) machines(n);
for(const n of [20,60,120,240]) npcs(n,1.25);
npcs(120,.25);
