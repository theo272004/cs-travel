/**
 * router.js
 * =============================================================================
 * PROPOSITO:
 *   Enrutador de la SPA basado en el HASH de la URL (#/ruta). Decide que vista
 *   renderizar segun la ruta actual, aplica los guards de proteccion y arma el
 *   layout (navbar + sidebar) para las pantallas autenticadas.
 *
 * RESPONSABILIDADES:
 *   - Mantener la tabla de rutas (path -> vista, auth, rol, layout).
 *   - Parsear el hash y extraer parametros dinamicos (ej: :id).
 *   - Ejecutar guards (requireAuth / requireRole) antes de renderizar.
 *   - Inyectar el HTML de la vista en #app (con o sin layout).
 *   - Llamar a afterRender() de la vista para enlazar eventos.
 *
 * POR QUE HASH ROUTING:
 *   Con rutas tipo "#/admin/dashboard" el navegador no hace peticiones al
 *   servidor al cambiar de ruta: solo dispara el evento 'hashchange'. Es la
 *   forma mas simple de hacer una SPA sin configuracion de servidor, y funciona
 *   bien al incrustar/desplegar en distintos hostings (incluido un futuro Wix).
 *
 * CONTRATO DE UNA VISTA:
 *   Cada vista es un objeto con:
 *     - async render(ctx): devuelve un string de HTML.
 *     - async afterRender(ctx) [opcional]: enlaza eventos tras pintar el HTML.
 *   ctx = { params, query, user, hash }.
 * =============================================================================
 */

import { authService } from '../services/authService.js';
import { requireAuth, requireRole, redirectByRole } from '../utils/guards.js';
import { isDeployedBundle } from '../utils/env.js';
import { isTemporaryAlly, partnerRoute } from '../utils/allyOnboarding.js';
import { Navbar } from '../components/Navbar.js';
import { Sidebar, updateSidebarBadges } from '../components/Sidebar.js';
import { QuickCreate, bindQuickCreate } from '../components/QuickCreate.js';
import { refreshNotifDot } from '../components/CommandCenter.js';
import { wireStyledSelects } from '../components/StyledSelect.js';

// --- Vistas ---------------------------------------------------------------
import { LoginView } from '../views/LoginView.js';
import { RegisterView } from '../views/RegisterView.js';
import { FirstLoginView } from '../views/FirstLoginView.js';
import { updateGuideButton, stopTour } from '../components/Tour.js';
import { NotFoundView } from '../views/NotFoundView.js';
import { NotAuthorizedView } from '../views/NotAuthorizedView.js';
import { morphAuth } from '../utils/authMorph.js';
import { escapeHtml } from '../utils/escapeHtml.js';
import { safeHashRoute } from '../utils/safeUrl.js';

/**
 * Vistas bajo demanda: cada una se descarga la primera vez que se abre. Asi
 * una empresa no baja el panel del administrador ni la demo de eventos, y la
 * primera pantalla carga antes. Quedan fijas solo las pantallas sin sesion.
 */
function lazy(loader, name) {
  let cached = null;
  return {
    lazy: true,
    async load() {
      if (!cached) cached = loader().then((m) => m[name]);
      return cached;
    },
  };
}

/**
 * TABLA DE RUTAS
 * Cada ruta declara:
 *   - path  : patron con segmentos. ":id" captura un valor dinamico.
 *   - view  : objeto vista (render/afterRender).
 *   - auth  : true si requiere sesion.
 *   - role  : rol requerido ("admin" | "company"), opcional.
 *   - layout: "app" (con navbar+sidebar) o "blank" (pantalla limpia).
 */
const routes = [
  { path: '#/login', view: LoginView, auth: false, layout: 'blank' },
  { path: '#/registro', view: RegisterView, auth: false, layout: 'blank' },
  { path: '#/first-login', view: FirstLoginView, auth: true, layout: 'blank' },

  // --- Admin ---
  { path: '#/admin/dashboard', view: lazy(() => import('../views/AdminDashboardView.js'), 'AdminDashboardView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/users', view: lazy(() => import('../views/AdminUsersView.js'), 'AdminUsersView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/users/:id', view: lazy(() => import('../views/AdminUserDetailView.js'), 'AdminUserDetailView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/companies', view: lazy(() => import('../views/AdminCompaniesView.js'), 'AdminCompaniesView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/companies/:id', view: lazy(() => import('../views/AdminCompanyDetailView.js'), 'AdminCompanyDetailView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/doctors', view: lazy(() => import('../views/AdminDoctorsView.js'), 'AdminDoctorsView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/doctors/:id', view: lazy(() => import('../views/AdminDoctorDetailView.js'), 'AdminDoctorDetailView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/requests', view: lazy(() => import('../views/AdminRequestsView.js'), 'AdminRequestsView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/requests/:id', view: lazy(() => import('../views/RequestDetailView.js'), 'RequestDetailView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/medical-cases', view: lazy(() => import('../views/AdminMedicalCasesView.js'), 'AdminMedicalCasesView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/medical-cases/:id', view: lazy(() => import('../views/MedicalCaseDetailView.js'), 'MedicalCaseDetailView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/kanban', view: lazy(() => import('../views/AdminKanbanView.js'), 'AdminKanbanView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/quotes', view: lazy(() => import('../views/AdminQuotesView.js'), 'AdminQuotesView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/codes', view: lazy(() => import('../views/AdminCodesView.js'), 'AdminCodesView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/recorrido', view: lazy(() => import('../views/AdminTraceView.js'), 'AdminTraceView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/leads', view: lazy(() => import('../views/AdminLeadsView.js'), 'AdminLeadsView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/payments', view: lazy(() => import('../views/AdminPaymentsView.js'), 'AdminPaymentsView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/allies', view: lazy(() => import('../views/AdminAlliesView.js'), 'AdminAlliesView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/banners', view: lazy(() => import('../views/AdminBannersView.js'), 'AdminBannersView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/emails', view: lazy(() => import('../views/AdminEmailsView.js'), 'AdminEmailsView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/settings', view: lazy(() => import('../views/AdminSettingsView.js'), 'AdminSettingsView'), auth: true, role: 'admin', layout: 'app' },
  // Eventos (solo demo hasta que exista el backend; el menu los oculta en el
  // bundle desplegado). '#/admin/events/new' debe ir ANTES de ':id'.
  { path: '#/admin/events', view: lazy(() => import('../views/AdminEventsView.js'), 'AdminEventsView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/events/new', view: lazy(() => import('../views/AdminEventNewView.js'), 'AdminEventNewView'), auth: true, role: 'admin', layout: 'app' },
  { path: '#/admin/events/:id', view: lazy(() => import('../views/AdminEventDetailView.js'), 'AdminEventDetailView'), auth: true, role: 'admin', layout: 'app' },

  // --- Empresa ---
  { path: '#/company/dashboard', view: lazy(() => import('../views/CompanyDashboardView.js'), 'CompanyDashboardView'), auth: true, role: 'company', layout: 'app' },
  { path: '#/company/requests', view: lazy(() => import('../views/CompanyRequestsView.js'), 'CompanyRequestsView'), auth: true, role: 'company', layout: 'app' },
  { path: '#/company/partner', view: lazy(() => import('../views/CompanyPartnerView.js'), 'CompanyPartnerView'), auth: true, role: 'company', layout: 'app' },
  // Maqueta del buscador (precios de ejemplo); el menú solo la muestra en el demo.
  { path: '#/company/buscar', view: lazy(() => import('../views/CompanySearchView.js'), 'CompanySearchView'), auth: true, role: 'company', layout: 'app' },
  { path: '#/doctor/partner', view: lazy(() => import('../views/CompanyPartnerView.js'), 'CompanyPartnerView'), auth: true, role: 'doctor', layout: 'app' },
  { path: '#/company/requests/new', view: lazy(() => import('../views/NewRequestView.js'), 'NewRequestView'), auth: true, role: 'company', layout: 'app' },
  { path: '#/company/requests/:id', view: lazy(() => import('../views/RequestDetailView.js'), 'RequestDetailView'), auth: true, role: 'company', layout: 'app' },

  // --- Medico / Clinica ---
  { path: '#/doctor/dashboard', view: lazy(() => import('../views/DoctorDashboardView.js'), 'DoctorDashboardView'), auth: true, role: 'doctor', layout: 'app' },
  { path: '#/doctor/cases', view: lazy(() => import('../views/DoctorCasesView.js'), 'DoctorCasesView'), auth: true, role: 'doctor', layout: 'app' },
  { path: '#/doctor/cases/new', view: lazy(() => import('../views/NewMedicalCaseView.js'), 'NewMedicalCaseView'), auth: true, role: 'doctor', layout: 'app' },
  { path: '#/doctor/cases/:id', view: lazy(() => import('../views/MedicalCaseDetailView.js'), 'MedicalCaseDetailView'), auth: true, role: 'doctor', layout: 'app' },

  // --- Organizador de evento (novios, comite, Talento Humano) ---
  { path: '#/event/dashboard', view: lazy(() => import('../views/EventDashboardView.js'), 'EventDashboardView'), auth: true, role: 'event', layout: 'app' },
  { path: '#/event/people', view: lazy(() => import('../views/EventPeopleView.js'), 'EventPeopleView'), auth: true, role: 'event', layout: 'app' },
  { path: '#/event/money', view: lazy(() => import('../views/EventMoneyView.js'), 'EventMoneyView'), auth: true, role: 'event', layout: 'app' },
  { path: '#/event/invite', view: lazy(() => import('../views/EventInviteView.js'), 'EventInviteView'), auth: true, role: 'event', layout: 'app' },

  // --- Invitado de un evento: su cuenta con el enlace personal, sin cuenta en el
  //     portal. Solo ve su invitación: el servidor valida el código en cada llamada. ---
  { path: '#/e/:code', view: lazy(() => import('../views/EventGuestView.js'), 'EventGuestView'), auth: false, layout: 'blank' },

  // --- Pasarela de pago (pública) ---
  { path: '#/doctor/dashboard/pagos', view: lazy(() => import('../views/PagarView.js'), 'PagarView'), auth: false, layout: 'blank' },

  // --- Errores ---
  { path: '#/not-authorized', view: NotAuthorizedView, auth: false, layout: 'blank' },
  { path: '#/not-found', view: NotFoundView, auth: false, layout: 'blank' },
];

/**
 * matchRoute()
 * Compara el hash actual contra los patrones de las rutas y, si encuentra una
 * coincidencia, devuelve { route, params }. Soporta segmentos dinamicos (:id).
 *
 * @param {string} hashPath - Solo la parte de ruta del hash (sin query-string).
 * @returns {{ route: object, params: object } | null}
 */
function matchRoute(hashPath) {
  // Partimos la ruta actual en segmentos: "#/admin/companies/1" -> ["#","admin","companies","1"]
  const currentSegments = hashPath.split('/');

  for (const route of routes) {
    const routeSegments = route.path.split('/');

    // Si tienen distinto numero de segmentos, no pueden coincidir.
    if (routeSegments.length !== currentSegments.length) continue;

    const params = {};
    let matches = true;

    // Comparamos segmento a segmento.
    for (let i = 0; i < routeSegments.length; i++) {
      const routeSeg = routeSegments[i];
      const currentSeg = currentSegments[i];

      if (routeSeg.startsWith(':')) {
        // Segmento dinamico: capturamos el valor. ":id" -> params.id = currentSeg
        const paramName = routeSeg.slice(1);
        params[paramName] = decodeURIComponent(currentSeg);
      } else if (routeSeg !== currentSeg) {
        // Segmento fijo que no coincide: esta ruta no sirve.
        matches = false;
        break;
      }
    }

    if (matches) return { route, params };
  }

  return null; // Ninguna ruta coincide -> 404.
}

/**
 * parseQuery()
 * Extrae los parametros de query del hash. Ej: "#/x?status=nueva" -> { status: 'nueva' }.
 */
function parseQuery(rawHash) {
  const queryIndex = rawHash.indexOf('?');
  if (queryIndex === -1) return {};
  const queryString = rawHash.slice(queryIndex + 1);
  return Object.fromEntries(new URLSearchParams(queryString));
}

/**
 * navigate()
 * Cambia la ruta actual de forma programatica (desde JS).
 * @param {string} hash - Ej: "#/admin/dashboard".
 */
export function navigate(hash) {
  // Cambiar location.hash dispara el evento 'hashchange' -> resolveRoute().
  // Solo rutas internas (#/...): muchos destinos salen de atributos data-href
  // pintados con datos, y asi ninguno puede llevar a otra parte.
  window.location.hash = safeHashRoute(hash, '#/');
}

// Pantallas entre las que la tarjeta se transforma en vez de cambiar de golpe.
const MORPH_PAIRS = new Set(['#/login>#/registro', '#/registro>#/login']);
let previousPath = '';

/**
 * resolveRoute()
 * Funcion principal: se ejecuta en cada cambio de hash y al cargar la pagina.
 * Resuelve que vista mostrar, aplica guards y renderiza.
 */
export async function resolveRoute() {
  const app = document.getElementById('app');

  // Hash completo actual. Si esta vacio, lo tratamos como raiz.
  const rawHash = window.location.hash || '#/';

  // Separamos la parte de ruta (sin query) de los parametros de query.
  const hashPath = rawHash.split('?')[0];
  const query = parseQuery(rawHash);

  // --- SEGURIDAD (portal real) -----------------------------------------
  // En el bundle desplegado (/portal-app/) la unica entrada valida es el login
  // real de Astro (/portal/), que valida la cookie de Wix y siembra la sesion.
  // Si alguien llega sin sesion (acceso directo, sesion expirada o logout), lo
  // mandamos al login real en vez de mostrar el login interno de demostracion
  // (que permitiria entrar como admin con credenciales de prueba).
  // En el prototipo local se mantiene el login de demo.
  // El registro de aliados es publico: no expone datos ni permite entrar. El enlace
  // de un invitado tampoco pide sesion: su codigo solo abre su propia invitacion.
  if (isDeployedBundle() && !authService.isAuthenticated() && hashPath !== '#/registro' && !hashPath.startsWith('#/e/')) {
    window.location.replace('/portal/');
    return;
  }

  // Ruta raiz ("#/" o "#"): redirigimos segun haya sesion o no.
  if (hashPath === '#/' || hashPath === '#') {
    return navigate(authService.isAuthenticated() ? redirectByRole() : '#/login');
  }

  // Si el usuario YA tiene sesion y vuelve a #/login, lo mandamos a su dashboard.
  if (hashPath === '#/login' && authService.isAuthenticated()) {
    return navigate(redirectByRole());
  }

  // Buscamos la ruta que coincide.
  const match = matchRoute(hashPath);

  // Sin coincidencia -> pagina 404.
  if (!match) {
    return navigate('#/not-found');
  }

  const { route, params } = match;
  currentRoutePath = route.path;
  stopTour(); // un recorrido abierto no sobrevive al cambio de pagina

  // --- GUARDS: proteccion de rutas -------------------------------------
  // 1) Autenticacion: la ruta requiere sesion?
  if (route.auth) {
    const authRedirect = requireAuth();
    if (authRedirect) return navigate(authRedirect);

    // 2) Rol: la ruta requiere un rol concreto?
    if (route.role) {
      const roleRedirect = requireRole(route.role);
      if (roleRedirect) return navigate(roleRedirect);
    }
  }

  // Usuario actual (puede ser null en rutas publicas).
  const user = authService.getSession();

  if (user?.firstLoginRequired && hashPath !== '#/first-login') {
    return navigate('#/first-login');
  }

  if (hashPath === '#/first-login' && user && !user.firstLoginRequired) {
    return navigate(redirectByRole());
  }

  // Usuario TEMPORAL (aliado con el expediente sin aprobar): solo entra a su
  // expediente. El servidor aplica la misma regla a los datos; aqui solo se
  // evita mostrarle pantallas que todavia no puede usar.
  if (isTemporaryAlly(user) && route.role === user.role && hashPath !== partnerRoute(user.role)) {
    return navigate(partnerRoute(user.role));
  }

  // El aliado temporal ve su expediente como una pagina propia y sobria: sin
  // barra lateral (con una sola opcion parecia un portal vacio) y con fondo
  // claro. Se decide aqui para que se ponga y se quite en cada navegacion.
  document.body.classList.toggle('is-expediente', isTemporaryAlly(user) && hashPath === partnerRoute(user.role));

  // Contexto que recibira la vista.
  const ctx = { params, query, user, hash: hashPath };

  // --- RENDERIZADO ------------------------------------------------------
  try {
    // 1) Pedimos a la vista su HTML.
    // Vista bajo demanda: se descarga aqui (una sola vez).
    const view = route.view.lazy ? await route.view.load() : route.view;
    const viewHtml = await view.render(ctx);

    // 2) Segun el layout, envolvemos con navbar+sidebar o lo dejamos limpio.
    const paint = () => {
      if (route.layout === 'app' && user) {
        app.innerHTML = renderAppLayout(viewHtml, user, hashPath);
      } else {
        app.innerHTML = `<main class="blank-layout">${viewHtml}</main>`;
      }
    };

    // Entre el login y el registro la tarjeta no desaparece: crece hasta el
    // panel del registro (y al volver, el panel se encoge en la tarjeta), por
    // etapas. Ver utils/authMorph.js; con "reducir movimiento" es directo.
    const morph = MORPH_PAIRS.has(`${previousPath}>${hashPath}`);
    previousPath = hashPath;
    if (morph) {
      await morphAuth(app, paint, { toRegister: hashPath === '#/registro' });
    } else {
      paint();
    }

    // 3) Tras pintar el HTML, la vista enlaza sus eventos (si lo necesita).
    if (typeof view.afterRender === 'function') {
      await view.afterRender(ctx);
    }

    // 3b) Estilo unificado: todo <select> nativo se reemplaza por un desplegable
    // con el look del combobox de "Origen" (el <select> queda oculto como fuente
    // de datos, así ninguna lógica se rompe). Cubre todas las vistas de una vez.
    wireStyledSelects(app);

    // 4) Enlazamos el boton flotante de creacion rapida (empresa/medico).
    if (route.layout === 'app' && user) {
      bindQuickCreate(user.role);
      // Burbuja de pendientes en el menu (no bloquea el render).
      updateSidebarBadges(user);
      // Punto rojo de la campana solo si hay notificaciones (no bloquea el render).
      refreshNotifDot();
      // Guia de la pagina: ya NO se abre sola. Solo se actualiza el boton
      // «Guía» (punto azul si esta pagina tiene guia sin ver).
      updateGuideButton(route.path, user);
    }

    try { sessionStorage.removeItem('cst-chunk-reload'); } catch {}

    // Subimos el scroll al inicio al cambiar de vista (mejor UX).
    window.scrollTo(0, 0);
  } catch (error) {
    // Cualquier fallo al renderizar (ej: backend caido) se muestra al usuario.
    // Tras publicar una version nueva, una pestana abierta pide pedazos que ya
    // no existen: se recarga UNA vez (con la version nueva) en vez de fallar.
    if (/dynamically imported module|Importing a module script failed|error loading dynamically/i.test(String(error?.message))) {
      let retried = false;
      try { retried = sessionStorage.getItem('cst-chunk-reload') === '1'; sessionStorage.setItem('cst-chunk-reload', '1'); } catch {}
      if (!retried) { window.location.reload(); return; }
    }
    console.error('[router] Error al renderizar la vista:', error);
    app.innerHTML = `
      <main class="blank-layout">
        <div class="error-screen">
          <h1>Algo salió mal</h1>
          <p>${escapeHtml(error.message)}</p>
          <p class="muted">Si el problema continúa, cierra sesión e ingresa de nuevo, o contacta a CS Travel Group.</p>
          <button type="button" class="btn btn--primary" data-action="logout">Cerrar sesión</button>
        </div>
      </main>
    `;
  }
}

/**
 * renderAppLayout()
 * Envuelve el contenido de una vista con la estructura comun de la app:
 * barra superior (Navbar) + menu lateral (Sidebar) + area de contenido.
 *
 * @param {string} content     - HTML de la vista.
 * @param {object} user        - Usuario logueado.
 * @param {string} currentHash - Hash actual (para resaltar el menu activo).
 * @returns {string} HTML completo del layout.
 */
function renderAppLayout(content, user, currentHash) {
  const viewClass = currentHash.replace(/^#\//, '').replace(/[^a-z0-9-]+/gi, '-');
  return `
    ${Navbar(user)}
    <div class="app-shell">
      ${Sidebar(user.role, currentHash)}
      <!-- Capa oscura para cerrar el sidebar al tocar fuera (solo movil). -->
      <div class="sidebar-overlay" data-action="close-sidebar"></div>
      <main class="content content--${escapeHtml(viewClass)}">
        ${content}
      </main>
    </div>
    ${QuickCreate(user.role)}
  `;
}

/**
 * initRouter()
 * Arranca el enrutador: registra los listeners y resuelve la ruta inicial.
 * Lo llama main.js al cargar la app.
 */
/** Patron de la ruta que se esta mostrando (ej. '#/admin/requests/:id'). */
let currentRoutePath = '';
export function getCurrentRoutePath() {
  return currentRoutePath;
}

export function initRouter() {
  // Cada vez que cambia el hash de la URL, resolvemos la ruta.
  window.addEventListener('hashchange', resolveRoute);
  // Resolvemos tambien al cargar por primera vez.
  window.addEventListener('DOMContentLoaded', resolveRoute);
}
