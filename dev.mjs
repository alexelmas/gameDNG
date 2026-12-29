import { watch, createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { extname } from 'node:path';

function build() {
    execFileSync(process.execPath, ['assets/models/build-world-models.mjs'], {stdio:'inherit'});
}
build();
import {musicCatalog} from './music-catalog.mjs';
watch('assets/audio',{recursive:true},musicCatalog);
let timer;
watch('assets/models', {recursive:true}, (_, file) => {
    if (file && extname(file) && !/\.glb$/i.test(file)) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
        try { build(); } catch { console.error('No se pudo actualizar el catálogo.'); }
    }, 450);
});

const types = {'.mp3':'audio/mpeg','.js':'text/javascript', '.html':'text/html', '.glb':'model/gltf-binary',
    '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.css':'text/css'};
createServer((req,res) => {
    try {
        const path = decodeURIComponent(req.url.split('?')[0].slice(1)) || 'index.html';
        const type = types[extname(path)];
        if (!type || /[:\\]/.test(path) || path.split('/').some(p => p.startsWith('.')) ||
            !/^(assets\/|interface\.css$|index(-personaje)?\.html$|[a-z-]+\.js$)/.test(path) || !statSync(path).isFile()) throw Error();
        res.writeHead(200, {'Content-Type':type,'Cache-Control':'no-cache'});
        createReadStream(path).on('error', () => res.destroy()).pipe(res);
    } catch { res.writeHead(404).end(); }
}).listen(8080,'127.0.0.1', () => console.log('http://127.0.0.1:8080'));
