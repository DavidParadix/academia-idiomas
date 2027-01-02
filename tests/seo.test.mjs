import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {SEO_DEFAULT,SEO_ORIGIN_DEFAULT,SEO_FIELDS,seoHead,renderSeoHtml,validateSeo,sitemapXml,robotsTxt,safeImagePath} from "../js/liya-seo-core.mjs";
import {handleSeo,readSeo,deserializeSeo} from "../cloudflare/seo.mjs";
const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
const origin="https://example-academy.com", req=(p="/",opts={})=>new Request(origin+p,opts);
const env={FIREBASE_PROJECT_ID:"academia-ingles-63f5a",APP_ORIGIN:origin,ASSETS:{fetch:async r=>{
  assert.equal(new URL(r.url).pathname,"/");
  assert.equal(r.method,"GET");
  assert.equal(r.headers.has("if-none-match"),false);
  return new Response(html,{headers:{"content-type":"text/html; charset=utf-8",etag:'"old"',"content-length":"100","content-encoding":"gzip"}});
}}};
const config={...SEO_DEFAULT,title:'English academy — "Learn" & $&',description:"Train online with our academy.",googleVerification:"test-token_1",socialTitle:"Meet LIYA",socialDescription:"Learn online with LIYA",imagePath:"/assets/logo-yana-escudo.jpeg"};
function firestore(c){return {fields:Object.fromEntries(SEO_FIELDS.map(k=>[k,k==="indexable"?{booleanValue:c[k]}:{stringValue:c[k]}]))};}
const deps={cache:null,fetcher:async(url,opts)=>{
  assert.match(url,/firestore\.googleapis\.com\/v1\/projects\/academia-ingles-63f5a\/databases\/\(default\)\/documents\/seo_publico\/home$/);
  assert.equal(opts.headers.Authorization,undefined);
  return Response.json(firestore(config));
}};
test("defaults included statically and no duplicate metadata",()=>{
  assert.equal((html.match(/<title>/g)||[]).length,1);
  assert.equal((html.match(/name="description"/g)||[]).length,1);
  assert.ok(html.includes(seoHead(SEO_DEFAULT,SEO_ORIGIN_DEFAULT)));
  assert.match(html,/rel="icon".*liya-favicon\.png/);
});
test("Firestore record mapped strictly and public document validated",()=>{
  assert.deepEqual(deserializeSeo(firestore(config)),config);
  assert.throws(()=>deserializeSeo({fields:{title:{stringValue:"x"}}}));
  assert.equal(validateSeo(config).length,0);
});
test("injection escaped in HTML, attribute and JSON-LD; literal dollar preserved",()=>{
  const bad={...config,title:'<script>alert(1)</script> $&',description:'"</script><img src=x onerror=alert(1)>'};
  const body=renderSeoHtml(html,bad,origin);
  assert.ok(body.includes('&lt;script&gt;alert(1)&lt;/script&gt; $&amp;'));
  assert.ok(body.includes('&quot;&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!body.includes('"</script><img src=x onerror=alert(1)>'));
  assert.ok(body.includes('\\u003c/script\\u003e'));
  assert.throws(()=>renderSeoHtml("<html></html>",config,origin));
});
test("reject unsafe paths, verification tags, oversized or invalid metadata",()=>{
  for(const path of ["javascript:alert(1)","https://elsewhere.com/x.png","/assets/../bad.png","/assets/%2e%2e/bad.png","/assets/abc.svg","/assets/test.png?x=x"]) assert.equal(safeImagePath(path),false);
  assert.ok(validateSeo({...config,googleVerification:'"><script>'}).includes("googleVerification"));
  assert.ok(validateSeo({...config,title:"x".repeat(121)}).includes("title"));
  assert.ok(validateSeo({...config,indexable:"yes"}).includes("indexable"));
});
test("homepage SEO is present on initial server HTML, no client JS needed",async()=>{
 const res=await handleSeo(req("/",{headers:{"if-none-match":'"old"'}}),env,null,deps);
 assert.equal(res.status,200);
 assert.equal(res.headers.get("x-liya-seo"),"configured");
 assert.equal(res.headers.get("etag"),null);
 assert.equal(res.headers.get("content-length"),null);
 const body=await res.text();
 assert.ok(body.includes('English academy — &quot;Learn&quot; &amp; $&amp;'));
 assert.ok(body.includes('name="google-site-verification" content="test-token_1"'));
 assert.ok(body.includes('rel="canonical" href="'+origin+'/"'));
 assert.ok(body.includes('property="og:title" content="Meet LIYA"'));
 assert.ok(body.includes('id="vista-contacto"'));
});
test("canonical home, HEAD, unsupported methods",async()=>{
  const redir=await handleSeo(req("/index.html?ref=example"),env,null,deps);
  assert.equal(redir.status,301);assert.equal(redir.headers.get("location"),origin+"/?ref=example");
  const head=await handleSeo(req("/",{method:"HEAD"}),env,null,deps);assert.equal(await head.text(),"");assert.equal(head.headers.get("x-liya-seo"),"configured");
  assert.equal((await handleSeo(req("/",{method:"POST"}),env,null,deps)).status,405);
  assert.equal(await handleSeo(req("/api/payphone"),env,null,deps),null);
});
test("sitemap and robots expose only the homepage and no private routes",async()=>{
  const res=await handleSeo(req("/sitemap.xml"),env,null,deps);const text=await res.text();
  assert.equal(text,sitemapXml(config,origin));assert.ok(!text.includes("/panel"));
  assert.equal(await (await handleSeo(req("/robots.txt"),env,null,deps)).text(),robotsTxt(origin));
  const no={cache:null,fetcher:async()=>Response.json(firestore({...config,indexable:false}))};
  const home=await handleSeo(req(),env,null,no);assert.equal(home.headers.get("x-robots-tag"),"noindex, follow");
  const site=await handleSeo(req("/sitemap.xml"),env,null,no);assert.ok(!(await site.text()).includes("<loc>"));
});
test("if Firestore missing/unavailable keep default SEO and show status",async()=>{
 for(const [code,status] of [[404,"default"],[403,"fallback"],[503,"fallback"]]){
  const res=await handleSeo(req(),env,null,{cache:null,fetcher:async()=>new Response("",{status:code})});
  assert.equal(res.headers.get("x-liya-seo"),status);
  assert.ok((await res.text()).includes("Online English &amp; Spanish Academy"));
 }
});
test("internal cache reduces public reads and does not cache failures",async()=>{
 let hit=null,calls=0;
 const cache={match:async()=>hit?.clone(),put:async(k,v)=>{assert.equal(v.headers.get("cache-control"),"public, max-age=60");hit=v.clone();}};
 const fetcher=async()=>{calls++;return Response.json(firestore(config))};
 assert.equal((await readSeo(req(),env,null,{cache,fetcher})).status,"configured");
 assert.equal((await readSeo(req(),env,null,{cache,fetcher})).status,"configured");
 assert.equal(calls,1);
});
