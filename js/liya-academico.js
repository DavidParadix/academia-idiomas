// LIYA: catálogo interno de 16 niveles. No equivale a una certificación externa.
export const NIVELES_LIYA = Object.freeze(['Pre-A1', 'A1 Basic', 'A1 Intermediate', 'A1 Advanced', 'A2 Basic', 'A2 Intermediate', 'A2 Advanced', 'B1 Basic', 'B1 Intermediate', 'B1 Advanced', 'B2 Basic', 'B2 Intermediate', 'B2 Advanced', 'C1 Basic', 'C1 Intermediate', 'C1 Advanced']);
// Conserva valores históricos al editar; no supone un subnivel para A1, A2, etc.
export function seleccionarNivel(select, valor) {
  select.querySelectorAll('[data-nivel-legado]').forEach(o => o.remove());
  const v = String(valor ?? "");
  if (!Array.from(select.options).some(o => o.value === v)) {
    const o = new Option(v ? v + " (Legacy / Anterior)" : "Pending / Por evaluar", v);
    o.dataset.nivelLegado = "1";
    select.appendChild(o);
  }
  select.value = v;
}
export function urlMeetValida(valor) {
  try {
    const u = new URL(String(valor || "").trim());
    return u.protocol === "https:" && u.hostname === "meet.google.com" && !u.username && !u.password && !u.port && /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/i.test(u.pathname) ? u.href : "";
  } catch { return ""; }
}
export function enlaceClase(clase = {}) {
  return urlMeetValida(clase.meetUrl) || urlMeetValida(clase.zoomUrl);
}
export function fechaInputLocal(fecha) {
  if (!(fecha instanceof Date) || !Number.isFinite(fecha.getTime())) return "";
  const p = n => String(n).padStart(2, "0");
  return fecha.getFullYear() + "-" + p(fecha.getMonth()+1) + "-" + p(fecha.getDate()) + "T" + p(fecha.getHours()) + ":" + p(fecha.getMinutes());
}
export function claseCerrada(c = {}) {
  return ["cancelled","canceled","cancelada","completed","completada","no_cumplida","missed"].includes(String(c.estado || "").toLowerCase()) || ["cancelled","canceled","completed","missed"].includes(String(c.estadoSesion || "").toLowerCase());
}
