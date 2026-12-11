import { protegerRuta, cerrarSesion } from "./auth.js";
import {
  obtenerPedidos,
  cambiarEstadoPedido,
  formatearMoneda,
  formatearFecha
} from "./db.js";

let usuarioActual = null;

const listaPedidos = document.getElementById("listaPedidos");
const alerta = document.getElementById("alerta");

function mostrarAlerta(msg, tipo = "success") {
  alerta.className = `alert alert-${tipo} show`;
  alerta.textContent = msg;
  setTimeout(() => alerta.classList.remove("show"), 5000);
}

async function cargarPedidos() {
  listaPedidos.innerHTML = `<div class="card empty-state">Cargando tus pedidos...</div>`;
  try {
    const pedidos = await obtenerPedidos({ clienteId: usuarioActual.uid });

    if (pedidos.length === 0) {
      listaPedidos.innerHTML = `
        <div class="card empty-state">
          <p style="margin-bottom: 1rem;">Aún no has realizado ningún pedido.</p>
          <a href="/catalogo.html" class="btn btn-primary">Ir al catálogo</a>
        </div>
      `;
      return;
    }

    listaPedidos.innerHTML = pedidos
      .map((p) => {
        const puedeCancelar = p.estado.puedeTransicionarA("cancelado", usuarioActual.rol);
        const itemsHtml = p.items
          .map(
            (i) =>
              `<li style="display:flex; justify-content:space-between; padding:0.25rem 0;">
                <span>${i.cantidad}x ${i.nombre}</span>
                <strong>${formatearMoneda(i.precio * i.cantidad)}</strong>
              </li>`
          )
          .join("");

        return `
          <article class="card">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.75rem; margin-bottom:1rem;">
              <div>
                <h3 style="font-size:1.1rem;">Pedido #${p.id.slice(0, 6).toUpperCase()}</h3>
                <span style="font-size:0.85rem; color:var(--muted);">${formatearFecha(p.creado_en)}</span>
              </div>
              <span class="badge" style="background:${p.estado.color};">${p.estado.etiqueta}</span>
            </div>

            <ul style="list-style:none; border-top:1px solid var(--border); border-bottom:1px solid var(--border); padding:0.75rem 0; margin-bottom:0.85rem;">
              ${itemsHtml}
            </ul>

            <div class="form-row" style="font-size:0.9rem; margin-bottom:0.85rem;">
              <div>
                <strong>Entrega:</strong> ${p.zona_entrega} — ${p.direccion_entrega}
                ${p.referencia ? `<div style="color:var(--muted);">Ref: ${p.referencia}</div>` : ""}
              </div>
              <div>
                <strong>Pago:</strong> ${p.estrategiaPago.nombre}
                ${
                  p.comprobante_url
                    ? `<div><a href="${p.comprobante_url}" target="_blank">Ver comprobante ↗</a></div>`
                    : ""
                }
              </div>
              <div>
                <strong>Repartidor:</strong> ${p.repartidor_nombre || "Por asignar"}
              </div>
            </div>

            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem;">
              <div style="font-size:0.95rem;">
                Subtotal: ${formatearMoneda(p.calcularSubtotal())} · Envío: ${formatearMoneda(p.costo_envio)} ·
                <strong style="font-size:1.1rem; color:var(--primary);">Total: ${formatearMoneda(p.calcularTotal())}</strong>
              </div>
              ${
                puedeCancelar
                  ? `<button class="btn btn-danger btn-sm btn-cancelar" data-id="${p.id}">Cancelar pedido</button>`
                  : ""
              }
            </div>
          </article>
        `;
      })
      .join("");

    document.querySelectorAll(".btn-cancelar").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("¿Seguro que deseas cancelar este pedido? El stock se devolverá automáticamente.")) return;
        btn.disabled = true;
        btn.textContent = "Cancelando...";
        try {
          await cambiarEstadoPedido(btn.dataset.id, "cancelado", usuarioActual);
          mostrarAlerta("Pedido cancelado correctamente.", "info");
          await cargarPedidos();
        } catch (err) {
          mostrarAlerta(err.message, "error");
          btn.disabled = false;
          btn.textContent = "Cancelar pedido";
        }
      });
    });
  } catch (err) {
    listaPedidos.innerHTML = `<div class="card empty-state">Error cargando pedidos: ${err.message}</div>`;
  }
}

document.getElementById("btnSalir").addEventListener("click", cerrarSesion);
document.getElementById("btnActualizar").addEventListener("click", cargarPedidos);

protegerRuta(["cliente"]).then((u) => {
  if (!u) return;
  usuarioActual = u;
  document.getElementById("nombreUsuario").textContent = u.nombre;
  cargarPedidos();
});