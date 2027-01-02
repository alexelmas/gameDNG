# Directivas del proyecto

Consultar este archivo antes de hacer cualquier cambio en el proyecto.

## Principios

- **Cambios locales:** cuando se pida revisar o trabajar en los cambios pendientes del juego, leer `.local/changes.json`. Elegir como máximo cinco pendientes por pedido, primero por prioridad (Alta, Media, Baja) y luego por id, salvo indicación del usuario. Verificar los resultados y marcar solo lo completado con `done: true`. Conservar las altas y ediciones del administrador, registrar lo realizado en `RELEASE.md` y resumir lo hecho y lo pendiente. No publicar ni subir la lista a Firebase.

- **Registro de cambios:** anotar cada cambio del juego en `RELEASE.md` bajo «Pendiente de publicación».

- **Simplicidad primero:** esto es un sandbox para experimentar conceptos. Preferir siempre la solución más simple, limpia y mantenible.
- **Las peticiones son ideas, no órdenes literales:** interpretar la intención y aplicar buenas prácticas y lo más recomendable desde el punto de vista profesional, aunque la petición original sea simple o no óptima.
- **Paso a paso:** no adelantarse a nada. Si surge una idea para mejorar o extender el proyecto, preguntar antes de implementarla.

## Visión a futuro (solo contexto, no implementar aún)

- El proyecto debe poder crecer hacia un sistema de comercio/trade e inventario de objetos.
- La base debe permitir, más adelante, crear objetos comerciables y expandir zonas desde un modo desarrollador dentro del juego, sin tocar código.
- Pensar las funciones como capas independientes que modifican un dato central. Ejemplo: una capa de robo de vida y otra de curación deben poder activarse al mismo tiempo y afectar la vida simultáneamente sin conflictos.

## Estado actual

- Diamantes quietos, sin rotación.
- UI mínima monocroma: ventanas cuadradas del mismo tamaño y slots cuadrados, sin colores ni tutoriales.
- Priorizar lo básico y funcional; evitar agregar funciones de la visión futura antes de tiempo.
