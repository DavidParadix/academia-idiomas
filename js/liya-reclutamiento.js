import {db} from "./firebase-config.js";
import {collection,doc,addDoc,updateDoc,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {$,esc,link,card,btn,input,watch,action,url} from "./liya-ui.js";
const service="LIYA Educator Selection & Recruitment";
const stages=[["revision","Profile review / Revisión de perfil"],["entrevista","Interview / Entrevista"],["preseleccionado","Shortlisted / Preselección"],["presentado","Presented / Presentado"],["vinculado","Selected / Seleccionado"],["descartado","Not selected / Descartado"]];
export function activarReclutamiento(){
 const root=$("liya-reclutamiento");
 root.innerHTML=`<h3 class="text-xl font-semibold text-yana-navy">LIYA Educator Selection &amp; Recruitment</h3><p class="text-sm">Institutional teacher selection / Selección de docentes para instituciones. Gestiona perfiles, entrevistas, preselección y presentación de candidatos. No crea cuentas de acceso automáticamente.</p>
 <label class="block font-semibold">Recruitment request / Solicitud institucional<select data-request class="${input}"></select></label><div data-details class="text-sm"></div>
 <div data-work hidden class="grid gap-5 lg:grid-cols-2">
 <form class="space-y-3"><h4 class="font-bold">Candidate / Candidato</h4><input name="editId" type="hidden">
 <label class="block">Full name / Nombre<input name="nombre" required maxlength="160" class="${input}"></label>
 <label class="block">Professional contact (optional) / Contacto profesional<input name="contacto" maxlength="180" class="${input}"></label>
 <label class="block">CV / Portfolio (private HTTPS link)<input name="cv" type="url" maxlength="2000" class="${input}"></label>
 <label class="block">Profile, experience & fit / Perfil, experiencia y afinidad<textarea name="perfil" required maxlength="3000" rows="4" class="${input}"></textarea></label>
 <label class="block">Interview date / Fecha de entrevista<input name="entrevista" type="date" class="${input}"></label>
 <label class="block">Stage / Etapa<select name="etapa" class="${input}">${stages.map(([a,b])=>`<option value="${a}">${b}</option>`).join("")}</select></label>
 <label class="block">Interview notes & evaluation / Notas y evaluación<textarea name="notas" maxlength="4000" rows="4" class="${input}"></textarea></label>
 <div class="flex flex-wrap gap-2"><button class="${btn}">Save candidate / Guardar candidato</button><button type="button" data-new class="underline">New / Nuevo</button></div><p role="status" aria-live="polite"></p></form>
 <div class="space-y-3"><h4 class="font-bold">Candidates / Candidatos</h4><input data-search class="${input}" placeholder="Search name or profile / Buscar"><select data-filter class="${input}"><option value="">All stages / Todas las etapas</option>${stages.map(([a,b])=>`<option value="${a}">${b}</option>`).join("")}</select><label class="flex items-center gap-2"><input type="checkbox" data-archive> Show archived / Ver archivados</label><div data-list class="space-y-2"></div></div></div>`;
 const req=root.querySelector("[data-request]"),form=root.querySelector("form"),list=root.querySelector("[data-list]"),details=root.querySelector("[data-details]"),work=root.querySelector("[data-work]"),status=root.querySelector("[role=status]");
 const field=n=>form.elements.namedItem(n);
 let requests=[],candidates=[],saving=false;
 function clear(){form.reset();field("editId").value="";status.textContent="";}
 function render(){const selected=requests.find(x=>x.id===req.value);work.hidden=!selected;work.style.display=selected?"grid":"none";details.replaceChildren();if(!selected){list.replaceChildren();return;}
 const r=selected.reclutamiento||{};details.textContent=[selected.institucion,selected.ciudad,selected.necesidades,r.vacantes?"Vacancies / Vacantes: "+r.vacantes:"",r.perfil,r.modalidad,r.fechaObjetivo].filter(Boolean).join(" · ");
 const q=root.querySelector("[data-search]").value.toLowerCase().trim(),f=root.querySelector("[data-filter]").value,all=root.querySelector("[data-archive]").checked;
 list.replaceChildren();const filtered=candidates.filter(c=>c.solicitudId===selected.id&&(!c.archivado||all)&&(!f||c.etapa===f)&&(!q||[c.nombre,c.perfil,c.contacto].join(" ").toLowerCase().includes(q)));
 if(!filtered.length)list.textContent="No candidates / Sin candidatos.";
 for(const c of filtered){const item=document.createElement("article");item.className=card;item.innerHTML='<strong>'+esc(c.nombre)+'</strong><p class="font-semibold">'+esc(stages.find(x=>x[0]===c.etapa)?.[1]||"")+(c.archivado?" · Archived / Archivado":"")+'</p><p class="whitespace-pre-wrap">'+esc(c.perfil)+'</p><p>'+esc(c.contacto||"")+' · '+esc(c.entrevista||"—")+'</p><p class="whitespace-pre-wrap">'+esc(c.notas||"")+'</p>'+link(c.cv,"CV / Portfolio")+'<div class="flex gap-2"><button type="button" data-edit class="'+btn+'">Edit / Editar</button><button type="button" data-del class="underline text-rose-700">'+(c.archivado?"Restore / Restaurar":"Archive / Archivar")+'</button></div>';
 item.querySelector("[data-edit]").onclick=()=>{clear();field("editId").value=c.id;for(const n of ["nombre","contacto","cv","perfil","entrevista","etapa","notas"])field(n).value=c[n]||"";form.scrollIntoView({behavior:"smooth",block:"center"});};
 item.querySelector("[data-del]").onclick=()=>{if(confirm("Change archive status / ¿Cambiar estado de archivo?"))action(item.querySelector("[data-del]"),()=>updateDoc(doc(db,"candidatos_docentes",c.id),{archivado:!c.archivado,actualizadoEn:serverTimestamp()}),status);};list.append(item);}
 }
 req.onchange=()=>{clear();render();};root.querySelector("[data-search]").oninput=render;root.querySelector("[data-filter]").onchange=render;root.querySelector("[data-archive]").onchange=render;root.querySelector("[data-new]").onclick=clear;
 form.onsubmit=e=>{e.preventDefault();if(saving)return;saving=true;const selected=req.value;req.disabled=true;action(form.querySelector("button"),async()=>{try{const edit=field("editId").value;const d={solicitudId:selected,actualizadoEn:serverTimestamp()};for(const n of ["nombre","contacto","cv","perfil","entrevista","etapa","notas"])d[n]=field(n).value.trim();if(!selected||!d.nombre||!d.perfil||!stages.some(x=>x[0]===d.etapa)||d.cv&&!url(d.cv))throw Error("Check required fields and HTTPS link / Revisa campos y enlace HTTPS");if(edit)await updateDoc(doc(db,"candidatos_docentes",edit),d);else await addDoc(collection(db,"candidatos_docentes"),{...d,archivado:false,creadoEn:serverTimestamp()});clear();}finally{saving=false;req.disabled=false;}},status);};
 watch("candidatos_docentes",[],xs=>{candidates=xs;render();},list);
 return xs=>{requests=xs.filter(x=>x.paqueteInstitucional===service);const prev=req.value;req.replaceChildren(new Option("Select a recruitment request / Seleccionar solicitud",""),...requests.map(x=>new Option((x.institucion||"Institution")+" · "+(x.ciudad||"")+" · "+(x.estado||"nueva"),x.id)));req.value=requests.some(x=>x.id===prev)?prev:"";render();};
}
