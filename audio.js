// Efectos de acción y motores en Web Audio. La música se reproduce en streaming.
globalThis.gameAudio = (() => {
    let ctx, master, noise, motor, volume=.55, effectsLevel=1, listener, rightX=1, rightZ=0;
    let music, musicLevel=.35;
    let battle, newEncounter=false, battleMix=0, dangerUntil=0, lastMixTime=0;

    let outage=false, fadingOut=false, transitionAt=0, initialPower=1, musicPower=1;
    let musicGain=1, musicSpeed=1;
    function applySpeed(track){
        if(!track || track.playbackRate===musicSpeed) return;
        track.preservesPitch=musicSpeed===1;
        track.playbackRate=musicSpeed;
    }
    function musicCondition(blackout,air,now){
        if(blackout!==fadingOut){
            fadingOut=blackout;
            initialPower=musicPower;
            transitionAt=now;
        }
        const elapsed=Math.max(0,now-transitionAt)/2400;
        musicPower=fadingOut?Math.max(0,initialPower-elapsed):Math.min(1,initialPower+elapsed);
        outage=musicPower===0;
        const recovery=musicPower;
        const low=Math.max(0,1-air/35);
        const pulse=.5+.5*Math.sin(now/410);
        const speed=(.55+.45*recovery)*(1-low*(.18+.09*pulse));
        const gain=recovery*(1-low*(.36+.35*pulse));
        if(speed===musicSpeed && gain===musicGain) return;
        musicSpeed=speed;
        musicGain=gain;
        applySpeed(music);
        applySpeed(battle);
        syncMusic();
    }

    function combatMusic(me,enemies,now){
        if(!music) return;
        let detected=false;
        if(me?.health>0){
            for(const id in enemies){
                const npc=enemies[id];
                if(!npc || npc.isDummy || !(npc.health>0)) continue;
                if(me.id && npc.targetId===me.id && (typeof npcLineBlocked!=='function' || !npcLineBlocked(npc,me))){detected=true;break;}
            }
        }else dangerUntil=0;
        if(detected) dangerUntil=now+1800;
        const danger=me?.health>0 && (detected || now<dangerUntil || (battleMix>0 && me.combatUntil>now));
        const dt=Math.max(.01,Math.min(.25,(now-lastMixTime)/1000));
        lastMixTime=now;
        if(!danger && !battleMix){
            if(battle && !battle.paused) battle.pause();
            return;
        }
        if(!battle){
            if(!tracks.combate.length) return;
            const pickBattle=()=>nextTrack('combate');
            battle=new globalThis.Audio(pickBattle());
            battle.loop=tracks.combate.length===1;
            battle.onended=()=>{battle.src=pickBattle();if(battleMix && !outage && !document.hidden) battle.play().catch(()=>{});};
            battle.volume=0;
        }
        if(danger && newEncounter){
            newEncounter=false;
            battle.src=nextTrack('combate');
        }
        applySpeed(battle);
        if(danger && battle.paused && volume && musicLevel && !battle.error)
            battle.play().catch(()=>{});
        const playing=danger && !battle.paused && !battle.error && battle.currentTime>0;
        battleMix=playing?Math.min(1,battleMix+dt/1.25):Math.max(0,battleMix-dt/2.2);
        if(!danger && !battleMix){
            battle.pause();
            newEncounter=true;
        }
        syncMusic();
    }

    const tracks=globalThis.musicLists || {normal:['refugio','laguna','azoteas','jardines','orbita'].map(t=>'assets/audio/normal/'+t+'.mp3'),combate:['assets/audio/combate/combate.mp3']};
    let stageName='intro';
    const fadeSeconds=7, silenceMs=4000;
    let gapTimer=null, fadeTimer=null, switchAt=null, intro=fadeSeconds;
    const rounds=new Map();
    const samples={};
    let nextUpdate=0, stride=0, voices=0;
    const engines=new Map(), last=new Map();
    // Muestras mono breves compartidas. La posición y la distancia se aplican por máquina.
    const stationClips=new Map();
    function stationClip(kind){
        if(stationClips.has(kind)) return stationClips.get(kind);
        const duration={servoX:.48,servoY:.32,wind:3.6,stone:3,water:3,pumpA:.56,pumpB:.59,crush:.78}[kind];
        const rate=16000,clip=ctx.createBuffer(1,Math.ceil(duration*rate),rate),data=clip.getChannelData(0);
        const tau=2*Math.PI, sin=Math.sin;
        let low=0,slow=0,phase=0,ring=0,previous=0;
        for(let i=0;i<data.length;i++){
            const t=i/rate,u=t/duration,white=2*Math.random()-1;
            low+=.19*(white-low);
            slow+=.035*(low-slow);
            const edge=Math.min(1,t*60,(duration-t)*45);
            if(kind==='servoX'||kind==='servoY'){
                const ramp=Math.min(1,u*6,(1-u)*5);
                phase+=tau*(kind==='servoX'?265:430)*(.42+.58*ramp+.017*sin(t*42))/rate;
                data[i]=edge*(.07*sin(phase)+.03*sin(phase*2)+.012*sin(phase*4)+low*.15);
            }else if(kind==='wind'){
                data[i]=sin(Math.PI*u)**2*(slow*.92+low*.09)*(.87+.13*sin(t*6));
            }else if(kind==='pumpA'||kind==='pumpB'){
                phase+=tau*(kind==='pumpA'?180:265)*(.66+u*.94)/rate;
                data[i]=sin(Math.PI*u)*(.066*sin(phase)+(.19+.31*u)*(low-slow));
            }else if(kind==='water'){
                // Turbina estable: rotor grave, paso de las palas y turbulencia.
                const rotor=tau*96*t+.13*sin(tau*2*u);
                data[i]=.046*sin(rotor)+.033*sin(2*rotor)+.014*sin(6*rotor)
                    +(.165*low+.032*white)*(.91+.09*sin(6*rotor));
            }else if(kind==='stone'){
                // Fricción continua. Excitar la resonancia metálica con ruido filtrado.
                const resonance=1.81*ring-.965*previous+.08*(white-low);
                previous=ring;
                ring=resonance;
                const pressure=.82+.11*sin(tau*5*u)+.07*sin(tau*16*u);
                data[i]=pressure*(.09*low+.024*white+.043*ring+.017*sin(tau*131*t));
            }else{
                data[i]=edge*Math.exp(-t*9)*(.62*low+.15*sin(t*480));
            }
        }
        if(kind==='crush'){
            for(let j=0;j<15;j++){
                const start=Math.floor(data.length*(j+Math.random()*.65)/15*.8);
                const hz=640*(1+Math.random()*1.8);
                for(let i=start;i<Math.min(data.length,start+rate*.17);i++){
                    const t=(i-start)/rate,env=Math.min(1,t*600)*Math.exp(-t*48);
                    data[i]+=env*(.13*sin(tau*hz*t)+(Math.random()-.5)*.55);
                }
            }
        }
        stationClips.set(kind,clip);
        return clip;
    }

    function stationType(item){
        if(item.battery || item.model==='astra-bateria') return 'battery';
        if(item.craftStation || item.model==='astra-mod-forja') return 'printer';
        if(item.recycler || item.model==='astra-recicladora') return 'recycler';
        return {'astra-mod-brote':'wind','astra-mod-mena':'stone','astra-mod-agua':'water',
            'astra-mod-resina':'pump'}[item.model] || (item.renewable?'wind':'motor');
    }

    function stationSource(engine,clip,rate,loop=false){
        const src=ctx.createBufferSource();
        src.buffer=clip;
        src.loop=loop;
        src.playbackRate.value=rate;
        src.connect(engine.out);
        engine.sources.add(src);
        src.onended=()=>{
            engine.sources.delete(src);
            if(engine.retired && !engine.sources.size) engine.out.disconnect();
        };
        src.start(ctx.currentTime,loop?Math.random()*clip.duration:0);
    }

    function stationPulse(engine,t,stroke){
        const kind=engine.kind;
        if(kind==='pump'){
            if(engine.stroke===stroke) return;
            engine.stroke=stroke;
        }else if(t<engine.next) return;
        let clip=kind;
        if(kind==='printer') clip=engine.alternate?'servoY':'servoX';
        if(kind==='pump') clip=stroke%2?'pumpB':'pumpA';
        if(kind==='recycler') clip='crush';
        engine.alternate=!engine.alternate;
        stationSource(engine,stationClip(clip),.91+Math.random()*.18);
        if(kind==='pump') return;
        const gap={printer:1.15,wind:3.95,recycler:.95}[kind];
        engine.next=t+gap*(1+Math.random()*.65);
    }
    // Forma, frecuencia inicial y final, duración, amplitud, retardo.
    const sounds={
        appear:[['noise',320,3700,.85,.21],['sine',98,196,.85,.16],['sine',440,880,1,.09,.09],
            ['sine',1320,1320,1.1,.048,.19],['sine',1760,1760,1.25,.036,.27]],
        breath:[['breath',1,1,2.8,.39]],
        click:[['noise',3200,900,.045,.12],['sine',240,170,.06,.08]],
        tab:[['noise',680,2100,.11,.14],['sine',310,310,.11,.055,.02]],
        close:[['noise',1500,360,.12,.17],['sine',134,91,.12,.09]],
        grab:[['noise',2300,4700,.08,.12],['triangle',285,280,.065,.05]],
        drop:[['noise',1400,400,.09,.18],['sine',165,75,.14,.14]],
        error:[['triangle',95,87,.28,.11],['triangle',102,95,.23,.09],['noise',800,260,.19,.12]],
        step:[['noise',980,240,.12,.13],['sine',105,52,.11,.07]],
        dash:[['noise',280,2900,.31,.38],['noise',1850,180,.43,.28,.08],['sine',106,43,.36,.18]],
        strike:[['noise',2150,330,.16,.29],['sine',153,61,.23,.17,.035]],
        damage:[['sine',144,49,.24,.19],['noise',1900,250,.17,.29]],
        crit:[['triangle',164,82,.28,.09],['sine',112,38,.42,.22],['noise',4600,480,.26,.33]],
        status:[['noise',1440,380,.24,.16],['sine',165,163,.38,.08]],
        heal:[['noise',730,3200,.47,.13],['sine',294,294,.76,.09],['sine',440,440,.85,.08,.09],['sine',587,587,.85,.045,.15]],
        death:[['soul',1,1,2.2,.24],['sine',330,660,1.65,.032,.04],['sine',495,990,1.85,.018,.095]],
        pickup:[['noise',2800,5300,.11,.16],['sine',660,660,.23,.061],['sine',990,990,.21,.042,.05]],
        gold:[['noise',4800,3300,.08,.2],['sine',1210,1210,.31,.078],['sine',1841,1841,.23,.045,.063]],
        xp:[['sine',587,587,.28,.045],['noise',1200,3800,.2,.09]],
        level:[...[147,220,294,440,587].map((f,i)=>['triangle',f,f,1.3,.095,i*.075])],
        build:[['noise',2700,900,.16,.25],['impact',1.2,1.2,.4,.28],['sine',146,55,.33,.22]],
        powerOff:[['powerOff',1,1,1.12,.58],['sine',134,32,1.08,.18,.06],['noise',1850,85,.81,.12,.09]],
        powerOn:[['powerOn',1,1,.65,.47],['noise',490,2600,.32,.14,.93],['sine',49,118,1.18,.14,.95],['triangle',95,213,.84,.05,.96]],
        gateOpen:[['noise',400,3200,.36,.12],['sine',95,165,.22,.04]],
        gateClose:[['noise',2700,260,.36,.12],['sine',130,55,.14,.045,.21]],
        start:[['noise',140,1600,.47,.3],['sine',62,113,.45,.17],['noise',2400,480,.12,.19,.16]],
        mission:[['sine',510,1020,.13,.12],['triangle',1020,1020,.24,.07,.08],['sine',1530,1530,.36,.055,.13]],
        ready:[['sine',440,440,.35,.12],['sine',660,660,.52,.09,.1]]
    };

    // Las claves coinciden con los proyectiles e impactos del editor.
    const air=(from,to,time,level,delay=0)=>['noise',from,to,time,level,delay];
    const tone=(hz,time,level,delay=0,end=hz)=>['sine',hz,end,time,level,delay];
    const crystals=(notes,spacing)=>notes.map((hz,i)=>tone(hz,.58,.065,i*spacing));
    const sparks=[0,.023,.062,.083,.135].map((d,i)=>air(i%2?3700:7200,900,.055,.42,d));
    const effects={
        wardMagic:[tone(560,.48,.14,0,820),tone(1120,.65,.07,.08,1230)],
        wardPhysical:[air(900,240,.2,.22),tone(190,.36,.23,0,92)],
        wardBoth:[tone(210,.5,.16,0,125),tone(840,.65,.12,.04,1080),air(1500,800,.3,.1)],
        kinetic:[air(3200,750,.12,.32),tone(174,.22,.15,0,87),air(800,2650,.24,.19,.038)],
        orb:[tone(196,.48,.13,0,205),tone(294,.46,.08),air(350,1750,.38,.16),tone(588,.36,.062,.072)],
        fire:[air(570,2800,.43,.32),air(2700,530,.42,.21,.07),tone(97,.31,.12,0,66)],
        ice:[air(6200,1600,.25,.18),...crystals([932,1864,2796],.026)],
        bolt:[...sparks,['sawtooth',110,78,.19,.048]],
        solar:[tone(147,.58,.14),tone(220,.55,.1),air(970,4300,.45,.22,.04)],
        void:[tone(98,.68,.19,0,43),air(1500,135,.52,.32),tone(151,.58,.07,0,68)],
        leaf:[air(2300,650,.3,.19),air(920,3400,.29,.15,.081),tone(523,.28,.055)],
        arrow:[air(4100,900,.21,.32),tone(880,.33,.05,0,826)],
        disc:[['triangle',173,164,.41,.1],tone(349,.36,.08,0,319),air(1700,3500,.27,.16)],
        venom:[air(2800,5300,.47,.19),tone(198,.12,.1,0,315),tone(160,.14,.09,.075,264)],
        star:crystals([659,988,1318,1976],.049),
        shard:[...[0,.049,.098].map(d=>air(4100,640,.15,.25,d)),tone(740,.38,.07)],
        pulse:[tone(147,.58,.16,0,89),tone(220,.41,.08),air(800,290,.45,.13)],
        embers:[air(380,1700,.53,.32),air(3700,820,.32,.23,.07),air(5100,1100,.2,.17,.18)],
        frost:[air(5500,2600,.33,.23),...crystals([3136,1568,1175,784],.043)],
        storm:[...sparks,air(4600,610,.32,.37,.12),air(240,83,.58,.55,.14),tone(81,.65,.15,.13,48)],
        bloom:[air(680,2400,.54,.18),...crystals([330,494,659],.085)],
        nova:[tone(110,.88,.19,0,44),tone(165,.79,.11,0,66),air(420,3800,.59,.26),...crystals([880,1320],.09)],
        vortex:[tone(89,.98,.16,0,50),air(1900,270,.58,.32),air(640,2100,.52,.24,.24),air(1500,170,.55,.29,.48)],
        roots:[air(920,180,.29,.33),air(1350,320,.26,.31,.06),air(2200,380,.21,.25,.16),tone(123,.32,.1)],
        holy:[tone(220,1,.12),tone(330,.95,.09),tone(440,1,.07),tone(660,.8,.055,.08)],
        tide:[air(470,2300,.58,.36),air(3100,270,.57,.31,.24),air(780,180,.48,.21,.48)],
        acid:[air(3100,6300,.56,.25),...[137,213,116,249].map((hz,i)=>tone(hz,.105,.095,i*.078,hz*1.64))],
        stars:crystals([1318,1976,988,2637,1568,2349],.063),
        fracture:[air(3200,480,.14,.41),air(1700,530,.18,.33,.05),tone(113,.41,.17,0,49),tone(932,.36,.06,.09)]
    };
    function projectile(data,x,z){
        let style=data.projectileSound;
        if(!style || style==='auto'){
            style=data.projectileFx || 'orb';
            if(style==='orb'){
                if(data.poison>0) style='venom';
                else if(data.heal>0 || data.regen>0) style='leaf';
                else if(data.damageType==='physical') style='kinetic';
            }
        }
        spell(style,x,z,data.projectileSoundSeconds,data.projectileSoundVolume);
    }
    function spell(style,x,z,seconds=0,level=100){
        if(!Object.hasOwn(effects,style)) return;
        const layers=effects[style];
        if(!(seconds>0)) return play('fx:'+style,x,z,layers,0,level);
        // Escalar juntos los retardos y las envolventes sin alterar las frecuencias.
        const length=Math.max(...layers.map(([,,,duration,,delay=0])=>duration+delay));
        const scale=seconds/length;
        play('fx:'+style,x,z,layers.map(([type,from,to,duration,amp,delay=0])=>
            [type,from,to,duration*scale,amp,delay*scale]),0,level);
    }

    // El lanzamiento tiene una envolvente de carga propia.
    const castRise=.6,castFade=.6;
    const quickCasts=new Set(['kinetic','bolt','arrow','fracture']);
    function castSound(style,x,z,seconds=0,level=100){
        if(!Object.hasOwn(effects,style)) return;
        if(!seconds && quickCasts.has(style)) return spell(style,x,z,0,level);
        const duration=seconds>0 ? Number(seconds) : castRise+castFade;
        const rise=duration/2;
        const layers=effects[style].map(([type,from,to,,amp,delay=0])=>
            [type,from,to,duration-delay*rise,amp*.64,delay*rise]);
        play('cast:'+style,x,z,layers,rise,level);
    }

    // Frecuencias del filtro y del resonador, velocidad de giro y amplitud estéreo.
    const channels={
        arcane:[820,147,.65,.19], flame:[1250,81,4.8,.09], glacier:[4100,1175,1.7,.22],
        light:[1850,330,.42,.23], shadow:[420,73,1.1,.54], nature:[1680,392,1.3,.52],
        vortex:[780,92,1.65,.82]
    };
    const charges=new Map();
    function stopCharge(id,completed=false){
        const ch=charges.get(id);
        if(!ch) return;
        charges.delete(id);
        const now=ctx.currentTime;
        if(completed){
            const peak=Math.max(now,ch.start+castRise);
            ch.out.gain.setTargetAtTime(ch.peak,now,castRise*.16);
            ch.out.gain.setTargetAtTime(0,peak,castFade*.23);
            for(const src of ch.sources) src.stop(peak+castFade);
        }else{
            ch.out.gain.setTargetAtTime(0,now,.013);
            for(const src of ch.sources) src.stop(now+.07);
        }
    }
    function charge(id,style,progress,x,z,local,level=100){
        if(!ctx || document.hidden || !volume || !(level>0) || !Object.hasOwn(channels,style)) return stopCharge(id);
        let ch=charges.get(id);
        if(ch && ch.style!==style){stopCharge(id);ch=null;}
        const t=ctx.currentTime;
        if(ch && t<ch.next) return;
        const pos=local?{gain:1,pan:0}:spatial(x,z);
        if(!pos) return stopCharge(id);
        const [band,hz,rate,width]=channels[style];
        if(!ch){
            if(!local && charges.size>=5) return;
            const out=ctx.createGain(),wind=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
            const hum=ctx.createOscillator(),level=ctx.createGain();
            wind.buffer=noise;
            wind.loop=true;
            filter.type='bandpass';
            filter.frequency.value=band;
            wind.connect(filter).connect(out);
            hum.frequency.value=hz;
            level.gain.value=hz>300 ? .19 : .45;
            hum.connect(level).connect(out);
            out.gain.value=0;
            ch={style,out,filter,hum,pan:route(out,pos.pan),sources:[wind,hum],start:t};
            charges.set(id,ch);
            wind.onended=()=>out.disconnect();
            wind.start();
            hum.start();
        }
        ch.next=t+.03;
        const phase=(t-ch.start)*rate*2*Math.PI;
        ch.pan?.setTargetAtTime(pos.pan+width*(1-Math.abs(pos.pan))*Math.sin(phase),t,.024);
        ch.filter.frequency.setTargetAtTime(band*(.86+.49*Math.cos(phase)+.6*progress),t,.025);
        ch.hum.frequency.setTargetAtTime(hz*(1+.13*progress+.02*Math.sin(phase)),t,.03);
        ch.peak=pos.gain*(local ? .105 : .06)*Math.min(1,level/100);
        ch.out.gain.setTargetAtTime(ch.peak*(.4+.6*progress),t,.025);
    }

    // Cada ronda incluye todos los temas. El último tampoco se repite al cambiar de ronda.
    function nextTrack(stage){
        const requested=stage || stageName;
        const group=tracks[requested]?.length?requested:'normal';
        const list=tracks[group];
        if(!list.length) return '';
        const key='astra.rotation.'+group;
        let round=rounds.get(group);
        if(!round){
            let saved;
            try{saved=JSON.parse(localStorage.getItem(key));}catch{}
            round={last:saved?.last,played:new Set(Array.isArray(saved?.played)?saved.played:[])};
            rounds.set(group,round);
        }
        let choices=list.filter(t=>!round.played.has(t));
        if(!choices.length){
            round.played.clear();
            choices=list.length>1?list.filter(t=>t!==round.last):list;
        }
        if(stage && choices.length>1){
            try{
                const previous=localStorage.getItem('astra.music.'+stage);
                choices=choices.filter(t=>t!==previous);
            }catch{}
        }
        const track=choices[Math.floor(Math.random()*choices.length)];
        round.played.add(track);
        round.last=track;
        try{
            localStorage.setItem(key,JSON.stringify({last:track,played:[...round.played]}));
            if(stage) localStorage.setItem('astra.music.'+stage,track);
        }catch{}
        return track;
    }
    function setStage(name){
        if(name==='login') name='intro';
        if(stageName===name) return;
        stageName=name;
        outage=false;
        fadingOut=false;
        initialPower=musicPower=1;
        transitionAt=0;
        musicGain=musicSpeed=1;
        if(!music) return;
        clearTimeout(gapTimer);
        gapTimer=null;
        dangerUntil=battleMix=0;
        if(battle) newEncounter=true;
        battle?.pause();
        advanceTrack(.65,name);
    }

    function characterAppeared(){
        syncMusic();
        play('appear');
    }
    function advanceTrack(fadeIn=fadeSeconds,stage){
        intro=fadeIn;
        switchAt=null;
        music.loop=stageName==='intro';
        music.src=nextTrack(stage);
        syncMusic();
    }
    function changeTrack(){
        if(!music || switchAt!==null) return;
        if(gapTimer!==null){
            clearTimeout(gapTimer);
            gapTimer=null;
        }
        if(music.paused || !music.currentTime) return advanceTrack();
        switchAt=music.currentTime+fadeSeconds;
    }
    function enterRoom(lobby){
        dangerUntil=0;
        const switched=stageName!=='normal';
        setStage('normal');
        if(!ctx) unlock();
        else if(lobby && !switched) changeTrack();
        if(ctx?.state!=='suspended') return play('breath');
        // Si el navegador exige un gesto, evitar que suene después del zoom.
        const start=performance.now();
        ctx.resume().then(()=>{
            if(performance.now()-start<500) play('breath');
        }).catch(()=>{});
    }
    function fadeMusic(){
        const time=music.currentTime||0;
        if(switchAt!==null && time>=switchAt) return advanceTrack();
        if(music.loop && switchAt===null){
            music.volume=volume*musicLevel*musicGain*(1-battleMix);
            return;
        }
        const end=Math.min(music.duration||Infinity,switchAt??Infinity);
        const gain=Math.max(0,Math.min(1,time/intro,(end-time)/fadeSeconds));
        music.volume=volume*musicLevel*musicGain*gain*(1-battleMix);
    }
    function syncMusic(){
        if(!music) return;
        applySpeed(music);
        const muted=outage || document.hidden || !volume || !musicLevel;
        if(battle){
            battle.volume=volume*musicLevel*musicGain*battleMix*.72;
            if(muted) battle.pause();
        }
        if(muted || battleMix===1 || gapTimer!==null){
            music.pause();
            return;
        }
        fadeMusic();
        if(music.paused && !music.error) music.play().catch(()=>{});
    }
    function setVolume(){
        syncMusic();
        if(master) master.gain.setTargetAtTime(volume*effectsLevel,ctx.currentTime,.025);
    }
    function startMusic(){
        if(!globalThis.Audio) return;
        music=new globalThis.Audio(nextTrack('intro'));
        music.loop=stageName==='intro';
        music.onplaying=()=>{
            if(fadeTimer===null) fadeTimer=setInterval(fadeMusic,100);
        };
        music.onpause=()=>{
            clearInterval(fadeTimer);
            fadeTimer=null;
        };
        music.onended=()=>{
            const switching=switchAt!==null;
            switchAt=null;
            music.onpause();
            if(switching) return advanceTrack();
            gapTimer=setTimeout(()=>{
                gapTimer=null;
                advanceTrack();
            },silenceMs);
        };
        syncMusic();
    }
    function unlock(){
        const Audio=globalThis.AudioContext || globalThis.webkitAudioContext;
        if(!Audio || document.hidden || !volume) return;
        if(!ctx){
            ctx=new Audio();
            master=ctx.createGain();
            master.gain.value=volume*effectsLevel;
            master.connect(ctx.destination);
            noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.6),ctx.sampleRate);
            const data=noise.getChannelData(0);
            for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
            for(const [name,pcm,rate] of [['impact',globalThis.astraImpactPCM,24000],['soul',globalThis.astraSoulPCM,16000],['breath',globalThis.astraBreathPCM,16000],
                ['powerOff',globalThis.astraPowerOffPCM,24000],['powerOn',globalThis.astraPowerOnPCM,24000]]){
                if(!pcm) continue;
                const bytes=Uint8Array.from(atob(pcm),c=>c.charCodeAt(0));
                const raw=new Int16Array(bytes.buffer);
                const buffer=ctx.createBuffer(1,raw.length,rate);
                const channel=buffer.getChannelData(0);
                for(let i=0;i<raw.length;i++) channel[i]=raw[i]/32768;
                samples[name]=buffer;
            }
            const pcm=atob(globalThis.astraMotorPCM || 'AA==');
            motor=ctx.createBuffer(1,pcm.length,16000);
            const motorData=motor.getChannelData(0);
            for(let i=0;i<motorData.length;i++) motorData[i]=(pcm.charCodeAt(i)<<24>>24)/128;
        }
        if(!music || music.paused) syncMusic();
        if(ctx.state==='suspended') ctx.resume().catch(()=>{});
    }
    function init(){
        const slider=document.getElementById('sound-volume');
        try { slider.value=localStorage.getItem('astra.volume') ?? slider.value; } catch {}
        slider.oninput=()=>{
            volume=Number(slider.value)/100;
            document.getElementById('sound-value').textContent=slider.value+'%';
            setVolume();
        };
        slider.oninput();
        slider.onchange=()=>{
            try { localStorage.setItem('astra.volume',slider.value); } catch {}
            unlock();
            play('tab');
        };
        const fx=document.getElementById('effects-volume');
        if(fx){
            try{fx.value=localStorage.getItem('astra.effects')??fx.value;}catch{}
            fx.oninput=()=>{
                effectsLevel=Number(fx.value)/100;
                document.getElementById('effects-value').textContent=fx.value+'%';
                setVolume();
            };
            fx.oninput();
            fx.onchange=()=>{
                try{localStorage.setItem('astra.effects',fx.value);}catch{}
                unlock();
                play('tab');
            };
        }
        const musicSlider=document.getElementById('music-volume');
        try { musicSlider.value=localStorage.getItem('astra.music') ?? musicSlider.value; } catch {}
        musicSlider.oninput=()=>{
            musicLevel=Number(musicSlider.value)/100;
            document.getElementById('music-value').textContent=musicSlider.value+'%';
            syncMusic();
        };
        musicSlider.oninput();
        startMusic();
        musicSlider.onchange=()=>{
            try { localStorage.setItem('astra.music',musicSlider.value); } catch {}
        };
        for(const event of ['pointerdown','touchend','keydown','click']) document.addEventListener(event,unlock,true);
        document.addEventListener('visibilitychange',()=>{
            if(document.hidden){ battle?.pause(); music?.pause(); ctx?.suspend().catch(()=>{}); }
            else if(ctx) unlock();
            else syncMusic();
        });
        document.addEventListener('click',e=>{
            const el=e.target.closest('button,.slot,[role="button"],[role="tab"]');
            if(!el || el.disabled) return;
            play(el.matches('.slot')?'grab':el.matches('[role="tab"],[class*="tab"]')?'tab':
                /^(×|cerrar|cancelar)$/i.test(el.textContent.trim())?'close':'click');
        },true);
        document.addEventListener('change',e=>{if(e.target.matches('select,input[type=checkbox],input[type=radio]')) play('tab')},true);
        document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.repeat) play('close')});
        document.addEventListener('dragstart',()=>play('grab'),true);
        document.addEventListener('drop',()=>play('drop'),true);
    }
    function spatial(x,z){
        if(!listener || !Number.isFinite(x) || !Number.isFinite(z)) return null;
        const dx=x-listener.x,dz=z-listener.z,d=Math.hypot(dx,dz);
        if(!(d<14)) return null;
        return {gain:(1-d/14)**2,pan:.94*(dx*rightX+dz*rightZ)/Math.max(2,d)};
    }
    function route(gain,pan){
        if(!ctx.createStereoPanner){ gain.connect(master); return null; }
        const stereo=ctx.createStereoPanner();
        stereo.pan.value=pan;
        gain.connect(stereo).connect(master);
        return stereo.pan;
    }
    function play(name,x,z,layers=sounds[name],rise=0,level=100){
        if(!(level>0)) return;
        if(!ctx || !volume || document.hidden || voices>=32 || !Array.isArray(layers)) return;
        const t=ctx.currentTime;
        if(t-last.get(name)<(name==='error' ? .35 : .065)) return;
        const pos=x===undefined?{gain:1,pan:0}:spatial(x,z);
        if(!pos) return;
        const loudness=pos.gain*Math.min(1,level/100);
        last.set(name,t);
        const pitch=['gold','heal','level','ready','xp','pickup','powerOff','powerOn'].includes(name) ? 1 : .94+Math.random()*.12;
        for(const [type,from,to,duration,amp,delay=0] of layers){
            const start=t+delay, end=start+duration, gain=ctx.createGain();
            let src, tone;
            const sample=type==='impact' || type==='soul' || type==='breath' || type==='powerOff' || type==='powerOn';
            if(sample){
                if(!samples[type]) continue;
                src=tone=ctx.createBufferSource();
                src.buffer=samples[type];
                src.playbackRate.value=from*pitch;
            }else if(type==='noise'){
                src=ctx.createBufferSource();
                src.buffer=noise;
                if(duration>noise.duration) src.loop=true;
                tone=ctx.createBiquadFilter();
                tone.type='bandpass';
                src.connect(tone);
            }else{
                src=tone=ctx.createOscillator();
                src.type=type;
            }
            if(!sample){
                tone.frequency.setValueAtTime(from*pitch,start);
                tone.frequency.exponentialRampToValueAtTime(to*pitch,end);
            }
            gain.gain.setValueAtTime(0,start);
            if(rise>0){
                const peak=amp*loudness;
                gain.gain.linearRampToValueAtTime(peak*.2,start+rise*.15);
                gain.gain.linearRampToValueAtTime(peak,t+rise);
                gain.gain.linearRampToValueAtTime(peak*.24,t+rise*1.48);
                gain.gain.linearRampToValueAtTime(0,end);
                if(type==='noise') src.loop=true;
            }else{
                gain.gain.linearRampToValueAtTime(amp*loudness,start+(name==='death' ? .18 : Math.min(.005,duration*.25)));
                if(sample) gain.gain.setValueAtTime(amp*loudness,start+duration*.65);
                gain.gain.exponentialRampToValueAtTime(.00001,end);
            }
            tone.connect(gain);
            const pan=route(gain,pos.pan);
            if(pan && name==='fx:vortex'){
                for(let i=0;i<=12;i++){
                    const elapsed=duration*i/12;
                    pan.linearRampToValueAtTime(pos.pan+.83*(1-Math.abs(pos.pan))*Math.sin((delay+elapsed)*13),start+elapsed);
                }
            }
            voices++;
            src.onended=()=>{ voices--; gain.disconnect(); };
            src.start(start);
            src.stop(end+.01);
        }
    }
    function update(me,camera,items,meshes,working,now,enemies={}){
        if(!ctx || document.hidden || performance.now()<nextUpdate) return;
        nextUpdate=performance.now()+90;
        if(stageName==='normal' && music){
            musicCondition(typeof shelterAmbient==='function' && shelterAmbient()===0,
                globalThis.Expedition?.oxygenRemaining?.(now)??150,now);
        }
        if(!outage) combatMusic(me,enemies,now);
        const previous=listener;
        listener=me && volume ? {x:me.x,z:me.z}:null;
        const e=camera?.matrixWorld?.elements;
        if(e){ rightX=e[0]; rightZ=e[2]; }
        if(listener && previous && me.health>0 && !me.rush){
            const distance=Math.hypot(me.x-previous.x,me.z-previous.z);
            if(distance<1.6) stride+=distance;
            if(stride>=1.45){ play('step'); stride=0; }
        }else stride=0;

        const nearby=[];
        if(listener && (typeof shelterLightsOn==='undefined' || shelterLightsOn())) for(const id in meshes){
            const item=items[id],loc=item?.location;
            if(!loc || loc.picking || loc.pausedAt || loc.type!=='world') continue;
            const growing=item.renewable && !loc.idle && now>=(loc.startAt||0) && now<loc.readyAt;
            if(!item.battery && !growing && !working.has(id)){
                if(engines.has(id) && item.renewable && !loc.idle && now>=loc.readyAt) play('ready',loc.x,loc.z);
                continue;
            }
            const pos=spatial(loc.x,loc.z);
            if(pos){
                // Suavizar la caída a media distancia y priorizar el trabajo sobre las baterías.
                const gain=pos.gain**.82*(item.battery ? .11 : item.recycler ? .29 : .45);
                nearby.push({id,item,gain,pan:pos.pan});
            }
        }
        nearby.sort((a,b)=>b.gain-a.gain);
        nearby.length=Math.min(8,nearby.length);
        const t=ctx.currentTime;
        for(const [id,engine] of engines){
            if(nearby.some(n=>n.id===id)) continue;
            engine.gain.setTargetAtTime(0,t,.035);
            engine.retired=true;
            for(const src of engine.sources) src.stop(t+.2);
            if(!engine.sources.size) engine.out.disconnect();
            engines.delete(id);
        }
        for(const {id,item,gain,pan} of nearby){
            if(!engines.has(id)){
                const kind=stationType(item),out=ctx.createGain();
                out.gain.value=0;
                const engine={kind,out,gain:out.gain,pan:route(out,pan),sources:new Set(),next:0};
                engines.set(id,engine);
                if(kind==='stone'||kind==='water'){
                    stationSource(engine,stationClip(kind),.98+.04*Math.random(),true);
                }else if(kind==='battery'||kind==='recycler'||kind==='motor'){
                    stationSource(engine,motor,kind==='battery'?1.12:.85,true);
                }
            }
            const engine=engines.get(id);
            if(engine.kind!=='battery' && engine.kind!=='motor' && engine.kind!=='stone' && engine.kind!=='water'){
                const stroke=Math.floor((now-(item.location.startAt||0))*.004/Math.PI);
                stationPulse(engine,t,stroke);
            }
            engine.gain.setTargetAtTime(gain*(engine.kind==='stone' ? .54 : engine.kind==='water' ? .70 : 1),t,.065);
            engine.pan?.setTargetAtTime(pan,t,.065);
        }
    }
    return {init,setStage,play,update,spell,castSound,projectile,charge,stopCharge,changeTrack,enterRoom,characterAppeared};
})();
