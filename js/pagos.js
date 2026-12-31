// js/pagos.js
import { app, auth, db } from "./firebase-config.js";
import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js";
import {
  collection,
  addDoc,
  doc,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const storage = getStorage(app);

export async function subirComprobante(archivo) {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");
  if (!archivo) throw new Error("Selecciona un comprobante de transferencia.");

  const permitidos = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
  if (!permitidos.includes(archivo.type)) {
    throw new Error("Solo se permiten archivos JPG, PNG, WEBP o PDF.");
  }

  if (archivo.size > 5 * 1024 * 1024) {
    throw new Error("El comprobante no debe superar los 5 MB.");
  }

  const ext = archivo.name.split(".").pop() || "bin";
  const rutaStorage = `comprobantes/${user.uid}/${Date.now()}.${ext}`;
  const archivoRef = ref(storage, rutaStorage);

  await uploadBytes(archivoRef, archivo);
  return await getDownloadURL(archivoRef);
}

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
    estado: "pendiente",
    creadoEn: serverTimestamp()
  });

  return pagoRef.id;
}

// Valida el registro y la cuenta en una misma transacción. No se procesa dinero
// desde aquí: únicamente se registra la decisión administrativa tras verificarlo.
export async function resolverPagoTransferencia(pagoId, estudianteId, nuevoEstado) {
  if (!auth.currentUser) throw new Error("Debes iniciar sesión.");
  if (!["aprobado", "rechazado"].includes(nuevoEstado)) throw new Error("Estado de pago no válido.");
  if (!pagoId || !estudianteId) throw new Error("El pago no tiene estudiante asociado.");

  return runTransaction(db, async tx => {
    const pagoRef = doc(db, "pagos", pagoId);
    const pagoSnap = await tx.get(pagoRef);
    if (!pagoSnap.exists()) throw new Error("El pago ya no existe.");
    const pago = pagoSnap.data();
    if (pago.estudianteId !== estudianteId) throw new Error("El estudiante del pago no coincide.");
    if (pago.estado === nuevoEstado) return {estado:nuevoEstado, sinCambios:true};
    if (pago.estado !== "pendiente") throw new Error("Este pago ya fue revisado. Actualiza el listado.");
    let estudianteRef;
    if (nuevoEstado === "aprobado") {
      if (!Number.isFinite(Number(pago.monto)) || Number(pago.monto) <= 0) throw new Error("Monto no válido; revisa el registro.");
      estudianteRef = doc(db,"usuarios",estudianteId);
      const estudiante = await tx.get(estudianteRef);
      if (!estudiante.exists() || estudiante.data().rol !== "estudiante") throw new Error("No existe el perfil del estudiante asociado.");
    }
    tx.update(pagoRef,{estado:nuevoEstado,revisadoEn:serverTimestamp(),revisadoPor:auth.currentUser.uid});
    if (estudianteRef) tx.update(estudianteRef,{estadoPago:"activo",actualizadoEn:serverTimestamp()});
    return {estado:nuevoEstado};
  });
}

// Compatibilidad con el administrador alternativo y llamadas antiguas.
export function actualizarEstadoPago(pagoId, nuevoEstado, estudianteId) {
  return resolverPagoTransferencia(pagoId, estudianteId, nuevoEstado);
}
