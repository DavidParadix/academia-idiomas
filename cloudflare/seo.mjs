import {SEO_DEFAULT,SEO_FIELDS,normalizeSeo,validateSeo,canonicalOrigin,renderSeoHtml,sitemapXml,robotsTxt,seoRobots} from "../js/liya-seo-core.mjs";
const CACHE_SECONDS=60;
const FIRESTORE_DOC="seo_publico/home";
export function seoPaths(path) {return ["/","/index.html","/robots.txt","/sitemap.xml"].includes(path);}
export function siteOrigin(request,env) {return canonicalOrigin(env.SEO_SITE_ORIGIN||env.APP_ORIGIN, new URL(request.url).origin);}
export function deserializeSeo(json) {
  const fields=json?.fields||{};
  const obj={};
  for (const key of SEO_FIELDS) {
    const v=fields[key];
    if (key==="indexable") {if(typeof v?.booleanValue==="boolean") obj[key]=v.booleanValue;}
    else if(typeof v?.stringValue==="string") obj[key]=v.stringValue;
  }
  if(validateSeo(obj).length!==0) throw new Error("Invalid SEO document");
  return normalizeSeo(obj);
}
export async function readSeo(request,env,ctx, {fetcher=fetch,cache=globalThis.caches?.default}={}) {
  const project=String(env.FIREBASE_PROJECT_ID||"");
  if(!/^[a-z][a-z0-9-]{3,62}$/.test(project)) return {config:{...SEO_DEFAULT},status:"fallback"};
  // Internal cache only; 1 minute per Cloudflare data center. No credentials or user information.
  const cacheKey=new Request(new URL("/__liya_internal_seo_cache_v1__/"+project,new URL(request.url).origin),{method:"GET"});
  try {
    const hit=await cache?.match(cacheKey);
    if(hit) {
      const value=await hit.json();
      if((value.status==="configured"||value.status==="default")&&!validateSeo(value.config).length) return value;
    }
  } catch {}
  let result;
  try {
    const endpoint="https://firestore.googleapis.com/v1/projects/"+project+"/databases/(default)/documents/"+FIRESTORE_DOC;
    const resp=await fetcher(endpoint,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(3500)});
    if(resp.status===404) result={config:{...SEO_DEFAULT},status:"default"};
    else if(resp.ok) result={config:deserializeSeo(await resp.json()),status:"configured"};
    else throw new Error("SEO read failed");
  } catch {return {config:{...SEO_DEFAULT},status:"fallback"};}
  if(cache) {
    try{
      const job=cache.put(cacheKey,new Response(JSON.stringify(result),{headers:{"Content-Type":"application/json","Cache-Control":"public, max-age="+CACHE_SECONDS}})).catch(()=>{});
      if(ctx?.waitUntil)ctx.waitUntil(job);else await job;
    } catch {}
  }
  return result;
}
export async function handleSeo(request,env,ctx,deps) {
  const path=new URL(request.url).pathname,method=request.method;
  if(!seoPaths(path)) return null;
  if(method!=="GET"&&method!=="HEAD") return new Response("Method not allowed",{status:405,headers:{Allow:"GET, HEAD"}});
  const origin=siteOrigin(request,env);
  if(path==="/index.html") {
    // Single canonical URL, including for old links from the panels.
    const url=new URL(request.url); url.pathname="/";
    return Response.redirect(url.href,301);
  }
  if(path==="/robots.txt") return new Response(method==="HEAD"?null:robotsTxt(origin),{headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"public, max-age=300"}});
  const {config,status}=await readSeo(request,env,ctx,deps);
  if(path==="/sitemap.xml") return new Response(method==="HEAD"?null:sitemapXml(config,origin),{headers:{"Content-Type":"application/xml; charset=utf-8","Cache-Control":"no-store","X-LIYA-SEO":status}});
  // Always request full HTML: do not let a cached ETag or Range hide a newer SEO configuration.
  const headers=new Headers(request.headers);
  for(const name of ["if-none-match","if-modified-since","if-match","if-unmodified-since","if-range","range"])headers.delete(name);
  const assetUrl=new URL(request.url);assetUrl.pathname="/";assetUrl.search="";
  const asset=await env.ASSETS.fetch(new Request(assetUrl,{method:"GET",headers}));
  if(!asset.ok||!String(asset.headers.get("content-type")).includes("text/html")) return asset;
  const original=await asset.text();
  let body,appliedStatus=status;
  try{body=renderSeoHtml(original,config,origin);}catch{body=original;appliedStatus="missing-marker";}
  const h=new Headers(asset.headers);
  for(const name of ["content-length","content-encoding","etag","last-modified","content-range","accept-ranges"])h.delete(name);
  h.set("Content-Type","text/html; charset=utf-8");
  h.set("Cache-Control","no-store");
  h.set("Referrer-Policy","origin");
  h.set("X-LIYA-SEO",appliedStatus);
  if(appliedStatus!=="missing-marker")h.set("X-Robots-Tag",seoRobots(config));
  return new Response(method==="HEAD"?null:body,{status:asset.status,headers:h});
}
