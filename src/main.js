/**
 * main.js
 * =============================================================================
 * PROPOSITO:
 *   Punto de entrada de la aplicacion (lo carga index.html). Arranca el router
 *   y registra los manejadores de eventos GLOBALES mediante delegacion.
 *
 * RESPONSABILIDADES:
 *   - Inicializar el enrutador (initRouter).
 *   - Escuchar clics globales en document y reaccionar a atributos:
 *       data-action="logout"          -> cerrar sesion.
 *       data-action="toggle-sidebar"  -> abrir/cerrar menu lateral en movil.
 *       data-action="close-sidebar"   -> cerrar menu al tocar el overlay.
 *       data-action="start-tour"      -> abrir la guia de la pagina (boton
 *                                        «Guía»; tambien con la tecla ?).
 *       data-href="#/ruta"            -> filas/tarjetas clicables que navegan.
 *
 * POR QUE DELEGACION DE EVENTOS:
 *   El contenido del DOM se reemplaza por completo en cada cambio de vista.
 *   Si enlazaramos listeners a cada boton, tendriamos que volver a enlazarlos
 *   tras cada render. En su lugar, escuchamos UNA sola vez en `document` y
 *   detectamos el elemento real con event.target.closest(). Asi los eventos
 *   globales siguen funcionando sin importar cuantas veces se re-renderice.
 * =============================================================================
 */

import './styles/main.css';
import './styles/guide.css'; // boton «Guía» y guia de cada pagina (despues de main.css)
import './styles/journey.css'; // recorridos completos (components/Journey.js)
import './styles/admin-fino.css'; // Comunicación, Cobros, Códigos, Contactos y Recorrido
import './styles/ui.css'; // piezas compartidas que unifican la estetica (docs/GUIA-DE-ESTILO.md)
import { initRouter, navigate, getCurrentRoutePath } from './router/router.js';
import { startTour, isGuideOpen, hasOpenModal } from './components/Tour.js';
import { authService } from './services/authService.js';
import { isDeployedBundle } from './utils/env.js';
import { showToast } from './utils/toast.js';
import { initTheme, toggleTheme } from './utils/theme.js';
import { initMotion } from './utils/motion.js';
import { openGlobalSearch, closeSearch, toggleNotifications, closeNotifications } from './components/CommandCenter.js';

// Aplicamos el tema guardado lo antes posible (evita parpadeo claro/oscuro).
initTheme();

/**
 * Manejador global de clics.
 * Usa "delegacion": un solo listener en document atiende toda la app.
 */
document.addEventListener('click', (event) => {
  if (!event.target.closest('.profile-menu')) {
    document.querySelectorAll('.profile-menu[open]').forEach((menu) => {
      menu.removeAttribute('open');
    });
  }

  // Clic fuera del panel de notificaciones -> cerrarlo.
  if (!event.target.closest('.notif-panel') && !event.target.closest('[data-action="toggle-notifications"]')) {
    closeNotifications();
  }

  // closest() sube por el arbol DOM buscando el ancestro con data-action.
  const actionEl = event.target.closest('[data-action]');

  if (actionEl) {
    const action = actionEl.dataset.action;

    switch (action) {
      // --- Cerrar sesion ---
      case 'logout':
        if (isDeployedBundle()) {
          // Portal real: ademas de borrar la sesion local, hay que invalidar la
          // cookie httpOnly de Wix en el servidor; si no, /portal/ volveria a
          // dejar entrar automaticamente. Limpiamos y volvemos al login real.
          authService.logout();
          fetch('/api/auth-session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'logout' }),
          })
            .catch(() => {})
            .finally(() => window.location.replace('/portal/'));
        } else {
          authService.logout();        // Borra la sesion de localStorage.
          navigate('#/login');         // Redirige al login (demo local).
        }
        break;

      // --- Guia de la pagina actual (boton «Guía» de la barra superior) ---
      case 'start-tour':
        openPageGuide(actionEl);
        break;

      // --- Cambiar contrasena (desde el menu de perfil) ---
      case 'change-password':
        if (isDeployedBundle()) {
          actionEl.disabled = true;
          fetch('/api/password-reset', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: '{}', // sin cuerpo, el borde de Wix responde 411
          })
            .then((r) => r.json().catch(() => ({})))
            .then((data) => {
              if (data.ok) {
                showToast(
                  `Te enviamos un correo a ${data.email} con el enlace para cambiar tu contrasena.`,
                  'success',
                  { title: 'Revisa tu bandeja' },
                );
              } else {
                showToast(data.error || 'No se pudo enviar el correo.', 'error');
              }
            })
            .catch(() => showToast('Error de conexion. Intenta de nuevo.', 'error'))
            .finally(() => { actionEl.disabled = false; });
        } else {
          showToast('En el demo el cambio de contrasena no aplica.', 'info');
        }
        break;

      // --- Abrir/cerrar menu lateral (movil) ---
      case 'toggle-sidebar':
        document.getElementById('sidebar')?.classList.toggle('is-open');
        document.querySelector('.sidebar-overlay')?.classList.toggle('is-visible');
        break;

      // --- Cerrar menu lateral al tocar el overlay (movil) ---
      case 'close-sidebar':
        document.getElementById('sidebar')?.classList.remove('is-open');
        document.querySelector('.sidebar-overlay')?.classList.remove('is-visible');
        break;

      // --- Modo oscuro / claro ---
      case 'toggle-theme':
        toggleTheme();
        break;

      // --- Busqueda global ---
      case 'open-search':
        openGlobalSearch();
        break;

      // --- Panel de notificaciones ---
      case 'toggle-notifications':
        toggleNotifications(actionEl);
        break;
    }
    return; // Ya gestionamos un data-action; no seguimos.
  }

  // --- Filas/tarjetas clicables que navegan a una ruta ---
  // Buscamos un ancestro con data-href y, si existe, navegamos alli.
  const rowEl = event.target.closest('[data-href]');
  if (rowEl) {
    navigate(rowEl.dataset.href);
  }
});

/**
 * Tooltip flotante global para graficos y elementos con [data-tip].
 * Un unico div reutilizable sigue al cursor; el contenido se asigna con
 * textContent (seguro frente a XSS). Registrado UNA vez por delegacion,
 * sobrevive a todos los re-renders de vistas.
 */
let tooltipEl = null;

function ensureTooltip() {
  if (!tooltipEl) {
    tooltipEl = document.createElement('div');
    tooltipEl.className = 'chart-tip';
    document.body.appendChild(tooltipEl);
  }
  return tooltipEl;
}

function positionTooltip(event) {
  const tip = ensureTooltip();
  const margin = 14;
  let x = event.clientX + margin;
  let y = event.clientY - 12;
  const rect = tip.getBoundingClientRect();
  if (x + rect.width + 8 > window.innerWidth) x = event.clientX - rect.width - margin;
  if (y + rect.height + 8 > window.innerHeight) y = window.innerHeight - rect.height - 8;
  if (y < 8) y = 8;
  tip.style.transform = `translate(${x}px, ${y}px)`;
}

document.addEventListener('mouseover', (event) => {
  const target = event.target.closest('[data-tip]');
  if (!target) return;
  const tip = ensureTooltip();
  tip.textContent = target.dataset.tip;
  tip.classList.add('is-visible');
  positionTooltip(event);
});

document.addEventListener('mousemove', (event) => {
  if (tooltipEl?.classList.contains('is-visible')) positionTooltip(event);
});

document.addEventListener('mouseout', (event) => {
  if (event.target.closest?.('[data-tip]')) {
    tooltipEl?.classList.remove('is-visible');
  }
});

// Al cambiar de vista, ocultamos el tooltip por si quedo visible.
window.addEventListener('hashchange', () => {
  tooltipEl?.classList.remove('is-visible');
  document.querySelectorAll('.profile-menu[open]').forEach((menu) => {
    menu.removeAttribute('open');
  });
});

/**
 * openPageGuide()
 * Abre la guia de la pagina actual. Cierra antes el menu lateral del celular
 * para que la guia arranque sobre la pagina limpia; al cerrarla, el foco
 * vuelve al boton «Guía».
 */
function openPageGuide(trigger) {
  trigger?.closest('details')?.removeAttribute('open');
  document.getElementById('sidebar')?.classList.remove('is-open');
  document.querySelector('.sidebar-overlay')?.classList.remove('is-visible');
  const started = startTour(getCurrentRoutePath(), authService.getSession(), { returnFocus: trigger });
  if (!started) showToast('Esta página todavía no tiene guía.', 'info');
}

/**
 * Atajo de teclado «?» (Shift+/ o la tecla ? del teclado en espanol): abre la
 * guia de la pagina. No se activa mientras se escribe en un campo, si hay un
 * modal abierto o fuera de las pantallas con barra superior.
 */
document.addEventListener('keydown', (event) => {
  if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  const target = event.target;
  if (target?.isContentEditable || target?.closest?.('input, textarea, select, [contenteditable]')) return;
  if (isGuideOpen() || hasOpenModal()) return;
  const button = document.querySelector('.navbar__guide');
  if (!button) return;
  event.preventDefault();
  openPageGuide(button);
});

/**
 * Tecla Escape: cierra cualquier ventana flotante (modal) abierta.
 */
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    document.querySelectorAll('.modal-overlay.is-open').forEach((modal) => {
      modal.classList.remove('is-open');
    });
    closeSearch();
    closeNotifications();
  }
});

/**
 * Al navegar (cambiar de hash), cerramos el menu lateral por si quedo abierto
 * en movil. Mejora la experiencia de uso.
 */
window.addEventListener('hashchange', () => {
  document.getElementById('sidebar')?.classList.remove('is-open');
  document.querySelector('.sidebar-overlay')?.classList.remove('is-visible');
});

// Arrancamos el enrutador: registra listeners y resuelve la ruta inicial.
initMotion(); // las ventanas salen del boton que las abre
initRouter();
