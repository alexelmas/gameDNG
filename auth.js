let persistenceReady;
function sessionPersistence() {
    return persistenceReady ||= firebase.auth().setPersistence(firebase.auth.Auth.Persistence.SESSION);
}

function authState() {
    return new Promise((resolve, reject) => {
        const stop = firebase.auth().onAuthStateChanged(user => {
            stop();
            resolve(user);
        }, reject);
    });
}

function profileRef() {
    return db.ref('profiles/' + currentUser.uid);
}

function ownedAccounts() {
    return db.ref('accounts').orderByChild('ownerUserId').equalTo(currentUser.id).once('value');
}

async function openProfile(user, operation) {
    const email = normalizeEmail(user.email);
    const admin = user.uid === ADMIN_UID;
    if (!admin && !user.emailVerified) {
        throw Error('Verifica tu correo y vuelve a iniciar sesión. Si falta el mensaje, usa Reenviar verificación.');
    }
    const ref = db.ref('profiles/' + user.uid);
    let profile = (await ref.once('value')).val();
    if (!profile) {
        profile = { characterCount: 0 };
        await ref.set(profile);
    }
    if (operation !== authOperation || firebase.auth().currentUser?.uid !== user.uid) return false;
    currentUser = { uid: user.uid, id: user.uid, email, characterCount: profile.characterCount || 0 };
    isAdmin = admin;
    myUserId = profile.key;
    return true;
}

function authMessage(error) {
    const messages = {
        'auth/invalid-email': 'Revisa el correo.',
        'auth/invalid-credential': 'Correo o contraseña incorrectos. Si todavía no tienes cuenta, regístrate.',
        'auth/invalid-login-credentials': 'Correo o contraseña incorrectos. Si todavía no tienes cuenta, regístrate.',
        'auth/wrong-password': 'Revisa la contraseña de Firebase.',
        'auth/user-not-found': 'Registra tu correo para continuar.',
        'auth/weak-password': 'Elige una contraseña más segura de al menos seis caracteres.',
        'auth/email-already-in-use': 'El correo ya está registrado. Inicia sesión o recupera tu contraseña.',
        'auth/too-many-requests': 'Demasiados intentos. Vuelve a probar más tarde.',
        'auth/network-request-failed': 'Revisa tu conexión y vuelve a intentar.',
        'auth/requires-recent-login': 'Vuelve a iniciar sesión antes de borrar la cuenta.',
        'PERMISSION_DENIED': 'Firebase no autorizó el acceso al perfil.'
    };
    return messages[error.code] || error.message || 'No se pudo completar la operación.';
}

async function submitAuth(action = authMode) {
    if (typeof action !== 'string') action = authMode;
    const button = document.getElementById('auth-submit');
    if (button.disabled) return;
    const email = normalizeEmail(document.getElementById('email-input').value);
    const input = document.getElementById('password-input');
    const password = input.value;
    if (!email || (!password && action !== 'reset')) {
        setAuthStatus('Completa los datos de acceso.', true);
        return;
    }
    const operation = ++authOperation;
    button.disabled = true;
    input.value = '';
    setAuthStatus('Conectando…');
    const auth = firebase.auth();
    try {
        await sessionPersistence();
        if (action === 'reset') {
            await auth.sendPasswordResetEmail(email);
            setAuthStatus('Si el correo tiene una cuenta, revisa tu bandeja de entrada.');
            return;
        }
        const { user } = action === 'register'
            ? await auth.createUserWithEmailAndPassword(email, password)
            : await auth.signInWithEmailAndPassword(email, password);
        if (!user.emailVerified && user.uid !== ADMIN_UID && (action === 'register' || action === 'verify')) {
            await user.sendEmailVerification();
            await auth.signOut();
            setAuthMode('login');
            setAuthStatus('Te enviamos un enlace. Verifica tu correo y después inicia sesión.');
            return;
        }
        if (!await openProfile(user, operation)) return;
        setAuthStatus('');
        showCharacterPanel();
    } catch (error) {
        if (operation !== authOperation) return;
        if (auth.currentUser && !currentUser) await auth.signOut();
        setAuthStatus(authMessage(error), true);
    } finally {
        if (operation === authOperation) button.disabled = false;
    }
}

async function restoreSession() {
    const operation = authOperation;
    clearLocalSession();
    try {
        await sessionPersistence();
        const user = await authState();
        if (operation !== authOperation) return;
        if (!user) {
            hideGameLoading();
            showAuthPanel();
            return;
        }
        if (!await openProfile(user, operation)) return;
        await resumeCharacter();
    } catch (error) {
        if (operation !== authOperation) return;
        hideGameLoading();
        showAuthPanel();
        setAuthStatus(authMessage(error), true);
    }
}

async function resumeCharacter() {
    const dungeon = sessionStorage.getItem('reset_pending_dungeon_entry');
    const lobby = sessionStorage.getItem('reset_pending_lobby_entry');
    sessionStorage.removeItem('reset_pending_dungeon_entry');
    sessionStorage.removeItem('reset_pending_lobby_entry');
    if (dungeon || lobby) {
        try {
            const entry = JSON.parse(dungeon || lobby);
            const account = await readCharacter(entry.accountKey);
            if (account?.ownerUserId === currentUser.id) {
                pendingDungeonAccount = account;
                if(entry.peer) await startRefugeVisit(account,entry);
                else if (dungeon) await startCharacterInDungeon(account, entry.dungeonId);
                else await startCharacterInLobby(account);
                return;
            }
        } catch (error) {
            console.warn('No se pudo restaurar el personaje.', error.code);
        }
    }
    hideGameLoading();
    showCharacterPanel();
}

async function readCharacter(key) {
    const record = (await db.ref('accounts/' + key).once('value')).val();
    return record && { ...record, key };
}

async function closeGameSession() {
    ++authOperation;
    clearLocalSession();
    sessionStorage.removeItem('reset_pending_dungeon_entry');
    sessionStorage.removeItem('reset_pending_lobby_entry');
    localStorage.removeItem('reset_last_dungeon_id');
    if (myRef) await myRef.update({ online:false, x:null, y:null, z:null, aim:null, brake:null, standYaw:null, charge:null }).catch(() => {});
    if (dungeonMemberRef) await dungeonMemberRef.remove().catch(() => {});
    await firebase.auth().signOut();
    window.location.reload();
}
