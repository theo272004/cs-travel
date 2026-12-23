/**
 * RequestTable.js
 * =============================================================================
 * PROPOSITO:
 *   Tabla de solicitudes de viaje. Pensada para escritorio; en movil se hace
 *   scroll horizontal controlado (ver CSS .table-wrapper).
 *
 * RESPONSABILIDAD:
 *   Devolver el HTML de una tabla con las solicitudes recibidas. Cada fila
 *   enlaza al detalle (ruta segun rol, parametro detailBase).
 *
 * PARAMETROS:
 *   - requests   : array de solicitudes.
 *   - detailBase : prefijo de ruta al detalle ("#/admin/requests" | "#/company/requests").
 *   - showCompany: si true, muestra la columna "Empresa" (panel admin).
 *   - companiesMap: mapa { companyId: nombreEmpresa } para resolver el nombre.
 * =============================================================================
 */

import { escapeHtml } from '../utils/escapeHtml.js';
import { formatCurrency } from '../utils/formatCurrency.js';
import { formatDate } from '../utils/formatDate.js';
import { StatusBadge } from './StatusBadge.js';

const capitalizeFirst = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function RequestTable(requests, {
  detailBase,
  showCompany = false,
  companiesMap = {},
  compact = false, // inicio del admin: sin tipo, personas ni ahorro, para que quepa
} = {}) {
  // Caso sin datos: mostramos un mensaje de estado vacio.
  if (!requests || requests.length === 0) {
    return `<p class="empty-state">No hay solicitudes para mostrar.</p>`;
  }

  // Encabezado: la columna "Empresa" es opcional (solo admin).
  const head = `
    <tr>
      <th>Código</th>
      ${showCompany ? '<th>Empresa</th>' : ''}
      ${compact ? '' : '<th>Tipo</th>'}
      <th>Ruta</th>
      <th>Fecha</th>
      ${compact ? '' : '<th>Personas</th>'}
      <th>Estado</th>
      <th>${compact ? 'Valor' : 'Costo estimado'}</th>
      ${compact ? '' : '<th>Ahorro</th>'}
    </tr>
  `;

  // Construimos una fila por cada solicitud.
  const rows = requests
    .map((r) => {
      const companyCell = showCompany
        ? `<td>${escapeHtml(companiesMap[r.companyId] || 'Empresa #' + r.companyId)}</td>`
        : '';

      return `
        <tr class="clickable-row" data-href="${escapeHtml(detailBase)}/${escapeHtml(r.id)}">
          <td class="nowrap"><strong>${escapeHtml(r.requestCode)}</strong></td>
          ${companyCell}
          ${compact ? '' : `<td>${escapeHtml(capitalizeFirst(r.requestType || 'paquete completo'))}</td>`}
          <td>${escapeHtml(r.origin)} → ${escapeHtml(r.destination)}</td>
          <td class="nowrap">${formatDate(r.travelDate)}</td>
          ${compact ? '' : `<td>${escapeHtml(r.peopleCount)}</td>`}
          <td>${StatusBadge(r.status)}</td>
          <td class="nowrap">${formatCurrency(r.estimatedCost)}</td>
          ${compact ? '' : `<td class="text-green nowrap">${formatCurrency(r.estimatedSavings)}</td>`}
        </tr>
      `;
    })
    .join('');

  // .table-wrapper permite scroll horizontal en pantallas estrechas.
  return `
    <div class="table-wrapper">
      <table class="data-table">
        <thead>${head}</thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}
