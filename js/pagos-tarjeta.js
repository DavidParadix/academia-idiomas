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
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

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

  const q = query(collection(db, "pagos"), where("clientTxId", "==", clientTxId));
  const snap = await getDocs(q);

  if (!snap.empty) {
    const pagoDoc = snap.docs[0];
    if (data.aprobado) {
      await updateDoc(doc(db, "pagos", pagoDoc.id), {
        estado: "aprobado",
        payphoneId: id,
        autorizacion: data.autorizacion || null,
        confirmadoEn: serverTimestamp()
      });
      await updateDoc(doc(db, "usuarios", user.uid), {
        estadoPago: "activo",
        actualizadoEn: serverTimestamp()
      });
    } else {
      await updateDoc(doc(db, "pagos", pagoDoc.id), {
        estado: "rechazado",
        payphoneId: id,
        actualizadoEn: serverTimestamp()
      });
    }
  }

  // Limpia los parámetros de la URL tras procesar
  window.history.replaceState({}, document.title, window.location.pathname);
  return data;
}
