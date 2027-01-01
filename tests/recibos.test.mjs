import test from "node:test";
import assert from "node:assert/strict";
import {revisarConRecibo,numeroRecibo,montoEnCentavos} from "../js/recibos-core.mjs";
const uid="admin", estudianteId="student", marcaTiempo=()=>({serverTimestamp:true});
const fecha={toDate:()=>new Date("2026-12-01T12:00:00Z")};
const base={estudianteId,estudianteEmail:"demo@example.invalid",monto:65.25,moneda:"USD",estado:"pendiente",concepto:"Plan LIYA",metodo:"transferencia",referencia:"DEMO",creadoEn:fecha};
const refsFor=id=>({pago:"pagos/"+id,estudiante:"usuarios/"+estudianteId,recibo:"recibos/"+id,contador:"contador"});
function harness(){
  const data=new Map([["usuarios/student",{rol:"estudiante",nombre:"Alumno Demo",estadoPago:"pendiente"}]]);
  const seed=(id,patch={})=>data.set("pagos/"+id,{...base,...patch});
  async function run(id,estado="aprobado",soloRecibo=false,overrides={}){
    const changes=[]; const seen=new Map(); let writing=false;
    const tx={
      async get(ref){
        assert.equal(writing,false,"all reads before writes");
        const d=data.get(ref);seen.set(ref,d);return {exists:()=>d!==undefined,data:()=>d};
      },
      update(ref,patch){writing=true;changes.push([ref,{...data.get(ref),...patch}]);},
      set(ref,doc){writing=true;changes.push([ref,doc]);}
    };
    const result=await revisarConRecibo({tx,refs:refsFor(id),pagoId:id,estudianteId,uid,nuevoEstado:estado,soloRecibo,marcaTiempo,...overrides});
    for(const [ref,prior] of seen) if(data.get(ref)!==prior) return run(id,estado,soloRecibo,overrides); // simulate transaction retry
    for(const [ref,d] of changes)data.set(ref,d);
    return result;
  }
  return {seed,run,data};
}
test("PayPhone/transfer approval and receipt issuance",async()=>{
  const {seed,run,data}=harness();seed("p1",{metodo:"tarjeta",proveedor:"payphone",estadoPayPhone:"Approved",montoCentavos:6525});
  const r=await run("p1");assert.equal(r.recibo.secuencial,1);assert.equal(r.recibo.montoCentavos,6525);assert.equal(r.recibo.tipo,"recibo_interno");
  assert.equal(r.recibo.sriEstado,"no_integrado");assert.equal(r.recibo.estudianteId,estudianteId);assert.equal(r.recibo.fechaRegistroPago,fecha);
  assert.equal(data.get("pagos/p1").estado,"aprobado");assert.equal(data.get("usuarios/student").estadoPago,"activo");
  assert.equal(numeroRecibo(r.recibo.secuencial),"LIYA-RP-00000001");
  const repeat=await run("p1");assert.equal(repeat.sinCambios,true);assert.equal(data.get("contador").ultimo,1);
});
test("historical approved payment generates receipt without editing original or student",async()=>{
  const {seed,run,data}=harness();seed("old",{estado:"aprobado",revisadoEn:fecha});
  const pago=data.get("pagos/old"),perfil=data.get("usuarios/student");
  const r=await run("old","aprobado",true);assert.equal(r.recibo.fechaValidacion,fecha);assert.equal(data.get("pagos/old"),pago);assert.equal(data.get("usuarios/student"),perfil);
});
test("pending/rejected payments and invalid/mismatched payments do not generate a receipt",async()=>{
  const {seed,run,data}=harness();
  seed("pending");await assert.rejects(run("pending","aprobado",true),/previamente aprobados/);
  seed("reject");await run("reject","rechazado");assert.equal(data.get("pagos/reject").estado,"rechazado");await assert.rejects(run("reject"),/no puede/);
  seed("bad",{monto:0});await assert.rejects(run("bad"),/monto/i);
  seed("wrong",{montoCentavos:10});await assert.rejects(run("wrong"),/no coinciden/);
  seed("unconfirmed",{proveedor:"payphone",estadoPayPhone:"Pending"});await assert.rejects(run("unconfirmed"),/todavía/);
  seed("other");await assert.rejects(run("other","aprobado",false,{estudianteId:"wrong"}),/no coincide/);
  assert.equal(data.get("contador"),undefined);assert.equal([...data.keys()].filter(k=>k.startsWith("recibos/")).length,0);
});
test("concurrent admin operations retry and get distinct sequence numbers; same payment is idempotent",async()=>{
  const {seed,run,data}=harness();seed("p1");seed("p2",{metodo:"paypal"});
  const results=await Promise.all([run("p1"),run("p1"),run("p2")]);
  assert.equal(data.get("contador").ultimo,2);
  assert.deepEqual([data.get("recibos/p1").secuencial,data.get("recibos/p2").secuencial].sort(),[1,2]);
  assert.equal(results[0].recibo.pagoId,"p1");assert.equal(results[1].recibo.secuencial,results[0].recibo.secuencial);
});
test("strict amount/coin checks",()=>{
  assert.equal(montoEnCentavos({monto:0.01}),1);
  assert.equal(montoEnCentavos({monto:1.23}),123);
  assert.throws(()=>montoEnCentavos({monto:0.001}));assert.throws(()=>montoEnCentavos({monto:5,moneda:"EUR"}));assert.throws(()=>montoEnCentavos({monto:"20"}));
});
