# Modelos del juego

Ejecutá `npm run dev` desde la raíz y abrí http://127.0.0.1:8080.
El servidor local regenera los catálogos al iniciar y al cambiar los GLB.
Esperá a que termine la generación y recargá el juego con F5.

Cada carpeta de objetos en `assets/models` aparece como categoría. También se admiten
subcarpetas, por ejemplo `Decoracion/Sillas`. Reservá `NPCs` y `Personajes` para sus
modelos. El filtro usa la carpeta, así que admite objetos con animaciones.
Los archivos que empiezan por guion bajo se ignoran. Usá nombres únicos y mantené
el nombre de los GLB que ya tienen ítems asociados.

Para abrir directamente el HTML sin servidor, regenerá manualmente con
`npm run build:assets` o `python actualizar_assets.py`. No edites los catálogos generados.
