'use strict';
const {getSources}=require('./prospect-sources');
const {validateEmail}=require('./prospect-validator');
async function discover({limit=100,fetcher=globalThis.fetch}={}) {
 const candidates=[], errors=[], seen=new Set();
 for(const source of getSources()){
  if(candidates.length>=limit)break;
  try {
   const response=await fetcher(source.url,{signal:AbortSignal.timeout(15000),redirect:'error',headers:{'User-Agent':'DUIT directory research'}});
   if(!response.ok)throw Error('HTTP '+response.status);
   const html=(await response.text()).slice(0,2000000);
   const matches=html.matchAll(/href\s*=\s*["']mailto:([^"'?\s]+)[^"']*["']/gi);
   for(const match of matches){
    const email=match[1].toLowerCase();
    if(seen.has(email))continue;
    seen.add(email);
    if(!await validateEmail(email))continue;
    candidates.push({email,source:source.url,sector:source.sector||null,location:source.location||null,status:'needs_review'});
    if(candidates.length>=limit)break;
   }
  }catch(e){errors.push({source:source.url,error:e.message});}
 }
 return {candidates,errors};
}
module.exports={discover};
