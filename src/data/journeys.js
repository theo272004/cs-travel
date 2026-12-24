/**
 * journeys.js — Los RECORRIDOS del portal (contenido)
 * =============================================================================
 * Un recorrido lleva a la persona de principio a fin por una tarea completa
 * («Pide tu primer viaje»), cruzando paginas y poniendola a tocar los botones
 * de verdad. La guia de cada pagina (Tour.js > TOURS) sigue explicando pantalla
 * por pantalla; el motor de los recorridos vive en components/Journey.js.
 *
 * RECORRIDO: { version, role, title, desc, minutes, only?, stages, steps, learned, cta }
 *   - stages : etapas que muestra la ruta del avion. Cada paso apunta a una.
 *   - only   : 'temporal' = solo para el aliado con el expediente sin aprobar
 *              (que, a su vez, no ve ningun otro).
 *   - cta    : lo que se ofrece al terminar { label, hash? , press? }.
 *
 * PASO: ademas de lo que acepta Tour.js (sel, panel, find, title, text, mobile,
 *   variants):
 *   - stage : indice de la etapa.
 *   - route : pagina donde ocurre. Si no esta ahi, el recorrido navega solo. Una
 *             ruta con :id se abre con el clic de la persona en la lista.
 *   - modal : el paso vive dentro de la ventana de creacion rapida (boton +).
 *   - do    : la persona lo hace ella misma. { type, hint, at? }
 *             'click'  -> avanza sola al tocarlo;
 *             'change' -> marca una casilla y se habilita «Siguiente»;
 *             'slide'  -> mueve un control y se habilita «Siguiente».
 *             `at` = selector, dentro de la zona, donde apunta la mano.
 *   - scene : animacion que lo ilustra (components/guideScenes.js).
 *   - alone : { title?, text?, scene } si la zona no existe (ej. una cuenta nueva
 *             sin solicitudes), el paso sale centrado con esto. Sin `alone`, se salta.
 *
 * REGLA DE ORO: un recorrido NUNCA guarda, envia, aprueba ni paga. En los pasos
 *   sin `do` la pagina no se puede tocar, y ningun `do` apunta a un boton que
 *   escriba datos (lo comprueba tests/journeys.test.mjs).
 * =============================================================================
 */

const visible = (el) => Boolean(el) && el.getBoundingClientRect().width > 4;

/** Primera fila (o tarjeta, en el celular) de una lista; prefiere el estado dado. */
const firstRow = (box, prefer = '', href = '') => () => {
  const rows = [...document.querySelectorAll(`${box} [data-href^="${href}"], ${box} a.request-card[href^="${href}"]`)].filter(visible);
  return rows.find((r) => prefer && r.textContent.includes(prefer)) || rows[0] || null;
};

const PRACTICA = 'Es una práctica: no se envía nada.';

/** Compartir el codigo: igual para empresa y medico, cambian la ruta y a quien. */
const compartir = (role) => {
  const medico = role === 'doctor';
  return {
    version: 1,
    role,
    title: 'Comparte tu código',
    desc: 'Dónde está tu enlace, cómo enviarlo y cómo ver quién llegó por ti.',
    minutes: 1,
    stages: ['Tu código', 'Compártelo', 'Resultados'],
    steps: [
      { stage: 0, route: `#/${role}/dashboard`, panel: 'Centro de beneficios', title: 'Este es tu código', text: `Identifica a ${medico ? 'tu consulta' : 'tu empresa'}. Quien pida un viaje con él queda registrado como tuyo.`, scene: 'codigo', alone: { scene: 'codigo' } },
      { stage: 1, route: `#/${role}/partner`, panel: 'Tu codigo y enlace', title: 'Tu enlace y tu QR', text: 'El enlace sirve para WhatsApp y correo. El QR, para imprimirlo y ponerlo a la vista.', scene: 'compartir', alone: { text: 'Cuando tu convenio esté activo, aquí tendrás tu enlace para WhatsApp y tu QR para imprimir.', scene: 'compartir' } },
      { stage: 1, route: `#/${role}/partner`, panel: 'Documentos', title: 'Textos listos para enviar', text: 'No tienes que redactar nada: aquí está el material para compartir y el acuerdo que firmaste.' },
      { stage: 2, route: `#/${role}/partner`, panel: 'Seguimiento', title: 'Cuántos llegaron por tu enlace', text: 'Cada barra es un mes. Por privacidad ves cantidades, no los datos de las personas.' },
      { stage: 2, route: `#/${role}/dashboard`, panel: medico ? 'Tus referidos' : 'Clientes referidos', title: 'En qué va cada uno', text: 'Aquí sigues a quienes llegaron por ti y la etapa en la que está su viaje.' },
    ],
    learned: ['Dónde está tu código', 'Cómo compartir el enlace y el QR', 'Cómo ver quién llegó por ti'],
    cta: { label: 'Ir a mi enlace', hash: `#/${role}/partner` },
  };
};

/** Alta del convenio: lo unico que ve un aliado con acceso temporal. */
const convenio = (role) => {
  const route = `#/${role}/partner`;
  return {
    version: 1,
    role,
    only: 'temporal',
    title: 'Activa tu convenio',
    desc: 'Qué documentos subir, cómo firmar y qué pasa después.',
    minutes: 1,
    stages: ['Documentos', 'Firma', 'Revisión', 'Activo'],
    steps: [
      { stage: 0, route, title: 'Te faltan pocos pasos', text: 'Subes tus documentos, firmas aquí mismo y nosotros revisamos. Sin imprimir ni escanear.', scene: 'expediente' },
      { stage: 0, route, sel: '#pv-files', title: 'Sube cada documento', text: 'Toca el botón de cada fila y elige el archivo. Todo queda guardado: puedes salir y seguir después.' },
      { stage: 1, route, sel: '.pv-sign-grid', title: 'Escribe quién firma', text: 'Tu nombre y tu cédula, como aparecen en el documento. Antes, lee el acuerdo y marca las casillas de arriba.' },
      { stage: 1, route, sel: '.pv-xp__submit', title: 'Firma y envía', text: 'El botón se enciende cuando están todos los documentos. Al lado te decimos cuántos faltan.' },
      { stage: 2, route, panel: 'Estado del convenio', title: 'Mira en qué va', text: 'La etapa resaltada es la actual. Si hay algo por corregir, te lo marcamos aquí y te avisamos por correo.' },
      { stage: 3, route, title: 'Y queda activo', text: 'Cuando lo aprobemos, en esta misma página aparecen tu código, tu enlace y tu QR.', scene: 'compartir' },
    ],
    learned: ['Qué documentos subir', 'Cómo firmar en línea', 'Cómo saber en qué va'],
    cta: { label: 'Completar mi convenio', hash: route },
  };
};

export const JOURNEYS = {
  // ------------------------------- EMPRESA --------------------------------
  'empresa-viaje': {
    version: 1,
    role: 'company',
    title: 'Pide tu primer viaje',
    desc: 'De la solicitud al viaje confirmado: qué haces tú y qué hacemos nosotros.',
    minutes: 2,
    stages: ['Pides', 'Cotizamos', 'Apruebas', 'Pagas', 'Viajas'],
    steps: [
      { stage: 0, route: '#/company/dashboard', title: 'Así funciona, de principio a fin', text: 'Tú pides, apruebas y pagas. Nosotros cotizamos y gestionamos el viaje. Vamos a recorrerlo juntos.', scene: 'flujo' },
      { stage: 0, route: '#/company/dashboard', sel: '.fab', title: 'Todo empieza aquí', text: 'Este botón te acompaña en todas las páginas. Con él pides un viaje.', do: { type: 'click', hint: 'Toca el botón +' } },
      { stage: 0, route: '#/company/dashboard', modal: true, sel: '#quick-create-modal [data-request-types]', title: 'Marca lo que necesitas', text: 'Puedes elegir varios. El formulario muestra solo los campos de lo que marques.', do: { type: 'change', hint: 'Marca «Vuelo», «Hotel» o lo que quieras', at: 'input[value="vuelo"]' } },
      { stage: 0, route: '#/company/dashboard', modal: true, find: () => document.querySelector('#quick-create-modal [name="destination"]')?.closest('.form__group'), title: 'Cuéntanos la ruta y las fechas', text: 'Escribe la ciudad y elígela de la lista. Lo que lleva asterisco (*) es obligatorio; lo demás puede esperar.', scene: 'formulario' },
      { stage: 0, route: '#/company/dashboard', modal: true, sel: '#quick-create-modal .form__actions', title: 'Y la envías', text: `Con «Enviar solicitud» nos llega de inmediato. ${PRACTICA}` },
      { stage: 1, route: '#/company/dashboard', title: 'Ahora nos toca a nosotros', text: 'Preparamos la cotización y te avisamos en la campana de arriba. No tienes que estar pendiente.', scene: 'campana' },
      { stage: 1, route: '#/company/dashboard', sel: '.sidebar__link[href="#/company/requests"]', title: 'Aquí viven tus viajes', text: 'Todo lo que pidas queda en «Mis solicitudes».', do: { type: 'click', hint: 'Abre «Mis solicitudes»' } },
      { stage: 1, route: '#/company/requests', find: firstRow('#cr-table', 'Cotización enviada', '#/company/requests/'), title: 'Cada viaje, con su estado', text: '«Cotización enviada» quiere decir que ya te toca decidir.', do: { type: 'click', hint: 'Abre este viaje' }, alone: { title: 'Aquí aparecerán tus viajes', text: 'Cuando pidas el primero, lo verás en esta lista con su estado. Al abrirlo encuentras la cotización.', scene: 'lista' } },
      { stage: 2, route: '#/company/requests/:id', sel: '.case-nextstep', title: 'Siempre sabrás qué sigue', text: 'Esta tarjeta te dice en qué va el viaje, a quién le toca y qué hacer ahora.' },
      { stage: 2, route: '#/company/requests/:id', panel: 'Costos y beneficios', title: 'Revisa la cotización', text: 'El costo, tu ahorro y el detalle de lo que incluye. Si algo no cuadra, escríbenos antes de aprobar.' },
      { stage: 2, route: '#/company/requests/:id', sel: '#approve-request', title: 'Apruébala', text: 'Un botón y una confirmación. Hasta que no apruebes, no hay ningún compromiso.', alone: { title: 'Apruebas con un botón', text: 'Cuando la cotización esté lista verás «Aprobar cotización». Hasta que no apruebes, no hay ningún compromiso.', scene: 'aprobar' } },
      { stage: 3, title: 'Paga en línea', text: 'Al aprobar aparece el botón de pago en esa misma página. Eliges el medio que prefieras.', scene: 'pago' },
      { stage: 4, title: 'Listo: a viajar', text: 'Con el pago, reservamos todo. La solicitud pasa sola a «En gestión» y puedes seguirla hasta que vuelvas.', scene: 'flujo-fin' },
    ],
    learned: ['Pedir un viaje con el botón +', 'Saber en qué va cada solicitud', 'Aprobar y pagar una cotización'],
    cta: { label: 'Pedir un viaje ahora', press: '.fab' },
  },
  'empresa-codigo': compartir('company'),
  'empresa-convenio': convenio('company'),

  // -------------------------------- MEDICO ---------------------------------
  'medico-paciente': {
    version: 1,
    role: 'doctor',
    title: 'Registra a tu primer paciente',
    desc: 'Del registro al viaje: cómo fijas tu margen y envías la cotización.',
    minutes: 2,
    stages: ['Registras', 'Cotizamos', 'Tu margen', 'Aprueba', 'Viaja'],
    steps: [
      { stage: 0, route: '#/doctor/dashboard', title: 'Así funciona, de principio a fin', text: 'Tú registras al paciente y fijas tu margen. Nosotros nos encargamos de la logística del viaje.', scene: 'flujo' },
      { stage: 0, route: '#/doctor/dashboard', sel: '.fab', title: 'Todo empieza aquí', text: 'Con este botón registras un caso desde cualquier página.', do: { type: 'click', hint: 'Toca el botón +' } },
      { stage: 0, route: '#/doctor/dashboard', modal: true, sel: '#quick-create-modal [data-case-kind]', title: '¿Para quién es el viaje?', text: 'Para un paciente, o «Interna» si el viaje es tuyo o de tu equipo.', do: { type: 'change', hint: 'Cambia entre las dos opciones', at: 'input[value="interna"]' } },
      { stage: 0, route: '#/doctor/dashboard', modal: true, find: () => document.querySelector('#quick-create-modal [name="patientName"]')?.closest('.form__group'), title: 'Cuida sus datos', text: 'No hace falta el nombre completo: puedes usar un identificador, como «Paciente reservado 05».' },
      { stage: 0, route: '#/doctor/dashboard', modal: true, sel: '#quick-create-modal .form__actions', title: 'Y creas el caso', text: `Con «Crear caso» lo recibimos de inmediato. ${PRACTICA}` },
      { stage: 1, route: '#/doctor/dashboard', title: 'Ahora nos toca a nosotros', text: 'Cotizamos vuelos, hospedaje y traslados, y te avisamos en la campana de arriba.', scene: 'campana' },
      { stage: 1, route: '#/doctor/dashboard', sel: '.sidebar__link[href="#/doctor/cases"]', title: 'Aquí están tus pacientes', text: 'El número indica cuántos casos esperan tu decisión.', do: { type: 'click', hint: 'Abre «Mis casos»' } },
      { stage: 1, route: '#/doctor/cases', find: firstRow('#cases-table', 'Cotización enviada', '#/doctor/cases/'), title: 'Cada caso, con su estado', text: '«Cotización enviada» quiere decir que ya puedes fijar tu margen.', do: { type: 'click', hint: 'Abre este caso' }, alone: { title: 'Aquí aparecerán tus casos', text: 'Cuando registres el primero, lo verás en esta lista con su estado. Al abrirlo encuentras la cotización.', scene: 'lista' } },
      { stage: 2, route: '#/doctor/cases/:id', sel: '.decision-center__control', title: 'Fija tu margen', text: 'Mira cómo cambian al instante el precio al paciente, tu ganancia y su ahorro. Mientras no guardes, nada cambia.', do: { type: 'slide', hint: 'Mueve el control', at: 'input[type="range"]' }, alone: { text: 'Cuando la cotización esté lista, mueves un control y ves al instante el precio al paciente y tu ganancia.', scene: 'margen' } },
      { stage: 2, route: '#/doctor/cases/:id', sel: '#calc-save', title: 'Guarda y envía el PDF', text: 'Este botón guarda tu margen y genera la cotización lista para enviarle a tu paciente.' },
      { stage: 3, title: 'Tu paciente dice que sí', text: 'Abres el caso y tocas «Paciente aprobó». Con eso aparece el botón de pago.', scene: 'aprobar' },
      { stage: 3, title: 'Se paga en línea', text: 'Eliges el medio que prefieras. Con el pago reservamos todo.', scene: 'pago' },
      { stage: 4, title: 'Y tu paciente viaja', text: 'El caso pasa solo a «En gestión» y tu ganancia queda registrada en tu panel.', scene: 'flujo-fin' },
    ],
    learned: ['Registrar un caso con el botón +', 'Fijar tu margen y generar el PDF', 'Confirmar cuando el paciente apruebe'],
    cta: { label: 'Registrar un paciente', press: '.fab' },
  },
  'medico-codigo': compartir('doctor'),
  'medico-convenio': convenio('doctor'),

  // ----------------------------- ADMINISTRADOR ------------------------------
  'admin-operacion': {
    version: 1,
    role: 'admin',
    title: 'De la solicitud al cobro',
    desc: 'Atiende un viaje completo: cotizar, esperar la aprobación y cobrar.',
    minutes: 2,
    stages: ['Llega', 'Cotizas', 'Aprueba', 'Cobras', 'Viaja'],
    steps: [
      { stage: 0, route: '#/admin/dashboard', title: 'El camino de cada viaje', text: 'El cliente pide, tú cotizas, él aprueba y paga. El portal mueve casi todos los estados por ti.', scene: 'flujo' },
      { stage: 0, route: '#/admin/dashboard', panel: 'Cola de trabajo', title: 'Empieza el día por aquí', text: 'Solo lo que espera algo de ti. Si está vacía, vas al día.' },
      { stage: 0, route: '#/admin/dashboard', sel: '.sidebar__link[href="#/admin/requests"]', title: 'La lista completa', text: 'En «Operaciones» están todos los viajes y casos médicos.', do: { type: 'click', hint: 'Abre «Operaciones»' } },
      { stage: 1, route: '#/admin/requests', find: firstRow('#req-table', 'Solicitud enviada', '#/admin/requests/'), title: 'Abre un viaje', text: 'Las que dicen «Solicitud enviada» están por cotizar. La columna «Espera» cuenta el tiempo sin respuesta.', do: { type: 'click', hint: 'Abre este viaje' }, alone: { title: 'Aquí llegan las solicitudes', text: 'Cuando una empresa pida un viaje, lo verás en esta lista. Al abrirlo encuentras el formulario para cotizar.', scene: 'lista' } },
      { stage: 1, route: '#/admin/requests/:id', panel: 'Datos del viaje', title: 'Lo que pidió el cliente', text: 'Ruta, fechas, pasajeros y observaciones: lo que necesitas para buscar tarifas.' },
      { stage: 1, route: '#/admin/requests/:id', sel: '.manage-block--client', title: 'Esto lo ve el cliente', text: 'Escribe el costo, el ahorro y el detalle. Es lo que aparece en su cotización.' },
      { stage: 1, route: '#/admin/requests/:id', sel: '.manage-block--internal', title: 'Esto no lo ve nadie más', text: 'Tu margen y tus notas se quedan aquí. Nunca aparecen en la cotización.' },
      { stage: 1, route: '#/admin/requests/:id', sel: '#manage-form .form__actions', title: 'Guarda y sale la cotización', text: 'Al guardar con un costo, pasa sola a «Cotización enviada» y el cliente la ve. Ahora no la guardes: es una práctica.' },
      { stage: 2, title: 'El cliente aprueba', text: 'Lo hace desde su portal. A ti te aparece como «Aprobada» y ya puedes cobrar.', scene: 'aprobar' },
      { stage: 3, route: '#/admin/requests/:id', sel: '#charge-box', title: 'Crea el cobro', text: 'Un clic crea el cobro con el valor de la cotización y copia el enlace para el cliente.', alone: { title: 'Crea el cobro desde el viaje', text: 'Al aprobarse, en la ficha aparece la caja «Cobro»: un clic y tienes el enlace para enviarle al cliente.', scene: 'cobro' } },
      { stage: 3, route: '#/admin/payments', panel: 'Cobros', title: 'Mira quién pagó', text: 'Los pagos en línea se marcan solos. Las transferencias las confirmas tú desde aquí.' },
      { stage: 4, title: 'A gestionar el viaje', text: 'Con el pago, la operación pasa sola a «En gestión». Cuando el cliente vuelva, la marcas como finalizada.', scene: 'flujo-fin' },
    ],
    learned: ['Encontrar lo que está por cotizar', 'Cotizar sin mostrar tu margen', 'Crear el cobro y confirmar el pago'],
    cta: { label: 'Ver mis operaciones', hash: '#/admin/requests' },
  },
  'admin-aliados': {
    version: 1,
    role: 'admin',
    title: 'Aprueba a un aliado',
    desc: 'Revisa su expediente, pide correcciones y activa su código.',
    minutes: 1,
    stages: ['Se registra', 'Revisas', 'Queda activo'],
    steps: [
      { stage: 0, route: '#/admin/allies', title: 'El aliado hace casi todo', text: 'Se registra, sube sus documentos y firma en línea. A ti te llega listo para revisar.', scene: 'expediente' },
      { stage: 0, route: '#/admin/allies', sel: '.qb-page-hero', title: 'Quién te espera', text: '«Por revisar» son los que ya enviaron todo. Al tocar una cifra, la lista se filtra.' },
      { stage: 1, route: '#/admin/allies', find: () => [...document.querySelectorAll('#ally-list .ally-row')].find((r) => r.textContent.includes('Por revisar')) || document.querySelector('#ally-list .ally-row'), title: 'Abre su ficha', text: 'Ahí están sus datos, sus documentos y su firma.', do: { type: 'click', hint: 'Abre este aliado' }, alone: { title: 'Aquí llegan los aliados', text: 'Cuando alguien se registre, lo verás en esta lista. Al abrirlo encuentras sus documentos y su firma.', scene: 'lista' } },
      { stage: 1, route: '#/admin/allies', sel: '#ally-detail-panel', title: 'Revisa y decide', text: 'Aprueba cada documento o márcalo para corregir. Si algo falta, se lo devuelves con una nota y le llega por correo.' },
      { stage: 2, route: '#/admin/allies', title: 'Actívalo', text: 'Con todo aprobado, eliges su código y tocas «Activar aliado». Recibe su enlace y su QR.', scene: 'compartir' },
    ],
    learned: ['Ver quién está por revisar', 'Aprobar o devolver documentos', 'Activar el código del aliado'],
    cta: { label: 'Ver mis aliados', hash: '#/admin/allies' },
  },
};

/** Recorridos de una persona. El aliado temporal solo ve el de su convenio. */
export function journeysFor(role, temporary = false) {
  return Object.entries(JOURNEYS)
    .filter(([, j]) => j.role === role && (j.only === 'temporal') === Boolean(temporary))
    .map(([id, j]) => ({ id, ...j }));
}
