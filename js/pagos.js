// js/pagos.js
import { app, auth, db } from "./firebase-config.js";
import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";
import {
  collection,
  addDoc,
  doc,
  updateDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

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
