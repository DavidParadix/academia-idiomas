// js/ia-materiales.js
import { auth, db } from "./firebase-config.js";
import {
  collection,
  addDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const ENDPOINT_IA = "/api/ia-clase.php";

/**
 * Solicita al endpoint PHP que genere una clase, ejercicio o actividad con IA
 */
export async function generarMaterialConIA({ idioma, nivel, tema, tipoActividad, instruccionesExtra }) {
  const res = await fetch(ENDPOINT_IA, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      idioma,
      nivel,
      tema,
      tipoActividad,
      instruccionesExtra
    })
  });

  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "No se pudo generar el contenido con IA.");
  }

  return data; // { ok, tituloSugerido, idioma, nivel, tipoActividad, contenido }
}

/**
 * Publica/comparte el material en Firestore para que lo vean los estudiantes del idioma y nivel
 */
export async function compartirMaterialConAlumnos({ titulo, idioma, nivel, tipo, contenido, claseId = null }) {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");

  const docRef = await addDoc(collection(db, "materiales"), {
    titulo: titulo.trim(),
    idioma,
    nivel,
    tipo, // "ia_guia" | "ia_ejercicios" | "ia_dialogo" | "ia_vocabulario"
    contenido,
    claseId,
    creadoPor: user.uid,
    creadoEn: serverTimestamp()
  });

  return docRef.id;
}

/**
 * Escucha en tiempo real los materiales compartidos para un idioma y nivel
 */
export function observarMaterialesPorCurso(idioma, nivel, callback) {
  const q = query(
    collection(db, "materiales"),
    where("idioma", "==", idioma),
    where("nivel", "==", nivel),
    orderBy("creadoEn", "desc")
  );

  return onSnapshot(q, (snapshot) => {
    const lista = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    callback(lista);
  });
}