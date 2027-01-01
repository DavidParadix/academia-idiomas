import {auth,db} from "./firebase-config.js";
import {doc,getDoc,setDoc,serverTimestamp,runTransaction} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
export async function registrarEntrada(claseId) {
  const uid=auth.currentUser?.uid;
  if(!uid) throw Error("Inicia sesión / Sign in");
  const c=await getDoc(doc(db,"clases",claseId));
  if(!c.exists()) throw Error("Clase no encontrada");
  const fechaClase=c.data().fechaHora;
  const start=fechaClase?.toMillis?.();if(!Number.isFinite(start)||Date.now()<start-600000||Date.now()>=start+Number(c.data().duracionMinutos||45)*60000)throw Error("Entrada habilitada desde 10 minutos antes hasta el fin de la clase / Check-in opens 10 minutes before class.");
  const ref=doc(db,"entradas_clase",claseId+"_"+uid);
  await runTransaction(db,async tx=>{
    const s=await tx.get(ref);
    if(s.exists()&&s.data().fechaClase?.isEqual(fechaClase)) return;
    tx.set(ref,{claseId,usuarioId:uid,profesorId:c.data().profesorId,fechaClase,entradaEn:serverTimestamp()});
  });
}
export async function confirmarClase(claseId,docente=false) {
  const uid=auth.currentUser?.uid;
  if(!uid) throw Error("Inicia sesión");
  const c=await getDoc(doc(db,"clases",claseId));
  if(!c.exists()) throw Error("Clase no encontrada");
  const d=c.data(), fin=d.fechaHora.toMillis()+Number(d.duracionMinutos||45)*60000;
  if(Date.now()<fin) throw Error("La clase aún no ha terminado / Class has not ended");
  const ref=doc(db,docente?"solicitudes_cierre":"confirmaciones_clase",docente?claseId:claseId+"_"+uid);
  await runTransaction(db,async tx=>{
    const s=await tx.get(ref);
    if(s.exists()&&s.data().fechaClase?.isEqual(d.fechaHora)&&s.data().estado!=="rechazado") return;
    tx.set(ref,{claseId,usuarioId:uid,profesorId:d.profesorId,fechaClase:d.fechaHora,confirmadoEn:serverTimestamp(),...(docente?{estado:"pendiente"}:{})});
  });
}
