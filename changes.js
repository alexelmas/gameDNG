const LocalChanges=(()=>{
    const priorities=['Alta','Media','Baja'];
    let panel,done=false;
    let handle;
    const access={mode:'readwrite'};
    function checkAdmin(){
        if(!isAdmin || firebase.auth().currentUser?.uid!==ADMIN_UID) throw Error('Solo para administradores.');
    }
    // IndexedDB conserva únicamente la referencia al archivo, nunca las tareas.
    async function remember(file){
        if(!globalThis.indexedDB) return;
        return new Promise((resolve,reject)=>{
            const open=indexedDB.open('pbe-local-changes',1);
            open.onupgradeneeded=()=>open.result.createObjectStore('files');
            open.onerror=()=>reject(open.error);
            open.onsuccess=()=>{
                const db=open.result;
                try{
                    const tx=db.transaction('files',file?'readwrite':'readonly');
                    const store=tx.objectStore('files');
                    const op=file?store.put(file,'changes'):store.get('changes');
                    tx.oncomplete=()=>resolve(op.result);
                    tx.onabort=()=>reject(tx.error);
                }catch(error){reject(error);}
                finally{db.close();}
            };
        }).catch(()=>undefined);
    }
    async function link(previous){
        const dialog=document.createElement('dialog');
        dialog.id='local-changes';
        dialog.style.height='auto';
        dialog.setAttribute('aria-label','Vincular cambios locales');
        dialog.innerHTML=`<header><strong>Vincular cambios locales</strong><button aria-label="Cerrar">×</button></header>
            <p>Selecciona el archivo <b>changes.json</b> de la carpeta <b>.local</b> del proyecto y permite leerlo y editarlo.</p>
            <button>Seleccionar changes.json</button><button>Permitir lectura y escritura</button>
            <output role="status"></output>`;
        document.body.append(dialog);
        const [close,choose,allow]=dialog.querySelectorAll('button');
        const status=dialog.querySelector('output');
        let selected=previous,result;
        allow.hidden=!selected;
        close.onclick=()=>dialog.close();
        dialog.onkeydown=e=>e.stopPropagation();
        choose.onclick=async()=>{
            try{
                selected=null;
                allow.hidden=true;
                checkAdmin();
                const [file]=await window.showOpenFilePicker({multiple:false,types:[{description:'Cambios del juego',accept:{'application/json':['.json']}}]});
                if(file.name!=='changes.json') throw Error('Selecciona el archivo changes.json del proyecto.');
                await readRows(file);
                selected=file;
                allow.hidden=false;
                status.textContent='Archivo seleccionado. Autoriza la escritura para continuar.';
                allow.focus();
            }catch(error){status.textContent=error.name==='AbortError'?'Selección cancelada.':error.message;}
        };
        allow.onclick=async()=>{
            try{
                checkAdmin();
                if(await selected.requestPermission(access)!=='granted') throw Error('Falta permiso para editar el archivo.');
                await readRows(selected);
                result=selected;
                dialog.close();
            }catch(error){status.textContent=error.message;}
        };
        try{
            await new Promise(resolve=>{dialog.onclose=resolve;dialog.showModal();});
            if(!result) throw Error('Operación cancelada. No se guardaron cambios.');
            await remember(result);
            return result;
        }finally{dialog.remove();}
    }
    async function readRows(file){
        const raw=await (await file.getFile()).text();
        let rows;
        try{rows=JSON.parse(raw.replace(/^\uFEFF/,''));}catch{}
        const ids=new Set();
        if(!Array.isArray(rows) || !rows.every(row=>Number.isSafeInteger(row?.id) && row.id>0 &&
            !ids.has(row.id) && ids.add(row.id) && typeof row.text==='string' && row.text.trim() &&
            priorities.includes(row.priority) && typeof row.done==='boolean'))
            throw Error('El archivo no tiene el formato de tareas del juego. No se modificó.');
        return {raw,rows};
    }
    async function request(edit,original,source){
        checkAdmin();
        if(!window.showOpenFilePicker) throw Error('Se necesita un navegador con acceso a archivos locales. Prueba Chrome o Edge por HTTPS.');
        handle ||= await remember();
        if(handle && await handle.queryPermission(access)==='granted'){
            try{await handle.getFile();}
            catch(error){
                if(error.name!=='NotFoundError') throw error;
                if(original) throw Error('El archivo se movió. Vuelve a abrir /change para seleccionarlo.');
                handle=null;
            }
        }else handle=await link(handle);
        if(!handle) handle=await link();
        const file=handle;
        if(source && !await file.isSameEntry(source)) throw Error('Cambiaste de archivo. Vuelve a abrir /change.');
        const update=async()=>{
            checkAdmin();
            const {rows,raw}=await readRows(file);
            if(!edit) return rows;
            if(original){
                const row=rows.find(t=>t.id===original.id);
                if(!row || row.text!==original.text || row.priority!==original.priority || row.done!==original.done)
                    throw Error('La tarea cambió. Copia tu texto y vuelve a abrir /change.');
                Object.assign(row,edit);
            }else rows.push({id:rows.reduce((n,t)=>Math.max(n,t.id),0)+1,...edit});
            checkAdmin();
            const stream=await file.createWritable({mode:'exclusive'});
            try{
                await stream.write(JSON.stringify(rows,null,2)+'\n');
                if((await (await file.getFile()).text())!==raw) throw Error('El archivo cambió. Vuelve a intentarlo.');
                checkAdmin();
                await stream.close();
            }catch(error){
                await stream.abort().catch(()=>{});
                throw error;
            }
            return rows;
        };
        return navigator.locks?navigator.locks.request('pbe-local-changes',update):update();
    }
    function show(rows){
        const source=handle;
        panel=document.createElement('dialog');
        panel.id='local-changes';
        panel.setAttribute('aria-label','Cambios locales');
        panel.innerHTML=`<header><strong>Cambios locales</strong><button aria-label="Cerrar">×</button></header>
            <nav><button>Pendientes</button><button>Realizados</button></nav>
            <section></section><output role="status"></output>`;
        document.body.append(panel);
        const tabs=panel.querySelectorAll('nav button'),list=panel.querySelector('section'),status=panel.querySelector('output');
        const dialog=panel,drafts=new Map();
        dialog.onclose=()=>{dialog.remove();if(panel===dialog) panel=null;};
        dialog.querySelector('header button').onclick=()=>dialog.close();
        dialog.onkeydown=e=>e.stopPropagation();
        tabs.forEach((button,i)=>button.onclick=()=>{done=!!i;render();list.scrollTop=0;});
        function render(){
            const pending=rows.filter(t=>!t.done).length;
            tabs[0].textContent='Pendientes · '+pending;
            tabs[1].textContent='Realizados · '+(rows.length-pending);
            tabs.forEach((button,i)=>button.setAttribute('aria-pressed',String(done===!!i)));
            const visible=rows.filter(t=>t.done===done).sort((a,b)=>priorities.indexOf(a.priority)-priorities.indexOf(b.priority)||a.id-b.id);
            list.replaceChildren();
            if(!visible.length) list.textContent=done?'Aún no hay cambios realizados.':'No quedan cambios pendientes.';
            for(const row of visible){
                const form=document.createElement('form');
                form.innerHTML=`<textarea required maxlength="1000" rows="2"></textarea>
                    <footer><strong></strong><select aria-label="Prioridad"></select><button>Guardar</button><button value="move"></button></footer>`;
                const field=form.querySelector('textarea'),priority=form.querySelector('select');
                const draft=drafts.get(row.id)||row;
                field.value=draft.text;
                field.setAttribute('aria-label','Tarea '+row.id);
                form.querySelector('strong').textContent='#'+row.id;
                for(const p of priorities) priority.add(new Option(p,p,false,p===draft.priority));
                form.oninput=()=>drafts.set(row.id,{...row,text:field.value,priority:priority.value});
                form.querySelector('[value=move]').textContent=done?'Reabrir':'Marcar realizada';
                form.onsubmit=async e=>{
                    e.preventDefault();
                    if(!field.value.trim()){status.textContent='Escribe una tarea.';return;}
                    const move=e.submitter?.value==='move';
                    const edit={...row,text:field.value,priority:priority.value,done:move?!row.done:row.done};
                    list.inert=true;
                    status.textContent='Guardando…';
                    try{
                        const updated=await request(edit,row,source);
                        if(panel!==dialog) return;
                        drafts.delete(row.id);
                        rows=updated.map(t=>drafts.has(t.id)?rows.find(r=>r.id===t.id):t);
                        render();
                        status.textContent='Cambio #'+row.id+' guardado.';
                    }catch(error){status.textContent=error.message;}
                    finally{list.inert=false;}
                };
                list.append(form);
            }
        }
        render();
        panel.showModal();
    }
    async function run(text){
        if(text){
            const rows=await request({text,priority:'Media',done:false});
            showToast('Cambio #'+rows.at(-1).id+' guardado en pendientes.','ready');
        }else if(!panel){
            const rows=await request();
            if(!panel && isAdmin && firebase.auth().currentUser?.uid===ADMIN_UID) show(rows);
        }
    }
    return {run};
})();
