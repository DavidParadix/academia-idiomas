// LIYA PayPhone - Worker backend. No financial secrets are exposed to the browser.
const PROVIDER = "https://pay.payphonetodoesposible.com";
const API_VERSION = "2026.12.31-payphone1";
const INTENT = "payphone_intentos";
const VALID_REF = /^LIYA-[a-f0-9]{32}$/;
class ErrorAPI extends Error {
  constructor(status, message, code = "ERROR") { super(message); this.status = status; this.code = code; }
}
const fail = (status,message,code) => {throw new ErrorAPI(status,message,code);};
const ahora = () => new Date();
let sesionBackend;

function json(data,status=200) {
  return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
}
function redir(url) {
  return new Response(null,{status:303,headers:{Location:url,"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}});
}
function origen(env) {
  try {
    const u=new URL(env.APP_ORIGIN);
    if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash)throw Error();
    return u.origin;
  }catch{fail(503,"Falta configurar APP_ORIGIN (dominio HTTPS).","CONFIG");}
}
const requeridos=["APP_ORIGIN","FIREBASE_PROJECT_ID","FIREBASE_API_KEY","FIREBASE_BACKEND_EMAIL","FIREBASE_BACKEND_PASSWORD","PAYPHONE_TOKEN","PAYPHONE_STORE_ID","PAYPHONE_MODE","PAYPHONE_TAX_BPS"];
function config(env) {
  if(requeridos.some(k=>typeof env[k]!=="string"||!env[k].trim())||!["test","production"].includes(env.PAYPHONE_MODE))fail(503,"PayPhone todavía no está habilitado. Contacta a la academia.","CONFIG");
  if(!/^[a-z][a-z0-9-]{4,62}$/.test(env.FIREBASE_PROJECT_ID))fail(503,"Configuración Firebase no válida.","CONFIG");
  if(!/^\d{1,5}$/.test(env.PAYPHONE_TAX_BPS)||Number(env.PAYPHONE_TAX_BPS)>10000)fail(503,"Configura el desglose tributario de PayPhone.","CONFIG");
  origen(env);
}
function validarMismoOrigen(req,env) {
  if(req.headers.get("Origin")!==origen(env))fail(403,"Solicitud desde un origen no autorizado.","ORIGIN");
}
async function body(req){
  if(!req.headers.get("Content-Type")?.toLowerCase().includes("application/json"))fail(415,"Se requiere JSON.");
  const raw=await req.text();
  if(raw.length>8192)fail(413,"Solicitud demasiado grande.");
  try{const d=JSON.parse(raw);if(!d||typeof d!=="object"||Array.isArray(d))throw Error();return d;}catch{fail(400,"JSON no válido.");}
}
async function llamar(url,init={},service="servicio") {
  let res;
  try{res=await fetch(url,{...init,redirect:"error",signal:AbortSignal.timeout(14000)});}
  catch{fail(503,"No fue posible conectar con "+service+". Intenta consultar el estado antes de volver a pagar.","UPSTREAM");}
  const data=await res.json().catch(()=>null);
  return {res,data};
}
async function identity(env,action,payload){
  const {res,data}=await llamar("https://identitytoolkit.googleapis.com/v1/accounts:"+action+"?key="+encodeURIComponent(env.FIREBASE_API_KEY),{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)
  },"Firebase Authentication");
  if(!res.ok||!data)fail(action==="lookup"?401:503,action==="lookup"?"Sesión inválida. Ingresa de nuevo.":"La cuenta técnica de PayPhone no está configurada correctamente.", "AUTH");
  return data;
}
function firestoreBase(env){return "https://firestore.googleapis.com/v1/projects/"+env.FIREBASE_PROJECT_ID+"/databases/(default)/documents";}
function nombre(env,collection,id){return "projects/"+env.FIREBASE_PROJECT_ID+"/databases/(default)/documents/"+collection+"/"+id;}
function campo(v) {
  if(v instanceof Date)return {timestampValue:v.toISOString()};
  if(v===null)return {nullValue:null};
  if(typeof v==="string")return {stringValue:v};
  if(typeof v==="boolean")return {booleanValue:v};
  if(Number.isSafeInteger(v))return {integerValue:String(v)};
  if(typeof v==="number"&&Number.isFinite(v))return {doubleValue:v};
  throw new Error("Tipo de campo no compatible");
}
function fields(data){return Object.fromEntries(Object.entries(data).map(([k,v])=>[k,campo(v)]));}
function decode(v){
  if(!v)return undefined;
  if("integerValue" in v)return Number(v.integerValue);
  if("doubleValue" in v)return Number(v.doubleValue);
  if("stringValue" in v)return v.stringValue;
  if("booleanValue" in v)return v.booleanValue;
  if("timestampValue" in v)return new Date(v.timestampValue);
  if("nullValue" in v)return null;
  if("mapValue" in v)return Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,decode(x)]));
  if("arrayValue" in v)return (v.arrayValue.values||[]).map(decode);
}
function unpack(d){return {data:Object.fromEntries(Object.entries(d.fields||{}).map(([k,v])=>[k,decode(v)])),updateTime:d.updateTime};}
async function get(env,token,c,id) {
  if(!id||id.includes("/"))fail(400,"Referencia no válida.");
  const {res,data}=await llamar(firestoreBase(env)+"/"+c+"/"+encodeURIComponent(id),{headers:{Authorization:"Bearer "+token}},"Firestore");
  if(res.status===404)return null;
  if(!res.ok||!data)fail(res.status===401?401:503,"No se pudo leer Firestore. Revisa reglas y sesión.","FIRESTORE");
  return unpack(data);
}
async function commit(env,token,writes) {
  const {res,data}=await llamar(firestoreBase(env)+":commit",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({writes})},"Firestore");
  if(!res.ok||!data)fail([409,412].includes(res.status)||["ALREADY_EXISTS","FAILED_PRECONDITION","ABORTED"].includes(data?.error?.status)?409:503,"No se pudo guardar la operación en Firebase. Consulta su estado antes de pagar nuevamente.","FIRESTORE_WRITE");
  return data;
}
function createWrite(env,c,id,data){return {update:{name:nombre(env,c,id),fields:fields(data)},currentDocument:{exists:false}};}
function updateWrite(env,c,id,data,updateTime){return {update:{name:nombre(env,c,id),fields:fields(data)},updateMask:{fieldPaths:Object.keys(data)},currentDocument:{updateTime}};}
async function updateIntent(env,t,ref,doc,patch){
  const result=await commit(env,t,[updateWrite(env,INTENT,ref,{...patch,actualizadoEn:ahora()},doc.updateTime)]);
  return {data:{...doc.data,...patch,actualizadoEn:ahora()},updateTime:result.writeResults[0].updateTime};
}
async function backendToken(env) {
  const key=env.FIREBASE_PROJECT_ID+"|"+env.FIREBASE_BACKEND_EMAIL;
  if(sesionBackend?.key===key&&sesionBackend.expiresAt>Date.now()+60000)return sesionBackend.token;
  const d=await identity(env,"signInWithPassword",{email:env.FIREBASE_BACKEND_EMAIL,password:env.FIREBASE_BACKEND_PASSWORD,returnSecureToken:true});
  if(!d.idToken||!d.localId)fail(503,"Cuenta técnica no disponible.","CONFIG");
  const perfil=await get(env,d.idToken,"usuarios",d.localId);
  if(!perfil||perfil.data.rol!=="payphone_backend"||perfil.data.activo!==true||perfil.data.suspendido===true)fail(503,"La cuenta técnica requiere el rol payphone_backend y activo=true.","CONFIG");
  sesionBackend={key,token:d.idToken,expiresAt:Date.now()+Math.min(Number(d.expiresIn||3600),3600)*1000};
  return sesionBackend.token;
}
async function identidadEstudiante(req,env){
  const match=req.headers.get("Authorization")?.match(/^Bearer ([^\s]+)$/);
  if(!match||match[1].length>10000)fail(401,"Inicia sesión para continuar.");
  const token=match[1],lookup=await identity(env,"lookup",{idToken:token});
  const user=lookup.users?.[0];
  if(!user?.localId||user.disabled===true)fail(401,"Sesión inválida.");
  const perfil=await get(env,token,"usuarios",user.localId);
  if(!perfil||perfil.data.rol!=="estudiante"||perfil.data.activo===false||perfil.data.suspendido===true||(perfil.data.uid&&perfil.data.uid!==user.localId))fail(403,"Esta cuenta no está habilitada como estudiante.");
  return {uid:user.localId,email:String(user.email||"").slice(0,250),perfil:perfil.data};
}
// Read only the amount approved on the student's own Firestore profile.
export function precioAprobado(p){
  if(p.estadoAprobacionPrecio!=="aprobado"||p.estadoFlujo==="bloqueado_pago"||!(p.pagoHabilitado===true||["habilitado_pago","activo_pagado"].includes(p.estadoFlujo)))fail(403,"El administrador debe aprobar tu precio y habilitar el pago.","PRECIO");
  const precio=p.precioAprobadoUsd??p.precioPersonalizadoUsd;
  if(precio===null||precio===""||precio===undefined)fail(403,"No hay precio aprobado para tu plan.","PRECIO");
  const n=Number(precio),c=Math.round(n*100);
  if(!Number.isFinite(n)||!Number.isSafeInteger(c)||c<1||c>1000000||Math.abs(n*100-c)>0.0001)fail(403,"El precio asignado no es válido. Contacta a administración.","PRECIO");
  if(p.precioPersonalizadoUsd!=null&&p.precioAprobadoUsd!=null&&Math.round(Number(p.precioPersonalizadoUsd)*100)!==c)fail(403,"Los precios del perfil no coinciden. Contacta a administración.","PRECIO");
  return c;
}
// Total already includes any applicable tax. The merchant configures the rate.
export function desglose(total,bps){
  const base=bps===0?total:Math.round(total*10000/(10000+bps));
  return {amount:total,amountWithoutTax:bps===0?total:0,amountWithTax:bps===0?0:base,tax:bps===0?0:total-base,service:0,tip:0};
}
function checkoutUrl(value){
  try{const u=new URL(value);if(u.origin!==PROVIDER||u.username||u.password||!u.pathname.startsWith("/"))throw Error();return u.href;}
  catch{fail(502,"PayPhone no devolvió un enlace de tarjeta válido.","PAYPHONE");}
}
async function payphone(env,path,payload){
  const {res,data}=await llamar(PROVIDER+path,{method:"POST",headers:{Authorization:"Bearer "+env.PAYPHONE_TOKEN,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(payload)},"PayPhone");
  if(!res.ok||!data||typeof data!=="object")fail(502,"PayPhone no aceptó la operación. Consulta la referencia en el portal del comercio.","PAYPHONE");
  return data;
}
async function preparar(req,env){
  validarMismoOrigen(req,env);
  const b=await body(req), student=await identidadEstudiante(req,env), cents=precioAprobado(student.perfil);
  if(b.importeMostrado!==undefined&&(!Number.isFinite(Number(b.importeMostrado))||Math.round(Number(b.importeMostrado)*100)!==cents))fail(409,"El precio de tu plan cambió. Recarga antes de continuar.","PRECIO");
  const token=await backendToken(env);
  const ref="LIYA-"+crypto.randomUUID().replaceAll("-","");
  const concepto=String(student.perfil.paqueteNombre||student.perfil.planAcordado||"LIYA Academy Tuition").slice(0,100);
  const initial={clientTxId:ref,estudianteId:student.uid,estudianteEmail:student.email,estudianteNombre:String(student.perfil.nombre||"").slice(0,200),concepto,montoCentavos:cents,moneda:"USD",modo:env.PAYPHONE_MODE,estado:"preparando",creadoEn:ahora(),actualizadoEn:ahora()};
  const created=await commit(env,token,[createWrite(env,INTENT,ref,initial)]);
  let intent={data:initial,updateTime:created.writeResults[0].updateTime};
  let link;
  try{
    const response=await payphone(env,"/api/button/Prepare",{...desglose(cents,Number(env.PAYPHONE_TAX_BPS)),currency:"USD",clientTransactionId:ref,reference:concepto,storeId:env.PAYPHONE_STORE_ID,responseUrl:origen(env)+"/api/payphone/retorno",cancellationUrl:origen(env)+"/panel/estudiante?payphone=cancelled",lang:"es",timeZone:-5});
    link=checkoutUrl(response.payWithCard||response.payWithCardUrl);
    await updateIntent(env,token,ref,intent,{estado:"preparado",paymentId:String(response.paymentId||"").slice(0,200)});
  }catch(err){
    try{await updateIntent(env,token,ref,intent,{estado:"error_preparacion",motivo:"No se pudo preparar o registrar el enlace."});}catch{}
    throw err;
  }
  return json({ok:true,clientTransactionId:ref,checkoutUrl:link,monto:cents/100,modo:env.PAYPHONE_MODE});
}
function transaccionValida(d,id,ref,intent){
  return Number(d.transactionId)===id&&d.clientTransactionId===ref&&Number(d.amount)===intent.montoCentavos&&String(d.currency).toUpperCase()==="USD";
}
// Finish the previously verified provider response and create a single payment
// record in one Firestore commit. Tests never enter the normal billing queue.
async function finalizar(env,t,ref,intent){
  if(intent.data.estado!=="verificado")return intent;
  const d=intent.data,stamp=ahora(),estado=d.modo==="test"?"prueba_confirmada":"confirmado";
  const writes=[updateWrite(env,INTENT,ref,{estado,actualizadoEn:stamp},intent.updateTime)];
  if(d.modo==="production") writes.push(createWrite(env,"pagos",ref,{
    estudianteId:d.estudianteId,estudianteEmail:d.estudianteEmail,estudianteNombre:d.estudianteNombre,concepto:d.concepto,monto:d.montoCentavos/100,montoCentavos:d.montoCentavos,moneda:"USD",metodo:"tarjeta",proveedor:"payphone",clientTxId:ref,referencia:"PayPhone "+d.idTransaccionPayPhone,idTransaccionPayPhone:d.idTransaccionPayPhone,estadoPayPhone:"Approved",confirmadoEn:d.confirmadoEn,estado:"pendiente",creadoEn:stamp
  }));
  const result=await commit(env,t,writes);
  return {data:{...d,estado},updateTime:result.writeResults[0].updateTime};
}
function resultadoUrl(env,ref,estado){
  const query=new URLSearchParams({payphone:estado});if(ref)query.set("ref",ref);
  return origen(env)+"/panel/estudiante?"+query;
}
// PayPhone redirects the browser here. Never trust URL parameters as proof:
// verify the exact reference/ID/amount/currency with PayPhone's server.
async function retorno(url,env){
  const ref=url.searchParams.get("clientTransactionId")||url.searchParams.get("clientTxId")||"";
  const raw=url.searchParams.get("id")||"",id=Number(raw);
  if(!VALID_REF.test(ref)||!/^\d{1,15}$/.test(raw)||!Number.isSafeInteger(id)||id<1)return redir(resultadoUrl(env,"","invalid"));
  const t=await backendToken(env);
  let intent=await get(env,t,INTENT,ref);
  if(!intent)return redir(resultadoUrl(env,"","invalid"));
  if(intent.data.estado==="verificado"){
    try{await finalizar(env,t,ref,intent);}catch{}
    return redir(resultadoUrl(env,ref,"return"));
  }
  if(intent.data.estado!=="preparado"||intent.data.modo!==env.PAYPHONE_MODE)return redir(resultadoUrl(env,ref,"return"));
  // Optimistic lock: concurrent callbacks cannot call Confirm twice.
  try{intent=await updateIntent(env,t,ref,intent,{estado:"confirmando",idTransaccionPayPhone:id});}
  catch(err){if(err.status===409)return redir(resultadoUrl(env,ref,"return"));throw err;}
  let data;
  try{data=await payphone(env,"/api/button/V2/Confirm",{id,clientTxId:ref});}
  catch{
    try{await updateIntent(env,t,ref,intent,{estado:"revision",motivo:"Confirmación no concluyente. Consultar transacción en PayPhone."});}catch{}
    return redir(resultadoUrl(env,ref,"return"));
  }
  const valid=transaccionValida(data,id,ref,intent.data);
  if(valid&&Number(data.statusCode)===3&&data.transactionStatus==="Approved"){
    // Persist evidence before the atomic payment creation; retry finalization
    // from /status without calling the provider again if the commit fails.
    try{
      intent=await updateIntent(env,t,ref,intent,{estado:"verificado",confirmadoEn:ahora()});
      await finalizar(env,t,ref,intent);
    }catch{
      // If Firebase is unavailable, the reference and provider transaction ID
      // are retained in the pre-confirmation intent for manual reconciliation.
      console.warn("LIYA PayPhone: conciliación requerida",ref);
    }
  }else{
    const cancelado=valid&&Number(data.statusCode)===2&&data.transactionStatus==="Canceled";
    try{await updateIntent(env,t,ref,intent,{estado:cancelado?"cancelado":"revision",motivo:cancelado?"Cancelado por proveedor.":"Respuesta no coincide con los datos de la operación."});}catch{}
  }
  return redir(resultadoUrl(env,ref,"return"));
}
async function estado(req,env){
  validarMismoOrigen(req,env);
  const b=await body(req),student=await identidadEstudiante(req,env);
  if(typeof b.ref!=="string"||!VALID_REF.test(b.ref))fail(400,"Referencia no válida.");
  const t=await backendToken(env);let intent=await get(env,t,INTENT,b.ref);
  if(!intent||intent.data.estudianteId!==student.uid)fail(404,"No se encontró esta operación.");
  if(intent.data.estado==="verificado"){
    try{intent=await finalizar(env,t,b.ref,intent);}catch{}
  }
  let e=intent.data.estado;
  if(e==="confirmando"&&intent.data.actualizadoEn&&Date.now()-intent.data.actualizadoEn.getTime()>60000)e="revision";
  return json({ok:true,estado:e,modo:intent.data.modo,monto:intent.data.montoCentavos/100,ref:b.ref});
}
export async function manejarPayPhone(req,env){
  const url=new URL(req.url),path=url.pathname.replace(/\/$/,"");
  if(path==="/api/payphone/health"&&req.method==="GET"){
    let configurado=false;try{config(env);configurado=true;}catch{}
    return json({ok:true,version:API_VERSION,configurado,modo:env.PAYPHONE_MODE==="production"?"production":env.PAYPHONE_MODE==="test"?"test":"disabled",nota:"Configuración presente; no verifica token ni reglas."});
  }
  try{
    config(env);
    if(url.origin!==origen(env))fail(403,"Dominio de la academia no autorizado.");
    if(path==="/api/payphone/prepare"&&req.method==="POST")return await preparar(req,env);
    if(path==="/api/payphone/status"&&req.method==="POST")return await estado(req,env);
    if(path==="/api/payphone/retorno"&&req.method==="GET")return await retorno(url,env);
    return json({ok:false,error:"Ruta o método no permitido."},405);
  }catch(err){
    const safe=err instanceof ErrorAPI?err:new ErrorAPI(500,"No se pudo procesar la operación. Consulta a administración.","INTERNAL");
    // Never log request bodies, credentials, Firebase tokens or PayPhone card details.
    console.warn("LIYA PayPhone",path,safe.code,safe.status);
    if(path==="/api/payphone/retorno"){
      try{
        const ref=url.searchParams.get("clientTransactionId")||url.searchParams.get("clientTxId")||"";
        return redir(resultadoUrl(env,VALID_REF.test(ref)?ref:"","error"));
      }catch{}
    }
    return json({ok:false,error:safe.message,code:safe.code},safe.status);
  }
}
