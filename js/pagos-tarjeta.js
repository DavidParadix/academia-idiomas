// LIYA — cliente PayPhone para Cloudflare Workers. No crea pagos en Firestore.
import { auth } from "./firebase-config.js";

const REF = /^LIYA-[a-f0-9]{32}$/;
async function api(ruta, datos) {
  const usuario = auth.currentUser;
  if (!usuario) throw new Error("Inicia sesión / Sign in first.");
  const response = await fetch("/api/payphone/" + ruta, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + await usuario.getIdToken() },
    body: JSON.stringify(datos), cache: "no-store"
  });
  let data;
  try { data = await response.json(); }
  catch { throw new Error("PayPhone no está disponible: comprueba el despliegue del Worker."); }
  if (!response.ok || !data.ok) throw new Error(data.error || "No se pudo consultar PayPhone.");
  return data;
}

export async function iniciarPagoTarjeta({ monto }) {
  const data = await api("prepare", { importeMostrado: monto });
  const checkout = new URL(data.checkoutUrl);
  if (checkout.origin !== "https://pay.payphonetodoesposible.com") {
    throw new Error("Enlace PayPhone no válido.");
  }
  window.location.assign(checkout.href);
}

export async function verificarRetornoTarjeta() {
  const url = new URL(window.location.href);
  const retorno = url.searchParams.get("payphone");
  const ref = url.searchParams.get("ref");
  if (!retorno) return null;
  const limpiar = () => {
    url.searchParams.delete("payphone");
    url.searchParams.delete("ref");
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  };
  if (retorno === "cancelled") {
    limpiar();
    return { mensaje: "Pago cancelado / Payment canceled. Si hubo un cargo, consulta con administración." };
  }
  if (!REF.test(ref || "")) {
    return { mensaje: "Retorno sin referencia válida. Consulta con administración si hubo un cargo." };
  }
  const d = await api("status", { ref });
  const mensajes = {
    confirmado: "Pago confirmado por PayPhone. Pendiente de validación de administración / Awaiting admin validation.",
    prueba_confirmada: "Pago de PRUEBA confirmado. No se registra como pago real ni habilita clases.",
    cancelado: "Pago cancelado por PayPhone / Payment canceled.",
    error_preparacion: "No fue posible preparar el pago. Consulta a administración.",
    revision: "El pago necesita revisión. No vuelvas a pagar hasta consultar con administración.",
    verificado: "PayPhone confirmado; falta registrar el pago. Recarga esta página para consultar.",
    confirmando: "Confirmación pendiente. Recarga para revisar; no vuelvas a pagar.",
    preparado: "Pago pendiente de confirmación. Consulta con administración antes de volver a pagar.",
    preparando: "Operación pendiente. Consulta antes de volver a pagar."
  };
  if (["confirmado", "prueba_confirmada", "cancelado"].includes(d.estado)) limpiar();
  return { aprobado: d.estado === "confirmado" && d.modo === "production",
    estado: d.estado, mensaje: (mensajes[d.estado] || "Operación pendiente de revisión.") + " Ref: " + ref };
}
