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

const activeGates=new Set();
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
    function mesh(){
        const geometry=new THREE.BufferGeometry();
        geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
        geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
        return new THREE.Mesh(geometry,detailMaterial());
    }
    return {tri,quad,mesh,get count(){return vertices.length/3;}};
}

function clearTileDetails(tile){
    activeGates.delete(tile);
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
    addDetail(tile,blades.mesh());
}

function installGate(tile,turn,base){
    tile.leaves=[];
    for(const sign of [-1,1]){
        const panel=facets();
        function band(a,b,low,high,depth,color){
            const point=(u,h)=>turn?[depth,-sign*u,base+h]:[-sign*u,depth,base+h];
            panel.quad(point(a,low),point(b,low),point(b,high),point(a,high),color);
        }
        band(0,.72,0,1.95,0,0x344452);
        for(const side of [-1,1]){
            for(let i=0;i<5;i++)band(.04,.64,.07+i*.37,.41+i*.37,side*.012,0x516474);
            band(.65,.70,.02,1.92,side*.025,0x81f4fd);
            band(.1,.58,.86,.94,side*.025,0xffb940);
        }
        const leaf=panel.mesh();
        leaf.position[turn?'y':'x']=sign*.72;
        tile.leaves.push(leaf);
        addDetail(tile,leaf);
    }
    tile.slideAxis=turn?'y':'x';
    tile.openAmount=0;
    activeGates.add(tile);
}

function animateGates(dt){
    if(!activeGates.size) return;
    const people=Object.values(players);
    for(const tile of activeGates){
        const near=people.some(p=>p.health!==0 &&
            (p.x-tile.position.x)**2+(p.z-tile.position.z)**2<=CELL_SIZE**2);
        tile.openAmount=Math.max(0,Math.min(1,tile.openAmount+(near?1:-1)*dt*3));
        const f=tile.openAmount;
        for(const leaf of tile.leaves){
            leaf.visible=f<1;
            leaf.scale[tile.slideAxis]=1-f*f*(3-2*f);
        }
    }
}

function updateTileWalls(tile,gx,gz,value) {
    const edges=value==='transparent'?[]:exposedEdges(floorTiles,gx,gz);
    const signature=tile.userData.appliedKey+'|'+edges.map(e=>[e.nx,e.nz,e.left,e.right].join(',')).join(';');
    if (tile.userData.wallKey===signature) return;
    tile.userData.wallKey=signature;
    clearTileDetails(tile);
    const gate=value==='t:puerta';
    const style=typeof value==='string' && value.startsWith('t:') ? floorCatalog.get(value.slice(2)) : null;
    if(style?.grass) grassPatch(tile,gx,gz,style.grass);
    if (!edges.length && !gate) return;
    const height=2*(style?.wallHeight ?? .68);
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
        // Pórtico orientado según el pasillo. Comparte geometría y material con los muros.
        const turn=edges.some(e=>e.nz) && !edges.some(e=>e.nx);
        const base=(cornerHeight(gx,gz)+cornerHeight(gx+1,gz+1))/2;
        installGate(tile,turn,base);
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
            beam(side*.88,.12,0,1.95,.16,1);
            beam(side*.73,.03,.12,1.68,.07,2.4);
        }
        beam(0,1,1.95,.18,.18,1.2);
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
function cableEdge(a,b,power){
    const grid=cableGrid,key=(power?'p':'s')+(a<b?a+':'+b:b+':'+a);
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
                const edge=grid.links.get(load.key)?.find(e=>e.power);
                if(edge && !lit.has(edge)) lit.set(edge,edge.a===load.key?edge.b:edge.a);
            }
        }
        if(target && load.boosted){
            const boosters=keys(n=>n.item.boostTarget===target);
            if(boosters.size) sources.push(boosters);
        }
        feed(load,true,sources);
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
            const color=eco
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
    const pool=currentRoomPower(),nodes=[];
    let signature='';
    for(const [id,key] of grid.nodes){
        const item=items[id],loc=item?.location;
        if(loc?.type!=='world') continue;
        const job=stationJobs.get(id);
        const running=!loc.picking && !loc.pausedAt && !job?.pausedAt && (item.renewable ?
            !loc.idle && now>=loc.startAt && now<loc.readyAt : (item.recycler||item.craftStation) && working.has(id));
        const regulating=pool?.regulator===id;
        const boosted=(job||loc).boosted!==false;
        signature+=Number(!!running)+2*!!loc.pausedAt+4*!!loc.switchedOn+8*regulating+16*!!loc.picking+32*boosted+',';
        nodes.push({key,item,running,regulating,boosted});
    }
    const eco=!!pool?.regulator;
    if(grid.eco!==eco){
        grid.eco=eco;
        for(const edge of grid.edges.values()) paintCable(edge,null,now,eco);
    }
    if(grid.signature!==signature){
        grid.signature=signature;
        for(const [edge] of grid.lit) paintCable(edge,null,now,eco);
        grid.lit=cableFlow(grid,nodes);
    }
    for(const [edge,from] of grid.lit) paintCable(edge,from,now,eco);
}

const wiredTiles=new Set();
let cableLayout=null;
function refreshMachineCables(floorChanged=false){
    const nodes=Object.values(items).filter(m=>m.location?.type==='world' && Astra.machine(m));
    const signature=JSON.stringify(nodes.map(m=>[m.id,m.defId,m.ownerId,m.location.x,m.location.z]));
    if(!floorChanged && signature===cableLayout) return;
    cableLayout=signature;
    const pos=m=>[Math.floor(m.location.x/CELL_SIZE),Math.floor(m.location.z/CELL_SIZE)];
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
    route(nodes,true);
    // Incluir también los contactos directos que el árbol de rutas deja fuera.
    for(const m of nodes){
        const a=pos(m),[x,z]=a;
        for(const b of [[x+1,z],[x,z+1]]){
            if(!occupied.has(b.join('_'))) continue;
            branch(a,b,true);
            branch(b,a,true);
        }
    }
    for(const owner of new Set(nodes.filter(m=>m.utility==='switch').map(m=>m.ownerId))){
        route(nodes.filter(m=>m.ownerId===owner),false);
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
            const edge=cableEdge(key,(gx+dx)+'_'+(gz+dz),power);
            function core(draw,width,height){
                const start=wire.count;
                draw(width,height,power?0xfab142:0x28d5d8);
                parts.push({edge,key,start,end:wire.count});
            }
            const offset=power ? .09 : -.09;
            const end=CELL_SIZE/2-offset*(dx+dz);
            function strip(width,height,color){
                function point(dist,side){
                    const x=offset+dx*dist+dz*side,z=offset+dz*dist+dx*side;
                    return [x,-z,terrainHeightAt(tile.position.x+x,tile.position.z+z)+height];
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
                const port=power ? .29 : .48;
                const reach=half+(power ? .62 : .43);
                function loop(width,height,color){
                    function point(along,out){
                        const x=dx*along+sx*out,z=dz*along+sz*out;
                        return [x,-z,terrainHeightAt(tile.position.x+x,tile.position.z+z)+height];
                    }
                    if(!side){
                        // Sin suelo libre, mantener el enlace dentro de las bases.
                        const edge=power ? .78 : .59;
                        wire.quad(point(.34,edge-width),point(.34,edge+width),
                            point(half,edge+width),point(half,edge-width),color);
                        return;
                    }
                    const radius=.16;
                    function path(w){
                        const line=[point(port-w,side*.38),point(port-w,side*half)];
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
                const lift=side ? .03 : .26;
                loop(.071,lift,0x121923);
                core(loop,.03,lift+.009);
                continue;
            }
            strip(.065,.027,0x121923);
            core(strip,.026,.036);
        }
        tile.cable=wire.mesh();
        const colors=tile.cable.geometry?.getAttribute('color');
        if(colors) for(const {edge,...part} of parts) edge.parts.push({...part,colors,rgb:new THREE.Color()});
        tile.add(tile.cable);
        wiredTiles.add(tile);
    }
}
