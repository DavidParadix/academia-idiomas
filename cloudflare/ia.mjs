// Server-side provider configuration. No secrets in the browser or repository.
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json;charset=UTF-8","Cache-Control":"no-store"}});
async function docente(request,env){
 const token=request.headers.get("Authorization")?.match(/^Bearer ([^\s]+)$/)?.[1];
 if(!token||token.length>10000)return false;
 const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="+encodeURIComponent(env.FIREBASE_API_KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken:token})});
 if(!r.ok)return false;const u=(await r.json()).users?.[0];if(!u?.localId||u.disabled)return false;
 const p=await fetch("https://firestore.googleapis.com/v1/projects/"+encodeURIComponent(env.FIREBASE_PROJECT_ID)+"/databases/(default)/documents/usuarios/"+encodeURIComponent(u.localId),{headers:{Authorization:"Bearer "+token}});
 if(!p.ok)return false;const f=(await p.json()).fields||{};return f.rol?.stringValue==="profesor"&&f.activo?.booleanValue!==false&&f.suspendido?.booleanValue!==true;
}
const providers=env=>({
 gemini:{key:env.GEMINI_API_KEY,model:env.GEMINI_MODEL},
 groq:{key:env.GROQ_API_KEY,model:env.GROQ_MODEL||"openai/gpt-oss-20b"},
 openai:{key:env.OPENAI_API_KEY,model:env.OPENAI_MODEL||"gpt-4.1-mini"}
});
export async function manejarIA(request,env){
 try{
 const origin=request.headers.get("Origin");if(origin&&origin!==new URL(request.url).origin)return json({error:"Origin not allowed"},403);
 if(!(await docente(request,env)))return json({error:"Solo docentes activos / Authorized faculty only"},403);
 const config=providers(env);
 if(request.method==="GET")return json({providers:Object.fromEntries(Object.entries(config).map(([k,v])=>[k,!!v.key&&!!v.model]))});
 if(request.method!=="POST")return json({error:"Method not allowed"},405);
 if(Number(request.headers.get("Content-Length")||0)>12000)return json({error:"Request too large"},413);
 const raw=await request.text();if(raw.length>12000)return json({error:"Request too large"},413);
 const data=JSON.parse(raw);const cfg=config[data.provider];if(!cfg?.key||!cfg?.model)return json({error:"Provider not configured in Cloudflare"},503);
 const prompt="You are an English language teaching assistant. Create original, age-appropriate, accurate materials, in Markdown with ## headings, exercises and answer key where relevant. Adapt to the level. Do not include real personal data or copyrighted excerpts. Review before publication.\n"+["idioma","nivel","tipo","tema","extra","acento"].map(k=>k+": "+String(data[k]||"").slice(0,k==="extra"?1500:200)).join("\n");
 let endpoint,body,headers={"Content-Type":"application/json"};
 if(data.provider==="gemini"){endpoint="https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(cfg.model)+":generateContent";headers["x-goog-api-key"]=cfg.key;body={contents:[{parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:2500}};}
 else{endpoint=data.provider==="groq"?"https://api.groq.com/openai/v1/chat/completions":"https://api.openai.com/v1/chat/completions";headers.Authorization="Bearer "+cfg.key;body={model:cfg.model,messages:[{role:"user",content:prompt}],max_completion_tokens:2500};}
 const r=await fetch(endpoint,{method:"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(45000)});
 if(!r.ok)return json({error:r.status===429?"Provider quota exhausted / Cuota agotada":"Provider error "+r.status+". Check key and model."},r.status===429?429:502);
 const out=await r.json(),result=data.provider==="gemini"?out.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("\n"):out.choices?.[0]?.message?.content;
 if(!result)return json({error:"No material generated / Sin respuesta"},502);return json({text:result.slice(0,40000)});
 }catch(e){return json({error:"AI request failed / No se pudo generar el material"},502);}
}
