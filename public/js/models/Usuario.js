export class Usuario {
  #uid;
  #correo;
  #rol;

  constructor({ uid, nombre, correo, telefono = "", direccion = "", rol, activo = true }) {
    if (new.target === Usuario) {
      throw new Error("Usuario es una clase base abstracta; usa Cliente, Administrador o Repartidor.");
    }
    this.#uid = uid;
    this.#correo = correo;
    this.#rol = rol;
    this.nombre = nombre;
    this.telefono = telefono;
    this.direccion = direccion;
    this.activo = activo;
  }

  get uid() { return this.#uid; }
  get correo() { return this.#correo; }
  get rol() { return this.#rol; }

  // Métodos polimórficos (sobrescritos por cada subclase)
  obtenerPermisos() {
    throw new Error("Debe implementarse en la subclase.");
  }

  obtenerRutaInicio() {
    throw new Error("Debe implementarse en la subclase.");
  }

  puedeAcceder(permiso) {
    return this.obtenerPermisos().includes(permiso);
  }

  toFirestore() {
    return {
      nombre: this.nombre,
      correo: this.#correo,
      telefono: this.telefono,
      direccion: this.direccion,
      rol: this.#rol,
      activo: this.activo
    };
  }
}

export class Cliente extends Usuario {
  constructor(datos) {
    super({ ...datos, rol: "cliente" });
  }

  obtenerPermisos() {
    return ["ver_catalogo", "crear_pedido", "ver_mis_pedidos", "cancelar_propio_pendiente"];
  }

  obtenerRutaInicio() {
    return "/catalogo.html";
  }
}

export class Administrador extends Usuario {
  constructor(datos) {
    super({ ...datos, rol: "administrador" });
  }

  obtenerPermisos() {
    return [
      "gestionar_productos",
      "gestionar_categorias",
      "gestionar_zonas",
      "gestionar_pedidos",
      "asignar_repartidor",
      "gestionar_usuarios",
      "ver_movimientos_stock"
    ];
  }

  obtenerRutaInicio() {
    return "/admin/dashboard.html";
  }
}

export class Repartidor extends Usuario {
  constructor(datos) {
    super({ ...datos, rol: "repartidor" });
    this.vehiculo = datos.vehiculo || "Moto";
  }

  obtenerPermisos() {
    return ["ver_entregas_asignadas", "actualizar_estado_entrega"];
  }

  obtenerRutaInicio() {
    return "/repartidor/entregas.html";
  }

  toFirestore() {
    return {
      ...super.toFirestore(),
      vehiculo: this.vehiculo
    };
  }
}

export class UsuarioFactory {
  static crear(datos) {
    switch (datos.rol) {
      case "administrador":
        return new Administrador(datos);
      case "repartidor":
        return new Repartidor(datos);
      case "cliente":
      default:
        return new Cliente(datos);
    }
  }
}