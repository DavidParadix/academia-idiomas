import {auth,db} from "./firebase-config.js";
import {collection,doc,getDoc,getDocs,setDoc,addDoc,updateDoc,deleteDoc,query,where,onSnapshot,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
export const $=id=>document.getElementById(id);
export const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const url=v=>{try{const u=new URL(v);return u.protocol==="https:"?u.href:"";}catch{return "";}};
export const link=(v,label="Open resource / Abrir recurso")=>url(v)?'<a class="underline font-semibold text-yana-navy" target="_blank" rel="noopener noreferrer" href="'+esc(url(v))+'">'+esc(label)+'</a>':"";
export const plain=v=>new DOMParser().parseFromString(String(v||""),"text/html").body.textContent||"";
export const date=v=>v?.toDate?.().toLocaleString()||"—";
export const card="border border-yana-gold/50 bg-[#FAF7F0] rounded-2xl p-4 space-y-2";
export const btn="bg-yana-navy text-yana-gold font-semibold px-4 py-2 rounded-full text-xs";
export const input="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-sm";
export const rows=s=>s.docs.map(d=>({id:d.id,...d.data()}));
export const watch=(col,filters,cb,element)=>onSnapshot(query(collection(db,col),...filters),s=>cb(rows(s)),e=>{if(element)element.textContent="Error: "+e.message;});
export function download(name,content,type="text/plain"){const u=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);}
export function media(v,type){return typeof v==="string"&&new RegExp("^data:"+type+"\\/(webm|mp4|mpeg|ogg|wav|x-wav|aac|m4a|jpeg|png|gif|webp)(?:;codecs=[^;,]+)?;base64,[A-Za-z0-9+/=]+$","i").test(v)?'<'+(type==="image"?"img":type)+' '+(type==="image"?"":"controls ")+'class="max-w-full rounded-xl" src="'+esc(v)+'" '+(type==="image"?'alt="Material"':"")+'></'+(type==="image"?"img":type)+'>':"";}
export async function action(el,fn,msg){el.disabled=true;try{await fn();if(msg)msg.textContent="Guardado / Saved";}catch(e){if(msg)msg.textContent="Error: "+e.message;else alert(e.message);}finally{el.disabled=false;}}
export function cumple(v){if(!/^\d\d-\d\d$/.test(v||""))return "";const now=new Date();for(let i=0;i<=7;i++){const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()+i);if(v===String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"))return i===0?"🎂 Birthday today / Cumpleaños hoy":"🎂 Birthday in "+i+" days / Cumpleaños en "+i+" días";}return "";}
export function socialText(d,nombre){return '<div class="'+card+'"><strong>'+esc(nombre||d.estudianteId)+'</strong><p class="whitespace-pre-wrap">'+esc(d.estadoTexto||"")+'</p><p class="font-semibold text-amber-800">'+esc(cumple(d.cumpleanos))+'</p></div>';}
export function alumnoSocial(user){
  const root=$("liya-social");if(!root)return;
  root.innerHTML='<h2 class="text-xl font-semibold">My status & birthday / Mi estado y cumpleaños</h2><p class="text-sm">Visible only to your assigned teacher and administration / Solo docente asignado y administración.</p><form class="space-y-3"><label>My status / Mi estado<textarea maxlength="160" class="'+input+'" rows="2" name="status"></textarea></label><label>Birthday (MM-DD, optional) / Cumpleaños<input class="'+input+'" name="birthday" placeholder="05-24" maxlength="5"></label><button class="'+btn+'">Save / Guardar</button><p role="status"></p></form><div data-birthday></div>';
  const form=root.querySelector("form"),ref=doc(db,"perfiles_sociales",user.uid);
  onSnapshot(ref,s=>{if(s.exists()){const d=s.data();form.elements.namedItem("status").value=d.estadoTexto||"";form.elements.namedItem("birthday").value=d.cumpleanos||"";root.querySelector("[data-birthday]").textContent=cumple(d.cumpleanos);}},e=>root.querySelector("[role=status]").textContent=e.message);
  form.onsubmit=e=>{e.preventDefault();action(form.querySelector("button"),async()=>{const v=form.elements.namedItem("birthday").value.trim();if(v&&!/^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(v))throw Error("Use MM-DD");if(v){const [m,d]=v.split("-").map(Number);if(new Date(2000,m-1,d).getMonth()!==m-1)throw Error("Fecha inválida");}await setDoc(ref,{estudianteId:user.uid,estadoTexto:form.elements.namedItem("status").value.trim(),cumpleanos:v,actualizadoEn:serverTimestamp()});},root.querySelector("[role=status]"));};
}
// Preserve safe formatting without executing saved HTML or attaching event handlers.
export function rich(v){
 const src=new DOMParser().parseFromString(String(v||""),"text/html");
 const out=document.createElement("div"),allowed=new Set(["P","DIV","BR","STRONG","B","EM","I","U","UL","OL","LI","H1","H2","H3","H4","TABLE","THEAD","TBODY","TR","TH","TD","BLOCKQUOTE","PRE","SPAN","A","IMG"]);
 function copy(n,root){if(n.nodeType===3){root.append(document.createTextNode(n.textContent));return;}if(n.nodeType!==1||["SCRIPT","STYLE","IFRAME","OBJECT","EMBED","SVG","FORM"].includes(n.tagName))return;
  if(!allowed.has(n.tagName)){n.childNodes.forEach(x=>copy(x,root));return;}
  if(n.tagName==="IMG"){const u=n.getAttribute("src");if(!/^data:image\/(jpeg|png|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(u||""))return;const e=document.createElement("img");e.src=u;e.alt="Material";e.className="max-w-full rounded-xl";root.append(e);return;}
  const e=document.createElement(n.tagName.toLowerCase());if(n.tagName==="A"){const u=url(n.getAttribute("href"));if(u){e.href=u;e.target="_blank";e.rel="noopener noreferrer";}}n.childNodes.forEach(x=>copy(x,e));root.append(e);
 }src.body.childNodes.forEach(n=>copy(n,out));return out.innerHTML;
}
