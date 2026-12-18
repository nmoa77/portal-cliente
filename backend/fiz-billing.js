'use strict';
const {randomUUID}=require('node:crypto');
const fiz=require('./fiz-client');
const cents=v=>typeof v==='number'&&Number.isFinite(v)?Math.round(v*100):null;
const dateOnly=v=>{
 const s=String(v||'').slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s)return null;
 return s;
};
const types=['INVOICE','INVOICE_RECEIPT'];
const methods={'Transferência':'bankTransfer','MB Way':'mbWay','Numerário':'cash','Outro':'other','Multibanco':'multibanco','Cartão':'card','SPIN':'spin'};
function toPayment(p){
 const amount=cents(Number(p.amount)),date=dateOnly(p.paid_at),method=Object.hasOwn(methods,p.method)?methods[p.method]:null;
 return amount>0&&date&&method?{id:p.id,cents:amount,date,method}:null;
}
function makeSnapshot(q,items,payments,type,cae){
 if(q.status!=='accepted')throw Error('Só é possível faturar um orçamento adjudicado.');
 if(!types.includes(type)||typeof cae!=='string'||!cae)throw Error('Tipo de documento ou CAE inválido.');
 const lines=items.map(x=>({id:x.id,label:String(x.label||''),cents:cents(Number(x.amount))}));
 if(!lines.length||lines.length>30||lines.some(x=>x.cents===null||x.cents<=0))throw Error('São necessários serviços com valores positivos (máximo 30 linhas).');
 const net=lines.reduce((n,x)=>n+x.cents,0),tax=cents(Number((net/100*0.23).toFixed(2))),total=net+tax;
 if(!Number.isSafeInteger(total)||total<=0||total>100000000)throw Error('Total inválido.');
 let payment=null;
 if(type==='INVOICE_RECEIPT'){
  payment=payments.length===1?toPayment(payments[0]):null;
  if(!payment||payment.cents!==total)throw Error('A fatura-recibo de teste requer um único pagamento registado, com meio, data e valor total. Para vários pagamentos, use fatura e recibos.');
 }
 return {quoteId:q.id,userId:q.user_id,ref:'DUIT-TESTE-ORC-'+q.id,type,cae,lines,net,tax,total,payment};
}
function partialSnapshot(full,gross,ref){
 if(!Number.isSafeInteger(gross)||gross<=0||gross>full.total)throw Error('Valor final inválido.');
 const net=Math.round(gross*100/123);
 if(net<=0)throw Error('Valor final demasiado baixo.');
 return {...full,ref,lines:[{id:0,label:'Serviço de teste — faturação parcial',cents:net,grossCents:gross}],net,tax:gross-net,total:gross,quoteBase:full};
}
function snapshotUnchanged(saved,data){
 const full=makeSnapshot(data.q,data.items,data.payments,saved.type,saved.cae);
 return same(saved.quoteBase||saved,full);
}
function tally(rows){return rows.reduce((n,r)=>n+JSON.parse(r.snapshot).total,0);}
function matches(remote,snapshot,customerId){
 return !!remote&&remote.documentType===snapshot.type&&remote.customer?.ref===customerId&&remote.notes===snapshot.ref&&
  cents(remote.summary?.amountWithoutTax)===snapshot.net&&cents(remote.summary?.taxAmount)===snapshot.tax&&cents(remote.summary?.total)===snapshot.total;
}
const isIssued=r=>['ISSUED','PAID'].includes(r?.status)&&!!r.number;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function presentRemote(r){
 return {id:r.id,number:r.number||null,type:r.documentType||null,status:r.status||null,date:r.date||null,
  customer:r.customer?.data?.name||'',customerId:r.customer?.ref||null,total:r.summary?.total??null,
  scheduleTemplateId:r.scheduleTemplateId||null,parentInvoiceId:r.parentInvoiceId||null,
  schedule:r.schedule?{name:r.schedule.name||'',status:r.schedule.status||'',frequency:r.schedule.frequency||'',startDate:r.schedule.startDate||'',endDate:r.schedule.endDate||'',nextRunAt:r.schedule.nextRunAt||null}:null};
}
function register(app,{db=require('./db'),requireAdmin=require('./auth').requireAdmin,connect=fiz.connect,config=fiz.settings}={}){
 db.exec(`
 CREATE TABLE IF NOT EXISTS fiz_quote_documents(
  quote_id INTEGER PRIMARY KEY,company_id TEXT NOT NULL,attempt TEXT NOT NULL UNIQUE,
  snapshot TEXT NOT NULL,remote_id TEXT UNIQUE,customer_id TEXT,number TEXT,state TEXT NOT NULL,
  error TEXT,created_at TEXT DEFAULT(datetime('now')),updated_at TEXT DEFAULT(datetime('now'))
 );
 CREATE TABLE IF NOT EXISTS fiz_quote_receipts(
  quote_id INTEGER NOT NULL,payment_id INTEGER NOT NULL,attempt TEXT NOT NULL UNIQUE,
  snapshot TEXT NOT NULL,remote_id TEXT UNIQUE,number TEXT,state TEXT NOT NULL,error TEXT,
  created_at TEXT DEFAULT(datetime('now')),updated_at TEXT DEFAULT(datetime('now')),
  PRIMARY KEY(quote_id,payment_id)
 );
 CREATE TABLE IF NOT EXISTS fiz_invoices(
  id INTEGER PRIMARY KEY AUTOINCREMENT,quote_id INTEGER NOT NULL,company_id TEXT NOT NULL,attempt TEXT NOT NULL UNIQUE,
  snapshot TEXT NOT NULL,remote_id TEXT UNIQUE,customer_id TEXT,number TEXT,state TEXT NOT NULL,error TEXT,
  created_at TEXT DEFAULT(datetime('now')),updated_at TEXT DEFAULT(datetime('now'))
 );
 CREATE INDEX IF NOT EXISTS fiz_invoices_quote_idx ON fiz_invoices(quote_id,id);
 CREATE TABLE IF NOT EXISTS fiz_invoice_receipts(
  invoice_id INTEGER NOT NULL,quote_id INTEGER NOT NULL,payment_id INTEGER NOT NULL,attempt TEXT NOT NULL UNIQUE,
  snapshot TEXT NOT NULL,remote_id TEXT UNIQUE,number TEXT,state TEXT NOT NULL,error TEXT,
  created_at TEXT DEFAULT(datetime('now')),updated_at TEXT DEFAULT(datetime('now')),PRIMARY KEY(invoice_id,payment_id)
 );
 CREATE INDEX IF NOT EXISTS fiz_invoice_receipts_payment_idx ON fiz_invoice_receipts(quote_id,payment_id);
 INSERT OR IGNORE INTO fiz_invoices(quote_id,company_id,attempt,snapshot,remote_id,customer_id,number,state,error,created_at,updated_at)
 SELECT quote_id,company_id,attempt,snapshot,remote_id,customer_id,number,state,error,created_at,updated_at FROM fiz_quote_documents;
 INSERT OR IGNORE INTO fiz_invoice_receipts(invoice_id,quote_id,payment_id,attempt,snapshot,remote_id,number,state,error,created_at,updated_at)
 SELECT i.id,r.quote_id,r.payment_id,r.attempt,r.snapshot,r.remote_id,r.number,r.state,r.error,r.created_at,r.updated_at
 FROM fiz_quote_receipts r JOIN fiz_quote_documents d ON d.quote_id=r.quote_id JOIN fiz_invoices i ON i.attempt=d.attempt;
 CREATE TABLE IF NOT EXISTS fiz_subscription_links(
  environment TEXT NOT NULL,company_id TEXT NOT NULL,template_id TEXT NOT NULL,subscription_id INTEGER NOT NULL,
  updated_at TEXT DEFAULT(datetime('now')),PRIMARY KEY(environment,company_id,template_id)
 );
 `);
 // Cycles apply only to sandbox records. Migrate existing invoices into cycle 1.
 if(!db.prepare('PRAGMA table_info(fiz_invoices)').all().some(x=>x.name==='test_cycle'))
  db.exec('ALTER TABLE fiz_invoices ADD COLUMN test_cycle INTEGER NOT NULL DEFAULT 1');
 db.exec(`CREATE TABLE IF NOT EXISTS fiz_test_cycles(
  quote_id INTEGER PRIMARY KEY, cycle INTEGER NOT NULL DEFAULT 1, archived_through INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT DEFAULT(datetime('now'))
 );`);
 const route=(method,path,handler)=>app[method](path,requireAdmin,async(req,res)=>{
  res.set('Cache-Control','no-store');
  try{await handler(req,res);}catch(e){res.status(e.status||409).json({error:String(e.message||'Erro na faturação.').slice(0,240)});}
 });
 const env=req=>req.query.environment==='production'?'production':'sandbox';
 const quoteId=req=>{const n=Number(req.params.id);if(!Number.isSafeInteger(n)||n<=0)throw Error('Orçamento inválido.');return n;};
 const docs=id=>db.prepare('SELECT * FROM fiz_invoices WHERE quote_id=? ORDER BY id').all(id);
 const doc=(id,invoiceId)=>{
  const rows=docs(id);
  if(invoiceId==null||invoiceId==='')return rows.length===1?rows[0]:null;
  return rows.find(x=>x.id===Number(invoiceId))||null;
 };
 const cycleInfo=id=>db.prepare('SELECT cycle,archived_through FROM fiz_test_cycles WHERE quote_id=?').get(id)||{cycle:1,archived_through:0};
 const currentCycle=id=>cycleInfo(id).cycle;
 const currentDocs=id=>docs(id).filter(x=>x.test_cycle===currentCycle(id));
 const activeReceiptRows=id=>{
  const ids=new Set(currentDocs(id).map(x=>x.id));
  return allReceipts(id).filter(r=>ids.has(r.invoice_id));
 };
 const activeInvoice=(id,row)=>{if(row?.test_cycle!==currentCycle(id))throw Error('Ciclo de teste anterior: apenas consulta e envio do PDF.');};
 const canStartCycle=id=>{
  const rows=currentDocs(id);
  if(!rows.length||rows.some(x=>x.state!=='ISSUED')||activeReceiptRows(id).some(x=>x.state!=='ISSUED'))return false;
  return !db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fiz_invoice_credits'").get()||
   !rows.some(x=>db.prepare("SELECT 1 FROM fiz_invoice_credits WHERE invoice_id=? AND state<>'ISSUED'").get(x.id));
 };
 const canClearHistory=id=>canStartCycle(id)||(!currentDocs(id).length&&docs(id).some(x=>x.test_cycle>cycleInfo(id).archived_through));
 const receipts=id=>db.prepare('SELECT * FROM fiz_invoice_receipts WHERE invoice_id=? ORDER BY payment_id').all(id);
 const allReceipts=id=>db.prepare('SELECT * FROM fiz_invoice_receipts WHERE quote_id=?').all(id);
 const hasCredit=id=>db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fiz_invoice_credits'").get()&&db.prepare('SELECT 1 FROM fiz_invoice_credits WHERE invoice_id=?').get(id);
 const allocated=(id,paymentId)=>activeReceiptRows(id).filter(r=>r.payment_id===paymentId).reduce((n,r)=>n+JSON.parse(r.snapshot).cents,0)+currentDocs(id).reduce((n,r)=>{const s=JSON.parse(r.snapshot);return n+(s.type==='INVOICE_RECEIPT'&&s.payment?.id===paymentId?s.payment.cents:0);},0);
 const load=id=>{
  const q=db.prepare('SELECT q.id,q.user_id,q.number,q.title,q.status,u.name,u.company FROM quotes q JOIN users u ON u.id=q.user_id WHERE q.id=?').get(id);
  if(!q)throw Error('Orçamento não encontrado.');
  const items=db.prepare('SELECT id,label,amount FROM quote_items WHERE quote_id=? ORDER BY id').all(id);
  const payments=db.prepare('SELECT id,amount,paid_at,method FROM quote_payments WHERE quote_id=? ORDER BY id').all(id);
  return {q,items,payments};
 };
 const snapshotOf=(data,type,cae)=>makeSnapshot(data.q,data.items,data.payments,type,cae);
 const ensureCompany=(client,row)=>{if(row.company_id!==client.company.id)throw Error('Documento pertence a outra empresa FIZ de teste.');};
 const confirm=req=>{if(req.body?.confirm!==true)throw Error('É necessária confirmação explícita da operação de teste.');};
 const mark=(id,state,error=null)=>db.prepare("UPDATE fiz_invoices SET state=?,error=?,updated_at=datetime('now') WHERE id=?").run(state,error,id);
 const publicDoc=row=>row?{...row,snapshot:JSON.parse(row.snapshot),attempt:undefined,customer_id:undefined,company_id:undefined}:null;
 const publicReceipt=row=>({...row,snapshot:JSON.parse(row.snapshot),attempt:undefined});
 route('get','/api/fiz/settings',async(_req,res)=>res.json(config()));
 route('get','/api/fiz/connection',async(req,res)=>{const c=await connect(env(req));res.json({environment:c.environment,company:c.company});});
 route('get','/api/fiz/documents',async(req,res)=>{
  const c=await connect(env(req)),r=await c.list('documents',req.query);
  const links=db.prepare('SELECT template_id,subscription_id FROM fiz_subscription_links WHERE environment=? AND company_id=?').all(c.environment,c.company.id);
  const map=new Map(links.map(x=>[x.template_id,x.subscription_id]));
  res.json({...r,rows:r.rows.map(x=>({...presentRemote(x),subscriptionId:map.get(x.scheduleTemplateId)||null}))});
 });
 route('get','/api/fiz/schedules',async(req,res)=>{
  const c=await connect(env(req)),r=await c.list('schedules',req.query);
  const links=db.prepare('SELECT template_id,subscription_id FROM fiz_subscription_links WHERE environment=? AND company_id=?').all(c.environment,c.company.id);
  const map=new Map(links.map(x=>[x.template_id,x.subscription_id]));
  const subs=db.prepare("SELECT s.id,s.name,s.status,u.company,u.name client_name FROM subscriptions s JOIN users u ON u.id=s.user_id WHERE s.status IN ('active','pending','paused') ORDER BY u.company,u.name,s.name").all();
  res.json({...r,rows:r.rows.map(x=>({...presentRemote(x),subscriptionId:map.get(x.id)||null})),subscriptions:subs});
 });
 route('post','/api/fiz/schedules/:id/link',async(req,res)=>{
  confirm(req);
  const c=await connect(env(req)),remote=await c.getSchedule(req.params.id);
  if(remote.id!==req.params.id||remote.status!=='SCHEDULED')throw Error('Agendamento FIZ inválido.');
  const sub=Number(req.body.subscription_id);
  if(!Number.isSafeInteger(sub)||sub<=0||!db.prepare('SELECT id FROM subscriptions WHERE id=?').get(sub))throw Error('Subscrição inválida.');
  db.prepare("INSERT INTO fiz_subscription_links(environment,company_id,template_id,subscription_id) VALUES(?,?,?,?) ON CONFLICT(environment,company_id,template_id) DO UPDATE SET subscription_id=excluded.subscription_id,updated_at=datetime('now')").run(c.environment,c.company.id,remote.id,sub);
  res.json({ok:true});
 });
 route('get','/api/fiz/pdf/:id',async(req,res)=>{
  const c=await connect(env(req));
  res.redirect(302,await c.pdf(req.params.id));
 });
 route('get','/api/fiz/quotes/:id',async(req,res)=>{
  const id=quoteId(req),data=load(id),rows=docs(id),row=req.query.invoice_id==='new'?null:(req.query.invoice_id?doc(id,req.query.invoice_id):currentDocs(id).at(-1)),rs=row?receipts(row.id):[];
  if(req.query.invoice_id&&req.query.invoice_id!=='new'&&!row)throw Error('Fatura não encontrada neste orçamento.');
  let snapshot=null,blocker='',remote=null,caes=[],connectionError='';
  try{snapshot=snapshotOf(data,'INVOICE','preview');}catch(e){blocker=e.message;}
  if(config().sandboxReady){
   try{
    const c=await connect('sandbox');caes=c.company.cae;
    if(row?.remote_id){
     ensureCompany(c,row);
     const r=await c.getInvoice(row.remote_id);
     const saved=JSON.parse(row.snapshot);
     remote={...presentRemote(r),revision:r.updatedAt||null,matches:matches(r,saved,row.customer_id),
      unchanged:snapshotUnchanged(saved,data)};
     if(isIssued(r)&&remote.matches&&row.state!=='ISSUED'){
      db.prepare("UPDATE fiz_invoices SET state='ISSUED',number=?,error=NULL WHERE id=?").run(r.number,row.id);
     }
    }
   }catch(e){connectionError=e.message;}
  }
  const fresh=docs(id);
  // Only metadata for this quote; the email log itself stays in the detailed history.
  const emailStates=new Map();
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fiz_document_emails'").get()){
   const sends=db.prepare("SELECT remote_id,state,provider_event,created_at FROM fiz_document_emails WHERE quote_id=? AND kind IN ('INVOICE','RECEIPT') ORDER BY id DESC").all(id);
   for(const e of sends){
    const status=emailStates.get(e.remote_id)||{latest:e,sent_at:null};
    if(!status.sent_at&&e.state==='ACCEPTED'&&!['failed','bounced','suppressed','canceled','complained'].includes(e.provider_event))status.sent_at=e.created_at;
    emailStates.set(e.remote_id,status);
   }
  }
  const {cycle,archived_through}=cycleInfo(id),active=fresh.filter(x=>x.test_cycle===cycle);
  const billed=tally(active.filter(x=>x.state==='ISSUED')),reserved=tally(active.filter(x=>x.state!=='ISSUED'));
  const paid=rs.reduce((n,x)=>n+JSON.parse(x.snapshot).cents,0);
  const cycleReceipts=activeReceiptRows(id);
  const emailInfo=row=>{
   const info=emailStates.get(row.remote_id),latest=info?.latest;
   const pending=['SENDING','REVIEW'].includes(latest?.state);
   const failed=latest?.state==='FAILED'||['failed','bounced','suppressed','canceled','complained'].includes(latest?.provider_event);
   return {email_sent:!!info?.sent_at,email_sent_at:info?.sent_at||null,email_status:pending?'pending':info?.sent_at?'sent':failed?'failed':'unsent'};
  };
  const invoiceWithReceipts=row=>{
   const own=receipts(row.id),saved=JSON.parse(row.snapshot);
   const remaining=Math.max(0,saved.total-own.reduce((n,r)=>n+JSON.parse(r.snapshot).cents,0));
   let receipt_blocker='',receipt_options=[];
   if(row.test_cycle!==cycle||row.state!=='ISSUED'||!row.remote_id||saved.type!=='INVOICE')receipt_blocker='Fatura indisponível para emitir recibo.';
   else if(hasCredit(row.id))receipt_blocker='Existe uma nota de crédito ou tentativa.';
   else if(cycleReceipts.some(r=>r.state!=='ISSUED'))receipt_blocker='Existe um recibo por reconciliar neste orçamento.';
   else if(!remaining)receipt_blocker='Fatura totalmente recibada.';
   else{
    try{if(!snapshotUnchanged(saved,data))receipt_blocker='Orçamento alterado.';}catch(e){receipt_blocker='Orçamento alterado.';}
    if(!receipt_blocker){
     receipt_options=data.payments.filter(p=>!own.some(r=>r.payment_id===p.id)&&dateOnly(p.paid_at)).map(p=>{
      const prior=cycleReceipts.find(r=>r.payment_id===p.id);
      const priorMethod=prior?Object.keys(methods).find(k=>methods[k]===JSON.parse(prior.snapshot).method):null;
      const known=Object.hasOwn(methods,p.method)?p.method:null;
      const max_cents=Math.min(remaining,Math.max(0,cents(Number(p.amount))-allocated(id,p.id)));
      return {id:p.id,date:dateOnly(p.paid_at),method:known||priorMethod||'',max_cents};
     }).filter(p=>p.max_cents>0);
     if(!receipt_options.length)receipt_blocker='Sem pagamento registado com saldo disponível para esta fatura.';
    }
   }
   return {...publicDoc(row),...emailInfo(row),receipt_remaining:remaining,receipt_blocker,receipt_options,invoice_receipts:own.map(r=>({...publicReceipt(r),...emailInfo(r)}))};
  };
  res.json({...data,payments:data.payments.map(p=>({...p,available_cents:row&&row.test_cycle!==cycle?0:Math.max(0,cents(Number(p.amount))-allocated(id,p.id))})),config:config(),snapshot,blocker,caes,connectionError,paymentMethods:methods,remote,test_cycle:cycle,archived_through,canStartCycle:Boolean(snapshot&&canStartCycle(id)),canClearHistory:Boolean(snapshot&&canClearHistory(id)),historical:Boolean(row&&row.test_cycle!==cycle),documents:fresh.map(row=>invoiceWithReceipts(row)),billed,reserved,remaining:Math.max(0,(snapshot?.total||0)-billed-reserved),paid,document:publicDoc(row?doc(id,row.id):null),receipts:rs.map(publicReceipt)});
 });
 route('post','/api/fiz/quotes/:id/new-cycle',async(req,res)=>{
  confirm(req);const id=quoteId(req),data=load(id);
  snapshotOf(data,'INVOICE','preview');
  const expected=req.body.test_cycle,archive=req.body.archive===true;
  if(!Number.isSafeInteger(expected)||expected<1)throw Error('Atualize o ciclo de teste.');
  const c=await connect('sandbox');
  const cycle=db.transaction(()=>{
   const info=cycleInfo(id);
   if(info.cycle!==expected)throw Error('O ciclo de teste já foi alterado. Atualize.');
   if(!(archive?canClearHistory(id):canStartCycle(id)))throw Error('Conclua os documentos de teste pendentes antes de iniciar outro ciclo.');
   const rows=currentDocs(id);
   if(rows.some(row=>row.company_id!==c.company.id))throw Error('Empresa FIZ de teste diferente.');
   const next=expected+(rows.length?1:0), archived=archive?next-1:info.archived_through;
   db.prepare(`INSERT INTO fiz_test_cycles(quote_id,cycle,archived_through) VALUES(?,?,?)
    ON CONFLICT(quote_id) DO UPDATE SET cycle=excluded.cycle,archived_through=excluded.archived_through,updated_at=datetime('now')`).run(id,next,archived);
   return next;
  })();
  res.json({ok:true,test_cycle:cycle});
 });
 route('post','/api/fiz/quotes/:id/prepare',async(req,res)=>{
  confirm(req);if(req.body.type!=='INVOICE')throw Error('Apenas faturas com recibos separados são suportadas.');
  const id=quoteId(req),data=load(id),full=snapshotOf(data,'INVOICE',req.body.cae),cycle=currentCycle(id);
  if(req.body.test_cycle!=null&&req.body.test_cycle!==cycle)throw Error('Ciclo de teste alterado. Atualize.');
  const gross=req.body.gross_cents==null?full.total:req.body.gross_cents;
  const attempt=randomUUID();
  let snapshot=gross===full.total?(cycle===1?full:{...full,ref:full.ref+'-C'+cycle+'-'+attempt.slice(0,12),quoteBase:full}):partialSnapshot(full,gross,full.ref+'-'+attempt.slice(0,12));
  if(req.body.description!=null){
   const description=typeof req.body.description==='string'?req.body.description.trim():'';
   if(!description||description.length>120||/[\u0000-\u001f\u007f]/.test(description))throw Error('Indique uma descrição de fatura válida (até 120 caracteres).');
   // The editable description is one service line. Keep the approved quote snapshot and exact gross amount separate.
   snapshot={...snapshot,description,quoteBase:full,lines:[{id:0,label:description,cents:snapshot.net,grossCents:snapshot.total}]};
  }
  const c=await connect('sandbox');
  if(!c.company.cae.includes(snapshot.cae))throw Error('CAE não confirmado no FIZ.');
  const invoiceId=db.transaction(()=>{
   if(currentCycle(id)!==cycle)throw Error('Ciclo de teste alterado. Atualize.');
   const current=load(id),existing=currentDocs(id);
   if(!snapshotUnchanged(snapshot,current))throw Error('Orçamento alterado.');
   if(existing.some(x=>x.state!=='ISSUED'))throw Error('Existe uma fatura pendente ou tentativa por reconciliar.');
   if(existing.some(x=>x.company_id!==c.company.id||!snapshotUnchanged(JSON.parse(x.snapshot),current)))throw Error('Faturas anteriores ou orçamento por reconciliar.');
   if(tally(existing)+snapshot.total>full.total)throw Error('Valor superior ao saldo por faturar.');
   return Number(db.prepare("INSERT INTO fiz_invoices(quote_id,company_id,attempt,snapshot,state,test_cycle) VALUES(?,?,?,?,'PREPARING',?)").run(id,c.company.id,attempt,JSON.stringify(snapshot),cycle).lastInsertRowid);
  })();
  try{
   const r=await c.createDraft(snapshot,attempt);
   db.prepare("UPDATE fiz_invoices SET remote_id=?,customer_id=?,state='DRAFT',updated_at=datetime('now') WHERE id=?").run(r.id,r.customerId,invoiceId);
   res.json({ok:true,invoice_id:invoiceId});
  }catch(e){mark(invoiceId,'REVIEW','Confirme no FIZ a tentativa antes de repetir.');throw e;}
 });
 route('post','/api/fiz/quotes/:id/issue',async(req,res)=>{
  confirm(req);const id=quoteId(req),row=doc(id,req.body.invoice_id);
  if(!row?.remote_id)throw Error('Prepare primeiro o rascunho.');
  activeInvoice(id,row);
  const c=await connect('sandbox');ensureCompany(c,row);
  const saved=JSON.parse(row.snapshot);
  if(!snapshotUnchanged(saved,load(id)))throw Error('Orçamento ou pagamento alterado. Emissão bloqueada.');
  const remote=await c.getInvoice(row.remote_id);
  if(!matches(remote,saved,row.customer_id))throw Error('Cliente, documento ou valores não conciliados.');
  if(isIssued(remote)){db.prepare("UPDATE fiz_invoices SET state='ISSUED',number=?,error=NULL WHERE id=?").run(remote.number,row.id);return res.json({ok:true});}
  if(saved.type!=='INVOICE')throw Error('A emissão de faturas-recibo está desativada.');
  if(row.state!=='DRAFT'||remote.status!=='DRAFT'||!remote.updatedAt||req.body.revision!==remote.updatedAt)throw Error('Estado ou revisão alterados. Consulte novamente o documento.');
  if(!db.prepare("UPDATE fiz_invoices SET state='ISSUING' WHERE id=? AND state='DRAFT'").run(row.id).changes)throw Error('Emissão já iniciada.');
  try{
   await c.issue(row.remote_id,remote.updatedAt,row.attempt);
   const issued=await c.getInvoice(row.remote_id);
   if(!isIssued(issued)||!matches(issued,saved,row.customer_id))throw Error('Emissão por confirmar.');
   db.prepare("UPDATE fiz_invoices SET state='ISSUED',number=?,error=NULL,updated_at=datetime('now') WHERE id=?").run(issued.number,row.id);
   res.json({ok:true});
  }catch(e){mark(row.id,'ISSUE_REVIEW','Confirme o estado remoto; não repita a emissão.');throw e;}
 });
 route('post','/api/fiz/quotes/:id/receipt',async(req,res)=>{
  confirm(req);const id=quoteId(req),row=doc(id,req.body.invoice_id);
  if(!row?.remote_id||row.state!=='ISSUED')throw Error('Emita primeiro a fatura de teste.');
  activeInvoice(id,row);
  const saved=JSON.parse(row.snapshot);
  if(saved.type!=='INVOICE')throw Error('Uma fatura-recibo não necessita de outro recibo.');
  if(hasCredit(row.id))throw Error('Existe uma nota de crédito ou tentativa. Registo de novos recibos bloqueado.');
  const data=load(id);
  if(!snapshotUnchanged(saved,data))throw Error('Orçamento alterado.');
  const source=data.payments.find(p=>p.id===Number(req.body.payment_id));
  if(!source)throw Error('Pagamento não encontrado.');
  const known=Object.hasOwn(methods,source.method);
  const prior=activeReceiptRows(id).filter(x=>x.payment_id===source.id).map(x=>JSON.parse(x.snapshot));
  const priorLabel=prior.length?Object.keys(methods).find(k=>methods[k]===prior[0].method):null;
  const chosen=req.body.payment_method||priorLabel;
  if(known&&chosen&&source.method!==chosen)throw Error('O meio escolhido diverge do pagamento registado.');
  const payment=toPayment({...source,method:known?source.method:chosen});
  if(!payment)throw Error('Escolha um meio de pagamento válido e confirme a data e o valor.');
  if(prior.some(x=>x.method!==payment.method||x.date!==payment.date))throw Error('O meio ou a data diverge do recibo anterior deste pagamento.');
  // The chosen method belongs to the sandbox receipt snapshot only; do not change commercial payment data.
  const c=await connect('sandbox');ensureCompany(c,row);
  const remote=await c.getInvoice(row.remote_id);
  if(!matches(remote,saved,row.customer_id)||remote.status!=='ISSUED')throw Error('Fatura indisponível para pagamento.');
  const existing=receipts(row.id);
  if(existing.some(p=>p.state!=='ISSUED'||p.payment_id===payment.id))throw Error('Já existe um recibo ou tentativa por reconciliar.');
  const done=existing.reduce((n,p)=>n+JSON.parse(p.snapshot).cents,0);
  const max=Math.min(payment.cents-allocated(id,payment.id),saved.total-done);
  const requested=req.body.receipt_cents==null?payment.cents:req.body.receipt_cents;
  if(!Number.isSafeInteger(requested)||requested<=0||requested>max)throw Error('Valor superior ao saldo da fatura ou pagamento disponível.');
  payment.cents=requested;
  if(remote.payments!=null&&!Array.isArray(remote.payments))throw Error('Pagamentos FIZ não reconhecidos.');
  const rp=remote.payments||[];
  if(rp.some(p=>cents(p.amount)===null)||rp.reduce((n,p)=>n+cents(p.amount),0)!==done||done+payment.cents>saved.total)throw Error('Pagamentos não conciliados ou valor superior ao saldo.');
  // A reserva é feita antes da chamada fiscal; impede duplicações também entre processos.
  const attempt=randomUUID();
  const claim=db.transaction(()=>{
   activeInvoice(id,row);
   if(hasCredit(row.id))throw Error('Nota de crédito em curso.');
   const now=receipts(row.id);
   if(now.some(p=>p.state!=='ISSUED'||p.payment_id===payment.id)||now.length!==existing.length)throw Error('Outro pagamento está a ser processado.');
   const latest=load(id).payments.find(p=>p.id===payment.id);
   if(!latest||cents(Number(latest.amount))-allocated(id,payment.id)<payment.cents||dateOnly(latest.paid_at)!==payment.date)throw Error('Pagamento alterado ou sem saldo disponível.');
   if(Object.hasOwn(methods,latest.method)&&methods[latest.method]!==payment.method)throw Error('Meio de pagamento alterado.');
   if(activeReceiptRows(id).some(x=>x.payment_id===payment.id&&JSON.parse(x.snapshot).method!==payment.method))throw Error('Meio de pagamento divergente.');
   if(activeReceiptRows(id).some(x=>x.state!=='ISSUED'))throw Error('Existe um recibo por reconciliar neste orçamento.');
   db.prepare("INSERT INTO fiz_invoice_receipts(invoice_id,quote_id,payment_id,attempt,snapshot,state) VALUES(?,?,?,?,?,'PAYING')").run(row.id,id,payment.id,attempt,JSON.stringify(payment));
  });
  claim();
  try{
   const r=await c.pay(row.remote_id,payment,attempt);
   if(!fiz.validId(r?.receipt?.id)||r.receipt.documentType!=='RECEIPT')throw Error('Recibo por confirmar.');
   const receipt=await c.getInvoice(r.receipt.id);
   if(receipt.documentType!=='RECEIPT'||receipt.parentInvoiceId!==row.remote_id||!receipt.number||cents(receipt.summary?.total)!==payment.cents)throw Error('Recibo não conciliado.');
   db.prepare("UPDATE fiz_invoice_receipts SET state='ISSUED',remote_id=?,number=?,updated_at=datetime('now') WHERE invoice_id=? AND payment_id=?").run(receipt.id,receipt.number,row.id,payment.id);
   res.json({ok:true});
  }catch(e){db.prepare("UPDATE fiz_invoice_receipts SET state='REVIEW',error=? WHERE invoice_id=? AND payment_id=?").run('Confirme o pagamento no FIZ antes de repetir.',row.id,payment.id);throw e;}
 });
}
module.exports=register;
module.exports.makeSnapshot=makeSnapshot;
module.exports.matches=matches;
module.exports.toPayment=toPayment;

module.exports.partialSnapshot=partialSnapshot;
