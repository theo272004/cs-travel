/**
 * Journey.js — Motor de los recorridos («aprende haciendo»)
 * =============================================================================
 * Lleva a la persona por una tarea completa, de pagina en pagina. El contenido
 * esta en data/journeys.js; aqui vive como se comporta:
 *
 *   - Cambia de pagina solo cuando hace falta y espera a que cargue.
 *   - En los pasos «Ahora tú» el hueco se puede tocar: la persona usa el boton
 *     de verdad y el recorrido avanza. «Hazlo por mí» mueve la mano y lo toca.
 *   - En los demas pasos la pagina queda bloqueada: nunca se guarda ni se envia.
 *   - Se puede dejar a medias: el avance queda en este navegador y se retoma
 *     desde el boton «Guía».
 *   - Al terminar, un pase de abordar con el sello de CS Travel Group.
 *
 * Reutiliza de Tour.js la busqueda de zonas, el hueco y la tarjeta.
 *
 * NAVEGADOR (localStorage): cs_journeys = { usuario: { recorrido: { step, done, version } } }.
 * TECLADO: flechas, Escape (pausa) y Tab entre la tarjeta y la zona del paso.
 * =============================================================================
 */

import { escapeHtml } from '../utils/escapeHtml.js';
import { icon } from '../utils/icons.js';
import { showToast } from '../utils/toast.js';
import { isTemporaryAlly } from '../utils/allyOnboarding.js';
import { JOURNEYS, journeysFor } from '../data/journeys.js';
import { sceneHtml, HAND } from './guideScenes.js';
import {
  locate, computeLayout, applyLayout, animateTo, bringIntoView, replay,
  reducedMotion, stopTour, userKey, readJson, writeJson,
} from './Tour.js';
import sello from '../assets/sello-cst.webp';

const KEY = 'cs_journeys';
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const quickModal = () => document.getElementById('quick-create-modal');
const FOCUSABLE = 'button:not([disabled]):not([hidden]), a[href], input:not([disabled]), select, textarea';

let run = null;                       // recorrido abierto
let page = { route: '', hash: '', n: 0, at: 0 }; // ultima pagina que termino de pintarse

export const isJourneyOpen = () => Boolean(run);

// ---------------------------------------------------------------------------
// Avance guardado
// ---------------------------------------------------------------------------

const saved = (user, id) => readJson(KEY)[userKey(user)]?.[id] || {};
function save(user, id, data) {
  const all = readJson(KEY);
  const mine = all[userKey(user)] || {};
  all[userKey(user)] = { ...mine, [id]: { ...mine[id], version: JOURNEYS[id].version, ...data } };
  writeJson(KEY, all);
}

/** Recorridos de esta persona con su estado: 'nuevo' | 'pausa' | 'hecho'. */
export function listJourneys(user) {
  if (!user) return [];
  return journeysFor(user.role, isTemporaryAlly(user)).map((j) => {
    const s = saved(user, j.id);
    const current = s.version === j.version;
    return { ...j, state: current && s.done ? 'hecho' : current && s.step > 0 ? 'pausa' : 'nuevo' };
  });
}

// ---------------------------------------------------------------------------
// Ventana de creacion rapida (boton +)
// ---------------------------------------------------------------------------

const modalOpen = () => Boolean(quickModal()?.classList.contains('is-open'));

/** La cierra y borra lo marcado en la practica. */
function closeModal() {
  const modal = quickModal();
  if (!modalOpen()) return;
  modal.querySelector('[data-action="close-quick-create"]')?.click();
  const form = modal.querySelector('form');
  form?.reset();
  // reset() no avisa: los campos condicionales se recalculan con un change.
  form?.querySelectorAll('[name="requestType"], [name="caseKind"]').forEach((el) => el.dispatchEvent(new Event('change', { bubbles: true })));
}

// ---------------------------------------------------------------------------
// Pintar un paso
// ---------------------------------------------------------------------------

function trackHtml(a, stage) {
  const { stages } = a.journey;
  return `
    <p class="cs-journey__name">${escapeHtml(a.journey.title)}</p>
    <ol class="cs-journey__track" style="--at:${Number(stage) / (stages.length - 1)};--n:${Number(stages.length)}">
      ${stages.map((s, i) => `<li class="${i < stage ? 'is-done' : i === stage ? 'is-current' : ''}"${i === stage ? ' aria-current="step"' : ''}><span>${escapeHtml(s)}</span></li>`).join('')}
      <li class="cs-journey__plane" aria-hidden="true">${icon('plane', { size: 18 })}</li>
    </ol>`;
}

function bodyHtml(step) {
  return `
    <h2 class="cs-guide__title" id="cs-journey-title">${escapeHtml(step.title)}</h2>
    <p class="cs-guide__text" id="cs-journey-text">${escapeHtml(step.text)}</p>
    ${sceneHtml(step.scene)}
    ${step.do ? `
      <p class="cs-journey__do" role="status">
        <span class="cs-journey__do-icon">${HAND}${icon('check', { size: 18, stroke: 2.8 })}</span>
        <span><b data-do-label>Ahora tú</b><span data-do-hint>${escapeHtml(step.do.hint)}</span></span>
      </p>` : ''}`;
}

const waitFor = async (a, test, ms) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = test();
    if (value || run !== a || Date.now() > end) return value;
    await sleep(60);
  }
};

/** Espera a que el router termine de pintar una pagina nueva. */
const waitPage = async (a, n, route) => {
  const ok = await waitFor(a, () => page.n > n && (!route || page.route === route), 9000);
  await sleep(80); // el router sube el scroll justo despues
  return ok;
};

/** Lleva la zona a la vista; dentro de una ventana se desplaza la ventana. */
function reveal(a, el) {
  const box = el?.closest('.modal-overlay');
  if (!box) { bringIntoView(a, el); return; }
  const r = el.getBoundingClientRect();
  const free = window.innerHeight - a.card.offsetHeight - 30; // la tarjeta va debajo
  box.scrollTo({ top: box.scrollTop + r.top - Math.max(16, (free - r.height) / 2), behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/**
 * show(): muestra el paso `index`. Si su zona no existe y no tiene `alone`, pasa
 * al siguiente en la misma direccion.
 */
async function show(a, index, dir = 1) {
  if (index < 0) { a.busy = false; return; }
  if (index >= a.steps.length) { finish(a); return; }
  a.busy = true;
  a.unbind?.();
  const def = a.steps[index];
  const skip = () => show(a, index + dir, dir);

  // 1) La pagina del paso.
  let target = null;
  let reachable = true;
  let patience = 300; // cuanto se busca la zona: mas si la pagina o la ventana acaba de abrir
  if (def.route && page.route !== def.route) {
    const hash = def.route.includes(':id') ? a.hashes[def.route] : def.route;
    reachable = Boolean(hash);
    if (hash) {
      closeModal();
      const { n } = page;
      window.location.hash = hash;
      a.card.classList.add('is-loading');
      if (!await waitPage(a, n, def.route)) { if (run === a) pause(a); return; }
      a.card.classList.remove('is-loading');
    }
  }
  if (run !== a) return;

  // 2) La ventana de creacion rapida, abierta solo en sus pasos.
  if (def.modal && !modalOpen()) { document.querySelector('.fab')?.click(); patience = 1400; }
  if (!def.modal) closeModal();

  // 3) La zona.
  let step = def;
  if (def.sel || def.panel || def.find) {
    const hit = reachable ? await waitFor(a, () => locate(def), Date.now() - page.at < 1500 ? 1500 : patience) : null;
    if (run !== a) return;
    if (hit) { step = hit.step; target = hit.el; }
    else if (def.alone) step = { ...def, scene: '', ...def.alone, do: null };
    else { skip(); return; }
  } else if (!reachable) { skip(); return; }
  if (target && def.modal) await sleep(reducedMotion() ? 0 : 260); // la ventana termina de abrirse
  if (run !== a) return;

  const modeBefore = a.root.dataset.mode;
  a.index = index;
  a.target = target;
  a.step = step;
  a.root.dataset.mode = target ? 'step' : 'center';
  a.root.classList.toggle('is-do', Boolean(step.do));
  a.root.classList.remove('is-did');
  save(a.user, a.id, { step: index });

  a.head.innerHTML = trackHtml(a, step.stage);
  a.body.innerHTML = bodyHtml(step);
  a.live.textContent = `${step.title}. ${step.text}${step.do ? ` Ahora tú: ${step.do.hint}.` : ''}`;
  a.prev.hidden = index === 0;
  a.auto.hidden = !step.do;
  a.next.hidden = Boolean(step.do);
  a.nextLabel.textContent = index === 0 ? 'Empezar' : index === a.steps.length - 1 ? 'Terminar' : 'Siguiente';
  if (modeBefore !== a.root.dataset.mode) replay(a.card, 'is-enter');
  else replay(a.body, dir < 0 ? 'is-back' : 'is-fwd');

  await new Promise((r) => { requestAnimationFrame(r); });
  if (run !== a) return;
  reveal(a, target);
  animateTo(a, { moveCard: modeBefore === a.root.dataset.mode });
  if (step.do) bindDo(a, step, target);
  a.card.focus({ preventScroll: true });
  a.busy = false;
}

// ---------------------------------------------------------------------------
// «Ahora tú»
// ---------------------------------------------------------------------------

/** El elemento exacto que se toca dentro de la zona. */
const actor = (a) => (a.step.do.at && a.target?.querySelector(a.step.do.at)) || a.target;

function bindDo(a, step, target) {
  const { type } = step.do;
  let frame = 0;
  // La mano acompaña a la zona aunque la pagina se desplace.
  const follow = () => {
    if (run !== a || !target.isConnected) return;
    if (!a.gliding) {
      const r = actor(a).getBoundingClientRect();
      const x = r.width > 320 ? r.left + 120 : r.left + r.width / 2;
      a.hand.style.transform = `translate(${x}px, ${r.top + r.height / 2}px)`;
    }
    frame = requestAnimationFrame(follow);
  };
  follow();

  const onClick = async () => {
    if (a.busy) return;
    a.busy = true;
    const { n, hash } = page;
    await sleep(40); // el portal atiende el clic primero
    if (run !== a) return;
    if (window.location.hash !== hash && !await waitPage(a, n)) { if (run === a) pause(a); return; }
    if (run === a) show(a, a.index + 1, 1);
  };
  const onDone = () => {
    if (a.root.classList.contains('is-did')) return;
    a.root.classList.add('is-did');
    a.body.querySelector('[data-do-label]').textContent = '¡Eso es!';
    a.body.querySelector('[data-do-hint]').textContent = 'Prueba lo que quieras y sigue.';
    a.auto.hidden = true;
    a.next.hidden = false;
  };
  const event = type === 'click' ? 'click' : type === 'slide' ? 'input' : 'change';
  const handler = type === 'click' ? onClick : onDone;
  target.addEventListener(event, handler);
  a.unbind = () => {
    cancelAnimationFrame(frame);
    target.removeEventListener(event, handler);
    a.unbind = null;
  };
}

/** «Hazlo por mí»: la mano sale del boton, llega a la zona y la toca. */
async function doIt(a) {
  if (a.busy || a.gliding || !a.step.do || !a.target?.isConnected) return;
  const el = actor(a);
  if (!reducedMotion()) {
    a.gliding = true;
    const from = a.auto.getBoundingClientRect();
    const to = el.getBoundingClientRect();
    const x = to.width > 320 ? to.left + 120 : to.left + to.width / 2;
    const at = (px, py) => `translate(${px}px, ${py}px)`;
    a.hand.classList.add('is-gliding');
    await a.hand.animate(
      [{ transform: at(from.left + from.width / 2, from.top) }, { transform: at(x, to.top + to.height / 2) }],
      { duration: 620, easing: 'cubic-bezier(0.22, 0.9, 0.3, 1)', fill: 'none' },
    ).finished.catch(() => {});
    a.hand.classList.remove('is-gliding');
    a.gliding = false;
    if (run !== a) return;
  }
  if (a.step.do.type !== 'slide') { el.click(); return; }
  // Control deslizante: se mueve a la vista de todos hasta la mitad del rango.
  const min = Number(el.min) || 0;
  const goal = min + ((Number(el.max) || 100) - min) * 0.5;
  const start = Number(el.value) === goal ? min : Number(el.value) || min;
  const frames = reducedMotion() ? 1 : 24;
  for (let i = 1; i <= frames && run === a && el.isConnected; i++) {
    el.value = String(Math.round(start + (goal - start) * (i / frames)));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(22);
  }
}

// ---------------------------------------------------------------------------
// Terminar, pausar, cerrar
// ---------------------------------------------------------------------------

function close(a, { focus = true } = {}) {
  if (run !== a) return;
  a.unbind?.();
  closeModal();
  run = null;
  a.closed = true;
  cancelAnimationFrame(a.raf);
  window.removeEventListener('keydown', a.onKey, true);
  window.removeEventListener('resize', a.onReflow);
  window.removeEventListener('scroll', a.onReflow, true);
  window.removeEventListener('hashchange', a.onHash);
  document.removeEventListener('focusin', a.onFocus, true);
  document.documentElement.classList.remove('cs-guide-open');
  if (focus) document.querySelector('.navbar__guide')?.focus({ preventScroll: true });
  a.root.classList.remove('is-in');
  a.root.classList.add('is-out');
  setTimeout(() => a.root.remove(), reducedMotion() ? 0 : 220);
}

function pause(a) {
  const done = a.finished;
  close(a);
  if (!done && a.index > 0) showToast('Lo retomas cuando quieras desde el botón Guía.', 'info', { title: 'Recorrido en pausa' });
}

function finish(a) {
  a.unbind?.();
  closeModal();
  a.finished = true;
  a.target = null;
  a.step = { do: null };
  save(a.user, a.id, { step: 0, done: true });
  const { journey } = a;
  const other = listJourneys(a.user).find((j) => j.id !== a.id && j.state !== 'hecho');
  a.root.dataset.mode = 'end';
  a.root.classList.remove('is-do', 'is-did');
  a.head.innerHTML = '';
  a.live.textContent = `Terminaste el recorrido ${journey.title}.`;
  a.body.innerHTML = `
    <div class="cs-pass">
      <p class="cs-pass__brand">Pase de abordar</p>
      <h2 class="cs-pass__title" id="cs-journey-title">Ya sabes cómo se hace</h2>
      <dl class="cs-pass__data">
        <div><dt>Pasajero</dt><dd>${escapeHtml(a.user.name || a.user.companyName || 'Aliado CS Travel')}</dd></div>
        <div><dt>Recorrido</dt><dd>${escapeHtml(journey.title)}</dd></div>
      </dl>
      <img class="cs-pass__seal" src="${escapeHtml(sello)}" alt="" width="104" height="104" />
    </div>
    <ul class="cs-pass__learned" id="cs-journey-text">
      ${journey.learned.map((t) => `<li>${icon('check', { size: 16, stroke: 2.8 })}<span>${escapeHtml(t)}</span></li>`).join('')}
    </ul>
    ${other ? `
      <button type="button" class="cs-guide__trip" data-journey-next="${escapeHtml(other.id)}">
        <span class="cs-guide__trip-icon">${icon('plane', { size: 18 })}</span>
        <span><small>Siguiente recorrido</small><b>${escapeHtml(other.title)}</b></span>
      </button>` : ''}`;
  a.prev.hidden = true;
  a.auto.hidden = true;
  a.next.hidden = false;
  a.nextLabel.textContent = journey.cta.label;
  replay(a.card, 'is-enter');
  applyLayout(a, computeLayout(a));
  a.busy = false;
  a.next.focus({ preventScroll: true });
}

/** Boton del final: lleva a hacer la tarea de verdad. */
function callToAction(a) {
  const { cta } = a.journey;
  close(a, { focus: false });
  if (cta.press) document.querySelector(cta.press)?.click();
  else if (cta.hash) window.location.hash = cta.hash;
}

// ---------------------------------------------------------------------------
// Abrir
// ---------------------------------------------------------------------------

/**
 * startJourney(): abre un recorrido; si quedo en pausa, sigue donde iba.
 * @returns {boolean} false si no existe o no es del rol de la persona.
 */
export function startJourney(id, user) {
  const journey = listJourneys(user).find((j) => j.id === id);
  if (!journey) return false;
  if (run) close(run, { focus: false });
  stopTour();
  document.querySelector('.guide-hint')?.remove();

  const root = document.createElement('div');
  root.className = 'cs-guide cs-journey';
  root.dataset.mode = '';
  root.innerHTML = `
    <div class="cs-guide__dim"></div><div class="cs-guide__dim"></div><div class="cs-guide__dim"></div><div class="cs-guide__dim"></div>
    <div class="cs-guide__spot" aria-hidden="true"></div>
    <section class="cs-guide__card" role="dialog" aria-labelledby="cs-journey-title" aria-describedby="cs-journey-text" tabindex="-1">
      <button type="button" class="cs-guide__close" data-j="close" aria-label="Pausar recorrido">${icon('x', { size: 16, stroke: 2 })}</button>
      <header class="cs-journey__head"></header>
      <div class="cs-guide__body"></div>
      <p class="cs-guide__sr" aria-live="polite" aria-atomic="true"></p>
      <div class="cs-guide__footer">
        <button type="button" class="cs-journey__back" data-j="prev">Atrás</button>
        <div class="cs-guide__nav">
          <button type="button" class="btn btn--ghost cs-guide__dismiss" data-j="auto">Hazlo por mí</button>
          <button type="button" class="btn btn--primary cs-guide__next" data-j="next"><span class="cs-guide__next-label"></span></button>
        </div>
      </div>
    </section>
    <div class="cs-journey__hand" aria-hidden="true"><i></i>${HAND}</div>`;
  document.body.appendChild(root);

  const q = (s) => root.querySelector(s);
  const a = {
    id, user, journey, root, steps: journey.steps, index: 0, step: journey.steps[0], hashes: {},
    target: null, layout: null, raf: 0, tweening: false, busy: true,
    dims: [...root.querySelectorAll('.cs-guide__dim')],
    spot: q('.cs-guide__spot'), card: q('.cs-guide__card'), head: q('.cs-journey__head'), body: q('.cs-guide__body'),
    live: q('.cs-guide__sr'), hand: q('.cs-journey__hand'),
    prev: q('[data-j="prev"]'), auto: q('[data-j="auto"]'), next: q('[data-j="next"]'), nextLabel: q('.cs-guide__next-label'),
  };

  const forward = () => {
    if (a.finished) callToAction(a);
    else if (!a.busy && !a.next.hidden) show(a, a.index + 1, 1);
    else if (!a.busy) doIt(a);
  };
  const back = () => { if (!a.busy && !a.finished && a.index > 0) show(a, a.index - 1, -1); };

  root.addEventListener('click', (event) => {
    const other = event.target.closest('[data-journey-next]');
    if (other) { startJourney(other.dataset.journeyNext, user); return; }
    const action = event.target.closest('[data-j]')?.dataset.j;
    if (action === 'close') pause(a);
    if (action === 'prev') back();
    if (action === 'auto') doIt(a);
    if (action === 'next') forward();
  });

  a.onKey = (event) => {
    const inPage = !a.card.contains(event.target) && a.target?.contains(event.target);
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); pause(a); return; }
    if (event.key === 'Tab') {
      const zone = a.step.do && a.target ? [...a.target.querySelectorAll(FOCUSABLE), ...(a.target.matches(FOCUSABLE) ? [a.target] : [])] : [];
      const items = [...a.card.querySelectorAll(FOCUSABLE), ...zone].filter((el) => el.offsetParent !== null || el.matches('.fab'));
      if (!items.length) return;
      event.preventDefault();
      const i = items.indexOf(document.activeElement);
      items[(i + (event.shiftKey ? -1 : 1) + items.length) % items.length].focus();
      return;
    }
    if (inPage) return; // las flechas mueven el control de la pagina
    if (event.key === 'ArrowRight') { event.preventDefault(); if (!a.finished) forward(); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); back(); }
    if (event.key === 'Enter' && !event.target.closest?.('button, a')) { event.preventDefault(); forward(); }
  };
  a.onFocus = (event) => {
    if (a.card.contains(event.target) || (a.step.do && a.target?.contains(event.target))) return;
    a.card.focus({ preventScroll: true });
  };
  let pending = false;
  a.onReflow = () => {
    if (pending || a.tweening) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (run === a && !a.tweening) applyLayout(a, computeLayout(a));
    });
  };
  // Si la sesion termina se llega a una pantalla sin barra superior: se cierra.
  a.onHash = async () => {
    await sleep(1500);
    if (run === a && !a.busy && !document.querySelector('.navbar__guide')) close(a, { focus: false });
  };
  window.addEventListener('keydown', a.onKey, true);
  window.addEventListener('resize', a.onReflow);
  window.addEventListener('scroll', a.onReflow, true);
  window.addEventListener('hashchange', a.onHash);
  document.addEventListener('focusin', a.onFocus, true);

  run = a;
  document.documentElement.classList.add('cs-guide-open');
  applyLayout(a, computeLayout(a));
  requestAnimationFrame(() => root.classList.add('is-in'));

  // Se retoma en un paso que se pueda abrir solo (los de detalle dependen de una
  // fila que la persona eligio: se vuelve a la lista).
  let from = journey.state === 'pausa' ? Math.min(saved(user, id).step, a.steps.length - 1) : 0;
  while (from > 0 && (a.steps[from].modal || !a.steps[from].route || a.steps[from].route.includes(':id'))) from -= 1;
  show(a, from, 1);
  return true;
}

/**
 * journeyPageReady(): lo llama Tour.js cuando el router termina de pintar una
 * pagina. Si la persona se fue por su cuenta (boton atras), el recorrido se pausa.
 */
export function journeyPageReady(route) {
  page = { route, hash: window.location.hash, n: page.n + 1, at: Date.now() };
  const a = run;
  if (!a) return;
  a.hashes[route] = page.hash;
  if (a.busy || a.finished) return;
  const { route: expected } = a.steps[a.index];
  if (expected && expected !== route) { pause(a); return; }
  show(a, a.index, 1); // la misma pagina se volvio a pintar: se busca la zona otra vez
}
