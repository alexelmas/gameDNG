// Contorno de la loseta en sentido horario. Consultar el mapa completo evita
// levantar paredes en el límite de renderizado al mover al personaje.
function exposedEdges(tiles,x,z) {
    const filled=(a,b)=>!!tiles[a+'_'+b];
    const edges=[];
    for (const [nx,nz] of [[0,-1],[1,0],[0,1],[-1,0]]) {
        if (filled(x+nx,z+nz)) continue;
        const dx=-nz,dz=nx;
        // Unir los extremos a inglete en las esquinas interiores y exteriores.
        function join(sign) {
            const a=x+sign*dx,b=z+sign*dz;
            if (filled(a+nx,b+nz)) return -1;
            return filled(a,b)?0:1;
        }
        edges.push({nx,nz,left:join(-1),right:join(1)});
    }
    return edges;
}

const activeGates=new Set(),animatedTiles=new Set();
let gateLocks={};
function toggleGateAtPointer(){
    if(!activeGates.size) return false;
    const hit=raycaster.intersectObjects([...activeGates],true)[0];
    if(!hit) return false;
    let tile=hit.object;
    while(tile && !activeGates.has(tile)) tile=tile.parent;
    if(!tile) return false;
    const key=tile.gateKey,me=players[myId];
    if(!me || Math.hypot(me.x-tile.position.x,me.z-tile.position.z)>12){
        showToast('Acércate a menos de 12 m para bloquear la puerta.');
        return true;
    }
    const lock=!gateLocks[key];
    if(lock && Object.values(players).some(p=>Math.hypot(p.x-tile.position.x,p.z-tile.position.z)<1.3)){
        showToast('Despeja el paso antes de bloquear la puerta.');
        return true;
    }
    db.ref('world/gateLocks/'+key).set(lock||null).then(()=>showToast(lock?'Puerta bloqueada':'Puerta desbloqueada','info'),
        ()=>showToast('No se pudo guardar el bloqueo.'));
    return true;
}
function lockedFloor(x,z){
    const key=tileKey(Math.floor(x/CELL_SIZE),Math.floor(z/CELL_SIZE));
    return floorTiles[key]==='t:puerta' && gateLocks[key];
}
function installTileEffect(tile,style,gx,gz){
    const vapor=style.name==='Muelle';
    const mesh=new THREE.Mesh(vapor?new THREE.SphereGeometry(.1,6,4):new THREE.PlaneGeometry(.31,.035),
        new THREE.MeshBasicMaterial({color:vapor?0xc5eaf9:style.light,transparent:true,depthWrite:false}));
    tile.fx={mesh,style:style.name,offset:tileRandom(gx,gz)()*8};
    if(!tile.userData.preview) animatedTiles.add(tile);
    addDetail(tile,mesh);
}
// Dos caras perpendiculares de la misma loseta se encuentran por dentro del refugio.
function wallCorners(edges){
    const corners=[];
    for(const {nx} of edges) if(nx){
        for(const {nz} of edges) if(nz) corners.push({x:nx,z:nz});
    }
    return corners;
}

const neonTiles=new Set(),litFloors=new Set();
let neonDirty=false;
// El suelo y las dos caras del muro comparten este material y coordenadas locales.
// Proyectar el halo en las superficies evita que la luz se vea a través del muro.
function cornerShader(tile){
    const lamps=new Float32Array(16);
    const tint=new THREE.Color();
    const material=tile.material,shade=material.onBeforeCompile;
    material.onBeforeCompile=function(shader,renderer){
        shade.call(this,shader,renderer);
        shader.uniforms.cornerLamps={value:lamps};
        shader.uniforms.cornerTint={value:tint};
        shader.vertexShader='varying vec3 cornerPos;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>','#include <begin_vertex>\ncornerPos=position;');
        shader.fragmentShader='varying vec3 cornerPos; uniform vec4 cornerLamps[4]; uniform vec3 cornerTint;\n'+
            shader.fragmentShader.replace('#include <tonemapping_fragment>',`
                if(max(abs(cornerPos.x),abs(cornerPos.y))<=1.001){
                    for(int i=0;i<4;i++){
                        vec4 lamp=cornerLamps[i];
                        if(lamp.w<=0.) continue;
                        vec3 delta=cornerPos-lamp.xyz;
                        float glow=1.-smoothstep(0.,lamp.w,length(delta));
                        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
                        gl_FragColor.rgb+=cornerTint*glow*glow*(.46+.09*(grain-.5));
                    }
                }
                #include <tonemapping_fragment>`);
    };
    material.needsUpdate=true;
    return {lamps,tint};
}

function installCornerLights(tile,edges,gx,gz,height){
    const inset=CELL_SIZE/2-.09;
    for(const {x,z} of wallCorners(edges)){
        const base=cornerHeight(gx+(x+1)/2,gz+(z+1)/2);
        const tube=new THREE.Mesh(new THREE.BoxGeometry(.08,.08,height*.68),
            new THREE.MeshBasicMaterial({transparent:true}));
        tube.position.set(x*inset,-z*inset,base+height*.53);
        tube.raycast=()=>{};
        neonDirty=true;
        addDetail(tile,tube);
        (tile.cornerLights??=[]).push({tube,x,z,gx,gz,base:base+height*.53});
        if(tile.userData.preview) tube.material.color.set(visualSettings.neonColor);
        else neonTiles.add(tile);
    }
}

// Repartir el halo hacia adentro, sin cruzar huecos ni cortar el brillo en una junta.
function linkCornerLights(preview){
    if(!preview) neonDirty=false;
    for(const tile of (preview?.lit || litFloors)) tile.neon.lamps.fill(0);
    (preview?.lit || litFloors).clear();
    const links=new Map();
    for(const source of preview?.corners || neonTiles) for(const light of source.cornerLights){
        const {gx,gz,x,z,base}=light;
        light.receivers=[];
        for(let i=0;i<=1;i++) for(let j=0;j<=1;j++){
            const at=(u,v)=>(preview?.meshes || tileMeshes)[(gx-x*u)+'_'+(gz-z*v)];
            const tile=i||j ? at(i,j) : source;
            if(!tile || (i && j && !at(1,0) && !at(0,1))) continue;
            if(!links.has(tile)) links.set(tile,[]);
            const px=x*(CELL_SIZE*(i+.5)-.09),py=-z*(CELL_SIZE*(j+.5)-.09);
            links.get(tile).push({light,px,py,base,d:px*px+py*py});
        }
    }
    for(const [tile,list] of links){
        const {lamps}=tile.neon??=cornerShader(tile);
        (preview?.lit || litFloors).add(tile);
        list.sort((a,b)=>a.d-b.d).slice(0,4).forEach(({light,px,py,base},i)=>{
            lamps.set([px,py,base,0],4*i);
            light.receivers.push({lamps,index:4*i+3});
        });
    }
}

function animateCornerLights(time,preview){
    if(!preview && neonDirty) linkCornerLights();
    const powered=preview || typeof shelterLightsOn==='undefined' || shelterLightsOn();
    const rgb=!preview && typeof roomRGB!=='undefined' && roomRGB;
    const color=rgb?.wall || visualSettings.neonColor;
    const pulse=rgb?.pulse ? 1+.04*Math.sin(time*.8) : 1;
    for(const tile of (preview?.lit || litFloors)){
        if(tile.neon.color===color) continue;
        tile.neon.color=color;
        tile.neon.tint.set(tile.neon.color);
    }
    for(const tile of preview?.corners || neonTiles){
        const visible=tile.visible;
        for(const light of tile.cornerLights){
            const {tube}=light;
            tube.visible=visible && !!powered && visualSettings.neonRange>0;

            if(light.color!==color){
                light.color=color;
                tube.material.color.copy(tile.neon.tint).lerp(new THREE.Color(0xffffff),.55);
            }
            const radius=tube.visible ? 3.3*visualSettings.neonRange/100*pulse : 0;
            for(const {lamps,index} of light.receivers) lamps[index]=radius;
        }
    }
}

function animateFloorDetails(preview){
    const me=preview?{x:1,z:1}:players[myId];
    if(!me) return;
    const time=performance.now()/1000;
    if(!preview) animateCornerLights(time);
    for(const tile of preview || animatedTiles){
        const {mesh,style,offset}=tile.fx,p=tile.position;
        mesh.visible=tile.visible && Math.hypot(me.x-p.x,me.z-p.z)<10 && (preview || !sight || sight.visible(p));
        if(!mesh.visible) continue;
        const t=(time+offset)%5/5;
        let x=0,y=.68,h=.035,opacity=.65;
        if(style==='Muelle'){
            const f=Math.min(1,t*2.6);
            x=-.52+.12*Math.sin(f*4);y=.06;h=.05+f*.85;
            mesh.scale.set(1+f,1+f,1+3*f);
            opacity=.19*Math.sin(f*Math.PI);
        }else if(style==='Nexo'){
            x=.51*Math.sin(t*6.283);y=.83;opacity*=Math.sin(t*Math.PI);
        }else if(style==='Pulso'){
            opacity=.15+.8*Math.pow(Math.sin(t*Math.PI),8);
        }else{
            const d=t*1.8;
            x=-.61+Math.min(.37,Math.max(0,d-.75));
            y=1-Math.min(.75,d)-Math.max(0,d-1.12);
            mesh.rotation.z=d>.75 && d<1.12?0:Math.PI/2;
            opacity*=Math.sin(t*Math.PI);
        }
        mesh.position.set(x,y,(preview?0:terrainHeightAt(p.x+x,p.z-y))+h);
        mesh.material.opacity=opacity;
    }
}
let tileDetailMaterial;

function detailMaterial(){
    if(!tileDetailMaterial){
        tileDetailMaterial=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
        tileDetailMaterial.onBeforeCompile=sight.shadeFloor;
    }
    return tileDetailMaterial;
}

// Una geometría por acabado, con caras planas y colores por vértice.
function facets(){
    const vertices=[],colors=[];
    const rgb=new THREE.Color();
    function tri(a,b,c,color,tip=color){
        vertices.push(...a,...b,...c);
        rgb.set(color);
        colors.push(rgb.r,rgb.g,rgb.b,rgb.r,rgb.g,rgb.b);
        rgb.set(tip);
        colors.push(rgb.r,rgb.g,rgb.b);
    }
    function quad(a,b,c,d,color){tri(a,b,c,color);tri(a,c,d,color);}
    function mesh(material=detailMaterial()){
        const geometry=new THREE.BufferGeometry();
        geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
        geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
        return new THREE.Mesh(geometry,material);
    }
    return {tri,quad,mesh,get count(){return vertices.length/3;}};
}

function clearTileDetails(tile){
    activeGates.delete(tile);
    animatedTiles.delete(tile);
    neonDirty=true;
    neonTiles.delete(tile);
    tile.neon?.lamps.fill(0);
    for(const {tube} of tile.cornerLights||[]) tube.material.dispose();
    tile.cornerLights=null;
    tile.fx?.mesh.material.dispose();
    tile.gateLight?.material.dispose();
    if(tile.lockIcon){
        tile.remove(tile.lockIcon);
        tile.lockIcon.material.map.dispose();
        tile.lockIcon.material.dispose();
        tile.lockIcon=null;
    }
    tile.fx=tile.gateLight=null;
    for(const child of tile.details||[]){
        tile.remove(child);
        child.geometry.dispose();
    }
    tile.details=[];
    tile.wall=null;
    tile.leaves=null;
}

function addDetail(tile,mesh){
    tile.details.push(mesh);
    tile.add(mesh);
}

function tileRandom(x,z){
    let seed=(Math.imul(x,73856093)^Math.imul(z,19349663)^12345)>>>0;
    return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}

function tileFacets(shape,tile){
    if(!tile.userData.preview) return shape.mesh();
    const material=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
    material.userData.preview=true;
    return shape.mesh(material);
}
function grassPatch(tile,gx,gz,palette){
    const random=tileRandom(gx,gz), blades=facets();
    const half=CELL_SIZE/2;
    const count=3+Math.floor(random()*3);
    for(let i=0;i<count;i++){
        const x=(random()*2-1)*half*.92;
        const z=(random()*2-1)*half*.92;
        const y=terrainHeightAt(tile.position.x+x,tile.position.z+z)-.016;
        const height=.09+random()*.08;
        for(let j=0;j<3;j++){
            const angle=random()*1.4+j*2.094;
            const dx=Math.cos(angle),dz=Math.sin(angle);
            const w=.024+random()*.027, spread=.04+random()*.06;
            const shade=Math.floor(random()*3);
            blades.tri([x-dz*w,-z-dx*w,y],[x+dz*w,-z+dx*w,y],
                [x+dx*spread,-z-dz*spread,y+height*(.65+random()*.55)],palette[shade],palette[shade+1]);
        }
    }
    addDetail(tile,tileFacets(blades,tile));
}

function installGate(tile,turn,base,height){
    tile.leaves=[];
    for(const sign of [-1,1]){
        const panel=facets();
        function band(a,b,low,high,depth,color){
            const point=(u,h)=>turn?[depth,-sign*u,base+h*height/1.95]:[-sign*u,depth,base+h*height/1.95];
            panel.quad(point(a,low),point(b,low),point(b,high),point(a,high),color);
        }
        band(0,.72,0,1.95,0,0x344452);
        for(const side of [-1,1]){
            for(let i=0;i<5;i++)band(.04,.64,.07+i*.37,.41+i*.37,side*.012,0x516474);
            band(.65,.70,.02,1.92,side*.025,0x81f4fd);
            band(.1,.58,.86,.94,side*.025,0xffb940);
        }
        const leaf=tileFacets(panel,tile);
        leaf.position[turn?'y':'x']=sign*.72;
        tile.leaves.push(leaf);
        addDetail(tile,leaf);
    }
    tile.slideAxis=turn?'y':'x';
    tile.openAmount=0;
    // Botonera sobre la cara del montante que mira a la cámara.
    tile.gateLight=new THREE.Mesh(new THREE.BoxGeometry(.17,.055,.24),new THREE.MeshBasicMaterial({color:0x289aff}));
    tile.gateLight.position.set(turn ? .22 : .86,turn ? -.86 : -.22,base+height*.62);
    tile.gateLight.rotation.z=turn?Math.PI/2:0;
    addDetail(tile,tile.gateLight);
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=96;
    const icon=tile.lockIcon=new THREE.Sprite(new THREE.SpriteMaterial({
        map:new THREE.CanvasTexture(canvas),depthWrite:false,transparent:true
    }));
    icon.position.z=base+2.7;
    tile.add(icon);
    if(!tile.userData.preview) activeGates.add(tile);
}

// Cruzar una vez por apertura, aunque el tirador ya tenga al jugador a tiro.
function npcGateExit(enemy,target){
    for(const tile of activeGates){
        if(!tile.opening || tile.openAmount<.85 || gateLocks[tile.gateKey]) continue;
        const center=tile.position;
        if(Math.hypot(target.x-center.x,target.z-center.z)>CELL_SIZE ||
           Math.hypot(enemy.x-center.x,enemy.z-center.z)>CELL_SIZE*2.5) continue;
        const axis=tile.slideAxis==='x'?'z':'x';
        const crossing=tile.crossing??=new Map();
        let side=crossing.get(enemy.id);
        if(side===0) continue;
        if(!side){
            side=Math.sign(enemy[axis]-center[axis]);
            if(!side || (target[axis]-center[axis])*side>CELL_SIZE*.35) continue;
            crossing.set(enemy.id,side);
        }
        if((enemy[axis]-center[axis])*side<=-CELL_SIZE*.55){
            crossing.set(enemy.id,0);
            continue;
        }
        const goal={x:center.x,z:center.z};
        goal[axis]-=side*CELL_SIZE;
        if(hasFloorAt(goal.x,goal.z) && !npcLineBlocked(enemy,goal,.9)) return goal;
    }
}

function animateGates(dt){
    if(!activeGates.size) return;
    const people=Object.values(players);
    for(const tile of activeGates){
        const near=!gateLocks[tile.gateKey] && people.some(p=>p.health!==0 &&
            (p.x-tile.position.x)**2+(p.z-tile.position.z)**2<=CELL_SIZE**2);
        if(near!==!!tile.opening){
            tile.opening=near;
            if(!near) tile.crossing?.clear();
            globalThis.gameAudio?.play(near?'gateOpen':'gateClose',tile.position.x,tile.position.z);
        }
        tile.openAmount=Math.max(0,Math.min(1,tile.openAmount+(near?1:-1)*dt*3));
        const f=tile.openAmount;
        const locked=!!gateLocks[tile.gateKey];
        tile.gateLight?.material.color.setHex(locked?0xff293c:f>=.85?0x27ff81:0x289aff);
        const icon=tile.lockIcon;
        if(icon){
            const now=performance.now();
            if(icon.locked!==locked){
                icon.locked=locked;
                icon.changed=now;
                const ctx=icon.material.map.image.getContext('2d');
                ctx.clearRect(0,0,96,96);
                ctx.fillStyle='#101a28';ctx.beginPath();ctx.arc(48,48,45,0,Math.PI*2);ctx.fill();
                ctx.strokeStyle=ctx.fillStyle=locked?'#ff5965':'#50ffae';
                ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(32,48);ctx.lineTo(32,34);
                ctx.arc(48,34,16,Math.PI,Math.PI*2);if(locked)ctx.lineTo(64,48);ctx.stroke();
                ctx.fillRect(23,44,50,34);ctx.fillStyle='#101a28';ctx.fillRect(44,53,8,15);
                icon.material.map.needsUpdate=true;
            }
            const t=(now-icon.changed)/1000;
            icon.visible=locked || f>0 || t<1.2;
            icon.scale.setScalar(.69+.16*Math.sin(Math.min(1,t*2)*Math.PI));
            icon.position.z=tile.gateLight.position.z+.64+.045*Math.sin(now*.003);
        }
        for(const leaf of tile.leaves){
            leaf.visible=f<1;
            leaf.scale[tile.slideAxis]=1-f*f*(3-2*f);
        }
    }
}

function updateTileWalls(tile,gx,gz,value,tiles=floorTiles,opening=globalThis.Expedition?.opening){
    const edges=exposedEdges(tiles,gx,gz).filter(e=>!opening?.(gx,gz,e.nx,e.nz));
    const gate=value==='t:puerta';
    const signature=tile.userData.appliedKey+'|'+edges.map(e=>[e.nx,e.nz,e.left,e.right].join(',')).join(';');
    if (tile.userData.wallKey===signature) return;
    tile.userData.wallKey=signature;
    clearTileDetails(tile);
    const style=typeof value==='string' && value.startsWith('t:') ? floorCatalog.get(value.slice(2)) : null;
    if(['Nexo','Muelle','Pulso','Circuito'].includes(style?.name)) installTileEffect(tile,style,gx,gz);
    if(style?.grass) grassPatch(tile,gx,gz,style.grass);
    if (!edges.length && !gate) return;
    const height=1.28; // Misma coronación para todos los acabados y puertas.
    if(value==='transparent'){
        installCornerLights(tile,edges,gx,gz,height);
        return;
    }
    const half=CELL_SIZE/2, depth=.38;
    const positions=[],colors=[],uv=[],indices=[];
    function face(a,b,c,d,shade) {
        const start=positions.length/3;
        positions.push(...a,...b,...c,...d);
        uv.push(0,0,1,0,1,1,0,1);
        for (let i=0;i<4;i++) colors.push(shade,shade,shade);
        indices.push(start,start+1,start+2,start,start+2,start+3);
    }
    for (const {nx,nz,left,right} of edges) {
        const dx=-nz,dz=nx;
        const a=cornerHeight(gx+(1+nx-dx)/2,gz+(1+nz-dz)/2);
        const b=cornerHeight(gx+(1+nx+dx)/2,gz+(1+nz+dz)/2);
        function section(y,width) {
            function point(sign,out) {
                const along=sign*(half+out*(sign<0?left:right));
                // El plano del suelo está girado -90° en X.
                return [nx*(half+out)+dx*along,-nz*(half+out)-dz*along,(sign<0?a:b)+y];
            }
            return [point(-1,0),point(1,0),point(1,width),point(-1,width)];
        }
        function sides(bottom,top,shade) {
            for (let i=0;i<4;i++) {
                const next=(i+1)%4;
                face(bottom[i],bottom[next],top[next],top[i],shade);
            }
        }
        const base=section(-.08,depth);
        const body=section(height-.1,depth);
        const cap=section(height,depth);
        sides(base,body,.84);
        sides(body,cap,style?.light?1.55:1.12);
        face(...cap,1);
    }
    if(gate){
        // Los montantes comparten altura y acabado con el muro.
        const turn=edges.some(e=>e.nz) && !edges.some(e=>e.nx);
        const base=(cornerHeight(gx,gz)+cornerHeight(gx+1,gz+1))/2;
        tile.gateKey=gx+'_'+gz;
        installGate(tile,turn,base,height);
        function beam(x,w,z,h,depth,shade){
            const ring=y=>[[-w,-depth],[w,-depth],[w,depth],[-w,depth]].map(([u,v])=>
                turn?[v,x+u,base+y]:[x+u,v,base+y]);
            const lo=ring(z),hi=ring(z+h);
            for(let i=0;i<4;i++){
                const n=(i+1)%4;
                face(lo[i],lo[n],hi[n],hi[i],shade);
            }
            face(...hi,shade);
        }
        for(const side of [-1,1]){
            beam(side*.88,.12,0,height,.16,1);
            beam(side*.73,.03,.08,height-.16,.07,2.4);
        }
        beam(.86,.126,height*.62-.16,.32,.2,.38);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    tile.wall=new THREE.Mesh(geometry,tile.material);
    tile.wall.receiveShadow=true;
    addDetail(tile,tile.wall);
    if(height>0 && edges.length>1) installCornerLights(tile,edges,gx,gz,height);
}


// Un árbol por superficie conectada. Sin batería, la primera máquina hace de origen visual.
function cablePaths(tiles,sources,targets){
    const parent=new Map(),used=new Set(),segments=[];
    for(const start of [...sources,...targets]){
        const key=start.join('_');
        if(!tiles[key] || parent.has(key)) continue;
        const queue=[start];
        parent.set(key,null);
        for(let i=0;i<queue.length;i++){
            const [x,z]=queue[i];
            for(const [a,b] of [[x+1,z],[x-1,z],[x,z+1],[x,z-1]]){
                const neighbor=a+'_'+b;
                if(!tiles[neighbor] || parent.has(neighbor)) continue;
                parent.set(neighbor,queue[i]);
                queue.push([a,b]);
            }
        }
    }
    for(let point of [...sources,...targets]){
        while(point){
            const key=point.join('_'),next=parent.get(key);
            if(!next || used.has(key)) break;
            used.add(key);
            segments.push([point,next]);
            point=next;
        }
    }
    return segments;
}

// Cada tramo comparte un sentido de circulación entre las dos medias losetas.
const cableGrid={nodes:[],edges:new Map(),links:new Map(),signature:null,frame:0,lit:[]};
function cableEdge(a,b,power,grid=cableGrid){
    const key=(power==='relay'?'r':power?'p':'s')+(a<b?a+':'+b:b+':'+a);
    if(!grid.edges.has(key)){
        const edge={a,b,power,parts:[]};
        grid.edges.set(key,edge);
        for(const k of [a,b]){
            if(!grid.links.has(k)) grid.links.set(k,[]);
            grid.links.get(k).push(edge);
        }
    }
    return grid.edges.get(key);
}

function cableFlow(grid,nodes){
    const lit=new Map();
    // Desde cada consumidor, buscar por los cables reales, sin saltar huecos.
    function feed(load,power,tests){
        if(!tests.length) return;
        const queue=[load.key],back=new Map([[load.key,null]]);
        for(let i=0;i<queue.length && tests.length;i++){
            const k=queue[i];
            for(let j=tests.length-1;j>=0;j--){
                if(!tests[j].has(k)) continue;
                tests.splice(j,1);
                for(let from=k;from!==load.key;){
                    const {edge,to}=back.get(from);
                    if(!lit.has(edge)) lit.set(edge,from);
                    from=to;
                }
            }
            for(const edge of grid.links.get(k)||[]){
                if(edge.power!==power) continue;
                const next=edge.a===k?edge.b:edge.a;
                if(back.has(next)) continue;
                back.set(next,{edge,to:k});
                queue.push(next);
            }
        }
    }
    for(const load of nodes){
        if(!load.running) continue;
        const peers=nodes.filter(n=>n!==load && n.item.ownerId===load.item.ownerId && !n.item.location.picking);
        const keys=fn=>new Set(peers.filter(fn).map(n=>n.key));
        const target=load.item.craftStation?'print':load.item.collectInto;
        const sources=[keys(n=>n.item.battery && !n.item.location.pausedAt),
            keys(n=>n.regulating)].filter(s=>s.size);
        // Cuando la sala alimenta directamente, sólo marcar el tramo de entrada.
        if(!sources.length){
            const controls=keys(n=>n.item.utility==='regulator');
            if(controls.size) sources.push(controls);
            else if(!target || !load.boosted || !peers.some(n=>n.item.boostTarget===target)){
                const edge=grid.links.get(load.key)?.find(e=>e.power===true);
                if(edge && !lit.has(edge)) lit.set(edge,edge.a===load.key?edge.b:edge.a);
            }
        }
        if(target && load.boosted){
            const partner=load.partner;
            const boosters=keys(n=>n.item.boostTarget===target && (partner===undefined || partner===n.item.id));
            if(boosters.size) sources.push(boosters);
        }
        feed(load,true,sources);
        if(load.item.renewable){
            const relays=keys(n=>n.item.utility==='relay' && n.item.location.links?.includes(load.item.id));
            if(relays.size) feed(load,'relay',[relays]);
        }
        const switches=keys(n=>n.item.utility==='switch' && n.item.location.switchedOn);
        if(switches.size) feed(load,false,[switches]);
    }
    return lit;
}

function paintCable(edge,from,now,eco){
    for(const part of edge.parts){
        const {colors,start,end,key}=part;
        for(let i=start;i<end;i+=6){
            const t=(i-start+3)/(end-start)/2;
            const distance=key===from?t:1-t;
            const pulse=from && (now/900-distance+1)%1<.24;
            const color=edge.power==='relay'
                ? (pulse?0xffede0:from?0xff8365:0xc95a45)
                : eco
                ? (pulse ? 0xf0fdff : from ? 0x68eaff : 0x459ecb)
                : (from ? (pulse?0xcaffdf:0x15f589) : (edge.power?0xfab142:0x28d5d8));
            const rgb=part.rgb.set(color);
            for(let v=i;v<i+6;v++) colors.setXYZ(v,rgb.r,rgb.g,rgb.b);
        }
        colors.needsUpdate=true;
    }
}
function updateCableFlow(working,now){
    const grid=cableGrid;
    if(!grid.edges.size || now<grid.frame) return;
    grid.frame=now+80;
    grid.states ??= new Map(grid.nodes.map(([id,key])=>[id,{key}]));
    const pool=currentRoomPower();
    let signature='';
    for(const [id,key] of grid.nodes){
        const item=items[id],loc=item?.location;
        if(loc?.type!=='world'){grid.states.get(id).item=null;signature+='-,';continue;}
        const job=stationJobs.get(id);
        const running=!loc.picking && !loc.pausedAt && !job?.pausedAt && (item.renewable ?
            !loc.idle && now>=loc.startAt && now<loc.readyAt : (item.recycler||item.craftStation) && working.has(id));
        const regulating=pool?.regulator===id;
        const boosted=(job||loc).boosted!==false;
        signature+=Number(!!running)+2*!!loc.pausedAt+4*!!loc.switchedOn+8*regulating+16*!!loc.picking+32*boosted+',';
        const node=grid.states.get(id);
        node.item=item;
        node.running=running;
        node.regulating=regulating;
        node.boosted=boosted;
    }
    const eco=!!pool?.regulator && !pool.sport;
    if(grid.eco!==eco){
        grid.eco=eco;
        for(const edge of grid.edges.values()) paintCable(edge,null,now,eco);
    }
    if(grid.signature!==signature){
        grid.signature=signature;
        for(const [edge] of grid.lit) paintCable(edge,null,now,eco);
        const nodes=Array.from(grid.states.values()).filter(n=>n.item);
        if(typeof Astra!=='undefined' && Astra.boostPairs){
            const pairs=Astra.boostPairs(nodes.map(n=>n.item));
            for(const n of nodes) n.partner=n.running ? pairs.get(n.item.id)?.id||null : undefined;
        }
        grid.lit=cableFlow(grid,nodes);
    }
    for(const [edge,from] of grid.lit) paintCable(edge,from,now,eco);
}

const wiredTiles=new Set();
let cableMaterial;
let cableLayout=null;
function refreshMachineCables(floorChanged=false){
    buildMachineCables(items,floorTiles,tileMeshes,cableGrid,wiredTiles,floorChanged);
}

function buildMachineCables(items,floorTiles,tileMeshes,cableGrid,wiredTiles,floorChanged,preview){
    const nodes=Object.values(items).filter(m=>m.location?.type==='world' && Astra.machine(m));
    const network=nodes.filter(m=>m.utility!=='relay');
    const signature=JSON.stringify(nodes.map(m=>[m.id,m.defId,m.ownerId,m.location.x,m.location.z,m.boostTarget,m.collectInto,m.craftStation,m.location.links,m.location.tier,m.location.picking]));
    if(!floorChanged && signature===cableLayout) return;
    if(!preview) cableLayout=signature;
    const pos=m=>[Math.floor(m.location.x/CELL_SIZE),Math.floor(m.location.z/CELL_SIZE)];
    cableGrid.states=null;
    cableGrid.nodes=nodes.map(m=>[m.id,pos(m).join('_')]);
    cableGrid.edges.clear();
    cableGrid.links.clear();
    cableGrid.signature=null;
    cableGrid.eco=false;
    cableGrid.frame=0;
    cableGrid.lit=[];
    const occupied=new Set(nodes.map(m=>pos(m).join('_')));
    const paths=new Map();
    function branch(point,to,power){
        const key=point.join('_');
        if(!tileMeshes[key]) return;
        if(!paths.has(key)) paths.set(key,[]);
        const legs=paths.get(key),dx=to[0]-point[0],dz=to[1]-point[1];
        if(legs.some(([x,z,p])=>x===dx && z===dz && power===p)) return;
        legs.push([dx,dz,power,occupied.has(key) && occupied.has(to.join('_'))]);
    }
    function route(machines,power){
        if(machines.length<2) return;
        const source=m=>power?m.battery:m.utility==='switch';
        const sources=machines.filter(source).map(pos);
        if(!power && !sources.length) return;
        const targets=machines.filter(m=>!source(m)).map(pos);
        for(const [a,b] of cablePaths(floorTiles,sources,targets)){
            branch(a,b,power);branch(b,a,power);
        }
    }
    // La red visual no cambia la propiedad, el suministro ni el alcance del interruptor.
    route(network,true);
    for(const relay of nodes){
        if(relay.utility!=='relay' || relay.location.picking) continue;
        const collectors=Astra.linkedCollectors(relay,items);
        for(const [a,b] of cablePaths(floorTiles,[pos(relay)],collectors.map(pos))){
            branch(a,b,'relay');branch(b,a,'relay');
        }
    }
    // Incluir también los contactos directos que el árbol de rutas deja fuera.
    const powered=new Set(network.map(m=>pos(m).join('_')));
    for(const m of network){
        const a=pos(m),[x,z]=a;
        for(const b of [[x+1,z],[x,z+1]]){
            if(!powered.has(b.join('_'))) continue;
            branch(a,b,true);
            branch(b,a,true);
        }
    }
    for(const owner of new Set(nodes.filter(m=>m.utility==='switch').map(m=>m.ownerId))){
        route(network.filter(m=>m.ownerId===owner),false);
    }
    for(const tile of wiredTiles){
        if(tile.cable){
            tile.remove(tile.cable);
            tile.cable.geometry.dispose();
            tile.cable=null;
        }
    }
    wiredTiles.clear();
    for(const [key,legs] of paths){
        const tile=tileMeshes[key],wire=facets(),parts=[];
        const [gx,gz]=key.split("_").map(Number);
        for(const [dx,dz,power,adjacent] of legs){
            const relay=power==='relay';
            const edge=cableEdge(key,(gx+dx)+'_'+(gz+dz),power,cableGrid);
            function core(draw,width,height){
                const start=wire.count;
                draw(width,height,relay?0xc95a45:power?0xfab142:0x28d5d8);
                parts.push({edge,key,start,end:wire.count});
            }
            const offset=relay ? .27 : power ? .09 : -.09;
            const end=CELL_SIZE/2-offset*(dx+dz);
            const branches=legs.filter(leg=>leg[2]===power && !leg[3]);
            const bend=branches.length===2 && branches.find(([x,z])=>dx*x+dz*z===0);
            function strip(width,height,color){
                if(bend){
                    // Cada tramo recorre media curva hasta la bisectriz de la esquina.
                    const [bx,bz]=bend,r=.34;
                    function vertex(a,b){
                        const x=offset+dx*a+bx*b,z=offset+dz*a+bz*b;
                        return [x,-z,(preview?0:terrainHeightAt(tile.position.x+x,tile.position.z+z))+height];
                    }
                    const arc=(angle,w)=>vertex(r-(r-w)*Math.sin(angle),r-(r-w)*Math.cos(angle));
                    let left=vertex(end,-width),right=vertex(end,width);
                    for(let i=0;i<=4;i++){
                        const angle=i*Math.PI/16,a=arc(angle,-width),b=arc(angle,width);
                        wire.quad(left,right,b,a,color);
                        left=a;right=b;
                    }
                    return;
                }
                function point(dist,side){
                    const x=offset+dx*dist+dz*side,z=offset+dz*dist+dx*side;
                    return [x,-z,(preview?0:terrainHeightAt(tile.position.x+x,tile.position.z+z))+height];
                }
                for(let i=0;i<4;i++){
                    const a=i?end*i/4:-width,b=end*(i+1)/4;
                    wire.quad(point(a,-width),point(a,width),point(b,width),point(b,-width),color);
                }
            }
            if(adjacent){
                // Cada máquina dibuja media U. Las dos mitades eligen el mismo lado,
                // priorizando el suelo hacia la cámara (+Z para filas, +X para columnas).
                const sx=Math.abs(dz),sz=Math.abs(dx),half=CELL_SIZE/2;
                const side=[1,-1].find(sign=>[0,1].every(step=>{
                    const k=(gx+dx*step+sx*sign)+'_'+(gz+dz*step+sz*sign);
                    return floorTiles[k] && floorTiles[k]!=='t:puerta' && !occupied.has(k);
                }));
                // Los tres puertos deben quedar dentro de la base del recolector.
                const port=relay ? .39 : power ? .09 : .24;
                const reach=half+(relay ? .24 : power ? .62 : .43);
                function loop(width,height,color){
                    function point(along,out){
                        const x=dx*along+sx*out,z=dz*along+sz*out;
                        return [x,-z,(preview?0:terrainHeightAt(tile.position.x+x,tile.position.z+z))+height];
                    }
                    if(!side){
                        // Sin suelo libre, mantener el enlace dentro de las bases.
                        const edge=relay ? .06 : power ? .38 : .22;
                        wire.quad(point(.06,edge-width),point(.06,edge+width),
                            point(half,edge+width),point(half,edge-width),color);
                        return;
                    }
                    const radius=.16;
                    function path(w){
                        const line=[point(port-w,side*.12),point(port-w,side*half)];
                        for(let i=0;i<=4;i++){
                            const angle=i*Math.PI/8;
                            line.push(point(port+radius-(radius+w)*Math.cos(angle),
                                side*(reach-radius+(radius+w)*Math.sin(angle))));
                        }
                        line.push(point(half,side*(reach+w)));
                        return line;
                    }
                    const a=path(-width),b=path(width);
                    for(let i=1;i<a.length;i++) wire.quad(a[i-1],b[i-1],b[i],a[i],color);
                }
                const lift=side ? .03 : .045;
                loop(.047,lift,0x252932);
                core(loop,.021,lift+.009);
                continue;
            }
            strip(.043,.027,0x252932);
            core(strip,.019,.036);
        }
        tile.cable=wire.mesh(preview || cableMaterial);
        if(!preview){
            // El cable refleja la luz de la sala. Los colores solo indican el flujo.
            tile.cable.geometry.computeVertexNormals();
            if(!cableMaterial){
                cableMaterial=new THREE.MeshLambertMaterial({
                    vertexColors:true,side:THREE.DoubleSide,transparent:true,opacity:.48,color:0xaaaaaa
                });
                cableMaterial.onBeforeCompile=sight.shadeFloor;
            }
            tile.cable.material=cableMaterial;
        }
        const colors=tile.cable.geometry?.getAttribute('color');
        if(colors) for(const {edge,...part} of parts) edge.parts.push({...part,colors,rgb:new THREE.Color()});
        tile.add(tile.cable);
        wiredTiles.add(tile);
    }
}
