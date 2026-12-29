#!/usr/bin/env node
// Genera game/assets/armor/armor-assets.js: partes del cuerpo y disenos.
// Cada carpeta es un diseno (game/assets/armor/<id>/) y cada .glb dentro es
// una pieza del set, nombrada igual que la pieza del personaje que suplanta
// (ver la carpeta del diseno).
// Uso: node game/assets/armor/build-armor-assets.mjs

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

// Partes del cuerpo. replace: piezas del personaje que se suplantan por la del
// diseno. attach: piezas extra que se enganchan a un grupo articulado.
const ARMOR_PARTS = [
    { id: 'cabeza', name: 'Cabeza', attach: [{ group: 'headG', node: 'casco' }, { group: 'headG', node: 'auriculares' }] },
    { id: 'torso', name: 'Torso', replace: ['torso'] },
    { id: 'hombros', name: 'Hombros', replace: ['upperArmL', 'upperArmR'] },
    { id: 'brazos', name: 'Brazos', replace: ['forearmL', 'forearmR'] },
    { id: 'arma', name: 'Arma', attach: [{ group: 'elbowR', node: 'arma' }] },
    { id: 'brasalete', name: 'Brasalete', attach: [{ group: 'elbowL', node: 'brasalete' }, { group: 'elbowL', node: 'holo' }] },
    { id: 'piernas', name: 'Piernas', replace: ['thighL', 'thighR', 'shinL', 'shinR'] },
    { id: 'pies', name: 'Pies', replace: ['shoeL', 'shoeR'] },
    { id: 'mochila', name: 'Mochila', attach: [{ group: 'torsoG', node: 'mochila' }, { group: 'torsoG', node: 'mochilaLuz' }, { group: 'torsoG', node: 'mochilaAntena' }] }
];

const designs = readdirSync(here, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .map((entry) => entry.name)
    .sort()
    .map((id) => {
        const dir = join(here, id);
        const parts = {};
        readdirSync(dir)
            .filter((file) => file.endsWith('.glb') && !file.startsWith('_'))
            .sort()
            .forEach((file) => {
                parts[basename(file, '.glb')] = readFileSync(join(dir, file)).toString('base64');
            });
        return { id, name: id.charAt(0).toUpperCase() + id.slice(1), parts };
    });

const out = `// GENERADO por build-armor-assets.mjs - no editar a mano.
// Disenos de armadura: cada pieza es un GLB de
// game/assets/armor/<diseno>/<pieza>.glb.
const ARMOR_PARTS = ${JSON.stringify(ARMOR_PARTS, null, 4)};

const ARMOR_DESIGNS = [
${designs.map((design) => `    { id: ${JSON.stringify(design.id)}, name: ${JSON.stringify(design.name)}, parts: ${JSON.stringify(design.parts)} }`).join(',\n')}
];
`;

writeFileSync(join(here, 'armor-assets.js'), out);
console.log(`armor-assets.js: ${designs.length} diseno(s): ${designs.map((design) => design.id + '(' + Object.keys(design.parts).length + ' piezas)').join(', ')}`);







// En la web se solicita únicamente la pieza equipada o visible en el suelo.
const web = designs.map(({id, name, parts}) => ({
    id, name, urls: true, parts: Object.fromEntries(Object.keys(parts).map(piece =>
        [piece, 'assets/armor/' + encodeURIComponent(id) + '/' + encodeURIComponent(piece) + '.glb']))
}));
writeFileSync(join(here, 'catalog.js'),
    'const ARMOR_PARTS = ' + JSON.stringify(ARMOR_PARTS) + ';\nconst ARMOR_DESIGNS = ' + JSON.stringify(web) + ';\n');
