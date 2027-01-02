// Rellenar desde los bordes evita decorar patios cerrados y huecos interiores.
function exteriorCells(tiles,left,top,size){
    const mask=new Uint8Array(size*size),queue=new Int32Array(mask.length);
    let end=0;
    function visit(i){
        if(mask[i]) return;
        if(tiles[(left+i%size)+'_'+(top+Math.floor(i/size))]) mask[i]=2;
        else {mask[i]=1;queue[end++]=i;}
    }
    for(let i=0;i<size;i++){
        visit(i);visit(mask.length-1-i);visit(i*size);visit(i*size+size-1);
    }
    for(let j=0;j<end;j++){
        const i=queue[j];
        if(i%size) visit(i-1);
        if(i%size<size-1) visit(i+1);
        if(i>=size) visit(i-size);
        if(i<mask.length-size) visit(i+size);
    }
    return mask;
}

// Un solo lote estático para arena, rocas y vegetación. Sin colisiones ni objetos de inventario.
let desertCache;
// Distancia horizontal hasta el borde de la loseta más cercana, en metros.
// Se calcula al construir la malla, también para las piedras y las plantas.
function wallDistance(x,z,solid){
    const u=x/CELL_SIZE,v=z/CELL_SIZE,gx=Math.floor(u),gz=Math.floor(v);
    let best=9;
    for(let j=gz-3;j<=gz+3;j++){
        const dz=Math.max(j-v,0,v-j-1);
        if(dz*dz>=best) continue;
        for(let i=gx-3;i<=gx+3;i++){
            const dx=Math.max(i-u,0,u-i-1),d=dx*dx+dz*dz;
            if(d>=best) continue;
            if(solid(i,j)) best=d;
        }
    }
    return Math.sqrt(best)*CELL_SIZE;
}
function setWallDistances(geometry,tiles,left,top,size){
    const pos=geometry.attributes?.position;
    if(!pos) return;
    const width=size+6,mask=new Uint8Array(width*width);
    const nearby=new Uint8Array(mask.length);
    for(let j=0;j<width;j++) for(let i=0;i<width;i++){
        const tile=tiles[(left+i-3)+'_'+(top+j-3)];
        if(!tile || tile==='transparent') continue;
        mask[j*width+i]=1;
        // Solo estas celdas pueden encontrar una pared en la búsqueda de 7 × 7.
        const start=Math.max(0,i-3),end=Math.min(width,i+4);
        for(let row=Math.max(0,j-3);row<=Math.min(width-1,j+3);row++){
            nearby.fill(1,row*width+start,row*width+end);
        }
    }
    const solid=(i,j)=>mask[(j-top+3)*width+i-left+3];
    const values=new Float32Array(pos.count);
    for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),z=pos.getZ(i);
        const u=x/CELL_SIZE-left,v=z/CELL_SIZE-top;
        const border=Math.min(u,v,size-u,size-v);
        const cell=(Math.floor(v)+3)*width+Math.floor(u)+3;
        values[i]=border<=0 || !nearby[cell]?6:Math.max(wallDistance(x,z,solid),6-border*CELL_SIZE);
    }
    geometry.setAttribute('wallDistance',new THREE.BufferAttribute(values,1));
}
function desertMaterial(){
    const mat=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
    if(!THREE.DataTexture) return mat;
    const data=new Uint8Array(128*128*4);
    for(let i=0;i<data.length;i+=4){
        data[i]=Math.random()*255;
        data[i+1]=Math.random()*255;
        data[i+3]=255;
    }
    const grain=new THREE.DataTexture(data,128,128,THREE.RGBAFormat);
    grain.wrapS=grain.wrapT=THREE.RepeatWrapping;
    grain.magFilter=grain.minFilter=THREE.LinearFilter;
    grain.needsUpdate=true;
    const wind={value:new Float32Array(2)},exposure={value:0};
    mat.userData.sand={wind,exposure,grain,last:0,angle:-.24,target:-.24,turnAt:0};
    mat.onBeforeCompile=shader=>{
        shader.uniforms.exposure=exposure;
        shader.vertexShader='attribute float wallDistance; varying float edgeDistance; varying vec2 sandXZ;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>',`#include <begin_vertex>
            edgeDistance=wallDistance;
            sandXZ=position.xz;`);
        shader.uniforms.grain={value:grain};
        shader.fragmentShader='varying float edgeDistance; varying vec2 sandXZ; uniform float exposure; uniform sampler2D grain;\n'+shader.fragmentShader.replace(
            '#include <color_fragment>',`#include <color_fragment>
            float lightFalloff=1.-smoothstep(.15,5.5,edgeDistance);
            float sandLight=mix(.48*lightFalloff,1.,exposure);
            vec2 uvSand=sandXZ*.24;
            float dust=texture2D(grain,uvSand).r;
            float gust=texture2D(grain,uvSand*vec2(.28,.78)).g;
            diffuseColor.rgb*=mix(.71+.32*dust+.18*gust,1.,exposure);
            diffuseColor.rgb+=vec3(.135,.085,.043)*(1.-exposure)*max(0.,dust+gust-1.33)*step(.01,diffuseColor.r);
            diffuseColor.rgb*=sandLight;`);
    };
    return mat;
}
// La arena pasa delante de toda la escena, sin depender de la profundidad ni de las normales.
function advanceWind(state,now,dt){
    if(now>=state.turnAt){
        state.target=state.angle+(Math.random()<.5?-1:1)*(.6+Math.random()*2);
        state.turnAt=now+6000+Math.random()*9000;
    }
    state.angle+=(state.target-state.angle)*(1-Math.exp(-dt/1600));
    state.wind.value[0]+=Math.cos(state.angle)*dt/1800;
    state.wind.value[1]+=Math.sin(state.angle)*dt/1800;
}

function stormLayer({grain,wind,exposure}){
    const material=new THREE.ShaderMaterial({
        transparent:true,depthTest:false,depthWrite:false,
        uniforms:{grain:{value:grain},wind,exposure},
        vertexShader:'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
        fragmentShader:`
            uniform sampler2D grain;
            uniform vec2 wind;
            uniform float exposure;
            void main(){
                vec2 p=gl_FragCoord.xy/192.;
                float dust=texture2D(grain,p-wind).r;
                float gust=texture2D(grain,(p-wind*.65)*vec2(.28,.78)).g;
                float haze=.055+.13*gust+.25*max(0.,dust+gust-1.15);
                gl_FragColor=vec4(mix(vec3(.22,.12,.09),vec3(.98,.73,.46),dust),haze*exposure);
            }`
    });
    const layer=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
    layer.frustumCulled=false;
    // Three ordena primero por grupo, incluso para objetos transparentes.
    const overlay=new THREE.Group();
    overlay.renderOrder=100000;
    overlay.add(layer);
    return overlay;
}

// Probar el recorrido entero para que un paso largo no atraviese la roca.
function desertRockBlocks(from,x,z,radius=.35){
    const dx=x-from.x,dz=z-from.z,length2=dx*dx+dz*dz;
    function intersects(center,size){
        const u=from.x-center.x,v=from.z-center.z;
        const dot=u*dx+v*dz;
        if(dot>=0) return false; // Permitir salir si el jugador ya estaba dentro.
        const t=Math.min(1,-dot/length2);
        return (u+t*dx)**2+(v+t*dz)**2<(size+radius)**2;
    }
    if(desertCache?.rocks.some(rock=>intersects(rock,rock.radius))) return true;
    return globalThis.Expedition?.chestBlocks?.(intersects) || false;
}

function refreshDesert(scene,me,tiles,heights,preview){
    if(!me) return;
    const cx=Math.floor(me.x/CELL_SIZE),cz=Math.floor(me.z/CELL_SIZE),old=preview?preview.cache:desertCache;
    const away=preview?preview.outside:!!globalThis.Expedition?.exterior;
    const aspect=typeof camera==='undefined'?2:camera?.aspect||2;
    const size=away?30:Math.min(80,Math.max(44,2*Math.ceil(15+aspect*7))),margin=away?3:6;
    if(old && old.size===size && old.scene===scene && old.tiles===tiles && old.heights===heights &&
       Math.abs(cx-old.cx)<margin && Math.abs(cz-old.cz)<margin) return;
    const left=cx-size/2,top=cz-size/2,stride=size+1;
    const outside=exteriorCells(tiles,left,top,size);
    const points=new Array(stride*stride),shades=new Uint32Array(points.length);
    const sand=facets(),rocks=[];
    // Una depresión con borde elevado por sector, estable al desplazar la cámara.
    function crater(x,z){
        const u=Math.floor(x/12),v=Math.floor(z/12),rand=tileRandom(u+281,v-611);
        if(rand()<.38) return 0;
        const r=Math.hypot(x-u*12-4-4*rand(),z-v*12-4-4*rand())/(2.2+rand()*1.6);
        return r>=1?0:r<.72?-.68+.94*(r/.72)**2:.26*(1-r)/.28;
    }
    for(let j=0;j<=size;j++) for(let i=0;i<=size;i++){
        const x=left+i,z=top+j,k=j*stride+i;
        const random=tileRandom(x,z);
        const edge=tiles[x+'_'+z] || tiles[(x-1)+'_'+z] || tiles[x+'_'+(z-1)] || tiles[(x-1)+'_'+(z-1)];
        const wave=Math.sin(x*.38+z*.65)+.6*Math.sin(x*.82-z*.27);
        const y=edge?(preview?0:cornerHeight(x,z))-.06:-.18+.095*wave+random()*.08+crater(x,z);
        points[k]=[x*CELL_SIZE,y,z*CELL_SIZE];
        const shade=Math.round((wave+random()-.55)*6);
        shades[k]=0x743f2e+shade*0x020101;
    }
    function stone(x,y,z,r,random){
        const h=r*(.48+random()*.68),tip=[x+r*.15,y+h,z-r*.14];
        const ring=[];
        for(let i=0;i<5;i++){
            const a=i*1.256637,radius=r*(.76+random()*.24);
            ring.push([x+Math.cos(a)*radius,y-.08,z+Math.sin(a)*radius]);
        }
        // Consumir la misma secuencia aleatoria antes de omitir una roca del recorrido.
        if(preview?.clearance && preview.clearance(x,z)<r) return;
        if(away && r>.5) rocks.push({x,z,radius:r*.72});
        for(let i=0;i<5;i++) sand.tri(ring[i],ring[(i+1)%5],tip,
            [0x462a25,0x392122,0x794536,0x995c42,0x60352b][i],0xab7154);
    }
    function scrub(x,y,z,random){
        const base=[x,y-.09,z],height=.28+random()*.46;
        for(let i=0;i<7;i++){
            const a=i*2.4,dx=Math.cos(a),dz=Math.sin(a),r=.09+random()*.29;
            const elbow=[x+dx*r*.4,y+height*.35,z+dz*r*.4];
            const tip=[x+r*dx,y+height*(.5+random()*.55),z+r*dz];
            const b=[elbow[0]-dz*.04,elbow[1],elbow[2]+dx*.04];
            sand.tri(base,elbow,b,0x452b22,0xab7750);
            sand.tri(elbow,b,tip,0x946340,0xe1ae6b);
        }
    }
    // Cada franja pertenece a una celda exterior. La luz viene de -X, +Z.
    function fringe(a,b,center,lit,rand){
        const shade=lit?0x563124:0x301e1c;
        sand.tri(a,b,center,shade,0x804935);
        const dx=b[0]-a[0],dz=b[2]-a[2];
        function point(t,inset,h){
            const w=inset/CELL_SIZE;
            return [a[0]+dx*t+dz*w,a[1]+(b[1]-a[1])*t+2*w*(center[1]-(a[1]+b[1])/2)+h,
                a[2]+dz*t-dx*w];
        }
        const t=.31+.38*rand(),w=.14+.16*rand();
        const peak=point(t,.43,.13+.23*rand());
        const l=point(t-w,.04,0),r=point(t+w,.04,0),toe=point(t,.72+rand()*.19,0);
        sand.tri(l,r,peak,0x80432e,0xb27149);
        sand.tri(l,peak,toe,0x914f36,shade);
        sand.tri(r,peak,toe,0x663624,shade);
        if(rand()<.54) scrub(...point(t,.48,.12),rand);
        if(rand()<.62){
            const fork=point(.48,.42,.05);
            sand.tri(point(.2,.51,.04),fork,point(.49,.46,.06),0x38241c,0xaa774b);
            sand.tri(fork,point(.49,.46,.06),point(.74,.59,.09),0x583420,0xc19062);
            sand.tri(fork,point(.52,.43,.05),point(.64,.46,.15),0x67412a,0xb77a49);
        }
    }
    for(let n=0;n<outside.length;n++){
        if(outside[n]!==1 && !away) continue;
        const i=n%size,j=Math.floor(n/size),k=j*stride+i;
        const a=points[k],b=points[k+1],c=points[k+stride+1],d=points[k+stride];
        const gx=left+i,gz=top+j;
        if(outside[n]!==1){
            // Carcasa exterior opaca. Las losetas vecinas comparten las esquinas
            // del techo incluso en pendientes. Todo se dibuja en el lote de arena.
            const corners=[a,b,c,d];
            const roof=corners.map(([x,y,z])=>[x,y+4.2,z]);
            const panel=roof.map(([x,y,z],i)=>[x+(i===0 || i===3 ? .045 : -.045),y+.035,z+(i<2 ? .045 : -.045)]);
            sand.quad(...panel,(gx+gz)&1?0x394550:0x35404b);
            for(const [k,neighbor] of [[0,n-size],[1,n+1],[2,n+size],[3,n-1]]){
                const j=(k+1)%4;
                sand.quad(roof[k],roof[j],panel[j],panel[k],0x1a232b);
                if(outside[neighbor]!==1) continue;
                const rim=p=>[p[0],p[1]-.22,p[2]];
                const l=rim(roof[k]),r=rim(roof[j]);
                sand.quad(corners[k],corners[j],r,l,k%2?0x293039:0x414650);
                sand.quad(l,r,roof[j],roof[k],0x886448);
            }
            continue;
        }
        const r2=(gx-cx+.5)**2+(gz-cz+.5)**2;
        if(away && r2>100) continue;
        const random=tileRandom(gx+417,gz-93);
        const wall=(x,z)=>tiles[x+'_'+z] && tiles[x+'_'+z]!=='transparent';
        const west=wall(gx-1,gz),south=wall(gx,gz+1),east=wall(gx+1,gz),north=wall(gx,gz-1);
        if(west || south || east || north){
            const center=[a[0]+CELL_SIZE/2,(a[1]+b[1]+c[1]+d[1])/4,a[2]+CELL_SIZE/2];
            function edge(p,q,hasWall,lit){
                if(hasWall) fringe(p,q,center,lit,random);
                else sand.tri(p,q,center,shades[k],0x804935);
            }
            edge(a,d,west,false);
            edge(d,c,south,false);
            edge(c,b,east,true);
            edge(b,a,north,true);
            continue;
        }
        sand.tri(a,d,c,shades[k],shades[k+stride+1]);
        sand.tri(a,c,b,shades[k+stride],shades[k+1]);
        // Reservar la casilla de salida, dos losetas más allá del muro de la escotilla.
        if(random()<.018 && i && j && i<size-1 && j<size-1 &&
            !wall(gx-2,gz) && !wall(gx+2,gz) && !wall(gx,gz-2) && !wall(gx,gz+2) &&
            [n-stride,n-stride+2,n+stride-2,n+stride].every(idx=>outside[idx]===1)){
            const x=a[0]+CELL_SIZE/2,z=a[2]+CELL_SIZE/2,y=Math.min(a[1],b[1],c[1],d[1])-.12;
            const r=1.15+random()*1.13;
            stone(x,y,z,r,random);
            stone(x+.85,y,z-.6,r*.65,random);
            continue;
        }
        if(random()>.085) continue;
        const x=a[0]+CELL_SIZE*(.32+.36*random()),z=a[2]+CELL_SIZE*(.32+.36*random());
        const y=(a[1]+b[1]+c[1]+d[1])*.25;
        if(random()<.28) scrub(x,y,z,random);
        else {
            stone(x,y,z,.14+.34*random(),random);
            stone(x+.39,y,z-.22,.12,random);
        }
    }
    // El suelo exterior usa coordenadas de mundo, sin la máscara de las losetas.
    // Más allá de la malla local, cuatro franjas sin objetos cubren el horizonte.
    if(sand.quad){
        const x=left*CELL_SIZE,z=top*CELL_SIZE,w=size*CELL_SIZE;
        const strip=(a,b,c,d)=>sand.quad([a,-1,b],[c,-1,b],[c,-1,d],[a,-1,d],0x683827);
        if(away) strip(x,z,x+w,z+w);
        strip(x-100,z-100,x+w+100,z+2);
        strip(x-100,z+w-2,x+w+100,z+w+100);
        strip(x-100,z,x+2,z+w);
        strip(x+w-2,z,x+w+100,z+w);
    }
    const mesh=sand.mesh(old?.mesh.material || desertMaterial());
    setWallDistances(mesh.geometry,tiles,left,top,size);
    // La arena usa un material sin iluminación. Una segunda pasada comparte
    // la geometría y recibe únicamente las sombras del sol.
    if(away && !preview && THREE.ShadowMaterial){
        mesh.geometry.computeVertexNormals();
        const shadow=new THREE.Mesh(mesh.geometry,new THREE.ShadowMaterial({
            opacity:.52,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
        }));
        shadow.receiveShadow=true;
        shadow.raycast=()=>{};
        mesh.add(shadow);
        mesh.shadowReceiver=shadow;
    }
    const layer=old?.layer || (away && THREE.ShaderMaterial ? stormLayer(mesh.material.userData.sand) : null);
    if(layer && away) mesh.add(layer);
    mesh.onBeforeRender=()=>{
        const state=mesh.material.userData?.sand;
        if(!state) return;
        const now=performance.now(),dt=Math.min(100,now-state.last);
        state.last=now;
        const t=state.exposure.value;
        state.exposure.value=away?Math.min(1,t+dt/1350):Math.max(0,t-dt/1350);
        if(away) advanceWind(state,now,dt);
    };
    mesh.userData.desert=true;
    if(old){
        old.scene.remove(old.mesh);
        old.mesh.shadowReceiver?.material.dispose();
        old.mesh.geometry.dispose();
    }
    scene.add(mesh);
    const cache={layer,rocks,scene,tiles,heights,mesh,cx,cz,size,left,top,stride,points};
    if(preview) preview.cache=cache;
    else desertCache=cache;
}

function desertHeight(x,z,cache=desertCache){
    if(!cache) return 0;
    const {left,top,stride,points,size}=cache;
    const u=x/CELL_SIZE-left,v=z/CELL_SIZE-top,i=Math.floor(u),j=Math.floor(v);
    if(i<0 || j<0 || i>=size || j>=size) return 0;
    const k=i+j*stride,a=points[k][1],d=points[k+stride+1][1],fx=u-i,fz=v-j;
    return fx>fz ? a*(1-fx)+points[k+1][1]*(fx-fz)+d*fz : a*(1-fz)+points[k+stride][1]*(fz-fx)+d*fx;
}
