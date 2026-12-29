# PBE Dungeons · Nueva generación

## Uso

Abrí index.html en el navegador. Para servir la versión web desde la raíz del proyecto se puede usar `python -m http.server 8000 --bind 127.0.0.1`. Abrí [el juego local](http://127.0.0.1:8000). El juego requiere red para Firebase y las bibliotecas del CDN. No publiques backups, utilidades, scripts de prueba ni archivos de trabajo.

Cada cuenta comparte un lobby entre sus personajes. La bolsa, el equipo y los créditos son por personaje. Desde Mazmorras podés crear una sala, entrar o volver con Mi lobby. Escape alterna el menú y el mundo.

En tu lobby o mazmorra abrí Editar y elegí Suelo o Pixelart. La loseta inicial queda reservada. Cada mapa admite 100 losetas, incluido el origen. Repintar conserva el cupo y borrar lo libera. Un mapa anterior sobre el límite conserva sus casillas. Para ampliar el cupo se puede asignar un entero positivo en `floorAllowances/<id de sala>`. No se cobra por ampliaciones.

Recursos abre la tienda. Arrastrá un artículo a la bolsa para comprarlo y una pila a la tienda para venderla entera. Los precios por defecto son 10 CR y la reventa paga la mitad redondeada hacia abajo. El saldo inicial es de 100 CR. Los valores están en dungeon.js. Arrastrá recursos de la bolsa al mundo para construir o hacé doble clic en una armadura para equiparla. Ceniza cuesta 90 CR completa y viene sin bonificaciones de combate.

## Administración

La alfa usa Firebase Authentication. El administrador entra con la contraseña de Firebase. Los jugadores nuevos deben registrar y verificar su correo. La partida empieza de cero en la rama alpha. Las cuentas y partidas anteriores quedan fuera del juego. Se reutilizan las definiciones del catálogo. No se leen contraseñas anteriores.

El UID administrador debe coincidir en firebase-config.js y database.rules.json. Si se elimina esa identidad hay que actualizar ambos y publicar las reglas de nuevo.

En Editor · Admin se habilitan NPC, modelos, ítems, habilidades, roles y recetas. Creá un NPC, asocialo a un ítem y publicá ese ítem para distribuirlo. Los NPC nuevos son globales y los antiguos se siguen leyendo en su propia sala.

## Límites de esta versión

Las reglas restringen los perfiles, las bolsas, el equipo, los saldos y los lobbies personales por propietario. El estado de combate y las copias de objetos en salas compartidas quedan visibles para jugadores autenticados y verificados. El cliente todavía calcula los precios, los saldos y el cupo de suelo. Antes de aceptar dinero real hay que validar las operaciones en un servidor de confianza.

## Mantenimiento

- `npm test` ejecuta las pruebas locales sin acceder a Firebase.
- `npm run build:assets` regenera los catálogos de mundo. `node assets/armor/build-armor-assets.mjs` regenera las armaduras. Conservá las rutas de los GLB en el servidor. La apertura local usa los catálogos incrustados.
- `python generar_ceniza.py` regenera el cuerpo y el set original, y actualiza ambos catálogos de armadura. Los pivotes se expresan en metros. El personaje mira a +X.
- character.js contiene rig, animación y montaje de piezas. inventory.js mantiene bolsa, equipo y tienda. services.js conecta permisos, transacciones y carga de modelos. gear.js contiene las nueve definiciones de Ceniza.
- Las copias de backups son instantáneas del proyecto local sin incluir backup ni backups. Restaurá en una carpeta vacía. No incluyen la base remota ni datos del navegador.
