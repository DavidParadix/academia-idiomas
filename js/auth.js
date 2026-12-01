// js/auth.js
import { auth, db } from "./firebase-config.js";
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

function obtenerRaizProyecto() {
  return window.location.pathname.includes("/panel/") ? ".." : ".";
}

function rutaPanelPorRol(rol) {
  const raiz = obtenerRaizProyecto();
  const mapas = {
    admin: `${raiz}/panel/admin.html`,
    profesor: `${raiz}/panel/profesor.html`,
    estudiante: `${raiz}/panel/estudiante.html`
  };
  return mapas[rol] || `${raiz}/panel/estudiante.html`;
}

export async function iniciarSesion(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  const snap = await getDoc(doc(db, "usuarios", cred.user.uid));

  if (!snap.exists()) {
    throw new Error("El usuario no tiene perfil asignado en Firestore.");
  }

  const { rol, activo } = snap.data();
  if (activo === false) {
    await signOut(auth);
    throw new Error("Tu cuenta está suspendida. Contacta a la academia.");
  }

  window.location.href = rutaPanelPorRol(rol);
}

export function protegerPanel(rolesPermitidos = []) {
  const raiz = obtenerRaizProyecto();

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      window.location.href = `${raiz}/index.html`;
      return;
    }

    const snap = await getDoc(doc(db, "usuarios", user.uid));
    if (!snap.exists()) {
      window.location.href = `${raiz}/index.html`;
      return;
    }

    const userData = snap.data();
    if (rolesPermitidos.length > 0 && !rolesPermitidos.includes(userData.rol)) {
      window.location.href = rutaPanelPorRol(userData.rol);
    }
  });
}

export async function cerrarSesion() {
  const raiz = obtenerRaizProyecto();
  await signOut(auth);
  window.location.href = `${raiz}/index.html`;
}
