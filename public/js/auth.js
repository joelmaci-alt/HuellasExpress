import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

import { app, auth, db } from "./firebase-config.js";
import { UsuarioFactory } from "./models/Usuario.js";

export async function registrarCliente({ nombre, correo, password, telefono = "", direccion = "" }) {
  const cred = await createUserWithEmailAndPassword(auth, correo.trim(), password);
  const uid = cred.user.uid;

  const cliente = UsuarioFactory.crear({
    uid,
    nombre: nombre.trim(),
    correo: correo.trim(),
    telefono: telefono.trim(),
    direccion: direccion.trim(),
    rol: "cliente",
    activo: true
  });

  await setDoc(doc(db, "usuarios", uid), {
    ...cliente.toFirestore(),
    creado_en: serverTimestamp()
  });

  return cliente;
}

export async function iniciarSesion(correo, password) {
  const cred = await signInWithEmailAndPassword(auth, correo.trim(), password);
  const perfilSnap = await getDoc(doc(db, "usuarios", cred.user.uid));

  if (!perfilSnap.exists()) {
    await signOut(auth);
    throw new Error("Tu cuenta no tiene un perfil registrado en el sistema.");
  }

  const datos = perfilSnap.data();
  if (datos.activo === false) {
    await signOut(auth);
    throw new Error("Tu cuenta está desactivada. Contacta al administrador.");
  }

  return UsuarioFactory.crear({ uid: cred.user.uid, ...datos });
}

export async function cerrarSesion() {
  await signOut(auth);
  window.location.href = "/login.html";
}

export function obtenerUsuarioActual() {
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      unsubscribe();
      if (!user) {
        resolve(null);
        return;
      }
      try {
        const snap = await getDoc(doc(db, "usuarios", user.uid));
        if (!snap.exists() || snap.data().activo === false) {
          resolve(null);
          return;
        }
        resolve(UsuarioFactory.crear({ uid: user.uid, ...snap.data() }));
      } catch (err) {
        console.error("Error cargando perfil:", err);
        resolve(null);
      }
    });
  });
}

// Guard polimórfico: redirige automáticamente según el rol del usuario
export async function protegerRuta(rolesPermitidos = []) {
  const usuario = await obtenerUsuarioActual();

  if (!usuario) {
    window.location.href = "/login.html";
    return null;
  }

  if (rolesPermitidos.length > 0 && !rolesPermitidos.includes(usuario.rol)) {
    window.location.href = usuario.obtenerRutaInicio();
    return null;
  }

  return usuario;
}

// Permite al administrador crear repartidores u otros admins sin cerrar su propia sesión
export async function crearUsuarioDesdeAdmin({ nombre, correo, password, telefono = "", direccion = "", rol = "repartidor", vehiculo = "Moto" }) {
  const secondaryApp = initializeApp(app.options, `Secondary-${Date.now()}`);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, correo.trim(), password);
    const nuevoUsuario = UsuarioFactory.crear({
      uid: cred.user.uid,
      nombre: nombre.trim(),
      correo: correo.trim(),
      telefono: telefono.trim(),
      direccion: direccion.trim(),
      rol,
      vehiculo,
      activo: true
    });

    await setDoc(doc(db, "usuarios", cred.user.uid), {
      ...nuevoUsuario.toFirestore(),
      creado_en: serverTimestamp()
    });

    await signOut(secondaryAuth);
    return nuevoUsuario;
  } finally {
    await deleteApp(secondaryApp);
  }
}

export function traducirErrorAuth(error) {
  const mapa = {
    "auth/email-already-in-use": "Ese correo ya está registrado.",
    "auth/invalid-email": "El formato del correo no es válido.",
    "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
    "auth/user-not-found": "No existe una cuenta con ese correo.",
    "auth/wrong-password": "Correo o contraseña incorrectos.",
    "auth/invalid-credential": "Correo o contraseña incorrectos.",
    "auth/too-many-requests": "Demasiados intentos. Espera un momento y vuelve a intentar."
  };
  return mapa[error?.code] || error?.message || "Ocurrió un error inesperado.";
}