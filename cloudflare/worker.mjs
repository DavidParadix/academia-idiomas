import { manejarIA } from "./ia.mjs";
import { manejarPayPhone } from "./payphone.mjs";
export default {
  async fetch(request,env) {
    const path=new URL(request.url).pathname;
    if(path==="/api/payphone"||path.startsWith("/api/payphone/"))return manejarPayPhone(request,env);
    if(path==="/api/ia/materiales")return manejarIA(request,env);
    // Do not rewrite nonexistent API requests into HTML.
    if(path.startsWith("/api/")||path.startsWith("/.netlify/")||path.startsWith("/cloudflare/"))return new Response("Not found",{status:404});
    const response=await env.ASSETS.fetch(request);
    // PayPhone needs the source domain; do not send the full student URL.
    const headers=new Headers(response.headers);
    headers.set("Referrer-Policy","origin");
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
};
