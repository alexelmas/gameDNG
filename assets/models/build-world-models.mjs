#!/usr/bin/env node
// Genera los listings estaticos del juego desde las carpetas de assets/models.
// Uso desde la raiz del proyecto:
//   node assets/models/build-world-models.mjs
//   npm run build:assets
// npm run dev observa los cambios y actualiza los listados automáticamente.
// No necesita servidor: los GLB se incrustan como base64, igual que antes.

import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

const categories = [
    { folder: 'Edificios', list: 'world', category: 'edificios' },
    { folder: 'Decoracion', list: 'world', category: 'decoracion' },
    { folder: 'NPCs', list: 'monster', category: 'npcs' },
    { folder: 'NPCs/Monstruos', list:'monster', category:'npcs' },
    { folder: 'NPCs/Criaturas', list:'monster', category:'npcs' },
    { folder: 'NPCs/Personajes', list: 'character', category: 'personajes' },
];

function discover(folder = '') {
    for (const dir of readdirSync(join(here, folder), {withFileTypes:true})) {
        if (!dir.isDirectory() || /^[._]/.test(dir.name)) continue;
        const path = folder ? folder + '/' + dir.name : dir.name;
        const known = categories.find(entry => entry.folder === path);
        if (known && known.list !== 'world') {
            discover(path);
            continue;
        }
        if(path.startsWith('NPCs/')) {
            categories.push({folder:path,list:'monster',category:'npcs'});
            discover(path);
            continue;
        }
        if (!known) categories.push({folder:path, list:'world', category:path});
        discover(path);
    }
}
discover();

function slug(value) {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

function displayName(file) {
    return basename(file, '.glb')
        .split('-')
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

// Conserva los IDs de los modelos que ya estaban guardados en el juego.
// Los npc-* venian en WORLD_MODELS; los monstruos usaban monster-<nombre>.
function modelId(category, file) {
    const base = basename(file, '.glb');
    if (category === 'npcs') {
        if (base.startsWith('npc-')) return base;
        return `monster-${slug(base)}`;
    }
    if (category === 'personajes') return `personaje-${slug(base)}`;
    return base;
}

function uniqueModelId(entry, file, usedIds) {
    const preferred = modelId(entry.category, file);
    if (!usedIds.has(preferred)) return preferred;
    const stem = `${entry.category}-${slug(basename(file, '.glb'))}`;
    let candidate = stem;
    let suffix = 2;
    while (usedIds.has(candidate)) candidate = `${stem}-${suffix++}`;
    console.warn(`ID duplicado "${preferred}" en ${entry.folder}/${file}; usando "${candidate}"`);
    return candidate;
}

const lists = { world: [], monster: [], character: [] };
const allIds = new Map();

for (const entry of categories) {
    const folder = join(here, entry.folder);
    if (!existsSync(folder)) continue;
    const files = readdirSync(folder, { withFileTypes: true })
        .filter((file) => file.isFile() && file.name.toLowerCase().endsWith('.glb') && !file.name.startsWith('_'))
        .map((file) => file.name)
        .sort((a, b) => a.localeCompare(b));

    for (const file of files) {
        const buffer = readFileSync(join(folder, file));
        const model = {
            id: uniqueModelId(entry, file, allIds),
            name: displayName(file),
            category: entry.list==="world" ? entry.category : entry.folder.split("/").pop(),
            animated: buffer.includes(Buffer.from('"animations"', 'utf8')),
            url: 'assets/models/' + entry.folder.split('/').map(encodeURIComponent).join('/') + '/' + encodeURIComponent(file),
            glb: buffer.toString('base64'),
        };
        if (allIds.has(model.id)) {
            throw new Error(`ID duplicado "${model.id}": ${allIds.get(model.id)} y ${entry.folder}/${file}`);
        }
        allIds.set(model.id, `${entry.folder}/${file}`);
        lists[entry.list].push(model);
    }
}

function generate(variable, models, description) {
    const rows = models.map((model) =>
        `    { id: ${JSON.stringify(model.id)}, name: ${JSON.stringify(model.name)}, category: ${JSON.stringify(model.category)}, animated: ${model.animated}, glb: "${model.glb}" }`
    );
    return `// GENERADO por build-world-models.mjs - no editar a mano.\n// ${description}\nconst ${variable} = [\n${rows.join(',\n')}\n];\n`;
}

writeFileSync(join(here, 'world-models.js'), generate(
    'WORLD_MODELS',
    lists.world,
    'Edificios y decoracion para items fisicos en el mundo.'
));
writeFileSync(join(here, 'monster-models.js'), generate(
    'MONSTER_MODELS',
    lists.monster,
    'Modelos de NPCs y monstruos desde la carpeta NPCs.'
));
writeFileSync(join(here, 'personaje-models.js'), generate(
    'PERSONAJE_MODELS',
    lists.character,
    'Modelos de personajes desde la carpeta Personajes.'
));

console.log(`world-models.js: ${lists.world.length} modelo(s)`);
console.log(`monster-models.js: ${lists.monster.length} modelo(s)`);
console.log(`personaje-models.js: ${lists.character.length} modelo(s)`);

// En HTTP se carga solo el índice y se descargan los GLB usados por la sala.
const manifest = Object.entries({
    WORLD_MODELS: lists.world, MONSTER_MODELS: lists.monster, PERSONAJE_MODELS: lists.character
}).map(([name, rows]) => {
    const catalog = rows.map(({glb, ...info}) => info);
    return 'const ' + name + ' = ' + JSON.stringify(catalog) + ';';
});
writeFileSync(join(here, 'catalog.js'), manifest.join('\n') + '\n');
