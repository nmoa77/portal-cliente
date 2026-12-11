'use strict';
// A pesquisa pública descobre possíveis sites, nunca importa resultados diretamente.
const {safeUrl,fetchHtml}=require('./prospect-http');
const blocked=/(?:^|\.)((?:bing|google|duckduckgo|facebook|instagram|linkedin|youtube|tiktok|pinterest|wikipedia|tripadvisor|yelp|yellowpages|paginasamarelas|racius|einforma|ciberduvidas)\.(?:com|pt|org|net)|(?:bing)\.com)$/i;
const junkPath=/\.(?:pdf|jpg|jpeg|png|gif|webp|zip|docx?|xlsx?|mp4|svg)$/i;
function xmlText(s){
 return String(s||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ')
  .replace(/&(?:amp|quot|apos|lt|gt|#39|#(\d+)|#x([0-9a-f]+));/gi,(m,d,h)=>{
   const named={'&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>','&#39;':"'"};
   return named[m.toLowerCase()]||(d?String.fromCodePoint(Number(d)):h?String.fromCodePoint(parseInt(h,16)):m);
  }).replace(/\s+/g,' ').trim();
}
function accept(url,title){
 let u;
 try{u=safeUrl(url)}catch(_){return null}
 if(blocked.test(u.hostname)||junkPath.test(u.pathname)||u.pathname.length>220)return null;
 for(const key of [...u.searchParams.keys()])if(/^(?:utm_|fbclid$|gclid$|msclkid$)/i.test(key))u.searchParams.delete(key);
 return {url:u.href,title:String(title||u.hostname).slice(0,160)};
}
function parseRSS(xml,{limit=8}={}){
 const feed=String(xml||'');
 if(!/<rss\b|<rdf:RDF\b/i.test(feed)||!/<item\b/i.test(feed))throw Error('RSS sem resultados: motor indisponível ou resposta bloqueada');
 const results=[],seen=new Set();
 for(const item of feed.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
  const content=item[1],link=content.match(/<link>([\s\S]*?)<\/link>/i);
  if(!link)continue;
  const raw=xmlText(link[1]),title=content.match(/<title>([\s\S]*?)<\/title>/i);
  const hit=accept(raw,title?xmlText(title[1]):'');
  if(!hit||seen.has(hit.url))continue;seen.add(hit.url);results.push(hit);
  if(results.length>=limit)break;
 }
 return results;
}
function parseBingHTML(html,{limit=8}={}){
 const page=String(html||'');
 const results=[],seen=new Set();
 // Apenas resultados orgânicos. Nunca extrai emails da página de pesquisa.
 for(const item of page.matchAll(/<li\b[^>]*class\s*=\s*["'][^"']*\bb_algo\b[^"']*["'][^>]*>([\s\S]{0,15000}?)<\/li>/gi)){
  const match=item[1].match(/<h2\b[^>]*>[\s\S]{0,1300}?<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]{0,700}?)<\/a>/i);
  if(!match)continue;
  const hit=accept(xmlText(match[1]),xmlText(match[2]));
  if(!hit||seen.has(hit.url))continue;seen.add(hit.url);results.push(hit);
  if(results.length>=limit)break;
 }
 return results;
}
async function searchBing(query,{fetcher=globalThis.fetch,limit=8,timeoutMs=10000}={}){
 if(typeof fetcher!=='function')throw Error('fetch indisponível');
 const searchUrl='https://www.bing.com/search?format=rss&setlang=pt-PT&q='+encodeURIComponent(query);
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),timeoutMs);
 let rssError='';
 try{
  const res=await fetcher(searchUrl,{
   method:'GET',redirect:'follow',signal:controller.signal,
   headers:{'Accept':'application/rss+xml,application/xml,text/xml;q=0.9','Accept-Language':'pt-PT,pt;q=0.9,en;q=0.4',
    'User-Agent':'DUIT-Research/2.0 (+https://duit.pt)'}
  });
  if(!res.ok)throw Error('Pesquisa RSS HTTP '+res.status);
  const items=parseRSS((await res.text()).slice(0,1400000),{limit});
  if(items.length)return items;
  throw Error('RSS sem links públicos válidos');
 }catch(e){rssError=String(e.message||e).slice(0,240);}
 finally{clearTimeout(timeout);}
 // Alternativa pública, igualmente sem APIs pagas, caso o feed RSS não esteja disponível.
 const htmlUrl='https://www.bing.com/search?setlang=pt-PT&q='+encodeURIComponent(query);
 try{
  const page=await fetchHtml(htmlUrl,{fetcher,timeoutMs});
  const items=parseBingHTML(page.html,{limit});
  if(items.length)return items;
  throw Error('Página de resultados sem ligações orgânicas verificáveis');
 }catch(e){
  throw Error('Bing RSS: '+rssError+'; HTML: '+String(e.message||e).slice(0,220));
 }
}
module.exports={parseRSS,parseBingHTML,searchBing};
