/**
 * guideScenes.js — Animaciones cortas de los recorridos
 * Muestran lo que todavia no se puede ver en la pagina (una cuenta nueva no
 * tiene cotizaciones ni pagos). Son dibujos: sin datos de nadie. El estado final
 * es el estilo base y la animacion parte de otro, asi que con «reducir
 * movimiento» quedan quietas y completas. Estilos: styles/journey.css.
 */
import { icon } from '../utils/icons.js';

const HAND = '<svg class="gs-hand" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 11.5V4.8a1.7 1.7 0 0 1 3.4 0v5l5.3 1.1a2.6 2.6 0 0 1 2 3l-.6 3.6A5 5 0 0 1 13.7 21.7h-1.2a5 5 0 0 1-3.9-1.9l-3.7-4.7a1.6 1.6 0 0 1 2.4-2.1z" fill="#fff" stroke="#0a2540" stroke-width="1.5" stroke-linejoin="round"/></svg>';

const flujo = (end) => `
  <div class="gs-flow${end ? ' gs-flow--end' : ''}">
    ${['edit', 'file', 'check', 'card', 'plane'].map((n) => `<span class="gs-flow__stop">${icon(n, { size: 18 })}</span>`).join('')}
    <span class="gs-flow__line"></span><span class="gs-flow__plane">${icon('plane', { size: 20 })}</span>
  </div>`;

const SCENES = {
  flujo: () => flujo(false),
  'flujo-fin': () => flujo(true),
  formulario: () => `
    <div class="gs-form">
      <span class="gs-field"><small>Origen</small><b class="gs-type">Barranquilla</b></span>
      <span class="gs-field__arrow">${icon('plane', { size: 18 })}</span>
      <span class="gs-field"><small>Destino</small><b class="gs-type gs-type--2">Madrid</b></span>
    </div>`,
  campana: () => `
    <div class="gs-bell">
      <span class="gs-bell__icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/></svg><i></i></span>
      <span class="gs-note"><b>Tu cotización está lista</b><small>Ábrela para revisarla</small></span>
    </div>`,
  lista: () => `
    <div class="gs-list">
      <span class="gs-row"><b></b><i></i><em>Solicitud enviada</em></span>
      <span class="gs-row is-on"><b></b><i></i><em>Cotización enviada</em></span>
      ${HAND}
    </div>`,
  aprobar: () => `
    <div class="gs-quote">
      <span class="gs-quote__lines"><i></i><i></i><i></i></span>
      <span class="gs-btn"><span class="gs-btn__a">Aprobar</span><span class="gs-btn__b">${icon('check', { size: 16, stroke: 2.6 })} Aprobada</span></span>
      ${HAND}
    </div>`,
  pago: () => `
    <div class="gs-pay">${['PSE', 'Nequi', 'QR', 'Transferencia'].map((m) => `<span>${m}</span>`).join('')}</div>`,
  cobro: () => `
    <div class="gs-share"><span class="gs-chip">${icon('card', { size: 16 })} Cobro creado</span><span class="gs-share__dash"></span><span class="gs-chip gs-chip--on">Enlace copiado</span></div>`,
  codigo: () => `
    <div class="gs-share"><span class="gs-chip gs-chip--code">TU CÓDIGO</span><span class="gs-share__dash"></span><span class="gs-people">${icon('users', { size: 24 })}</span></div>`,
  compartir: () => `
    <div class="gs-share">
      <span class="gs-qr" aria-hidden="true">${'<i></i>'.repeat(25)}</span>
      <span class="gs-share__dash"></span>
      <span class="gs-msg">Viaja con nuestro beneficio<br><u>tu enlace</u></span>
    </div>`,
  expediente: () => `
    <div class="gs-docs">${['Cédula', 'RUT', 'Firma'].map((d) => `<span>${icon('file', { size: 20 })}<b>${d}</b><i>${icon('check', { size: 12, stroke: 3 })}</i></span>`).join('')}</div>`,
  margen: () => `
    <div class="gs-slider"><span class="gs-slider__bar"><i></i><b></b></span><span class="gs-slider__out"><small>Tu ganancia</small><span class="gs-slider__gain"></span></span></div>`,
};

export const SCENE_NAMES = Object.keys(SCENES);
export const sceneHtml = (name) => (SCENES[name] ? `<div class="gs" aria-hidden="true">${SCENES[name]()}</div>` : '');
export { HAND };
