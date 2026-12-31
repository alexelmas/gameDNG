# Registro de cambios

## Pendiente de publicación

### Neón de esquina

- Las esquinas interiores de las paredes reciben una luz celeste al colocar o quitar losetas. Cada luz se atenúa brevemente cada 90 a 240 segundos.
- En Calidad visual se pueden ajustar el color y el alcance del halo entre 0 y 250 %. El 0 % apaga las luces. Los ajustes se guardan en el dispositivo.

### Supervivencia y botín exterior

- La curación automática se suspende en el exterior. Se mantiene el uso manual de cápsulas médicas.
- Oxígeno y filtros de aire de 30, 60 y 100 segundos, imprimibles en niveles 1, 3 y 5. Se usan desde la mochila, la barra rápida o la bolsa de expedición. Los límites son 150 segundos de oxígeno y 100 de filtro.
- Un gólem pequeño emerge de la arena, avisa con un círculo y golpea una vez si el jugador sigue dentro. La defensa física y los escudos reducen el daño.
- Cajas de seis casillas con tres lotes comunes distintos y un objeto raro. Cada caja tiene un 25 % de probabilidad de equipo raro o épico adicional y un 1 % de legendario del nivel del personaje. Se puede recoger por doble clic o en conjunto. Lo que no entra permanece en la caja durante la salida.
- El viento gira gradualmente hacia un nuevo rumbo cada 6 a 15 segundos.

### Decoraciones y cables

- El recuadro de selección se ajusta al cuerpo visible de la decoración. El resplandor y los aros del suelo quedan fuera de la selección.
- Los cables son más finos y semitransparentes, con los mismos colores y pulsos de actividad.

### Tormenta exterior

- La arena en movimiento cruza la pantalla por delante del personaje y las rocas. El borde del círculo de visión queda opaco.
- Las rocas grandes bloquean el paso. Las piedras pequeñas siguen siendo decorativas.
- Las cajas y sus restos se desvanecen entre 9 y 13 metros para ocultar su carga y descarga incluso con el zoom más alejado.

### Combate y equipamiento

- La placa propia resume los últimos ocho golpes de enemigos y jugadores que quitaron vida. Indica atacante, tipo de daño, totales físico y mágico y el mayor golpe después de defensas y escudos.
- «Inspeccionar» en la placa de otro jugador abre su equipamiento y estadísticas junto a los tuyos en modo de solo lectura.

### Controladores y refugio

- Cada recolector muestra «Recolectar» con la cantidad y la × a la derecha. Los cables entre máquinas vecinas arrancan más adentro de la base.

| Mejora | Precio por controlador | Recolección | Impresión |
| --- | ---: | --- | --- |
| Inicial | — | 2 enlaces, 1 activo | 1 impresora, +25 % de velocidad |
| Primera | 500 CR | 3 enlaces, 2 activos | 2 impresoras, +40 % de velocidad |
| Segunda | 1500 CR | 4 enlaces, 4 activos | 3 impresoras, +50 % de velocidad |

- Los controladores conservan su nivel al recogerlos y volver a colocarlos. Cada mejora se paga por separado.
- El controlador de recolección permite vincular y desvincular recolectores del mismo recurso uno por uno. Alterna los turnos cuando hay más máquinas que puestos activos.
- Cada enlace tiene un tubo en el modelo. Su luz coincide con la máquina vinculada. Rojo indica reposo o pausa, verde indica producción y celeste indica que la cosecha está lista. Los tubos sin enlace quedan en rojo.
- Los cables de recolección ahora son coral y usan las curvas, la cubierta y los pulsos de la red del refugio.
- Las nuevas impresiones reciben la velocidad del controlador asignado. Las mejoras no aumentan el consumo del controlador ni suman un recargo por cada impresora. Cada impresora conserva su consumo normal.
- Los NPC evitan los controladores de recolección al caminar y buscan un punto libre si quedan atrapados al colocar uno.
- La impresora distingue entre estar fuera de alcance y seguir en construcción.
- Las misiones empiezan plegadas. La mochila solo se abre automáticamente al iniciar si el personaje no tiene una impresora colocada.

### Visitas e interfaz

- Los NPC visitantes entran y salen únicamente por escotillas terminadas. Si no hay una disponible, esperan. Cada cámara admite una persona a la vez y usa el mismo ciclo de despresurización de 10 segundos para visitantes y jugadores. Al intentar cruzar una escotilla ocupada se indica quién la usa y cuánto falta.

- La cola muestra hasta cuatro trabajos en dos columnas con desplazamiento vertical. Cada trabajo conserva su tamaño. En pantallas angostas la cola pasa debajo de la impresión.

- Una impresora con resultados listos puede recibir trabajos de otra. Los avisos distinguen la falta de energía de la falta de impresoras libres.
- Los resultados listos se recorren con flechas y un contador en una sola tarjeta. El botón verde retira el objeto elegido. Sin cola, la tarjeta ocupa el espacio junto a la impresión activa.

- La estrella flota sin fondo en la esquina superior derecha de la ficha de receta. El contorno amarillo se rellena al guardarla como favorita.

- El contador de materiales incluye las piezas propias en producción, en cola y pendientes de retiro. La marca y el contador se ven en verde desde la primera pieza pendiente, incluso si aún falta otra (1/2). Al pasar el mouse se detallan las cantidades en la mochila, en impresoras y faltantes. Para fabricar hay que recolectarlas.
- La flecha del título cambia entre impresoras cercanas sin perder la receta abierta.
- La estrella de la receta guarda favoritas por personaje en el navegador. La estrella junto al buscador las filtra en todas las categorías.

- Los controles de los edificios se abren con un clic de forma predeterminada. Se mantienen al mover el puntero o usar sus botones y se cierran al hacer clic fuera. Siguen vigentes las restricciones de distancia y disponibilidad del edificio.
- Configuración permite volver a abrir los controles al pasar el mouse, con el cierre anterior de tres segundos. La elección se guarda en el navegador.
- El inicio incluye dos tablones públicos, Bugs e Ideas. Los mensajes aparecen en tiempo real, con los más recientes primero. Las cuentas con correo verificado pueden publicar hasta 600 caracteres por mensaje. No se muestra el correo del autor.

### Publicación de los tablones

Los mensajes se guardan en Firebase Realtime Database en `feedback/bugs` y `feedback/ideas`. Se conservan entre despliegues de Vercel. Git contiene el código y las reglas de acceso.

Antes del primer despliegue, integrar la sección `feedback` de `database.rules.json` en las reglas activas de Realtime Database y publicarlas. Conservar las demás reglas del servidor. Verificar con dos sesiones que una cuenta verificada pueda publicar y que un visitante pueda leer el mensaje sin recargar.
