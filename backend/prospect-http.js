'use strict';
const https=require('node:https');
const zlib=require('node:zlib');
const {URL}=require('node:url');

const UA='Mozilla/5.0 (compatible; DUIT-Research/2.0; +https://duit.pt)';
function safeUrl(input){
 const u=new URL(String(input||''));
 if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error('É necessário HTTPS público');
 const h=u.hostname.toLowerCase();
 if(h==='localhost'||h.endsWith('.local')||h.endsWith('.internal')||h.endsWith('.localhost')||
    /^(\d{1,3}\.){3}\d{1,3}$/.test(h)||h.includes(':'))throw Error('Endereço não público');
 u.hash='';
 return u;
}
function sameSite(a,b){
 return safeUrl(a).hostname.replace(/^www\./,'')===safeUrl(b).hostname.replace(/^www\./,'');
}
function failure(e){
 const causes=[];
 function walk(x,depth){
  if(!x||depth>3)return;
  const code=x.code||x.name||'erro';
  const msg=String(x.message||'').replace(/\s+/g,' ').slice(0,120);
  if(!causes.some(c=>c===code+': '+msg))causes.push(code+': '+msg);
  if(Array.isArray(x.errors))for(const y of x.errors.slice(0,3))walk(y,depth+1);
  if(x.cause)walk(x.cause,depth+1);
 }
 walk(e,0);return causes.join(' | ').slice(0,450)||'Falha de ligação desconhecida';
}
async function fetchTransport(url,fetcher,timeoutMs){
 const target=safeUrl(url);
 let current=target.href;
 for(let hops=0;hops<3;hops++){
  const res=await fetcher(current,{
   signal:AbortSignal.timeout(timeoutMs),redirect:'manual',
   headers:{'User-Agent':UA,'Accept':'text/html,application/xhtml+xml','Accept-Language':'pt-PT,pt;q=0.9,en;q=0.5'}
  });
  const status=Number(res.status||0);
  if(status>=300&&status<400){
   const loc=res.headers?.get?.('location');
   if(!loc)throw Error('Redirecionamento sem endereço (HTTP '+status+')');
   const next=safeUrl(new URL(loc,current).href);
   if(!sameSite(target.href,next.href))throw Error('Redirecionamento externo recusado');
   current=next.href;continue;
  }
  if(!res.ok)throw Error('HTTP '+status);
  const type=res.headers?.get?.('content-type')||'';
  if(type&&!/text\/html|application\/xhtml\+xml/i.test(type))throw Error('Formato não HTML: '+type.slice(0,65));
  const html=(await res.text()).slice(0,2200000);
  return {html,url:current,transport:'fetch'};
 }
 throw Error('Demasiados redirecionamentos');
}
function nodeRequest(url,timeoutMs){
 const target=safeUrl(url);
 return new Promise((resolve,reject)=>{
  const req=https.get(target,{
   family:4,timeout:timeoutMs,
   headers:{'User-Agent':UA,'Accept':'text/html,application/xhtml+xml',
    'Accept-Language':'pt-PT,pt;q=0.9,en;q=0.5','Accept-Encoding':'gzip,deflate','Connection':'close'}
  },res=>{
   const status=res.statusCode||0;
   if(status>=300&&status<400){
    const loc=res.headers.location;res.resume();
    if(!loc)return reject(Error('Redirecionamento sem destino'));
    let next;
    try{next=safeUrl(new URL(loc,target.href).href);}catch(e){return reject(e);}
    if(!sameSite(target.href,next.href))return reject(Error('Redirecionamento externo recusado'));
    return resolve({redirect:next.href});
   }
   if(status<200||status>=300){res.resume();return reject(Error('HTTP '+status));}
   if(res.headers['content-type']&&!/text\/html|application\/xhtml\+xml/i.test(res.headers['content-type'])){
    res.resume();return reject(Error('Formato não HTML'));
   }
   const chunks=[];let total=0;
   res.on('data',chunk=>{
    total+=chunk.length;
    if(total>2200000){req.destroy(Error('Página maior que 2,2 MB'));return;}
    chunks.push(chunk);
   });
   res.on('error',reject);
   res.on('end',()=>{
    try{
     const bytes=Buffer.concat(chunks);
     const encoding=String(res.headers['content-encoding']||'').toLowerCase();
     const decoded=encoding.includes('gzip')?zlib.gunzipSync(bytes):
       encoding.includes('deflate')?zlib.inflateSync(bytes):bytes;
     resolve({html:decoded.toString('utf8').slice(0,2200000),url:target.href,transport:'https-ipv4'});
    }catch(e){reject(e);}
   });
  });
  req.setTimeout(timeoutMs,()=>req.destroy(Object.assign(Error('Timeout HTTPS'),{code:'ETIMEDOUT'})));
  req.on('error',reject);
 });
}
async function ipv4Transport(url,timeoutMs){
 let current=safeUrl(url).href;
 for(let hops=0;hops<3;hops++){
  const r=await nodeRequest(current,timeoutMs);
  if(r.redirect){current=r.redirect;continue;}
  return r;
 }
 throw Error('Demasiados redirecionamentos');
}
async function fetchHtml(url,{fetcher=globalThis.fetch,timeoutMs=12000,fallback=true}={}){
 const safe=safeUrl(url);
 try{return await fetchTransport(safe.href,fetcher,timeoutMs);}
 catch(e){
  const first=failure(e);
  // Não repetir HTTP 404/403/429; são respostas reais do servidor.
  if(!fallback||/\bHTTP (?:4\d\d|5\d\d)\b/.test(first)||/Formato não HTML|Redirecionamento externo|público/.test(first))
   throw Error(first);
  try{return await ipv4Transport(safe.href,timeoutMs);}
  catch(other){throw Error('fetch: '+first+'; HTTPS IPv4: '+failure(other));}
 }
}
module.exports={fetchHtml,safeUrl,sameSite,failure};
