export function videoSource(value){
 let u;try{u=new URL(value);}catch{return null;}
 if(u.protocol!=="https:"||u.username||u.password)return null;
 const host=u.hostname.toLowerCase(),parts=u.pathname.split("/").filter(Boolean);
 let id=null;
 if(["youtube.com","www.youtube.com","m.youtube.com","www.youtube-nocookie.com"].includes(host))id=u.searchParams.get("v")||(["embed","shorts","live"].includes(parts[0])?parts[1]:null);
 if(host==="youtu.be")id=parts[0];
 if(id&&/^[\w-]{11}$/.test(id))return {kind:"iframe",src:"https://www.youtube-nocookie.com/embed/"+id};
 if(["vimeo.com","www.vimeo.com","player.vimeo.com"].includes(host)){id=parts[0]==="video"?parts[1]:parts[0];if(/^\d+$/.test(id||""))return {kind:"iframe",src:"https://player.vimeo.com/video/"+id};}
 if(host==="drive.google.com"){id=parts[0]==="file"&&parts[1]==="d"?parts[2]:u.searchParams.get("id");if(/^[\w-]+$/.test(id||""))return {kind:"iframe",src:"https://drive.google.com/file/d/"+id+"/preview"};}
 if(["loom.com","www.loom.com"].includes(host)&&["share","embed"].includes(parts[0])&&/^[a-zA-Z0-9]+$/.test(parts[1]||""))return {kind:"iframe",src:"https://www.loom.com/embed/"+parts[1]};
 if(/\.(mp4|webm|ogg)$/i.test(u.pathname))return {kind:"video",src:u.href};
 return {kind:"external",src:u.href};
}
