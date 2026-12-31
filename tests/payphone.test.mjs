import test from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/worker.mjs";
import {desglose} from "../cloudflare/payphone.mjs";
const origin="https://liya-acent-method.yanaaccentmethod.workers.dev";
const env={APP_ORIGIN:origin,FIREBASE_PROJECT_ID:"academia-ingles-63f5a",FIREBASE_API_KEY:"FAKE",FIREBASE_BACKEND_EMAIL:"mock@invalid.test",FIREBASE_BACKEND_PASSWORD:"FAKE",PAYPHONE_TOKEN:"FAKE",PAYPHONE_STORE_ID:"FAKE",PAYPHONE_MODE:"test",PAYPHONE_TAX_BPS:"0",ASSETS:{fetch:async()=>new Response("<html>LIYA</html>")}};
const base="projects/"+env.FIREBASE_PROJECT_ID+"/databases/(default)/documents/";
const docMap=new Map();
let time=0,confirmCalls=0,prepareCalls=0,confirmResponse={},failFinalize=false,failConfirm=false;
const encode=v=>typeof v==="number"?{integerValue:String(v)}:typeof v==="boolean"?{booleanValue:v}:{stringValue:v};
const nextTime=()=>new Date(1700000000000+(++time)*1000).toISOString();
const seed=(id,p)=>docMap.set(base+"usuarios/"+id,{name:base+"usuarios/"+id,fields:Object.fromEntries(Object.entries(p).map(([k,v])=>[k,encode(v)])),updateTime:nextTime()});
const p={rol:"estudiante",activo:true,nombre:"Estudiante demo",estadoAprobacionPrecio:"aprobado",pagoHabilitado:true,precioAprobadoUsd:50,precioPersonalizadoUsd:50,paqueteNombre:"Plan demo"};
seed("student",p);seed("other",p);seed("blocked",{...p,estadoFlujo:"bloqueado_pago"});seed("backend",{rol:"payphone_backend",activo:true});
const response=(x,status=200)=>new Response(JSON.stringify(x),{status});
const field=(doc,k)=>Object.values(doc.fields[k])[0];
globalThis.fetch=async(raw,init={})=>{
  const u=new URL(raw),data=init.body?JSON.parse(init.body):{},auth=init.headers?.Authorization;
  if(u.hostname==="identitytoolkit.googleapis.com"){
    if(u.pathname.endsWith(":lookup")){
      if(!["student","other","blocked"].includes(data.idToken))return response({},401);
      return response({users:[{localId:data.idToken,email:data.idToken+"@invalid.test"}]});
    }
    return response({idToken:"technical",localId:"backend",expiresIn:3600});
  }
  if(u.hostname==="firestore.googleapis.com"){
    if(u.pathname.endsWith(":commit")){
      assert.equal(auth,"Bearer technical");
      const writes=data.writes;
      if(failFinalize&&writes.some(w=>w.update.name.includes("/pagos/"))){failFinalize=false;return response({},503);}
      for(const w of writes){
        const old=docMap.get(w.update.name);
        if(w.currentDocument?.exists===false&&old)return response({},409);
        if(w.currentDocument?.updateTime!==undefined&&w.currentDocument.updateTime!==old?.updateTime)return response({},409);
      }
      const writeResults=writes.map(w=>{
        const old=docMap.get(w.update.name);const fields=w.updateMask?{...old.fields,...w.update.fields}:w.update.fields;
        const updateTime=nextTime();docMap.set(w.update.name,{name:w.update.name,fields,updateTime});return {updateTime};
      });
      return response({writeResults});
    }
    const key=decodeURIComponent(u.pathname.slice(4)),d=docMap.get(key);
    return d?response(d):response({},404);
  }
  if(u.hostname==="pay.payphonetodoesposible.com"){
    assert.equal(auth,"Bearer FAKE");
    if(u.pathname.endsWith("/Prepare")){
      prepareCalls++;assert.equal(data.amount,5000);assert.equal(data.amountWithoutTax+data.amountWithTax+data.tax,5000);
      assert.equal(data.responseUrl,origin+"/api/payphone/retorno");
      return response({paymentId:"mock",payWithCard:"https://pay.payphonetodoesposible.com/checkout/mock"});
    }
    if(u.pathname.endsWith("/Confirm")){
      confirmCalls++;
      if(failConfirm){failConfirm=false;throw Error("mock failure");}
      return response({transactionId:data.id,clientTransactionId:data.clientTxId,amount:5000,currency:"USD",transactionStatus:"Approved",statusCode:3,...confirmResponse});
    }
  }
  throw Error("Unexpected request "+u.hostname);
};
const post=(path,body,token="student",e=env,requestOrigin=origin)=>worker.fetch(new Request(origin+"/api/payphone/"+path,{method:"POST",headers:{Origin:requestOrigin,"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(body)}),e);
const prepare=async(e=env)=>{const r=await post("prepare",{importeMostrado:50},"student",e);assert.equal(r.status,200);const d=await r.json();assert.equal(d.checkoutUrl,"https://pay.payphonetodoesposible.com/checkout/mock");return d.clientTransactionId;};
const callback=(ref,e=env,id=123)=>worker.fetch(new Request(origin+"/api/payphone/retorno?id="+id+"&clientTransactionId="+ref),e);
const status=async(ref,e=env)=>{const r=await post("status",{ref},"student",e);assert.equal(r.status,200);return (await r.json()).estado;};
const pago=ref=>docMap.get(base+"pagos/"+ref);
test("LIYA PayPhone: integración simulada completa",async t=>{
  await t.test("Worker sirve frontend y rechaza antiguas rutas Netlify",async()=>{
    let r=await worker.fetch(new Request(origin+"/panel/estudiante"),env);assert.equal(r.status,200);assert.equal(r.headers.get("Referrer-Policy"),"origin");
    r=await worker.fetch(new Request(origin+"/.netlify/functions/payphone-prepare"),env);assert.equal(r.status,404);
    r=await worker.fetch(new Request(origin+"/api/payphone/health"),{});assert.equal((await r.json()).configurado,false);
  });
  await t.test("origen, identidad, bloqueo y monto falsificado",async()=>{
    assert.equal((await post("prepare",{importeMostrado:50},"bad")).status,401);
    assert.equal((await post("prepare",{importeMostrado:50},"blocked")).status,403);
    assert.equal((await post("prepare",{importeMostrado:1})).status,409);
    assert.equal((await post("prepare",{importeMostrado:50},"student",env,"https://evil.invalid")).status,403);
    assert.equal(prepareCalls,0);
  });
  await t.test("prueba no registra pago real",async()=>{
    const ref=await prepare();const r=await callback(ref);assert.equal(r.status,303);
    assert.equal(await status(ref),"prueba_confirmada");assert.equal(pago(ref),undefined);
    assert.equal((await post("status",{ref},"other")).status,404);
  });
  await t.test("producción: confirmación única y pago pendiente",async()=>{
    const e={...env,PAYPHONE_MODE:"production"},ref=await prepare(e),before=confirmCalls;
    await Promise.all([callback(ref,e),callback(ref,e)]);
    assert.equal(await status(ref,e),"confirmado");assert.equal(confirmCalls,before+1);
    await callback(ref,e);assert.equal(confirmCalls,before+1);
    const pay=pago(ref);assert.ok(pay);assert.equal(field(pay,"estado"),"pendiente");assert.equal(field(pay,"montoCentavos"),"5000");assert.equal(field(pay,"proveedor"),"payphone");
  });
  await t.test("importe que no coincide requiere revisión y nunca crea pago",async()=>{
    const e={...env,PAYPHONE_MODE:"production"},ref=await prepare(e);confirmResponse={amount:10};
    await callback(ref,e);assert.equal(await status(ref,e),"revision");assert.equal(pago(ref),undefined);confirmResponse={};
  });
  await t.test("cancelación no genera pago",async()=>{
    const e={...env,PAYPHONE_MODE:"production"},ref=await prepare(e);confirmResponse={transactionStatus:"Canceled",statusCode:2};
    await callback(ref,e);assert.equal(await status(ref,e),"cancelado");assert.equal(pago(ref),undefined);confirmResponse={};
  });
  await t.test("fallo incierto al confirmar: revisión sin repetir Confirm",async()=>{
    const e={...env,PAYPHONE_MODE:"production"},ref=await prepare(e),before=confirmCalls;failConfirm=true;
    await callback(ref,e);await callback(ref,e);assert.equal(await status(ref,e),"revision");assert.equal(confirmCalls,before+1);assert.equal(pago(ref),undefined);
  });
  await t.test("fallo guardado: recupera registro sin cobrar de nuevo",async()=>{
    const e={...env,PAYPHONE_MODE:"production"},ref=await prepare(e),before=confirmCalls;failFinalize=true;
    await callback(ref,e);assert.equal(pago(ref),undefined);assert.equal(await status(ref,e),"confirmado");
    assert.ok(pago(ref));assert.equal(confirmCalls,before+1);
  });
  await t.test("desglose de prueba suma el total, incluida tasa simulada",()=>{
    const d=desglose(5000,1500);assert.equal(d.amountWithTax+d.amountWithoutTax+d.tax,5000);
  });
});
