// js/profesor.js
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

const GEMINI_STORAGE_KEY = "yana_accent_gemini_api_key";
const GEMINI_MODEL = "gemini-2.5-flash";

function resolverUrlMeet(datos = {}) {
  return (datos.meetUrl || datos.zoomUrl || "").trim();
}

/**
 * Crea una clase en vivo con enlace de Google Meet en Firestore.
 * Acepta { titulo, idioma, nivel, tipoSesion, fechaHoraISO, meetUrl, zoomUrl, toleranciaMinutos }
 */
export async function crearClaseGoogleMeet(datos) {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");

  const meetUrl = resolverUrlMeet(datos);
  if (!meetUrl || !meetUrl.startsWith("http")) {
    throw new Error("Ingresa un enlace de Google Meet válido (https://meet.google.com/...).");
  }

  const fechaProgramada = Timestamp.fromDate(new Date(datos.fechaHoraISO));
  if (Number.isNaN(fechaProgramada.toMillis())) {
    throw new Error("Selecciona una fecha y hora válida para la clase.");
  }

  const docRef = await addDoc(collection(db, "clases"), {
    titulo: datos.titulo.trim(),
    idioma: datos.idioma,
    nivel: datos.nivel,
    tipoSesion: datos.tipoSesion || "Regular",
    profesorId: user.uid,
    fechaHora: fechaProgramada,
    meetUrl,
    zoomUrl: meetUrl, // Compatibilidad si algún lector antiguo consulta zoomUrl
    plataforma: "google_meet",
    toleranciaMinutos: Number(datos.toleranciaMinutos ?? 5),
    estado: "programada",
    estadoSesion: "Scheduled",
    creadoEn: serverTimestamp()
  });

  return docRef.id;
}

/**
 * Alias compatible con llamadas previas a crearClaseZoom
 */
export async function crearClaseZoom(datos) {
  return crearClaseGoogleMeet(datos);
}

/**
 * Registra la asistencia del usuario actual (profesor o estudiante)
 * y abre el enlace de Google Meet en una nueva pestaña.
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
  const urlReunion = clase.meetUrl || clase.zoomUrl;

  if (!urlReunion || !urlReunion.startsWith("http")) {
    throw new Error("Esta clase no tiene un enlace de Google Meet configurado.");
  }

  const ventanaMeet = window.open(urlReunion, "_blank", "noopener,noreferrer");

  const ahora = new Date();
  const inicioClase = clase.fechaHora?.toDate ? clase.fechaHora.toDate() : ahora;
  const limiteTarde = new Date(
    inicioClase.getTime() + Number(clase.toleranciaMinutos ?? 5) * 60 * 1000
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
      rol,
      estado: estadoAsistencia,
      horaIngreso: Timestamp.fromDate(ahora),
      ultimoClicEn: serverTimestamp(),
      origen: "clic_google_meet"
    });
  } else {
    await setDoc(
      asistenciaRef,
      {
        ultimoClicEn: serverTimestamp(),
        origen: "clic_google_meet"
      },
      { merge: true }
    );
  }

  if (!ventanaMeet) {
    window.location.href = urlReunion;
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

/**
 * Genera materiales didácticos con Gemini AI usando la API Key almacenada en localStorage
 */
export async function generarMaterialConGemini({
  idioma = "Inglés",
  nivel = "B1",
  tipoActividad = "ia_plan_clase",
  tema = "Accent & Fluency",
  instruccionesExtra = ""
}) {
  const apiKey = (localStorage.getItem(GEMINI_STORAGE_KEY) || "").trim();
  if (!apiKey) {
    throw new Error("Configura tu Gemini API Key en la pestaña 'Gemini AI Teaching Assistant'.");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const prompt = [
    `Create a practical teaching resource for YANA'S ACCENT METHOD ACADEMY.`,
    `Language: ${idioma}`,
    `CEFR Level: ${nivel}`,
    `Material Type: ${tipoActividad}`,
    `Topic: ${tema}`,
    instruccionesExtra ? `Extra Instructions: ${instruccionesExtra}` : "",
    `Structure using Accent Method™ stages (Perceive, Produce, Perform) where applicable.`
  ].filter(Boolean).join("\n");

  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }]
    })
  });

  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error?.message || "Error al consultar Gemini AI.");
  }

  const contenido = data?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text || "")
    .join("")
    .trim();

  if (!contenido) {
    throw new Error("Gemini AI no devolvió contenido.");
  }

  return {
    tituloSugerido: `${tema} · ${idioma} (${nivel})`,
    contenido
  };
}

export const generarMaterialConIA = generarMaterialConGemini;
