# Índice de cambios (CHANGELOG)

Proyecto: **Diamond Space Sandbox / Juego de Diamantes Online** (Firebase Realtime Database + Three.js, un solo `index.html`).

Cómo leer este índice: cada versión tiene **una frase corta con TODOS los cambios** (incluyendo **qué había antes** y qué hay ahora), **"Qué se hizo"**, **"Sacrificios de autoridad"**, **"Qué NO se hizo / NO se cambió"**, y **"Verificación"**. Historial por versión abajo. Al volver, revisa la versión más nueva.

---

## [1.6.0] — 2026-12-21 — opencode: hitbox/hover con margen, placa con nivel a la izquierda, target fijable con Tab, skill de punetazo y controles flotantes por hover

Frase corta (antes → ahora): antes hitbox y hover por defecto quedaban del tamaño exacto del modelo (el hover se veia solapado), la placa de nombre solo tenia el nombre centrado y ancho, el target se seguia con el cono sin posibilidad de fijarlo, no habia skill cuerpo a cuerpo y los controles flotantes del item estaban siempre visibles siguiendo a pocos frames; ahora hitbox/hover llevan un margen (`DEFAULT_BOX_PAD_MM`), la placa muestra el nivel a la izquierda fuera de una caja ~30% mas angosta, Tab fija el target (solo se dispara a el, resaltado celeste; el seleccionado queda amarillo con brillo), existe un skill PUÑO (golpe con los 2 brazos, sin proyectil) y los controles flotantes solo aparecen cerca + con hover y se ocultan 2 s al quitar el mouse (seguimiento por frame).

Qué se hizo
1. index.html y play.html (`ensureDefaultHitbox`): constante `DEFAULT_BOX_PAD_MM = 30`; el hitbox y la caja hover por defecto se crean `size + 30 mm` (centro igual), para que el hover no se solape con la superficie del modelo.
2. index.html y play.html (`createNameSprite`/`redrawNameSprite`/`setNameHighlight`/`setNameLevel`): la placa de nombre ahora dibuja el nivel ("Nv#") a la IZQUIERDA, fuera de la caja del nombre, y la caja del nombre es ~30% mas angosta (fuente 20px antes 28px, menos relleno). Resaltado: `target` = nombre amarillo + brillo, `locked` = celeste + brillo. El jugador pasa su nivel al crear la placa y `grantXp` la redibuja al subir de nivel (`setNameLevel`).
3. index.html y play.html (resaltado de target): `updateEnemySelectionBars` y `updatePlayerNameHighlights` (cada 200 ms) pintan la placa del enemigo/jugador seleccionado en amarillo y la fijada en celeste (ademas del borde de la barra de vida). Solo redibujan cuando el estado cambia.
4. index.html y play.html (Tab fija target): `lockedTargetId`/`lockedTargetType`; `toggleTargetLock` (tecla Tab, con `preventDefault`) fija el target actual (enemigo primero, luego jugador) o lo libera. Con el target fijado, `updateAimCone` mantiene la seleccion en el y `releaseAim` solo dispara a el (aunque apuntes a otro). `validateLockedTarget` lo libera solo si muere, se desconecta o se aleja mas de `AIM_RANGE * 1.5`.
5. index.html y play.html (skill PUÑO): checkbox `skill-punch` en CREAR SKILL; `createSkill`/`loadSkillIntoForm`/`resetSkillForm` guardan/cargan `punch`. En `fireSkill`, si el skill es `punch`: `startPunchGesture(0.4)` + `applySkillHit` (dano inmediato al objetivo, sin proyectil ni fogonazo). Gesto `startPunchGesture` sincronizado (`players/<id>/punch` + `punchDur`, reglas actualizadas) y pose de punetazo con los DOS brazos en `updatePlayerAnimation` (extension con ligero desfase + inclinacion de torso).
6. index.html y play.html (controles flotantes): `#world-item-controls` solo se ve con un item seleccionado, CERCA (`WORLD_ITEM_UI_RANGE = 7`) y con hover sobre el item o sobre la propia barra (`worldControlsHoverUntil`/`worldControlsMouseOver`); al quitar el mouse se oculta a los `WORLD_CONTROLS_HIDE_MS = 2000` ms. El seguimiento 3D->pantalla pasa a cada frame (`updateWorldItemControlsPosition` en `animate`, antes cada 200 ms) para que no se vea a saltos. `renderUI` dejo de forzar su visibilidad.

Qué NO se hizo / NO se cambió
- Los enemigos no tienen nivel en el modelo de datos, asi que su placa no muestra "Nv#" (el codigo ya lo soporta si alguna vez lo tienen); si la muestran los jugadores.
- El punetazo usa el mismo sistema de objetivo (cono/fijado) que los skills a distancia; el rango lo define el skill (slider Rango). No se agrego "golpeo en area sin objetivo".
- La placa del target (selected-info) sigue en la parte baja de la HUD; lo que se gatingue por hover/cerca es la barra flotante de controles del item colocado.
- No se toco la recoleccion, el dash, las sombras ni el movimiento.

Backup previo
- `backups/20261221_144239_pre_hitbox_placa_puno_tab/`.

Verificación
- Sintaxis inline OK en index.html y play.html; play.html regenerado desde index aplicando solo las diferencias de PLAY_MODE (diff = 35 lineas); sin IDs duplicados; reglas JSON validas (punch/punchDur agregados).

---

## [1.5.9] — 2026-12-21 — opencode: categorias/rareza/nivel en items, HUD simplificado, equipo-cuerpo, slots completos, controles flotantes del item y cono elevado

Frase corta (antes → ahora): antes las categorias de CREAR ITEM eran fijas, las placas mostraban muchas estadisticas, el equipo era una grilla generica, los slots vacios decian "(vacio)" y los controles del item colocado vivian en la placa del target; ahora cada item tiene categoria a mano (se agrupa solo), nivel requerido y rareza, las placas quedan solo con buffs+barra de vida+nivel (stats a EQUIPO), la barra de XP va debajo de las habilidades y mas ancha, el equipo se muestra con forma de cuerpo (cabeza arriba, pecho al medio, hombros/brazos/piernas/pies a los lados, bilaterales en cualquiera de sus 2 celdas), bolsa 20 y contenedores con todos sus slots de capacidad, los items colocados tienen controles flotantes (recoger/rotar/subir/bajar/reposicionar/borrar) sin boton TOMAR, los slots vacios quedan en blanco, el circulo de casteo desaparecio y el cono de apuntado flota sobre el suelo.

Qué se hizo
1. index.html y play.html (CREAR ITEM): campos Categoria (texto libre), Nivel requerido y Rareza; buscador por nombre sobre la lista de items. Las categorias se agrupan automaticamente: si el item tiene categoria escrita se usa esa, si no cae a la deteccion anterior (Contenedores/Armaduras/Recolectables/Con modelo 3D/Sin modelo). Persisten en defs/items (reglas actualizadas).
2. index.html y play.html (restriccion de nivel): `canUseItemByLevel` bloquea equipar/colocar en equipo items con nivel requerido mayor al del jugador (toast). El tooltip muestra rareza, nivel requerido, categoria y TODOS los atributos del item (vida, dano, construccion, recoleccion, apilable, contenedor, conversion al recolectar, spawn de NPC, effects de skill, armadura, modelo, forma, posicion).
3. index.html y play.html (HUD): la placa del jugador y la del target quedan con buffs, nombre, barra de vida (llena/verde con texto hp/max) y nivel (jugador/target); las estadisticas (Dano/Defensa/Vel.Mov) pasaron a la ventana EQUIPO; la barra de XP se movio debajo de la barra de habilidades con ancho mayor (fuera de la caja del jugador). Las placas conservan posicion entre recargas (localStorage `panel_pos_*`).
4. index.html y play.html (EQUIPO-cuerpo): 18 celdas con forma de cuerpo (cabeza arriba; hombros/pecho; brazos/mochila/brazos; brasalete/arma; piernas; pies). Solo entran piezas de armadura y solo en celdas compatibles con su parte; las bilaterales (hombros, brazos, piernas, pies) aceptan cualquiera de sus 2 celdas y la pieza se ve en los dos lados (applyArmor ya reemplaza ambos huesos). Al ocupar una celda, la pieza anterior se mueve a otra celda compatible o a la bolsa.
5. index.html y play.html (slots): bolsa = 20 espacios siempre visibles; contenedores = todos los slots de su capacidad (`containerSlots` ahora es capacidad 0-99, el panel muestra la capacidad completa y los drops respetan el tope); equipo = 18 celdas siempre visibles; los slots vacios ya no dicen "(vacio)" (quedan en blanco, sin tooltip). La recogida sigue siendo la unica via para meter items del mundo al inventario (fuera boton TOMAR; las armaduras al clic tambien usan el flujo de recoleccion).
6. index.html y play.html (controles flotantes): barra `#world-item-controls` que flota sobre el item colocado (proyeccion 3D->pantalla cada 200 ms) con RECOGER, rotar -15/+15, subir/bajar 0.25, REPOSICIONAR y borrar. Reposicionar: activa modo y el proximo clic izquierdo en el suelo mueve el item (snap a grilla si no es armadura/NPC, exige losetas); Esc cancela.
7. index.html y play.html (visual): fuera el anillo blanco de alcance que aparecia mientras se casteaba (`castRangeRing`); el cono de apuntado se eleva `AIM_CONE_LIFT = 0.35 m` sobre el suelo (se aplica despues de deformarlo al terreno).
8. `database.rules.json`: campos `category`, `levelReq`, `rarity` en defs/items.

Qué NO se hizo / NO se cambió
- El trade sigue con 8 slots de oferta; el shop sigue mostrando todas las definiciones publicadas.
- La restriccion de nivel aplica a EQUIPAR (uso); no bloquea tener el item en la bolsa.
- No se toco la recoleccion/conversion, el dash, las sombras ni el movimiento.

Backup previo
- `backups/20261221_052620_pre_categorias_hud_slots/`.

Verificación
- Sintaxis inline OK en index.html y play.html; play.html regenerado desde index aplicando solo las 20 diferencias de PLAY_MODE (diff = 35 lineas, solo PLAY_MODE); sin IDs duplicados; reglas JSON validas; referencias muertas (stat-health/selected-damage/take-item/selected-world-tools/castRangeRing) = 0.

---

## [1.5.8] — 2026-12-21 — opencode: stacks por unidad (dividir montones) y sombras reales en el mundo

Frase corta (antes → ahora): antes arrastrar un ítem apilable (ej. Pasto x3) movía/consumía TODO el montón a bolsa/equipo/contenedor/oferta/suelo; ahora el arrastre normal mueve **1 unidad**, Shift arrastra el montón entero y clic derecho separa la cantidad que elijas en un montón nuevo (para dar 2 de 6 a un amigo: clic derecho → 2, y arrastrás ese montón a la oferta). Además el mundo ahora tiene sombras reales (mapa de sombras que sigue al jugador) en personajes, enemigos y objetos.

Qué se hizo
1. index.html y play.html (`stackQuantity`, `requestedStackAmount`, `handlePartialStackDrop`): el payload de arrastre lleva `amount` (1 normal, todo con Shift). Si amount < montón, el drop crea un montón nuevo con esa cantidad en el destino (bolsa/equipo/contenedor/oferta/suelo) y descuenta solo eso del origen, todo en una escritura; si el destino no tiene espacio o no alcanza, no se consume nada. Merge a stacks existentes suma solo `amount`.
2. index.html y play.html (`splitStackInPlace` + clic derecho en slots): separa N unidades en un montón nuevo (bolsa libre o slot siguiente del contenedor) con prompt de cantidad; el tooltip de los montones lo indica.
3. index.html y play.html (drop al suelo): soltar un montón parcial coloca solo `amount` y descuenta el resto del origen vía `placeItemInWorld(..., extraUpdates)`; `placeItemInWorld` ahora graba `stackCount` en el mundo. La recogida que convierte 1 en 3 (ej. Pasto) no cambia.
4. CRAFT sin cambios de consumo: `planCraftConsumption` ya descuenta exactamente el `count` de cada ingrediente (parcial sobre stacks, ej. necesita 1 de Pasto x3 → quedan x2).
5. Sombras (index/play): `renderer.shadowMap` PCFSoft + `dirLight.castShadow` (1024², cámara ±34 que sigue al jugador en `animate`), suelo `MeshStandardMaterial` que recibe, y `enableShadows()` en personajes/armadura, enemigos e items del mundo (excluye hitbox/hover/pintura/overlays). El editor 3D ya tenía sombras propias y no se tocó.

Qué NO se hizo / NO se cambió
- Arrastrar desde el shop/definiciones o hechizos no se divide (cantidad 1 o el montón entero con Shift donde aplica).
- La recolección/conversión (1 → N) y el CRAFT siguen como estaban; el split es solo de montones del jugador.

Backup previo
- `backups/20261221_045638_pre_split_stacks_sombras/`.

Verificación
- Sintaxis inline OK en index.html y play.html; conteos de helpers idénticos en ambos; diff index↔play = 35 líneas (solo PLAY_MODE).

---

## [1.5.7] — 2026-12-21 — opencode: enemigos dentro del suelo, contenedor solo si containerSlots > 0 y sistema de creación/CRAFT

Frase corta (antes → ahora): antes los enemigos caminaban sin mirar si había loseta pintada y cualquier item del mundo seleccionado mostraba panel de contenedor aunque `containerSlots = 0`; ahora todo paso/spawn/patrulla/empuje enemigo exige loseta y el contenedor solo aparece (y acepta drops) en items con `containerSlots > 0`. Además el Builder ganó CREAR COMBINACION (nombre + item destino + repetidor de ingredientes con cantidad, guardado en Firebase) y el jugador tiene botón CRAFT: lista las combinaciones, autocompleta slots con lo que hay en la bolsa y, si alcanza, el resultado aparece arrastrable a bolsa/equipo/contenedor/trade/barra/suelo consumiendo los ingredientes al soltar.

Qué se hizo
1. index.html y play.html (`enemyCanStand`, `npcNextStep`): el paso directo y los rodeos locales exigen `hasFloorAt` (solo si el enemigo ya está en el vacío se le permite moverse para volver). El spawn se reubica a la loseta pintada más cercana (o no spawnea si no hay suelo) y los objetivos de patrulla se sanitizan a suelo; los empujes por contacto tampoco sacan a nadie del suelo.
2. index.html y play.html (`isContainerItem`, `updateContainerPanel`, `renderUI`, `handleDrop`): predicado único `Number(item.containerSlots) > 0`. El panel `#container-panel` solo se muestra en contenedores reales y el drop a `zone === 'container'` rechaza cualquier otro item (el campo 0 ya no muestra contenedor).
3. index.html y play.html (Builder → CREAR COMBINACION, `craft-builder-panel`): nombre, item destino (select de definiciones) y repetidor de ingredientes (select + cantidad por fila, AGREGAR INGREDIENTE). GUARDAR persiste en `craftRecipes/<id>` ({id,name,resultId,ingredients,creatorId,createdAt}) con lista editable/borrable. El destino no puede ser ingrediente de su propia receta.
4. index.html y play.html (botón CRAFT, `craft-panel`): lista de combinaciones con estado LISTO/FALTAN; al click se autocompletan los slots de ingredientes con `en bolsa/necesita`. Si alcanza, el resultado aparece a la derecha como slot arrastrable; al soltar se aplica el consumo en una sola actualización y se crea la instancia en el destino.
5. Destinos del resultado (`craftToZone`/`craftToWorld` + interceptaciones en `handleDrop`/`handleActionDrop`/drop al suelo): bolsa (merge si apilable), equipo, contenedor real, trade (oferta), barra de habilidades (solo hechizos, suplantando como antes) y suelo vía `placeItemInWorld(..., extraUpdates)` con el consumo en la misma escritura. Si al soltar ya no alcanza o el destino no tiene espacio, no se consume nada.
6. `database.rules.json`: nodo `craftRecipes` con validación de id/name/resultId e ingredientes {defId,count 1..999}.

Qué NO se hizo / NO se cambió
- Los ingredientes se consumen SOLO desde la bolsa (no equipo/contenedores); el resultado siempre es 1 unidad por creación (si es apilable y ya hay stack en destino, suma 1).
- El jugador sigue sin rutas A*: el CRAFT no calcula caminos, solo verifica cantidades.
- No se tocó la IA de persecución/ataque más allá del suelo, ni el shop como destino del resultado.

Backup previo
- `backups/20261221_043442_pre_enemigos_contenedores_craft/`.

Verificación
- Sintaxis inline OK en index.html y play.html; reglas JSON válidas; sin IDs duplicados; diff index↔play = 35 líneas (solo PLAY_MODE).

---

## [1.5.6] — 2026-12-21 — opencode: movimiento local cinemático simple (sin trayectorias en Firebase), multijugador solo por posición

Frase corta (antes → ahora): antes cada movimiento era un objeto con puntos, distancias, `startAt` y velocidad que viajaba a Firebase, se rebased/sincronizaba y el propio cliente podía pisarse con ecos viejos al tocar un hitbox; ahora el jugador se mueve solo localmente por velocidad y `dt`, la colisión se resuelve por deslizamiento en el mismo frame y Firebase solo retransmite `x/y/z` para dibujar a los demás (items y mundo siguen compartidos).

Qué se hizo
1. index.html y play.html (`setMoveTarget`, `startDash`, `updateMovement`): fuera `me.move`, `rebaseMove`, `remainingWaypoints`, `traveledDistance` y `positionAlongMove`. El destino vive solo en variables locales (`moveTarget`, velocidad/duración del dash). Cada frame se integra `velocidad * dt`, se prueban el paso completo y los ejes por separado, y solo se acepta un punto caminable (sin hitbox y con loseta; con rescate de vacío únicamente si ya estás en el vacío). Si no hay avance, se frena limpio.
2. index.html y play.html (`syncMyPosition`): la red solo publica `x/y/z` (100 ms caminando, 33 ms en dash, forzado al parar). Ya no se escribe ni se lee el campo `move` en ningún camino (click, dash, deslizamiento, parada, respawn ni onDisconnect).
3. index.html y play.html (`syncPlayerFromDb`): el jugador propio ya no restaura trayectorias devueltas por la DB; los remotos solo actualizan `targetX/Y/Z` desde `x/y/z` y se interpolan como antes. `addPlayer` ya no guarda `move`.
4. index.html y play.html (`blockedByHitbox`): guarda de geometría nula y caja reutilizable (`hitboxScratchBox`), sin clonar `Box3` por chequeo.

Qué NO se hizo / NO se cambió
- Firebase sigue siendo la fuente compartida de items, mundo, inventario, trades, efectos y posiciones publicadas para renderizar a los demás; solo salió el objeto de trayectoria de cada jugador.
- No se tocó la IA de enemigos, el sistema de recogida/colocación, el dash como skill (sigue siendo un impulso local hacia el destino) ni la restricción de suelo (el borde se comporta como hitbox común).
- La posición remota se sigue suavizando por red; un cliente modificado puede falsear su posición (aceptado en este sandbox, como pidió el usuario).

Backup previo
- `backups/20261221_041059_pre_movimiento_local_cinematico/`.

---

## [1.5.5] — 2026-12-21 — opencode: fix de la esquina diagonal (el personaje entraba al hitbox y el juego se congelaba)

Frase corta (antes → ahora): antes, al chocar con un hitbox en diagonal justo en una esquina, cada eje por separado parecia libre y el codigo movia al personaje a la posicion COMBINADA (bloqueada), metiendolo dentro del hitbox: desde ahi los enemigos que lo rodeaban no encontraban angulo libre y el juego quedaba congelado hasta clickar afuera; ahora en ese caso se mueve UN solo eje (el de mayor avance) y el personaje nunca entra al hitbox: se toca y se desliza, sin freeze.

Qué se hizo
1. index.html y play.html (`updateMovement`): en el deslizamiento, si `freeX` y `freeZ` son ambos verdaderos (cada eje libre) pero la diagonal esta bloqueada, se elige un unico eje (el de mayor desplazamiento) en vez de asignar `me.x = pos.x; me.z = pos.z` (la posicion bloqueada). Se mantiene el resto: frenado sin avance, rescate solo en el vacio, guard de llegada y colision por deslizamiento.
2. Causa del congelado confirmada: el personaje quedaba DENTRO del margen del hitbox; los NPCs que lo rodeaban devolvian `blocked: true` (sin angulo libre) y se quedaban quietos; la UI (DOM/Firebase) seguia viva porque no depende del loop 3D. Al clickar afuera se reemplazaba el move y el personaje salia.

Qué NO se hizo / NO se cambió
- No se refactorizo la autoridad de posiciones: en este juego las posiciones YA son autoritativas del cliente (cada cliente escribe su propio x/y/z; Firebase solo las almacena y retransmite). Firebase no calcula posiciones, asi que no hay nada autoritativo de mas que quitar: la idea de "solo items y mundo" ya es el estado real.
- No se toco la IA de enemigos, el dash, la recogida ni el movimiento directo sin rutas.

Backup previo
- `backups/20261221_040558_pre_esquina_diagonal/`.

---

## [1.5.4] — 2026-12-21 — opencode: movimiento natural directo (fuera rutas A* y avisos), colision por deslizamiento como hitbox comun

Frase corta (antes → ahora): antes el jugador calculaba una ruta A* para rodear obstaculos y recibia toasts de "no hay suelo"/"no hay camino"; ahora va directo al punto clickado, sin rutas ni avisos, y la colision se comporta como un hitbox comun: se puede tocar y se desliza por la superficie, se frena limpio sin avance, y el juego no se clava.

Qué se hizo
1. index.html y play.html (`setMoveTarget`): revertido al movimiento directo (linea recta al punto) — fuera la ruta A* y los dos toasts ("Ahi no hay suelo..." / "No hay camino ahi..."). El vacio y los obstaculos se resuelven en movimiento, no en el click: se camina hacia el punto y la colision frena/desliza en el borde.
2. index.html y play.html: `npcPath` y `npcLineBlocked` vuelven a su forma original (quedan como estaban antes de la 1.5.2: codigo muerto sin llamadores, chequeos solo de hitbox) — se revirtieron los parametros `maxSteps`/`margin` y el chequeo de vacio.
3. Se CONSERVA la colision por deslizamiento de la 1.5.3 (tocar y deslizar por eje libre, frenado limpio sin avance, rescate solo en el vacio, sin teletransporte al destino bloqueado) y el guard de `pos.done`.

Por que no se refacto el core: el sistema de movimiento (move con puntos + interpolacion por tiempo + resolucion de colision por frame) resulto estable con los fixes de 1.5.1-1.5.3 (throttle de escrituras, sin escapatoria de hitbox, guard de llegada); el experimento de rutas era lo unico que agregaba complejidad artificial, y afuera queda el comportamiento pedido.

Qué NO se hizo / NO se cambió
- La restriccion de vacio sigue (no se camina sin loseta): el borde se comporta como un hitbox comun (se toca, se desliza o se frena) — sin avisos.
- No se toco la IA de enemigos, el dash, ni la recogida.

Backup previo
- `backups/20261221_035347_pre_movimiento_natural/`.

---

## [1.5.3] — 2026-12-21 — opencode: colision honesta por deslizamiento (tocar y deslizar), fuera la escapatoria de hitbox que causaba el congelado de enemigos

Frase corta (antes → ahora): antes la escapatoria "ya estoy en zona prohibida" desbloqueaba toda colision al tocar un hitbox (se podia entrar/atravesar "ingeniándolaselas") y los enemigos enjambre alrededor del jugador inalcanzable quedaban congelados (npcNextStep sin angulo libre); ahora tocar un hitbox es simplemente tocar y DESLIZARSE por la superficie (nunca se atraviesa, se entra ni se clava), el frenado es limpio cuando el deslizamiento no produce avance, y el rescate de zona prohibida queda solo para el vacio (suelo borrado debajo).

Qué se hizo
1. index.html y play.html (`updateMovement`): la escapatoria `meForbidden` (hitbox O vacio) queda reducida a `meInVoid` (solo vacio) — un hitbox ya no desbloquea la colision: el paso bloqueado siempre se resuelve con deslizamiento por eje libre (`freeX`/`freeZ`) o frenado.
2. index.html y play.html: si el deslizamiento no produce avance (choque de frente o rincon: `nx≈me.x && nz≈me.z`) se `stopMovement()` de inmediato — antes el move seguia "remando" contra el obstaculo frame a frame (rebase) hasta agotar el tiempo del move.

Causa raiz del "npc y todo se queda quieto": con la escapatoria, el jugador podia quedar DENTRO del margen de un hitbox (colision desactivada); los enemigos lo enjambren, `npcNextStep` no encontra angulo libre y devolvia `{blocked:true}` (quedan quietos) — la UI (DOM/Firebase) seguia viva porque no depende del loop 3D. Al no poder entrar ya al hitbox, el enjambre congelado no puede ocurrir. Si un item se coloca encima del jugador: se sale deslizando (margen pequeno) o se borra el item desde su panel (el caso grande).

Qué NO se hizo / NO se cambió
- No se toco la IA de enemigos (`npcNextStep` sigue con rodeo local + `blocked:true`), las rutas A* del jugador (1.5.2) ni el dash.
- El rincon genuino (sin eje libre) sigue frenando: no hay hacia donde deslizar.

Backup previo
- `backups/20261221_034514_pre_colision_deslizamiento/`.

---

## [1.5.2] — 2026-12-21 — opencode: rutas A* del jugador para no clavarce con hitboxes/bordes, fin del teletransporte al destino bloqueado, gesto de manos que si se corta y popup sin recorte

Frase corta (antes → ahora): antes el jugador se quedaba clavado al tocar un hitbox o llegar al borde del suelo (aunque el destino fuera rodeable) y, al "completar" el movimiento, se teletransportaba al destino aunque estuviera bloqueado o en el vacio; el gesto de manos seguia sonando al interrumpir la recogida y el texto "Pasto x3" salia recortado; ahora el jugador calcula ruta A* para rodear obstaculos y vacio cuando el camino recto no esta libre, el vacio insalvable avisa con toast, ya no se teletransporta a destinos bloqueados, el gesto de manos se corta al cancelarse y el popup dimensiona el canvas al texto.

Qué se hizo
1. index.html y play.html (rutas del jugador): `setMoveTarget` — si el destino esta en el vacio, toast "Ahi no hay suelo: el vacio es intransitable." y no se mueve; si el camino recto esta bloqueado (hitbox o vacio), ruta A* (`npcPath`, antes codigo muerto sin llamadores) con limites amplios (2200 pasos, margen 40) y waypoints simplificados por linea de vista; sin ruta, toast "No hay camino ahi...". El move multi-punto ya lo soportaba `positionAlongMove`.
2. index.html y play.html: `npcPath` gana `maxSteps`/`margin` por parametro (defaults 420/18) y evita celdas sin loseta (`hasFloorAt`); `npcLineBlocked` (solo la usaba `npcPath`) tambien cuenta el vacio como bloqueo. Los enemigos NO cambian (siguen con `npcNextStep`: movimiento libre + rodeo local).
3. index.html y play.html (teletransporte al destino): en `updateMovement`, al `pos.done` el jugador solo se coloca en el destino si este sigue libre (hitbox y suelo); si termino bloqueado, se queda donde este. Esto evitaba quedar dentro de un hitbox o en el vacio al "llegar" a un destino inalcanzable.
4. index.html y play.html (gesto de manos): `cancelMyPickup` limpia `handsWorkAt`/`handsWorkDur` locales y escribe `handsWork: null` (los remotos dejan de verlo al instante) — antes el gesto de "formar algo con las manos" seguia el tiempo completo aunque la recogida se cancelara al moverse.
5. index.html y play.html (popup recortado): `spawnDamageNumberSprite` dimensiona el canvas al ancho del texto (`measureText` + padding, minimo 160) con escala proporcional del sprite y `generateMipmaps=false` (canvas NPOT) — "Pasto x3" y nombres largos ya no se cortan como dentro de una mascara.

Qué NO se hizo / NO se cambió
- Los enemigos siguen sin rutas (rodeo local de `npcNextStep`); la restriccion de vacio es solo del jugador.
- El dash sigue en linea recta (corto; si choca, se desliza/se detiene con la logica existente).
- No se toco la camara, la seleccion ni el resto del movimiento (slide, freno, dash).

Backup previo
- `backups/20261221_031557_pre_rutas_jugador/`.

---

## [1.5.1] — 2026-12-21 — opencode: recogida de a un item (se cancela al moverse y cambia de item), popup "Pasto x3" sobre el nombre, fin del trancado con hitboxes, vacio con estrellas y caminar solo sobre suelo pintado

Frase corta (antes → ahora): antes se podian iniciar varias recogida a la vez, al tocar un objeto con hitbox el jugador quedaba trancado (cualquier paso choca con el margen), el vacio era negro plano se podia caminar por el y no habia feedback de items recibidos; ahora se recoge de a UN item a la vez (moverse o dash cancela la recogida, y recoger otro item la sustituye), al tocá un hitbox se puede salir de el, el vacio tiene un fondo plano de estrellas tipo espacio exterior, al recibir items al recoger aparece "Pasto x3" flotando arriba del nombre del jugador y NO se puede caminar donde no hay loseta pintada (con escapatoria: si quedas en el vacio, puedes moverte para volver al suelo).

Qué se hizo
1. index.html y play.html (recogida exclusiva): nuevo `cancelMyPickup()` — cancela la recogida activa del jugador (restaura el location del item, como el path de bolso lleno). Se llama en `startPickup` (pasar a recoger otro item sustituye a la anterior: se recoge de a uno) y en `setMoveTarget`/`startDash` (moverse cancela la recogida en curso).
2. index.html y play.html (popup de items): `spawnPickupReceived(name, count)` — reusa `spawnDamageNumberSprite` (flota y se desvanece, local, sin escribir en la DB) para mostrar "Pasto x3" (o solo el nombre si es 1) ~0.35 por encima de la placa del nombre, en verde claro. Se dispara en las 3 ramas del loop de recogida de 500 ms: conversion (nombre del destino x `amount`), fusion a pila (nombre x `stackCount`) y recogida normal (nombre).
3. index.html y play.html (trancado con hitboxes): (a) escapatoria en `updateMovement` — si la posicion ACTUAL del jugador ya esta bloqueada por un hitbox (lo esta tocando), el choque no se aplica y se permite moverse para salir (antes todo paso hacia afuera choca con el margen de 0.35 y el movimiento moria: trancado); (b) el path de deslizamiento ya no reescribe `move`+posicion cada frame a Firebase ( throttle a 50 ms con `lastUpdate`) — antes saturaba las escrituras y el movimiento se sentia pegado; (c) `blockedByHitbox` descarta de entrada los items a mas de 14 unidades (recorria TODAS las mallas del mundo en cada llamada, 3-4 veces por frame).
4. index.html y play.html (vacio espacial): `makeSpaceBackground()` genera un canvas 1024x1024 negro con 420 estrellas (tamaños/brillos aleatorios, leve tinte azulado) y `scene.background` pasa de color negro plano a esa textura — fondo FIJO de pantalla: no se mueve con el jugador (el espacio es inmenso), como pidieron.
5. index.html y play.html (caminar solo sobre suelo): nuevo `hasFloorAt(x, z)` (loseta pintada en `floorTiles` por celda de `CELL_SIZE`). En `updateMovement` el bloqueo unifica hitbox + vacio: si el paso entra al vacio (sin loseta), se desliza por el eje con suelo o se detiene en el borde (nunca se atraviesa el vacio); mismo dash/frenado que con hitboxes. Escapatoria (confirmada con el usuario): si la posicion actual ya esta en zona prohibida (tocando un hitbox o parado en el vacio — p.ej. le borraron el suelo debajo), el bloqueo no aplica y se puede mover para volver. Los enemigos/NPCs conservan su movimiento actual (la restriccion es del jugador).

Qué NO se hizo / NO se cambió
- El popup de recogida es local (no se sincroniza por la DB): es feedback personal de quien recoge.
- La restriccion de suelo no aplica a enemigos/NPCs ni a proyectiles.
- Los `confirm()` de borrado siguen siendo dialogs del navegador.

Backup previo
- `backups/20261221_020836_pre_seleccion_placas/` (snapshot anterior a las tandas 1.5.0/1.5.1; para 1.5.1 no se tomo uno aparte: los cambios son aditivos y quedaron verificados con chequeo de sintaxis + diff index/play).

---

## [1.5.0] — 2026-12-21 — opencode: borde dorado al seleccionar enemigo, placas sin saltos, gesto de buff durante el casteo, manos al recoger/colocar, espaciadora frena, toasts, recogida por cercania y ANIM fuera del codigo

Frase corta (antes → ahora): antes la seleccion de enemigo marcaba un contorno de aristas cyano (no gusto) y las placas de los enemigos saltaban arriba y abajo todo el tiempo; ahora la barra de vida del enemigo seleccionado lleva BORDE DORADO, las placas dejaron de pelear entre dos sistemas de posicion, el gesto del reloj arranca al casteear el buff y dura lo del casteo, recoger/colocar items tiene un gesto de "formar algo con las manos", la espaciadora frena en el lugar con animacion, recoger exige cercania (4 m), los 16 alert del navegador son toasts dentro del juego, y la ventana ANIM (boton, HTML, handlers, funciones, schemas y CSS) se quito del codigo manteniendo los valores de animacion actuales (RUN_TUNE/ARMOR_TUNE se cargan igual de localStorage/meta-tune).

Qué se hizo
1. index.html y play.html (seleccion de enemigo): fuera el contorno de aristas (`buildEnemyOutline`/`removeEnemyOutline`/`updateSelectedEnemyOutline` y sus llamadas); `updateHealthBar` acepta `borderColor` y la barra del enemigo seleccionado se repinta con borde dorado `#ffd700` (nuevo `updateEnemySelectionBars` en el tick de 200 ms + `lastSel` en `updateEnemyMeshes` para no esperar eventos del enemigo).
2. index.html y play.html (bug de placas): se elimino el bloque `labelY/barY` que `updateEnemyMeshes` re-aplicaba a las placas del enemigo en cada evento (2.1/2.55 y 1.8/2.25) peleando con `applyPlateOffsets` (1.85/1.6) cada 200 ms — causa de los saltos. Las placas las mueve solo el sistema comun.
3. index.html y play.html (gesto de buff): arranca en `beginAim` (al casteear) con `startBuffGesture(dur)` durando lo del casteo (`buffCastDur`, sincronizado) o `BUFF_CAST_TIME` si es instantaneo; `fireSkill` ya no lo dispara. El gesto termina cuando el buff se aplica.
4. index.html y play.html (gesto de manos): `startHandsGesture` — las dos manos "formando algo" frente al pecho con amasado alternado (`handsWork`/`handsWorkDur` sincronizados); se usa en `startPickup` (dura lo del proceso o 0.6 s) y en `placeItemInWorld` (0.6 s al colocar).
5. index.html y play.html (espaciadora): ademas de `stopMovement()`, dispara la animacion de frenada (`brakeAt`/`brakeFront`/sync `brake`) si el jugador venia moviendose (`runAmp > 0.15`).
6. index.html y play.html (cercania): `PICKUP_RANGE = 4` en `startPickup` — si el jugador esta mas lejos, toast "Estas muy lejos: acerquate al item para recogerlo." y no recoge.
7. index.html y play.html (toasts): `#toast` (abajo al centro, monocromo, se esconde a los 2.6 s) + `showToast()`; los 16 `alert(...)` del juego pasaron a toasts (incluidos los de login/conexion: el div vive fuera de `#ui` para verse tambien ahi). Los `confirm(...)` de borrado siguen siendo del navegador (son dialogs de confirmacion, no avisos).
8. index.html y play.html (ANIM fuera del codigo): quitaron el boton `tuner-toggle`, la ventana `tuner-window` completa, sus handlers, `initRunTuner`, `tunerRow`, `renderArmorTuneFields`, `resetRunTune`, `copyRunTune`, `RUN_TUNE_SCHEMA`, `RUN_TUNE_GROUPS`, `ARMOR_TUNE_SCHEMA`, `animPreview`, su CSS (se conservo `.tuner-row` porque lo usa `numberRow` de la ventana PLAYER) y la entrada de `MENU_PAIRS`; en play.html tambien las refs `#tuner-window`/`#tuner-toggle` de la lista PLAY_MODE. Se conservan `RUN_TUNE`/`ARMOR_TUNE`/`BASE_STATS`/`MOVE_TUNE` con sus valores actuales, su carga de localStorage (`reset_run_tune_v3`) y de `meta/tune`, `initBaseStatsWindow` (ventana PLAYER), `publishRunTune` (PUBLICAR del PLAYER) y `updateRunTunerJson` (persistencia, ahora solo localStorage). database.rules.json: validacion de `buffCast`/`buffCastDur`/`handsWork`/`handsWorkDur`.

Qué NO se hizo / NO se cambió
- Los valores de animacion no se tocaron: quedan tal como estaban configurados (fijados en codigo + localStorage + meta/tune).
- No se toco la ventana PLAYER (stats base + filtro de color) ni su PUBLICAR.
- Los `confirm()` de borrado (item, modelo, pixelart, enemigo, item del mundo) siguen siendo dialogs del navegador.

Backup previo
- `backups/20261221_020836_pre_seleccion_placas/`.

---

## [1.4.0] — 2026-12-21 — opencode: sin apuntado al presionar buff, borde de color en enemigos, brazo que no atraviesa el cuerpo al girar y placas prolijas con offset unico

Frase corta (antes → ahora): antes al presionar un buff el personaje entraba en pose de apuntado, al click en un enemigo se marcaba una caja blanca (fea y a veces huerfana), al girar mientras se apuntaba hacia atras el brazo doblado atravesaba la cabeza, y las placas de nombre/vida eran chicas, desprolijas y con 6 sliders muertos en ANIM; ahora al presionar un buff solo se ve el gesto del reloj, el enemigo seleccionado se bordea con las aristas del modelo en color cyano, el brazo se estira al pivotar para girar limpio, y todas las placas usan el mismo tamano/centrado con UN solo slider de offset vertical en el menu AJUSTES.

Qué se hizo
1. index.html y play.html (`updatePlayerAnimation`): un casteo con `targetId === myId` (buff sobre si mismo) queda fuera de `castAiming` y del bloqueo de rotacion hacia el objetivo — al presionar el buff no hay pose de apuntado ni giro raro hacia yaw 0, solo el gesto de "configurar el reloj" al lanzarse.
2. index.html y play.html: el brazo derecho de apuntado se ESTIRA hacia horizontal (`aimArmStretch`, completo a partir de ~1.1 rad de residual: `shoulderR` z → 1.45, `elbowR` → 0.3) cuando hay residual grande; con el codo doblado la mano/codo barre la cabeza al pivotar en el hombro (el brazo "atravesaba el cuerpo" al rotar); estirado pivota a la altura del hombro y da toda la vuelta acompanando al torso. Con residual cero la pose de apuntado ajustada queda intacta.
3. index.html y play.html (seleccion de enemigo): `selectedEnemyBox` (BoxHelper blanco) reemplazado por `selectedEnemyOutline`: lineas `EdgesGeometry` (umbral 30 grados) en cyano (0x00ffcc) colgadas de cada malla del modelo (siguen la animacion y el spawn), saltando hitboxes; se limpia al deseleccionar/morir el enemigo. Sigue corriendo cada frame en `animate` (renombrada `updateSelectedEnemyOutline`).
4. index.html y play.html (placas): `createNameSprite` redimensiona el canvas al texto (nombres largos no se recortan), fuente bold 28px con borde oscuro y escala proporcional (todos los nombres iguales, centrados y mas grandes); los enemigos usan el mismo nombre/estilo que los jugadores (antes `createWorldLabel` con alturas propias por tipo); altura base comun `PLATE_NAME_Y` 1.85 / `PLATE_BAR_Y` 1.6 / `PLATE_ALERT_Y` 2.3 para jugadores y enemigos; `applyPlateOffsets()` (tick de 200 ms) mantiene todo con el offset.
5. index.html y play.html (offset unico de placas): fuera los 6 parametros muertos `plateY/plateGap/plateX/enemyPlateY/enemyPlateGap/enemyPlateX` (estaban en DEFAULTS/SCHEMA/GROUPS de ANIM pero NINGUN codigo los leia) y su acordeon PLACAS; entra `RUN_TUNE.plateOffset` (fuera del schema ANIM) con su unico slider "Placas arriba/abajo" (-1 a 2) dentro del menu AJUSTES (`#menu-plate-row`, con pointer-events propio); se persiste con `updateRunTunerJson` (localStorage) y viaja en `meta/tune` (PUBLICAR); `syncPlateOffsetSlider` al iniciar, al recibir tune publicado y al RESET de ANIM.

Qué NO se hizo / NO se cambió
- `createWorldLabel` sigue existiendo para la etiqueta del cubo de armaduras en el suelo.
- El borde de enemigo es de aristas (EdgesGeometry), no un outline pass con relleno; con modelos muy curvos puede verse como wireframe de aristas prominentes.
- Las placas de enemigos con escala personalizada (>1) pueden quedar por dentro del modelo: la altura base es comun (como antes), el offset del menu AJUSTES las sube globalmente.
- No se toco el sistema de tune publicado (meta/tune) ni la ventana ANIM mas alla de quitar el acordeon PLACAS.

Backup previo
- `backups/20261221_014612_pre_placas_borde/`.

---

## [1.3.10] — 2026-12-21 — opencode: duracion del veneno separada, cono de rango por skill, buffs arriba, cajas blancas huerfanas y micro-cortes

Frase corta (antes → ahora): antes el valor del veneno se copiaba a la duracion de los modificadores (un slow de 2 s con veneno de 4 s duraba 4 s), el cono de apuntado y el anillo de casteo mostraban siempre el rango con que se crearon, los buffs propios se vean abajo en la tarjeta del jugador, la caja blanca del enemigo seleccionado y la del hover se quedaban huerfanas, y el suelo re-deformaba todas sus losetas en cada pasada; ahora el veneno dura lo suyo, el cono/anillo siguen el rango del skill, los buffs se ven arriba (como los debuffs del target), las cajas se limpian solas y las losetas solo se re-suben si cambiaron.

Qué se hizo
1. index.html y play.html (`applySkillHit`): los modificadores (slow, defensa, escudo, stun, regen, velocidad de casteo) crean UN efecto con duracion = `duration` del skill (minimo el stun); el veneno (DOT) crea OTRO efecto aparte con duracion = slider "Envenenamiento" (segundos). Se elimino el `Math.max(duration, poison, ...)` que inflaba la duracion de todo con el valor del veneno.
2. index.html y play.html: `ensureAimCone`/`ensureCastRangeRing` guardan el rango con que se construyeron (`userData.range`); `updateAimCone`/`updateRangeIndicator` los rehacen cuando `AIM_RANGE` cambia (skill con rango menor/mayor). El cono y el anillo ya no quedan congelados en el rango inicial.
3. index.html y play.html: `#player-effects` pasa arriba en `#player-info-panel` (antes del nombre), igual que `#selected-effects` en la tarjeta del target.
4. index.html y play.html (cajas blancas huerfanas): `updateSelectedEnemyBox()` corre ahora cada frame en `animate` (antes solo en el loop de respaldo de 60 ms que se activa cuando `animate` se queda viejo: la caja aparecia durante micro-cortes y nunca se limpiaba al morir/deseleccionar el enemigo); `updateHoveredWorldItem()` corre en el tick de UI de 200 ms (antes solo con movimiento del mouse: la caja del hover quedaba huerfana si el item caducaba o lo recogian con el cursor quieto).
5. index.html y play.html (micro-cortes): (a) `enemies` paso de `.on('value')` (re-parseaba todo el arbol en cada escritura de x/z de la IA, cada 200 ms por enemigo) a `child_added`/`child_changed`/`child_removed`, igual que players/defs/instances; (b) `updateFloorTiles` guarda una clave de apariencia por loseta (`appliedKey` = valor + textura + `floorHeightsVersion`) y solo re-deforma (`applyTileHeights`: vertex + normals + colores) y re-sube (`needsUpdate`) las losetas que cambiaron; antes lo hacia con TODAS las activas en cada pasada (al correr, cada ~8 m de movimiento).

Qué NO se hizo / NO se cambió
- El tick de veneno sigue siendo 1 s y hace el dano base del skill (no se toco el balance).
- No se toco `rebuildItems` (se reconstruye con cada evento de items) ni `renderUI` (re-dibuja ventanas y listas de drafts cada ~100 ms): son sospechosos secundarios de micro-corte si persistieran; requieren un refactor mas grande (debounce/render incremental).
- La duracion de los modificadores ahora es exactamente la del skill (antes el veneno la inflaba); un skill con `duration` 0 y solo veneno sigue envenenando los segundos del slider.

Backup previo
- `backups/20261221_005438_pre_fixes_efectos_cono/`.

---

## [1.3.9] — 2026-12-21 — opencode: gesto de "configurar el reloj" al lanzar un buff

Frase corta (antes → ahora): antes al lanzar un buff (skill sin apuntado, sobre si mismo) no habia animacion propia del lanzamiento; ahora el brazo que dispara (derecha) toca la muneca del brazo izquierdo como configurando un reloj, con golpecitos rapidos, y el gesto se ve tambien en los demas jugadores.

Qué se hizo
1. index.html y play.html (`fireSkill`, rama de buff): al aplicarse el buff se guarda `buffCastAt = serverNow()` en el jugador local y se sincroniza en `players/<id>/buffCast` (mismo patron que el frenado `brake`).
2. index.html y play.html (`syncPlayerFromDb`): los remotos leen `syncedBuffCast`.
3. index.html y play.html (`updatePlayerAnimation`): gesto de 0.7 s (`BUFF_CAST_TIME`) con entrada/salida de 0.15 s: muneca izquierda levantada al frente del pecho (`shoulderL` z 0.55 / y 0.15, `elbowL` 2.0) y mano derecha encima (`shoulderR` z 1.25 / y -0.85, `elbowR` 0.55) con oscilacion `sin(t·24)·0.1` que simula golpecitos al "reloj". Se mezcla por `buffA` sobre la pose base (correr/apuntar/frenar) y no afecta a NPCs (su `buffCastAt` no existe).

Qué NO se hizo / NO se cambió
- Los angulos del gesto son constantes de codigo (no hay sliders en la ventana ANIM); la duracion es `BUFF_CAST_TIME`.
- No se toco el casteo con barra (`castTime`): el gesto aparece al lanzarse el buff (cuando el efecto se aplica), no durante la barra.
- No se toco la pose de apuntado ni el brazo izquierdo fuera del gesto.

Backup previo
- `backups/20261221_004318_pre_buff_cast_anim/`.

---

## [1.3.8] — 2026-12-21 — opencode: brazo correcto (derecha), buffs en la tarjeta del jugador, slider de distancia del dash y suplencia directa en la barra de habilidades

Frase corta (antes → ahora): antes el pivote libre del apuntado estaba en el brazo izquierdo (el del brazalete) y los buffs solo se veían en la tarjeta del target; ahora el pivote es en el brazo derecho (el que dispara, con fogonazo), los buffs propios se ven en la tarjeta del jugador con el mismo estilo, la skill DASH configura su distancia con un slider (2-15 m) y al arrastrar un skill a un slot ocupado de la barra de habilidades suplanta directamente al que había (se elimina y el slot conserva su tecla) en vez de moverlo a otro slot.

Qué se hizo
1. index.html y play.html (`updatePlayerAnimation`): el giro residual del apuntado (`aimArmYaw`) pasa de `shoulderL.rotation.y` a `shoulderR.rotation.y`; el brazo izquierdo vuelve a su pose fija de apuntado.
2. index.html y play.html: `#player-effects` (mismo estilo que `#selected-effects`) en la tarjeta del jugador (`#player-info-panel`), actualizado con `renderEffectBadges('player-effects', myId, 'player')` en el tick de UI de 200 ms del `animate` (así la cuenta regresiva de los buffs se refresca siempre).
3. index.html y play.html: slider `skill-dash-distance` (2-15 m, paso 0.5) en CREAR SKILL, agregado a `SKILL_SLIDER_IDS` (etiqueta en vivo); `createSkill` guarda `dashDistance`, `loadSkillIntoForm`/`resetSkillForm` lo cargan/restablecen; `startDash(dir, dashDistance)` usa la distancia del skill (fallback `DASH_TUNE.distance`); la skill DASH sembrada incluye `dashDistance: 6`.
4. index.html y play.html: `copyShopSkillToAction` y `assignActionSlot` suplantan directamente al ocupado del slot destino (se borra su instancia de `instances/items`), el slot conserva su tecla y ningún otro slot se mueve; antes el ocupado se reubicaba al primer slot libre (o no pasaba nada si la barra estaba llena).

Qué NO se hizo / NO se cambió
- La posesión de apuntado de cada brazo (`aimShoulderL/R`, `aimElbowL/R`) sigue siendo la misma; solo cambió qué hombro pivota.
- No se tocó el sistema de efectos/buffs (solo su visualización en la tarjeta del jugador).
- La distancia por defecto del dash sigue en `DASH_TUNE` (6 m / 0.15 s); el slider la personaliza por skill.

Backup previo
- `backups/20261221_002922_pre_brazo_buffs_slider/`.

---

## [1.3.7] — 2026-12-21 — opencode: brazo de tiro sigue al apuntado, menú AJUSTES, botones BUILDER en amarillo y skill DASH

Frase corta (antes → ahora): antes al correr y disparar hacia atrás el brazo izquierdo que dispara extendía hacia el frente del torso (el giro del torso se cortaba en `aimMax`); ahora pivota libre en el hombro y sigue la dirección del mouse. Los toggles MALLA SUELO/VISION NPC/HITBOX pasan a un menú AJUSTES, los botones que despliega BUILDER llevan fondo amarillo, y existe un skill DASH (impulso hacia el apuntado) sembrado por defecto.

Qué se hizo
1. index.html y play.html (`updatePlayerAnimation`): el hombro izquierdo recibe `rotation.y` con el residual del apuntado que el torso no gira (`aimDelta - clamp(aimDelta, ±aimMax)`, mezclado por `aimA`); el brazo de tiro apunta siempre a donde apuntas, también hacia atrás. Los jugadores remotos lo ven igual (vía `aim.yaw` ya sincronizado).
2. index.html y play.html: botón `AJUSTES` que despliega `MALLA SUELO`, `VISION NPC` e `HITBOX` (antes estaban sueltos en la barra; en index.html había además un botón `hitbox-toggle` duplicado, se quitó). En play.html el menú queda oculto (PLAY_MODE).
3. index.html y play.html: `#builder-tools button` con fondo amarillo (`#ffdd00`) y texto negro para distinguirlos del resto.
4. Skill DASH: checkbox `DASH` en CREAR SKILL (`skill.dash`); `startDash()` en index.html y play.html (impulso de `DASH_TUNE = { distance: 6, time: 0.15 }` usando el mismo sistema de `move`, con sincronización de posición por frame durante el dash para que los demás lo vean fluido); rama sin objetivo en `releaseAim` (no requiere blanco en el cono); guards en `updateMovement`/`rebaseMove` para que la velocidad del dash no se normalice a la de caminar y la conserve al deslizar por una pared.
5. Skill DASH sembrada una sola vez (`defs/items/dash`, clave fija + bandera `meta/dashSeed`): aparece en SPELLS del shop y en la lista de drafts; si el jugador la borra, no vuelve a crearse. Cooldown por defecto 3 s.

Qué NO se hizo / NO se cambió
- El brazo derecho (pose de guardia) no pivota: solo el izquierdo (el que dispara), según lo pedido.
- El dash no tiene estela ni efecto visual; distancia y duración son constantes de código (`DASH_TUNE`), no campos editables del skill.
- No se tocaron proyectiles, buffs ni el sistema de cooldowns.

Backup previo
- `backups/20261221_000344_pre_dash_menu/`.

---

## [1.3.6] — 2026-12-20 — opencode: los items del suelo caducan (2 min) con parpadeo de aviso

Frase corta (antes → ahora): antes los items soltados al suelo persistían para siempre; ahora los items simples y armaduras soltados al suelo desaparecen a los 2 minutos de soltarlos y, durante el último minuto, parpadean cada vez más rápido como aviso.

Qué se hizo
1. index.html y play.html: `placeItemInWorld` guarda `expiresAt` en la instancia al colocar (2 minutos, `WORLD_ITEM_LIFETIME_MS`); soltar de nuevo reinicia la cuenta atrás. `rebuildItems` mezcla el campo `expiresAt` del instancia.
2. index.html y play.html: `worldItemDespawnTick` (cada 500 ms, dentro del intervalo de `connectWorldItems`): cualquier cliente borra los items caducados (`remove` es idempotente); no interfiere con recogida en curso (`picking`/`collecting`). Los items colocados antes de esta versión no tienen `expiresAt`: reciben 2 minutos completos la primera vez que se ven (`despawnMigrated`, una escritura por item).
3. index.html y play.html: parpadeo con `worldItemBlinkVisible` dentro de `updateWorldItemScale` (cada frame): en el último minuto (`WORLD_ITEM_BLINK_MS`) el periodo baja de 800 ms a 100 ms acumulando fase (aceleración sin saltos); el cubo simple sigue respetando `floorMeshVisible`.
4. `worldItemDespawns` deja fuera del caduco a las colocaciones: spawns de NPC (`npcId`), contenedores (`containerSlots`), recolectables (`collectInto`) y todo item con modelo 3D (`model`/`modelGlb`/`ownModel`/`shape`/`parts`): casas, árboles, barriles, etc. no desaparecen.
5. database.rules.json: validación de `expiresAt` (número).

Qué NO se hizo / NO se cambió
- No se tocaron la recogida, el progreso de construcción ni el contenido de contenedores.
- Los items ya colocados antes de esta versión no desaparecen de golpe: reciben una cuenta atrás nueva de 2 minutos al detectarse por primera vez.

Backup previo
- `backups/20261220_233626_pre_item_despawn/`.

---

## [1.3.5] — 2026-12-15 — opencode: builder integrado, PvP, modelos GLB de items y editor de formas

Frase corta (antes → ahora): Antes el builder era otro HTML, los items del mundo eran cubos, no había PvP visual ni forma de pintar el suelo con colores; ahora todo vive en index.html con modo BUILDER, los items pueden ser modelos GLB de Sculta o formas hechas en un editor 3D, hay barra de vida y nombre sobre cada jugador con proyectil de hechizo, y el piso se pinta con color por loseta.

Que se hizo
1. index.html: modo BUILDER (crear item/skill, pincel de suelo con color por loseta guardado en world/tiles, editor 3D de formas basicas con color y preview para items).
2. Items del mundo como GLB: `assets/models/world-models.js` generado con `build-world-models.mjs` y 17 modelos de Sculta (casas modulares con techo, futuro-casa, cofre, torre, arbol, cristal, barril, fuente, fogata, portal, estatua, farol, valla, pozo); rotacion con R al colocar.
3. PvP: barra de vida y nombre sobre la cabeza, proyectil de hechizo liviano.
4. Ventanas ANIM y PLAYER: parametros de frenado, amplitud de hombros/cadera, stats base y velocidad base; configuracion compartida publicada en `meta/tune`.
5. UI: ventanas en una columna que se apilan arriba, +30% de alto al interactuar, shop con pestañas ITEMS/SPELLS, slots con nombre multilinea y fondo por tipo, un solo hueco vacio visible, y contenedores de UI que ya no bloquean el mouse.

Backup previo
- `backups/20261215_111004_pre_builder_pvp_glb/`.

---

## [1.3.4] — 2026-12-15 — opencode: armaduras como piezas editables y ventana de ajustes ANIM

Frase corta (antes → ahora): Antes la armadura era una copia recoloreada de la ropa en tiempo de ejecución y los valores de animación estaban fijos en el código; ahora cada diseño es un set de piezas editables (`assets/armor/<id>.sculta` → `.glb` embebido) que suplanta el modelo por defecto o se engancha en una articulación, y la animación se ajusta con la ventana ANIM (parámetros de correr, apuntado y escala/offset por pieza) con los valores elegidos quedando por defecto.

Que se hizo
1. `assets/armor/<diseno>/`: set completo editable por piezas (`<diseno>.sculta` y un `.glb` por nodo, con los mismos nombres que las piezas del personaje (`casco`, `torso`, `upperArmL/R`, `forearmL/R`, `thighL/R`, `shinL/R`, `shoeL/R`, `armaL/R`); se exportan a `.glb` y `build-armor-assets.mjs` los embebe en `armor-assets.js`.
2. index.html: `ARMOR_PARTS` define `replace` (piezas que se suplantan) y `attach` (accesorios en casco y cañón del arma); al equipar/deseguir se restaura todo. Escala y offset por parte vía `ARMOR_TUNE`.
3. Ventana ANIM (sale una vez, botón ANIM para reabrir): sliders en vivo de animación de correr, apuntado y por pieza, JSON editable con COPIAR, RESET y persistencia en `localStorage`.
4. Valores de correr ajustados por el usuario fijados como `RUN_TUNE_DEFAULTS`.

Qué NO se hizo / NO se cambió
- La ventana ANIM está solo en index.html (el builder no tiene personaje).

--- — 2026-12-14 — opencode: armaduras como copia de la ropa y cubo flotante en el suelo

## [1.3.3] — 2026-12-14 — opencode: armaduras como copia de la ropa y cubo flotante en el suelo

Frase corta (antes → ahora): Antes la armadura eran modelos GLB aparte y al soltarla al suelo se colocaba como un item normal; ahora al equiparla se suplanta la ropa del personaje por una copia con mínimos cambios de color y ancho, y al soltarla flota como un cubo pequeño amarillo que gira lento con su nombre encima (clic para recoger), con rango máximo de soltado/recogida y un anillo bajo los pies.

Que se hizo
1. `assets/armor/armor-assets.js`: registro estático. `ARMOR_PARTS` mapea cada parte a las mallas de la ropa (cabeza→pelo, torso→camisa, hombros→brazo sup., brazos→antebrazo, piernas→muslo+espinilla, pies→zapato); `ARMOR_DESIGNS` son estilos (color, ancho, acabado).
2. index.html: al equipar se oculta la pieza original y se agrega una copia escalada en ancho y recoloreada; al desequipar se restaura. Se eliminó la carga de GLB de armadura.
3. index.html: soltar una armadura en el suelo la deja flotando en el punto exacto (sin grilla ni losetas), como cubo amarillo pequeño que rota despacio con etiqueta de nombre; clic en el nombre/cubo recoge. Distancia máxima (`ARMOR_WORLD_RANGE = 8`) para soltar y recoger, con anillo indicador bajo los pies mientras se arrastra una armadura. El resto de items conserva la mecánica anterior.

Qué NO se hizo / NO se cambió
- La mecánica de items normales en el suelo no se tocó.
- El indicador de rango solo aparece mientras se arrastra una armadura (no en el clic de recogida).

Backup previo
- `backups/20261214_235350_pre_slots_zoom_pechera/` (anterior a esta tanda).

---

## [1.3.2] — 2026-12-14 — opencode: torso angosto, animaciones (run/idle/casteo), pantalones y botas

Frase corta (antes → ahora): Antes el torso era ancho, el run era básico, no había idle ni pose de casteo, los pantalones no tenían rodillera ni cintura y las botas de armadura dejaban ver el pie con un aro arriba; ahora el torso es más angosto (hombros iguales, manos más separadas), el run es más natural con idle y casteo tipo torreta, los pantalones tienen rodillera y cintura, y las botas cubren el empeine sin aro.

Que se hizo
1. assets/personaje(-completo).sculta: torso ~20% más angosto en Y (los hombros no cambian de lugar); pelvis con banda de cintura; espinillas con rodillera; GLB y base64 incrustado regenerados.
2. index.html `updatePlayerAnimation`: run con rodilla de vuelo, contragiro de cadera, inclinación y estabilización de cabeza; idle con respiración; casteo con medio torso girado hacia el apuntado y manos al frente, mientras las piernas siguen la dirección de avance (torreta). `updateAimCone` ya no fuerza el yaw del cuerpo entero.
3. assets/armor: botas más altas (cubren el empeine, placa superior con hueco para la pierna), sin el aro/cuff superior; peto reajustado al torso nuevo.

Qué NO se hizo / NO se cambió
- La pose de apuntado solo se ve en el jugador local (el apuntado no se sincroniza por red).

Backup previo
- `backups/20261214_235350_pre_slots_zoom_pechera/`.

--- — 2026-12-14 — opencode: 24 slots, zoom con rueda, pechera más arriba, botón BORRAR

## [1.3.1] — 2026-12-14 — opencode: 24 slots, zoom con rueda, pechera más arriba, botón BORRAR

Frase corta (antes → ahora): Antes bolso, shop y equipo tenían 8 slots, no había zoom, la pechera caía al nivel del estómago y los drafts no se podían borrar desde la lista; ahora tienen 24 slots (4×6), la rueda hace zoom sin topes prácticos, la pechera cubre el pecho y cada draft tiene BORRAR junto a EDITAR.

Que se hizo
1. `ZONE_SLOT_COUNT = 24` en index.html e index-builder.html: bolso, shop y equipo usan 24 slots (las ofertas de trade siguen con `SLOT_COUNT = 8`); las tres ventanas pasan a altura automática y la grilla a 4×6.
2. Zoom con la rueda del mouse en ambos HTML (`onCanvasWheel`/`applyCameraZoom`): sin topes prácticos (1e-4 a 1e9), ajusta `near`/`far` para no recortar; en cámara libre hace dolly hacia el punto que mira.
3. Armaduras: el peto arranca en z=190 mm (antes 60) en `cuero.sculta` y `hierro.sculta`; GLB y `armor-assets.js` regenerados.
4. Botón BORRAR en cada fila de drafts de la lista de items/skills (usa `deleteItem`, pide confirmación).
5. El creador de items exige un diseño cuando se elige una parte del cuerpo.

Qué NO se hizo / NO se cambió
- No se cambiaron los slots de la barra de acción ni de las ofertas de trade (siguen en 44 px).

Backup previo
- `backups/20261214_235350_pre_slots_zoom_pechera/`.

---

## [1.3.0] — 2026-12-14 — opencode: armaduras Sculta por parte del cuerpo

Frase corta (antes → ahora): Antes un item no tenía parte del cuerpo ni modelo equipado; ahora un item puede ser una pieza de armadura (parte + diseño) hecha con Sculta y se ve sobre el personaje al equiparla.

Que se hizo
1. assets/armor/: diseños `cuero.sculta` y `hierro.sculta` (6 piezas por diseño: casco, pecho, hombrera, brazal, muslera, bota, cada una en el espacio local de su articulación) exportados a `.glb`; `armor-assets.js` se genera con `build-armor-assets.mjs` (registro `ARMOR_PARTS`/`ARMOR_DESIGNS` con los GLB embebidos en base64 para que funcione también en `file://`).
2. index.html: carga los GLB con `GLTFLoader.parse`, engancha cada pieza equipada a los grupos articulados del personaje (`headG`, `torsoG`, `shoulderL/R`, `elbowL/R`, `hipL/R`, `shoeL/R`) espejando al lado opuesto, y refresca al cambiar items (equipar, desequipar, tradear).
3. index-builder.html: el creador de items tiene selects "Parte cuerpo" y "Diseño"; el def guarda `armorPart`/`armorDesign`; la lista de drafts los muestra y EDITAR los recarga.
4. database.rules.json: validación de `armorPart`/`armorDesign`.

Qué NO se hizo / NO se cambió
- No hay slots de equipo dedicados por parte del cuerpo: se equipa por arrastre a EQUIPO como cualquier item.
- No se tocó la autoridad del servidor ni el sistema de stats (las piezas suman vida/daño/defensa como cualquier item).

Backup previo
- `backups/20261214_232816_pre_armaduras/`.

Verificación
- `sculta eval --strict`: WT=ok NM=0 en ambos diseños; previews en `assets/armor/previews/`.

---

## [1.2.0] — 2026-12-04 — opencode: items al suelo (world)

Frase corta (antes → ahora): Antes soltar un item fuera de los slots lo eliminaba; ahora lo coloca en el suelo (world) y persiste.

Que se hizo
1. Evento documental drop: fuera de slots/window/action-bar ahora llama a placeItemInWorld con el punto de suelo.
2. placeItemInWorld crea/actualiza instancia en instances/items con location world, slot -1, equipped false.
3. Zona world en getZoneItems, render de world-window, ventana world-panel y boton world-toggle.

Que NO se hizo / NO se cambio
- No se agrego render 3D de items en el suelo.
- No se agrego autoridad de servidor ni anti-trampa.

Backup previo
- backups/20261204_065103_opencode_fix_saltos_v2/.

---

## [1.1.2] — 2026-12-04 — opencode: movimiento remoto por tiempo (sin animacion exponencial)

**Frase corta (antes → ahora):** Antes el remoto usaba un suavizado exponencial que se veia como movimiento lento y despues repentinamente muy rapido; ahora usa interpolacion por tiempo con rebase del move al recibir uno nuevo.

### Que se hizo
1. `animate()`: bloque remoto vuelve a interpolacion por tiempo (`fromX/fromZ/toX/toZ/startAt/speed`, `t`) y, sin move, lerp 0.15 hacia `targetX/Y/Z`.
2. `syncPlayerFromDb()`: al recibir un move nuevo (`startAt` distinto) rebasa el move en el cliente receptor (`fromX/fromZ` desde su posicion actual, `startAt=Date.now()`).

### Que NO se hizo / NO se cambio
- No se tocaron `move.startAt`, `x/y/z` 100 ms, `stopMovement`, `serverNow` ni la respuesta local.
- No se agrego autoridad de servidor ni anti-trampa.

### Backup previo
- `backups/20261204_063433_opencode_fix_saltos/`.

---

## [1.1.1] — 2026-12-04 — opencode: suavizado del jugador remoto (arreglo de "saltos")

**Frase corta (antes → ahora):** Antes el jugador remoto se posicionaba directo desde `move`/`x,z` y saltaba al cambiar de dirección o al terminar cada movimiento (`p.x = p.x` en `syncPlayerFromDb`, `p.x = fromX + dx*t` en `animate`); ahora se calcula una posición autoritativa (desde `move` o desde `targetX/Z`) y se aplica **suavizado exponencial por frame** (`remoteSmooth = 1 - Math.pow(1e-5, frameDelta)`), eliminando los teleports. **`move`, `x/y/z` 100 ms, `startAt`, `stopMovement`, `serverNow` y la respuesta local no se tocaron.**

### Qué se hizo
1. `animate()`: el bloque remoto calcula `authX/authZ` (interpolación `move` o `targetX/Z`) y luego `p.x/p.y/p.z += (auth - p) * remoteSmooth`, con `remoteSmooth` dependiente de `frameDelta` (misma velocidad de convergencia a cualquier FPS).
2. `syncPlayerFromDb()`: al recibir `x/z` sin `move` ya **no** asigna `players[id].x/z` directo (causaba salto); ahora solo actualiza `targetX/Y/Z` y el suavizado converge.
3. `addPlayer`,`removePlayer`, movimiento local (`updateMovement`), cámara y orden de `animate` intactos.

### Qué NO se hizo / NO se cambió
- **No** se cambió `move.startAt`/`Date.now`, ni `serverNow`, ni `x/y/z` 100 ms, ni reglas/Firebase, ni UI/CSS, ni la posición autoritativa en DB.
- **No** se añadió autoridad de servidor ni anti-trampa.
- No probado con 2 clientes + Firebase en vivo (sin navegador); validado con `node --check` del script inline.

### Backup previo
- `backups/20261204_063433_opencode_fix_saltos/` (1.1.0 antes de este cambio).

---

## [1.1.0] — 2026-12-04 — opencode: optimización Firebase sin eliminar ninguna función

**Frase corta (todos los cambios, antes → ahora):**
Antes `players`, `defs/items`, `instances/items` con `.on('value')` árbol completo y re-render total por evento; ahora `child_added`+`child_changed`+`child_removed` (helper `syncPlayerFromDb`) y render agrupado `scheduleRenderUI`. Antes render por evento; ahora `renderUI` agrupado en frame + **`RENDER_UI_MS=100`** (`scheduleRenderUI`). **Movimiento remoto (jugador 2) se mantiene fluido/original:** interpolación `move` + `serverNow`→**`Date.now()` original** + `x/y/z` periódico 100 ms + `stopMovement`, **no** se sacrifica fluidez remota. (`RENDER_UI_MS` **no** afecta movimiento; solo DOM/`syncStats`.) Antes `applySkillHit` `update` con `health` local; ahora `.transaction` atómico `players/<target>/health`. Antes `connectEffects` `Date.now` y cualquiera borraba; ahora `serverNow()`, guardas, `setInterval 2000`. Antes proyectil `.remove()` por cualquier cliente; ahora solo `damageOwner`. Antes `removeFromActionBar` `items/<id>/equipped`; ahora `instances/items/<id>/equipped`. Antes sin reglas versionadas; ahora `database.rules.json`. `package.json` `1.0.0`→`1.1.0`. **Ninguna función eliminada** (78 + 2 helpers `scheduleRenderUI`,`syncPlayerFromDb`). `serverNow()` + `.info/serverTimeOffset` se conservan para `applySkillHit`, efectos, `expiresAt`. **Nota:** se sacrificó/ajustó "menos escrituras" pero **no** se sacrifica la fluidez del jugador remoto; `x/y/z` 100 ms se **mantiene**; ver sacrificios honestos.

### Backup previo (lo que había antes)
- `backups/20261204_053244_opencode_revision_firebase/` original `1.0.0`.
- `backups/20261204_061103_opencode_tick_ms/` estado 1.1.0 + `RENDER_UI_MS`.
- `backups/20261204_061508_opencode_remote_smoothing/` antes de revertir movimiento remoto.
Antes `1.0.0`: `players/value`, `applySkillHit update`, `move.startAt=Date.now`, `x/y/z`100ms, `connectEffects Date.now`, cualquiera `remove`, `onDisconnect` solo `online`, `items/...`, sin reglas. No había `CHANGELOG.md`/`database.rules.json`.

### Qué se hizo (detalle)

**Lecturas Firebase más eficientes (mismo dato):**
1. `players` `value`→`child_added`/`child_changed`/`child_removed`. `addPlayer`,`removePlayer`, sync remoto (`move`,`targetX/Y/Z`,`x/z`,`health`,`maxHealth`,`damage`,`actionBar`,`online`), `syncPlayerFromDb`. 
2. `defs/items` `value`→child events manteniendo `defs`. 
3. `instances/items` `value`→child events manteniendo `instances`. 
4. `rebuildItems()` sin cambios; render agrupado. `trades` `value` + agrupado. `runtime/effects`(`value`) + `runtime/projectiles`(`child_*`). 

**Render/UI menos trabajo (mismas funciones):**
5. `scheduleRenderUI()` `requestAnimationFrame` + coalescencia + **`RENDER_UI_MS=100`** (`lastRenderUITime`, `setTimeout` re-arma). `renderUI()` intacto; inicial directo; `renderTradeUI`/`renderSlotWindow`/`renderActionBar`/`renderDraftList`/`syncStats`/`computeStats`/`statLayers`/`getDefenseFor`/`getMoveSpeedFor`. `renderUI`→`syncStats`. Llamadas `updateAimCone`,`onCanvasClick`,`releaseAim`,`openTrade`,`cancelTrade`,`rebuildItems`,Firebase→agrupadas. 

**Movimiento jugador remoto NO sacrificado (humo corregido):**
6. `move` interpolación original; `startAt=Date.now()` (sender); remoto `Date.now()-startAt`; `speed`; `t`; `fromX/fromZ`; `targetX/Y/Z`; `mv`+`else` lerp `0.15`; `stopMovement`; **`x/y/z` periódico `myRef.update` cada 100 ms restaurado** (`lastUpdate`). 

**Menos escrituras Firebase (sin romper fluidez; ver honesto):**
7. `setMoveTarget` (`move`); rebase velocidad; `stopMovement`(`move:null`+pos). 
8. `myRef.onDisconnect().update({online:false,move:null})`. 
9. `applySkillHit` `.transaction` `Math.max(0,base-mitigated)`, `getDefenseFor`, `mitigated`, efecto `runtime/effects`,`expiresAt=serverNow()+duration*1000`, `duration<=0→3`. 
10. `updateProjectiles` `.remove()` solo `damageOwner`; `applied`; `removeProjectileMesh`; `!target`/`!items[skill]`. 
11. `connectEffects` `serverNow()`, guarda `effects[id]`. 
12. `removeFromActionBar`→`instances/items/<id>/equipped`. 
13. `db.ref().update` multi-ruta; `push`; `ServerValue.TIMESTAMP`(`createdAt`); `maybeCompleteTrade` `transaction`. 

**Firebase Realtime Database best practices (sin tocar lógica):**
14. `database.rules.json` `.read:true`,`.write`,`.validate`,`.indexOn`,`!newData.exists()`. **No aplica solo.** 
15. `accountKeyFor`,`migrateLegacyData`,`meta/migrations`,`firebase.initializeApp`,`FIREBASE_DATABASE_URL`,`.info/serverTimeOffset`,`serverNow`,`applySkillHit` `serverNow`,`expiresAt`,`ServerValue.TIMESTAMP`. 

**Preservadas (no se elimina nada):** 78 `function` + 2. Sin cambios UI/CSS/`<title>`/`SLOT_COUNT=8`/`ACTION_SLOT_COUNT=10`/`BASE_STATS`/`BASE_MOVE_SPEED=0.12`/`AIM_*`/CDN. Funcionalidad listada en 1.0.0 + intacta: CREAR ITEM/SKILL, drafts, SHOP, BOLSO, EQUIPO, swap, `deleteItem`, action bar, `bindActionKey`, aim, proyectiles, efectos, `defense`,`moveSpeed`,`duration`, `statLayers`, `fmtNum`, `statsText`,`itemText`, `maybeCompleteTrade`, trade, `handleDrop`, `removeFromActionBar`, `assignActionSlot`, `copyShopSkillToAction`, `copyShopItemToZone`, `removeFromOffer`, `setOfferSlot`, `toggleReady`, `updateTradeOffer`, `cancelTrade`, `openTrade`, `findMyTrade`, `offerSlots`, `renderTradeUI`, `closeTopWindow`, `setWindowVisible`, `resetItemForm`,`resetSkillForm`, `loginAndStart`, `accountKeyFor`, `migrateLegacyData`, `initFirebaseAndGame`, `initGame`, `createDiamondMesh`, `createNameSprite`, `connectFirebaseMultiplayer`, `addPlayer`,`removePlayer`, `ensureMoveMarker`, `setMoveTarget`,`stopMovement`,`updateMovement`, `spawnProjectile`,`connectProjectiles`,`connectEffects`,`ensureProjectileMesh`,`removeProjectileMesh`, `fmtNum`,`getDefenseFor`,`getMoveSpeedFor`,`applySkillHit`,`updateProjectiles`, `animate`,`onMouseMove`,`ensureAimCone`,`getAimDirection`,`getTargetInCone`,`updateAimCone`,`onWindowResize`,`onCanvasClick`,`onCanvasRightClick`,`initUIEvents`, `computeStats`,`syncStats`,`makeSlot`, `slotOf`,`getZoneItems`,`findFreeSlot`,`assignItemSlot`, `renderSlotWindow`,`renderUI`, `actionBarSlots`,`renderActionBar`,`updateCooldownLabels`,`bindActionKey`,`beginAim`,`releaseAim`, `handleActionDrop`, `rebuildItems`,`connectItemsAndTrades`, `serverNow`, `scheduleRenderUI`,`syncPlayerFromDb`. callbacks intactos.

### Sacrificios de autoridad (honesto; permitido)
Sin servidor ni Firebase Auth; modelo cliente confiable; no añade `.info/connected`, no server-authoritative `applySkillHit`, no validación servidor propiedad `maybeCompleteTrade`, no reset `ready` trade, no server. 

1. **Daño**: atacante cliente; ahora `.transaction` atómica `health` (antes `update` local). No valida rango servidor. 
2. **Proyectil**: `.remove()` solo `damageOwner`. 
3. **Efectos**: `serverNow`+guarda. 
4. **Render**: `scheduleRenderUI` + `RENDER_UI_MS` (menos síncrono). 
5. **Presencia**: `move:null`. 
6. **Movimiento jugador remoto NO sacrificado**: `x/y/z`100ms + `move` + `Date.now` original restaurado; `RENDER_UI_MS` no lo toca. 
**Lo que NO se sacrifica vs 1.0.0:** nada funcional; `x/y/z` remoto se mantiene. 

### Qué NO se hizo / NO se cambió
- **No** función/feature eliminada. **No** feature nueva (solo 2 helpers + índice + reglas + `RENDER_UI_MS`). 
- **No** Firebase Auth/Cloud Functions/servidor; `database.rules.json` **no aplicado**; no impone propiedad sin Auth; **no** probado contra Firebase vivo. 
- **No** `.info/connected`. **No** `orderByChild`. 
- **No** UI visual/`<title>`/CSS. **No** comentarios nuevos. **No** `AGENTS.md`/`GEMINI.md`. 
- **No** tests repo. **No** `startAt` `ServerValue.TIMESTAMP` (sender necesita número). 
- **`move.startAt` original `Date.now()`** (mi `serverNow` se revirtió por humo jugador2; `serverNow` sigue para efectos/`applySkillHit`). 
- **`x/y/z`100ms no eliminado** (mi intento se revirtió). 

### Verificación
`node --check`, `JSON.parse`, `function` diff (0 missing +2), smoke 7/7. **No** FPS en vivo. 

---

## [1.0.0] — original
**Frase:** original sin cambios. `1.0.0`, sin reglas/CHANGELOG. `players/value`,`applySkillHit update`,`move.startAt=Date.now`,`x/y/z`100ms,`Date.now` efectos, cualquiera `remove`,`onDisconnect` solo `online`,`items/...`,`maybeCompleteTrade`. Backup `backups/20261204_053244_opencode_revision_firebase`. 

## Historial por versiones
- **1.1.2** esta (movimiento remoto por tiempo).
- **1.1.1** esta (suavizado remoto). 
- **1.1.0** optimización Firebase. 
- `backups/20261204_053244_opencode_revision_firebase` 1.0.0 opencode. 
- `backups/20261204_061103_opencode_tick_ms`,`backups/20261204_061508_opencode_remote_smoothing`. 
- `backups/20261204_051945_estable_sync_skills`,`20261204_051816_estable_sync`,`20261204_042328_tab_fix`,`20261204_040401_pre_server_authority`,`20261204_040355_pre_server_authority`,`reset.zip`. 
`package.json` `1.0.0`→`1.1.0`→**`1.1.1`**→**`1.1.2`**.


### Iteraci�n 2026-12-04 � investigaci�n "jugador 2 con saltos en cambios r�pidos de direcci�n"
**Hallazgo honesto (no se removi� nada; no se pudo verificar en vivo):** se revis� isibilitychange + movimiento remoto + si se toma posici�n directa de Firebase.

- **isibilitychange** (desde 1.0.0): se **quita el snap** manual (remoto + c�mara); se conserva clock.getDelta(),rameDelta=1/60,enderScheduled=false,lastRenderUITime=0,scheduleRenderUI(). 
- **Movimiento remoto NO se toma "directo" de Firebase:** syncPlayerFromDb recibe datos; nimate **reconstruye local** mv (romX/fromZ,	oX/toZ,startAt,speed,	,Date.now,serverNow?original Date.now), 	argetX/Y/Z,x/z, x/y/z100ms + move. 
- **mv swap en cambio r�pido de direcci�n:** 	=0?romX/fromZ,mv reemplaza,move:null?lerp else; **no se a�ade suavizado extra** (REMOTE_LERP probado en simulaci�n y **descartado**). 
- **Simulaci�n num�rica headless** (sender setTarget+updateMovement, remoto syncPlayerFromDb+nimate, 60fps, cambios cada 150ms, sin red): **reconstrucci�n remota sin error y sin salto extra en aislamiento**. A�adir REMOTE_LERP en la sim **aumenta** salto; **revertido**. En juego real, "saltos" probables por red/latencia/enderUI/equestAnimationFrame+RENDER_UI_MS, no por tomar posici�n directa; **no se pudo confirmar** sin navegador+Firebase+2 clientes. 
- **Posici�n en Firebase conservada** (x,y,z,move,online,stopMovement,x/y/z100ms,ServerValue.TIMESTAMP,serverTimeOffset,pplySkillHit,getTargetInCone,getDefenseFor) para no perderla; **x/y/z100ms + move no eliminados.** 
- **Anti-trampa NO implementada.** No se compara local p.x vs Firebase x/y/z; no se valida move/velocidad/distancia; pplySkillHit getTargetInCone getDefenseFor 	arget.health **cliente**; sin servidor/Auth; database.rules.json .validate no propiedad. Firebase conserva datos para detecci�n **futura**, no actual. 
- 
ode --check,smoke 7/7.

