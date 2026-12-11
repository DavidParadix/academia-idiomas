// js/ia-materiales.js
import { auth, db } from "./firebase-config.js";
import { API_BASE_URL } from "./api-config.js";
import {
  collection,
  addDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const GEMINI_STORAGE_KEY = "yana_accent_gemini_api_key";
const GEMINI_MODEL = "gemini-2.5-flash";

function obtenerGeminiApiKey(apiKeyDirecta = "") {
  const manual = String(apiKeyDirecta || "").trim();
  if (manual) return manual;
  try {
    return String(localStorage.getItem(GEMINI_STORAGE_KEY) || "").trim();
  } catch {
    return "";
  }
}

export async function generarMaterialConIA({
  idioma = "Inglés",
  nivel = "B1",
  tema = "Accent & Fluency",
  tipoActividad = "ia_plan_clase",
  instruccionesExtra = "",
  apiKey = ""
}) {
  const temaLimpio = String(tema || "Accent & Fluency").trim();
  const key = obtenerGeminiApiKey(apiKey);

  if (key) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(key)}`;
    const systemInstruction = [
      "You are an instructional designer and accent coach for YANA'S ACCENT METHOD ACADEMY (Train Your Ear · Speak Like a Native).",
      "Apply the Accent Method™ framework: PERCEIVE (ear training and discrimination), PRODUCE (articulatory precision, stress, rhythm, intonation, connected speech), and PERFORM (authentic communicative practice)."
    ].join(" ");

    const userPrompt = [
      `Language: ${idioma}`,
      `Level: ${nivel}`,
      `Activity / Material Type: ${tipoActividad}`,
      `Topic: ${temaLimpio}`,
      instruccionesExtra ? `Additional Instructions: ${instruccionesExtra}` : ""
    ].filter(Boolean).join("\n");

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }]
      })
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data?.error?.message || "Error al generar material con Gemini AI.");
    }

    const contenido = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || "")
      .join("")
      .trim();

    if (!contenido) {
      throw new Error("Gemini AI devolvió una respuesta vacía.");
    }

    return {
      ok: true,
      modelo: GEMINI_MODEL,
      tituloSugerido: `${temaLimpio} · ${idioma} (${nivel})`,
      contenido
    };
  }

  if (!API_BASE_URL) {
    throw new Error("Configura tu Gemini API Key para activar la generación con IA.");
  }

  const res = await fetch(`${API_BASE_URL}/api/ia-clase.php`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      idioma,
      nivel,
      tema: temaLimpio,
      tipoActividad,
      instruccionesExtra
    })
  });

  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "No se pudo generar el contenido con IA.");
  }

  return {
    ...data,
    tituloSugerido: data.tituloSugerido || `${temaLimpio} · ${idioma} (${nivel})`
  };
}

export async function compartirMaterialConAlumnos({
  titulo,
  idioma,
  nivel,
  tipo,
  contenido,
  claseId = null,
  estudianteId = null,
  url = "",
  visibleParaEstudiantes = true
}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");

  const tituloLimpio = String(titulo || "").trim();
  if (!tituloLimpio) throw new Error("Ingresa un título para el material.");

  const docRef = await addDoc(collection(db, "materiales"), {
    titulo: tituloLimpio,
    idioma,
    nivel,
    tipo,
    formato: tipo,
    contenido,
    url: String(url || "").trim(),
    claseId,
    estudianteId,
    visibleParaEstudiantes: Boolean(visibleParaEstudiantes),
    profesorId: user.uid,
    creadoPor: user.uid,
    creadoEn: serverTimestamp()
  });

  return docRef.id;
}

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
