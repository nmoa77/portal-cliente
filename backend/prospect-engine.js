'use strict';
const {getSources}=require('./prospect-sources');
const {identify}=require('./prospect-identify');
const {findLinks,fromProfile}=require('./prospect-detail');
const {validateEmail}=require('./prospect-validator');
const {fetchHtml:fetchPublicHtml,safeUrl}=require('./prospect-http');
const {headingCards}=require('./prospect-directory');
const {parseVerPortugal}=require('./prospect-verportugal');
const {getMailtos}=require('./prospect-identify');
const {companyLinks}=require('./prospect-directory-links');
const {searchGoogle}=require('./prospect-web-discovery');

async function fetchHtml(url,fetcher,timeoutMs){return fetchPublicHtml(url,{fetcher,timeoutMs});}
async function discover({
 limit=300,fetcher=globalThis.fetch,onProgress,
 researchPlan=null,shouldSkipUrl=()=>false,onPageResult=()=>{},onTopicError=()=>{}
}={}){
 if(typeof fetcher!=='function')throw Error('Node.js com fetch é necessário');
 const max=Math.min(300,Math.max(1,Number(limit)||300));
 const original=(researchPlan&&Array.isArray(researchPlan.sources))?researchPlan.sources:getSources();
 const topics=researchPlan&&Array.isArray(researchPlan.queries)?researchPlan.queries:[];
 const sources=[],candidateURLs=new Set(),candidates=[],errors=[];
 const seenEmail=new Set(),seenCompany=new Set(),seenWebsite=new Set();
 const progress={
  phase:'preparing',currentSource:'',sourceUrl:'',currentQuery:'',
  topicCategory:researchPlan?.category||'',searchMethod:researchPlan?.searchMethod||'google',
  region:'',sector:'',queriesDone:0,queriesTotal:topics.length,
  sourcesTotal:0,sourcesDone:0,pagesDone:0,pagesTotal:0,found:0,checked:0,rejected:0,
  discoveredUrls:0,alreadyResearched:0,extracted:0,rejectedEmail:0,rejectedDuplicate:0,sourceReports:[],errors:0
 };
 let stopped=false,googleErrors=0;
 function emit(phase,source){
  progress.phase=phase||progress.phase;
  if(source){
   progress.currentSource=source.name||source.sector||new URL(source.url).hostname;
   progress.sourceUrl=source.url;
   if(source.kind==='search'){progress.region=source.hintDistrict||'';progress.sector=source.querySector||'';}
   else{progress.region=source.location||'';progress.sector=source.sector||'';}
  }
  progress.found=candidates.length;
  progress.errors=errors.length;
  if(typeof onProgress==='function')onProgress({...progress,lastErrors:errors.slice(-6)});
 }
 function queueSource(source){
  const u=safeUrl(source.url),key=u.href.replace(/\/$/,'');
  if(candidateURLs.has(key))return;
  candidateURLs.add(key);
  if(shouldSkipUrl(key)){progress.alreadyResearched++;return;}
  sources.push({...source,url:u.href});
  progress.sourcesTotal=sources.length;
  progress.pagesTotal++;
 }
 async function collect(entries){
  progress.extracted+=(entries||[]).length;
  for(const entry of entries){
   if(candidates.length>=max){stopped=true;break;}
   const email=String(entry.email||'').trim().toLowerCase();
   const company=String(entry.company||'').trim().toLocaleLowerCase('pt-PT');
   const website=String(entry.website||'').toLowerCase().replace(/\/+$/,'');
   if(!email||!company||seenEmail.has(email)||seenCompany.has(company)||(website&&seenWebsite.has(website))){
    progress.rejected++;progress.rejectedDuplicate++;continue;
   }
   emit('validating');
   if(!await validateEmail(email)){progress.rejected++;progress.rejectedEmail++;continue;}
   seenEmail.add(email);seenCompany.add(company);
   if(website)seenWebsite.add(website);
   candidates.push(entry);
   emit('validating');
  }
 }
 emit('preparing');
 for(const seed of original){
  try{queueSource(seed);}catch(e){errors.push({source:String(seed.url||''),error:'URL de origem inválido'});}
 }
 // Cada execução consulta novas combinações de região+setor, e regista os temas já usados.
 for(const topic of topics){
  progress.currentQuery=topic.query;progress.region=topic.district;progress.sector=topic.sector;
  progress.currentSource='Pesquisa Google por setor e distrito';progress.sourceUrl='';
  emit('searching');
  try{
   const results=await searchGoogle(topic.query,{fetcher,limit:6,timeoutMs:12000});
   for(const hit of results){
    if(progress.discoveredUrls>=60)break;
    try{
     const before=sources.length;
     queueSource({
      name:hit.title,kind:'search',url:hit.url,sector:'Serviços',location:'',
      querySector:topic.sector,hintDistrict:topic.district,
      follow:false,maxDetails:0
     });
     if(sources.length>before)progress.discoveredUrls++;
    }catch(_){}
   }
   if(!results.length)onTopicError(topic.id,'Google sem links públicos válidos');
   else googleErrors=0;
  }catch(e){
   const msg=String(e.message||e).slice(0,320);
   errors.push({source:'Pesquisa Google: '+topic.query,error:msg});
   onTopicError(topic.id,msg);
   googleErrors++;
  }
  progress.queriesDone++;emit('search_done');
  if(googleErrors>=2){
   progress.googleStatus='unavailable';
   emit('google_unavailable');
   break; // Os restantes temas não são desperdiçados quando o Google bloqueia.
  }
 }
 if(topics.length&&progress.queriesDone>0&&googleErrors===progress.queriesDone){
  progress.googleStatus='unavailable';emit('google_unavailable');
 }
 // A pesquisa só usa páginas que tenham evidência pública de nome + email + localidade.
 for(const source of sources){
  if(stopped)break;
  emit('fetching',source);
  let pageFound=0,sourceError='',pageEmails=0,pageCards=0;
  try{
   const page=await fetchHtml(source.url,fetcher,10000);
   pageEmails=getMailtos(page.html).length;
   progress.pagesDone++;progress.checked++;
   emit('extracting',source);
   const fromMain=source.directory==='verportugal'
    ?parseVerPortugal(page.html,source)
    :[
      ...headingCards(page.html,source),
      ...identify(page.html,source),
      ...(source.follow===false?fromProfile(page.html,source,page.url):[])
     ];
   pageCards=fromMain.length;
   const before=candidates.length;
   await collect(fromMain);
   pageFound=candidates.length-before;
   if(!stopped){
    const details=source.follow===false?[]:
     (source.directory==='ligaempresas'
      ? companyLinks(page.html,page.url,{limit:Math.min(45,source.maxDetails||35)})
      : findLinks(page.html,page.url,{limit:Math.min(10,source.maxDetails||6)}));
    progress.pagesTotal+=details.length;
    emit('crawling',source);
    for(const detail of details){
     if(stopped)break;
     progress.currentSource=detail.label;progress.sourceUrl=detail.url;
     if(shouldSkipUrl(detail.url)){progress.alreadyResearched++;progress.pagesDone++;emit('crawling',source);continue;}
     emit('fetching');
     let detailFound=0,detailError='';
     try{
      const child=await fetchHtml(detail.url,fetcher,8000);progress.checked++;emit('extracting');
      const countBefore=candidates.length;
      await collect([...headingCards(child.html,{...source,url:child.url}),
       ...identify(child.html,{...source,url:child.url}),...fromProfile(child.html,source,child.url)]);
      detailFound=candidates.length-countBefore;
     }catch(e){
      detailError=String(e.message||e).slice(0,430);
      errors.push({source:detail.url,error:detailError});
     }
     onPageResult({url:detail.url,found:detailFound,error:detailError});
     progress.pagesDone++;emit('crawling',source);
    }
   }
  }catch(e){
   sourceError=String(e.message||e).slice(0,430);
   errors.push({source:source.url,error:sourceError});progress.pagesDone++;emit('error',source);
  }
  onPageResult({url:source.url,found:pageFound,error:sourceError});
  progress.sourceReports.push({source:source.name||source.url,url:source.url,emailsOnPage:pageEmails,cardsExtracted:pageCards,accepted:pageFound,error:sourceError});
  if(progress.sourceReports.length>30)progress.sourceReports.shift();
  progress.sourcesDone++;emit('source_done',source);
 }
 emit('finished');
 return {candidates,errors,checked:progress.checked,sources:sources.length,progress};
}
module.exports={discover,safePublicUrl:safeUrl};
