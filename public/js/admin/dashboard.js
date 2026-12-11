import {
  protegerRuta,
  cerrarSesion,
  crearUsuarioDesdeAdmin,
  traducirErrorAuth
} from "../auth.js";
import {
  subirImagenCloudinary,
  obtenerProductos,
  guardarProducto,
  eliminarProducto,
  ajustarStockManual,
  obtenerCategorias,
  guardarCategoria,
  eliminarCategoria,
  obtenerZonas,
  guardarZona,
  eliminarZona,
  obtenerPedidos,
  cambiarEstadoPedido,
  asignarRepartidor,
  obtenerUsuarios,
  actualizarUsuario,
  obtenerMovimientosStock,
  formatearMoneda,
  formatearFecha
} from "../db.js";
import { EstadoPedidoFactory } from "../models/EstadoPedido.js";

let adminActual = null;
let pedidos = [];
let productos = [];
let categorias = [];
let zonas = [];
let usuarios = [];
let movimientos = [];

const alertaAdmin = document.getElementById("alertaAdmin");

function mostrarAlerta(msg, tipo = "success") {
  alertaAdmin.className = `alert alert-${tipo} show`;
  alertaAdmin.textContent = msg;
  setTimeout(() => alertaAdmin.classList.remove("show"), 5000);
}

// ===================== NAVEGACIÓN DE PESTAÑAS =====================

document.querySelectorAll("#navTabs .nav-link").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#navTabs .nav-link").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => (p.style.display = "none"));
    btn.classList.add("active");
    document.getElementById(`tab-${btn.dataset.tab}`).style.display = "block";
  });
});

document.querySelectorAll(".btn-cerrar-modal").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.getElementById(btn.dataset.modal).classList.remove("open");
  });
});

// ===================== CARGA GENERAL =====================

async function cargarTodo() {
  try {
    [pedidos, productos, categorias, zonas, usuarios, movimientos] = await Promise.all([
      obtenerPedidos(),
      obtenerProductos(false),
      obtenerCategorias(),
      obtenerZonas(),
      obtenerUsuarios(),
      obtenerMovimientosStock()
    ]);

    renderKPIs();
    renderPedidos();
    renderProductos();
    renderCategoriasYZonas();
    renderUsuarios();
    renderMovimientos();
  } catch (err) {
    mostrarAlerta(`Error cargando datos: ${err.message}`, "error");
  }
}

function renderKPIs() {
  const ventas = pedidos
    .filter((p) => p.estado.codigo !== "cancelado")
    .reduce((acc, p) => acc + p.calcularTotal(), 0);
  const activos = pedidos.filter((p) => !["entregado", "cancelado"].includes(p.estado.codigo)).length;
  const stockBajo = productos.filter((p) => Number(p.stock_actual) <= Number(p.stock_minimo || 5)).length;
  const repartidoresActivos = usuarios.filter((u) => u.rol === "repartidor" && u.activo !== false).length;

  document.getElementById("kpiVentas").textContent = formatearMoneda(ventas);
  document.getElementById("kpiActivos").textContent = activos;
  document.getElementById("kpiStockBajo").textContent = stockBajo;
  document.getElementById("kpiRepartidores").textContent = repartidoresActivos;
}

// ===================== TAB 1: PEDIDOS =====================

function renderPedidos() {
  const tbody = document.getElementById("tbodyPedidos");
  const filtro = document.getElementById("filtroEstadoPedido").value;
  const repartidores = usuarios.filter((u) => u.rol === "repartidor" && u.activo !== false);
  const estadosActivos = ["pendiente", "en_preparacion", "en_camino"];

  const repartidoresOcupados = new Set(
    pedidos
      .filter((ped) => ped.repartidor_id && estadosActivos.includes(ped.estado.codigo))
      .map((ped) => ped.repartidor_id)
  );

  const lista = filtro ? pedidos.filter((p) => p.estado.codigo === filtro) : pedidos;

  if (lista.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">No hay pedidos registrados.</td></tr>`;
    return;
  }

  tbody.innerHTML = lista
    .map((p) => {
      // El administrador solo confirma/avanza pedidos; solo el cliente puede cancelar
      const transiciones = p.estado
        .transicionesPermitidas(adminActual.rol)
        .filter((cod) => cod !== "cancelado");

      const esActivo = estadosActivos.includes(p.estado.codigo);

      const opcionesRep =
        `<option value="">-- Sin asignar --</option>` +
        repartidores
          .map((r) => {
            const asignadoAEste = p.repartidor_id === r.uid;
            const ocupadoEnOtro = repartidoresOcupados.has(r.uid) && !asignadoAEste;
            return `<option value="${r.uid}" ${asignadoAEste ? "selected" : ""} ${ocupadoEnOtro ? "disabled" : ""}>${r.nombre} (${r.vehiculo || "Moto"})${ocupadoEnOtro ? " - Ocupado" : ""}</option>`;
          })
          .join("");

      const botonesEstado = transiciones
        .map((cod) => {
          const est = EstadoPedidoFactory.crear(cod);
          return `<button class="btn btn-secondary btn-sm btn-estado" data-id="${p.id}" data-estado="${cod}" style="margin:2px;">→ ${est.etiqueta}</button>`;
        })
        .join("");

      const resumenItems = p.items.map((i) => `${i.cantidad}x ${i.nombre}`).join(", ");
      const detalleVuelto =
        p.monto_efectivo != null
          ? `<div style="font-size:0.78rem; color:#92400e;">Paga con ${formatearMoneda(p.monto_efectivo)} · Vuelto: ${formatearMoneda(p.vuelto_estimado || 0)}</div>`
          : "";

      return `
        <tr>
          <td>
            <strong>#${p.id.slice(0, 6).toUpperCase()}</strong>
            <div style="font-size:0.8rem; color:var(--muted);">${formatearFecha(p.creado_en)}</div>
          </td>
          <td>
            <strong>${p.cliente_nombre}</strong>
            <div style="font-size:0.82rem; color:var(--muted);">${p.zona_entrega} · ${p.direccion_entrega}</div>
            <div style="font-size:0.8rem; color:var(--muted);">${resumenItems}</div>
          </td>
          <td>
            <strong>${formatearMoneda(p.calcularTotal())}</strong>
            <div style="font-size:0.82rem;">${p.estrategiaPago.nombre}</div>
            ${detalleVuelto}
            ${p.comprobante_url ? `<a href="${p.comprobante_url}" target="_blank" style="font-size:0.8rem;">Ver comprobante ↗</a>` : ""}
          </td>
          <td>
            <select class="form-control select-repartidor" data-id="${p.id}" style="min-width:170px; padding:0.4rem;" ${esActivo ? "" : "disabled"}>
              ${opcionesRep}
            </select>
          </td>
          <td>
            <span class="badge" style="background:${p.estado.color};">${p.estado.etiqueta}</span>
          </td>
          <td>
            ${botonesEstado || `<span style="font-size:0.82rem; color:var(--muted);">Estado final</span>`}
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".select-repartidor").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const repId = sel.value;
      const pedidoId = sel.dataset.id;

      if (repId) {
        const ocupado = pedidos.some(
          (ped) =>
            ped.id !== pedidoId &&
            ped.repartidor_id === repId &&
            estadosActivos.includes(ped.estado.codigo)
        );
        if (ocupado) {
          mostrarAlerta("Este repartidor ya está ocupado con otro pedido activo.", "error");
          renderPedidos();
          return;
        }
      }

      const repObj = repartidores.find((r) => r.uid === repId);
      try {
        await asignarRepartidor(pedidoId, repId, repObj ? repObj.nombre : "");
        mostrarAlerta("Repartidor actualizado correctamente.", "success");
        await cargarTodo();
      } catch (err) {
        mostrarAlerta(err.message, "error");
      }
    });
  });

  tbody.querySelectorAll(".btn-estado").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const nuevoEstado = btn.dataset.estado;
      btn.disabled = true;
      try {
        await cambiarEstadoPedido(btn.dataset.id, nuevoEstado, adminActual);
        mostrarAlerta("Estado del pedido actualizado.", "success");
        await cargarTodo();
      } catch (err) {
        mostrarAlerta(err.message, "error");
        btn.disabled = false;
      }
    });
  });
}

document.getElementById("filtroEstadoPedido").addEventListener("change", renderPedidos);

// ===================== TAB 2: PRODUCTOS =====================

function llenarSelectCategorias() {
  const select = document.getElementById("prodCategoria");
  if (categorias.length === 0) {
    select.innerHTML = `<option value="General">General</option>`;
  } else {
    select.innerHTML = categorias.map((c) => `<option value="${c.nombre}">${c.nombre}</option>`).join("");
  }
}

function renderProductos() {
  llenarSelectCategorias();
  const tbody = document.getElementById("tbodyProductos");

  if (productos.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">No hay productos. Usa "+ Nuevo producto" o "⚡ Cargar datos iniciales".</td></tr>`;
    return;
  }

  tbody.innerHTML = productos
    .map((p) => {
      const bajo = Number(p.stock_actual) <= Number(p.stock_minimo || 5);
      return `
        <tr>
          <td>
            <div style="display:flex; align-items:center; gap:0.65rem;">
              ${
                p.imagen_url
                  ? `<img src="${p.imagen_url}" alt="${p.nombre}" style="width:44px; height:44px; object-fit:cover; border-radius:8px;" />`
                  : `<div style="width:44px; height:44px; border-radius:8px; background:#f1f5f9; display:flex; align-items:center; justify-content:center;">🐾</div>`
              }
              <div>
                <strong>${p.nombre}</strong>
                <div style="font-size:0.8rem; color:var(--muted);">${(p.descripcion || "").slice(0, 50)}</div>
              </div>
            </div>
          </td>
          <td>${p.categoria || "General"}<div style="font-size:0.8rem; color:var(--muted);">${p.especie || "Perros"}</div></td>
          <td><strong>${formatearMoneda(p.precio)}</strong></td>
          <td>
            <span class="badge" style="background:${bajo ? "var(--danger)" : "var(--success)"};">
              ${p.stock_actual} u.
            </span>
          </td>
          <td>${p.activo !== false ? "Activo" : "Oculto"}</td>
          <td>
            <button class="btn btn-outline btn-sm btn-editar-prod" data-id="${p.id}">Editar</button>
            <button class="btn btn-secondary btn-sm btn-stock-prod" data-id="${p.id}">Stock</button>
            <button class="btn btn-danger btn-sm btn-borrar-prod" data-id="${p.id}">✕</button>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-editar-prod").forEach((btn) => {
    btn.addEventListener("click", () => abrirModalProducto(btn.dataset.id));
  });

  tbody.querySelectorAll(".btn-stock-prod").forEach((btn) => {
    btn.addEventListener("click", () => {
      const prod = productos.find((p) => p.id === btn.dataset.id);
      if (!prod) return;
      document.getElementById("stockProdId").value = prod.id;
      document.getElementById("stockProdNombre").textContent = `${prod.nombre} (Stock actual: ${prod.stock_actual})`;
      document.getElementById("stockNuevoValor").value = prod.stock_actual;
      document.getElementById("stockMotivo").value = "";
      document.getElementById("modalStock").classList.add("open");
    });
  });

  tbody.querySelectorAll(".btn-borrar-prod").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("¿Eliminar este producto permanentemente?")) return;
      await eliminarProducto(btn.dataset.id);
      mostrarAlerta("Producto eliminado.", "info");
      await cargarTodo();
    });
  });
}

function abrirModalProducto(id = null) {
  llenarSelectCategorias();
  document.getElementById("formProducto").reset();
  document.getElementById("prodId").value = id || "";
  document.getElementById("prodImagenActual").value = "";

  if (id) {
    const prod = productos.find((p) => p.id === id);
    if (!prod) return;
    document.getElementById("tituloModalProducto").textContent = "Editar producto";
    document.getElementById("prodNombre").value = prod.nombre || "";
    document.getElementById("prodDescripcion").value = prod.descripcion || "";
    document.getElementById("prodCategoria").value = prod.categoria || "General";
    document.getElementById("prodEspecie").value = prod.especie || "Perros";
    document.getElementById("prodPrecio").value = prod.precio;
    document.getElementById("prodStock").value = prod.stock_actual;
    document.getElementById("prodStockMin").value = prod.stock_minimo || 5;
    document.getElementById("prodImagenActual").value = prod.imagen_url || "";
  } else {
    document.getElementById("tituloModalProducto").textContent = "Nuevo producto";
  }

  document.getElementById("modalProducto").classList.add("open");
}

document.getElementById("btnNuevoProducto").addEventListener("click", () => abrirModalProducto());

document.getElementById("formProducto").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btnGuardarProducto");
  btn.disabled = true;
  btn.textContent = "Guardando...";

  try {
    let imagenUrl = document.getElementById("prodImagenActual").value;
    const file = document.getElementById("prodImagenFile").files[0];

    if (file) {
      btn.textContent = "Subiendo foto a Cloudinary...";
      imagenUrl = await subirImagenCloudinary(file, "huellas_productos");
    }

    const id = document.getElementById("prodId").value || null;
    await guardarProducto(
      {
        nombre: document.getElementById("prodNombre").value,
        descripcion: document.getElementById("prodDescripcion").value,
        categoria: document.getElementById("prodCategoria").value,
        especie: document.getElementById("prodEspecie").value,
        precio: document.getElementById("prodPrecio").value,
        stock_actual: document.getElementById("prodStock").value,
        stock_minimo: document.getElementById("prodStockMin").value,
        imagen_url: imagenUrl,
        activo: true
      },
      id
    );

    document.getElementById("modalProducto").classList.remove("open");
    mostrarAlerta(id ? "Producto actualizado." : "Producto creado correctamente.", "success");
    await cargarTodo();
  } catch (err) {
    mostrarAlerta(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Guardar producto";
  }
});

document.getElementById("formStock").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btnGuardarStock");
  btn.disabled = true;
  try {
    await ajustarStockManual(
      document.getElementById("stockProdId").value,
      document.getElementById("stockNuevoValor").value,
      document.getElementById("stockMotivo").value,
      adminActual
    );
    document.getElementById("modalStock").classList.remove("open");
    mostrarAlerta("Stock ajustado y registrado en auditoría.", "success");
    await cargarTodo();
  } catch (err) {
    mostrarAlerta(err.message, "error");
  } finally {
    btn.disabled = false;
  }
});

// ===================== TAB 3: CATEGORÍAS Y ZONAS =====================

function renderCategoriasYZonas() {
  const divCats = document.getElementById("listaCategorias");
  divCats.innerHTML =
    categorias.length === 0
      ? `<p class="empty-state">Sin categorías todavía.</p>`
      : categorias
          .map(
            (c) => `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:0.55rem 0; border-bottom:1px solid var(--border);">
            <strong>${c.nombre}</strong>
            <button class="btn btn-danger btn-sm btn-del-cat" data-id="${c.id}">✕</button>
          </div>
        `
          )
          .join("");

  divCats.querySelectorAll(".btn-del-cat").forEach((b) => {
    b.addEventListener("click", async () => {
      await eliminarCategoria(b.dataset.id);
      mostrarAlerta("Categoría eliminada.", "info");
      await cargarTodo();
    });
  });

  const divZonas = document.getElementById("listaZonas");
  divZonas.innerHTML =
    zonas.length === 0
      ? `<p class="empty-state">Sin zonas de entrega.</p>`
      : zonas
          .map(
            (z) => `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:0.55rem 0; border-bottom:1px solid var(--border);">
            <div>
              <strong>${z.nombre}</strong>
              <div style="font-size:0.82rem; color:var(--muted);">${formatearMoneda(z.costo_envio)} · ${z.tiempo_estimado || "30-45 min"}</div>
            </div>
            <button class="btn btn-danger btn-sm btn-del-zona" data-id="${z.id}">✕</button>
          </div>
        `
          )
          .join("");

  divZonas.querySelectorAll(".btn-del-zona").forEach((b) => {
    b.addEventListener("click", async () => {
      await eliminarZona(b.dataset.id);
      mostrarAlerta("Zona eliminada.", "info");
      await cargarTodo();
    });
  });
}

document.getElementById("formCategoria").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = document.getElementById("nombreCategoria");
  await guardarCategoria(input.value);
  input.value = "";
  mostrarAlerta("Categoría agregada.", "success");
  await cargarTodo();
});

document.getElementById("formZona").addEventListener("submit", async (e) => {
  e.preventDefault();
  await guardarZona({
    nombre: document.getElementById("nombreZona").value,
    costo_envio: document.getElementById("costoZona").value,
    tiempo_estimado: document.getElementById("tiempoZona").value
  });
  document.getElementById("formZona").reset();
  mostrarAlerta("Zona de entrega agregada.", "success");
  await cargarTodo();
});

// ===================== TAB 4: USUARIOS =====================

function renderUsuarios() {
  const tbody = document.getElementById("tbodyUsuarios");
  tbody.innerHTML = usuarios
    .map((u) => {
      const activo = u.activo !== false;
      const colorRol =
        u.rol === "administrador" ? "#ea580c" : u.rol === "repartidor" ? "#0f766e" : "#475569";
      return `
        <tr>
          <td><strong>${u.nombre || "Sin nombre"}</strong>${u.vehiculo ? `<div style="font-size:0.8rem; color:var(--muted);">Vehículo: ${u.vehiculo}</div>` : ""}</td>
          <td>${u.correo || ""}</td>
          <td>${u.telefono || "-"}</td>
          <td><span class="badge" style="background:${colorRol};">${u.rol}</span></td>
          <td>${activo ? "Activo" : "Inactivo"}</td>
          <td>
            ${
              u.uid !== adminActual.uid
                ? `<button class="btn btn-outline btn-sm btn-toggle-usr" data-uid="${u.uid}" data-activo="${activo}">
                    ${activo ? "Desactivar" : "Activar"}
                  </button>`
                : `<span style="font-size:0.8rem; color:var(--muted);">Tu cuenta</span>`
            }
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-toggle-usr").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const nuevoEstado = btn.dataset.activo !== "true";
      await actualizarUsuario(btn.dataset.uid, { activo: nuevoEstado });
      mostrarAlerta("Estado de usuario actualizado.", "success");
      await cargarTodo();
    });
  });
}

document.getElementById("btnNuevoUsuario").addEventListener("click", () => {
  document.getElementById("formUsuario").reset();
  document.getElementById("modalUsuario").classList.add("open");
});

document.getElementById("formUsuario").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btnGuardarUsuario");
  btn.disabled = true;
  btn.textContent = "Creando...";
  try {
    await crearUsuarioDesdeAdmin({
      nombre: document.getElementById("usrNombre").value,
      correo: document.getElementById("usrCorreo").value,
      password: document.getElementById("usrPassword").value,
      telefono: document.getElementById("usrTelefono").value,
      rol: document.getElementById("usrRol").value,
      vehiculo: document.getElementById("usrVehiculo").value
    });
    document.getElementById("modalUsuario").classList.remove("open");
    mostrarAlerta("Cuenta creada correctamente sin cerrar tu sesión.", "success");
    await cargarTodo();
  } catch (err) {
    mostrarAlerta(traducirErrorAuth(err), "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Crear cuenta";
  }
});

// ===================== TAB 5: AUDITORÍA DE STOCK =====================

function renderMovimientos() {
  const tbody = document.getElementById("tbodyMovimientos");
  if (movimientos.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Aún no hay movimientos registrados.</td></tr>`;
    return;
  }

  tbody.innerHTML = movimientos
    .map(
      (m) => `
      <tr>
        <td style="font-size:0.84rem;">${formatearFecha(m.fecha)}</td>
        <td><strong>${m.producto_nombre || m.producto_id}</strong></td>
        <td><span class="badge badge-soft">${m.tipo}</span></td>
        <td>${m.stock_anterior} → <strong>${m.stock_nuevo}</strong></td>
        <td>${m.motivo || "-"}</td>
        <td>${m.usuario_nombre || "-"}</td>
      </tr>
    `
    )
    .join("");
}

// ===================== CARGAR DATOS INICIALES (DEMO) =====================

document.getElementById("btnCargarDemo").addEventListener("click", async () => {
  if (!confirm("¿Cargar categorías, zonas de entrega y productos de ejemplo?")) return;
  const btn = document.getElementById("btnCargarDemo");
  btn.disabled = true;
  btn.textContent = "Cargando...";

  try {
    if (categorias.length === 0) {
      for (const c of ["Alimentos", "Snacks", "Higiene", "Accesorios"]) {
        await guardarCategoria(c);
      }
    }
    if (zonas.length === 0) {
      const zonasDemo = [
        { nombre: "Retiro en tienda", costo_envio: 0.0, tiempo_estimado: "10-15 min" },
        { nombre: "Centro", costo_envio: 1.5, tiempo_estimado: "20-30 min" },
        { nombre: "Tarqui / Los Esteros", costo_envio: 2.0, tiempo_estimado: "25-40 min" },
        { nombre: "Barbasquillo / Umiña", costo_envio: 2.5, tiempo_estimado: "30-45 min" },
        { nombre: "Manta 2000 / El Palmar", costo_envio: 3.0, tiempo_estimado: "35-50 min" }
      ];
      for (const z of zonasDemo) {
        await guardarZona(z);
      }
    }
    if (productos.length === 0) {
      const prodsDemo = [
        {
          nombre: "Croquetas ProCan Adulto 4kg",
          descripcion: "Alimento balanceado con proteína de pollo y omega 3 para perros adultos.",
          categoria: "Alimentos",
          especie: "Perros",
          precio: 14.5,
          stock_actual: 20,
          stock_minimo: 5
        },
        {
          nombre: "Arena Sanitaria Gatos 5kg",
          descripcion: "Arena aglomerante con control de olores y aroma a lavanda.",
          categoria: "Higiene",
          especie: "Gatos",
          precio: 8.75,
          stock_actual: 15,
          stock_minimo: 4
        },
        {
          nombre: "Snacks Dentales x7 unidades",
          descripcion: "Premios masticables que ayudan a reducir el sarro y refrescar el aliento.",
          categoria: "Snacks",
          especie: "Perros",
          precio: 4.25,
          stock_actual: 30,
          stock_minimo: 6
        },
        {
          nombre: "Collar Reflectivo Ajustable",
          descripcion: "Collar de nylon resistente con broche de seguridad y banda nocturna.",
          categoria: "Accesorios",
          especie: "Ambos",
          precio: 6.5,
          stock_actual: 12,
          stock_minimo: 3
        }
      ];
      for (const p of prodsDemo) {
        await guardarProducto(p);
      }
    }

    mostrarAlerta("¡Datos iniciales cargados! Ya tienes categorías, zonas y productos listos.", "success");
    await cargarTodo();
  } catch (err) {
    mostrarAlerta(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "⚡ Cargar datos iniciales";
  }
});

document.getElementById("btnSalir").addEventListener("click", cerrarSesion);
document.getElementById("btnRecargarTodo").addEventListener("click", cargarTodo);

protegerRuta(["administrador"]).then((u) => {
  if (!u) return;
  adminActual = u;
  document.getElementById("nombreAdmin").textContent = u.nombre;
  cargarTodo();
});