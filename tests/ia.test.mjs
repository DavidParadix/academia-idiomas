import {test} from "node:test";
import assert from "node:assert/strict";
import {manejarIA} from "../cloudflare/ia.mjs";
const env={FIREBASE_PROJECT_ID:"test-project",FIREBASE_API_KEY:"public-test",GROQ_API_KEY:"fake-key"};
const req=(method="GET",body)=>new Request("https://test.example/api/ia/materiales",{method,headers:{Authorization:"Bearer fake-token",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
const original=globalThis.fetch;
test("AI endpoint denies no token, non-faculty and missing provider; returns only provider status and generated text",async()=>{
 let faculty=true,providerCalls=0;
 globalThis.fetch=async (url,opts)=>{
   if(url.includes("accounts:lookup"))return Response.json({users:[{localId:"teacher"}]});
   if(url.includes("firestore.googleapis.com"))return Response.json({fields:{rol:{stringValue:faculty?"profesor":"estudiante"},activo:{booleanValue:true}}});
   if(url.includes("api.groq.com")){providerCalls++;assert.equal(opts.headers.Authorization,"Bearer fake-key");return Response.json({choices:[{message:{content:"## Practice\nExample"}}]});}
   throw Error("unexpected fetch");
 };
 try{
  assert.equal((await manejarIA(new Request("https://test.example/api/ia/materiales"),env)).status,403);
  faculty=false;assert.equal((await manejarIA(req(),env)).status,403);faculty=true;
  const status=await (await manejarIA(req(),env)).json();assert.deepEqual(status,{providers:{gemini:false,groq:true,openai:false}});
  assert.equal((await manejarIA(req("POST",{provider:"openai",tema:"Test"}),env)).status,503);
  assert.equal((await manejarIA(req("POST",{provider:"notreal",tema:"Test"}),env)).status,503);
  const result=await (await manejarIA(req("POST",{provider:"groq",tema:"Test"}),env)).json();assert.equal(result.text,"## Practice\nExample");assert.equal(providerCalls,1);
 }finally{globalThis.fetch=original;}
});
