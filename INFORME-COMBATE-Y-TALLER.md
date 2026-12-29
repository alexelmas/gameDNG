# Combate, equipo inicial y taller

## Respaldo previo

[game.zip](<C:/Users/aleja/.codex/visualizations/2026/12/27/01a2b556-e6c7-7fb3-aec6-0c4767b3d5d4/game-20261227-045923/game.zip>) contiene 1688 archivos. Se verificó la integridad del ZIP antes de editar. En la misma carpeta se guardaron los modelos retirados y las capturas de prueba. El respaldo cubre los archivos locales del proyecto. No se modificó Firebase en producción.

## Completado y verificado localmente

| Área | Cambio y comprobación |
| --- | --- |
| NPC y habilidades | Los selectores Proyectil e Impacto son independientes. Hay cuatro proyectiles y cinco impactos, más la opción de desactivar cada uno. Se verificaron el guardado de mecánicas, el render 3D y la resolución única del daño al finalizar el lanzamiento. |
| Puño | La ejecución dependía de soltar la tecla. Ahora comienza al pulsar y la animación dura 0,4 s. Se conservan los tiempos de lanzamiento configurados. Un golpe sin objetivo válido puede animarse sin causar daño. Se probó que soltar o repetir no duplica el golpe. |
| Equipo | Se conservó Ceniza y se crearon cuatro sets con variaciones entre lados. El arma heredaba la inclinación del brazo. Se compensó esa rotación alrededor de la empuñadura. Se revisaron los modelos equipados y las 45 miniaturas. |
| Pixel art | La galería distribuía las entradas en varias columnas. Ahora tiene una columna desplazable. Se comprobó con 12 presets de prueba. |
| Botín | Las tarjetas entran con desplazamiento y fundido. Tras votar o pasar, la cola se compacta. Los resultados quedan separados. Se comprobó el desplazamiento y la retirada de una tarjeta entre 12, además de las tiradas y la entrega con mochila llena. |
| Taller | Las recetas muestran miniaturas, cantidades disponibles y necesarias. Seleccionar una receta completa los espacios según la mochila. Los materiales se consumen al finalizar. El editor separa formulario y lista, con desplazamiento independiente para la lista. Se corrigieron la superposición del nombre y los contadores centrados sobre los modelos. |

## Balance inicial

Valores totales de las nueve piezas de cada set, editables por pieza en gear.js. Los daños y defensas se indican para cada tipo por separado.

| Nivel | Set | Vida | Daño físico / mágico | Defensa física / mágica | Crítico | Velocidad | Espacios | CR por pieza |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Ceniza | 14 | 3 / 3 | 2 / 2 | 1 | 0,5 | 20 | 10 |
| 2 | Junco | 28 | 6 / 6 | 4 / 4 | 2 | 1 | 24 | 15 |
| 3 | Cobre | 42 | 9 / 9 | 6 / 6 | 3 | 1,5 | 28 | 20 |
| 4 | Marea | 56 | 12 / 12 | 8 / 8 | 4 | 2 | 32 | 25 |
| 5 | Eclipse | 70 | 15 / 15 | 10 / 10 | 5 | 2,5 | 36 | 30 |

Se retiraron del catálogo activo y de assets/armor los diseños COP versión 1, cuero, hierro y Soldier. Las definiciones antiguas reconocidas quedan ocultas. Las copias guardadas pueden usar la pieza equivalente de Ceniza para permitir retirarlas o venderlas. No se eliminaron registros remotos. Los valores personalizados guardados pueden diferir de la tabla.

## Pruebas y reproducción

Pasaron 32 pruebas con `node --test game.test.js`. La integración local usó dos perfiles y una base simulada. Se probaron también carga de GLB, 180 cuadros de animación, inventario, agro, botín, estación, cancelación, consumo y experiencia. Las capturas de Edge se hicieron con datos de prueba.

1. En Crear skill o en una mecánica de NPC, combiná Cometa de fuego y Explosión de brasas. Guardá y probá contra un dummy o un personaje. El efecto visual no aplica daño adicional.
2. Equipá un arma del nivel del personaje. Pulsá y soltá la tecla asignada a un puño instantáneo con un objetivo en alcance.
3. Abrí Pixel art con varios presets. Generá varios objetos de botín y probá Pasar y Necesidad.
4. En Crear combinación, asigná ingredientes, resultado y duración de 2 segundos. El rango es de 0 a 3600 segundos. Cero mantiene las recetas instantáneas. En una estación, seleccioná la receta y pulsá Fabricar. Probá cerrar antes de terminar y después dejarla completar. Los resultados de habilidad se arrastran a la barra.

## Archivos y límites

Los cambios principales están en index.html, interface.css, combat.js, character.js, index-personaje.html, gear.js, inventory.js, services.js y game.test.js. Los modelos y catálogos están en assets/armor. Se añadió generar_armaduras_inicio.py y se ajustaron generar_ceniza.py y actualizar_catalogo_armaduras.py.

Quedan pendientes de verificación la sincronización con dos clientes reales y el balance durante partidas prolongadas. Los ítems sin modelo o arte conservan la representación de texto del inventario. No se publicó una versión ni se ejecutó una migración remota.
