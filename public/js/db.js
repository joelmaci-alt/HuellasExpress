import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

import { db, CLOUDINARY_CONFIG } from "./firebase-config.js";
import { Pedido } from "./models/Pedido.js";

// ===================== CLOUDINARY =====================

export async function subirImagenCloudinary(archivo, carpeta = "huellas_express") {
  if (!archivo) throw new Error("No se seleccionó ningún archivo.");

  const formData = new FormData();
  formData.append("file", archivo);
  formData.append("upload_preset", CLOUDINARY_CONFIG.uploadPreset);
  formData.append("folder", carpeta);

  const respuesta = await fetch(CLOUDINARY_CONFIG.uploadUrl, {
    method: "POST",
    body: formData
  });

  const data = await respuesta.json();
  if (!respuesta.ok || !data.secure_url) {
    throw new Error(data.error?.message || "No se pudo subir la imagen a Cloudinary.");
  }

  return data.secure_url;
}

// ===================== PRODUCTOS =====================

export async function obtenerProductos(soloActivos = false) {
  const snap = await getDocs(collection(db, "productos"));
  let lista = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  if (soloActivos) {
    lista = lista.filter((p) => p.activo !== false);
  }
  return lista.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
}

export async function guardarProducto(datos, id = null) {
  const payload = {
    nombre: datos.nombre.trim(),
    descripcion: (datos.descripcion || "").trim(),
    categoria: datos.categoria || "Alimentos",
    especie: datos.especie || "Perros",
    precio: Number(datos.precio),
    stock_actual: Number(datos.stock_actual),
    stock_minimo: Number(datos.stock_minimo || 5),
    imagen_url: datos.imagen_url || "",
    activo: datos.activo !== false,
    actualizado_en: serverTimestamp()
  };

  if (id) {
    await updateDoc(doc(db, "productos", id), payload);
    return id;
  } else {
    const ref = await addDoc(collection(db, "productos"), {
      ...payload,
      creado_en: serverTimestamp()
    });
    return ref.id;
  }
}

export async function eliminarProducto(id) {
  await deleteDoc(doc(db, "productos", id));
}

export async function ajustarStockManual(productoId, nuevoStock, motivo, usuario) {
  const prodRef = doc(db, "productos", productoId);
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(prodRef);
    if (!snap.exists()) throw new Error("El producto no existe.");

    const actual = Number(snap.data().stock_actual || 0);
    const finalStock = Number(nuevoStock);
    if (finalStock < 0) throw new Error("El stock no puede ser negativo.");

    transaction.update(prodRef, { stock_actual: finalStock });

    const movRef = doc(collection(db, "movimientos_stock"));
    transaction.set(movRef, {
      producto_id: productoId,
      producto_nombre: snap.data().nombre,
      tipo: finalStock >= actual ? "entrada" : "ajuste_salida",
      cantidad: Math.abs(finalStock - actual),
      stock_anterior: actual,
      stock_nuevo: finalStock,
      motivo: motivo || "Ajuste manual de inventario",
      usuario_id: usuario.uid,
      usuario_nombre: usuario.nombre,
      fecha: serverTimestamp()
    });
  });
}

// ===================== CATEGORÍAS Y ZONAS =====================

export async function obtenerCategorias() {
  const snap = await getDocs(collection(db, "categorias"));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
}

export async function guardarCategoria(nombre, descripcion = "", id = null) {
  const payload = { nombre: nombre.trim(), descripcion: descripcion.trim() };
  if (id) {
    await updateDoc(doc(db, "categorias", id), payload);
    return id;
  }
  const ref = await addDoc(collection(db, "categorias"), payload);
  return ref.id;
}

export async function eliminarCategoria(id) {
  await deleteDoc(doc(db, "categorias", id));
}

export async function obtenerZonas() {
  const snap = await getDocs(collection(db, "zonas_entrega"));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
}

export async function guardarZona({ nombre, costo_envio, tiempo_estimado = "30-45 min", activa = true }, id = null) {
  const payload = {
    nombre: nombre.trim(),
    costo_envio: Number(costo_envio),
    tiempo_estimado: tiempo_estimado.trim(),
    activa
  };
  if (id) {
    await updateDoc(doc(db, "zonas_entrega", id), payload);
    return id;
  }
  const ref = await addDoc(collection(db, "zonas_entrega"), payload);
  return ref.id;
}

export async function eliminarZona(id) {
  await deleteDoc(doc(db, "zonas_entrega", id));
}

// ===================== PEDIDOS (TRANSACCIÓN + STATE + STRATEGY) =====================

export async function crearPedido(datosPedido, datosExtraPago = {}) {
  if (!datosPedido.items || datosPedido.items.length === 0) {
    throw new Error("El carrito está vacío.");
  }

  const pedido = new Pedido(datosPedido);
  const validacion = pedido.validarPago(datosExtraPago);
  if (!validacion.valido) {
    throw new Error(validacion.mensaje);
  }

  const nuevoPedidoRef = doc(collection(db, "pedidos"));

  await runTransaction(db, async (transaction) => {
    // 1. Leer y validar stock de todos los productos
    const lecturas = [];
    for (const item of pedido.items) {
      const prodRef = doc(db, "productos", item.producto_id);
      const prodSnap = await transaction.get(prodRef);

      if (!prodSnap.exists()) {
        throw new Error(`El producto "${item.nombre}" ya no está disponible.`);
      }

      const stockActual = Number(prodSnap.data().stock_actual || 0);
      const cantidadSolicitada = Number(item.cantidad);

      if (stockActual < cantidadSolicitada) {
        throw new Error(`Stock insuficiente para "${item.nombre}" (disponible: ${stockActual}).`);
      }

      lecturas.push({ prodRef, prodSnap, item, stockActual, cantidadSolicitada });
    }

    // 2. Descontar solo stock_actual (compatible con firestore.rules para clientes)
    for (const { prodRef, item, stockActual, cantidadSolicitada } of lecturas) {
      const stockNuevo = stockActual - cantidadSolicitada;
      transaction.update(prodRef, { stock_actual: stockNuevo });

      const movRef = doc(collection(db, "movimientos_stock"));
      transaction.set(movRef, {
        producto_id: item.producto_id,
        producto_nombre: item.nombre,
        tipo: "venta",
        cantidad: cantidadSolicitada,
        stock_anterior: stockActual,
        stock_nuevo: stockNuevo,
        motivo: `Pedido #${nuevoPedidoRef.id.slice(0, 6).toUpperCase()}`,
        usuario_id: pedido.cliente_id,
        usuario_nombre: pedido.cliente_nombre,
        fecha: serverTimestamp()
      });
    }

    // 3. Crear documento del pedido
    transaction.set(nuevoPedidoRef, {
      ...pedido.toFirestore(),
      creado_en: serverTimestamp(),
      actualizado_en: serverTimestamp()
    });
  });

  return nuevoPedidoRef.id;
}

export async function obtenerPedidos({ clienteId = null, repartidorId = null } = {}) {
  const ref = collection(db, "pedidos");
  let q = ref;

  if (clienteId) {
    q = query(ref, where("cliente_id", "==", clienteId));
  } else if (repartidorId) {
    q = query(ref, where("repartidor_id", "==", repartidorId));
  }

  const snap = await getDocs(q);
  const pedidos = snap.docs.map((d) => new Pedido({ id: d.id, ...d.data() }));

  // Ordenar por fecha más reciente en JS para evitar requerir índices compuestos en Firestore
  return pedidos.sort((a, b) => {
    const fechaA = a.creado_en?.toMillis ? a.creado_en.toMillis() : 0;
    const fechaB = b.creado_en?.toMillis ? b.creado_en.toMillis() : 0;
    return fechaB - fechaA;
  });
}

export async function cambiarEstadoPedido(pedidoId, nuevoEstadoCodigo, usuario) {
  const pedidoRef = doc(db, "pedidos", pedidoId);

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(pedidoRef);
    if (!snap.exists()) throw new Error("El pedido no existe.");

    const pedido = new Pedido({ id: snap.id, ...snap.data() });
    // Valida la transición usando el Patrón State
    const estadoNuevo = pedido.cambiarEstado(nuevoEstadoCodigo, usuario.rol);

    // Si se cancela, devolver el stock a los productos
    if (estadoNuevo.codigo === "cancelado") {
      const lecturas = [];
      for (const item of pedido.items) {
        const prodRef = doc(db, "productos", item.producto_id);
        const prodSnap = await transaction.get(prodRef);
        if (prodSnap.exists()) {
          lecturas.push({ prodRef, prodSnap, item });
        }
      }

      for (const { prodRef, prodSnap, item } of lecturas) {
        const stockActual = Number(prodSnap.data().stock_actual || 0);
        const stockNuevo = stockActual + Number(item.cantidad);
        transaction.update(prodRef, { stock_actual: stockNuevo });

        const movRef = doc(collection(db, "movimientos_stock"));
        transaction.set(movRef, {
          producto_id: item.producto_id,
          producto_nombre: item.nombre,
          tipo: "devolucion_cancelacion",
          cantidad: Number(item.cantidad),
          stock_anterior: stockActual,
          stock_nuevo: stockNuevo,
          motivo: `Cancelación pedido #${pedidoId.slice(0, 6).toUpperCase()}`,
          usuario_id: usuario.uid,
          usuario_nombre: usuario.nombre,
          fecha: serverTimestamp()
        });
      }
    }

    transaction.update(pedidoRef, {
      estado: estadoNuevo.codigo,
      actualizado_en: serverTimestamp()
    });
  });
}

export async function asignarRepartidor(pedidoId, repartidorId, repartidorNombre) {
  await updateDoc(doc(db, "pedidos", pedidoId), {
    repartidor_id: repartidorId || null,
    repartidor_nombre: repartidorNombre || "",
    actualizado_en: serverTimestamp()
  });
}

// ===================== USUARIOS Y MOVIMIENTOS =====================

export async function obtenerUsuarios(rolFiltro = null) {
  const ref = collection(db, "usuarios");
  const q = rolFiltro ? query(ref, where("rol", "==", rolFiltro)) : ref;
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ uid: d.id, ...d.data() }))
    .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
}

export async function actualizarUsuario(uid, datos) {
  await updateDoc(doc(db, "usuarios", uid), datos);
}

export async function obtenerMovimientosStock() {
  const snap = await getDocs(collection(db, "movimientos_stock"));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => {
      const fa = a.fecha?.toMillis ? a.fecha.toMillis() : 0;
      const fb = b.fecha?.toMillis ? b.fecha.toMillis() : 0;
      return fb - fa;
    });
}

// ===================== UTILIDADES =====================

export function formatearMoneda(valor) {
  return `$${Number(valor || 0).toFixed(2)}`;
}

export function formatearFecha(timestamp) {
  if (!timestamp) return "Reciente";
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  return date.toLocaleString("es-EC", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}