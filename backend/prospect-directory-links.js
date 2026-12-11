'use strict';
// Extração específica de links de fichas de empresas, para evitar
// navegação, categorias, emails soltos e páginas institucionais.
const {safeUrl}=require('./prospect-http');
function companyLinks(html,baseUrl,{limit=35}={}){
 const base=safeUrl(baseUrl);
 const root=base.hostname.replace(/^www\./,'');
 const values=[],seen=new Set();
 const str=String(html||'');
 for(const m of str.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)){
  const href=(m[1]||m[2]||m[3]||'').replace(/&amp;/gi,'&');
  if(!href||href.startsWith('#')||/^mailto:|^tel:|^javascript:/i.test(href))continue;
  let u;
  try{u=safeUrl(new URL(href,base.href).href);}catch(_){continue;}
  if(u.hostname.replace(/^www\./,'')!==root)continue;
  if(!/^\/empresas\/[a-z0-9][a-z0-9-]{2,130}\/?$/i.test(u.pathname))continue;
  u.search='';u.hash='';
  const key=u.href.replace(/\/$/,'');
  if(seen.has(key))continue;
  seen.add(key);
  values.push({url:key,label:decodeURIComponent(u.pathname.split('/').filter(Boolean).pop()).replace(/-/g,' ')});
  if(values.length>=Math.max(1,Math.min(60,Number(limit)||35)))break;
 }
 return values;
}
module.exports={companyLinks};
