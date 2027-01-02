// Una textura compartida por forma. La misma máscara modula la luz reflejada
// y la emisión para conservar el relieve incluso con la sala a oscuras.
const machineFinishes=new Map();
function machineFinish(shape){
    if(machineFinishes.has(shape)) return machineFinishes.get(shape);
    const size=64, pixels=new Uint8Array(size*size*4);
    for(let y=0;y<size;y++) for(let x=0;x<size;x++){
        const u=(x+.5)/size,v=(y+.5)/size;
        const angle=2*Math.PI*u;
        const face=.5+.5*Math.cos(angle*2-.6);
        const shine=Math.pow(.5+.5*Math.cos(angle*3+.4),28);
        const edge=Math.min(1,Math.min(v,1-v)*7);
        const grain=(((x*37+y*73+x*y*17)%101)/100-.5)*.045;
        let light;
        if(shape==='tube'){
            light=(.31+.37*face+.31*shine)*(.62+.38*edge);
        }else if(shape==='coil'){
            // En un toro, la segunda coordenada rodea el grosor del alambre.
            const arc=.5+.5*Math.cos(2*Math.PI*(v-.72));
            light=(.28+.57*arc+.14*shine)*(.65+.35*face);
        }else{
            light=(.42+.28*v+.19*Math.exp(-120*(u-.3)**2))*(.74+.26*edge);
        }
        const i=(y*size+x)*4;
        pixels[i]=pixels[i+1]=pixels[i+2]=Math.round(255*Math.min(1,light+grain));
        pixels[i+3]=255;
    }
    const texture=new THREE.DataTexture(pixels,size,size,THREE.RGBAFormat);
    texture.magFilter=THREE.LinearFilter;
    texture.minFilter=THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps=true;
    texture.needsUpdate=true;
    machineFinishes.set(shape,texture);
    return texture;
}

// Unidades del mundo. Las estaciones ocupan una celda de dos metros.
function astraModel(id) {
    const code = id.slice(6), root = new THREE.Group();
    const iron=0x26343e, black=0x0c1219, bone=0xb3b29e, brass=0xab5728, rust=0x82321f;
    const mint=0x25dfa9, red=0xe70d29, amber=0xff8b12, blue=0x159aea;
    const materials=new Map();
    const equipment=code.startsWith('red-') || code.startsWith('mod-') ||
        ['bateria','recicladora','faro','tubo','aurora'].includes(code);
    let parent=root;
    function mesh(geometry,color,x,y,z,glow=0,opacity=1) {
        const finish=equipment && glow ? (geometry.type==='CylinderGeometry'?'tube':
            geometry.type==='TorusGeometry'?'coil':'panel') : null;
        const key=[color,glow,opacity,finish].join('/');
        if (!materials.has(key)) materials.set(key,new THREE.MeshStandardMaterial({
            color,roughness:glow?.28:.57,metalness:glow?.12:.46,emissive:glow?color:0,
            map:finish?machineFinish(finish):null,emissiveMap:finish?machineFinish(finish):null,
            emissiveIntensity:finish?Math.min(glow,.86):glow,
            transparent:opacity<1,opacity,depthWrite:opacity===1
        }));
        const obj=new THREE.Mesh(geometry,materials.get(key));
        obj.position.set(x,y,z);
        parent.add(obj);
        return obj;
    }
    const box=(c,x,y,z,w,h,d,g,a)=>mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z,g,a);
    const drum=(c,x,y,z,r,h,g,rt=r)=>mesh(new THREE.CylinderGeometry(rt,r,h,16),c,x,y,z,g);
    const ring=(c,x,y,z,r,t,g)=>mesh(new THREE.TorusGeometry(r,t,6,24),c,x,y,z,g);
    function movingPart(name,x=0,y=0,z=0) {
        const group=new THREE.Group();
        group.name=name;
        group.position.set(x,y,z);
        root.add(group);
        return group;
    }
    function leaf(x,y,z,size,angle) {
        const node=mesh(new THREE.OctahedronGeometry(1),angle%2<1?0x88d64b:0x33965c,x,y,z,.12);
        node.scale.set(size*.19,size,size*.1);
        node.rotation.order='YXZ';
        node.rotation.set(.7,angle,0);
    }
    if(code==='red-airlock'){
        box(black,0,-.07,0,2,.18,2);
        box(iron,0,.025,0,1.96,.04,1.96);
        for(const x of [-.81,.81]) for(const z of [-.81,.81]) box(amber,x,.06,z,.19,.04,.19,.65);
        // El eje local +Z apunta desde el muro hacia el desierto.
        const shell=mesh(new THREE.CylinderGeometry(.89,.89,1.86,32,1,true),0x65cbeb,0,.91,0,.23,.21);
        shell.rotation.x=Math.PI/2;
        shell.material.side=THREE.DoubleSide;
        box(iron,0,.085,0,.85,.12,2);
        for(const side of [-1,1]){
            box(mint,side*.39,.15,0,.032,.03,1.95,.8);
            box(black,side*.89,.92,0,.08,.09,1.91);
            box(iron,side*.93,.68,-.96,.14,1.36,.31);
            const z=side*.94;
            ring(black,0,.91,z,.89,.097);
            ring(iron,0,.91,z,.81,.052);
            ring(side<0?mint:amber,0,.91,side*1.025,.855,.027,1);
            parent=movingPart(side<0?'innerDoor':'outerDoor',0,.91,z);
            // Cada sector conecta el aro fijo con el diafragma interior.
            const iris=mesh(new THREE.BufferGeometry(),0xffffff,0,0,0);
            iris.material.side=THREE.DoubleSide;
            iris.material.vertexColors=true;
            iris.name='iris';
            updateIris(iris,0);
            parent=root;
        }
        return root;
    }
    if(code.startsWith('red-')){
        const control=code==='red-switch',sensor=code==='red-sensor';
        const signal=control?amber:sensor?mint:blue;
        box(black,0,.085,0,1.06,.17,.94);
        box(iron,0,.29,0,.96,.35,.84);
        box(brass,0,.46,0,1,.055,.88);
        box(black,0,.5,0,.88,.05,.78);
        for(const side of [-1,1]){
            drum(iron,side*.36,.115,.48,.094,.17).rotation.x=Math.PI/2;
            for(let j=0;j<3;j++) box(black,side*.49,.29,.18*j-.18,.035,.16,.085);
        }
        const boost=Astra.catalog[id]?.boostColor;
        if(code==='red-rgb'){
            for(const [i,color] of [0xff3953,0x49ff88,0x338aff].entries()){
                const x=(i-1)*.26;
                drum(iron,x,.73,0,.116,.43);
                drum(color,x,.87,0,.094,.5,.86);
                drum(black,x,1.14,0,.105,.05);
                box(color,x,.38,.428,.14,.045,.02,.65);
            }
        }else if(code==='red-relay'){
            for(let i=0;i<4;i++){
                parent=movingPart('tube'+i,i===0?-.21:.21,0,0);
                parent.visible=i<2;
                drum(iron,0,.78,0,.17,.56);
                drum(brass,0,1.025,0,.18,.045);
                const light=drum(0xff1010,0,1.09,0,.155,.085,1);
                light.name='linkLight'+i;
                light.material=light.material.clone();
            }
            parent=root;
        }else if(code==='red-siphon'){
            drum(iron,0,1.14,0,.085,1.32);
            for(let i=0;i<5;i++) drum(brass,0,.66+i*.12,0,.21,.06);
            for(let i=0;i<3;i++) ring(blue,0,1.45+i*.21,0,.4-i*.09,.03,.7).rotation.x=Math.PI/2;
            drum(mint,0,2,0,.08,.22,.8);
        }else if(code==='red-stabilizer'){
            for(let i=-1;i<=1;i++){
                const h=.69-i*.16;
                box(iron,i*.28,.52+h/2,0,.24,h,.48);
                box([mint,amber,red][i+1],i*.28,.5+h,.25,.18,.11,.04,.75);
            }
        }else if(code==='red-restart'){
            for(const side of [-1,1]){
                drum(black,side*.31,.72,0,.14,.39);
                for(const h of [.57,.72,.87]) drum(brass,side*.31,h,0,.15,.06);
            }
            box(iron,0,.87,0,.35,.72,.47);
            box(black,0,.88,.24,.30,.6,.04);
            for(let i=0;i<4;i++) box(i===0?amber:mint,0,.7+i*.12,.266,.21,.066,.03,.46);
            box(red,0,.32,.432,.39,.075,.025,.68).name='piloto';
            drum(red,0,1.28,0,.13,.11,.68).name='baliza';
        }else if(code==='red-regulator'){
            for(const side of [-1,1]){
                drum(black,side*.31,.765,0,.116,.48);
                for(let i=0;i<6;i++) drum(brass,side*.31,.59+i*.067,0,.14,.041);
                drum(bone,side*.31,1.02,0,.12,.05);
            }
            drum(iron,0,.79,.23,.255,.18).rotation.x=Math.PI/2;
            drum(bone,0,.79,.33,.214,.035).rotation.x=Math.PI/2;
            for(let i=-2;i<=2;i++){
                const a=i*.56;
                box(i===2?red:black,.161*Math.sin(a),.79+.161*Math.cos(a),.355,.024,.054,.014).rotation.z=-a;
            }
            const led=box(red,0,.3,.432,.38,.075,.025,.68);
            led.name='baliza';
            drum(red,0,.57,-.25,.08,.11,.68).name='piloto';
            parent=movingPart('aguja',0,.79,.37);
            box(rust,0,.064,0,.022,.16,.018);
            parent.rotation.z=-1;
        }else if(boost){
            if(code==='red-broca'){
                for(let i=0;i<6;i++) drum(i%2?iron:brass,0,.6+i*.11,0,.33-i*.04,.14,0,.28-i*.04);
                drum(boost,0,.57,0,.36,.06,.6);
            }else if(code==='red-turbo'){
                for(const x of [-.35,.35]) box(bone,x,.85,0,.09,.69,.14);
                box(iron,0,1.15,0,.81,.1,.25);
                drum(brass,0,.98,0,.05,.22,0,.17);
                for(let i=0;i<3;i++) box(boost,0,.58+i*.07,0,.54-i*.08,.05,.48,.35);
            }else if(code==='red-riego'){
                drum(brass,-.28,.86,0,.06,.69);
                box(iron,0,1.18,0,.66,.1,.13);
                for(let i=0;i<3;i++) drum(blue,.26,1-i*.12,0,.035,.07,.7);
                for(let i=0;i<6;i++) leaf(.03,.55,.06,.29,i);
            }else if(code==='red-frio'){
                for(let i=0;i<6;i++) ring(boost,0,.6+i*.094,0,.29,.036,.4).rotation.x=Math.PI/2;
                drum(bone,0,.81,0,.13,.58);
            }else{
                for(const x of [-.21,.21]){
                    drum(boost,x,.84,0,.15,.53,.5);
                    for(const y of [.58,1.09]) drum(iron,x,y,0,.18,.09);
                    drum(brass,x,1.18,0,.063,.14);
                }
                box(brass,0,1.24,0,.52,.06,.09);
            }
        }else if(control){
            for(const side of [-1,1]){
                box(bone,side*.29,.65,0,.13,.3,.34);
                box(side<0?red:mint,0,.54,side*.31,.43,.035,.07,.45);
            }
            parent=movingPart('palanca',0,.73,0);
            for(const side of [-1,1]) box(bone,side*.18,.24,0,.064,.55,.074);
            box(signal,0,.55,0,.68,.165,.16,.22);
            parent.rotation.x=-.68;
        }else if(sensor){
            drum(iron,0,.73,0,.18,.46);
            drum(bone,0,.96,0,.38,.18,0,.45);
            drum(black,0,1.065,0,.39,.04);
            ring(mint,0,1.1,0,.29,.02,.8).rotation.x=Math.PI/2;
            box(mint,.1,1.1,0,.31,.025,.036,.7);
            drum(mint,-.12,1.12,.15,.045,.055,.7);
            drum(signal,.34,.83,-.23,.024,.63,.42);
        }else{
            box(iron,0,.89,-.12,.91,.79,.35);
            box(black,0,.91,.07,.81,.59,.055);
            for(let i=0;i<5;i++){
                const h=.09+i*.085;
                box(i===4?amber:signal,-.28+.14*i,.68+h/2,.105,.095,h,.03,.65);
            }
            for(const side of [-1,1]) drum(bone,side*.27,.57,.25,.087,.085);
        }
        batchStation(root);
        return root;
    }
    if(code.startsWith('spawn-')){
        // Balizas de invocación con la silueta del encuentro sobre un emisor común.
        const glyph=code.slice(6), light=new THREE.Color(Astra.catalog[id].beaconColor).convertSRGBToLinear().multiplyScalar(.54).getHex();
        drum(black,0,.065,0,.77,.13,0,.72);
        drum(iron,0,.165,0,.71,.13,0,.59);
        drum(black,0,.24,0,.5,.05);
        ring(light,0,.265,0,.45,.03,.7).rotation.x=Math.PI/2;
        for(let i=0;i<8;i++){
            const a=i*Math.PI/4;
            box(i%2?bone:light,.63*Math.sin(a),.205,.63*Math.cos(a),.13,.055,.17,i%2?0:.6).rotation.y=a;
        }
        const gem=(x,y,z,w,h,d,c=light)=>{
            const obj=mesh(new THREE.OctahedronGeometry(1),c,x,y,z,.46);
            obj.scale.set(w,h,d);
            return obj;
        };
        const orb=(x,y,z,w,h,d,c=light)=>{
            const obj=mesh(new THREE.SphereGeometry(1,10,7),c,x,y,z,.32);
            obj.scale.set(w,h,d);
            return obj;
        };
        for(const sign of [-1,1]){
            const x=sign*.58;
            box(iron,x,.44,0,.13,.52,.18).rotation.z=-sign*.16;
            box(light,x,.49,.099,.055,.32,.025,.7).rotation.z=-sign*.16;
        }
        switch(glyph){
            case 'baba':
                orb(0,.59,0,.37,.29,.32);
                orb(-.22,.99,0,.09,.09,.09);
                orb(.04,1.09,0,.06,.06,.06);
                for(const sign of [-1,1]) orb(sign*.13,.64,.29,.04,.07,.03,black);
                break;
            case 'espora':
                drum(bone,0,.58,0,.18,.46,0,.11);
                drum(light,0,.93,0,.43,.34,.55,.09);
                for(let i=-1;i<=1;i++) orb(.19*i,.87,.29-.055*Math.abs(i),.055,.06,.06,bone);
                break;
            case 'aguijon':
                gem(0,.72,0,.24,.42,.22);
                drum(black,0,.72,0,.21,.11);
                for(const sign of [-1,1]) gem(sign*.33,.92,0,.15,.35,.1,bone).rotation.z=-sign*.76;
                break;
            case 'roca':
                for(let i=0;i<3;i++) box(i===1?light:iron,0,.51+.24*i,0,.6,.21,.55,i===1?.65:0).rotation.y=.44*i;
                box(light,0,1.01,.35,.22,.065,.05,.8);
                break;
            case 'anima':
                orb(0,.87,0,.34,.33,.29);
                for(const sign of [-1,1]) orb(sign*.13,.88,.253,.093,.115,.06,black);
                for(let i=-1;i<=1;i++) gem(i*.135,.56,0,.075,.18,.1);
                break;
            case 'filo':
                for(let i=0;i<4;i++){
                    const a=i*Math.PI/2;
                    gem(.24*Math.sin(a),.83+.24*Math.cos(a),0,.125,.31,.08).rotation.z=-a+.34;
                }
                ring(bone,0,.83,.05,.11,.04);
                break;
            case 'hielo':
                for(let i=-2;i<=2;i++) gem(i*.2,.75-.052*Math.abs(i),0,.125,.57-.09*Math.abs(i),.14).rotation.z=-i*.25;
                break;
            case 'runa':
                gem(0,.88,0,.21,.34,.2);
                for(const sign of [-1,1]) ring(light,0,.88,0,.43,.027,.7).rotation.y=sign*.69;
                break;
            case 'abismo':
                gem(0,.74,0,.33,.37,.24);
                for(const sign of [-1,1]) gem(sign*.32,1.03,0,.115,.36,.11,bone).rotation.z=-sign*.47;
                box(black,0,.8,.18,.29,.065,.06);
                break;
            case 'draco':
                gem(0,.8,0,.2,.48,.22);
                for(const sign of [-1,1]) for(let i=0;i<3;i++)
                    gem(sign*(.28+i*.14),.79+i*.13,0,.13,.45-i*.045,.12,i===1?brass:light).rotation.z=-sign*.56;
                break;
        }
        batchStation(root);
        return root;
    }
    if(code.startsWith('caja-')){
        const slots=Number(code.slice(5)), tier=slots===32?2:slots===16?1:0;
        const w=1.12+tier*.29,d=.84+tier*.22,h=.58+tier*.2;
        const trim=[brass,bone,0x50667c][tier], light=[amber,mint,blue][tier];
        box(black,0,.09,0,w,.18,d);
        box(iron,0,h/2+.09,0,w-.06,h-.12,d-.06);
        box(black,0,h+.06,0,w,.08,d);
        box(trim,0,h+.16,0,w,.14,d);
        box(iron,0,h+.24,0,w*.56,.04,d*.7);
        for(const side of [-1,1]){
            const x=side*(w/2-.14);
            box(black,x,h+.18,0,.13,.17,d+.045);
            for(const face of [-1,1]){
                const z=face*d/2;
                box(trim,x,h/2,z,.14,h,.07);
                box(black,x,h,z+face*.05,.16,.23,.07);
                box(bone,x,h,z+face*.095,.07,.09,.035);
            }
            box(black,side*w/2,h*.62,0,.08,.13,d*.43);
        }
        for(let i=0;i<=tier;i++){
            const x=(i-tier/2)*.16;
            box(light,x,h+.27,0,.085,.025,.32,.95);
            for(const face of [-1,1]) box(light,x,h*.62,face*d/2,.085,.065,.04,.95);
        }
        batchStation(root);
    }else if(['faro','tubo','aurora'].includes(code)){
        const medical=code==='tubo', dual=code==='aurora';
        const tint=medical?mint:dual?0xb48aff:amber;
        drum(black,0,.1,0,.51,.2,0,.43);
        drum(brass,0,.22,0,.41,.08);
        drum(iron,0,.31,0,.36,.13);
        drum(tint,0,.39,0,.32,.055,1);
        if(medical){
            for(const x of [-.16,.16]){
                drum(mint,x,1.03,0,.095,1.25,1.25);
                mesh(new THREE.CylinderGeometry(.145,.145,1.27,12),mint,x,1.03,0,.4,.22);
            }
            box(iron,0,1.71,0,.76,.16,.4);
            box(bone,0,1.72,.22,.28,.075,.04,1);
            box(bone,0,1.72,.22,.075,.28,.04,1);
        }else{
            drum(iron,0,.82,0,.095,.89);
            drum(brass,0,1.26,0,.31,.13);
            if(dual){
                mesh(new THREE.OctahedronGeometry(.38),tint,0,1.8,0,1.2).scale.y=1.35;
                for(const tilt of [-.55,.55]) ring(mint,0,1.8,0,.53,.032,1).rotation.y=tilt;
            }else{
                drum(amber,0,1.6,0,.23,.56,1.6);
                for(const x of [-.22,.22]) for(const z of [-.15,.15]) box(black,x,1.6,z,.04,.6,.04);
                drum(iron,0,1.98,0,.39,.2,0,.14);
            }
        }
    }else if(/^(med|energia|oxygen|filter)-/.test(code)){
        const energy=code.startsWith('energia-'), oxygen=code.startsWith('oxygen-'), filter=code.startsWith('filter-');
        const liquid=oxygen?0x6ad6ff:filter?mint:energy?0xffc422:red;
        const tier=Number(code.at(-1));
        root.scale.setScalar(.55+.18*tier);
        drum(black,0,.57,0,.3,1);
        drum(liquid,0,.55,0,.315,.64,.42);
        for(const y of [.14,.98]){
            drum(bone,0,y,0,.36,.17);
            drum(iron,0,y+.1,0,.37,.055);
            drum(brass,0,y-.1,0,.35,.04);
        }
        drum(iron,0,1.14,0,.28,.14,0,.2);
        drum(liquid,0,1.23,0,.15,.05,.55);
        for(const s of [-1,1]){
            box(iron,s*.31,.58,0,.1,.86,.18);
            if(tier>1) drum(tier===3?bone:brass,s*.39,.55,0,.09,.65);
            if(tier===3) box(iron,s*.43,.86,0,.15,.38,.35);
        }
        if(filter){
            for(let i=0;i<5;i++) drum(iron,0,.32+i*.12,0,.34,.055);
        }else if(oxygen){
            ring(bone,0,.56,.322,.125,.035,1);
            box(bone,0,1.31,0,.42,.08,.12);
        }else if(energy){
            for(const side of [-1,1]){
                box(black,0,.56,.32*side,.15,.45,.04);
                for(const y of [.43,.56,.69]) box(liquid,0,y,.35*side,.095,.075,.025,1);
            }
        }else{
            box(bone,0,.57,.32,.34,.1,.04,.35);
            box(bone,0,.57,.32,.1,.35,.04,.35);
        }
        for(let j=0;j<tier;j++) box(black,(j-(tier-1)/2)*.08,.98,.36,.045,.1,.02);
    } else if(code.startsWith('mod-') || code==='recicladora' || code==='bateria'){
        box(black,0,.08,0,1.98,.16,1.98);
        for(let i=-2;i<=2;i++) box(iron,i*.38,.17,0,.36,.06,1.9);
        for(const s of [-1,1]){
            box(brass,0,.22,s*.91,1.9,.06,.09);
            for(const t of [-1,1]) drum(bone,s*.86,.23,t*.85,.07,.08);
        }
        // Baliza elevada visible desde cualquier lado de la estación.
        const [x,height,z]={
            'bateria':[-.81,1.56,-.78],
            'mod-brote':[-.72,2.34,-.64],
            'mod-agua':[0,2.5,0],
            'mod-resina':[0,2.32,-.36],
            'mod-mena':[-.72,2.15,0],
            'mod-forja':[-.72,2.11,-.24],
            'recicladora':[.74,2.08,.44]
        }[code];
        drum(iron,x,height/2,z,.04,height);
        drum(black,x,height+.112,z,.1008,.091);
        const lamp=drum(0xff1010,x,height+.224,z,.0854,.154,1);
        lamp.name='baliza';
        drum(black,x,height+.3115,z,.0945,.0245);
        drum(0xff1010,x,height+.329,z,.0735,.0168,1).name='piloto';
        if(['mod-brote','mod-agua','mod-resina','mod-mena'].includes(code)){
            box(mint,0,.095,.987,.74,.065,.022,.85).name='luzRecolectora';
        }
        if(code==='bateria'){
            // Cuatro celdas blindadas, bornes de cobre y un indicador de carga frontal.
            for(const x of [-.41,.41]) for(const z of [-.38,.38]){
                drum(black,x,.85,z,.36,1.24);
                for(let i=0;i<6;i++) drum(0xffd330,x,.45+i*.16,z,.365,.11,.64);
                for(const y of [.33,1.37]) drum(iron,x,y,z,.39,.16);
                drum(brass,x,1.59,z,.15,.18);
            }
            box(iron,0,1.47,0,1.82,.12,1.73);
            for(const x of [-.41,.41]) box(brass,x,1.66,0,.21,.06,.78);
            for(const x of [-.83,.83]) box(bone,x,.87,0,.13,1.22,1.62);
            box(iron,0,.89,.79,.58,1.1,.16);
            box(black,0,.89,.88,.44,.91,.06);
            for(let i=0;i<5;i++) box(mint,0,.58+i*.15,.92,.32,.1,.04,.7).name='carga'+i;
        } else if(code==='mod-brote'){
            box(0x36582f,0,.25,0,1.65,.1,1.65);
            for(const s of [-1,1]) for(const t of [-1,1]){
                box(iron,s*.81,1.29,t*.81,.09,2.16,.09);
                // Dos tiras sobre las caras exteriores, sin caras coplanares con el poste.
                box(mint,s*.862,1.24,t*.81,.014,1.63,.046,.33);
                box(mint,s*.81,1.24,t*.862,.046,1.63,.014,.33);
            }
            box(blue,0,1.29,0,1.62,2,1.62,.08,.21);
            for (const y of [.38,2.09]) {
                for(const s of [-1,1]){
                    box(black,0,y,s*.82,1.69,.05,.05);
                    box(black,s*.82,y,0,.05,.05,1.59);
                }
            }
            box(iron,0,2.34,0,1.8,.14,1.8);
            box(mint,0,2.25,0,1.43,.06,1.43,.6);
            drum(brass,0,2.45,0,.48,.1);
            drum(black,0,2.51,0,.41,.04);
            parent=movingPart('ventilador',0,2.54,0);
            for(let i=0;i<5;i++){
                const a=i*Math.PI*2/5;
                box(bone,.22*Math.cos(a),0,.22*Math.sin(a),.32,.035,.095).rotation.y=-a+.24;
            }
            drum(iron,0,.025,0,.1,.055);
            parent=new THREE.Group();
            parent.name='cultivo';
            parent.position.y=.3;
            root.add(parent);
            for(let i=0;i<5;i++){
                const x=i?Math.sin(i*1.57+.75)*.72:0,z=i?Math.cos(i*1.57+.75)*.72:0;
                const h=i?.65:1.55;
                drum(0x438548,x,h/2,z,.04,h);
                for(let j=0;j<9;j++){
                    const a=j*2.4+i,r=i?.13:.24;
                    leaf(x+Math.sin(a)*r,h*(.22+j*.08),z+Math.cos(a)*r,i?.26:.48,a);
                }
            }
        } else if(code==='mod-forja'){
            // Pórtico de soldadura, guías de cobre y bancada magnética.
            box(iron,0,.52,0,1.72,.64,1.56);
            box(black,0,.84,0,1.86,.14,1.68);
            for(const s of [-1,1]){
                box(rust,s*.75,.49,.77,.18,.54,.18);
                box(brass,s*.87,.67,0,.08,.12,1.52);
                box(black,s*.75,1.43,-.32,.28,1.28,.48);
                box(iron,s*.75,1.49,-.32,.32,1.02,.51);
                drum(brass,s*.75,1.53,-.05,.07,1.04);
                for(const y of [1.04,1.96]) box(bone,s*.75,y,-.29,.34,.14,.62);
                for(let i=0;i<4;i++) box(black,s*.92,1.28+i*.12,-.32,.04,.05,.31);
            }
            box(iron,0,2.11,-.13,1.92,.25,.68);
            box(rust,0,2.27,-.13,1.8,.08,.57);
            for(const y of [2.04,2.18]) drum(brass,0,y,.235,.037,1.7).rotation.z=Math.PI/2;
            parent=movingPart('cabezal');
            box(bone,0,2.05,.21,.48,.45,.44);
            box(black,0,2.08,.446,.33,.2,.04);
            box(mint,0,2.08,.479,.23,.04,.025,.55);
            drum(iron,0,1.76,.17,.17,.19);
            drum(brass,0,1.58,.17,.055,.2,0,.16);
            parent=root;
            drum(brass,0,.94,.14,.65,.08);
            drum(black,0,1,.14,.57,.08);
            ring(mint,0,1.05,.14,.48,.025,.75).rotation.x=Math.PI/2;
            const billet=mesh(new THREE.IcosahedronGeometry(.225),blue,0,1.23,.14,.45,.42);
            billet.material.wireframe=true;
            billet.name='pieza';
            // Consola inclinada y rejilla de ventilación frontal.
            box(black,.39,.54,.8,.58,.31,.12).rotation.x=-.25;
            box(mint,.39,.55,.87,.45,.17,.025,.42).rotation.x=-.25;
            for(let i=0;i<6;i++) box(black,-.58+i*.105,.54,.79,.06,.27,.04);
        } else if(code==='recicladora'){
            box(iron,0,.85,0,1.65,1.3,1.36);
            box(black,0,1.05,.7,1.4,.55,.12);
            for(const s of [-1,1]){
                box(rust,s*.78,1,0,.22,1.55,1.54);
                box(brass,s*.68,1.79,0,.14,.68,1.35).rotation.z=-s*.36;
                parent=movingPart(s===1?'superior':'inferior',0,1.05+s*.13,.77);
                drum(black,0,0,0,.08,1.24).rotation.z=Math.PI/2;
                for(let j=-3;j<=3;j++){
                    drum(iron,j*.17,0,0,.108,.12).rotation.z=Math.PI/2;
                    for(let k=0;k<3;k++){
                        const a=k*2*Math.PI/3+j*.5;
                        box(bone,j*.17,.11*Math.cos(a),.11*Math.sin(a),.09,.044,.048).rotation.x=a;
                    }
                }
                parent=root;
            }
            for(let j=-3;j<=3;j++) box(amber,j*.18,.68,.73,.09,.16,.08).rotation.z=-.48;
            // Rodillos dentados en la boca superior, visibles desde la cámara de juego.
            for(const side of [-1,1]){
                parent=movingPart(side===1?'frontal':'trasero',0,1.76,side*.235);
                drum(iron,0,0,0,.2,1.15).rotation.z=Math.PI/2;
                for(let j=0;j<5;j++){
                    const a=j*2*Math.PI/5;
                    box(brass,0,.19*Math.cos(a),.19*Math.sin(a),1.1,.07,.065).rotation.x=a;
                }
            }
            parent=root;
            box(black,0,.41,.75,1.25,.24,.19);
            box(mint,0,1.44,.7,1.15,.06,.07,.8);
            for(const s of [-1,1]) {
                box(bone,0,1.8,s*.55,1.38,.63,.09).rotation.x=s*.29;
                box(black,0,2.12,s*.65,1.52,.08,.13);
                for(let i=-2;i<=2;i++) box(iron,i*.22,1.85,s*.62,.13,.04,.08);
            }
        } else if(code==='mod-mena'){
            for(const s of [-1,1]){
                box(rust,s*.65,1.2,0,.24,2,.43);
                drum(bone,s*.65,1.17,.24,.07,1.67);
            }
            box(iron,0,2.15,0,1.7,.34,.72);
            parent=movingPart('broca');
            drum(brass,0,1.72,0,.44,.62);
            for (let j=0;j<4;j++){
                const a=j*Math.PI/2;
                box(black,.434*Math.cos(a),1.72,.434*Math.sin(a),.04,.42,.068).rotation.y=-a;
            }
            drum(iron,0,.85,0,.06,1.18,0,.37);
            for(let j=0;j<6;j++) ring(bone,0,.48+j*.16,0,.12+j*.046,.06).rotation.x=1.34;
            parent=root;
            box(amber,0,2.15,.37,1,.07,.05,.5);
        } else {
            const cold=code==='mod-agua', tint=cold?blue:amber;
            for(const x of cold?[0]:[-.4,.4]){
                const r=cold?.55:.34;
                drum(tint,x,1,0,r,1.28,.37);
                for(const y of [.38,.61,1.46,1.68]) drum(iron,x,y,0,r+.06,.15);
                drum(bone,x,1.85,0,r,.22,0,r*.61);
                if(cold) for(let i=0;i<4;i++) drum(brass,0,2+i*.13,0,.4+i*.14,.065);
                else ring(brass,x,1.98,0,.24,.064);
                for(let j=0;j<5;j++) box(bone,x,.8+j*.12,r,.12,.036,.04);
            }
            if(cold){
                parent=movingPart('turbina',0,2.44,0);
                drum(iron,0,0,0,.73,.05);
                for(let j=0;j<8;j++){
                    const a=j*Math.PI/4;
                    box(bone,.42*Math.cos(a),.035,.42*Math.sin(a),.49,.048,.12).rotation.y=-a+.3;
                }
                drum(black,0,.06,0,.2,.1);
            } else {
                for(const s of [-1,1]){
                    const band=ring(mint,s*.4,.72,0,.36,.024,.65);
                    band.rotation.x=Math.PI/2;
                    band.name=s===1?'pistonA':'pistonB';
                    drum(iron,s*.4,1.98,0,.088,.31);
                    drum(brass,s*.4,2.16,0,.165,.07).name=s===1?'tapaA':'tapaB';
                }
            }
        }
    } else {
        const n=Astra.parts.indexOf(id);
        if(code.startsWith('reliquia-') || code.startsWith('pieza-')){
            const i=Number(code.split('-')[1]),color=[mint,amber,blue,0xff5599,0xcd92ff][i%5];
            mesh(new THREE.IcosahedronGeometry(.27,0),color,0,.4,0,.65);
            for(let j=0;j<2+i%3;j++) ring(j?iron:brass,0,.4,0,.34+j*.035,.032).rotation.y=i*.4+j*.8;
            return root;
        }
        if(code==='brote'){
            drum(brass,0,.13,0,.21,.26,0,.3);
            for(let j=0;j<7;j++) leaf(Math.sin(j)*.15,.48,Math.cos(j)*.15,.39,j);
        } else if(code==='mena'){
            for(let j=0;j<5;j++) mesh(new THREE.DodecahedronGeometry(.25),j%2?iron:rust,.19*Math.sin(j*3),.23+j*.07,.14*Math.cos(j*3));
        } else if(['chip','placa','filtro'].includes(code)){
            for(let i=0;i<3;i++) box(i===1?brass:iron,0,.06+i*.11,0,.75,.1,.62);
            if(code==='chip'){
                box(mint,0,.36,0,.36,.07,.32,.28);
                for(let i=-2;i<=2;i++) box(brass,i*.13,.24,0,.055,.06,.78);
            } else for(let i=-2;i<=2;i++) box(code==='placa'?bone:black,i*.13,.35,0,.08,.06,.52);
        } else if(['lente','fibra','nucleo'].includes(code)){
            for(let i=0;i<4;i++) ring(code==='fibra'?mint:iron,0,.4,i*.08,.34,.06,.15);
            if(code==='nucleo') {
                for(let i=0;i<6;i++){
                    const a=i*Math.PI/3;
                    box(brass,Math.sin(a)*.35,.4+Math.cos(a)*.35,.12,.11,.12,.42).rotation.z=-a;
                }
            }
            if(code!=='fibra') mesh(new THREE.IcosahedronGeometry(.29,2),code==='lente'?blue:amber,0,.4,.13,.53);
        } else {
            const tint=({agua:blue,resina:amber,bobina:brass,celda:mint,servo:bone,valvula:rust})[code];
            drum(tint,0,.39,0,.26,.58,.24);
            for(const y of [.08,.7]) drum(iron,0,y,0,.31,.14);
            if(n===0) for(let j=0;j<6;j++) ring(brass,0,.18+j*.08,0,.26,.038).rotation.x=Math.PI/2;
            if(n===6) drum(brass,0,.9,0,.09,.34);
            if(n===8) ring(rust,0,.87,0,.31,.05).rotation.x=Math.PI/2;
            if(code==='agua') drum(bone,0,.82,0,.13,.11);
            if(code==='resina') for(const x of [-.23,.23]) box(brass,x,.4,.14,.08,.52,.1);
            if(n===2) box(bone,0,.42,.26,.12,.32,.05,.5);
        }
    }
    if(equipment) batchStation(root);
    return root;
}

// Las piezas opacas sin emisión comparten el mismo acabado de astraModel.
// Agrupar sus colores por vértice conserva los pivotes animados y los pilotos.
function batchStation(parent){
    const batches=new Map();
    for(const child of parent.children){
        if(child.isGroup) batchStation(child);
        if(!child.isMesh || child.name || child.material.transparent) continue;
        const m=child.material;
        const key=m.emissiveIntensity || m.wireframe || m.vertexColors || m.side!==THREE.FrontSide ? m : null;
        if(!batches.has(key)) batches.set(key,[]);
        batches.get(key).push(child);
    }
    for(const [key,meshes] of batches){
        if(meshes.length<2) continue;
        const material=key || meshes[0].material.clone();
        const colors=key ? null : [];
        if(colors){
            material.color.setHex(0xffffff);
            material.vertexColors=true;
        }
        const result=new THREE.BufferGeometry();
        const positions=[], normals=[], uv=[], indices=[];
        for(const mesh of meshes){
            mesh.updateMatrix();
            // Las primitivas de astraModel pertenecen únicamente a esta plantilla.
            const geo=mesh.geometry.applyMatrix4(mesh.matrix);
            const offset=positions.length/3;
            const {position,normal,uv:tex}=geo.attributes;
            positions.push(...position.array);
            normals.push(...normal.array);
            uv.push(...tex.array);
            if(colors){
                const {r,g,b}=mesh.material.color;
                for(let i=0;i<position.count;i++) colors.push(r,g,b);
            }
            for(let i=0;i<(geo.index?.count??position.count);i++)
                indices.push(offset+(geo.index?geo.index.getX(i):i));
            parent.remove(mesh);
        }
        result.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
        result.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
        result.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        if(colors) result.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
        result.setIndex(indices);
        parent.add(new THREE.Mesh(result,material));
    }
}

// Las referencias se resuelven una vez sobre la copia de cada estación.
// Los modelos de la tienda y del editor quedan en reposo.
function stationColor(active,ready){
    return active?0x00ff32:ready?0x0a91ff:0xff1010;
}
function stationAnimator(piece) {
    const parts={};
    piece.traverse(node=>{ if(node.name) parts[node.name]=node; });
    if(parts.palanca) return active=>{parts.palanca.rotation.x=active ? .68 : -.68;};
    if(parts.tube0){
        let count=0;
        return (active,dt,progress,ready,elapsed,item,now)=>{
            const slots=Astra.controller(item).slots;
            if(slots!==count){
                count=slots;
                const positions=count===2?[[-.21,0],[.21,0]]:count===3?[[-.23,.16],[0,-.19],[.23,.16]]:
                    [[-.21,.19],[.21,.19],[-.21,-.19],[.21,-.19]];
                for(let i=0;i<4;i++){
                    const tube=parts['tube'+i];
                    tube.visible=i<count;
                    if(tube.visible) tube.position.set(positions[i][0],0,positions[i][1]);
                }
            }
            for(let i=0;i<count;i++){
                const machine=items[item.location.links?.[i]],loc=machine?.location;
                const linked=machine?.renewable && machine.ownerId===item.ownerId && loc?.type==='world' && !loc.picking;
                const running=linked && !loc.pausedAt && !loc.idle && now>=loc.startAt && now<loc.readyAt;
                const color=stationColor(running,linked && !running && harvestReady(loc,machine.id,now));
                const lamp=parts['linkLight'+i];
                if(lamp.lastColor===color) continue;
                lamp.lastColor=color;
                lamp.material.color.setHex(color);
                lamp.material.emissive.setHex(color);
            }
        };
    }
    if (!parts.baliza) return null;
    let lastColor=null, t=0;
    return (active,dt,progress,ready=false,elapsed)=>{
        if (parts.cultivo) parts.cultivo.scale.setScalar(.16+.84*(progress ?? 1));
        const color=stationColor(active,ready);
        if (lastColor!==color) {
            lastColor=color;
            if(parts.aguja) parts.aguja.rotation.z=active?1:-1;
            for(const light of [parts.baliza,parts.piloto]){
                light.material.color.setHex(color);
                light.material.emissive.setHex(color);
            }
        } else if (!active) return;
        t=active?t+dt:0;
        if(parts.carga0) for(let i=0;i<5;i++) parts['carga'+i].visible=!active || i<=t*3%6;
        if (parts.ventilador) {
            parts.ventilador.rotation.y=7*t;
            parts.cultivo.rotation.z=.042*Math.sin(2.5*t);
        }
        if (parts.turbina) parts.turbina.rotation.y=-6*t;
        if (parts.broca) {
            parts.broca.rotation.y=10*t;
            parts.broca.position.y=.055*(Math.cos(9*t)-1);
        }
        if (parts.pistonA) {
            const stroke=.5-.5*Math.cos((active ? elapsed ?? t : 0)*4);
            parts.pistonA.position.y=.72+stroke*.64;
            parts.pistonB.position.y=1.36-stroke*.64;
            parts.tapaA.position.y=2.16+.09*stroke;
            parts.tapaB.position.y=2.16-.09*stroke;
        }
        if (parts.superior) {
            parts.superior.rotation.x=8*t;
            parts.inferior.rotation.x=-8*t;
            parts.frontal.rotation.x=-5*t;
            parts.trasero.rotation.x=5*t;
        }
        if (parts.cabezal) {
            parts.cabezal.position.x=.18*Math.sin(5*t);
            parts.pieza.rotation.y=2.7*t;
        }
    };
}


function updateIris(iris,open){
    if(iris.opening===open) return;
    iris.opening=open;
    // Las copias de plantilla comparten geometría hasta el primer movimiento.
    if(!iris.ownIris){
        iris.geometry=new THREE.BufferGeometry();
        iris.ownIris=true;
        const colors=[];
        for(let i=0;i<12;i++) for(let j=0;j<6;j++){
            const shade=[.16,.33,.21,.16,.21,.08][j]*(i%2?.89:1);
            colors.push(shade*.7,shade*.9,shade);
        }
        iris.geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
        iris.geometry.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(216),3));
    }
    const pos=iris.geometry.attributes.position;
    const angle=Math.PI/6,r=.82*open,twist=.64*(1-open);
    for(let i=0;i<12;i++){
        const a=i*angle,b=a+angle;
        const put=(j,t,d)=>pos.setXYZ(i*6+j,Math.cos(t)*d,Math.sin(t)*d,0);
        put(0,a,.84);put(1,b,.84);put(2,b+twist,r);
        put(3,a,.84);put(4,b+twist,r);put(5,a+twist,r);
    }
    pos.needsUpdate=true;
    iris.geometry.computeVertexNormals();
}
