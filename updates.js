// Agregar las versiones nuevas al principio de la lista.
const releases=[
    {version:'1.7.0',changes:[
        'Nueva portada · Recorre seis diseños de refugio, mira las máquinas en marcha y descubre cómo sobrevivir en el desierto. Al elegir tu personaje, la cámara gira a su alrededor.',
        'Llegada al refugio · Iria y Gael te acompañan hasta la escotilla. Durante la primera guía, cada unidad que recolectas o fabricas tarda 10 segundos.',
        'Ayuda de Iria · La X minimiza la explicación. Pulsa el signo de interrogación para retomar el mismo paso.',
        'Equipamiento · Los visitantes tienen conjuntos propios. Vanguardia estrena escudos angulares y tu personaje guarda el arma al descansar o trabajar.',
        'Música · Umbral acompaña la portada y sigue sonando cuando eliges un personaje.',
        'Pantalla · Si usas movimiento reducido, puedes reproducir la animación desde la portada. Se conservan tus preferencias de calidad visual.'
    ],fixes:[
        'En línea, los cambios de armadura se ven aunque los datos de los objetos lleguen tarde.',
        'Las descargas de modelos se reintentan si se interrumpen. La introducción espera a que estén listos.',
        'Se ajustaron las sombras, el apoyo de los pies y la postura al disparar. Las lámparas ya no muestran aros en el suelo y la impresora mueve el cabezal de lado a lado.',
        'La ventana de versiones conserva el borde inferior y las esquinas redondeadas al desplazarte por las notas.'
    ]},
    {version:'1.6.2',changes:[
        'Neón de esquina - Las esquinas interiores de las paredes reciben una luz celeste que se atenúa de vez en cuando. En Calidad visual puedes ajustar su color y alcance (0 % la apaga).',
        'Supervivencia en el exterior - La curación automática se pausa en el exterior. Aún puedes usar cápsulas. Hay oxígeno y filtros de aire (30/60/100 s) imprimibles y usables desde mochila, barra rápida o bolsa. Límite: 150 s de oxígeno y 100 de filtro.',
        'Amenaza y botín - Un gólem emerge de la arena, avisa con un círculo y golpea si sigues dentro (la defensa y los escudos reducen el daño). Las cajas traen botín por niveles de rareza y lo que no entra queda en la caja hasta que sales. El viento cambia de rumbo gradualmente.',
        'Tormenta y refugio - La arena pasa por delante del personaje y las rocas; las rocas grandes bloquean el paso. Las cajas se desvanecen a distancia. Desde el exterior el refugio se ve como silueta oscura y la luz se desvanece cerca de las paredes.',
        'Controladores - El de recolección vincula recolectores del mismo recurso (con turnos si hay más máquinas que puestos), muestra tubos de estado por enlace y conserva su nivel al moverlo. El de impresión asigna velocidad a las impresoras; sus mejoras se pagan por controlador.',
        'Impresoras y recetas - La cola muestra hasta cuatro trabajos en dos columnas. Puedes enviar trabajos a otra impresora con resultados listos, recorrer resultados con flechas y retirar el elegido. La estrella guarda recetas favoritas por personaje y el buscador las filtra.',
        'Combate y equipamiento - Tu placa resume los últimos 8 golpes recibidos (atacante, tipo y daño tras defensas). «Inspeccionar» abre el equipamiento y estadísticas de otro jugador junto a los tuyos, en solo lectura.',
        'Visitas e interfaz - Los NPC usan solo escotillas terminadas (una persona por cámara, mismo ciclo de 10 s). Los controles de edificios se abren por clic (configurable a hover). El inicio suma tablones públicos de Bugs e Ideas en tiempo real.'
    ],fixes:[
        'Decoraciones y cables: la selección se ajusta al cuerpo visible; los cables son más finos y semitransparentes, con sus colores y pulsos.',
        'Los contadores de materiales incluyen piezas en producción/cola/pendientes y muestran el detalle al pasar el mouse. La flecha del título cambia de impresora sin perder la receta.',
        'Los NPC evitan controladores al caminar y la impresora distingue falta de alcance de construcción en curso. Avisos más claros entre falta de energía y falta de impresoras libres.',
        'La arena permanece quieta dentro del refugio; el borde del círculo de visión queda opaco y la cámara mantiene su comportamiento al alejar.'
    ]},
    {version:'1.6.1',changes:[
        'Vista desde el refugio · La arena permanece quieta mientras estás adentro. La luz se desvanece a pocos metros de las paredes, incluso al alejar la cámara.',
        'Expediciones · Al cruzar la escotilla, la luz cambia poco a poco y el viento vuelve a levantar arena. Desde el exterior, el refugio se ve como una silueta oscura.'
    ],fixes:[
        'La recicladora muestra el tiempo en segundos enteros. El consumo de las máquinas se muestra con hasta tres decimales. Los tiempos de trabajo y el gasto de energía siguen siendo los mismos.'
    ]},
    {version:'1.6.0',changes:[
        'Expediciones · Fabrica la escotilla de seguridad y arrástrala al desierto, junto a una pared. La cámara ocupa su propia loseta exterior y deja libre el interior. Pulsa la puerta redonda para entrar al túnel. Tras 10 segundos se abre la puerta del otro extremo.',
        'Tormenta de arena · El viento levanta arena cuando sales del refugio. Desde el exterior, sus paredes ocultan el interior. Busca cajas entre los restos de las dunas. Sigue la flecha para volver. La arena te ralentiza un 30 %. El aviso estima cuándo volver según tu velocidad y el oxígeno restante. Sin filtro pierdes vida y sin oxígeno mueres.',
        'Salvamento · Los cofres cambian de lugar en cada expedición. Cada grupo de tres aperturas tiene un 90 % de probabilidad de incluir una pieza de tu nivel de rareza Rara, Épica o Legendaria. Los materiales comunes vienen en lotes de 2 a 4. Hay diez restos raros. Siete también aparecen en el exterior y tres solo se consiguen derrotando enemigos.',
        'Bolsa de expedición · Tienes diez casillas junto a la mochila. Si mueres, pierdes el botín de la expedición. Vuelve por la escotilla y haz clic en el botín para pasarlo a la mochila.',
        'Armería · Descubre diez armas, incluidos báculos de nivel bajo. Imprime cinco con los cuatro componentes nuevos y restos de enemigos. Tano cambia piezas por armas y también las entrega en sus misiones.',
        'Controlador de recolección · Elige dos recolectores del mismo recurso. Cuando uno llena su depósito, se activa el otro. Sigue los cables de colores y retira la producción desde el controlador o desde cada máquina.',
        'Regulador · Usa − y + para modificar el consumo y la velocidad. El centro muestra el ajuste actual y vuelve a 0 % al pulsarlo. Empiezas con ±20 % en pasos de 10 %.',
        'Mejoras del regulador · Cada nivel amplía el rango y afina el ajuste. Los siguientes límites son ±30 %, ±40 %, ±50 % y ±60 %, con pasos de 5 %, 4 %, 2 % y 1 % respectivamente.',
        'Impresoras · En cada trabajo en espera, × devuelve los materiales a tu mochila y → envía el pedido a una impresora libre. Si no hay espacio para devolver todo, el pedido sigue en cola.',
        'Combate · Una cuenta regresiva sobre el personaje señala las interrupciones. Las tres clases pueden usar Liberación para quitar aturdimiento y silencio cada 180 segundos.',
        'Taller · Las decoraciones se mueven despacio. Haz clic para cambiar el color del neón sin alterar tu visión. Las luces de las máquinas reemplazan los iconos de reposo y el interruptor general deja de fabricarse.',
        'Interfaz · Los avisos aparecen arriba, un 30 % más grandes y durante el doble de tiempo. Pliega Misiones para ocultar los encargos activos. Al presionar Escape vas a ver a tu personaje en la confirmación.'
    ],fixes:[
        'Los enemigos pueden soltar armas desde el primer nivel. Tano ofrece armas en lugar de armaduras.',
        'Puedes usar máquinas desde cualquiera de las ocho losetas vecinas y pasar objetos de un cofre a la mochila con doble clic.',
        'El espacio vacío debajo de la mochila ya deja pasar los clics al mundo cuando abres la impresora.',
        'Se redujo el trabajo de cálculo de las conexiones del taller y de la separación de enemigos. Las máquinas siguen produciendo aunque estén fuera de cámara.'
    ]},
    {version:'1.5.0',changes:[
        'Misiones del refugio · Vega, Bruno, Tano, Alba y Luz traen 15 encargos. Busca el signo de exclamación amarillo para aceptar una misión.',
        'Entregas · Cuando tengas todos los materiales en la mochila, aparecerá un signo de interrogación amarillo sobre el visitante. Si ya se fue, puedes entregárselos cuando vuelva.',
        'Seguimiento · Debajo de las visitas puedes consultar qué materiales te faltan y desplegar la lista de misiones terminadas. Tu progreso se guarda entre partidas.',
        'Recompensas · Gana créditos, experiencia y reputación. Algunos encargos también te dan una pieza de armadura acorde a tu nivel.',
        'Reputación · Ahora puedes superar el nivel 4 con cada visitante. A medida que ganes su confianza, Alba y Luz te pedirán más materiales y te pagarán más créditos.'
    ],fixes:[
        'Al detenerte, el arma sigue el movimiento de tu antebrazo y tu muñeca sin volver a quedar horizontal.',
        'El signo de exclamación sobre los visitantes es más alto y se distingue mejor.'
    ]},
    {version:'1.4.0',changes:[
        'Equipamiento · Abre Puntos disponibles debajo de tus estadísticas y tu equipo para repartir los puntos sin perder de vista tus atributos.',
        'Combate · Al cargar un disparo, tu personaje apunta con ambas manos. Si vuelves a disparar enseguida, encadena el tiro sin bajar los brazos.',
        'Proyectiles · Algunas habilidades disparan en línea recta al torso del objetivo y otras trazan un arco hasta el suelo.',
        'Refugio · Al construir, vas a ver tierra, ramas y plantas al pie de los muros. Más allá aparecen grandes rocas y cráteres.',
        'Visitantes · Las columnas Entregas y Recibes te muestran qué incluye cada intercambio antes de aceptarlo.',
        'Energía · Los colores del regulador indican el consumo por segundo respecto del modo normal. Eco ahorra un 60 % y Deporte consume el doble.',
        'Música · Sumamos dos temas para el refugio y dos para el combate. Cada lista recuerda qué escuchaste entre partidas y se mezcla de nuevo al terminar.',
        'Inicio · Pasa el cursor sobre las tres armaduras que aparecen encima de los consejos. La rotación se pausa mientras lees sus atributos.'
    ],fixes:[
        'Los efectos sin límite de tiempo siguen activos sin ocupar espacio en la tarjeta del personaje.',
        'El contador de FPS aparece junto a los créditos y la energía para que la lista de visitas no lo tape.',
        'Los visitantes ahora proyectan sombras cuando las tienes activadas.',
        'La cámara respeta el límite de alejamiento desde el momento en que entras a la partida.'
    ]},
    {version:'1.3.0',changes:[
        'Visitas entre amigos · Abre Amigos desde tu refugio para invitar a alguien a recorrerlo. Tus cofres y tu mochila siguen siendo privados.',
        'Pasivas · Puedes equipar hasta tres desde Spells. Algunas se activan cuando te queda poca vida y te curan hasta recuperarte.',
        'Combate · Algunas habilidades te acercan al enemigo antes de atacar. Otras te curan o aumentan tu resistencia al acertar un golpe.',
        'Resistencias · La esfera naranja indica protección física, la azul indica protección mágica y la blanca combina ambas.',
        'Exploración · Más allá de los muros vas a ver un desierto de tierra roja, rocas y plantas secas. Las puertas tienen una botonera luminosa al costado.',
        'Inicio · Cuando el personaje esté listo, el botón Entrar se pondrá verde. Las cámaras cambian con una transición suave.',
        'Configuración · Puedes bajar el volumen de los efectos sin cambiar la música y activar el suavizado de bordes.'
    ],fixes:[
        'La tarjeta del personaje ya no parpadea en rojo al corregirse la vida durante una curación.',
        'Al cancelar un acercamiento, el personaje ya no golpea el aire. Las armas acompañan mejor la carrera.',
        'Las arremetidas sin proyectil respetan el tiempo de impacto y los golpes silenciosos ya no reproducen un sonido extra.',
        'Los cables doblan en curva y las puertas ya no sobresalen por encima de la pared.'
    ]},
    {version:'1.2.0',changes:[
        'Arenas PvP · Elige 1 vs 1, 2 vs 2 o 5 vs 5 con hasta dos niveles de diferencia. En modo libre pueden jugar hasta 10 personas de cualquier nivel.',
        'Preparación · Tienes 30 segundos para prepararte. Durante los últimos 5, los equipos vuelven a sus posiciones, a 50 metros entre sí, y quedan inmóviles hasta la señal.',
        'Terreno · Cada arena empieza con una loseta. Agrega las que quieras para darle forma al terreno. El diseño se guarda automáticamente.',
        'Mazmorras · Solo el dueño puede colocar spawns, hasta 10 por sala. También puede borrar la mazmorra con su contenido cuando todos hayan salido.',
        'Exploración · Como invitado puedes abrir la tienda y elegir otra mazmorra. Desde Escape puedes volver directo al refugio.',
        'Combate · Nuevos ataques con armas a dos manos y armas dobles. Al correr en combate, el personaje lleva el arma pesada sobre el hombro.',
        'Cápsulas · Todas las calidades comparten la recarga de su tipo. Vida tarda 60 segundos y energía, 30.',
        'Impresora · Pon varias recetas en cola. Los materiales se descuentan al agregarlas y puedes consultar el orden en una sola fila.',
        'Recicladora · Haz doble clic en la mochila para cargarla o arrastra objetos desde un cofre. Puedes seguir cargándola mientras trabaja y retirar objetos antes de iniciar el reciclaje.',
        'Regulador · Elige Eco, Normal o Deporte. Sin regulador, las máquinas funcionan en modo Normal.',
        'Visitas · Comprar mejora tu reputación con cada comerciante. Alba paga créditos por agua, aloe y resina.',
        'Botín · Se muestran las dos elecciones más recientes. Al resolver una, aparece la siguiente pendiente.',
        'Objetos · Los ítems sueltos flotan y giran. Pasa el cursor para ver el nombre y haz clic para recogerlos.'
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
        'Cajas · Doble clic para guardar. Arrastra la pila completa o usa Shift para separarla.',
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
    'Abre Amigos desde tu refugio para invitar a alguien. Tiene dos minutos para aceptar.',
    'Si tu personaje empieza a acercarse para atacar, haz clic en otro destino para cancelar el golpe.',
    '¿Ves una esfera blanca? Tienes resistencia física y mágica al mismo tiempo.',
    'En Spells puedes equipar hasta tres pasivas. Pasa el cursor por sus iconos para ver cuándo se activan.',
    'El símbolo ∞ indica que un efecto no tiene temporizador. Puede terminar al cumplirse una condición.',
    'En la arena libre pueden enfrentarse hasta diez jugadores de cualquier nivel.',
    'La impresora reserva los materiales al poner una receta en cola. Puedes elegir la siguiente mientras trabaja.',
    'Con la recicladora abierta, haz doble clic en un objeto de la mochila para cargarlo.',
    'La luz roja de la puerta indica que está bloqueada. La verde indica que puedes pasar.',
    'Si te cuesta escuchar la música, baja solo los efectos en Configuración.',
    'Para ganar fluidez, baja la resolución de renderizado y la calidad de las sombras.',
    '¿Sabías que el riego por goteo acelera un 25 % el cultivo de aloe?',
    'Para acelerar dos impresoras necesitas dos controladores de impresión.',
    'Bloquea una puerta antes de acercarte para evitar que entren enemigos.',
    'El modo ECO permite mantener más máquinas encendidas a menor velocidad.',
    'Si te mueves mientras reciclas a mano, el progreso se pausa. Detente para continuar.',
    'Pulsa Enter para hablar con los jugadores de tu sala.',
    'Cierra el intercambio con la X para que el comerciante se quede en tu refugio.',
    'Puedes retirar recursos antes de que el recolector se llene sin detenerlo.'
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
    renderWelcomeReleases(document.getElementById('release-list'));
});
