'use strict';
// Pesquisa gratuita por assunto: diretórios públicos com fichas empresariais.
// Não são motores de busca alternativos ao Google e não criam contactos
// sem email, nome e localidade comprovados na mesma página.
const {fetchHtml}=require('./prospect-http');

const catalogs=[
 {id:'veterinarios',name:'Clínicas veterinárias',base:'https://empresas.verportugal.net/activity/190/86',pages:59,sector:'Serviços médico-veterinários',terms:['veterin','veterinario','veterinaria','veterinarios','vetclinic','clinica vet','medicina veterinaria','hospital veterinario']},
 {id:'dentistas',name:'Clínicas dentárias',base:'https://empresas.verportugal.net/activity/90/84',pages:80,sector:'Medicina dentária',terms:['dentis','dentaria','dentario','medicina dentaria','odontolog']},
 {id:'ginasios',name:'Ginásios',base:'https://empresas.verportugal.net/activity/120/804',pages:6,sector:'Fitness e ginásios',terms:['ginasio','ginasios','fitness','musculacao']},
 {id:'restaurantes',name:'Restaurantes',base:'https://empresas.verportugal.net/activity/70/1',pages:1600,sector:'Restauração',terms:['restaurante','restaurantes','restauracao','tasca','marisqueira']},
 {id:'imobiliarias',name:'Imobiliárias',base:'https://empresas.verportugal.net/activity/100/167',pages:500,sector:'Mediação imobiliária',terms:['imobiliaria','imobiliarias','mediacao imobiliaria','imoveis']},
 {id:'construcao',name:'Construção civil',base:'https://empresas.verportugal.net/activity/1040/91',pages:380,sector:'Construção civil',terms:['construcao','construcoes','empreiteiro','empreiteiros','obras','remodelacao']},
 {id:'arquitetos',name:'Arquitetos',base:'https://empresas.verportugal.net/activity/250/54',pages:185,sector:'Arquitetura',terms:['arquiteto','arquitetos','arquitetura','architect']},
 {id:'serralharias',name:'Serralharias',base:'https://empresas.verportugal.net/activity/1040/202',pages:340,sector:'Serralharia e metalomecânica',terms:['serralharia','serralharias','serralheiro','serralheiros','metalomecanica']},
 {id:'cabeleireiros',name:'Cabeleireiros',base:'https://empresas.verportugal.net/activity/120/802',pages:890,sector:'Beleza e cabeleireiros',terms:['cabeleireiro','cabeleireiros','cabeleireira','cabeleireiras','salao de beleza','barbearia']},
 {id:'fisioterapia',name:'Fisioterapia',base:'https://empresas.verportugal.net/activity/90/121',pages:35,sector:'Fisioterapia',terms:['fisioterapia','fisioterapeuta','fisioterapeutas','reabilitacao fisica']},
 {id:'oficinas',name:'Oficinas',base:'https://empresas.verportugal.net/activity/30/181',pages:55,sector:'Oficinas automóveis',terms:['oficina','oficinas','mecanica auto','mecanico','mecanicos']},
 {id:'clinicas',name:'Clínicas médicas',base:'https://empresas.verportugal.net/activity/90/47',pages:30,sector:'Saúde',terms:['clinica medica','clinicas medicas','consultorios medicos']}
];
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const stopWords=new Set(['em','de','da','do','dos','das','com','para','um','uma','o','a','os','as','no','na','nos','nas','email','contacto','contactos','empresa','empresas','portugal','continente','site','web','website','profissional','profissionais','servico','servicos','perto']);
function words(s){return norm(s).split(/\s+/).filter(w=>w.length>=4&&!stopWords.has(w));}
function matchCatalog(query){
 const n=norm(query);
 return catalogs.find(c=>c.terms.some(t=>{
  const term=norm(t);return (n===term)||n.split(/\s+/).some(w=>w.startsWith(term)||term.startsWith(w)&&w.length>=5)||n.includes(term)&&term.includes(' ');
 }))||null;
}
function extractCategories(html){
 const result=[],seen=new Set();
 for(const a of String(html||'').matchAll(/<a\b([^>]*?)>([\s\S]{1,350}?)<\/a>/gi)){
  const href=a[1].match(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
  if(!href)continue;
  const raw=(href[1]||href[2]).replace(/&amp;/gi,'&');let url;
  try{url=new URL(raw,'https://empresas.verportugal.net/');}catch(_){continue;}
  if(url.hostname!=='empresas.verportugal.net'||!/^\/activity\/\d+\/\d+\/?$/.test(url.pathname))continue;
  const label=a[2].replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
  if(label.length<4||label.length>100||seen.has(url.pathname))continue;
  seen.add(url.pathname);result.push({id:'directory-'+url.pathname.replace(/\D/g,'-'),name:label,
   base:url.origin+url.pathname.replace(/\/$/,''),pages:12,sector:label});
 }
 return result;
}
function matchCategories(query,categories){
 const ws=words(query);
 if(!ws.length)return null;
 const matches=(categories||[]).map(c=>{
  const title=norm(c.name),ts=words(c.name);
  let score=0;
  for(const w of ws)if(ts.some(t=>t.startsWith(w.slice(0,Math.min(w.length,6)))||w.startsWith(t.slice(0,Math.min(t.length,6)))))score++;
  return {category:c,score:score/Math.max(1,ws.length),matched:score};
 }).filter(x=>x.matched>0).sort((a,b)=>b.score-a.score||b.matched-a.matched);
 return matches[0]?.score>=0.5?matches[0].category:null;
}
function ensure(db){
 db.exec("CREATE TABLE IF NOT EXISTS prospect_custom_topic_paging ("+
  "query_key TEXT PRIMARY KEY, topic_id TEXT NOT NULL, next_page INTEGER NOT NULL DEFAULT 1,"+
  "last_at TEXT NOT NULL DEFAULT (datetime('now')))");
}
function pagesFor(db,input,category,{count=12}={}){
 ensure(db);
 const key=category.id+':'+norm(input);
 const rec=db.prepare('SELECT next_page FROM prospect_custom_topic_paging WHERE query_key=?').get(key);
 const total=Math.max(1,Number(category.pages)||1);
 const start=Math.min(total,Math.max(1,Number(rec?.next_page)||1));
 const howMany=Math.min(16,Math.max(1,Number(count)||12),total);
 const sources=Array.from({length:howMany},(_,i)=>{
  const pg=(start-1+i)%total+1;
  return {name:category.name+' · página '+pg,sector:category.sector,location:'',
   url:category.base+'?pg='+pg+'&sc=',follow:false,maxDetails:0,
   kind:'topic-directory',directory:'verportugal',topicKey:category.id};
 });
 const next=(start-1+howMany)%total+1;
 db.prepare("INSERT INTO prospect_custom_topic_paging(query_key,topic_id,next_page,last_at) VALUES (?,?,?,datetime('now'))"+
  " ON CONFLICT(query_key) DO UPDATE SET next_page=excluded.next_page,last_at=excluded.last_at")
  .run(key,category.id,next);
 return {sources,category:category.name,startingPage:start,nextPage:next};
}
async function topicSources(db,query,{fetcher=globalThis.fetch,count=12}={}){
 let category=matchCatalog(query);
 let source='catalog';
 if(!category){
  try{
   const page=await fetchHtml('https://empresas.verportugal.net/',{fetcher,timeoutMs:8000});
   category=matchCategories(query,extractCategories(page.html));
   if(category)source='directory-index';
  }catch(_){}
 }
 if(!category)return {sources:[],category:null,source:'unavailable'};
 return {...pagesFor(db,query,category,{count}),source};
}
// Para a pesquisa geral: rodar as páginas dos catálogos já conhecidos.
 // Não é um segundo motor de busca; são fichas públicas verificáveis.
function automaticDirectorySources(db,{count=12,shouldSkip=()=>false}={}){
 const sources=[],seen=new Set();
 const max=Math.min(20,Math.max(0,Number(count)||0));
 if(!max)return sources;
 for(let round=0;round<2 && sources.length<max;round++){
  for(const category of catalogs){
   if(sources.length>=max)break;
   // Avançar mesmo quando uma página já foi consultada recentemente.
   for(let attempt=0;attempt<Math.min(category.pages,4);attempt++){
    const source=pagesFor(db,'__automatic__',category,{count:1}).sources[0];
    if(seen.has(source.url)||shouldSkip(source.url))continue;
    sources.push(source);seen.add(source.url);break;
   }
  }
 }
 return sources;
}
module.exports={topicSources,matchCatalog,extractCategories,matchCategories,pagesFor,ensure,automaticDirectorySources};
