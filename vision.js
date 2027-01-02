// Visión local en el plano XZ. La máscara difumina el borde, pero la selección
// usa las distancias originales para que no se pueda apuntar a través de un muro.
function traceSight(origin, range, boxes, cell, floor, count = 1024) {
    const {x,z} = origin;
    const distances = new Float32Array(count);
    const walls = new Set();
    const tau = 2 * Math.PI;
    const gx = Math.floor(x / cell), gz = Math.floor(z / cell);
    for (let i = 0; i < count; i++) {
        const angle = i * tau / count;
        const dx = Math.cos(angle) || 1e-10, dz = Math.sin(angle) || 1e-10;
        const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
        const stepX = cell / Math.abs(dx), stepZ = cell / Math.abs(dz);
        let cx = gx, cz = gz;
        let tx = ((gx + (sx > 0 ? 1 : 0)) * cell - x) / dx;
        let tz = ((gz + (sz > 0 ? 1 : 0)) * cell - z) / dz;
        let limit = range, wall = null;
        // Avanzar de borde en borde, sin saltarse pasillos ni losetas vacías.
        while (Math.min(tx, tz) < range) {
            const at = Math.min(tx, tz);
            if (tx <= tz) { cx += sx; tx += stepX; }
            else { cz += sz; tz += stepZ; }
            if (!floor(cx, cz)) { limit = at; break; }
        }
        for (const b of boxes) {
            const nearX = ((sx > 0 ? b.left : b.right) - x) / dx;
            const nearZ = ((sz > 0 ? b.top : b.bottom) - z) / dz;
            const start = Math.max(nearX, nearZ);
            if (start < 0 || start >= limit) continue;
            const farX = ((sx > 0 ? b.right : b.left) - x) / dx;
            const farZ = ((sz > 0 ? b.bottom : b.top) - z) / dz;
            if (start <= Math.min(farX, farZ)) {
                limit = start;
                wall = b.id;
            }
        }
        if (wall !== null) walls.add(wall);
        distances[i] = limit;
    }
    function visible(point) {
        const dx = point.x - x, dz = point.z - z;
        const index = (Math.round(Math.atan2(dz, dx) * count / tau) + count) % count;
        return dx * dx + dz * dz <= distances[index] ** 2;
    }
    return {x,z,distances,walls,visible};
}

function createDungeonSight(baseRange,previewTiles,previewBoxes=[]) {
    let range=baseRange;
    function setBonus(extra){
        const next=baseRange+Math.round(extra*10)/10;
        if(range!==next){range=next;dirty=true;}
    }
    const size = 256;
    const canvas = () => {
        const c = document.createElement('canvas');
        c.width = c.height = size;
        return c.getContext('2d');
    };
    const raw = canvas(), soft = canvas();
    const texture = new THREE.CanvasTexture(soft.canvas);
    texture.flipY = false;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    const center = {value:new THREE.Vector2()};
    const radius = {value:0};
    const ambient = {value:1};
    let field, dirty = true, last = -Infinity;

    function applyLight(shader, floor) {
        shader.uniforms.sightAmbient = ambient;
        shader.uniforms.sightCenter = center;
        shader.uniforms.sightRadius = radius;
        if (floor) shader.uniforms.sightMask = {value:texture};
        // El exterior del muro recibe la luz del borde interior de su propia loseta.
        const sample=floor
            ? 'vec3(mix(transformed.xy,sign(transformed.xy)*.83,step(vec2(1.001),abs(transformed.xy))),transformed.z)'
            : 'transformed';
        shader.vertexShader = 'varying vec2 sightXZ;\n' + shader.vertexShader.replace(
            '#include <begin_vertex>', '#include <begin_vertex>\nsightXZ = (modelMatrix * vec4('+sample+',1.)).xz;');
        shader.fragmentShader = 'varying vec2 sightXZ; uniform vec2 sightCenter; uniform float sightRadius; uniform float sightAmbient; uniform sampler2D sightMask;\n'
            + shader.fragmentShader.replace('#include <dithering_fragment>', `
                #include <dithering_fragment>
                if (sightRadius > 0.) {
                    vec2 p = (sightXZ - sightCenter) / sightRadius;
                    float light = 1. - smoothstep(.23, 1., length(p));
                    ${floor ? 'light *= texture2D(sightMask, p * .5 + .5).r;' : ''}
                    // Atenuar el escenario sin cambiar el alcance de visión de los actores.
                    gl_FragColor.rgb *= mix(0.45 * sightAmbient, 1.0, light);
                }`);
    }

    function shadeFloor(shader) { applyLight(shader,true); }
    function shadeObject(shader) { applyLight(shader,false); }

    function obstacles(me) {
        return sightBoxes.filter(b=>b.right>=me.x-range && b.left<=me.x+range &&
            b.bottom>=me.z-range && b.top<=me.z+range);
    }

    function update(me) {
        if(!previewTiles && globalThis.Expedition?.exterior){field=null;dirty=true;return;}
        if (!me) { field = null; radius.value = 0; return; }
        const now = performance.now();
        if (field && !dirty && (now-last < 33 || (me.x === field.x && me.z === field.z))) return;
        last = now;
        dirty = false;
        field = traceSight(me,range,previewTiles?previewBoxes:obstacles(me),CELL_SIZE,(x,z)=>(previewTiles || floorTiles)[tileKey(x,z)]);
        center.value.set(field.x,field.z);
        radius.value = range;
        const half = size/2;
        raw.fillStyle = 'black';
        raw.fillRect(0,0,size,size);
        raw.beginPath();
        field.distances.forEach((distance,i) => {
            const angle = 2*Math.PI*i/field.distances.length;
            const r = distance*half/range;
            raw.lineTo(half + Math.cos(angle)*r,half + Math.sin(angle)*r);
        });
        raw.closePath();
        raw.fillStyle = 'white';
        raw.fill();
        soft.fillStyle = 'black';
        soft.fillRect(0,0,size,size);
        soft.filter = 'blur(2px)';
        soft.drawImage(raw.canvas,0,0);
        soft.filter = 'none';
        texture.needsUpdate = true;
    }

    const visible = point => globalThis.Expedition?.exterior
        ? !!point?.expedition || point===players[myId]
        : !field || field.visible(point);
    const seen = root => globalThis.Expedition?.exterior ? !!root.userData.desert : !!root.userData.worldItemId || !field || field.walls.has(root.userData.worldItemId) || visible(root.position);
    function render(scene, camera, renderer, ghost) {
        const outside=globalThis.Expedition?.exterior;
        if(!outside && !field){
            if(!players[myId]) return renderer.render(scene,camera);
            update(players[myId]);
        }
        const hidden = [];
        // Ocultar solo para este dibujo. La simulación y la posición de los NPC continúan.
        for (const node of scene.children) {
            if(outside && node.visible && !node.isLight && !node.userData.desert && node!==players[myId]?.mesh && node!==moveMarker && node!==aimCone && node!==rangeIndicator){
                hidden.push(node);
                node.visible=false;
                continue;
            }
            if (!node.visible || node.isLight || node.userData.desert || node.userData.appliedKey !== undefined ||
                node === brushPreviewGroup || node === brushCircle || node === ghost || node === placementPreview || node === hoverWorldBox ||
                node === aimCone || node === rangeIndicator || node === players[myId]?.mesh) continue;
            if (!seen(node)) { hidden.push(node); node.visible = false; }
        }
        try { renderer.render(scene,camera); }
        finally {
            for (const node of hidden) node.visible = true;
        }
    }
    return {update,setBonus,setAmbient(value){ambient.value=value;},shadeFloor,shadeObject,visible,seen,render,dispose(){texture.dispose();},invalidate(){dirty=true;}};
}

// Las colisiones de construcción solo cambian cuando se modifica el mapa.
// Cada caja ocupa todas las celdas que toca, incluidas las de coordenadas negativas.
function createObstacleGrid(size=4){
    const cells=new Map(), wide=[];
    const cell=n=>Math.floor(n/size);
    function add(box){
        const x0=cell(box.left), x1=cell(box.right), z0=cell(box.top), z1=cell(box.bottom);
        if((x1-x0+1)*(z1-z0+1)>256){wide.push(box);return;}
        for(let x=x0;x<=x1;x++){
            if(!cells.has(x)) cells.set(x,new Map());
            const row=cells.get(x);
            for(let z=z0;z<=z1;z++){
                if(!row.has(z)) row.set(z,[]);
                row.get(z).push(box);
            }
        }
    }
    function blocked(x,z,r){
        const overlaps=b=>x+r>=b.left && x-r<=b.right && z+r>=b.top && z-r<=b.bottom;
        if(wide.some(overlaps)) return true;
        for(let i=cell(x-r);i<=cell(x+r);i++){
            const row=cells.get(i);
            if(!row) continue;
            for(let j=cell(z-r);j<=cell(z+r);j++) if(row.get(j)?.some(overlaps)) return true;
        }
        return false;
    }
    // Separación en X, Z y la normal al segmento. También detecta muros finos
    // entre dos fotogramas, independientemente de la altura del proyectil.
    function crosses(a,b,r=0){
        const left=Math.min(a.x,b.x)-r,right=Math.max(a.x,b.x)+r;
        const top=Math.min(a.z,b.z)-r,bottom=Math.max(a.z,b.z)+r;
        const dx=b.x-a.x,dz=b.z-a.z;
        function touches(box){
            if(right<box.left || left>box.right || bottom<box.top || top>box.bottom) return false;
            const offset=dx*(box.top+box.bottom-2*a.z)-dz*(box.left+box.right-2*a.x);
            return Math.abs(offset)<=Math.abs(dx)*(box.bottom-box.top+2*r)+Math.abs(dz)*(box.right-box.left+2*r);
        }
        if(wide.some(touches)) return true;
        for(let i=cell(left);i<=cell(right);i++){
            const row=cells.get(i);
            if(row) for(let j=cell(top);j<=cell(bottom);j++) if(row.get(j)?.some(touches)) return true;
        }
        return false;
    }
    return {add,blocked,crosses};
}

// Recorrer las losetas del segmento sin atravesar esquinas entre dos paredes.
function crossesFloorEdge(a,b){
    if(!Number.isFinite(b.x-a.x) || !Number.isFinite(b.z-a.z)) return true;
    const cell=v=>Math.floor(v/CELL_SIZE);
    let x=cell(a.x),z=cell(a.z);
    const gx=cell(b.x),gz=cell(b.z);
    const floor=(i,j)=>{
        const tile=floorTiles[tileKey(i,j)];
        return !!tile && (tile!=='t:puerta' || (typeof tileMeshes!=='undefined' && tileMeshes[tileKey(i,j)]?.openAmount>=.85));
    };
    if(!floor(x,z) || !floor(gx,gz)) return true;
    const dx=b.x-a.x,dz=b.z-a.z,sx=Math.sign(dx),sz=Math.sign(dz);
    while(x!==gx || z!==gz){
        const tx=x===gx?Infinity:((x+(sx>0?1:0))*CELL_SIZE-a.x)/dx;
        const tz=z===gz?Infinity:((z+(sz>0?1:0))*CELL_SIZE-a.z)/dz;
        if(Math.abs(tx-tz)<1e-9 && (!floor(x+sx,z) || !floor(x,z+sz))) return true;
        if(tx<=tz) x+=sx;
        if(tz<=tx) z+=sz;
        if(!floor(x,z)) return true;
    }
    return false;
}
