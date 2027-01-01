// Firebase-authenticated, per-teacher encrypted credentials. No shared API fallback.
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json;charset=UTF-8","Cache-Control":"no-store"}});
const providerNames=["gemini","groq","openai"];
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a)));
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function docente(request,env){
 const token=request.headers.get("Authorization")?.match(/^Bearer ([^\s]+)$/)?.[1];
 if(!token||token.length>10000)return null;
 const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="+encodeURIComponent(env.FIREBASE_API_KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken:token}),signal:AbortSignal.timeout(12000)});
 if(!r.ok)return null;const u=(await r.json()).users?.[0];if(!u?.localId||u.disabled)return null;
 const p=await fetch("https://firestore.googleapis.com/v1/projects/"+encodeURIComponent(env.FIREBASE_PROJECT_ID)+"/databases/(default)/documents/usuarios/"+encodeURIComponent(u.localId),{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(12000)});
 if(!p.ok)return null;const f=(await p.json()).fields||{};return f.rol?.stringValue==="profesor"&&(!f.activo||f.activo.booleanValue===true)&&(!f.suspendido||f.suspendido.booleanValue===false)?u.localId:null;
}
async function master(env){
 if(!env.LIYA_AI_DB||!env.LIYA_AI_MASTER_KEY)return null;
 try{const raw=bytes(env.LIYA_AI_MASTER_KEY);return raw.length===32?await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]):null;}catch{return null;}
}
const aad=(uid,p,m)=>enc.encode(JSON.stringify(["liya-ai-v1",uid,p,m]));
async function seal(k,uid,p,m,plain){const iv=crypto.getRandomValues(new Uint8Array(12));return {iv:b64(iv),ciphertext:b64(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(uid,p,m)},k,enc.encode(plain)))};}
async function unseal(k,uid,p,row){return dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes(row.iv),additionalData:aad(uid,p,row.model)},k,bytes(row.ciphertext)));}
const modelOK=m=>typeof m==="string"&&/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(m)&&!m.includes("..");
function vendor(p,key){return p==="gemini"?{base:"https://generativelanguage.googleapis.com/v1beta/models/",headers:{"x-goog-api-key":key}}:{base:p==="groq"?"https://api.groq.com/openai/v1/":"https://api.openai.com/v1/",headers:{Authorization:"Bearer "+key}};}
async function verify(p,key,model){const v=vendor(p,key);const endpoint=p==="groq"?v.base+"models":v.base+(p==="gemini"?"":"models/")+encodeURIComponent(model);const r=await fetch(endpoint,{headers:v.headers,signal:AbortSignal.timeout(15000)});if(p==="groq"&&r.ok){const data=await r.json();return data.data?.some(x=>x.id===model)?200:404;}return r.status;}
const vendorError=status=>json({error:status===429?"Cuota agotada / Provider quota exhausted":status===401||status===403?"Clave inválida o acceso denegado / Invalid key or access":status===404?"Modelo no disponible / Model unavailable":"Error del proveedor / Provider error "+status},status===429?429:422);
export async function manejarIA(request,env){
 try{
 const origin=request.headers.get("Origin");if(origin&&origin!==new URL(request.url).origin)return json({error:"Origin not allowed"},403);
 const uid=await docente(request,env);if(!uid)return json({error:"Solo docentes activos / Authorized faculty only"},403);
 const k=await master(env);if(!k)return json({error:"Cloudflare: configurar LIYA_AI_DB y LIYA_AI_MASTER_KEY. La plantilla local sigue disponible."},503);
 const db=env.LIYA_AI_DB;
 if(request.method==="GET"){
  const {results}=await db.prepare("SELECT provider,model FROM liya_ai_credentials WHERE uid=?").bind(uid).all();
  return json({providers:Object.fromEntries(providerNames.map(p=>{const row=results.find(r=>r.provider===p);return [p,{configured:!!row,model:row?.model||""}];}))});
 }
 if(!["PUT","DELETE","POST"].includes(request.method))return json({error:"Method not allowed"},405);
 if(Number(request.headers.get("Content-Length")||0)>12000)return json({error:"Request too large"},413);
 const raw=await request.text();if(raw.length>12000)return json({error:"Request too large"},413);
 let d;try{d=JSON.parse(raw);}catch{return json({error:"Invalid JSON"},400);}
 const p=d?.provider;if(!providerNames.includes(p))return json({error:"Proveedor no válido / Invalid provider"},400);
 if(request.method==="DELETE"){await db.prepare("DELETE FROM liya_ai_credentials WHERE uid=? AND provider=?").bind(uid,p).run();return json({ok:true});}
 if(request.method==="PUT"){
  const key=typeof d.key==="string"?d.key.trim():"",model=d.model;
  if(!key||key.length>1024||/\s/.test(key)||!modelOK(model))return json({error:"Escribe una clave y un modelo válidos / Enter a valid key and model"},400);
  const s=await verify(p,key,model);if(s!==200)return vendorError(s);
  const encrypted=await seal(k,uid,p,model,key);
  await db.prepare("INSERT INTO liya_ai_credentials(uid,provider,model,iv,ciphertext,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(uid,provider) DO UPDATE SET model=excluded.model,iv=excluded.iv,ciphertext=excluded.ciphertext,updated_at=excluded.updated_at").bind(uid,p,model,encrypted.iv,encrypted.ciphertext,new Date().toISOString()).run();return json({ok:true,model});
 }
 const row=await db.prepare("SELECT model,iv,ciphertext FROM liya_ai_credentials WHERE uid=? AND provider=?").bind(uid,p).first();
 if(!row)return json({error:"Configura tu propia clave / Configure your own key first"},422);
 const key=await unseal(k,uid,p,row);
 if(d.action==="test"){const s=await verify(p,key,row.model);return s===200?json({ok:true,model:row.model}):vendorError(s);}
 if(typeof d.tema!=="string"||!d.tema.trim())return json({error:"Tema obligatorio / Topic required"},400);
 const prompt="Create original, age-appropriate and accurate language teaching material in Markdown, with ## headings, exercises and answer key where relevant. Do not include personal data or copyrighted excerpts. Review before publication.\n"+["idioma","nivel","tipo","tema","extra","acento"].map(f=>f+": "+String(d[f]||"").slice(0,f==="extra"?1500:200)).join("\n");
 const v=vendor(p,key),endpoint=p==="gemini"?v.base+encodeURIComponent(row.model)+":generateContent":v.base+"chat/completions";
 const body=p==="gemini"?{contents:[{parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:2500}}:{model:row.model,messages:[{role:"user",content:prompt}],max_completion_tokens:2500};
 const r=await fetch(endpoint,{method:"POST",headers:{...v.headers,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(45000)});
 if(!r.ok)return vendorError(r.status);
 const out=await r.json(),result=p==="gemini"?out.candidates?.[0]?.content?.parts?.map(x=>x.text||"").join("\n"):out.choices?.[0]?.message?.content;
 return typeof result==="string"&&result.trim()?json({text:result.slice(0,40000)}):json({error:"Sin respuesta / No material generated"},502);
 }catch{return json({error:"No se pudo completar la operación IA. Revisa conexión, configuración D1 o credenciales. / AI operation failed."},502);}
}
