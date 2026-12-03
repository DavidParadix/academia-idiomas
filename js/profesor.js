// js/clases-asistencia.js
import { auth, db } from "./firebase-config.js";
import {
  collection,
  addDoc,
  doc,
  getDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  setDoc,
  serverTimestamp,
  Timestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

/**
 * Crea una clase en vivo con enlace de Zoom
 * @param {Object} datos - { titulo, idioma, nivel, fechaHoraISO, zoomUrl, toleranciaMinutos }
 */
export async function crearClaseZoom(datos) {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");

  if (!datos.zoomUrl || !datos.zoomUrl.startsWith("http")) {
    throw new Error("Ingresa un enlace de Zoom válido (https://...).");
  }

  const fechaProgramada = Timestamp.fromDate(new Date(datos.fechaHoraISO));

  const docRef = await addDoc(collection(db, "clases"), {
    titulo: datos.titulo.trim(),
    idioma: datos.idioma,
    nivel: datos.nivel,
    profesorId: user.uid,
    fechaHora: fechaProgramada,
    zoomUrl: datos.zoomUrl.trim(),
    toleranciaMinutos: Number(datos.toleranciaMinutos ?? 5),
    estado: "programada", // programada | en_curso | finalizada
    creadoEn: serverTimestamp()
  });

  return docRef.id;
}
/**
 * Registra la asistencia del usuario actual (profesor o estudiante)
 * y abre el enlace de Zoom en una nueva pestaña.
 */
export async function entrarClaseYRegistrarAsistencia(claseId) {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");

  const [claseSnap, usuarioSnap] = await Promise.all([
    getDoc(doc(db, "clases", claseId)),
    getDoc(doc(db, "usuarios", user.uid))
  ]);

  if (!claseSnap.exists()) {
    throw new Error("La clase no existe.");
  }

  const clase = claseSnap.data();
  const usuario = usuarioSnap.exists() ? usuarioSnap.data() : {};
  const rol = usuario.rol || "estudiante";

  // Abrir Zoom en nueva pestaña (mejor hacerlo o tener el enlace listo)
  const ventanaZoom = window.open(clase.zoomUrl, "_blank", "noopener,noreferrer");

  const ahora = new Date();
  const inicioClase = clase.fechaHora?.toDate ? clase.fechaHora.toDate() : ahora;
  const limiteTarde = new Date(
    inicioClase.getTime() + (clase.toleranciaMinutos ?? 5) * 60 * 1000
  );

  const estadoAsistencia = ahora <= limiteTarde ? "a_tiempo" : "tarde";
  const asistenciaId = `${claseId}_${user.uid}`;
  const asistenciaRef = doc(db, "asistencias", asistenciaId);
  const existente = await getDoc(asistenciaRef);

  if (!existente.exists()) {
    await setDoc(asistenciaRef, {
      claseId,
      tituloClase: clase.titulo,
      usuarioId: user.uid,
      nombreUsuario: usuario.nombre || user.email,
      emailUsuario: user.email,
      rol, // "profesor" | "estudiante"
      estado: estadoAsistencia, // "a_tiempo" | "tarde"
      horaIngreso: Timestamp.fromDate(ahora),
      ultimoClicEn: serverTimestamp(),
      origen: "clic_zoom"
    });
  } else {
    await setDoc(
      asistenciaRef,
      { ultimoClicEn: serverTimestamp() },
      { merge: true }
    );
  }

  if (!ventanaZoom) {
    window.location.href = clase.zoomUrl;
  }

  return estadoAsistencia;
}

/**
 * Escucha en tiempo real la asistencia de una clase específica
 */
export function observarAsistenciaDeClase(claseId, callback) {
  const q = query(
    collection(db, "asistencias"),
    where("claseId", "==", claseId),
    orderBy("horaIngreso", "asc")
  );

  return onSnapshot(q, (snapshot) => {
    const registros = snapshot.docs.map((d) => ({
      id: d.id,
      ...d.data()
    }));

    const profesor = registros.find((r) => r.rol === "profesor") || null;
    const estudiantes = registros.filter((r) => r.rol !== "profesor");

    callback({ profesor, estudiantes, total: registros.length });
  });
}
