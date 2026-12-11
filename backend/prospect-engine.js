'use strict';
const {getSources}=require('./prospect-sources');
const {identify}=require('./prospect-identify');
const {findLinks,fromProfile}=require('./prospect-detail');
const {validateEmail}=require('./prospect-validator');
const {fetchHtml:fetchPublicHtml,safeUrl}=require('./prospect-http');
const {headingCards}=require('./prospect-directory');

const safePublicUrl=safeUrl;
async function fetchHtml(url,fetcher,timeoutMs){return fetchPublicHtml(url,{fetcher,timeoutMs});}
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
   await collect([...headingCards(page.html,source),...identify(page.html,source),...(source.follow===false?fromProfile(page.html,source,page.url):[])]);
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
      await collect([...headingCards(child.html,{...source,url:child.url}),...identify(child.html,{...source,url:child.url}),...fromProfile(child.html,source,child.url)]);
     }catch(e){errors.push({source:detail.url,error:String(e.message||e).slice(0,430)});}
     progress.pagesDone++;
     emit('crawling',source);
    }
   }
  }catch(e){
   errors.push({source:source.url,error:String(e.message||e).slice(0,430)});
   progress.pagesDone++;emit('error',source);
  }
  progress.sourcesDone++;
  emit('source_done',source);
 }
 emit('finished');
 return {candidates,errors,checked:progress.checked,sources:sources.length,progress};
}
module.exports={discover,safePublicUrl};
