// Usar las mismas acciones, enfriamientos y destinos que con teclado y ratón.
(()=>{
    const menu=document.getElementById('mobile-menu'),top=document.getElementById('top-buttons');
    const stick=document.getElementById('move-stick'),knob=stick.firstElementChild;
    function open(value){
        top.classList.toggle('mobile-open',value);
        menu.setAttribute('aria-expanded',String(value));
        menu.textContent=value?'CERRAR':'MENÚ';
    }
    menu.onclick=()=>open(!top.classList.contains('mobile-open'));
    top.addEventListener('click',e=>{if(e.target.closest('button') || e.target===top) open(false);});
    let axis=null,pointer=null;
    function read(e){
        if(e.pointerId!==pointer) return;
        const r=stick.getBoundingClientRect(),x=e.clientX-r.x-r.width/2,y=e.clientY-r.y-r.height/2;
        const d=Math.hypot(x,y),s=Math.min(1,34/Math.max(1,d));
        knob.style.transform='translate('+x*s+'px,'+y*s+'px)';
        axis=d>9 ? [(x+y)/d/Math.SQRT2,(y-x)/d/Math.SQRT2] : null;
        if(!axis && moveTarget && !moveDashSpeed) stopMovement();
    }
    stick.onpointerdown=e=>{pointer=e.pointerId;stick.setPointerCapture(pointer);read(e);};
    stick.onpointermove=read;
    stick.onlostpointercapture=e=>{
        if(e.pointerId!==pointer) return;
        pointer=axis=null;knob.style.transform='';
        if(!moveDashSpeed && moveTarget) stopMovement();
    };
    globalThis.moveByTouch=()=>{
        const p=players[myId];
        if(!axis || !p || p.rush || moveDashSpeed || p.health<=0 || p.stunnedUntil>serverNow()) return;
        if(casting && items[casting.skillId]?.stay) interruptCast();
        moveTarget=new THREE.Vector3(p.x+axis[0],0,p.z+axis[1]);
    };
    function aim(e,start){
        const p=players[myId];
        if(!p || !camera) return;
        const dx=e.clientX-start.x,dy=e.clientY-start.y;
        if(Math.hypot(dx,dy)>10){
            mouseNdc.set(dx/innerWidth*3,-dy/innerHeight*3);
            return;
        }
        const targets=Object.values(enemies).filter(n=>n.health>0 && (!sight || sight.visible(n)) && !npcLineBlocked(p,n));
        const distance=n=>n.id===selectedEnemyId?-1:Math.hypot(p.x-n.x,p.z-n.z);
        const n=targets.sort((a,b)=>distance(a)-distance(b))[0];
        const pos=new THREE.Vector3(n?.x??p.x+Math.cos(p.mesh.rotation.y),n?.y??p.y,n?.z??p.z-Math.sin(p.mesh.rotation.y)).project(camera);
        mouseNdc.set(pos.x,pos.y);
    }
    let shot,drag;
    document.addEventListener('pointerdown',e=>{
        if(e.pointerType!=='touch') return;
        const cell=e.target.closest('.action-slot'),bar=cell?.parentElement;
        if(cell && ['action-bar','consumable-bar'].includes(bar.id) && !document.querySelector('#windows .window:not([hidden])')){
            e.preventDefault();e.stopPropagation();
            const i=Array.from(bar.children).indexOf(cell);
            if(bar.id==='consumable-bar'){useConsumableSlot(i);return;}
            if(shot) return;
            shot={id:e.pointerId,x:e.clientX,y:e.clientY};
            aim(e,shot);beginAim(i);
            return;
        }
        const source=e.target.closest('[draggable=true]');
        if(!source || drag) return;
        drag={id:e.pointerId,source,x:e.clientX,y:e.clientY};
    },true);
    document.addEventListener('pointermove',e=>{
        if(shot?.id===e.pointerId){aim(e,shot);return;}
        if(drag?.id!==e.pointerId) return;
        if(!drag.data && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>9){
            drag.data=new DataTransfer();
            if(!drag.source.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:drag.data}))){
                drag=null;return;
            }
            drag.source.classList.add('touch-drag');
        }
        if(drag?.data) send(e,'dragover');
    },true);
    function send(e,kind){
        const dest=kind==='dragend'?drag.source:document.elementFromPoint(e.clientX,e.clientY);
        dest?.dispatchEvent(new DragEvent(kind,{clientX:e.clientX,clientY:e.clientY,bubbles:true,cancelable:true,dataTransfer:drag.data}));
    }
    function end(e){
        if(shot?.id===e.pointerId){
            if(e.type==='pointerup'){aim(e,shot);releaseAim();}
            else {aimingSlot=null;updateAimCone();}
            shot=null;
        }
        if(drag?.id!==e.pointerId) return;
        if(drag.data){
            if(e.type==='pointerup') send(e,'drop');
            drag.source.classList.remove('touch-drag');
            drag.data.dropEffect=e.type==='pointerup'?'move':'copy';
            send(e,'dragend');
        }
        drag=null;
    }
    document.addEventListener('pointerup',end,true);
    document.addEventListener('pointercancel',end,true);
    document.addEventListener('click',e=>{
        if(e.pointerType==='touch' && e.target.closest('#action-bar .action-slot,#consumable-bar .action-slot') &&
            !document.querySelector('#windows .window:not([hidden])')) e.stopPropagation();
    },true);
})();
