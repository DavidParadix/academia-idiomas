// js/pagos.js
import { revisarConRecibo } from "./recibos-core.mjs?v=20261231-r1";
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

// El pago y su recibo se registran en una única transacción.
async function ejecutarRevision(pagoId, estudianteId, nuevoEstado, soloRecibo=false) {
  const user=auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");
  if (!pagoId || !estudianteId) throw new Error("El pago no tiene estudiante asociado.");
  const refs={
    pago:doc(db,"pagos",pagoId),
    estudiante:doc(db,"usuarios",estudianteId),
    recibo:doc(db,"recibos_pago",pagoId),
    contador:doc(db,"contadores_internos","recibos_pago")
  };
  return runTransaction(db,tx=>revisarConRecibo({
    tx,refs,pagoId,estudianteId,uid:user.uid,nuevoEstado,soloRecibo,marcaTiempo:serverTimestamp
  }));
}
export function resolverPagoTransferencia(pagoId, estudianteId, nuevoEstado) {
  return ejecutarRevision(pagoId,estudianteId,nuevoEstado);
}
export function emitirReciboPago(pagoId, estudianteId) {
  return ejecutarRevision(pagoId,estudianteId,"aprobado",true);
}
export function actualizarEstadoPago(pagoId, nuevoEstado, estudianteId) {
  return resolverPagoTransferencia(pagoId, estudianteId, nuevoEstado);
}
