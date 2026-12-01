// js/pagos.js
import { auth, db } from "./firebase-config.js";
import {
  collection,
  addDoc,
  doc,
  updateDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

/**
 * Sube un comprobante (JPG, PNG o PDF) al servidor PHP y devuelve su URL
 */
export async function subirComprobante(archivo) {
  if (!archivo) throw new Error("Selecciona un comprobante de transferencia.");

  const formData = new FormData();
  formData.append("comprobante", archivo);

  const res = await fetch("/api/subir-comprobante.php", {
    method: "POST",
    body: formData
  });

  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "No se pudo subir el comprobante.");
  }
  return data.url;
}

/**
 * Registra un pago por transferencia en estado "pendiente"
 */
export async function registrarTransferencia({ monto, concepto, banco, referencia, archivo }) {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");

  const comprobanteUrl = await subirComprobante(archivo);

  const pagoRef = await addDoc(collection(db, "pagos"), {
    estudianteId: user.uid,
    estudianteEmail: user.email,
    monto: Number(monto),
    concepto: concepto.trim(),
    metodo: "transferencia",
    banco: banco.trim(),
    referencia: referencia.trim(),
    comprobanteUrl,
    estado: "pendiente", // pendiente | aprobado | rechazado
    creadoEn: serverTimestamp()
  });

  return pagoRef.id;
}

/**
 * Acción del administrador: aprueba o rechaza un pago y actualiza al estudiante
 */
export async function resolverPagoTransferencia(pagoId, estudianteId, nuevoEstado) {
  if (!["aprobado", "rechazado"].includes(nuevoEstado)) {
    throw new Error("Estado de pago no válido.");
  }

  await updateDoc(doc(db, "pagos", pagoId), {
    estado: nuevoEstado,
    revisadoEn: serverTimestamp()
  });

  if (nuevoEstado === "aprobado") {
    await updateDoc(doc(db, "usuarios", estudianteId), {
      estadoPago: "activo",
      actualizadoEn: serverTimestamp()
    });
  }
}