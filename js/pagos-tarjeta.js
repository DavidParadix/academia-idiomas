// js/pagos-tarjeta.js
import { auth, db } from "./firebase-config.js";
import { API_BASE_URL, FRONTEND_BASE_URL } from "./api-config.js";
import {
  collection,
  addDoc,
  doc,
  updateDoc,
  query,
  where,
  getDocs,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

export async function iniciarPagoTarjeta({ monto, concepto }) {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");

  const clientTxId = `tx_${user.uid.slice(0, 8)}_${Date.now()}`;

  await addDoc(collection(db, "pagos"), {
    estudianteId: user.uid,
    estudianteEmail: user.email,
    monto: Number(monto),
    concepto: concepto.trim(),
    metodo: "tarjeta",
    clientTxId,
    estado: "pendiente",
    creadoEn: serverTimestamp()
  });

  const res = await fetch(`${API_BASE_URL}/api/payphone-init.php`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      monto: Number(monto),
      concepto,
      clientTxId,
      responseUrl: `${FRONTEND_BASE_URL}/panel/estudiante.html`
    })
  });

  const data = await res.json();
  if (!res.ok || !data.ok || !data.payWithCardUrl) {
    throw new Error(data.error || "No se pudo abrir la pasarela de tarjeta.");
  }

  window.location.href = data.payWithCardUrl;
}

export async function verificarRetornoTarjeta() {
  const params = new URLSearchParams(window.location.search);
  const id = params.get("id");
  const clientTxId = params.get("clientTxId");
  const user = auth.currentUser;

  if (!id || !clientTxId || !user) return null;

  const res = await fetch(`${API_BASE_URL}/api/payphone-confirm.php`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, clientTxId })
  });

  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "Error al verificar el pago.");
  }

  const q = query(collection(db, "pagos"), where("clientTxId", "==", clientTxId), where("estudianteId", "==", user.uid));
  const snap = await getDocs(q);

  // No se permite que un navegador del estudiante apruebe un pago o active su cuenta.
  // El administrador verifica el pago pendiente, o un backend autenticado lo valida.
  if (snap.empty) throw new Error("No se encontró un pago propio con esta referencia.");
  // Mantener el pago pendiente; el estado verificado se muestra como información.
  // Limpia los parámetros de la URL tras procesar
  window.history.replaceState({}, document.title, window.location.pathname);
  return data;
}
