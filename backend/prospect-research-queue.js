'use strict';
// A fila de pesquisa é persistente: um novo clique escolhe novas combinações
// de distrito/setor e evita voltar às mesmas páginas nas rondas seguintes.
const {getSources}=require('./prospect-sources');
const {automaticDirectorySources}=require('./prospect-topic-sources');
const districts=[
 'Viana do Castelo','Braga','Porto','Vila Real','Bragança','Aveiro',
 'Viseu','Guarda','Coimbra','Castelo Branco','Leiria','Santarém',
 'Lisboa','Portalegre','Setúbal','Évora','Beja','Faro'
];
const sectors=[
 'construção civil','carpintaria e serralharia','oficina automóvel',
 'fisioterapia','clínica dentária','centro de estudos','imobiliária',
 'ginásio e estúdio de dança','alojamento local','restaurante',
 'instalações elétricas','empresas de limpeza','indústria alimentar',
 'arquitetura','transportes','agricultura e produtores locais'
];
function ensure(db){
 db.exec(
  "CREATE TABLE IF NOT EXISTS prospect_research_topics ("+
  "id INTEGER PRIMARY KEY AUTOINCREMENT, district TEXT NOT NULL,sector TEXT NOT NULL,"+
  "query TEXT NOT NULL UNIQUE,used INTEGER NOT NULL DEFAULT 0,"+
  "last_attempt TEXT,error TEXT);"+
  "CREATE TABLE IF NOT EXISTS prospect_research_urls ("+
  "url TEXT PRIMARY KEY,attempts INTEGER NOT NULL DEFAULT 0,"+
  "last_attempt TEXT,found INTEGER NOT NULL DEFAULT 0,last_error TEXT);"+
  "CREATE TABLE IF NOT EXISTS prospect_research_migrations(key TEXT PRIMARY KEY, applied_at TEXT DEFAULT (datetime('now')));"
 );
 // Após rever a validação, páginas que antes deram zero devem poder ser
 // reavaliadas uma única vez. Não remove empresas, emails nem histórico de runs.
 const resetKey='20261211_recheck_zero_after_email_validation_fix';
 if(!db.prepare('SELECT key FROM prospect_research_migrations WHERE key=?').get(resetKey)){
  db.transaction(()=>{
   db.prepare('DELETE FROM prospect_research_urls WHERE COALESCE(found,0)=0').run();
   db.prepare('INSERT INTO prospect_research_migrations(key) VALUES (?)').run(resetKey);
  })();
 }
 // Distribui regiões e setores de forma alternada, incluindo interior e litoral.
 const insert=db.prepare('INSERT OR IGNORE INTO prospect_research_topics(district,sector,query) VALUES (?,?,?)');
 db.transaction(()=>{
  for(let n=0;n<districts.length*sectors.length;n++){
   const district=districts[n%districts.length];
   const sector=sectors[(Math.floor(n/districts.length)+(n%districts.length)*7)%sectors.length];
   // Não limitar a resultados .pt: empresas portuguesas também usam .com.
   insert.run(district,sector,sector+' '+district+' empresa email contactos Portugal');
  }
 })();
}
const normalizeUrl=url=>{try{
 const u=new URL(String(url));if(u.protocol!=='https:')return '';
 u.hash='';u.searchParams.forEach((_v,k)=>{if(/^utm_|^fbclid$|^gclid$/i.test(k))u.searchParams.delete(k);});
 return u.href.replace(/\/$/,'');
}catch(_){return '';}};
function seenRecently(db,url,days=21){
 const key=normalizeUrl(url);if(!key)return true;
 const row=db.prepare("SELECT last_attempt FROM prospect_research_urls WHERE url=?").get(key);
 if(!row?.last_attempt)return false;
 const age=Date.now()-Date.parse(row.last_attempt.replace(' ','T')+'Z');
 if(!Number.isFinite(age))return false;
 // Evitar bloquear 21 dias fontes vazias ou que falharam temporariamente.
 const error=String(db.prepare("SELECT last_error FROM prospect_research_urls WHERE url=?").get(key)?.last_error||'');
 const wait=error?(/CERT|SSL|UNABLE_TO_VERIFY/i.test(error)?7*86400000:3*3600000)
   :Number(db.prepare("SELECT found FROM prospect_research_urls WHERE url=?").get(key)?.found||0)>0
    ?days*86400000:24*3600000;
 return age>=0&&age<wait;
}
function recordUrl(db,url,{found=0,error=''}={}){
 const key=normalizeUrl(url);if(!key)return;
 db.prepare(
  "INSERT INTO prospect_research_urls(url,attempts,last_attempt,found,last_error) VALUES (?,1,datetime('now'),?,?)"+
  " ON CONFLICT(url) DO UPDATE SET attempts=attempts+1,last_attempt=datetime('now'),"+
  " found=excluded.found,last_error=excluded.last_error"
 ).run(key,Math.max(0,Number(found)||0),String(error||'').slice(0,400));
}
function plan(db,{queries=9,seeds=3}={}){
 ensure(db);
 const n=Math.max(1,Math.min(16,Number(queries)||9));
 const selected=db.prepare("SELECT id,district,sector,query,used FROM prospect_research_topics ORDER BY used ASC,COALESCE(last_attempt,'') ASC,id ASC LIMIT ?").all(n);
 // Marcar já no início evita repetir temas se houver reinício do servidor.
 const mark=db.prepare("UPDATE prospect_research_topics SET used=used+1,last_attempt=datetime('now'),error=NULL WHERE id=?");
 db.transaction(()=>{for(const t of selected)mark.run(t.id);})();
 const target=Math.max(0,Math.min(20,Number(seeds)||0));
 const items=getSources().filter(x=>!seenRecently(db,x.url,21)).slice(0,target);
 // A lista fixa acaba por ficar toda em cooldown. Completar com páginas
 // de diretórios setoriais, usando a paginação persistente e o mesmo histórico.
 if(items.length<target)items.push(...automaticDirectorySources(db,{
  count:target-items.length,shouldSkip:url=>seenRecently(db,url,21)
 }));
 return {queries:selected.map(x=>({...x})),sources:items,remaining:db.prepare('SELECT COUNT(*) c FROM prospect_research_topics WHERE used=(SELECT MIN(used) FROM prospect_research_topics)').get().c};
}
function releaseUnusedTopics(db,topics,attempted){
 const remaining=(Array.isArray(topics)?topics:[]).slice(Math.max(0,Number(attempted)||0));
 if(!remaining.length)return;
 const sql=db.prepare("UPDATE prospect_research_topics SET used=MAX(0,used-1),last_attempt=NULL WHERE id=? AND used>0");
 db.transaction(()=>{for(const t of remaining)if(t?.id!=null)sql.run(t.id);})();
}
function topicError(db,id,error){
 db.prepare('UPDATE prospect_research_topics SET error=? WHERE id=?').run(String(error).slice(0,400),id);
}
function stats(db){
 const topics=db.prepare('SELECT COUNT(*) total,MIN(used) minUsed,MAX(used) maxUsed FROM prospect_research_topics').get();
 const recent=db.prepare("SELECT COUNT(*) c FROM prospect_research_urls WHERE last_attempt>=datetime('now','-21 days')").get().c;
 return {topicsTotal:topics.total,leastUsed:topics.minUsed,mostUsed:topics.maxUsed,urlsVisited21d:recent};
}
module.exports={ensure,plan,recordUrl,seenRecently,topicError,releaseUnusedTopics,stats,normalizeUrl};
