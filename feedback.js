(() => {
    const board = document.getElementById('feedback-board');
    const list = document.getElementById('feedback-list');
    const form = board.querySelector('form');
    const input = form.querySelector('textarea');
    const submit = form.querySelector('button');
    const status = form.querySelector('[role=status]');
    let feed;

    function render(snapshot) {
        const rows = [];
        snapshot.forEach(child => {
            const {text, createdAt} = child.val();
            const row = document.createElement('article');
            const time = document.createElement('small');
            time.textContent = new Date(createdAt).toLocaleString('es');
            row.append(time, document.createTextNode(text));
            rows.push(row);
        });
        list.replaceChildren(...rows.reverse());
        if (!rows.length) list.textContent = 'Todavía no hay mensajes.';
    }

    function open(category) {
        document.getElementById('feedback-title').textContent = category === 'bugs' ? 'Bugs' : 'Ideas';
        form.reset();
        const verified = rawDb && firebase.auth().currentUser?.emailVerified;
        submit.disabled = input.disabled = !verified;
        status.textContent = verified ? '' : 'Inicia sesión con un correo verificado para publicar.';
        board.showModal();
        list.scrollTop = 0;
        list.textContent = 'Cargando…';
        if (!rawDb) {
            list.textContent = 'El tablón necesita conexión con Firebase.';
            return;
        }
        feed = rawDb.ref('feedback/' + category).orderByChild('createdAt');
        feed.on('value', render, () => {
            list.textContent = 'No se pudieron cargar los mensajes.';
            submit.disabled = true;
        });
    }

    form.onsubmit = async event => {
        event.preventDefault();
        const text = input.value.trim();
        if (!text || submit.disabled || !feed) return;
        const current = feed;
        input.disabled = submit.disabled = true;
        status.textContent = 'Publicando…';
        try {
            await current.ref.push({text, createdAt: firebase.database.ServerValue.TIMESTAMP});
            if (feed !== current) return;
            form.reset();
            list.scrollTop = 0;
            status.textContent = 'Publicado.';
        } catch {
            if (feed === current) status.textContent = 'No se pudo publicar. Intenta de nuevo.';
        } finally {
            if (feed === current) input.disabled = submit.disabled = false;
        }
    };
    board.onclose = () => {
        feed?.off('value', render);
        feed = null;
    };
    document.getElementById('feedback-close').onclick = () => board.close();
    document.querySelectorAll('[data-feedback]').forEach(button => {
        button.onclick = () => open(button.dataset.feedback);
    });
})();
