'use strict';
const dns=require('node:dns').promises;
const blocked=/^(?:example\..+|cm-[a-z0-9-]+\.pt|anefa\.pt|apcor\.pt|benedita\.pt|gov\.pt)$/i;
const blockedLocal=/^(?:no[._-]?reply|example|placeholder|teste?|yourname)$/i;
// Endereços Gmail/Outlook publicados como contacto de uma empresa podem ser
// válidos: o vínculo empresarial é comprovado pelos extratores da ficha.
const domainCache=new Map();
async function mailDomainExists(domain){
 const cached=domainCache.get(domain);
 if(cached&&cached.until>Date.now())return cached.ok;
 let ok=false;
 try{
  const mx=await dns.resolveMx(domain);
  ok=mx.some(x=>x.exchange&&x.exchange!=='.');
 }catch(_){
  // Sem registo MX, o SMTP pode recorrer ao endereço A do domínio.
  try{ok=(await dns.resolve4(domain)).length>0;}catch(_){ok=false;}
 }
 if(domainCache.size>1000)domainCache.clear();
 domainCache.set(domain,{ok,until:Date.now()+(ok?30:5)*60*1000});
 return ok;
}
async function validateEmail(value){
 const email=String(value||'').trim().toLowerCase();
 if(!/^[a-z0-9.!#$%&'*+/=?^_{}|~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email))return false;
 const at=email.lastIndexOf('@');
 const local=email.slice(0,at),domain=email.slice(at+1);
 if(blocked.test(domain)||blockedLocal.test(local))return false;
 return mailDomainExists(domain);
}
module.exports={validateEmail};
