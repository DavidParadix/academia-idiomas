import {numeroRecibo,metodoPago} from "./recibos-core.mjs?v=20261231-r1";
export {numeroRecibo,metodoPago};
export const monedaRecibo = cents => new Intl.NumberFormat("es-EC",{style:"currency",currency:"USD"}).format(Number(cents)/100);
export function urlRecibo(id) {
  const url=new URL("../panel/recibo.html",import.meta.url);
  url.searchParams.set("id",id);
  return url.href;
}
export function fechaRecibo(v) {
  try{
    const d=v?.toDate?.() || (v instanceof Date?v:null);
    return d ? new Intl.DateTimeFormat("es-EC",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Guayaquil"}).format(d) : "No registrada";
  } catch {return "No registrada";}
}
