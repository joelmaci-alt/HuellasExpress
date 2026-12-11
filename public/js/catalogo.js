import { protegerRuta, cerrarSesion } from "./auth.js";
import {
  obtenerProductos,
  obtenerCategorias,
  obtenerZonas,
  crearPedido,
  subirImagenCloudinary,
  formatearMoneda
} from "./db.js";
import { EstrategiaPagoFactory } from "./models/MetodoPago.js";

let usuarioActual = null;
let productos = [];
let zonas = [];
let direccionGuardada = "";
let totalActual = 0;
let carrito = JSON.parse(localStorage.getItem("huellas_carrito") || "[]");

const gridProductos = document.getElementById("gridProductos");
const filtroCategoria = document.getElementById("filtroCategoria");
const filtroEspecie = document.getElementById("filtroEspecie");
const busqueda = document.getElementById("busqueda");
const contadorCarrito = document.getElementById("contadorCarrito");
const alertaGlobal = document.getElementById("alertaGlobal");

// Modal carrito
const modalCarrito = document.getElementById("modalCarrito");
const listaCarrito = document.getElementById("listaCarrito");
const formCheckout = document.getElementById("formCheckout");
const alertaModal = document.getElementById("alertaModal");
const zonaEntrega = document.getElementById("zonaEntrega");
const direccionEntrega = document.getElementById("direccionEntrega");
const metodoPago = document.getElementById("metodoPago");
const boxInstruccionesPago = document.getElementById("boxInstruccionesPago");
const grupoEfectivo = document.getElementById("grupoEfectivo");
const montoEfectivo = document.getElementById("montoEfectivo");
const boxVuelto = document.getElementById("boxVuelto");
const grupoComprobante = document.getElementById("grupoComprobante");
const archivoComprobante = document.getElementById("archivoComprobante");
const btnConfirmarPedido = document.getElementById("btnConfirmarPedido");

const IMG_PLACEHOLDER =
  "data:image/svg+xml;charset=UTF-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="260" viewBox="0 0 400 260">
      <rect width="400" height="260" fill="#f1f5f9"/>
      <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-size="48">🐾</text>
    </svg>`
  );

function mostrarAlertaGlobal(msg, tipo = "success") {
  alertaGlobal.className = `alert alert-${tipo} show`;
  alertaGlobal.textContent = msg;
  setTimeout(() => alertaGlobal.classList.remove("show"), 5000);
}

function guardarCarrito() {
  localStorage.setItem("huellas_carrito", JSON.stringify(carrito));
  const totalItems = carrito.reduce((acc, item) => acc + item.cantidad, 0);
  contadorCarrito.textContent = totalItems;
}

function agregarAlCarrito(prodId) {
  const prod = productos.find((p) => p.id === prodId);
  if (!prod || prod.stock_actual <= 0) return;

  const existente = carrito.find((i) => i.producto_id === prodId);
  if (existente) {
    if (existente.cantidad >= prod.stock_actual) {
      mostrarAlertaGlobal(`Solo hay ${prod.stock_actual} unidades disponibles de ${prod.nombre}.`, "error");
      return;
    }
    existente.cantidad += 1;
  } else {
    carrito.push({
      producto_id: prod.id,
      nombre: prod.nombre,
      precio: Number(prod.precio),
      cantidad: 1,
      imagen_url: prod.imagen_url || ""
    });
  }

  guardarCarrito();
  mostrarAlertaGlobal(`"${prod.nombre}" agregado al carrito.`, "success");
}

function renderProductos() {
  const texto = busqueda.value.trim().toLowerCase();
  const cat = filtroCategoria.value;
  const esp = filtroEspecie.value;

  const filtrados = productos.filter((p) => {
    const coincideTexto =
      !texto ||
      (p.nombre || "").toLowerCase().includes(texto) ||
      (p.descripcion || "").toLowerCase().includes(texto);
    const coincideCat = !cat || p.categoria === cat;
    const coincideEsp = !esp || p.especie === esp;
    return coincideTexto && coincideCat && coincideEsp;
  });

  if (filtrados.length === 0) {
    gridProductos.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">No hay productos disponibles con esos filtros.</div>`;
    return;
  }

  gridProductos.innerHTML = filtrados
    .map((p) => {
      const sinStock = Number(p.stock_actual) <= 0;
      return `
        <article class="product-card">
          <img class="product-img" src="${p.imagen_url || IMG_PLACEHOLDER}" alt="${p.nombre}" onerror="this.src='${IMG_PLACEHOLDER}'" />
          <div class="product-body">
            <div style="display:flex; justify-content:space-between; gap:0.5rem; align-items:center;">
              <span class="badge badge-soft">${p.categoria || "General"}</span>
              <span style="font-size:0.8rem; color:var(--muted);">${p.especie || "Mascotas"}</span>
            </div>
            <h3 style="font-size:1.05rem;">${p.nombre}</h3>
            <p style="font-size:0.88rem; color:var(--muted); flex:1;">${p.descripcion || "Producto para el cuidado de tu mascota."}</p>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:0.4rem;">
              <span class="product-price">${formatearMoneda(p.precio)}</span>
              <span style="font-size:0.82rem; color:${sinStock ? "var(--danger)" : "var(--success)"}; font-weight:600;">
                ${sinStock ? "Agotado" : `Stock: ${p.stock_actual}`}
              </span>
            </div>
            <button class="btn btn-primary btn-block btn-agregar" data-id="${p.id}" ${sinStock ? "disabled" : ""}>
              ${sinStock ? "Sin stock" : "Agregar al carrito"}
            </button>
          </div>
        </article>
      `;
    })
    .join("");

  document.querySelectorAll(".btn-agregar").forEach((btn) => {
    btn.addEventListener("click", () => agregarAlCarrito(btn.dataset.id));
  });
}

function actualizarVueltoUI() {
  if (metodoPago.value !== "efectivo" || !montoEfectivo.value.trim()) {
    boxVuelto.style.display = "none";
    return;
  }

  const pagoCon = Number(montoEfectivo.value);
  if (Number.isNaN(pagoCon) || pagoCon <= 0) {
    boxVuelto.style.display = "none";
    return;
  }

  const vuelto = pagoCon - totalActual;
  boxVuelto.style.display = "block";

  if (vuelto < 0) {
    boxVuelto.style.background = "#fee2e2";
    boxVuelto.style.color = "#991b1b";
    boxVuelto.textContent = `Monto insuficiente: faltan ${formatearMoneda(Math.abs(vuelto))}`;
  } else if (vuelto === 0) {
    boxVuelto.style.background = "#dcfce7";
    boxVuelto.style.color = "#166534";
    boxVuelto.textContent = "Pago exacto (vuelto: $0.00)";
  } else {
    boxVuelto.style.background = "#fef3c7";
    boxVuelto.style.color = "#92400e";
    boxVuelto.textContent = `💵 Tu vuelto será: ${formatearMoneda(vuelto)}`;
  }
}

function actualizarEstrategiaUI() {
  const estrategia = EstrategiaPagoFactory.crear(metodoPago.value);
  boxInstruccionesPago.textContent = estrategia.obtenerInstrucciones();

  if (estrategia.requiereComprobante()) {
    grupoComprobante.style.display = "block";
    grupoEfectivo.style.display = "none";
  } else {
    grupoComprobante.style.display = "none";
    grupoEfectivo.style.display = "block";
  }

  actualizarVueltoUI();
}

function actualizarCamposEntrega() {
  const zonaSel = zonas.find((z) => z.id === zonaEntrega.value);
  const esRetiro = !zonaSel || (zonaSel.nombre || "").toLowerCase().includes("retiro");

  if (esRetiro) {
    direccionEntrega.value = "Retiro en tienda Huellas Express";
    direccionEntrega.disabled = true;
    direccionEntrega.style.background = "#f1f5f9";
    direccionEntrega.style.cursor = "not-allowed";
  } else {
    direccionEntrega.disabled = false;
    direccionEntrega.value = direccionGuardada || usuarioActual?.direccion || "";
    direccionEntrega.style.background = "";
    direccionEntrega.style.cursor = "";
  }
}

function actualizarTotalesModal() {
  const subtotal = carrito.reduce((acc, i) => acc + i.precio * i.cantidad, 0);
  const zonaSel = zonas.find((z) => z.id === zonaEntrega.value);
  const envio = zonaSel ? Number(zonaSel.costo_envio) : 0;
  const total = subtotal + envio;
  totalActual = total;

  document.getElementById("resumenSubtotal").textContent = formatearMoneda(subtotal);
  document.getElementById("resumenEnvio").textContent = formatearMoneda(envio);
  document.getElementById("resumenTotal").textContent = formatearMoneda(total);

  actualizarCamposEntrega();
  actualizarVueltoUI();
}

function renderCarritoModal() {
  alertaModal.classList.remove("show");

  if (carrito.length === 0) {
    listaCarrito.innerHTML = `<div class="empty-state">Tu carrito está vacío. Agrega productos del catálogo para hacer un pedido.</div>`;
    formCheckout.style.display = "none";
    return;
  }

  formCheckout.style.display = "block";
  listaCarrito.innerHTML = carrito
    .map(
      (item, idx) => `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; padding:0.65rem 0; border-bottom:1px solid var(--border);">
        <div style="flex:1;">
          <strong>${item.nombre}</strong>
          <div style="font-size:0.85rem; color:var(--muted);">${formatearMoneda(item.precio)} c/u</div>
        </div>
        <div style="display:flex; align-items:center; gap:0.4rem;">
          <button type="button" class="btn btn-outline btn-sm btn-menos" data-idx="${idx}">-</button>
          <span style="min-width:24px; text-align:center; font-weight:700;">${item.cantidad}</span>
          <button type="button" class="btn btn-outline btn-sm btn-mas" data-idx="${idx}">+</button>
          <button type="button" class="btn btn-danger btn-sm btn-quitar" data-idx="${idx}">✕</button>
        </div>
      </div>
    `
    )
    .join("");

  listaCarrito.querySelectorAll(".btn-menos").forEach((b) => {
    b.addEventListener("click", () => {
      const i = Number(b.dataset.idx);
      if (carrito[i].cantidad > 1) carrito[i].cantidad -= 1;
      else carrito.splice(i, 1);
      guardarCarrito();
      renderCarritoModal();
    });
  });

  listaCarrito.querySelectorAll(".btn-mas").forEach((b) => {
    b.addEventListener("click", () => {
      const i = Number(b.dataset.idx);
      const prod = productos.find((p) => p.id === carrito[i].producto_id);
      if (prod && carrito[i].cantidad >= prod.stock_actual) {
        alertaModal.textContent = `Stock máximo alcanzado (${prod.stock_actual}).`;
        alertaModal.classList.add("show");
        return;
      }
      carrito[i].cantidad += 1;
      guardarCarrito();
      renderCarritoModal();
    });
  });

  listaCarrito.querySelectorAll(".btn-quitar").forEach((b) => {
    b.addEventListener("click", () => {
      carrito.splice(Number(b.dataset.idx), 1);
      guardarCarrito();
      renderCarritoModal();
    });
  });

  actualizarEstrategiaUI();
  actualizarTotalesModal();
}

async function inicializar() {
  usuarioActual = await protegerRuta(["cliente"]);
  if (!usuarioActual) return;

  document.getElementById("nombreUsuario").textContent = usuarioActual.nombre;
  direccionGuardada = usuarioActual.direccion || "";
  direccionEntrega.value = direccionGuardada;
  guardarCarrito();

  const [prods, cats, zns] = await Promise.all([
    obtenerProductos(true),
    obtenerCategorias(),
    obtenerZonas()
  ]);

  productos = prods;
  zonas = zns.filter((z) => z.activa !== false);

  filtroCategoria.innerHTML =
    `<option value="">Todas las categorías</option>` +
    cats.map((c) => `<option value="${c.nombre}">${c.nombre}</option>`).join("");

  if (zonas.length > 0) {
    zonaEntrega.innerHTML = zonas
      .map(
        (z) =>
          `<option value="${z.id}">${z.nombre} (${formatearMoneda(z.costo_envio)} · ${z.tiempo_estimado || "30-45 min"})</option>`
      )
      .join("");
  } else {
    zonaEntrega.innerHTML = `<option value="">Retiro en tienda ($0.00)</option>`;
  }

  renderProductos();
}

// Eventos
document.getElementById("btnSalir").addEventListener("click", cerrarSesion);
busqueda.addEventListener("input", renderProductos);
filtroCategoria.addEventListener("change", renderProductos);
filtroEspecie.addEventListener("change", renderProductos);
zonaEntrega.addEventListener("change", actualizarTotalesModal);
metodoPago.addEventListener("change", actualizarEstrategiaUI);
montoEfectivo.addEventListener("input", actualizarVueltoUI);
direccionEntrega.addEventListener("input", () => {
  if (!direccionEntrega.disabled) {
    direccionGuardada = direccionEntrega.value;
  }
});

document.getElementById("btnAbrirCarrito").addEventListener("click", () => {
  renderCarritoModal();
  modalCarrito.classList.add("open");
});

document.getElementById("btnCerrarCarrito").addEventListener("click", () => {
  modalCarrito.classList.remove("open");
});

formCheckout.addEventListener("submit", async (e) => {
  e.preventDefault();
  alertaModal.classList.remove("show");
  btnConfirmarPedido.disabled = true;
  btnConfirmarPedido.textContent = "Procesando pedido...";

  try {
    const estrategia = EstrategiaPagoFactory.crear(metodoPago.value);
    let comprobanteUrl = null;

    if (estrategia.requiereComprobante()) {
      const archivo = archivoComprobante.files[0];
      if (!archivo) {
        throw new Error("Debes seleccionar la foto del comprobante de transferencia.");
      }
      btnConfirmarPedido.textContent = "Subiendo comprobante...";
      comprobanteUrl = await subirImagenCloudinary(archivo, "huellas_comprobantes");
    }

    const zonaSel = zonas.find((z) => z.id === zonaEntrega.value);
    const montoVal =
      metodoPago.value === "efectivo" && montoEfectivo.value
        ? Number(montoEfectivo.value)
        : null;
    const vueltoVal =
      montoVal !== null ? Number(Math.max(0, montoVal - totalActual).toFixed(2)) : null;

    btnConfirmarPedido.textContent = "Guardando pedido...";
    const pedidoId = await crearPedido(
      {
        cliente_id: usuarioActual.uid,
        cliente_nombre: usuarioActual.nombre,
        items: carrito,
        zona_entrega: zonaSel ? zonaSel.nombre : "Retiro en tienda",
        costo_envio: zonaSel ? Number(zonaSel.costo_envio) : 0,
        direccion_entrega: direccionEntrega.value.trim(),
        referencia: "",
        metodo_pago: metodoPago.value,
        monto_efectivo: montoVal,
        vuelto_estimado: vueltoVal,
        comprobante_url: comprobanteUrl
      },
      { montoConElQuePaga: montoVal }
    );

    carrito = [];
    guardarCarrito();
    archivoComprobante.value = "";
    montoEfectivo.value = "";
    boxVuelto.style.display = "none";
    modalCarrito.classList.remove("open");

    productos = await obtenerProductos(true);
    renderProductos();
    mostrarAlertaGlobal(`¡Pedido #${pedidoId.slice(0, 6).toUpperCase()} creado con éxito! Puedes seguirlo en "Mis pedidos".`, "success");
  } catch (err) {
    alertaModal.textContent = err.message || "No se pudo completar el pedido.";
    alertaModal.classList.add("show");
  } finally {
    btnConfirmarPedido.disabled = false;
    btnConfirmarPedido.textContent = "Confirmar pedido";
  }
});

inicializar();