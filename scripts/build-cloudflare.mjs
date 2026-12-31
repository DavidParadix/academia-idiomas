import {mkdir,rm,copyFile,readdir,lstat} from "node:fs/promises";
import {join,extname} from "node:path";
// Publish only the frontend, never the server, secrets, old PHP/Netlify files or Firestore configuration.
const root=process.cwd(),dist=join(root,"dist");
const allow=new Set([".html",".css",".js",".mjs",".png",".jpg",".jpeg",".webp",".gif",".svg",".ico",".avif",".woff",".woff2",".ttf",".mp3",".mp4",".pdf",".webmanifest"]);
await rm(dist,{recursive:true,force:true});await mkdir(dist,{recursive:true});
await copyFile(join(root,"index.html"),join(dist,"index.html"));
async function copyDir(relative) {
  await mkdir(join(dist,relative),{recursive:true});
  for(const name of await readdir(join(root,relative))){
    if(name.startsWith("."))continue;
    const child=join(relative,name),stat=await lstat(join(root,child));
    if(stat.isSymbolicLink())continue;
    if(stat.isDirectory())await copyDir(child);
    else if(allow.has(extname(name).toLowerCase()))await copyFile(join(root,child),join(dist,child));
  }
}
for(const dir of ["assets","js","panel"])await copyDir(dir);
console.log("LIYA: frontend preparado en dist/.");
