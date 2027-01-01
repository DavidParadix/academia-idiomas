// LIYA: recibos internos, no comprobantes tributarios. Lógica de dominio sin dependencias.
export const EMISOR = "LIYA ACCENT METHOD ACADEMY";
export const numeroRecibo = n => "LIYA-RP-" + String(n).padStart(8, "0");
export const metodoPago = m => ({
  tarjeta: "Tarjeta", paypal: "PayPal", transferencia: "Transferencia bancaria", efectivo: "Efectivo"
})[m] || String(m || "No especificado");
export function montoEnCentavos(pago) {
  if (pago.moneda && pago.moneda !== "USD") throw new Error("El recibo interno requiere un pago en USD.");
  if (typeof pago.monto !== "number" || !Number.isFinite(pago.monto)) throw new Error("Monto del pago no válido.");
  const c = Math.round(pago.monto * 100);
  if (!Number.isSafeInteger(c) || c <= 0 || Math.abs(pago.monto*100-c) > 0.000001)
    throw new Error("El monto debe ser mayor a cero y tener hasta dos decimales.");
  if (pago.montoCentavos !== undefined && pago.montoCentavos !== c) throw new Error("Los importes del pago no coinciden.");
  return c;
}
const valor = (v,alternativo="",max=500) => String(v || alternativo).trim().slice(0,max);
const sello = v => v && typeof v.toDate === "function" ? v : null;
export function construirRecibo({ pagoId, pago, perfil, secuencial, uid, marcaTiempo, nuevaAprobacion }) {
  return {
    version:1, tipo:"recibo_interno", pagoId, secuencial, emisorNombre:EMISOR,
    estudianteId:pago.estudianteId,
    estudianteNombre:valor(pago.estudianteNombre,perfil?.nombre || pago.estudianteEmail || perfil?.email || "Estudiante",200),
    estudianteEmail:valor(pago.estudianteEmail,perfil?.email || "",250),
    concepto:valor(pago.concepto || pago.cursoNombre,"Servicios académicos LIYA",500),
    montoCentavos:montoEnCentavos(pago), moneda:"USD",
    metodo:valor(pago.metodo,"no_especificado",80),
    referencia:valor(pago.referencia,"",250),
    fechaRegistroPago:sello(pago.creadoEn),
    fechaValidacion:nuevaAprobacion ? marcaTiempo() : sello(pago.revisadoEn),
    fechaEmision:marcaTiempo(), emitidoPor:uid,
    sriEstado:"no_integrado"
  };
}
// Todas las lecturas preceden a las escrituras. Firestore reintenta el
// transaction si dos administradores emiten al mismo tiempo.
export async function revisarConRecibo({tx, refs, pagoId, estudianteId, uid, nuevoEstado, soloRecibo=false, marcaTiempo}) {
  if (!["aprobado","rechazado"].includes(nuevoEstado)) throw new Error("Estado de pago no válido.");
  const pagoSnap=await tx.get(refs.pago);
  if (!pagoSnap.exists()) throw new Error("El pago ya no existe.");
  const pago=pagoSnap.data();
  if (!estudianteId || pago.estudianteId!==estudianteId) throw new Error("El estudiante del pago no coincide.");
  if (soloRecibo && pago.estado!=="aprobado") throw new Error("Solo se emiten recibos de pagos previamente aprobados.");
  if (nuevoEstado==="rechazado") {
    if (pago.estado==="rechazado") return {estado:"rechazado",sinCambios:true};
    if (pago.estado!=="pendiente") throw new Error("El pago ya fue revisado.");
    tx.update(refs.pago,{estado:"rechazado",revisadoEn:marcaTiempo(),revisadoPor:uid});
    return {estado:"rechazado"};
  }
  if (!["pendiente","aprobado"].includes(pago.estado)) throw new Error("El pago no puede aprobarse nuevamente.");
  const previa=await tx.get(refs.recibo);
  if (previa.exists()) {
    if (pago.estado!=="aprobado") throw new Error("Inconsistencia: existe un recibo para un pago no aprobado.");
    return {estado:"aprobado",sinCambios:true,recibo:previa.data()};
  }
  const perfilSnap=await tx.get(refs.estudiante);
  const perfil=perfilSnap.exists()?perfilSnap.data():null;
  const nuevaAprobacion=pago.estado==="pendiente";
  if (nuevaAprobacion && perfil?.rol!=="estudiante") throw new Error("No existe el perfil del estudiante asociado.");
  if (pago.proveedor==="payphone" && pago.estadoPayPhone!=="Approved") throw new Error("PayPhone todavía no confirmó este pago.");
  const contadorSnap=await tx.get(refs.contador);
  const ultimo=contadorSnap.exists()?contadorSnap.data().ultimo:0;
  if (!Number.isSafeInteger(ultimo) || ultimo<0 || ultimo>=99999999) throw new Error("Contador de recibos inválido; consulta a administración.");
  const recibo=construirRecibo({pagoId,pago,perfil,secuencial:ultimo+1,uid,marcaTiempo,nuevaAprobacion});
  if (nuevaAprobacion) {
    tx.update(refs.pago,{estado:"aprobado",revisadoEn:marcaTiempo(),revisadoPor:uid});
    tx.update(refs.estudiante,{estadoPago:"activo",actualizadoEn:marcaTiempo()});
  }
  tx.set(refs.recibo,recibo);
  tx.set(refs.contador,{ultimo:recibo.secuencial,ultimoPagoId:pagoId,actualizadoEn:marcaTiempo()});
  return {estado:"aprobado",recibo};
}
