// Agregar las versiones nuevas al principio de la lista.
const releases=[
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
