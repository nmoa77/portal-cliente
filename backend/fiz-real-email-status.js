'use strict';
const known=new Set(['queued','scheduled','sent','delivered','delivery_delayed','opened','clicked','bounced','complained','failed','suppressed','canceled','cancelled']);
const failures=new Set(['bounced','complained','failed','suppressed','canceled','cancelled']);
const sentStates=new Set(['accepted','sent','delivered','opened','clicked']);
const deliveredStates=new Set(['delivered','opened','clicked']);
const eventOf=x=>{const e=String(x||'').trim().toLowerCase().replace(/^email\./,'');return known.has(e)?e:null;};
function statusOf(row){
 if(!row)return 'unsent';
 if(row.state==='SENDING'||row.state==='REVIEW')return 'pending';
 if(row.state==='FAILED')return failures.has(eventOf(row.provider_event))?eventOf(row.provider_event):'failed';
 if(row.state!=='ACCEPTED')return 'unsent';
 return eventOf(row.provider_event)||'accepted';
}
function ensureSchema(db){
 const cols=db.prepare('PRAGMA table_info(fiz_real_emails)').all();
 if(!cols.length)return false;
 for(const col of ['provider_event','provider_checked_at'])if(!cols.some(x=>x.name===col))db.exec('ALTER TABLE fiz_real_emails ADD COLUMN '+col+' TEXT');
 return true;
}
function syncFromList(db,items){
 if(!Array.isArray(items)||!items.length)return 0;
 const columns=db.prepare('PRAGMA table_info(fiz_real_emails)').all();
 if(!columns.some(c=>c.name==='provider_checked_at'))return 0;
 const update=db.prepare("UPDATE fiz_real_emails SET provider_event=?,provider_checked_at=CURRENT_TIMESTAMP WHERE provider_id=? AND state='ACCEPTED' AND lower(trim(recipient))=?");
 let count=0;
 db.transaction(()=>{for(const r of items){const event=eventOf(r.last_event);if(!event||typeof r.id!=='string'||!Array.isArray(r.to)||r.to.length!==1)continue;count+=update.run(event,r.id,String(r.to[0]).trim().toLowerCase()).changes;}})();
 return count;
}
function history(db,quoteId,remoteId){
 if(!remoteId)return [];
 return db.prepare('SELECT state,provider_event,provider_checked_at,created_at,recipient FROM fiz_real_emails WHERE quote_id=? AND remote_id=? ORDER BY id DESC').all(quoteId,remoteId).map(r=>({status:statusOf(r),recipient:r.recipient,sent_at:r.created_at,checked_at:r.provider_checked_at||null}));
}
async function refreshQuote(db,quoteId,{env=process.env,fetcher=globalThis.fetch,limit=6}={}){
 const key=String(env.RESEND_READ_API_KEY||env.RESEND_API_KEY||'').trim();
 const pending=db.prepare("SELECT DISTINCT provider_id FROM fiz_real_emails WHERE quote_id=? AND state='ACCEPTED' AND provider_id IS NOT NULL AND (provider_checked_at IS NULL OR provider_checked_at<datetime('now','-30 seconds')) ORDER BY id DESC LIMIT ?").all(quoteId,limit);
 if(!pending.length)return null;
 if(!key)return 'Consulta do Resend não configurada.';
 let warn=null;
 for(let i=0;i<pending.length;i++){
  const id=pending[i].provider_id;if(!/^[a-zA-Z0-9_-]{1,100}$/.test(id))continue;
  if(i)await new Promise(r=>setTimeout(r,550));
  try{
   const res=await fetcher('https://api.resend.com/emails/'+encodeURIComponent(id),{headers:{Authorization:'Bearer '+key,accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(4000)});
   if(!res.ok){warn=[401,403].includes(res.status)?'A chave Resend não permite consultar a entrega. Configure uma chave com acesso de leitura.':'Não foi possível atualizar todos os estados no Resend.';break;}
   const doc=await res.json();
   if(doc?.id!==id||!eventOf(doc.last_event)||!syncFromList(db,[doc])){warn='O estado de um ou mais envios não pôde ser confirmado.';}
  }catch(_){warn='Não foi possível consultar o Resend neste momento.';break;}
 }
 return warn;
}
module.exports={ensureSchema,syncFromList,history,refreshQuote,statusOf,failures,sentStates,deliveredStates,eventOf};
