# Continuación de PBE Dungeons

## Segunda entrega · 27 de diciembre de 2026

Este apartado actualiza la entrega anterior. Las referencias históricas a 125 losetas y 16 pruebas corresponden a la primera versión.

### Respaldo local

[ZIP anterior a esta entrega](C:/Users/aleja/.codex/visualizations/2026/12/27/01a2b556-e6c7-7fb3-aec6-0c4767b3d5d4/game-20261227-035452/game.zip) · 1.788 archivos.

SHA-256 · `339cf7b4c46885a00d819d89450438d62f213d66a8b9f22d1978f80df9e1b6f2`

El ZIP cubre los archivos locales. No se modificó ni se respaldó la base remota durante esta entrega. Los 189 identificadores de modelos siguen presentes y cada GLB coincide byte por byte con el respaldo.

### Estado por pedido

| Punto | Cambios implementados | Comprobación |
|---|---|---|
| 1. Armaduras | El suelo usa la escala 0,7 del personaje. Etiquetas reducidas y fotos estáticas de los GLB. Ceniza se conserva. | Edge generó 22 miniaturas, 13 en el cuerpo y 9 en la mochila. Falta valorar en partida la escala a distintas distancias. |
| 2. Mochila | Ventana ajustada a la grilla. El campo Slots de mochila admite de 1 a 200. Se usan 20 sin pieza o si falta el dato. | Se probaron cambios de capacidad. El excedente sigue accesible para retirarlo. |
| 3. Equipamiento | Estadísticas más grandes, separación, iconos vectoriales y huecos inertes. Cada pieza bilateral ocupa una instancia y muestra sus dos modelos. | Captura con Ceniza y prueba de hombreras. |
| 4. Admin | Se retiró Recursos del editor. Escape sigue disponible. | Revisión de menús e inicialización por rol. |
| 5. Placas | Vida verde más estrecha, sin marco, texto mayor e iconos en placas y grupo. Se conserva Tanque como rol jugable existente. También hay icono Melee. | Pruebas locales de selección y estado. |
| 6. Ítems | Información y categoría reunidas, formulario limpiable, listados fijos y selectores acotados. Se quitaron el ajuste en vivo, cancelar y los controles de icono y fondo. | Se creó una estación con espacios y se probaron los campos de categoría. |
| 7. Skills | Categoría, nombre y precio agrupados. Se mantiene el recorte del fondo. Alcance de 2 a 20 m, radio de 0 a 5 m y límite total de 0 a 99. | Radio cero afecta solo al principal. Con radio positivo, cero objetivos significa sin límite. Se probaron los límites y la exclusión de repetidos. |
| 8. Suelo | Cinco modos excluyentes, saldo visible, fondo transparente rayado, altura y restauración en un clic. Cupo base de 100, ampliación de 1 por 10 CR. Se conserva el coste anterior de 2 CR por loseta nueva para jugadores. | Pruebas de saldo, límite, repintado, restauración y textura en Edge. |
| 9. Pixel Art | Pintura y Copiado, grillas de 8 o 16 por loseta, paleta desplegable y galería lateral local. Se retiraron el sello, su radio, el botón de borrado y el color independiente. | Copia independiente, transparencia, omisión de casillas sin suelo, paleta y distribución. |
| 10. NPC | Catálogo de 51 criaturas y monstruos y 11 personajes. Acciones automáticas con selector manual. Patrulla por distancia, lista fija con detalles, botín filtrable, reparto, amenaza y cuatro mecánicas. | Simulación local de dos jugadores, tiradas, mochila llena, daño al finalizar y zonas en Three.js. Falta revisar las animaciones de cada GLB y la sincronización por red. |
| 11. Combinaciones | El teclado respeta los espacios en los campos de texto. Se conserva la casilla de estación de crafteo. | Se probaron entradas con espacios y el flujo de fabricación. Sin cambios en el nivel del taller. |

### Decisiones y diagnóstico

- La captura de atajos impedía escribir espacios. Los controles de edición ahora reciben el teclado. El campo de categoría nueva se incluía por error entre los controles de secciones. Se acotó la consulta a las casillas correspondientes.
- Los dos lados consultaban posiciones de inventario distintas. Se resuelve la instancia por parte corporal y la fotografía por lado. Las miniaturas se generan localmente y se reutilizan. Los objetos sin modelo conservan el arte disponible o una abreviatura.
- Restaurar marca la celda a nivel base y fija sus vértices compartidos sin borrar los datos de sus vecinas. Three r128 requería inicializar los metadatos de la textura. Se agregó una prueba de regresión.
- El NPC perseguía al último atacante. Ahora compara daño acumulado de jugadores vivos, incluso fuera de visión. El anfitrión fija la zona al empezar el lanzamiento y resuelve el impacto al terminar. El cono abre 90 grados. La onda tiene el ancho y el largo del tamaño configurado. Las áreas circulares usan ese valor como radio.
- La patrulla usa 6 m por defecto. Cada mecánica permite editar tamaño, daño, duración y recarga. Los valores iniciales son 4 m, 15 de daño, 2 s y 8 s. Las mecánicas se alternan. La detección de animaciones depende de los nombres de los clips.
- El botín se ofrece a quienes están en la sala al caer el NPC. Hay 15 segundos para elegir. Si todos votan antes, se resuelve en ese momento. Solo se tira entre quienes tienen la prioridad más alta, con un dado de 1 a 100 y desempate aleatorio. El resultado se muestra 7 segundos. Sin votos se descarta. Con mochila llena queda pendiente en la sala hasta que el ganador tenga espacio.
- La autoridad de combate sigue en un cliente de la sala. Quedan pendientes las pruebas con desconexiones, cambios de anfitrión, escrituras simultáneas y permisos de Firebase desplegados. No se desplegó código ni se cambiaron reglas remotas.

### Archivos y pruebas

Se modificaron index.html, interface.css, inventory.js, character.js, dungeon.js, services.js, combat.js y game.test.js. El generador assets/models/build-world-models.mjs actualiza los catálogos web e integrados. Los GLB de NPC están en assets/models/NPCs, separados en Criaturas, Monstruos y Personajes.

1. Ejecutar `npm test` para repetir las 28 pruebas automatizadas. Pasaron todas. También se usaron simulaciones externas de Firebase, perfiles admin y normal, animación del personaje durante 180 fotogramas y una página local aislada en Edge con WebGL.
2. En un entorno de prueba, abrir Crear ítem, editar una mochila, guardar y equiparla. Comparar las dos hombreras y probar retirar una mochila con objetos en las últimas posiciones.
3. En Suelo, colocar, modelar y restaurar. Verificar las esquinas, ampliar de 100 a 101 y comprobar el descuento. En Pixel Art, elegir una loseta en Pintura, editar y pasar a Copiado para aplicar el lienzo en otra casilla.
4. Configurar un NPC con mecánicas y un objeto al 100 %. Colocar su ítem de aparición. Con dos cuentas, alternar el daño, revisar el indicador de agro, salir del área antes del impacto y elegir Necesidad en ambas. Confirmar una sola entrega y su persistencia al recargar.

### Pendientes de diseño

Para los próximos dos sets, ajustar casco y hombros más cerca del cuerpo. Se espera el pedido de esos sets y la definición del nivel de taller.

---

## Primera entrega

## Restauración y alcance

El respaldo anterior a los cambios se creó el 26/12/2026 a las 23:32:20, hora local. Está en `C:\Users\aleja\.codex\visualizations\2026\12\27\01a2b556-e6c7-7fb3-aec6-0c4767b3d5d4\game-20261226-233220\game.zip`. Contiene 1.684 archivos y 100 entradas de carpetas, incluidos recursos, configuraciones, dependencias, cambios locales y respaldos anteriores. Se verificaron la lista completa y cada archivo byte por byte. Se volvió a calcular el SHA-256 al finalizar.

`ee6423026ed301ad3efef1eca50a29eea977ff0b1da71232fd314b927dfea36f`

Extraé el ZIP en una carpeta vacía y abrí esa copia para recuperar la versión inicial. El ZIP tiene acceso restringido en Windows a aleja y al usuario del sandbox. No está cifrado. En la misma carpeta hay instantáneas parciales del código de cada etapa. El proyecto no tenía repositorio Git. La carpeta qa contiene las herramientas aisladas y la captura de prueba.

**Firebase real pendiente.** No había una sesión administrativa disponible para exportar Realtime Database. No se ejecutaron migraciones, escrituras remotas ni despliegues de reglas. El ZIP local no contiene un respaldo remoto. Antes de entrar al juego conectado a la base actual, exportá desde Firebase Console la raíz de Realtime Database a un JSON privado fuera del proyecto y comprobá que incluya los catálogos, alpha y meta. El juego usa la configuración real incluso al abrirlo en localhost. Las pruebas de este informe se ejecutaron con datos simulados.

## Estado por pedido

| Apartado | Estado | Resultado y límite de la comprobación |
|---|---|---|
| 1 y 2 | Verificado localmente | Respaldo completo, puntos intermedios y pruebas por etapas. Exportación remota bloqueada por falta de acceso. |
| 3 | Implementado, pendiente en Firebase | Persistencia SESSION antes de restaurar o autenticar. Dos clientes simulados conservaron la despublicación de Ceniza. El segundo inició sin escrituras de catálogo. |
| 4 | Implementado, pendiente con el SDK real | El reloj usa rawDb directamente. Se comprobó la ruta y se ejercitaron los inicializadores con dobles locales. |
| 5 y 6 | Verificado en simulación | Creación de enemigo, lectura desde el segundo cliente, selector de spawn y aparición con nivel 7. Dummy propio, daño y reinicio a 1.000. Falta comprobar el render y la persistencia en una sala real. |
| 7 | Implementado, pendiente con dos sesiones reales | Preferencia local por UID. Los cambios de los objetos siguen sincronizados. |
| 8 | Verificación parcial | Se revisó en Edge el taller, HUD y grupo con datos de muestra a 1280 × 800. Se corrigieron solapamientos. Falta revisar el conjunto de ventanas, resoluciones pequeñas y la escena real. |
| 9 | Verificación parcial | Se retrajeron los ojos 4 mm y se adelantaron los codos 15 mm sobre el ajuste previo de juego. GLB real y 180 fotogramas por rol con transformaciones finitas. Falta valorar visualmente rostro, articulación y armaduras en movimiento. |
| 10 a 12 | Verificado en simulación | Estación configurable, colocación desde bolsa, clic simulado, receta, bloqueo de nivel, consumo parcial de pila, resultado y XP. Se ensayó el rechazo de la operación conjunta. Faltan las rutas alternativas de entrega en vivo. |
| 13 y 14 | Verificación parcial | Se conserva el cono y la selección por targets. El círculo usa el centro como referencia, limita el alcance y aplica un impacto por enemigo. Se verificaron objetivo principal, secundarios, exclusiones y límite. Falta probar el apuntado sobre relieve y la regresión completa de habilidades clásicas. |
| 15 a 17 | Verificado en simulación | Permisos del editor, saldo insuficiente, pinta y repinta, límite del pincel, ampliación a 125, categoría, miniatura y textura guardada. Falta validar concurrencia y recarga reales. |
| 18 | Verificado localmente | Retirados ventana, botones, eventos, importación, exportador GLTF y edición 3D. Se conservan la lectura y el render de piezas, texturas, GLB y modelos propios ya guardados. Se construyó una pieza antigua con textura. No se inspeccionaron ítems remotos. |
| 19 y 20 | Verificado localmente | Selector limitado a WORLD_MODELS. Un servidor de prueba detectó Muebles/Sillas, sirvió un GLB con espacio en el nombre y excluyó el NPC. Se guardó una categoría con estadísticas ocultas y se comprobó el cambio del formulario. |
| 21 a 24 | Verificado en simulación | Placas LVL, amenaza, objeto sin frame, selección de aliado por frame, alcance, cooldown, curación individual y grupal con tope de vida. Falta la selección 3D real y la sincronización entre navegadores. |
| 25 a 27 | Parcial | 16 pruebas automatizadas pasaron. Hay comprobaciones de integración, del servidor y de composición visual. Pendientes medición de FPS y pruebas contra permisos desplegados. |
| 28 | Completado | Informe, parámetros y guía de prueba. |

## Diagnóstico y decisiones

- El enrutador añadía alpha/ al camino reservado .info/serverTimeOffset. La excepción ocurría antes de conectar efectos, ajustes, roles, NPC y enemigos. Esto explica por qué podía existir una escritura sin actualización visible. La creación de NPC ahora espera confirmación e informa errores. El dummy tenía además una restricción exclusiva de administrador.
- El catálogo inicial podía quedar desactualizado y la edición de una armadura mezclaba los datos iniciales con published verdadero. Se eliminó ese valor de la edición y se centralizó la escucha del catálogo. Las reglas locales reservan la publicación al administrador. No se reprodujo una escritura del usuario normal en producción ni se puede atribuir el incidente original a una cuenta concreta.
- La decoración usaba una misma clave de localStorage para todas las cuentas del navegador. Ahora se añade el UID y el valor inicial es bloqueado. Las pestañas abiertas de la misma cuenta no intercambian los controles en vivo.
- Las filas de botín compartían clase CSS con los ingredientes y podían invalidar el guardado de una receta. La lectura ahora está limitada al formulario correcto.
- Las recetas nuevas van a craftRecipes global para poder usarlas entre lobbies. Las anteriores en alpha/dungeonData/<sala>/craftRecipes se leen junto a las globales y se editan en origen. La configuración de categorías y las losetas publicadas usan meta/itemCategories y meta/tiles. Los diseños antiguos de pixel art quedan locales hasta volver a guardarlos como administrador.
- El progreso está en alpha/playerInventoryState/<personaje>/workshop. Los costes y la fabricación reutilizan la revisión de wallet y una actualización multirruta. La entrega se confirma al resolver la escritura. El límite adicional se guarda en world/extraTiles de la sala y se suma a floorAllowances existente.
- Cada grupo se deriva de los jugadores conectados de la mazmorra. Se reutilizan los efectos, transacciones de vida y cooldowns. Los frames cambian cuando cambia la información mostrada. Se evita redibujar toda la UI por movimiento, se reutiliza un anillo y se liberan mallas y texturas de suelo descartadas.
- **Límite de integridad**. Las reglas locales comprueban propietario de mundo y revisión del saldo. No verifican por sí solas el precio por loseta, la receta, el alcance de la curación o la autorización específica de un dummy dentro de enemies. Esas comprobaciones se realizan en el cliente. No se garantiza exclusión entre editores simultáneos con monederos distintos, ni protección ante clientes modificados. No se modificó database.rules.json.

## Parámetros y pruebas

En dungeon.js, settings define tiles = 100, tilePrice = 2 CR por pieza nueva, expansion = 25 y freeExpansionDev = true. Cambiar este último a false desactiva la ampliación gratuita de desarrollo. No hay cobros reales. El administrador construye sin coste y repintar no cobra. La XP necesaria arranca en 100 y aumenta 40 por nivel. La recompensa base de 20 se multiplica por el nivel requerido y se divide por uno más el cuadrado de la diferencia de niveles, con mínimo de 1 XP. El alcance de estación usa WORLD_ITEM_UI_RANGE = 7 en index.html. El máximo de objetivos 0 significa todos los elegibles. La curación grupal incluye al lanzador herido y prioriza cercanía.

1. Ejecutá `npm test` para las pruebas locales sin conexión a Firebase. Los ensayos adicionales se encuentran en qa junto al backup. Desde la raíz se puede ejecutar `node "<ruta de qa>\integration.cjs"` y `node "<ruta de qa>\watch.cjs"`. El segundo necesita el puerto 8080 libre.
2. Después del respaldo remoto, iniciá `npm run dev` y abrí http://127.0.0.1:8080 en dos pestañas independientes, sin duplicarlas. Iniciá una sesión por rol. Despublicá una armadura en Crear ítem, recargá ambas y comprobá la tienda. Revisá la consola y el bloqueo de decoración por cuenta.
3. Con el administrador guardá un NPC y asignalo a un ítem de spawn en Comportamiento. Colocalo en suelo libre. Probá Colocar dummy desde cada espacio propio. Verificá que un visitante no vea el editor.
4. En Crear ítem elegí una categoría y configurá sus campos. Marcá Estación de crafteo en Comportamiento, publicá el ítem y creá una combinación con nivel requerido. Comprá la estación, arrastrala al suelo y hacé clic cerca de ella. Probá Fabricar y una receta superior al nivel actual.
5. En Suelo activá el pincel, comprobá el saldo al ampliar y repintar, probá el límite y la ampliación gratuita. Como administrador guardá un diseño en Pixelart. Como propietario elegí la categoría y miniatura en Suelo. Recargá para verificar.
6. En Crear skill elegí Área circular, Curación individual o Curación de grupo. Configurá daño o curación, radio, alcance y máximo. Asigná la habilidad a una tecla. Mantenela para apuntar el círculo y soltala para lanzar. Para curar seleccioná un compañero herido con el personaje o su frame. Verificá vida y efectos en ambos clientes.
7. Para agregar objetos creá carpetas bajo assets/models, agregá GLB y recargá tras el aviso de generación. NPCs y Personajes quedan reservadas. La apertura directa por archivo sigue requiriendo regeneración manual.

## Archivos

- index.html integra formularios, inventario, NPC, interacción, HUD y render. character.js e index-personaje.html ajustan el modelo.
- auth.js, inventory.js, services.js y dungeon.js contienen sesión, catálogo, persistencia y balance. combat.js e interface.css son nuevos.
- dev.mjs y package.json incorporan el servidor local. assets/models/build-world-models.mjs y LEEME.md cubren el indexado.
- game.test.js agrega cinco pruebas. No se eliminaron archivos de recursos ni se modificaron las dependencias del juego.
