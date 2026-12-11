'use strict';
const {getSources}=require('./prospect-sources');
const {identify}=require('./prospect-identify');
const {validateEmail}=require('./prospect-validator');
// Só fontes públicas, sem APIs pagas. Não faz suposições a partir do domínio do email.
async function discover({limit=100,fetcher=globalThis.fetch,onProgress}={}){
 if(typeof fetcher!=='function')throw new Error('Node.js com fetch é necessário');
 const max=Math.min(100,Math.max(1,Number(limit)||100));
 const candidates=[],errors=[],seenEmail=new Set(),seenCompany=new Set(),seenWebsite=new Set();
 const sources=getSources();
 let checked=0;
 for(const source of sources){
  if(candidates.length>=max)break;
  try{
   const url=new URL(source.url);
   if(url.protocol!=='https:')throw Error('Fonte HTTPS obrigatória');
   const response=await fetcher(url.href,{signal:AbortSignal.timeout(15000),redirect:'follow',
     headers:{'User-Agent':'DUIT-Prospecting/1.0 (+https://duit.pt)','Accept':'text/html'}});
   if(!response.ok)throw Error('HTTP '+response.status);
   const type=response.headers.get('content-type')||'';
   if(!/text\/html|application\/xhtml\+xml/i.test(type))throw Error('Formato não HTML');
   const html=(await response.text()).slice(0,2000000);
   checked++;
   const entries=identify(html,source).slice(0,300);
   for(const entry of entries){
    if(candidates.length>=max)break;
    const email=entry.email.toLowerCase(),company=entry.company.toLocaleLowerCase('pt-PT').trim();
    const website=(entry.website||'').replace(/\/+$/,'').toLowerCase();
    if(seenEmail.has(email)||seenCompany.has(company)||(website&&seenWebsite.has(website)))continue;
    if(!await validateEmail(email))continue;
    seenEmail.add(email);seenCompany.add(company);if(website)seenWebsite.add(website);
    candidates.push(entry);
   }
  }catch(e){errors.push({source:source.url,error:String(e.message||e).slice(0,180)});}
  if(typeof onProgress==='function')onProgress({checked,found:candidates.length,errors:errors.length});
 }
 return {candidates,errors,checked,sources:sources.length};
}
module.exports={discover};
