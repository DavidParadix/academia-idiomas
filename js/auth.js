// LIYA: autenticar y verificar perfil por UID antes de consultar colecciones.
import { auth, db } from "./firebase-config.js";
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const RUTAS_POR_ROL = {admin:"panel/admin.html",profesor:"panel/profesor.html",estudiante:"panel/estudiante.html"};
function limite(p, ms, mensaje) {
  let timer;
  return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(mensaje)),ms);})]).finally(()=>clearTimeout(timer));
}
async function perfilDe(user) {
  const snap = await limite(getDoc(doc(db,"usuarios",user.uid)),15000,"Firestore no respondió al consultar usuarios/{UID}. Comprueba conexión y reglas.");
  if (!snap.exists()) throw new Error("No existe usuarios/{UID de Authentication}. Revisa el ID del documento en Firebase.");
  const perfil = snap.data();
  if (perfil.uid && perfil.uid !== user.uid) throw new Error("El UID del perfil no coincide con Authentication.");
  if (perfil.activo === false || perfil.suspendido === true) throw new Error("Tu cuenta está inactiva. Contacta al administrador.");
  if (!RUTAS_POR_ROL[perfil.rol]) throw new Error("Rol no reconocido. Debe ser admin, profesor o estudiante.");
  return perfil;
}
export async function iniciarSesion(email,password) {
  const cred=await signInWithEmailAndPassword(auth,email,password);
  try {
    const perfil=await perfilDe(cred.user);
    window.location.href=new URL(RUTAS_POR_ROL[perfil.rol],new URL("../",import.meta.url)).href;
  } catch(err) {
    // No dejar una sesión sin perfil válido.
    await signOut(auth).catch(()=>{});
    throw err;
  }
}
let verificacion = null;
export function protegerPanel(rolesPermitidos=[]) {
  if (verificacion) return verificacion;
  verificacion = (async()=>{
    try {
      await limite(auth.authStateReady(),15000,"Authentication no respondió. Revisa internet y la configuración del navegador.");
      const user=auth.currentUser;
      if(!user) { window.location.replace(new URL("../index.html",import.meta.url).href); return null; }
      const perfil=await perfilDe(user);
      if(!rolesPermitidos.includes(perfil.rol)) {
        window.location.replace(new URL(RUTAS_POR_ROL[perfil.rol],new URL("../",import.meta.url)).href);
        return null;
      }
      onAuthStateChanged(auth,u=>{
        if (!u || u.uid!==user.uid) window.location.replace(new URL("../index.html",import.meta.url).href);
      },err=>window.LIYACarga?.error("Authentication: "+err.message));
      window.LIYACarga?.sesion();
      return {user,perfil};
    } catch(err) {
      console.error("[LIYA] Sesión:",err);
      window.LIYACarga?.error("No se pudo verificar la sesión: "+(err.code?err.code+" · ":"")+err.message);
      return null;
    }
  })();
  return verificacion;
}
export async function cerrarSesion() {
  try { await signOut(auth); window.location.replace(new URL("../index.html",import.meta.url).href); }
  catch(err){ window.LIYACarga?.error("No se pudo cerrar sesión: "+err.message); }
}
