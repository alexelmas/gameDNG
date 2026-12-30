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
function refreshDesert(scene,me,tiles,heights){
    if(!me) return;
    const cx=Math.floor(me.x/CELL_SIZE),cz=Math.floor(me.z/CELL_SIZE),old=desertCache;
    if(old && old.scene===scene && old.tiles===tiles && old.heights===heights &&
       Math.abs(cx-old.cx)<8 && Math.abs(cz-old.cz)<8) return;
    const size=64,left=cx-size/2,top=cz-size/2,stride=size+1;
    const outside=exteriorCells(tiles,left,top,size);
    const points=new Array(stride*stride),shades=new Uint32Array(points.length);
    const sand=facets();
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
        const y=edge?cornerHeight(x,z)-.06:-.18+.095*wave+random()*.08+crater(x,z);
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
        if(outside[n]!==1) continue;
        const i=n%size,j=Math.floor(n/size),k=j*stride+i;
        const a=points[k],b=points[k+1],c=points[k+stride+1],d=points[k+stride];
        const gx=left+i,gz=top+j;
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
        if(random()<.018 && i && j && i<size-1 && j<size-1 &&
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
    const mesh=sand.mesh(old?.mesh.material || new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
    mesh.userData.desert=true;
    if(old){old.scene.remove(old.mesh);old.mesh.geometry.dispose();}
    scene.add(mesh);
    desertCache={scene,tiles,heights,mesh,cx,cz};
}
