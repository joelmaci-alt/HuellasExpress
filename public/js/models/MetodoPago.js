class EstrategiaPago {
  constructor(codigo, nombre) {
    this.codigo = codigo;
    this.nombre = nombre;
  }

  requiereComprobante() {
    return false;
  }

  validar() {
    throw new Error("El método validar() debe implementarse en la estrategia concreta.");
  }

  obtenerInstrucciones() {
    return "";
  }
}

export class PagoEfectivo extends EstrategiaPago {
  constructor() {
    super("efectivo", "Efectivo contra entrega");
  }

  requiereComprobante() {
    return false;
  }

  validar({ total, montoConElQuePaga = null }) {
    if (montoConElQuePaga !== null && Number(montoConElQuePaga) < Number(total)) {
      return { valido: false, mensaje: "El monto en efectivo no puede ser menor al total del pedido." };
    }
    return { valido: true, mensaje: "Pago en efectivo validado." };
  }

  obtenerInstrucciones() {
    return "Pagarás directamente al repartidor al recibir el pedido en tu domicilio.";
  }
}

export class PagoTransferencia extends EstrategiaPago {
  constructor() {
    super("transferencia", "Transferencia bancaria");
  }

  requiereComprobante() {
    return true;
  }

  validar({ comprobanteUrl }) {
    if (!comprobanteUrl || !comprobanteUrl.startsWith("http")) {
      return { valido: false, mensaje: "Debes subir la foto del comprobante de transferencia." };
    }
    return { valido: true, mensaje: "Comprobante de transferencia adjuntado correctamente." };
  }

  obtenerInstrucciones() {
    return "Transfiere a Banco Pichincha CTA Ahorros #2209481034 (Huellas Express) y sube la captura del comprobante.";
  }
}

export class EstrategiaPagoFactory {
  static crear(tipo) {
    switch (tipo) {
      case "transferencia":
        return new PagoTransferencia();
      case "efectivo":
      default:
        return new PagoEfectivo();
    }
  }
}