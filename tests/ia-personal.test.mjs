import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {manejarIA} from "../cloudflare/ia.mjs";
const db=new DatabaseSync(":memory:");db.exec(readFileSync(new URL("../cloudflare/ia-schema.sql",import.meta.url),"utf8"));
const binding={prepare(sql){return {bind(...args){const stmt=db.prepare(sql);return {async all(){return {results:stmt.all(...args)};},async first(){return stmt.get(...args);},async run(){return stmt.run(...args);}};}};}};
const env={FIREBASE_API_KEY:"firebase-test",FIREBASE_PROJECT_ID:"test-project",LIYA_AI_MASTER_KEY:Buffer.alloc(32,11).toString("base64"),LIYA_AI_DB:binding,GEMINI_API_KEY:"global-should-not-be-used"};
const used=[];
const originalFetch=globalThis.fetch;
globalThis.fetch=async (url,opts={})=>{
 const u=new URL(url);
 if(u.hostname==="identitytoolkit.googleapis.com"){const token=JSON.parse(opts.body).idToken;if(!["T1","T2","STUDENT","OFF"].includes(token))return new Response("{}",{status:400});return Response.json({users:[{localId:token}]});}
 if(u.hostname==="firestore.googleapis.com"){const uid=u.pathname.split("/").at(-1);return Response.json({fields:{rol:{stringValue:uid==="STUDENT"?"estudiante":"profesor"},activo:{booleanValue:uid!=="OFF"}}});}
 const key=opts.headers["x-goog-api-key"]||opts.headers.Authorization?.replace("Bearer ","");
 used.push({host:u.hostname,key,url:String(url),method:opts.method||"GET"});
 if(key==="invalid")return new Response("",{status:401});
 if((opts.method||"GET")==="GET")return Response.json(u.hostname==="api.groq.com"?{data:[{id:"openai/gpt-oss-20b"}]}:{id:"model"});
 return Response.json(u.hostname==="generativelanguage.googleapis.com"?{candidates:[{content:{parts:[{text:"Generated lesson"}]}}]}:{choices:[{message:{content:"Generated lesson"}}]});
};
const send=(token,method="GET",body,overrides={})=>manejarIA(new Request("https://liya.test/api/ia/materiales",{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",...overrides},...(body?{body:JSON.stringify(body)}:{})}),env);
test("Individual keys: role, configuration, encryption, isolation, generation, and removal",async()=>{
 assert.equal((await send("STUDENT")).status,403);assert.equal((await send("OFF")).status,403);assert.equal((await send("bad")).status,403);
 assert.equal((await send("T1","GET",null,{Origin:"https://evil.test"})).status,403);
 assert.equal((await send("T1","POST",{provider:"gemini",tema:"Listening"})).status,422);
 assert.equal((await send("T1","PUT",{provider:"__proto__",key:"test",model:"test"})).status,400);
 assert.equal((await send("T1","PUT",{provider:"gemini",key:"invalid",model:"gemini-test"})).status,422);
 for(const [uid,key] of [["T1","secret-one"],["T2","secret-two"]]){
  const r=await send(uid,"PUT",{provider:"gemini",key,model:"gemini-test"});assert.equal(r.status,200);assert.ok(!(await r.text()).includes(key));
 }
 const rows=db.prepare("SELECT * FROM liya_ai_credentials").all();assert.equal(rows.length,2);assert.ok(!JSON.stringify(rows).includes("secret-"));assert.notEqual(rows[0].ciphertext,rows[1].ciphertext);
 const status=await(await send("T1")).json();assert.deepEqual(status.providers.gemini,{configured:true,model:"gemini-test"});assert.ok(!JSON.stringify(status).includes("ciphertext"));
 for(const [uid,key] of [["T1","secret-one"],["T2","secret-two"]]){const r=await send(uid,"POST",{provider:"gemini",tema:"Pronunciation",uid:uid==="T1"?"T2":"T1"});assert.equal(r.status,200);assert.equal((await r.json()).text,"Generated lesson");assert.equal(used.at(-1).key,key);}
 assert.equal((await send("T2","POST",{provider:"gemini",action:"test"})).status,200);
 assert.equal((await send("T1","DELETE",{provider:"gemini",uid:"T2"})).status,200);
 assert.equal((await send("T1","POST",{provider:"gemini",tema:"Listening"})).status,422);
 assert.equal((await send("T2","POST",{provider:"gemini",tema:"Listening"})).status,200);
 const save=await send("T1","PUT",{provider:"groq",key:"key-groq",model:"openai/gpt-oss-20b"});assert.equal(save.status,200);
 assert.equal((await send("T1","POST",{provider:"groq",tema:"Pronunciation"})).status,200);assert.equal(used.at(-1).key,"key-groq");
 db.prepare("UPDATE liya_ai_credentials SET ciphertext='abcd' WHERE uid='T2'").run();assert.equal((await send("T2","POST",{provider:"gemini",tema:"Test"})).status,502);
 assert.ok(!used.some(x=>x.key===env.GEMINI_API_KEY));
 const request=new Request("https://liya.test/api/ia/materiales",{headers:{Authorization:"Bearer T1"}});assert.equal((await manejarIA(request,{...env,LIYA_AI_DB:null})).status,503);
});
test.after(()=>{globalThis.fetch=originalFetch;db.close();});
