// Agregar las versiones nuevas al principio de la lista.
const releases=[
    {version:'1.5.0',changes:[
        'Misiones del refugio · Vega, Bruno, Tano, Alba y Luz traen 15 encargos. Buscá el signo de exclamación amarillo para aceptar una misión.',
        'Entregas · Cuando tengas todos los materiales en la mochila, aparecerá un signo de interrogación amarillo sobre el visitante. Si ya se fue, podés entregárselos cuando vuelva.',
        'Seguimiento · Debajo de las visitas podés consultar qué materiales te faltan y desplegar la lista de misiones terminadas. Tu progreso se guarda entre partidas.',
        'Recompensas · Ganá créditos, experiencia y reputación. Algunos encargos también te dan una pieza de armadura acorde a tu nivel.',
        'Reputación · Ahora podés superar el nivel 4 con cada visitante. A medida que ganes su confianza, Alba y Luz te pedirán más materiales y te pagarán más créditos.'
    ],fixes:[
        'Al detenerte, el arma sigue el movimiento de tu antebrazo y tu muñeca sin volver a quedar horizontal.',
        'El signo de exclamación sobre los visitantes es más alto y se distingue mejor.'
    ]},
    {version:'1.4.0',changes:[
        'Equipamiento · Abrí Puntos disponibles debajo de tus estadísticas y tu equipo para repartir los puntos sin perder de vista tus atributos.',
        'Combate · Al cargar un disparo, tu personaje apunta con ambas manos. Si volvés a disparar enseguida, encadena el tiro sin bajar los brazos.',
        'Proyectiles · Algunas habilidades disparan en línea recta al torso del objetivo y otras trazan un arco hasta el suelo.',
        'Refugio · Al construir, vas a ver tierra, ramas y plantas al pie de los muros. Más allá aparecen grandes rocas y cráteres.',
        'Visitantes · Las columnas Entregás y Recibís te muestran qué incluye cada intercambio antes de aceptarlo.',
        'Energía · Los colores del regulador indican el consumo por segundo respecto del modo normal. Eco ahorra un 60 % y Deporte consume el doble.',
        'Música · Sumamos dos temas para el refugio y dos para el combate. Cada lista recuerda qué escuchaste entre partidas y se mezcla de nuevo al terminar.',
        'Inicio · Pasá el cursor sobre las tres armaduras que aparecen encima de los consejos. La rotación se pausa mientras leés sus atributos.'
    ],fixes:[
        'Los efectos sin límite de tiempo siguen activos sin ocupar espacio en la tarjeta del personaje.',
        'El contador de FPS aparece junto a los créditos y la energía para que la lista de visitas no lo tape.',
        'Los visitantes ahora proyectan sombras cuando las tenés activadas.',
        'La cámara respeta el límite de alejamiento desde el momento en que entrás a la partida.'
    ]},
    {version:'1.3.0',changes:[
        'Visitas entre amigos · Abrí Amigos desde tu refugio para invitar a alguien a recorrerlo. Tus cofres y tu mochila siguen siendo privados.',
        'Pasivas · Podés equipar hasta tres desde Spells. Algunas se activan cuando te queda poca vida y te curan hasta recuperarte.',
        'Combate · Algunas habilidades te acercan al enemigo antes de atacar. Otras te curan o aumentan tu resistencia al acertar un golpe.',
        'Resistencias · La esfera naranja indica protección física, la azul indica protección mágica y la blanca combina ambas.',
        'Exploración · Más allá de los muros vas a ver un desierto de tierra roja, rocas y plantas secas. Las puertas tienen una botonera luminosa al costado.',
        'Inicio · Cuando el personaje esté listo, el botón Entrar se pondrá verde. Las cámaras cambian con una transición suave.',
        'Configuración · Podés bajar el volumen de los efectos sin cambiar la música y activar el suavizado de bordes.'
    ],fixes:[
        'La tarjeta del personaje ya no parpadea en rojo al corregirse la vida durante una curación.',
        'Al cancelar un acercamiento, el personaje ya no golpea el aire. Las armas acompañan mejor la carrera.',
        'Las arremetidas sin proyectil respetan el tiempo de impacto y los golpes silenciosos ya no reproducen un sonido extra.',
        'Los cables doblan en curva y las puertas ya no sobresalen por encima de la pared.'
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
    'Abrí Amigos desde tu refugio para invitar a alguien. Tiene dos minutos para aceptar.',
    'Si tu personaje empieza a acercarse para atacar, hacé clic en otro destino para cancelar el golpe.',
    '¿Ves una esfera blanca? Tenés resistencia física y mágica al mismo tiempo.',
    'En Spells podés equipar hasta tres pasivas. Pasá el cursor por sus iconos para ver cuándo se activan.',
    'El símbolo ∞ indica que un efecto no tiene temporizador. Puede terminar al cumplirse una condición.',
    'En la arena libre pueden enfrentarse hasta diez jugadores de cualquier nivel.',
    'La impresora reserva los materiales al poner una receta en cola. Podés elegir la siguiente mientras trabaja.',
    'Con la recicladora abierta, hacé doble clic en un objeto de la mochila para cargarlo.',
    'La luz roja de la puerta indica que está bloqueada. La verde indica que podés pasar.',
    'Si te cuesta escuchar la música, bajá solo los efectos en Configuración.',
    'Para ganar fluidez, bajá la resolución de renderizado y la calidad de las sombras.',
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
