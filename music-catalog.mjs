import {readdirSync,writeFileSync} from 'node:fs';
export function musicCatalog(){
    const lists={};
    for(const folder of ['intro','login','normal','combate']){
        lists[folder]=readdirSync('assets/audio/'+folder,{withFileTypes:true})
            .filter(f=>f.isFile() && /\.mp3$/i.test(f.name))
            .map(f=>'assets/audio/'+folder+'/'+encodeURIComponent(f.name)).sort();
    }
    writeFileSync('music-list.js','globalThis.musicLists='+JSON.stringify(lists,null,2)+';\n');
}
musicCatalog();
