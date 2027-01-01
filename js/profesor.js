import { registrarEntrada } from "./liya-control.js";
// js/profesor.js
import { auth, db } from "./firebase-config.js";
import { enlaceClase, claseCerrada, urlMeetValida } from "./liya-academico.js";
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
  return urlMeetValida(datos.meetUrl) || urlMeetValida(datos.zoomUrl);
}

/**
 * Crea una clase en vivo con enlace de Google Meet en Firestore.
 */
export async function crearClaseGoogleMeet(datos) {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");

  const meetUrl = resolverUrlMeet(datos);
  if (!meetUrl || !meetUrl.startsWith("http")) {
    throw new Error("Ingresa un enlace de Google Meet válido (https://meet.google.com/...).");
  }

  const fecha = new Date(datos.fechaHoraISO);
  if (!Number.isFinite(fecha.getTime())) {
    throw new Error("Selecciona una fecha y hora válida para la clase.");
  }
  const fechaProgramada = Timestamp.fromDate(fecha);

  const docRef = await addDoc(collection(db, "clases"), {
    titulo: datos.titulo.trim(),
    idioma: datos.idioma,
    nivel: datos.nivel,
    tipoSesion: datos.tipoSesion || "Regular",
    estudianteId: datos.estudianteId || null,
    estudianteNombre: datos.estudianteNombre || "",
    profesorId: user.uid,
    fechaHora: fechaProgramada,
    meetUrl,
    zoomUrl: meetUrl,
    plataforma: "google_meet",
    toleranciaMinutos: Number(datos.toleranciaMinutos ?? 5),
    estado: "programada",
    estadoSesion: "Scheduled",
    creadoEn: serverTimestamp()
  });

  return docRef.id;
}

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
  const urlReunion = enlaceClase(clase);
  if (claseCerrada(clase)) throw new Error("La clase está cerrada.");

  if (!urlReunion || !urlReunion.startsWith("http")) {
    throw new Error("Esta clase no tiene un enlace de Google Meet configurado.");
  }

  await registrarEntrada(claseId);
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

export function observarAsistenciaDeClase(claseId, callback) {
  const q = query(
    collection(db, "asistencias"),
    where("claseId", "==", claseId)
  );

  return onSnapshot(q, (snapshot) => {
    const registros = [...snapshot.docs].sort((a,b)=>(a.data().horaIngreso?.toMillis?.()||0)-(b.data().horaIngreso?.toMillis?.()||0)).map((d) => ({
      id: d.id,
      ...d.data()
    }));

    const profesor = registros.find((r) => r.rol === "profesor") || null;
    const estudiantes = registros.filter((r) => r.rol !== "profesor");

    callback({ profesor, estudiantes, total: registros.length });
  });
}

/**
 * Convierte cualquier texto plano o Markdown en un arreglo de diapositivas (slides)
 * para que cualquier material pueda verse en el slider y descargarse.
 */
export function parsearTextoASlides(texto = "", tituloBase = "Teaching Resource") {
  const limpio = String(texto || "").trim();
  if (!limpio) {
    return [{
      etiqueta: "Slide 1",
      titulo: tituloBase,
      bullets: ["No content available yet."],
      actividad: "",
      notasDocente: ""
    }];
  }

  const bloques = limpio
    .split(/\n(?=#{1,3}\s+|Slide\s+\d+|Diapositiva\s+\d+|---)/i)
    .map((b) => b.trim())
    .filter(Boolean);

  if (bloques.length <= 1) {
    const parrafos = limpio.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    return parrafos.map((p, idx) => {
      const lineas = p.split("\n").map((l) => l.replace(/^[-*•#]+\s*/, "").trim()).filter(Boolean);
      return {
        etiqueta: `Slide ${idx + 1}`,
        titulo: idx === 0 ? tituloBase : (lineas[0] || `Part ${idx + 1}`),
        bullets: lineas.length > 1 ? lineas.slice(1) : lineas,
        actividad: "",
        notasDocente: ""
      };
    });
  }

  return bloques.map((bloque, idx) => {
    const lineas = bloque.split("\n").map((l) => l.trim()).filter((l) => l && l !== "---");
    const tituloLinea = (lineas[0] || `Slide ${idx + 1}`).replace(/^#{1,3}\s*/, "");
    const bullets = lineas.slice(1).map((l) => l.replace(/^[-*•]\s*/, ""));
    return {
      etiqueta: `Slide ${idx + 1}`,
      titulo: tituloLinea,
      bullets: bullets.length ? bullets : [tituloLinea],
      actividad: "",
      notasDocente: ""
    };
  });
}

/**
 * Genera una presentación o material interactivo estructurado en diapositivas (slides)
 * usando Gemini AI y devolviendo tanto el JSON de slides como su texto editable.
 */
export async function generarMaterialConGemini({
  idioma = "Inglés",
  nivel = "B1",
  tipoActividad = "ia_presentacion",
  tema = "Accent & Fluency",
  instruccionesExtra = ""
}) {
  const apiKey = (localStorage.getItem(GEMINI_STORAGE_KEY) || "").trim();
  if (!apiKey) {
    throw new Error("Configura tu Gemini API Key en la pestaña 'Gemini AI Teaching Assistant'.");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const systemPrompt = [
    "You are an expert language coach and curriculum designer for YANA'S ACCENT METHOD ACADEMY (Train Your Ear · Speak Like a Native).",
    "Structure resources using the Accent Method™ framework: PERCEIVE (auditory discrimination), PRODUCE (articulation, phonetics, stress, rhythm, intonation, connected speech), and PERFORM (real-life communicative transfer).",
    "Return ONLY valid JSON with no markdown fences and no extra commentary.",
    'JSON schema: { "titulo": "string", "subtitulo": "string", "slides": [ { "etiqueta": "string", "titulo": "string", "bullets": ["string"], "actividad": "string", "notasDocente": "string" } ] }',
    "Generate between 5 and 8 rich, clear slides tailored to the requested material type."
  ].join(" ");

  const userPrompt = [
    `Target Language: ${idioma}`,
    `CEFR Level: ${nivel}`,
    `Material Type: ${tipoActividad}`,
    `Topic: ${tema || "Accent & Communicative Fluency"}`,
    instruccionesExtra ? `Extra Instructions: ${instruccionesExtra}` : ""
  ].filter(Boolean).join("\n");

  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      generationConfig: { responseMimeType: "application/json" },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }]
    })
  });

  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error?.message || "Error al consultar Gemini AI.");
  }

  const rawText = data?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text || "")
    .join("")
    .trim();

  if (!rawText) {
    throw new Error("Gemini AI no devolvió contenido.");
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const cleanJson = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    try {
      parsed = JSON.parse(cleanJson);
    } catch {
      parsed = null;
    }
  }

  const tituloSugerido = parsed?.titulo || `${tema} · ${idioma} (${nivel})`;
  const slides = Array.isArray(parsed?.slides) && parsed.slides.length
    ? parsed.slides.map((s, idx) => ({
        etiqueta: s.etiqueta || `Slide ${idx + 1}`,
        titulo: s.titulo || `Slide ${idx + 1}`,
        bullets: Array.isArray(s.bullets) ? s.bullets : [],
        actividad: s.actividad || "",
        notasDocente: s.notasDocente || ""
      }))
    : parsearTextoASlides(rawText, tituloSugerido);

  const contenido = slides
    .map((s, idx) => {
      const lines = [
        `## ${s.etiqueta || `Slide ${idx + 1}`}: ${s.titulo}`,
        ...(s.bullets || []).map((b) => `- ${b}`),
        s.actividad ? `Practice / Activity: ${s.actividad}` : "",
        s.notasDocente ? `Teacher Notes: ${s.notasDocente}` : ""
      ].filter(Boolean);
      return lines.join("\n");
    })
    .join("\n\n---\n\n");

  return {
    tituloSugerido,
    subtitulo: parsed?.subtitulo || `${idioma} · Level ${nivel} · LIYA ACCENT METHOD`,
    slides,
    contenido
  };
}

export const generarMaterialConIA = generarMaterialConGemini;
