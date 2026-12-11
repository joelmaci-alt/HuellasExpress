import { protegerRuta, cerrarSesion } from "../auth.js";
import {
  obtenerPedidos,
  cambiarEstadoPedido,
  formatearMoneda,
  formatearFecha
} from "../db.js";
import { EstadoPedidoFactory } from "../models/EstadoPedido.js";

let repartidorActual = null;
let pedidosAsignados = [];

const listaEntregas = document.getElementById("listaEntregas");
const filtroEntregas = document.getElementById("filtroEntregas");
const alertaRep = document.getElementById("alertaRep");

function mostrarAlerta(msg, tipo = "success") {
  alertaRep.className = `alert alert-${tipo} show`;
  alertaRep.textContent = msg;
  setTimeout(() => alertaRep.classList.remove("show"), 5000);
}

function actualizarKPIs() {
  const activos = pedidosAsignados.filter(
    (p) => !["entregado", "cancelado"].includes(p.estado.codigo)
  );
  const entregados = pedidosAsignados.filter((p) => p.estado.codigo === "entregado");
  const efectivoPorCobrar = activos
    .filter((p) => p.estrategiaPago.codigo === "efectivo")
    .reduce((acc, p) => acc + p.calcularTotal(), 0);

  document.getElementById("kpiPendientes").textContent = activos.length;
  document.getElementById("kpiEntregados").textContent = entregados.length;
  document.getElementById("kpiEfectivo").textContent = formatearMoneda(efectivoPorCobrar);
}

function renderEntregas() {
  const filtro = filtroEntregas.value;
  let lista = pedidosAsignados;

  if (filtro === "activas") {
    lista = pedidosAsignados.filter((p) => !["entregado", "cancelado"].includes(p.estado.codigo));
  } else if (filtro === "entregado") {
    lista = pedidosAsignados.filter((p) => p.estado.codigo === "entregado");
  }

  if (lista.length === 0) {
    listaEntregas.innerHTML = `<div class="card empty-state">No tienes pedidos en esta sección por ahora.</div>`;
    return;
  }

  listaEntregas.innerHTML = lista
    .map((p) => {
      const transiciones = p.estado.transicionesPermitidas(repartidorActual.rol);
      const esEfectivo = p.estrategiaPago.codigo === "efectivo";

      const itemsHtml = p.items
        .map(
          (i) =>
            `<li style="display:flex; justify-content:space-between; padding:0.2rem 0;">
              <span>${i.cantidad}x ${i.nombre}</span>
              <strong>${formatearMoneda(i.precio * i.cantidad)}</strong>
            </li>`
        )
        .join("");

      let accionesHtml = "";
      if (transiciones.length > 0) {
        accionesHtml = transiciones
          .map((cod) => {
            const est = EstadoPedidoFactory.crear(cod);
            const btnClase = cod === "entregado" ? "btn-secondary" : "btn-primary";
            const textoBtn = cod === "en_camino" ? "🛵 Salir a entregar" : "✅ Marcar como entregado";
            return `<button class="btn ${btnClase} btn-sm btn-avanzar" data-id="${p.id}" data-estado="${cod}">${textoBtn} (${est.etiqueta})</button>`;
          })
          .join(" ");
      } else if (p.estado.codigo === "pendiente") {
        accionesHtml = `<span style="font-size:0.84rem; color:var(--muted);">Esperando que el administrador confirme preparación.</span>`;
      } else {
        accionesHtml = `<span style="font-size:0.84rem; color:var(--muted);">Entrega finalizada.</span>`;
      }

      return `
        <article class="card">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.75rem; margin-bottom:0.85rem;">
            <div>
              <h3 style="font-size:1.1rem;">Pedido #${p.id.slice(0, 6).toUpperCase()} — ${p.cliente_nombre}</h3>
              <span style="font-size:0.84rem; color:var(--muted);">${formatearFecha(p.creado_en)}</span>
            </div>
            <span class="badge" style="background:${p.estado.color};">${p.estado.etiqueta}</span>
          </div>

          <div class="form-row" style="font-size:0.92rem; margin-bottom:0.85rem;">
            <div>
              <strong>📍 Zona y Dirección:</strong>
              <div>${p.zona_entrega} — ${p.direccion_entrega}</div>
              ${p.referencia ? `<div style="color:var(--muted); font-size:0.85rem;">Ref: ${p.referencia}</div>` : ""}
            </div>
            <div>
              <strong>💳 Cobro:</strong>
              <div>${p.estrategiaPago.nombre}</div>
              <div style="font-weight:700; color:${esEfectivo ? "var(--primary)" : "var(--success)"};">
                ${esEfectivo ? `Cobrar al entregar: ${formatearMoneda(p.calcularTotal())}` : `Ya pagado por transferencia (${formatearMoneda(p.calcularTotal())})`}
              </div>
              ${p.comprobante_url ? `<a href="${p.comprobante_url}" target="_blank" style="font-size:0.82rem;">Ver comprobante ↗</a>` : ""}
            </div>
          </div>

          <ul style="list-style:none; border-top:1px solid var(--border); border-bottom:1px solid var(--border); padding:0.65rem 0; margin-bottom:0.9rem; font-size:0.9rem;">
            ${itemsHtml}
          </ul>

          <div style="display:flex; justify-content:flex-end; align-items:center; gap:0.5rem; flex-wrap:wrap;">
            ${accionesHtml}
          </div>
        </article>
      `;
    })
    .join("");

  document.querySelectorAll(".btn-avanzar").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const nuevoEstado = btn.dataset.estado;
      const msgConfirm =
        nuevoEstado === "entregado"
          ? "¿Confirmas que ya entregaste este pedido al cliente?"
          : "¿Marcar este pedido como En camino?";
      if (!confirm(msgConfirm)) return;

      btn.disabled = true;
      btn.textContent = "Actualizando...";
      try {
        await cambiarEstadoPedido(btn.dataset.id, nuevoEstado, repartidorActual);
        mostrarAlerta("Estado de entrega actualizado correctamente.", "success");
        await cargarEntregas();
      } catch (err) {
        mostrarAlerta(err.message, "error");
        btn.disabled = false;
      }
    });
  });
}

async function cargarEntregas() {
  listaEntregas.innerHTML = `<div class="card empty-state">Cargando entregas...</div>`;
  try {
    pedidosAsignados = await obtenerPedidos({ repartidorId: repartidorActual.uid });
    actualizarKPIs();
    renderEntregas();
  } catch (err) {
    listaEntregas.innerHTML = `<div class="card empty-state">Error cargando entregas: ${err.message}</div>`;
  }
}

document.getElementById("btnSalir").addEventListener("click", cerrarSesion);
document.getElementById("btnActualizar").addEventListener("click", cargarEntregas);
filtroEntregas.addEventListener("change", renderEntregas);

protegerRuta(["repartidor"]).then((u) => {
  if (!u) return;
  repartidorActual = u;
  document.getElementById("nombreRepartidor").textContent = `${u.nombre} (${u.vehiculo || "Moto"})`;
  cargarEntregas();
});