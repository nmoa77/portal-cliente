'use strict';
const {getSources}=require('./prospect-sources');
const {identify}=require('./prospect-identify');
const {findLinks,fromProfile}=require('./prospect-detail');
const {validateEmail}=require('./prospect-validator');

function safePublicUrl(value){
 const u=new URL(String(value));
 if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error('Endereço HTTPS inválido');
 const host=u.hostname.toLowerCase();
 if(host==='localhost'||host.endsWith('.local')||host.endsWith('.internal')||
    /^(\d{1,3}\.){3}\d{1,3}$/.test(host)||host.includes(':'))throw Error('Origem não pública');
 u.hash='';
 return u;
}
async function fetchHtml(url,fetcher,timeoutMs){
 const target=safePublicUrl(url);
 const response=await fetcher(target.href,{
  signal:AbortSignal.timeout(timeoutMs),redirect:'follow',
  headers:{'User-Agent':'DUIT-Prospecting/1.1 (+https://duit.pt)','Accept':'text/html,application/xhtml+xml'}
 });
 if(!response.ok)throw Error('HTTP '+response.status);
 const actual=safePublicUrl(response.url||target.href);
 if(actual.hostname.replace(/^www\./,'')!==target.hostname.replace(/^www\./,''))throw Error('Redirecionamento para outro domínio');
 const type=response.headers?.get?.('content-type')||'';
 if(type&&!/text\/html|application\/xhtml\+xml/i.test(type))throw Error('Conteúdo não HTML');
 const html=(await response.text()).slice(0,1800000);
 return {html,url:actual.href};
}
async function discover({limit=250,fetcher=globalThis.fetch,onProgress}={}){
 if(typeof fetcher!=='function')throw Error('Node.js com fetch é necessário');
 const max=Math.min(300,Math.max(1,Number(limit)||250));
 const sources=getSources(),candidates=[],errors=[];
 const seenEmail=new Set(),seenCompany=new Set(),seenWebsite=new Set();
 const progress={phase:'preparing',currentSource:'',sourceUrl:'',sourcesTotal:sources.length,
  sourcesDone:0,pagesDone:0,pagesTotal:sources.length,found:0,checked:0,rejected:0,errors:0};
 let stopped=false;
 function emit(phase,source){
  progress.phase=phase||progress.phase;
  if(source){progress.currentSource=source.name||source.sector||new URL(source.url).hostname;progress.sourceUrl=source.url;}
  progress.found=candidates.length;
  progress.errors=errors.length;
  if(typeof onProgress==='function')onProgress({...progress,lastErrors:errors.slice(-6)});
 }
 async function collect(entries){
  for(const entry of entries){
   if(candidates.length>=max){stopped=true;break;}
   const email=String(entry.email||'').trim().toLowerCase();
   const company=String(entry.company||'').trim().toLocaleLowerCase('pt-PT');
   const website=String(entry.website||'').toLowerCase().replace(/\/+$/,'');
   if(!email||!company||seenEmail.has(email)||seenCompany.has(company)||(website&&seenWebsite.has(website))){progress.rejected++;continue;}
   emit('validating');
   if(!await validateEmail(email)){progress.rejected++;continue;}
   seenEmail.add(email);seenCompany.add(company);if(website)seenWebsite.add(website);
   candidates.push(entry);
   emit('validating');
  }
 }
 emit('preparing');
 for(const source of sources){
  if(stopped)break;
  emit('fetching',source);
  let page;
  try{
   page=await fetchHtml(source.url,fetcher,10000);
   progress.pagesDone++;progress.checked++;
   emit('extracting',source);
   // As fichas individuais também contam como fontes públicas.
   await collect([...identify(page.html,source),...(source.follow===false?fromProfile(page.html,source,page.url):[])]);
   if(!stopped){
    const detailLinks=source.follow===false?[]:findLinks(page.html,page.url,{limit:Math.min(28,source.maxDetails||18)});
    progress.pagesTotal+=detailLinks.length;
    emit('crawling',source);
    for(const detail of detailLinks){
     if(stopped)break;
     progress.currentSource=detail.label;progress.sourceUrl=detail.url;
     emit('fetching');
     try{
      const child=await fetchHtml(detail.url,fetcher,8000);
      progress.checked++;
      emit('extracting');
      await collect([...identify(child.html,{...source,url:child.url}),...fromProfile(child.html,source,child.url)]);
     }catch(e){errors.push({source:detail.url,error:String(e.message||e).slice(0,180)});}
     progress.pagesDone++;
     emit('crawling',source);
    }
   }
  }catch(e){
   errors.push({source:source.url,error:String(e.message||e).slice(0,180)});
   progress.pagesDone++;emit('error',source);
  }
  progress.sourcesDone++;
  emit('source_done',source);
 }
 emit('finished');
 return {candidates,errors,checked:progress.checked,sources:sources.length,progress};
}
module.exports={discover,safePublicUrl};
