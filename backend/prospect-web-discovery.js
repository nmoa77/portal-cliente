'use strict';
// A descoberta usa APENAS resultados orgânicos do Google.
// O resultado de pesquisa é uma pista: nunca é importado para o CRM
// sem verificar empresa, email profissional e localidade na página de origem.
const {safeUrl,fetchHtml}=require('./prospect-http');

const blocked=/^(?:www\.)?(?:google\.(?:com|pt)|googleusercontent\.com|gstatic\.com|youtube\.com|facebook\.com|instagram\.com|linkedin\.com|tiktok\.com|pinterest\.com|wikipedia\.org|tripadvisor\.(?:com|pt)|yelp\.com|paginasamarelas\.pt|racius\.com|einforma\.pt|bing\.com|duckduckgo\.com)$/i;
const junkPath=/\.(?:pdf|jpg|jpeg|png|gif|webp|zip|docx?|xlsx?|mp4|svg|ico)$/i;

function decodeHtml(s){
 return String(s||'').replace(/&(?:amp|quot|apos|lt|gt|nbsp|#39|#(\d+)|#x([0-9a-f]+));/gi,(m,d,h)=>{
  const named={'&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>','&nbsp;':' ','&#39;':"'"};
  if(named[m.toLowerCase()])return named[m.toLowerCase()];
  const n=d?Number(d):h?parseInt(h,16):0;
  try{return n>0?String.fromCodePoint(n):m;}catch(_){return m;}
 });
}
function stripTags(s){
 return decodeHtml(String(s||'').replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
}
function googleTarget(href){
 const decoded=decodeHtml(href);
 let u;
 try{u=new URL(decoded,'https://www.google.com');}catch(_){return '';}
 const host=u.hostname.toLowerCase();
 if((host==='google.com'||host==='www.google.com'||host==='google.pt'||host==='www.google.pt')&&
    u.pathname==='/url'){
  const dest=u.searchParams.get('q')||u.searchParams.get('url');
  if(!dest)return '';
  try{u=new URL(dest);}catch(_){return '';}
 }
 try{
  const verified=safeUrl(u.href);
  if(blocked.test(verified.hostname))return '';
  if(junkPath.test(verified.pathname)||verified.pathname.length>220)return '';
  for(const key of [...verified.searchParams.keys()]){
   if(/^(?:utm_|fbclid$|gclid$|msclkid$|ved$|ei$|sa$)/i.test(key))verified.searchParams.delete(key);
  }
  return verified.href;
 }catch(_){return '';}
}
// A leitura é restrita a âncoras de resultados com um título <h3>,
// para não confundir publicidade, navegação e texto com empresas.
function parseGoogleHTML(html,{limit=8}={}){
 const page=String(html||'');
 const found=[],seen=new Set();
 for(const m of page.matchAll(/<a\b([^>]*?)>([\s\S]{0,9000}?)<\/a\s*>/gi)){
  const body=m[2];
  const heading=body.match(/<h3\b[^>]*>([\s\S]{1,1400}?)<\/h3\s*>/i);
  if(!heading)continue;
  const href=m[1].match(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
  if(!href)continue;
  const url=googleTarget(href[1]||href[2]||href[3]);
  if(!url||seen.has(url))continue;
  const title=stripTags(heading[1]).slice(0,160);
  if(title.length<3)continue;
  seen.add(url);
  found.push({url,title});
  if(found.length>=limit)break;
 }
 return found;
}
function googleBlocked(html){
 const s=String(html||'');
 return /(?:google\.com\/sorry|unusual traffic from your computer network|tr[aá]fego invulgar|recaptcha|consent\.google\.com|before you continue to google|antes de continuar para o google)/i.test(s);
}
async function searchGoogle(query,{fetcher=globalThis.fetch,limit=8,timeoutMs=12000}={}){
 if(typeof fetcher!=='function')throw Error('fetch indisponível');
 const searchUrl='https://www.google.com/search?hl=pt-PT&gl=pt&num=10&q='+encodeURIComponent(String(query||'').trim());
 try{
  const page=await fetchHtml(searchUrl,{fetcher,timeoutMs,fallback:true});
  if(googleBlocked(page.html))throw Error('Google exige consentimento ou verificação; não é possível ler resultados automaticamente.');
  const results=parseGoogleHTML(page.html,{limit});
  if(!results.length)throw Error('Google não devolveu resultados orgânicos legíveis; poderá estar a limitar pesquisas automáticas.');
  return results;
 }catch(e){throw Error('Google: '+String(e.message||e).slice(0,340));}
}
module.exports={parseGoogleHTML,searchGoogle,googleTarget};
