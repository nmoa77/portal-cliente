'use strict';
const {getMailtos,toText,identify,isProfessionalEmail,mainlandLocation}=require('./prospect-identify');
const IGNORED_PATH=/(?:\/(?:politica|privacidade|cookies|contactos|contacto|municipio|noticias|agenda|eventos|formulario|apoio-ao-municipe|login|search|pesquisa|termos|mapa-do-site|documentos?|category|wp-json|wp-content|wp-admin|feed|tags?)(?:\/|$)|\.(?:jpg|jpeg|png|webp|svg|gif|pdf|zip|docx?|xlsx?|xml|json)$)/i;
const IGNORED_NAME=/^(?:home|in[ií]cio|menu|contactos?|munic[ií]pio|entrar|sobre n[oó]s|turismo|saiba mais|ver mais|ler mais|ver todos|mais informa[çc][õo]es|pesquisa|entradas|[0-9]+|anterior|seguinte)$/i;
const INSTITUTIONAL=/@(?:cm-[a-z0-9-]+\.pt|anefa\.pt|apcor\.pt|benedita\.pt)$/i;
const SITE_WORDS=/\b(?:prefeitura|c[aâ]mara municipal|munic[ií]pio|autarquia|pol[ií]tica de privacidade|prote[çc][ãa]o de dados)\b/i;
const fixText=s=>toText(s).replace(/\s+/g,' ').trim();
function findLinks(html,pageUrl,{limit=24}={}){
 const root=new URL(pageUrl),seen=new Set(),links=[];
 let body=String(html||'');
 // Prefere o conteúdo do diretório, ignorando navegação e rodapé.
 const main=body.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
 if(main)body=main[1];
 else{body=body.replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi,'').replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi,'').replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi,'');}
 for(const m of body.matchAll(/<a\b([^>]*?)href\s*=\s*["']([^"'<> ]+)["']([^>]*)>([\s\S]{0,650}?)<\/a>/gi)){
  const label=fixText(m[4]);let u;
  const hrefRaw=String(m[2]||'').trim();
  // URLs de email, redes sociais codificadas e tokens de tracking não são fichas.
  if(!hrefRaw||/@|\\|\s/.test(hrefRaw)||/^(?:mailto:|tel:|javascript:|data:|#|\?)/i.test(hrefRaw))continue;
  if(/^[^/]+\.[^/]+$/.test(hrefRaw)&&!/^https?:/i.test(hrefRaw))continue;
  if(hrefRaw.length>220||/[a-z0-9_-]{50,}/i.test(hrefRaw))continue;
  try{u=new URL(hrefRaw.replace(/&amp;/g,'&'),pageUrl);}catch(_){continue;}
  if(u.pathname.includes('@')||/[a-z0-9_-]{50,}/i.test(u.pathname))continue;
  const seg=u.pathname.split('/').filter(Boolean).pop()||'';
  if(seg.length>100||seg.includes('.')&&!/\.(?:html?|php)$/i.test(seg))continue;
  if(u.protocol!=='https:'||u.hostname!==root.hostname||u.pathname===root.pathname||IGNORED_PATH.test(u.pathname))continue;
  if(u.searchParams.size>2)continue;
  u.hash='';u.search='';
  const href=u.href;
  if(seen.has(href)||label.length<4||label.length>125||IGNORED_NAME.test(label)||SITE_WORDS.test(label))continue;
  seen.add(href);
  links.push({url:href,label});
 }
 return links.slice(0,limit);
}
function fromProfile(html,source,pageUrl){
 let body=String(html||'');
 const main=body.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
 if(main)body=main[1];
 else body=body.replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi,'').replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi,'');
 const h=body.match(/<h1\b[^>]*>([\s\S]{3,260}?)<\/h1>/i);
 if(!h)return [];
 const company=fixText(h[1]);
 if(company.length<4||company.length>120||SITE_WORDS.test(company)||IGNORED_NAME.test(company))return [];
 // O contacto tem de pertencer à ficha, e não à navegação/rodapé do município.
 const from=body.indexOf(h[0])+h[0].length;
 const detail=body.slice(from,from+18000);
 const contact=detail.match(/(?:email|e-mail)\s*[:：]?\s*(?:<[^>]+>\s*){0,8}([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i);
 const emails=getMailtos(detail).filter(e=>isProfessionalEmail(e)&&!INSTITUTIONAL.test(e));
 if(contact&&isProfessionalEmail(contact[1])&&!INSTITUTIONAL.test(contact[1])){
  const first=contact[1].toLowerCase();
  if(!emails.includes(first))emails.unshift(first);
 }
 if(emails.length!==1)return [];
 const email=emails[0];
 const text=fixText(detail);
 if(!text)return [];
 // Apenas perfis pertencentes a diretórios com localização identificada.
 const location=source.kind==='search'?mainlandLocation(detail,{}):(source.location||mainlandLocation(detail,{}));
 if(!location)return [];
 // Descobertas por pesquisa têm de mostrar explicitamente a localidade na própria página.
 const website=source.kind==='search'?new URL(pageUrl).origin+'/':'';
 return [{
   company,email,location,sector:source.sector||'Serviços',
   website,instagram:'',source:pageUrl,evidence:(company+' — '+text).slice(0,650),
   status:'verified_public_listing',outreach_channel:'email'
 }];
}
module.exports={findLinks,fromProfile};
