// js/auth.js
import { auth, db } from "./firebase-config.js";
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const RUTA_POR_ROL = {
  admin: "/panel/admin.html",
  profesor: "/panel/profesor.html",
  estudiante: "/panel/estudiante.html"
};

export async function iniciarSesion(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  const userRef = doc(db, "usuarios", cred.user.uid);
  const snap = await getDoc(userRef);

  if (!snap.exists()) {
    throw new Error("El usuario no tiene perfil asignado en Firestore.");
  }

  const { rol, activo } = snap.data();
  if (activo === false) {
    await signOut(auth);
    throw new Error("Tu cuenta está suspendida. Contacta a la academia.");
  }

  window.location.href = RUTA_POR_ROL[rol] || "/panel/estudiante.html";
}

export function protegerPanel(rolesPermitidos = []) {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      window.location.href = "/index.html";
      return;
    }

    const snap = await getDoc(doc(db, "usuarios", user.uid));
    if (!snap.exists()) {
      window.location.href = "/index.html";
      return;
    }

    const userData = snap.data();
    if (rolesPermitidos.length > 0 && !rolesPermitidos.includes(userData.rol)) {
      window.location.href = RUTA_POR_ROL[userData.rol] || "/index.html";
    }
  });
}

export async function cerrarSesion() {
  await signOut(auth);
  window.location.href = "/index.html";
}