// LIYA SEO: shared, pure helpers. No Firebase credentials or personal data.
export const SEO_DEFAULT = Object.freeze({
  title: "LIYA Accent Method | Online English & Spanish Academy",
  description: "Personalized online English and Spanish training with LIYA Accent Method. Improve listening, pronunciation and communication. Request a free diagnostic assessment.",
  focusPhrase: "online English and Spanish training",
  socialTitle: "",
  socialDescription: "",
  imagePath: "/assets/logo-yana-escudo.jpeg",
  googleVerification: "",
  indexable: true
});
export const SEO_FIELDS = Object.freeze(Object.keys(SEO_DEFAULT));
export const SEO_LIMITS = Object.freeze({title:120,description:320,focusPhrase:100,socialTitle:120,socialDescription:320,imagePath:300,googleVerification:200});
export const SEO_MARKER = /<!-- LIYA_SEO_START -->[\s\S]*?<!-- LIYA_SEO_END -->/;
export const SEO_ORIGIN_DEFAULT = "https://liya-acent-method.yanaaccentmethod.workers.dev";
export function safeImagePath(input) {
  return typeof input === "string" && input.length <= 300 && /^\/assets\/[A-Za-z0-9_\/%.-]+\.(?:jpeg|jpg|png|webp|gif|avif)$/i.test(input)
    && !input.includes("..") && !/%(?:2e|2f|5c|00)/i.test(input);
}
export function validGoogleVerification(v) {
  return v === "" || (typeof v === "string" && /^[A-Za-z0-9_-]{1,200}$/.test(v));
}
export function normalizeSeo(raw={}) {
  const out = {...SEO_DEFAULT};
  for (const k of SEO_FIELDS) {
    if (k === "indexable") { if (typeof raw[k] === "boolean") out[k] = raw[k]; continue; }
    const v = raw[k];
    if (typeof v !== "string" || v.length > SEO_LIMITS[k] || /[\u0000-\u001f\u007f]/.test(v)) continue;
    if ((k === "title" || k === "description") && !v.trim()) continue;
    if (k === "imagePath" && !safeImagePath(v)) continue;
    if (k === "googleVerification" && !validGoogleVerification(v)) continue;
    out[k] = v.trim();
  }
  return out;
}
export function validateSeo(raw) {
  const errs = [];
  for (const k of SEO_FIELDS) {
    if (k === "indexable") { if (typeof raw[k] !== "boolean") errs.push(k); continue; }
    const v = raw[k];
    if (typeof v !== "string" || v.length > SEO_LIMITS[k] || /[\u0000-\u001f\u007f]/.test(v)) errs.push(k);
    else if ((k === "title" || k === "description") && !v.trim()) errs.push(k);
    else if (k === "imagePath" && !safeImagePath(v)) errs.push(k);
    else if (k === "googleVerification" && !validGoogleVerification(v)) errs.push(k);
  }
  return errs;
}
export function canonicalOrigin(value, fallback=SEO_ORIGIN_DEFAULT) {
  for (const candidate of [value, fallback, SEO_ORIGIN_DEFAULT]) {
    try {
      const u = new URL(candidate);
      if (u.protocol === "https:" && !u.username && !u.password && !u.port && u.pathname === "/" && !u.search && !u.hash) return u.origin;
    } catch {}
  }
  return SEO_ORIGIN_DEFAULT;
}
export function escHtml(v) {
  return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
export function seoRobots(config) { return config.indexable ? "index, follow, max-image-preview:large" : "noindex, follow"; }
export function seoHead(raw, origin) {
  const c = normalizeSeo(raw), canonical = canonicalOrigin(origin) + "/";
  const image = new URL(c.imagePath, canonical).href;
  const socialTitle = c.socialTitle || c.title;
  const socialDescription = c.socialDescription || c.description;
  const meta = (attr,name,value)=>'  <meta '+attr+'="'+escHtml(name)+'" content="'+escHtml(value)+'" />';
  const schema = JSON.stringify({"@context":"https://schema.org","@type":"EducationalOrganization","name":"LIYA ACCENT METHOD ACADEMY","url":canonical,"logo":new URL("/assets/logo-yana-escudo.jpeg",canonical).href,"description":c.description}).replace(/[<>&]/g,char=>({"<":"\\u003c",">":"\\u003e","&":"\\u0026"}[char]));
  return [
    '<!-- LIYA_SEO_START -->',
    '  <title>'+escHtml(c.title)+'</title>',
    meta("name","description",c.description),
    meta("name","robots",seoRobots(c)),
    '  <link rel="canonical" href="'+escHtml(canonical)+'" />',
    meta("property","og:type","website"),
    meta("property","og:site_name","LIYA ACCENT METHOD ACADEMY"),
    meta("property","og:locale","en_US"),
    meta("property","og:title",socialTitle),
    meta("property","og:description",socialDescription),
    meta("property","og:url",canonical),
    meta("property","og:image",image),
    meta("name","twitter:card","summary"),
    meta("name","twitter:title",socialTitle),
    meta("name","twitter:description",socialDescription),
    meta("name","twitter:image",image),
    ...(c.googleVerification ? [meta("name","google-site-verification",c.googleVerification)] : []),
    '  <script type="application/ld+json">'+schema+'</script>',
    '  <!-- LIYA_SEO_END -->'
  ].join("\n");
}
export function renderSeoHtml(html,raw,origin) {
  // Function replacement (no special $& expansion), exactly one known head block.
  if (!SEO_MARKER.test(html)) throw new Error("LIYA SEO head marker missing");
  return html.replace(SEO_MARKER,()=>seoHead(raw,origin));
}
export function sitemapXml(config,origin) {
  const canonical=canonicalOrigin(origin)+"/";
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
    (config.indexable?'\n  <url><loc>'+escHtml(canonical)+'</loc></url>':'')+'\n</urlset>\n';
}
export function robotsTxt(origin) {
  return "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /.netlify/\nDisallow: /cloudflare/\n\nSitemap: "+canonicalOrigin(origin)+"/sitemap.xml\n";
}
