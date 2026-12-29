// Parámetros públicos de la app web de Firebase. No guardar contraseñas aquí.
const AUTH_CONFIG = {
    apiKey: 'AIzaSyBw2G73SZlge65EkZ-BleWbSrte1MwLYLU',
    authDomain: 'reset-707ee.firebaseapp.com',
    projectId: 'reset-707ee',
    appId: '1:698309391306:web:62483df2a715216e901533'
};
const ADMIN_UID = '5rBmbFsyFjYpCcwEoKNjJKZ1tmx1';

// Solo los recursos administrados se comparten entre versiones.
const catalogRoots = new Set(['defs','meta','npcs','items','floorAllowances','craftRecipes']);
function gamePath(path) {
    return catalogRoots.has(path.split('/')[0]) ? path : 'alpha/' + path;
}
