// js/auth.js
import { auth, db } from "./firebase-config.js";
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  doc,
  getDoc,
  collection,
  query,
  where,
  getDocs
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const RUTAS_POR_ROL = {
  admin: "panel/admin.html",
  profesor: "panel/profesor.html",
  estudiante: "panel/estudiante.html"
};

export async function iniciarSesion(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  const uid = cred.user.uid;

  // 1. Buscar primero por ID de documento (usuarios/{uid})
  let perfil = null;
  const docSnap = await getDoc(doc(db, "usuarios", uid));
  if (docSnap.exists()) {
    perfil = docSnap.data();
  } else {
    // 2. Respaldo: buscar por campo 'uid' si el documento tiene otro ID
    const q = query(collection(db, "usuarios"), where("uid", "==", uid));
    const qSnap = await getDocs(q);
    if (!qSnap.empty) {
      perfil = qSnap.docs[0].data();
    }
  }

  if (!perfil) {
    await signOut(auth);
    throw new Error("El usuario no tiene perfil asignado en Firestore.");
  }

  if (perfil.activo === false) {
    await signOut(auth);
    throw new Error("Tu cuenta está inactiva. Contacta al administrador.");
  }

  const ruta = RUTAS_POR_ROL[perfil.rol];
  if (!ruta) {
    await signOut(auth);
    throw new Error("Rol de usuario no reconocido.");
  }

  window.location.href = ruta;
}

export function protegerPanel(rolesPermitidos = []) {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      window.location.href = "../index.html";
      return;
    }

    let perfil = null;
    const docSnap = await getDoc(doc(db, "usuarios", user.uid));
    if (docSnap.exists()) {
      perfil = docSnap.data();
    } else {
      const q = query(collection(db, "usuarios"), where("uid", "==", user.uid));
      const qSnap = await getDocs(q);
      if (!qSnap.empty) {
        perfil = qSnap.docs[0].data();
      }
    }

    if (!perfil || perfil.activo === false || !rolesPermitidos.includes(perfil.rol)) {
      window.location.href = "../index.html";
    }
  });
}

export async function cerrarSesion() {
  await signOut(auth);
  window.location.href = "../index.html";
}
