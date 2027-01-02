import {doc,getDocFromServer,runTransaction,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {SEO_DEFAULT,SEO_FIELDS,normalizeSeo,validateSeo,safeImagePath,seoRobots,canonicalOrigin} from "./liya-seo-core.mjs";

export function initSeoAdmin({db,auth,user}) {
  const $=id=>document.getElementById(id);
  const section=$("vista-seo"),form=$("seo-form"),fieldset=$("seo-fields"),status=$("seo-load-state");
  if(!section||!form||!user) return;
  const ref=doc(db,"seo_publico","home");
  const controls=Object.fromEntries(SEO_FIELDS.map(k=>[k,$("seo-"+k)]));
  const tr=(en,es)=>document.documentElement.lang==="es"?es:en;
  let loaded=false,busy=false,dirty=false,saved={...SEO_DEFAULT},revision=null,canonical=canonicalOrigin(location.origin)+"/";
  function setStatus(en,es,state="info"){status.textContent=tr(en,es);status.dataset.state=state;}
  function showCanonical(value) {
    canonical=canonicalOrigin(value,location.origin)+"/";
    $("seo-canonical").textContent=canonical;
    $("seo-preview-url").textContent=canonical;
    $("seo-sitemap-link").href=new URL("sitemap.xml",canonical).href;
    $("seo-robots-link").href=new URL("robots.txt",canonical).href;
  }
  function fromForm() {
    return Object.fromEntries(SEO_FIELDS.map(k=>[k,k==="indexable"?controls[k].checked:controls[k].value.trim().replace(/\s+/g," ")]));
  }
  function fill(data) {
    const config=normalizeSeo(data);
    for(const k of SEO_FIELDS) {if(k==="indexable")controls[k].checked=config[k];else controls[k].value=config[k];}
    preview();
  }
  function preview(){
    const raw=fromForm(),c=normalizeSeo(raw);
    $("seo-preview-title").textContent=raw.title||tr("Your SEO title","Tu título SEO");
    $("seo-preview-desc").textContent=raw.description||tr("Your page description","La descripción de tu página");
    $("seo-title-meter").textContent=raw.title.length+"/120";
    $("seo-description-meter").textContent=raw.description.length+"/320";
    $("seo-social-preview-title").textContent=raw.socialTitle||raw.title;
    $("seo-social-preview-desc").textContent=raw.socialDescription||raw.description;
    const image=safeImagePath(raw.imagePath)?raw.imagePath:SEO_DEFAULT.imagePath;
    if($("seo-preview-image").getAttribute("src")!==image)$("seo-preview-image").src=image;
    const norm=x=>x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/&/g,"and").replace(/\s+/g," ");
    const phrase=norm(raw.focusPhrase);
    const checks=[
      [raw.title.length>=35&&raw.title.length<=65,"Title length is concise","Longitud orientativa del título"],
      [raw.description.length>=90&&raw.description.length<=160,"Description length is concise","Longitud orientativa de la descripción"],
      [!!phrase&&(norm(raw.title).includes(phrase)||norm(raw.description).includes(phrase)),"Focus phrase appears in title or description","Frase clave en el título o descripción"],
      [safeImagePath(raw.imagePath),"Social image path has a valid format","Ruta de imagen con formato válido"],
      [c.indexable,"Homepage indexing is enabled","Indexación de inicio habilitada"]
    ];
    const list=$("seo-checklist");list.replaceChildren();
    for(const [ok,en,es] of checks){
      const li=document.createElement("li"),mark=document.createElement("span"),label=document.createElement("span");
      mark.className="seo-check-dot"+(ok?"":" review");mark.textContent=ok?"✓":"!";
      mark.setAttribute("aria-label",ok?tr("OK","Correcto"):tr("Review","Revisar"));
      label.textContent=tr(en,es);li.append(mark,label);list.append(li);
    }
  }
  function revisionOf(snap) {const v=snap.data()?.actualizadoEn; return v?String(v.seconds)+":"+String(v.nanoseconds):"none";}
  function setBusy(value) {busy=value;fieldset.disabled=busy||!loaded;$("seo-reload").disabled=busy;}
  function isSessionValid(){return auth.currentUser?.uid===user.uid;}
  async function load(force=false){
    if(busy||(!force&&loaded))return;
    if(force&&dirty&&!confirm(tr("Discard unsaved SEO changes?","¿Descartar los cambios SEO sin guardar?")))return;
    if(!isSessionValid())return;
    setBusy(true);setStatus("Loading SEO settings…","Cargando configuración SEO…");
    try{
      const snap=await getDocFromServer(ref);
      if(!isSessionValid())throw new Error("Session changed / Sesión modificada");
      if(snap.exists()&&validateSeo(snap.data()).length)throw new Error("Invalid saved SEO settings / Configuración SEO guardada inválida");
      saved=snap.exists()?normalizeSeo(snap.data()):{...SEO_DEFAULT};
      revision=snap.exists()?revisionOf(snap):null;
      fill(saved);loaded=true;dirty=false;
      const updated=snap.data()?.actualizadoEn?.toDate?.();
      $("seo-updated").textContent=updated?updated.toLocaleString(tr("en-US","es-EC"),{timeZone:"America/Guayaquil"}):"—";
      setStatus(snap.exists()?"Saved settings loaded.":"No custom settings yet. Suggested values are ready to publish.",snap.exists()?"Configuración guardada cargada.":"Aún no hay configuración personalizada. Los valores sugeridos están listos para publicar.","success");
    } catch(e) {
      loaded=false;setStatus("Could not load SEO settings: "+e.message,"No se pudo cargar la configuración SEO: "+e.message,"error");
    } finally {setBusy(false);}
  }
  async function checkPublished(){
    if(busy||!loaded)return;
    const btn=$("seo-check-live"),result=$("seo-live-status");
    btn.disabled=true;result.textContent=tr("Checking public HTML and sitemap…","Comprobando HTML público y sitemap…");
    try{
      const root=await fetch(new URL("/",location.origin),{cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(12000)});
      if(!root.ok)throw new Error("HTTP "+root.status);
      const applied=root.headers.get("X-LIYA-SEO");
      const page=new DOMParser().parseFromString(await root.text(),"text/html");
      const canonicalTag=page.querySelector('link[rel="canonical"]')?.getAttribute("href");
      if(canonicalTag)showCanonical(canonicalTag);
      const meta=(n,a="name")=>page.querySelector('meta['+a+'="'+n+'"]')?.getAttribute("content")||"";
      if(!applied||!["configured","default"].includes(applied)) throw new Error(tr("Worker SEO is not active or Firebase could not be read. Check routing and rules.","El Worker SEO no está activo o no pudo leer Firebase. Revisa las rutas y reglas.")+" ("+(applied||"no header")+")");
      if(revision!==null&&applied!=="configured")throw new Error(tr("Saved settings have not reached the Worker yet. Retry in one minute.","La configuración guardada aún no llega al Worker. Reintenta en un minuto."));
      const expected=saved;
      const same=page.title===expected.title&&meta("description")===expected.description&&meta("robots")===seoRobots(expected)
        &&meta("og:title","property")===(expected.socialTitle||expected.title)
        &&meta("og:description","property")===(expected.socialDescription||expected.description)
        &&meta("og:image","property")===new URL(expected.imagePath,canonical).href
        &&meta("google-site-verification")===expected.googleVerification;
      if(!same)throw new Error(tr("The public HTML differs from the saved settings. Retry after 60 seconds or check deployment.","El HTML público difiere de lo guardado. Reintenta después de 60 segundos o revisa el despliegue."));
      const [sitemap,robots,favicon]=await Promise.all([
        fetch("/sitemap.xml",{cache:"no-store",credentials:"omit"}),
        fetch("/robots.txt",{cache:"no-store",credentials:"omit"}),
        fetch("/assets/liya-favicon.png",{cache:"no-store",credentials:"omit",method:"HEAD"})
      ]);
      if(!sitemap.ok||!robots.ok||!favicon.ok)throw new Error(tr("Sitemap, robots or favicon is not available.","Sitemap, robots o favicon no disponible."));
      const xml=new DOMParser().parseFromString(await sitemap.text(),"application/xml");
      const locs=[...xml.querySelectorAll("loc")].map(x=>x.textContent);
      if(xml.querySelector("parsererror")||!xml.documentElement||xml.documentElement.localName!=="urlset"||(expected.indexable?!locs.includes(canonical):locs.length!==0)||!(await robots.text()).includes("Sitemap: "+canonical+"sitemap.xml"))throw new Error(tr("Sitemap or robots is inconsistent.","El sitemap o robots no es coherente."));
      if(!String(favicon.headers.get("Content-Type")).includes("image/"))throw new Error(tr("Favicon is not an image.","El favicon no es una imagen."));
      result.textContent=tr("✓ Published HTML, sitemap, robots and favicon verified. This does not mean Google has indexed the site.","✓ HTML publicado, sitemap, robots y favicon verificados. Esto no significa que Google ya haya indexado el sitio.");
    }catch(e){result.textContent=tr("Review: ","Revisar: ")+e.message;}
    finally{btn.disabled=false;}
  }
  showCanonical(location.origin);
  fill(saved);
  section.addEventListener("input",e=>{if(e.target.closest("#seo-form")){dirty=true;preview();}});
  document.querySelectorAll('[data-tab="seo"]').forEach(btn=>btn.addEventListener("click",()=>load()));
  $("seo-reload").addEventListener("click",()=>load(true));
  $("seo-defaults").addEventListener("click",()=>{if(!busy&&loaded){if(!confirm(tr("Load suggested values as a draft? Nothing is published until you save.","¿Cargar los valores sugeridos como borrador? No se publicará nada hasta guardar.")))return;fill(SEO_DEFAULT);dirty=true;}});
  $("seo-check-live").addEventListener("click",checkPublished);
  $("btn-language")?.addEventListener("click",()=>queueMicrotask(preview));
  form.addEventListener("submit",async e=>{
    e.preventDefault();if(!loaded||busy||!isSessionValid())return;
    const config=fromForm(),errs=validateSeo(config);
    if(errs.length){
      setStatus("Review these fields: "+errs.join(", "),"Revisa estos campos: "+errs.join(", "),"error");
      controls[errs[0]]?.focus();return;
    }
    if(!config.indexable&&saved.indexable&&!confirm(tr("Disable indexing for the homepage? Search visibility may be affected.","¿Desactivar la indexación de la página principal? Puede afectar su visibilidad en los buscadores.")))return;
    setBusy(true);setStatus("Publishing SEO settings…","Publicando configuración SEO…");
    try{
      const img=await fetch(config.imagePath,{method:"HEAD",credentials:"omit",signal:AbortSignal.timeout(10000)});
      if(!img.ok||!String(img.headers.get("Content-Type")).includes("image/"))throw new Error(tr("Social image does not exist or is not an image.","La imagen de redes no existe o no es una imagen."));
      if(!isSessionValid())throw new Error("Session changed / Sesión modificada");
      await runTransaction(db,async tx=>{
        const snap=await tx.get(ref);
        const currentRevision=snap.exists()?revisionOf(snap):null;
        if(currentRevision!==revision)throw new Error(tr("Settings changed in another session. Reload before saving.","La configuración cambió en otra sesión. Recárgala antes de guardar."));
        tx.set(ref,{...config,actualizadoEn:serverTimestamp()});
      });
      // Read the server revision to prevent accidental overwrite in a second session.
      const updated=await getDocFromServer(ref);
      saved=normalizeSeo(updated.data());revision=revisionOf(updated);fill(saved);dirty=false;
      $("seo-updated").textContent=updated.data()?.actualizadoEn?.toDate?.()?.toLocaleString(tr("en-US","es-EC"),{timeZone:"America/Guayaquil"})||"—";
      setStatus("SEO saved in Firestore. Allow up to 60 seconds, then check published HTML.","SEO guardado en Firestore. Espera hasta 60 segundos y comprueba el HTML publicado.","success");
      $("seo-live-status").textContent=tr("Not yet checked after this save.","Pendiente de comprobar después de guardar.");
    }catch(err){setStatus("SEO could not be confirmed: "+err.message,"No se pudo confirmar el SEO: "+err.message,"error");}
    finally{setBusy(false);}
  });
}
