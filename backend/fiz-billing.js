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
 CREATE TABLE IF NOT EXISTS fiz_subscription_links(
  environment TEXT NOT NULL,company_id TEXT NOT NULL,template_id TEXT NOT NULL,subscription_id INTEGER NOT NULL,
  updated_at TEXT DEFAULT(datetime('now')),PRIMARY KEY(environment,company_id,template_id)
 );
 `);
 const route=(method,path,handler)=>app[method](path,requireAdmin,async(req,res)=>{
  res.set('Cache-Control','no-store');
  try{await handler(req,res);}catch(e){res.status(e.status||409).json({error:String(e.message||'Erro na faturação.').slice(0,240)});}
 });
 const env=req=>req.query.environment==='production'?'production':'sandbox';
 const quoteId=req=>{const n=Number(req.params.id);if(!Number.isSafeInteger(n)||n<=0)throw Error('Orçamento inválido.');return n;};
 const doc=id=>db.prepare('SELECT * FROM fiz_quote_documents WHERE quote_id=?').get(id);
 const receipts=id=>db.prepare('SELECT * FROM fiz_quote_receipts WHERE quote_id=? ORDER BY payment_id').all(id);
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
 const mark=(id,state,error=null)=>db.prepare("UPDATE fiz_quote_documents SET state=?,error=?,updated_at=datetime('now') WHERE quote_id=?").run(state,error,id);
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
  const id=quoteId(req),data=load(id),row=doc(id),rs=receipts(id);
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
      unchanged:same(snapshotOf(data,saved.type,saved.cae),saved)};
     if(isIssued(r)&&remote.matches&&row.state!=='ISSUED'){
      db.prepare("UPDATE fiz_quote_documents SET state='ISSUED',number=?,error=NULL WHERE quote_id=?").run(r.number,id);
     }
    }
   }catch(e){connectionError=e.message;}
  }
  res.json({...data,config:config(),snapshot,blocker,caes,connectionError,paymentMethods:methods,remote,document:publicDoc(doc(id)),receipts:rs.map(publicReceipt)});
 });
 route('post','/api/fiz/quotes/:id/prepare',async(req,res)=>{
  confirm(req);if(req.body.type!=='INVOICE')throw Error('Apenas faturas com recibos separados são suportadas.');
  const id=quoteId(req),data=load(id),snapshot=snapshotOf(data,'INVOICE',req.body.cae);
  const c=await connect('sandbox');
  if(!c.company.cae.includes(snapshot.cae))throw Error('CAE não confirmado no FIZ.');
  if(doc(id))throw Error('Já existe um documento ou tentativa para este orçamento. Consulte o FIZ antes de repetir.');
  const attempt=randomUUID();
  db.prepare("INSERT INTO fiz_quote_documents(quote_id,company_id,attempt,snapshot,state) VALUES(?,?,?,?,'PREPARING')").run(id,c.company.id,attempt,JSON.stringify(snapshot));
  try{
   const r=await c.createDraft(snapshot,attempt);
   db.prepare("UPDATE fiz_quote_documents SET remote_id=?,customer_id=?,state='DRAFT',updated_at=datetime('now') WHERE quote_id=?").run(r.id,r.customerId,id);
   res.json({ok:true});
  }catch(e){mark(id,'REVIEW','Confirme no FIZ a tentativa antes de repetir.');throw e;}
 });
 route('post','/api/fiz/quotes/:id/issue',async(req,res)=>{
  confirm(req);const id=quoteId(req),row=doc(id);
  if(!row?.remote_id)throw Error('Prepare primeiro o rascunho.');
  const c=await connect('sandbox');ensureCompany(c,row);
  const saved=JSON.parse(row.snapshot),current=snapshotOf(load(id),saved.type,saved.cae);
  if(!same(saved,current))throw Error('Orçamento ou pagamento alterado. Emissão bloqueada.');
  const remote=await c.getInvoice(row.remote_id);
  if(!matches(remote,saved,row.customer_id))throw Error('Cliente, documento ou valores não conciliados.');
  if(isIssued(remote)){db.prepare("UPDATE fiz_quote_documents SET state='ISSUED',number=?,error=NULL WHERE quote_id=?").run(remote.number,id);return res.json({ok:true});}
  if(saved.type!=='INVOICE')throw Error('A emissão de faturas-recibo está desativada.');
  if(row.state!=='DRAFT'||remote.status!=='DRAFT'||!remote.updatedAt||req.body.revision!==remote.updatedAt)throw Error('Estado ou revisão alterados. Consulte novamente o documento.');
  if(!db.prepare("UPDATE fiz_quote_documents SET state='ISSUING' WHERE quote_id=? AND state='DRAFT'").run(id).changes)throw Error('Emissão já iniciada.');
  try{
   await c.issue(row.remote_id,remote.updatedAt,row.attempt);
   const issued=await c.getInvoice(row.remote_id);
   if(!isIssued(issued)||!matches(issued,saved,row.customer_id))throw Error('Emissão por confirmar.');
   db.prepare("UPDATE fiz_quote_documents SET state='ISSUED',number=?,error=NULL,updated_at=datetime('now') WHERE quote_id=?").run(issued.number,id);
   res.json({ok:true});
  }catch(e){mark(id,'ISSUE_REVIEW','Confirme o estado remoto; não repita a emissão.');throw e;}
 });
 route('post','/api/fiz/quotes/:id/receipt',async(req,res)=>{
  confirm(req);const id=quoteId(req),row=doc(id);
  if(!row?.remote_id||row.state!=='ISSUED')throw Error('Emita primeiro a fatura de teste.');
  const saved=JSON.parse(row.snapshot);
  if(saved.type!=='INVOICE')throw Error('Uma fatura-recibo não necessita de outro recibo.');
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fiz_quote_credits'").get()&&db.prepare('SELECT 1 FROM fiz_quote_credits WHERE quote_id=?').get(id))throw Error('Existe uma nota de crédito ou tentativa. Registo de novos recibos bloqueado.');
  const data=load(id);
  if(!same(saved,snapshotOf(data,saved.type,saved.cae)))throw Error('Orçamento alterado.');
  const source=data.payments.find(p=>p.id===Number(req.body.payment_id));
  if(!source)throw Error('Pagamento não encontrado.');
  const known=Object.hasOwn(methods,source.method);
  const chosen=req.body.payment_method;
  if(known&&chosen&&source.method!==chosen)throw Error('O meio escolhido diverge do pagamento registado.');
  const payment=toPayment({...source,method:known?source.method:chosen});
  if(!payment)throw Error('Escolha um meio de pagamento válido e confirme a data e o valor.');
  // The chosen method belongs to the sandbox receipt snapshot only; do not change commercial payment data.
  const c=await connect('sandbox');ensureCompany(c,row);
  const remote=await c.getInvoice(row.remote_id);
  if(!matches(remote,saved,row.customer_id)||remote.status!=='ISSUED')throw Error('Fatura indisponível para pagamento.');
  const existing=receipts(id);
  if(existing.some(p=>p.state!=='ISSUED'||p.payment_id===payment.id))throw Error('Já existe um recibo ou tentativa por reconciliar.');
  const done=existing.reduce((n,p)=>n+JSON.parse(p.snapshot).cents,0);
  if(remote.payments!=null&&!Array.isArray(remote.payments))throw Error('Pagamentos FIZ não reconhecidos.');
  const rp=remote.payments||[];
  if(rp.some(p=>cents(p.amount)===null)||rp.reduce((n,p)=>n+cents(p.amount),0)!==done||done+payment.cents>saved.total)throw Error('Pagamentos não conciliados ou valor superior ao saldo.');
  // A reserva é feita antes da chamada fiscal; impede duplicações também entre processos.
  const attempt=randomUUID();
  const claim=db.transaction(()=>{
   if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fiz_quote_credits'").get()&&db.prepare('SELECT 1 FROM fiz_quote_credits WHERE quote_id=?').get(id))throw Error('Nota de crédito em curso.');
   const now=receipts(id);
   if(now.some(p=>p.state!=='ISSUED'||p.payment_id===payment.id)||now.length!==existing.length)throw Error('Outro pagamento está a ser processado.');
   db.prepare("INSERT INTO fiz_quote_receipts(quote_id,payment_id,attempt,snapshot,state) VALUES(?,?,?,?,'PAYING')").run(id,payment.id,attempt,JSON.stringify(payment));
  });
  claim();
  try{
   const r=await c.pay(row.remote_id,payment,attempt);
   if(!fiz.validId(r?.receipt?.id)||r.receipt.documentType!=='RECEIPT')throw Error('Recibo por confirmar.');
   const receipt=await c.getInvoice(r.receipt.id);
   if(receipt.documentType!=='RECEIPT'||receipt.parentInvoiceId!==row.remote_id||!receipt.number||cents(receipt.summary?.total)!==payment.cents)throw Error('Recibo não conciliado.');
   db.prepare("UPDATE fiz_quote_receipts SET state='ISSUED',remote_id=?,number=?,updated_at=datetime('now') WHERE quote_id=? AND payment_id=?").run(receipt.id,receipt.number,id,payment.id);
   res.json({ok:true});
  }catch(e){db.prepare("UPDATE fiz_quote_receipts SET state='REVIEW',error=? WHERE quote_id=? AND payment_id=?").run('Confirme o pagamento no FIZ antes de repetir.',id,payment.id);throw e;}
 });
}
module.exports=register;
module.exports.makeSnapshot=makeSnapshot;
module.exports.matches=matches;
module.exports.toPayment=toPayment;
