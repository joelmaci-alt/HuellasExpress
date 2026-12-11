import { EstadoPedidoFactory } from "./EstadoPedido.js";
import { EstrategiaPagoFactory } from "./MetodoPago.js";

export class Pedido {
  #estado;
  #estrategiaPago;

  constructor({
    id = null,
    cliente_id,
    cliente_nombre = "",
    repartidor_id = null,
    repartidor_nombre = "",
    items = [],
    zona_entrega = "",
    costo_envio = 0,
    direccion_entrega = "",
    referencia = "",
    metodo_pago = "efectivo",
    comprobante_url = null,
    estado = "pendiente",
    creado_en = null
  }) {
    this.id = id;
    this.cliente_id = cliente_id;
    this.cliente_nombre = cliente_nombre;
    this.repartidor_id = repartidor_id;
    this.repartidor_nombre = repartidor_nombre;
    this.items = items;
    this.zona_entrega = zona_entrega;
    this.costo_envio = Number(costo_envio) || 0;
    this.direccion_entrega = direccion_entrega;
    this.referencia = referencia;
    this.comprobante_url = comprobante_url;
    this.creado_en = creado_en;

    this.#estado = EstadoPedidoFactory.crear(estado);
    this.#estrategiaPago = EstrategiaPagoFactory.crear(metodo_pago);
  }

  get estado() { return this.#estado; }
  get estrategiaPago() { return this.#estrategiaPago; }

  calcularSubtotal() {
    return Number(
      this.items.reduce((acc, item) => acc + Number(item.precio) * Number(item.cantidad), 0).toFixed(2)
    );
  }

  calcularTotal() {
    return Number((this.calcularSubtotal() + this.costo_envio).toFixed(2));
  }

  validarPago(datosExtra = {}) {
    return this.#estrategiaPago.validar({
      total: this.calcularTotal(),
      comprobanteUrl: this.comprobante_url,
      ...datosExtra
    });
  }

  cambiarEstado(nuevoEstadoCodigo, rolUsuario) {
    if (!this.#estado.puedeTransicionarA(nuevoEstadoCodigo, rolUsuario)) {
      throw new Error(
        `Transición no permitida: un ${rolUsuario} no puede pasar de "${this.#estado.etiqueta}" a "${nuevoEstadoCodigo}".`
      );
    }
    this.#estado = EstadoPedidoFactory.crear(nuevoEstadoCodigo);
    return this.#estado;
  }

  toFirestore() {
    return {
      cliente_id: this.cliente_id,
      cliente_nombre: this.cliente_nombre,
      repartidor_id: this.repartidor_id,
      repartidor_nombre: this.repartidor_nombre,
      items: this.items,
      zona_entrega: this.zona_entrega,
      subtotal: this.calcularSubtotal(),
      costo_envio: this.costo_envio,
      total: this.calcularTotal(),
      direccion_entrega: this.direccion_entrega,
      referencia: this.referencia,
      metodo_pago: this.#estrategiaPago.codigo,
      comprobante_url: this.comprobante_url,
      estado: this.#estado.codigo
    };
  }
}