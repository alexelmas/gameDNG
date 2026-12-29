# Tienda, habilidades de rol y equipo avanzado

## Respaldo e instalación

El [respaldo previo](<C:/Users/aleja/.codex/visualizations/2026/12/27/01a2b556-e6c7-7fb3-aec6-0c4767b3d5d4/game-20261227-054025/game.zip>) del 27/12/2026 a las 05:40 contiene 371 archivos de proyecto. La [copia ampliada](<C:/Users/aleja/.codex/visualizations/2026/12/27/01a2b556-e6c7-7fb3-aec6-0c4767b3d5d4/game-20261227-054025/game-completo.zip>) añade dependencias, cachés y respaldos locales. Se comprobó la integridad de ambos ZIP. Para volver a la versión anterior, extraer en una carpeta limpia. Los cambios se hicieron en el proyecto local. No se desplegó el juego ni se modificaron datos remotos.

## Tienda y fichas

- La [captura de prueba](<C:/Users/aleja/.codex/visualizations/2026/12/27/01a2b556-e6c7-7fb3-aec6-0c4767b3d5d4/game-20261227-054025/tienda.png>) usa artículos de ejemplo para mostrar la comparación. La tienda real de esta versión empieza vacía. La columna izquierda admite compras y ventas. La derecha muestra la mochila en cuadrícula y el equipamiento. En pantallas muy estrechas se apilan.
- El catálogo anterior daba por publicado cualquier artículo sin marca explícita. Ahora cada publicación de tienda guarda **shopListed** junto con **published**. Las publicaciones anteriores quedan desmarcadas en esta versión sin borrar objetos. Para habilitar una pieza, marcar su casilla en Crear ítem. Se puede volver a desmarcar. Las habilidades de rol se publican en Spells por separado.
- El equipo podía aparecer como casilla libre porque el registro guardaba solo la referencia a la definición. Se resuelve esa referencia y se compara por pieza, incluso para hombros, brazos, piernas y pies. A la izquierda queda el artículo seleccionado y a la derecha el equipado. Si no hay una pieza equivalente se muestra una sola ficha.
- Las fichas son opacas. Se quitaron tipo, tiempos de construcción y recolección, estadísticas en cero y precio de reventa. El precio unitario de tienda figura al pie en amarillo. La lógica de reventa sigue vigente.

## Combate y Spells

- El arma compensaba todo el giro del brazo, incluido el apuntado horizontal. Ahora conserva el giro deseado y usa la boca del arma como origen. Al caminar se limita a 90° por lado. En reposo el personaje puede reorientarse.
- Una nueva orden de movimiento con clic derecho o el freno con Espacio interrumpen el casteo incluso con **Quedar quieto**. Se cancela el gesto y se libera la recarga provisional. Se conserva el desplazamiento previo en habilidades que permiten caminar mientras se lanzan.
- [Doce proyectiles, trece impactos y seis efectos de carga](<C:/Users/aleja/.codex/visualizations/2026/12/27/01a2b556-e6c7-7fb3-aec6-0c4767b3d5d4/game-20261227-054025/efectos.png>). El cometa de fuego lleva la estela alineada al vuelo. Los efectos de cada etapa se pueden desactivar. Los efectos visuales no suman daño.
- El botín espera 30 segundos en lugar de 15. El fondo de cada tarjeta se vacía con el reloj compartido. Si todos votan antes, la tirada se resuelve de inmediato.
- En **Crear skill**, elegir Tanque, DPS o Healer, indicar el nivel y marcar **Publicar en Spells**. DPS conserva el identificador interno caster. Las habilidades sin rol siguen en el circuito de objetos. Las nuevas habilidades de rol no se compran ni se venden.
- En [Spells](<C:/Users/aleja/.codex/visualizations/2026/12/27/01a2b556-e6c7-7fb3-aec6-0c4767b3d5d4/game-20261227-054025/spells.png>) se ven los desbloqueos del rol. Las activas se pueden añadir o arrastrar a la barra. Para asignar una tecla, pulsar el espacio de la barra y luego la tecla. Las pasivas se aplican automáticamente una vez por definición. Cada pasiva permite elegir una estadística y su aumento. No se crearon habilidades de ejemplo en la base de datos.

## Modelos y balance inicial

- [Fénix, Boreal, Ónice, Serafín y Cosmos](<C:/Users/aleja/.codex/visualizations/2026/12/27/01a2b556-e6c7-7fb3-aec6-0c4767b3d5d4/game-20261227-054025/epicos.png>) cubren los niveles 6 a 10. Eclipse conserva el nivel 5. Se mantienen nueve piezas por set. En el nivel N el set completo aporta 14×N de vida, 3×N en cada daño, 2×N en cada defensa, N de crítico, 0,5×N de movimiento y 20 + 4×(N−1) espacios.
- [Sesenta piezas adicionales](<C:/Users/aleja/.codex/visualizations/2026/12/27/01a2b556-e6c7-7fb3-aec6-0c4767b3d5d4/game-20261227-054025/arsenal.png>) distribuidas en diez niveles. Vanguardia combina armas cuerpo a cuerpo y escudos. Pulso combina cañones de antebrazo y relojes o pantallas. Astral combina báculos y orbes flotantes. Los secundarios usan la casilla de brazalete. Se pueden combinar sin restricción de clase. Las mecánicas del ataque siguen dependiendo de la habilidad.
- El precio base de cada pieza es 10 + 5×(N−1) CR. Se puede editar en el creador. El catálogo contiene 150 artículos de equipo y 280 modelos GLB.

## Verificación local

Pasaron 40 pruebas con `node --test game.test.js`. La integración local con dos perfiles y almacenamiento simulado cubrió publicación individual, equipo bilateral, desbloqueos, pasivas, barra de acciones, orientación 3D, botín y taller. En Edge se revisaron los modelos, los efectos, el editor, los tiempos del botín y las fichas de tienda.

Quedan por probar la sincronización con dos jugadores reales, el rendimiento en otros equipos y el balance en partidas largas. Los controles de rol y nivel se aplican en el cliente. No se cambiaron las reglas de Firebase.

Los cambios se concentran en index.html, index-personaje.html, interface.css, combat.js, character.js, dungeon.js, services.js, inventory.js, gear.js, game.test.js y assets/armor. El generador nuevo es generar_equipo_avanzado.py. Se retiró la tabla de comparación anterior. Se conservaron los modelos existentes.
