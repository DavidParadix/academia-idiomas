// Observadores Firestore: un error de una colección no cancela el resto del panel.
import { onSnapshot as firebaseOnSnapshot } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
export function observarPanel(ref, siguiente, fallo) {
  const etiqueta = ref.path || "consulta";
  function registrar(error) {
    const detalle=(error?.code ? error.code+" · " : "")+(error?.message || String(error));
    console.error("[LIYA Firestore] "+etiqueta,error);
    window.LIYACarga?.error(etiqueta+": "+detalle);
  }
  try {
    return firebaseOnSnapshot(ref, snap=>{
      try { Promise.resolve(siguiente(snap)).catch(registrar); }
      catch(error){ registrar(error); }
    },error=>{
      registrar(error);
      if(fallo) { try { fallo(error); } catch(err){registrar(err);} }
    });
  } catch(err) { registrar(err); return ()=>{}; }
}
export function datosListos() {window.LIYACarga?.ok();}
