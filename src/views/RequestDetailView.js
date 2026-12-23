/**
 * RequestDetailView.js
 * =============================================================================
 * PROPOSITO:
 *   Detalle de una solicitud de viaje. Vista COMPARTIDA por admin y empresa,
 *   pero con permisos distintos:
 *     - Empresa: solo lectura, y SOLO si la solicitud le pertenece.
 *     - Admin: ademas puede editar costos/ahorro/retorno, cambiar el estado y
 *       eliminar la solicitud.
 *
 * RESPONSABILIDADES:
 *   - render(): cargar la solicitud (y la empresa), validar permisos y pintar
 *     el detalle. Mostrar el panel de gestion solo si el rol es admin.
 *   - afterRender(): enlazar las acciones de admin (guardar montos, cambiar
 *     estado, eliminar).
 *
 * SEGURIDAD (aislamiento):
 *   Si un usuario empresa intenta abrir una solicitud que no es suya (cambiando
 *   el id en la URL), lo redirigimos a #/not-authorized.
 * =============================================================================
 */

import { requestService, STATUSES } from '../services/requestService.js';
import { companyService } from '../services/companyService.js';
import { StatusBadge, statusLabel } from '../components/StatusBadge.js';
import { formatCurrency, formatWithUsd } from '../utils/formatCurrency.js';
import { formatDate } from '../utils/formatDate.js';
import { invoiceBoxHtml, loadInvoiceBox, withinEditWindow } from '../components/InvoiceBox.js';
import { chargeBoxHtml, loadChargeBox } from '../components/ChargeBox.js';
import { escapeHtml } from '../utils/escapeHtml.js';
import { navigate } from '../router/router.js';
import { payHref, payTargetAttrs } from '../utils/payLink.js';
import { renderTimeline } from '../components/Timeline.js';
import { showToast } from '../utils/toast.js';
import { gateNote } from '../utils/feedback.js';
import { confirmDialog, promptDialog } from '../components/ConfirmDialog.js';
import { icon } from '../utils/icons.js';
import { companyNextStep, bindNextStep } from '../components/NextStep.js';

/** Lo que la caja «Cobro» necesita saber de la solicitud. */
const chargeOp = (r, payerName = '') => ({
  type: 'request', id: r.id, status: r.status, amount: Math.round(Number(r.estimatedCost) || 0),
  code: r.requestCode, concept: `Servicio de viaje · ${r.destination || ''}`, payerName,
});

export const RequestDetailView = {
  async render(ctx) {
    const { id } = ctx.params;
    const user = ctx.user;
    const isAdmin = user.role === 'admin';

    // Cargamos la solicitud.
    const request = await requestService.getById(id);

    // --- Control de acceso para empresas -------------------------------
    // Una empresa solo puede ver SUS propias solicitudes.
    if (!isAdmin && request.companyId !== user.companyId) {
      navigate('#/not-authorized');
      return '';
    }

    // Cargamos la empresa asociada (para mostrar su nombre).
    const company = await companyService.getById(request.companyId);

    // Ruta de "volver" segun el rol.
    const backHash = isAdmin ? '#/admin/requests' : '#/company/requests';

    // Etiqueta legible de clase y de extras (si/no).
    const classLabel = request.travelClass === 'ejecutiva' ? 'Ejecutiva / Business' : 'Turista';
    const yesNo = (v) => (v ? 'Si' : 'No');
    const docLabels = { pasaporte: 'Pasaporte', cedula: 'Cedula', id: 'ID', otro: 'Documento' };
    const documentText = request.documentNumber
      ? `${docLabels[request.documentType] || 'Documento'} ${request.documentNumber}`
      : '';

    return `
      <div class="page-header">
        <div>
          <h1 class="page-title">${escapeHtml(request.requestCode)}</h1>
          <p class="page-subtitle">
            ${StatusBadge(request.status)}
            <span class="chip">${escapeHtml(request.requestType || 'paquete completo')}</span>
            ${company.name ? `<span class="chip">${escapeHtml(company.name)}</span>` : ''}
            ${isAdmin && request.leadOrigin ? `<span class="chip" title="Aliado que trajo al cliente (enlace ?o=); no se puede cambiar">Aliado: ${escapeHtml(request.leadOrigin)}</span>` : ''}
          </p>
        </div>
        <div class="page-header__actions">
          ${!isAdmin && request.status === 'solicitud enviada' && withinEditWindow(request) ? `<a href="#/company/requests/new?edit=${escapeHtml(request.id)}" class="btn btn--ghost">${icon('edit')} Editar solicitud</a>` : ''}
          ${!isAdmin && request.status === 'cotizacion enviada' ? `<button type="button" class="btn btn--primary" id="approve-request">${icon('check', { stroke: 2.4 })} Aprobar cotización</button>` : ''}
          <a href="${escapeHtml(backHash)}" class="btn btn--ghost">← Volver</a>
        </div>
      </div>

      ${invoiceBoxHtml(request)}
      ${!isAdmin ? companyNextStep(request) : ''}
      ${renderTimeline(request.status, { lostReason: request.lostReason })}
      ${isAdmin ? chargeBoxHtml(chargeOp(request)) : ''}

      <div class="detail-grid">
        <!-- Columna izquierda: datos del viaje. -->
        <section class="panel">
          <h2 class="panel__title">Datos del viaje</h2>
          <dl class="detail-list">
            <div><dt>Ruta</dt><dd>${escapeHtml(request.origin)} → ${escapeHtml(request.destination)}</dd></div>
            <div><dt>Tipo de solicitud</dt><dd>${escapeHtml(request.requestType || 'paquete completo')}</dd></div>
            <div><dt>Fecha de ida</dt><dd>${formatDate(request.travelDate)}</dd></div>
            <div><dt>Fecha de regreso</dt><dd>${request.returnDate ? formatDate(request.returnDate) : '<span class="muted">No aplica</span>'}</dd></div>
            <div><dt>Personas</dt><dd>${escapeHtml(request.peopleCount)}</dd></div>
            <div><dt>Clase</dt><dd>${escapeHtml(classLabel)}</dd></div>
            <div><dt>Viajero principal</dt><dd>${escapeHtml(request.fullName) || '<span class="muted">Pendiente</span>'}</dd></div>
            <div><dt>Documento</dt><dd>${escapeHtml(documentText) || '<span class="muted">Pendiente</span>'}</dd></div>
            <div><dt>Nacionalidad</dt><dd>${escapeHtml(request.nationality) || '<span class="muted">Pendiente</span>'}</dd></div>
            <div><dt>Seguro de viaje</dt><dd>${yesNo(request.hasInsurance)}</dd></div>
            <div><dt>Actividades</dt><dd>${yesNo(request.hasActivities)}</dd></div>
            <div><dt>Traslados</dt><dd>${yesNo(request.hasTransfers)}</dd></div>
            <div><dt>Creada</dt><dd>${formatDate(request.createdAt, true)}</dd></div>
            <div class="detail-list__full"><dt>Observaciones</dt><dd>${escapeHtml(request.observations) || '<span class="muted">Sin observaciones</span>'}</dd></div>
            ${request.status === 'cancelada' && request.lostReason
              ? `<div class="detail-list__full"><dt>Motivo de no cierre</dt><dd class="text-amber">${escapeHtml(request.lostReason)}</dd></div>`
              : ''}
          </dl>
        </section>

        <!-- Columna derecha: cifras economicas. -->
        <section class="panel">
          <h2 class="panel__title">Costos y beneficios</h2>
          <dl class="detail-list">
            ${request.bookingReferenceCost > 0 ? `<div><dt>Referencia de mercado</dt><dd>${formatWithUsd(request.bookingReferenceCost)}</dd></div>` : ''}
            <div><dt>Costo estimado CS Travel Group</dt><dd><strong>${formatWithUsd(request.estimatedCost)}</strong></dd></div>
            <div><dt>Ahorro estimado</dt><dd class="text-green">${formatWithUsd(request.estimatedSavings)}</dd></div>
            <div><dt>Retorno estimado</dt><dd class="text-amber">${formatWithUsd(request.estimatedReturn)}</dd></div>
            ${isAdmin ? `<div><dt>Margen CS Travel Group</dt><dd>${formatCurrency(request.csTravelMargin)}</dd></div>` : ''}
            <div class="detail-list__full"><dt>Detalle de cotizacion</dt><dd>${escapeHtml(request.quoteDetails) || '<span class="muted">Pendiente</span>'}</dd></div>
            <div class="detail-list__full"><dt>Notas de CS Travel Group</dt><dd>${escapeHtml(request.clientNotes) || '<span class="muted">Sin notas visibles</span>'}</dd></div>
          </dl>
        </section>
      </div>

      ${!isAdmin ? renderCompanyPayCta(request) : ''}
      ${isAdmin ? renderAdminPanel(request) : ''}
    `;
  },

  async afterRender(ctx) {
    loadInvoiceBox('requests');
    const { id } = ctx.params;

    // --- Empresa: aprobar cotizacion (espejo del flujo del medico) ---------
    // La empresa no tiene el panel de gestion del admin, pero SI puede aprobar
    // su cotizacion (cuando esta "cotizacion enviada") y luego pagar.
    if (ctx.user.role !== 'admin') {
      bindNextStep();
      document.getElementById('approve-request')?.addEventListener('click', async () => {
        const approveBtn = document.getElementById('approve-request');
        // Modal propio del sistema (mismo look que la confirmación del admin en Seguimiento).
        const ok = await confirmDialog({
          title: 'Confirmar aprobación de la cotización',
          message: `<p class="cst-modal__note">La solicitud pasará al estado <strong>“aprobada”</strong> y podrás proceder al pago.</p>
            <p>Al aprobar, autorizas a CS Travel Group Colombia S.A.S. a gestionar estos servicios a nombre de tu empresa, con los valores y las condiciones de la cotización.</p>
            <p>¿Confirmas que <strong>apruebas</strong> esta cotización?</p>`,
          confirmLabel: 'Sí, autorizo y apruebo',
          cancelLabel: 'Cancelar',
        });
        if (!ok) return;
        try {
          const fresh = await requestService.getById(id);
          await requestService.changeStatus(id, 'aprobada');
          // Recalculo best-effort (en produccion lo hace el servidor); no rompe la aprobacion.
          await companyService.recompute(fresh.companyId);
          showToast('Cotización aprobada. Ya puedes proceder al pago cuando quieras.', 'success', { title: '¡Aprobada!' });
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        } catch (error) {
          gateNote(approveBtn, 'No pudimos registrar la aprobación en este momento. Vuelve a intentarlo; si persiste, <strong>CS Travel Group</strong> lo revisará.', approveBtn);
        }
      });
      return; // la empresa no tiene panel de gestion del admin
    }

    requestService.getById(id).then(async (r) => {
      const company = await companyService.getById(r.companyId).catch(() => null);
      return loadChargeBox(chargeOp(r, company?.name || ''));
    }).catch(() => null);

    // --- Guardar montos + estado ---------------------------------------
    const manageForm = document.getElementById('manage-form');
    const manageAlert = document.getElementById('manage-alert');

    manageForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      manageAlert.hidden = true;

      // Recolectamos los valores editados por el admin.
      const payload = {
        status: manageForm.status.value,
        estimatedCost: Number(manageForm.estimatedCost.value) || 0,
        bookingReferenceCost: Number(manageForm.bookingReferenceCost.value) || 0,
        estimatedSavings: Number(manageForm.estimatedSavings.value) || 0,
        estimatedReturn: Number(manageForm.estimatedReturn.value) || 0,
        csTravelMargin: Number(manageForm.csTravelMargin.value) || 0,
        quoteDetails: manageForm.quoteDetails.value.trim(),
        clientNotes: manageForm.clientNotes.value.trim(),
        adminNotes: manageForm.adminNotes.value.trim(),
      };

      // Semi-automático (igual que en casos médicos): si la solicitud llegó como
      // "solicitud enviada" y ya tiene costo, avanza solo a "cotización enviada".
      if (payload.status === 'solicitud enviada' && payload.estimatedCost > 0) {
        payload.status = 'cotizacion enviada';
      }

      // Al marcar como cancelada pedimos el motivo de no cierre (analisis).
      if (payload.status === 'cancelada') {
        const current = await requestService.getById(id);
        const input = await promptDialog({
          title: 'Cancelar la solicitud',
          message: '<p class="cst-modal__note">Cuéntanos por qué no se cerró. Sirve para el análisis de ventas.</p>',
          label: 'Motivo',
          placeholder: 'Ej. el cliente consiguió otra tarifa, cambió de fecha…',
          value: current.lostReason || '',
          required: true,
          confirmLabel: 'Cancelar solicitud',
          cancelLabel: 'Volver',
          danger: true,
        });
        // Si se arrepiente, no se cancela nada (antes se cancelaba igual, sin motivo).
        if (input === null) return;
        payload.lostReason = input;
      }

      try {
        await requestService.update(id, payload);
        // Sincronizamos los agregados de la empresa (su dashboard refleja
        // costos/ahorro/retorno/estado nuevos automaticamente).
        const fresh = await requestService.getById(id);
        await companyService.recompute(fresh.companyId);
        manageAlert.textContent = 'Cambios guardados correctamente.';
        manageAlert.className = 'form__alert form__alert--success';
        manageAlert.hidden = false;
        // Recargamos la vista para reflejar los nuevos valores arriba.
        setTimeout(() => window.dispatchEvent(new HashChangeEvent('hashchange')), 600);
      } catch (error) {
        manageAlert.textContent = `Error al guardar: ${error.message}`;
        manageAlert.className = 'form__alert';
        manageAlert.hidden = false;
      }
    });

    // --- Eliminar solicitud (solo admin) -------------------------------
    const deleteBtn = document.getElementById('delete-request');
    deleteBtn.addEventListener('click', async () => {
      // Confirmacion para una accion destructiva.
      const ok = await confirmDialog({
        title: 'Eliminar la solicitud',
        message: '<p>Esta acción no se puede deshacer.</p>',
        confirmLabel: 'Eliminar',
        danger: true,
      });
      if (!ok) return;

      try {
        const { companyId } = await requestService.getById(id);
        await requestService.remove(id);
        await companyService.recompute(companyId);
        navigate('#/admin/requests');
      } catch (error) {
        showToast(`No se pudo eliminar: ${error.message}`, 'error');
      }
    });
  },
};

/**
 * renderCompanyPayCta()
 * CTA de pago para la empresa: aparece SOLO cuando la solicitud esta "aprobada"
 * y tiene costo (falta pagar). Al pagar, el webhook la avanza a "en gestion"
 * (= PAGADO) y el CTA desaparece. El monto autoritativo lo resuelve el servidor
 * desde la referencia request:<id> (espejo del pago del medico con case:<id>).
 */
function renderCompanyPayCta(request) {
  const payable = request.status === 'aprobada' && (request.estimatedCost || 0) > 0;
  if (!payable) return '';
  const href = payHref({ reference: 'request:' + request.id, concept: request.requestCode || 'Solicitud', amount: request.estimatedCost });
  return `
    <section class="panel panel--pay">
      <h2 class="panel__title">Pago de la solicitud</h2>
      <a class="btn btn--primary btn--pay-quote"
         href="${escapeHtml(href)}"${payTargetAttrs()}>
        Pagar solicitud · ${formatCurrency(request.estimatedCost)} →
      </a>
      <p class="pay-quote-note">Pago seguro con tarjeta, PSE o transferencia (sin recargo).</p>
    </section>
  `;
}

/**
 * renderAdminPanel()
 * Panel de gestion visible solo para el admin: editar montos, cambiar estado
 * y eliminar la solicitud.
 */
function renderAdminPanel(request) {
  // Opciones del selector de estado (marcando el actual como seleccionado).
  const statusOptions = STATUSES.map(
    (s) => `<option value="${escapeHtml(s)}" ${s === request.status ? 'selected' : ''}>${statusLabel(s)}</option>`
  ).join('');

  return `
    <section class="panel panel--admin">
      <h2 class="panel__title">Gestión (administrador)</h2>
      <form id="manage-form" class="form">

        <!-- Bloque 1: lo que el cliente/empresa SÍ verá en su cotización. -->
        <div class="manage-block manage-block--client">
          <div class="manage-block__head">
            <span class="manage-block__badge manage-block__badge--client">Visible para el cliente</span>
            <span class="manage-block__hint">Esto se incluye en la cotización que recibe la empresa.</span>
          </div>
          <div class="form--grid">
            <div class="form__group">
              <label class="form__label">Referencia de mercado (OTAs)</label>
              <input type="number" name="bookingReferenceCost" class="form__input" value="${escapeHtml(request.bookingReferenceCost)}" min="0" />
              <small class="form__hint">Precio de comparativa que fijas tú. Se muestra al cliente junto al ahorro.</small>
            </div>
            <div class="form__group">
              <label class="form__label">Costo estimado CS Travel Group</label>
              <input type="number" name="estimatedCost" class="form__input" value="${escapeHtml(request.estimatedCost)}" min="0" />
            </div>
            <div class="form__group">
              <label class="form__label">Ahorro estimado</label>
              <input type="number" name="estimatedSavings" class="form__input" value="${escapeHtml(request.estimatedSavings)}" min="0" />
            </div>
            <div class="form__group">
              <label class="form__label">Retorno estimado</label>
              <input type="number" name="estimatedReturn" class="form__input" value="${escapeHtml(request.estimatedReturn)}" min="0" />
            </div>
            <div class="form__group form__group--full">
              <label class="form__label">Detalle de cotizacion</label>
              <textarea name="quoteDetails" class="form__input" rows="3">${escapeHtml(request.quoteDetails || '')}</textarea>
            </div>
            <div class="form__group form__group--full">
              <label class="form__label">Notas visibles para el cliente</label>
              <textarea name="clientNotes" class="form__input" rows="3">${escapeHtml(request.clientNotes || '')}</textarea>
            </div>
          </div>
        </div>

        <!-- Bloque 2: datos internos que el cliente NO ve. -->
        <div class="manage-block manage-block--internal">
          <div class="manage-block__head">
            <span class="manage-block__badge manage-block__badge--internal">Uso interno · no se muestra</span>
          </div>
          <div class="form--grid">
            <div class="form__group">
              <label class="form__label">Margen CS Travel Group (ingreso)</label>
              <input type="number" name="csTravelMargin" class="form__input" value="${escapeHtml(request.csTravelMargin || 0)}" min="0" />
            </div>
            <div class="form__group form__group--full">
              <label class="form__label">Observaciones internas</label>
              <textarea name="adminNotes" class="form__input" rows="3">${escapeHtml(request.adminNotes || '')}</textarea>
            </div>
          </div>
        </div>

        <div class="form__group form__group--full">
          <label class="form__label">Estado de la operación</label>
          <select name="status" class="form__input">${statusOptions}</select>
          <small class="form__hint">Al guardar una cotización en "solicitud enviada", avanza solo a "cotización enviada". Cámbialo a mano solo para finalizar o cancelar.</small>
        </div>

        <div class="form__alert form__group--full" id="manage-alert" hidden></div>

        <div class="form__actions form__group--full">
          <button type="button" class="btn btn--danger" id="delete-request">Eliminar solicitud</button>
          <a href="#/admin/quotes?from=request:${escapeHtml(request.id)}" class="btn btn--ghost">Generar itinerario PDF →</a>
          <button type="submit" class="btn btn--primary">Guardar cambios</button>
        </div>
      </form>
    </section>
  `;
}
