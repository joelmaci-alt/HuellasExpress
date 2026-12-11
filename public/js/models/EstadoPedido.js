class EstadoPedido {
  constructor(codigo, etiqueta, color) {
    this.codigo = codigo;
    this.etiqueta = etiqueta;
    this.color = color;
  }

  transicionesPermitidas(rol) {
    return [];
  }

  puedeTransicionarA(nuevoEstado, rol) {
    return this.transicionesPermitidas(rol).includes(nuevoEstado);
  }
}

class EstadoPendiente extends EstadoPedido {
  constructor() {
    super("pendiente", "Pendiente de confirmación", "#f59e0b");
  }

  transicionesPermitidas(rol) {
    if (rol === "administrador") return ["en_preparacion", "cancelado"];
    if (rol === "cliente") return ["cancelado"];
    return [];
  }
}

class EstadoEnPreparacion extends EstadoPedido {
  constructor() {
    super("en_preparacion", "En preparación", "#3b82f6");
  }

  transicionesPermitidas(rol) {
    if (rol === "administrador") return ["en_camino", "cancelado"];
    if (rol === "repartidor") return ["en_camino"];
    return [];
  }
}

class EstadoEnCamino extends EstadoPedido {
  constructor() {
    super("en_camino", "En camino", "#8b5cf6");
  }

  transicionesPermitidas(rol) {
    if (rol === "repartidor") return ["entregado"];
    if (rol === "administrador") return ["entregado", "cancelado"];
    return [];
  }
}

class EstadoEntregado extends EstadoPedido {
  constructor() {
    super("entregado", "Entregado", "#10b981");
  }

  transicionesPermitidas() {
    return []; // Estado final
  }
}

class EstadoCancelado extends EstadoPedido {
  constructor() {
    super("cancelado", "Cancelado", "#ef4444");
  }

  transicionesPermitidas() {
    return []; // Estado final
  }
}

export class EstadoPedidoFactory {
  static crear(codigo) {
    switch (codigo) {
      case "pendiente":
        return new EstadoPendiente();
      case "en_preparacion":
        return new EstadoEnPreparacion();
      case "en_camino":
        return new EstadoEnCamino();
      case "entregado":
        return new EstadoEntregado();
      case "cancelado":
        return new EstadoCancelado();
      default:
        throw new Error(`Estado de pedido no reconocido: ${codigo}`);
    }
  }
}