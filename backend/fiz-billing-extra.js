'use strict';
const {randomUUID}=require('node:crypto');
const fiz=require('./fiz-client');
const {matches}=require('./fiz-billing');
const equalEmail=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.trim()!==''&&a.trim().toLowerCase()===b.trim().toLowerCase();
const issued=r=>['ISSUED','PAID'].includes(r?.status)&&!!r.number;
const amount=v=>typeof v==='number'&&Number.isFinite(v)?Math.round(v*100):null;
const allowedTypes=new Set(['INVOICE','INVOICE_RECEIPT','SIMPLIFIED_INVOICE','RECEIPT','CREDIT_NOTE','DEBIT_NOTE']);
function sandboxRecipientAllowed(db,to,env=process.env){
 if(typeof to!=='string'||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to))return false;
 const from=String(env.EMAIL_FROM||'DUIT <info@duit.pt>').trim();
 const sender=(from.match(/<([^<>]+)>\s*$/)?.[1]||from).trim();
 if(equalEmail(to,'info@duit.pt')&&equalEmail(sender,to))return true;
 return !db.prepare("SELECT 1 FROM users WHERE role='client' AND lower(trim(email))=lower(?)").get(to);
}
function creditMatches(remote,original,customer,total){
 return remote?.documentType==='CREDIT_NOTE'&&remote.parentInvoiceId===original&&remote.customer?.ref===customer&&
  amount(remote.summary?.total)!==null&&Math.abs(amount(remote.summary.total))===total;
}
function shareValid(remote,share,client){
 return issued(remote)&&allowedTypes.has(remote.documentType)&&remote.id===share.remote_id&&
  remote.customer?.ref===share.customer_id&&equalEmail(remote.customer?.data?.email,client.email);
}
function register(app,{db=require('./db'),requireAdmin=require('./auth').requireAdmin,requireAuth=require('./auth').requireAuth,connect=fiz.connect,config=fiz.settings,deliver=(...args)=>require('./email').deliver(...args),env=process.env,fetcher=globalThis.fetch}={}){
 db.exec(`
 CREATE TABLE IF NOT EXISTS fiz_quote_credits(
  quote_id INTEGER PRIMARY KEY,attempt TEXT NOT NULL UNIQUE,parent_id TEXT NOT NULL,
  reason_code TEXT NOT NULL,reason TEXT NOT NULL,state TEXT NOT NULL,remote_id TEXT UNIQUE,number TEXT,error TEXT,
  created_at TEXT DEFAULT(datetime('now')),updated_at TEXT DEFAULT(datetime('now'))
 );
 CREATE TABLE IF NOT EXISTS fiz_invoice_credits(
  invoice_id INTEGER PRIMARY KEY,attempt TEXT NOT NULL UNIQUE,parent_id TEXT NOT NULL,
  reason_code TEXT NOT NULL,reason TEXT NOT NULL,state TEXT NOT NULL,remote_id TEXT UNIQUE,number TEXT,error TEXT,
  created_at TEXT DEFAULT(datetime('now')),updated_at TEXT DEFAULT(datetime('now'))
 );
 CREATE TABLE IF NOT EXISTS fiz_document_emails(
  id INTEGER PRIMARY KEY AUTOINCREMENT,quote_id INTEGER NOT NULL,remote_id TEXT NOT NULL,kind TEXT NOT NULL,
  attempt TEXT NOT NULL UNIQUE,recipient TEXT NOT NULL,state TEXT NOT NULL,provider_id TEXT,error TEXT,
  created_at TEXT DEFAULT(datetime('now'))
 );
 CREATE INDEX IF NOT EXISTS fiz_email_doc_idx ON fiz_document_emails(quote_id,remote_id,id);
 CREATE TABLE IF NOT EXISTS fiz_client_document_shares(
  company_id TEXT NOT NULL,remote_id TEXT NOT NULL,customer_id TEXT NOT NULL,user_id INTEGER NOT NULL,
  created_at TEXT DEFAULT(datetime('now')),PRIMARY KEY(company_id,remote_id)
 );
 CREATE INDEX IF NOT EXISTS fiz_share_user_idx ON fiz_client_document_shares(user_id,company_id);
 `);
 const emailCols=db.prepare('PRAGMA table_info(fiz_document_emails)').all();
 if(!emailCols.some(c=>c.name==='provider_event'))db.exec('ALTER TABLE fiz_document_emails ADD COLUMN provider_event TEXT');
 if(!emailCols.some(c=>c.name==='provider_checked_at'))db.exec('ALTER TABLE fiz_document_emails ADD COLUMN provider_checked_at TEXT');
 if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fiz_invoices'").get())db.exec(`
 INSERT OR IGNORE INTO fiz_invoice_credits(invoice_id,attempt,parent_id,reason_code,reason,state,remote_id,number,error,created_at,updated_at)
 SELECT i.id,c.attempt,c.parent_id,c.reason_code,c.reason,c.state,c.remote_id,c.number,c.error,c.created_at,c.updated_at
 FROM fiz_quote_credits c JOIN fiz_invoices i ON i.quote_id=c.quote_id AND i.remote_id=c.parent_id;
 `);
 const route=(method,path,auth,handler)=>app[method](path,auth,async(req,res)=>{
  res.set('Cache-Control','no-store');
  try{await handler(req,res);}catch(e){res.status(e.status||409).json({error:String(e.message||'Erro na faturação.').slice(0,240)});}
 });
 const qid=req=>{const n=Number(req.params.id);if(!Number.isSafeInteger(n)||n<=0)throw Error('Orçamento inválido.');return n;};
 const confirm=req=>{if(req.body?.confirm!==true)throw Error('Confirme explicitamente a operação.');};
 const invoice=(quoteId,invoiceId)=>{
  const rows=db.prepare('SELECT * FROM fiz_invoices WHERE quote_id=? ORDER BY id').all(quoteId);
  if(invoiceId==='new')return null;
  if(invoiceId==null||invoiceId==='')return rows.length===1?rows[0]:null;
  return rows.find(x=>x.id===Number(invoiceId))||null;
 };
 const activeCycle=(id,row)=>{
  // Older test documents are only consulted/downloaded/emailed, not modified.
  const table=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fiz_test_cycles'").get();
  const current=table?(db.prepare('SELECT cycle FROM fiz_test_cycles WHERE quote_id=?').get(id)?.cycle||1):1;
  if((row.test_cycle||1)!==current)throw Error('Ciclo de teste anterior: apenas consulta e envio do PDF.');
 };
 const credit=id=>id==null?null:db.prepare('SELECT * FROM fiz_invoice_credits WHERE invoice_id=?').get(id);
 const ensureCompany=(c,row)=>{if(row.company_id!==c.company.id)throw Error('Empresa FIZ de teste diferente.');};
 const ownedClient=id=>db.prepare("SELECT id,name,company,email FROM users WHERE id=? AND role='client' AND is_active=1 AND COALESCE(is_prospect,0)=0 AND parent_user_id IS NULL AND COALESCE(is_account_owner,1)=1").get(id);
 const currentClient=req=>{const c=req.user?.role==='client'&&ownedClient(req.user.id);if(!c){const e=Error('Apenas o proprietário da conta pode consultar estes documentos.');e.status=403;throw e;}return c;};
 const sharingEnabled=()=>{if(!config().clientDocumentsEnabled)throw Error('Disponibilização de documentos reais aos clientes desativada.');};
 const selectShare=(companyId,remoteId)=>db.prepare('SELECT * FROM fiz_client_document_shares WHERE company_id=? AND remote_id=?').get(companyId,remoteId);
 const canShare=remote=>issued(remote)&&allowedTypes.has(remote.documentType)&&fiz.validId(remote.customer?.ref)&&typeof remote.customer?.data?.email==='string'&&remote.customer.data.email.trim();
 async function sandboxParent(id,invoiceId){
  const row=invoice(id,invoiceId);
  if(!row?.remote_id||row.state!=='ISSUED')throw Error('Emita primeiro o documento de teste.');
  const c=await connect('sandbox');ensureCompany(c,row);
  const remote=await c.getInvoice(row.remote_id),snap=JSON.parse(row.snapshot);
  if(!issued(remote)||!matches(remote,snap,row.customer_id))throw Error('Documento original por reconciliar.');
  return {row,c,remote,snap};
 }
 route('get','/api/fiz/quotes/:id/extra',requireAdmin,async(req,res)=>{
  const id=qid(req),d=invoice(id,req.query.invoice_id),note=credit(d?.id);
  let remote=null,error='';
  if(note?.remote_id&&d&&config().sandboxReady){
   try{
    const c=await connect('sandbox');ensureCompany(c,d);
    const r=await c.getInvoice(note.remote_id),ok=creditMatches(r,note.parent_id,d.customer_id,JSON.parse(d.snapshot).total);
    if(ok&&issued(r)&&note.state!=='ISSUED')db.prepare("UPDATE fiz_invoice_credits SET state='ISSUED',number=?,error=NULL WHERE invoice_id=?").run(r.number,d.id);
    remote={status:r.status,number:r.number,total:r.summary?.total,revision:r.updatedAt,matches:ok};
   }catch(e){error=e.message;}
  }
  const fresh=credit(d?.id);
  res.json({credit:fresh?{...fresh,attempt:undefined}:null,remote,error,
   emails:db.prepare('SELECT id,remote_id,kind,recipient,state,provider_id,provider_event,provider_checked_at,error,created_at FROM fiz_document_emails WHERE quote_id=? ORDER BY id DESC LIMIT 50').all(id)});
 });
 route('post','/api/fiz/quotes/:id/credit-prepare',requireAdmin,async(req,res)=>{
  confirm(req);const id=qid(req),{row,c,snap}=await sandboxParent(id,req.body.invoice_id);
  activeCycle(id,row);
  const reasonCode=req.body.reasonCode,reason=String(req.body.reason||'').trim();
  if(!['RETURN_GOODS_SERVICES','OPERATION_CANCELLATION'].includes(reasonCode)||!reason||reason.length>500)throw Error('Indique um motivo de teste válido.');
  if(credit(row.id))throw Error('Já existe uma nota de crédito ou tentativa para este documento.');
  const attempt=randomUUID();
  db.transaction(()=>{
   activeCycle(id,row);
   if(db.prepare("SELECT 1 FROM fiz_invoice_receipts WHERE invoice_id=? AND state<>'ISSUED'").get(row.id))throw Error('Existe um recibo por reconciliar.');
   db.prepare("INSERT INTO fiz_invoice_credits(invoice_id,attempt,parent_id,reason_code,reason,state) VALUES(?,?,?,?,?,'PREPARING')").run(row.id,attempt,row.remote_id,reasonCode,reason);
  })();
  try{
   // Do not send customer or order details to sandbox. The explanation is retained locally.
   const r=await c.credit(row.remote_id,reasonCode,'Nota de crédito integral de teste DUIT',attempt);
   if(!fiz.validId(r?.id)||r.documentType!=='CREDIT_NOTE')throw Error('Rascunho por confirmar.');
   db.prepare("UPDATE fiz_invoice_credits SET state='DRAFT',remote_id=?,updated_at=datetime('now') WHERE invoice_id=?").run(r.id,row.id);
   res.json({ok:true});
  }catch(e){db.prepare("UPDATE fiz_invoice_credits SET state='REVIEW',error='Confirme no FIZ antes de repetir.' WHERE invoice_id=?").run(row.id);throw e;}
 });
 route('post','/api/fiz/quotes/:id/credit-issue',requireAdmin,async(req,res)=>{
  confirm(req);const id=qid(req),{row,c,snap}=await sandboxParent(id,req.body.invoice_id),note=credit(row.id);
  activeCycle(id,row);
  if(!note?.remote_id||note.parent_id!==row.remote_id)throw Error('Prepare a nota de crédito primeiro.');
  const r=await c.getInvoice(note.remote_id);
  if(!creditMatches(r,row.remote_id,row.customer_id,snap.total))throw Error('Nota de crédito não conciliada.');
  if(issued(r)){db.prepare("UPDATE fiz_invoice_credits SET state='ISSUED',number=?,error=NULL WHERE invoice_id=?").run(r.number,row.id);return res.json({ok:true});}
  if(note.state!=='DRAFT'||r.status!=='DRAFT'||!r.updatedAt||r.updatedAt!==req.body.revision)throw Error('Revisão alterada; consulte novamente.');
  if(!db.prepare("UPDATE fiz_invoice_credits SET state='ISSUING' WHERE invoice_id=? AND state='DRAFT'").run(row.id).changes)throw Error('Emissão já iniciada.');
  try{
   await c.issue(note.remote_id,r.updatedAt,note.attempt);
   const result=await c.getInvoice(note.remote_id);
   if(!issued(result)||!creditMatches(result,row.remote_id,row.customer_id,snap.total))throw Error('Emissão por confirmar.');
   db.prepare("UPDATE fiz_invoice_credits SET state='ISSUED',number=?,error=NULL,updated_at=datetime('now') WHERE invoice_id=?").run(result.number,row.id);
   res.json({ok:true});
  }catch(e){db.prepare("UPDATE fiz_invoice_credits SET state='ISSUE_REVIEW',error='Confirme no FIZ antes de repetir.' WHERE invoice_id=?").run(row.id);throw e;}
 });
 // Only retrieve the status of an existing local sandbox email, never send a new one.
 route('get','/api/fiz/quotes/:id/email-status/:emailId',requireAdmin,async(req,res)=>{
  const id=qid(req),emailId=Number(req.params.emailId);
  if(!Number.isSafeInteger(emailId)||emailId<=0)throw Error('Envio inválido.');
  const row=db.prepare('SELECT * FROM fiz_document_emails WHERE quote_id=? AND id=?').get(id,emailId);
  if(!row||!row.provider_id||row.state!=='ACCEPTED')throw Error('Não existe um identificador de envio confirmado.');
  if(!/^[a-zA-Z0-9_-]{1,100}$/.test(row.provider_id))throw Error('Identificador Resend inválido.');
  const key=String(env.RESEND_API_KEY||'').trim();
  if(!key)throw Error('Resend não configurado.');
  const response=await fetcher('https://api.resend.com/emails/'+encodeURIComponent(row.provider_id),{
   headers:{Authorization:'Bearer '+key,Accept:'application/json'},signal:AbortSignal.timeout(10000)
  });
  if(!response.ok){
   if([401,403].includes(response.status))throw Error('A chave Resend não permite consultar entregas. Consulte o painel Emails do Resend.');
   if(response.status===404)throw Error('Envio não encontrado no Resend. Consulte o painel Emails.');
   throw Error('Não foi possível consultar a entrega (HTTP '+response.status+'). Tente mais tarde.');
  }
  const email=await response.json();
  if(email.id!==row.provider_id||!Array.isArray(email.to)||!email.to.some(to=>equalEmail(to,row.recipient)))throw Error('Resultado Resend não conciliado com este envio.');
  const event=String(email.last_event||'').trim().toLowerCase();
  if(!/^[a-z_]{1,50}$/.test(event))throw Error('O Resend não devolveu um estado de entrega válido.');
  db.prepare("UPDATE fiz_document_emails SET provider_event=?,provider_checked_at=datetime('now') WHERE id=? AND quote_id=?").run(event,emailId,id);
  res.json({event,checked_at:db.prepare('SELECT provider_checked_at FROM fiz_document_emails WHERE id=?').get(emailId).provider_checked_at});
 });
 route('post','/api/fiz/quotes/:id/email',requireAdmin,async(req,res)=>{
  confirm(req);const id=qid(req),{row,c}=await sandboxParent(id,req.body.invoice_id),remoteId=req.body.remote_id;
  if(!config().sandboxEmailReady||!fiz.validId(remoteId))throw Error('Configure um destinatário interno FIZ_SANDBOX_EMAIL_TO e a chave Resend.');
  const to=String(env.FIZ_SANDBOX_EMAIL_TO||'').trim();
  // Allow the explicitly confirmed DUIT sender mailbox even if it is in CRM as a client/prospect.
  // All other registered client addresses remain blocked; never use the quote customer's address.
  if(!sandboxRecipientAllowed(db,to,env))throw Error('Destinatário de teste inválido ou pertencente a um cliente. Verifique FIZ_SANDBOX_EMAIL_TO.');
  let kind;
  if(row.remote_id===remoteId)kind=JSON.parse(row.snapshot).type;
  else if(db.prepare("SELECT 1 FROM fiz_invoice_receipts WHERE invoice_id=? AND remote_id=? AND state='ISSUED'").get(row.id,remoteId))kind='RECEIPT';
  else if(db.prepare("SELECT 1 FROM fiz_invoice_credits WHERE invoice_id=? AND remote_id=? AND state='ISSUED'").get(row.id,remoteId))kind='CREDIT_NOTE';
  else throw Error('Documento de teste não associado a este orçamento.');
  const remote=await c.getInvoice(remoteId);
  if(!issued(remote)||remote.documentType!==kind||remote.customer?.ref!==row.customer_id||
    (remoteId!==row.remote_id&&remote.parentInvoiceId!==row.remote_id))throw Error('Documento não confirmado.');
  const attempt=randomUUID();
  db.transaction(()=>{
   if(db.prepare("SELECT 1 FROM fiz_document_emails WHERE quote_id=? AND remote_id=? AND state IN ('SENDING','REVIEW')").get(id,remoteId))throw Error('Envio anterior por confirmar; consulte o Resend.');
   db.prepare("INSERT INTO fiz_document_emails(quote_id,remote_id,kind,attempt,recipient,state) VALUES(?,?,?,?,?,'SENDING')").run(id,remoteId,kind,attempt,to);
  })();
  let pdf;
  try{pdf=await c.downloadSandboxPdf(remoteId);}
  catch(e){db.prepare("UPDATE fiz_document_emails SET state='FAILED',error='Falha antes do envio.' WHERE attempt=?").run(attempt);throw e;}
  try{
   const name=String(remote.number||kind).replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,90);
   const template=require('./email').T.fizDocument({kind,number:remote.number,sandbox:true});
   const result=await deliver(db,{to,...template,kind:'fiz_sandbox_document',force:true,
    fileAttachments:[{filename:'TESTE-'+name+'.pdf',content:pdf.toString('base64')}],idempotencyKey:'duit-fiz-'+attempt});
   if(!result?.sent){
    const state=['suppressed','not_configured'].includes(result?.status)?'FAILED':'REVIEW';
    db.prepare('UPDATE fiz_document_emails SET state=?,error=? WHERE attempt=?').run(state,state==='FAILED'?'Envio bloqueado.':'Confirme o envio no Resend.',attempt);
    throw Error('Email não confirmado.');
   }
   db.prepare("UPDATE fiz_document_emails SET state='ACCEPTED',provider_id=? WHERE attempt=?").run(result.id||null,attempt);
   res.json({ok:true});
  }catch(e){db.prepare("UPDATE fiz_document_emails SET state='REVIEW',error='Confirme no Resend antes de reenviar.' WHERE attempt=? AND state='SENDING'").run(attempt);throw e;}
 });
 route('get','/api/fiz/documents/:id/share',requireAdmin,async(req,res)=>{
  sharingEnabled();const c=await connect('production'),r=await c.getInvoice(req.params.id);
  if(r.id!==req.params.id||!canShare(r))throw Error('Documento real emitido com email de cliente FIZ necessário.');
  const candidates=db.prepare("SELECT id,name,company,email FROM users WHERE role='client' AND is_active=1 AND COALESCE(is_prospect,0)=0 AND parent_user_id IS NULL AND COALESCE(is_account_owner,1)=1 AND lower(trim(email))=lower(trim(?))").all(r.customer.data.email);
  res.json({customer:r.customer.data.name||'',email:r.customer.data.email,candidates,shared:selectShare(c.company.id,r.id)||null});
 });
 route('post','/api/fiz/documents/:id/share',requireAdmin,async(req,res)=>{
  sharingEnabled();confirm(req);const c=await connect('production'),r=await c.getInvoice(req.params.id),client=ownedClient(Number(req.body.user_id));
  if(!client||r.id!==req.params.id||!canShare(r)||!equalEmail(r.customer.data.email,client.email))throw Error('O email do cliente no FIZ tem de coincidir com a conta DUIT.');
  const owners=db.prepare("SELECT id FROM users WHERE role='client' AND is_active=1 AND COALESCE(is_prospect,0)=0 AND parent_user_id IS NULL AND COALESCE(is_account_owner,1)=1 AND lower(trim(email))=lower(trim(?))").all(r.customer.data.email);
  if(owners.length!==1||owners[0].id!==client.id)throw Error('O email tem de identificar uma única conta proprietária.');
  const existing=selectShare(c.company.id,r.id);
  if(existing&&existing.user_id!==client.id)throw Error('Revogue primeiro a associação existente.');
  db.prepare('INSERT OR IGNORE INTO fiz_client_document_shares(company_id,remote_id,customer_id,user_id) VALUES(?,?,?,?)').run(c.company.id,r.id,r.customer.ref,client.id);
  res.json({ok:true});
 });
 route('delete','/api/fiz/documents/:id/share',requireAdmin,async(req,res)=>{
  confirm(req);const c=await connect('production');
  db.prepare('DELETE FROM fiz_client_document_shares WHERE company_id=? AND remote_id=?').run(c.company.id,req.params.id);
  res.json({ok:true});
 });
 route('get','/api/client/fiz/documents',requireAuth,async(req,res)=>{
  const client=currentClient(req);
  if(!config().clientDocumentsEnabled)return res.json({enabled:false,rows:[],more:false});
  const c=await connect('production'),offset=Math.max(0,Math.min(10000,Math.floor(Number(req.query.offset)||0)));
  const shares=db.prepare('SELECT * FROM fiz_client_document_shares WHERE user_id=? AND company_id=? ORDER BY created_at DESC,remote_id LIMIT 21 OFFSET ?').all(client.id,c.company.id,offset);
  const results=await Promise.allSettled(shares.slice(0,20).map(async share=>{
   const r=await c.getInvoice(share.remote_id);
   return shareValid(r,share,client)?{id:r.id,number:r.number,type:r.documentType,status:r.status,date:r.date,total:r.summary?.total??null}:null;
  }));
  res.json({enabled:true,rows:results.filter(x=>x.status==='fulfilled'&&x.value).map(x=>x.value),more:shares.length>20,unavailable:results.some(x=>x.status==='rejected'||!x.value)});
 });
 route('get','/api/client/fiz/documents/:id/pdf',requireAuth,async(req,res)=>{
  const client=currentClient(req);sharingEnabled();
  const c=await connect('production'),share=selectShare(c.company.id,req.params.id);
  if(!share||share.user_id!==client.id){const e=Error('Documento não encontrado.');e.status=404;throw e;}
  if(!shareValid(await c.getInvoice(share.remote_id),share,client)){const e=Error('Documento indisponível.');e.status=404;throw e;}
  res.redirect(302,await c.pdf(share.remote_id));
 });
}
module.exports=register;
module.exports.shareValid=shareValid;
module.exports.creditMatches=creditMatches;
module.exports.sandboxRecipientAllowed=sandboxRecipientAllowed;
