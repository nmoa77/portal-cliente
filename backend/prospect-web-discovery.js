'use strict';
// Descoberta dinâmica via pesquisa pública RSS; os resultados são APENAS pistas.
// Um resultado nunca é importado sem verificar nome, email e localidade na página.
const {safeUrl}=require('./prospect-http');
const blocked=/(?:^|\.)((?:bing|google|duckduckgo|facebook|instagram|linkedin|youtube|tiktok|pinterest|wikipedia|tripadvisor|yelp|yellowpages|paginasamarelas|racius|einforma|ciberduvidas)\.(?:com|pt|org|net)|(?:bing)\.com)$/i;
const junkPath=/\.(?:pdf|jpg|jpeg|png|gif|webp|zip|docx?|xlsx?|mp4|svg)$/i;
function xmlText(s){
 return String(s||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ')
  .replace(/&(?:amp|quot|apos|lt|gt|#39|#(\d+)|#x([0-9a-f]+));/gi,(m,d,h)=>{
   const named={'&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>','&#39;':"'"};
   return named[m.toLowerCase()]||(d?String.fromCodePoint(Number(d)):h?String.fromCodePoint(parseInt(h,16)):m);
  }).replace(/\s+/g,' ').trim();
}
function parseRSS(xml,{limit=8}={}){
 const feed=String(xml||'');
 if(!/<rss\b|<rdf:RDF\b/i.test(feed)||!/<item\b/i.test(feed))throw Error('RSS sem resultados: motor indisponível ou resposta bloqueada');
 const results=[],seen=new Set();
 for(const item of feed.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
  const content=item[1],link=content.match(/<link>([\s\S]*?)<\/link>/i);
  if(!link)continue;
  const raw=xmlText(link[1]);let u;
  try{u=safeUrl(raw)}catch(_){continue}
  if(blocked.test(u.hostname)||junkPath.test(u.pathname))continue;
  // Evita parâmetros de tracking e identifica a página real.
  if(u.pathname.length>220)continue;
  for(const key of [...u.searchParams.keys()])if(/^(?:utm_|fbclid$|gclid$|msclkid$)/i.test(key))u.searchParams.delete(key);
  const url=u.href;
  if(seen.has(url))continue;seen.add(url);
  const t=content.match(/<title>([\s\S]*?)<\/title>/i);
  results.push({url,title:t?xmlText(t[1]).slice(0,160):u.hostname});
  if(results.length>=limit)break;
 }
 return results;
}
async function searchBing(query,{fetcher=globalThis.fetch,limit=8,timeoutMs=10000}={}){
 if(typeof fetcher!=='function')throw Error('fetch indisponível');
 const searchUrl='https://www.bing.com/search?format=rss&setlang=pt-PT&q='+encodeURIComponent(query);
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  const res=await fetcher(searchUrl,{
   method:'GET',redirect:'follow',signal:controller.signal,
   headers:{'Accept':'application/rss+xml,application/xml,text/xml;q=0.9','Accept-Language':'pt-PT,pt;q=0.9,en;q=0.4',
    'User-Agent':'DUIT-Research/2.0 (+https://duit.pt)'}
  });
  if(!res.ok)throw Error('Pesquisa RSS HTTP '+res.status);
  const xml=(await res.text()).slice(0,1400000);
  return parseRSS(xml,{limit});
 }catch(e){throw Error('Bing RSS: '+String(e.message||e).slice(0,240));}
 finally{clearTimeout(timeout);}
}
module.exports={parseRSS,searchBing};
