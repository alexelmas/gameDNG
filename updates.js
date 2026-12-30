// Agregar las versiones nuevas al principio de la lista.
const releases=[
    {version:'1.3.0',changes:[
        'Refugios · Desde Amigos podés invitar a alguien a recorrer tu refugio. La visita no da acceso a la mochila ni a los cofres.',
        'Habilidades · Combiná daño físico y mágico, curación, resistencias y efectos periódicos. Cada efecto tiene su propia caja con duración e intervalo cuando corresponde.',
        'Pasivas · Elegí cuándo se activan y cuándo se apagan. Podés regenerar vida al bajar del 35 % y detener la curación al llegar al 100 %.',
        'Combate · Activá el acercamiento automático para caminar hasta estar en rango. Un ataque dirigido puede dañar al enemigo y darte beneficios a vos.',
        'Contagio · Ajustá la distancia, la cantidad de objetivos y la pérdida de intensidad. Los enemigos afectados no vuelven a propagar el efecto.',
        'Animaciones · Elegí ganchos o golpes según el arma y agregá estelas, espirales de energía o destellos al personaje.',
        'Sonidos · Escuchá y ajustá por separado el volumen y la duración del lanzamiento, el proyectil, el impacto y la resistencia.',
        'Inicio · Los planos se funden entre sí y el botón se pone verde cuando el personaje está listo para entrar.'
    ],fixes:[
        'Regeneración · Las correcciones de vida ya no activan la alerta roja de combate.',
        'Ataques · Apuntar o cancelar el acercamiento ya no dispara el gesto de golpe.',
        'Arremetida · El daño y el impacto pueden viajar sin proyectil visible. La opción Sin sonido también silencia el desplazamiento y los números de daño.'
    ]},
    {version:'1.2.0',changes:[
        'Arenas PvP · Elegí 1 vs 1, 2 vs 2 o 5 vs 5 con hasta dos niveles de diferencia. En modo libre pueden jugar hasta 10 personas de cualquier nivel.',
        'Preparación · Tenés 30 segundos para prepararte. Durante los últimos 5, los equipos vuelven a sus posiciones, a 50 metros entre sí, y quedan inmóviles hasta la señal.',
        'Terreno · Cada arena empieza con una loseta. Agregá las que quieras para darle forma al terreno. El diseño se guarda automáticamente.',
        'Mazmorras · Solo el dueño puede colocar spawns, hasta 10 por sala. También puede borrar la mazmorra con su contenido cuando todos hayan salido.',
        'Exploración · Como invitado podés abrir la tienda y elegir otra mazmorra. Desde Escape podés volver directo al refugio.',
        'Combate · Nuevos ataques con armas a dos manos y armas dobles. Al correr en combate, el personaje lleva el arma pesada sobre el hombro.',
        'Cápsulas · Todas las calidades comparten la recarga de su tipo. Vida tarda 60 segundos y energía, 30.',
        'Impresora · Poné varias recetas en cola. Los materiales se descuentan al agregarlas y podés consultar el orden en una sola fila.',
        'Recicladora · Hacé doble clic en la mochila para cargarla o arrastrá objetos desde un cofre. Podés seguir cargándola mientras trabaja y retirar objetos antes de iniciar el reciclaje.',
        'Regulador · Elegí Eco, Normal o Deporte. Sin regulador, las máquinas funcionan en modo Normal.',
        'Visitas · Comprar mejora tu reputación con cada comerciante. Alba paga créditos por agua, aloe y resina.',
        'Botín · Se muestran las dos elecciones más recientes. Al resolver una, aparece la siguiente pendiente.',
        'Objetos · Los ítems sueltos flotan y giran. Pasá el cursor para ver el nombre y hacé clic para recogerlos.'
    ],fixes:[
        'Combate · La tarjeta roja avisa al recibir un golpe. Un enemigo detrás de una puerta cerrada ya no activa la alerta por cercanía.',
        'Legibilidad · Los textos de combate aparecen más arriba y separados. Los enemigos también mantienen más distancia entre sí.',
        'Armas · Caminar ya no desenvaina el arma. Tras el último golpe, permanece dos segundos en la mano antes de guardarse.',
        'Inventario · Las placas, bobinas y núcleos se sueltan como recursos. El círculo del suelo desaparece al terminar un arrastre.',
        'Edificios · Apuntar a un edificio lejano ya no muestra el cartel de otro cercano. Los carteles quedan detrás de los menús.',
        'Tienda · La mochila aparece a la derecha. El nivel y el precio se ven al pasar el cursor por el artículo.',
        'Refugio · Los visitantes se mantienen cerca de las máquinas y hablan con menos frecuencia.',
        'Avisos · Las confirmaciones de botín se reemplazan en el mismo lugar, sin acumularse ni generar desplazamientos.'
    ]},
    {version:'1.1.2',changes:[
        'Visión · La niebla deja el escenario al 45 % de luminosidad y oculta a los personajes.',
        'Cajas · Doble clic para guardar. Arrastrá la pila completa o usá Shift para separarla.',
        'Visitas · Los comerciantes inspeccionan máquinas y se despiden tras cinco minutos sin interacción.',
        'Intercambios · La lista muestra qué materiales faltan en la mochila.',
        'Comercio · Una unidad por oferta y visita. Finalizar despide al comerciante.',
        'Combate · El enemigo bajo el cursor tiene prioridad al pulsar una habilidad.',
        'Inicio · Cámara orbital y grilla 3D. Nivel en una columna independiente.',
        'Refugio · Cinco comerciantes con horarios independientes y ofertas por nivel.',
        'Chat de sala · Enter abre el chat. Los mensajes duran 6 segundos.',
        'Botín · 72 % de armadura y 32 % de componentes en las balizas de Astra.'
    ],fixes:[
        'Pasivas · Si falla la regeneración, se comprueba la vida antes de reintentar con la escritura de las cápsulas.',
        'Refugio · Se ajustaron la escala de los visitantes y la altura de sus diálogos.',
        'Energía · Las máquinas en reposo dejaron de consumir energía.',
        'Producción · Cada potenciador se asigna a una sola máquina compatible.',
        'Reciclaje manual · Moverse pausa el contador sin perder el avance.'
    ]}
];

globalThis.astraTips=[
    '¿Sabías que el riego por goteo acelera un 25 % el cultivo de aloe?',
    'Para acelerar dos impresoras necesitás dos controladores de impresión.',
    'Bloqueá una puerta antes de acercarte para evitar que entren enemigos.',
    'El modo ECO permite mantener más máquinas encendidas a menor velocidad.',
    'Si te movés mientras reciclás a mano, el progreso se pausa. Detenete para continuar.',
    'Pulsá Enter para hablar con los jugadores de tu sala.',
    'Cerrá el intercambio con la X para que el comerciante se quede en tu refugio.',
    'Podés retirar recursos antes de que el recolector se llene sin detenerlo.'
];

function renderWelcomeReleases(panel){
    for(const release of releases){
        const section=document.createElement('details');
        section.name='welcome-versions';
        section.open=release===releases[0];
        const summary=document.createElement('summary');
        summary.textContent='Release '+release.version;
        section.append(summary);
        for(const [title,rows] of [['Cambios',release.changes],['Correcciones',release.fixes]]){
            if(!rows?.length) continue;
            const heading=document.createElement('h3');
            heading.textContent=title;
            const list=document.createElement('ul');
            for(const text of rows){
                const li=document.createElement('li');
                li.textContent=text;
                list.append(li);
            }
            section.append(heading,list);
        }
        panel.append(section);
    }
}
if(typeof document!=='undefined') document.addEventListener('DOMContentLoaded',()=>{
    renderWelcomeReleases(document.getElementById('welcome-releases'));
});
