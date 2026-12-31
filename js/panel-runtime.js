// LIYA: consultas con diagnóstico, orden local y manejo independiente de errores.
import { onSnapshot as firebaseOnSnapshot, query as firebaseQuery } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const nombresConsulta = new WeakMap();
let secuencia = 0;

// Conserva la ruta pública de la colección sin usar propiedades privadas de Firebase.
export function consultaPanel(ref, ...restricciones) {
  const q = firebaseQuery(ref, ...restricciones);
  nombresConsulta.set(q, (ref.path || nombresConsulta.get(ref) || "consulta") + " · filtrada");
  return q;
}

export function marcaTiempo(valor) {
  try {
    if (typeof valor?.toMillis === "function") return valor.toMillis();
    if (typeof valor?.toDate === "function") return valor.toDate().getTime();
    if (valor instanceof Date) return valor.getTime();
    if (typeof valor === "number" && Number.isFinite(valor)) return valor;
    if (typeof valor === "string" && valor.trim()) {
      const fecha = Date.parse(valor);
      return Number.isFinite(fecha) ? fecha : null;
    }
    if (Number.isFinite(valor?.seconds)) return valor.seconds * 1000 + (valor.nanoseconds || 0) / 1e6;
  } catch {}
  return null;
}

export function ordenarDocumentos(snap, campo = "creadoEn") {
  const ordenar = (doc) => {
    const d = doc.data();
    return marcaTiempo(d[campo]) ?? null;
  };
  return [...snap.docs].sort((a,b) => {
    const ta = ordenar(a), tb = ordenar(b);
    if (ta === null && tb !== null) return 1;
    if (tb === null && ta !== null) return -1;
    if (ta !== null && tb !== null && ta !== tb) return tb - ta;
    return String(a.id).localeCompare(String(b.id));
  });
}

// Se usan los filtros originales, pero se ordenan los documentos recibidos.
// No oculta registros antiguos sin fecha ni necesita índice compuesto por orden.
export function observarOrdenado(ref, campo, siguiente, fallo) {
  return observarPanel(ref, snap => {
    const docs = ordenarDocumentos(snap, campo);
    return siguiente({
      docs, empty: docs.length === 0, size: docs.length, metadata: snap.metadata,
      forEach: (fn, ctx) => docs.forEach(d => fn.call(ctx, d))
    });
  }, fallo);
}

function mensajeCorto(error) {
  const codigo = String(error?.code || "");
  if (codigo.includes("failed-precondition") && /index/i.test(error?.message || "")) {
    return "Falta un índice de Firestore. El detalle técnico está en F12 > Console.";
  }
  if (codigo.includes("permission-denied")) return "Permiso denegado. Revisar rol y reglas de Firestore.";
  if (codigo.includes("unavailable")) return "Servicio no disponible. Revisar conexión.";
  return (codigo ? codigo + " · " : "") + (error?.message || String(error)).replace(/https?:\/\/\S+/g,"[ver enlace en consola]").slice(0, 220);
}

export function observarPanel(ref, siguiente, fallo) {
  const etiqueta = ref.path || nombresConsulta.get(ref) || "consulta";
  const clave = "firestore-" + (++secuencia);
  let activo = true;
  const estado = (tipo, cantidad, detalle) => {
    if (activo) window.LIYACarga?.estadoConsulta?.(clave, etiqueta, tipo, cantidad, detalle);
  };
  function registrar(error) {
    if (!activo) return;
    const detalle = mensajeCorto(error);
    console.error("[LIYA Firestore] "+etiqueta,error);
    estado("error",null,detalle);
    window.LIYACarga?.error(etiqueta+": "+detalle,clave);
  }
  estado("cargando",null,"");
  let unsubscribe;
  try {
    unsubscribe = firebaseOnSnapshot(ref, {includeMetadataChanges:true}, snap => {
      if (!activo) return;
      try {
        Promise.resolve(siguiente(snap)).then(() => {
          if (!activo) return;
          const cantidad = typeof snap.size === "number" ? snap.size : (snap.exists?.() ? 1 : 0);
          estado(snap.metadata?.fromCache ? "cache" : "listo",cantidad,"");
          window.LIYACarga?.resuelto?.(clave);
        }, registrar);
      } catch(error) { registrar(error); }
    }, error => {
      registrar(error);
      if (activo && fallo) {
        try { Promise.resolve(fallo(error)).catch(registrar); } catch(err){registrar(err);}
      }
    });
  } catch(err) { registrar(err); }
  return () => {
    activo = false;
    if (typeof unsubscribe === "function") unsubscribe();
    window.LIYACarga?.eliminarConsulta?.(clave);
    window.LIYACarga?.resuelto?.(clave);
  };
}
export function datosListos() {window.LIYACarga?.ok();}
