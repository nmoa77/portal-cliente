'use strict';
const dns=require('node:dns').promises;
const blocked=/^(?:example\..+|cm-[a-z0-9-]+\.pt|anefa\.pt|apcor\.pt|benedita\.pt|gov\.pt)$/i;
const blockedLocal=/^(?:no[._-]?reply|example|placeholder|teste?|yourname)$/i;
const domainCache=new Map();
function structurallyValid(value){
 const email=String(value||'').trim().toLowerCase();
 if(email.length>254||!/^[a-z0-9.!#$%&'*+/=?^_{}|~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email))return false;
 const at=email.lastIndexOf('@');
 const local=email.slice(0,at),domain=email.slice(at+1);
 if(local.length>64||blocked.test(domain)||blockedLocal.test(local))return false;
 return !domain.split('.').some(part=>part.length<1||part.length>63||part.startsWith('-')||part.endsWith('-'));
}
async function mailDomainExists(domain){
 const cached=domainCache.get(domain);
 if(cached&&cached.until>Date.now())return cached.ok;
 let ok=false;
 try{
  const mx=await dns.resolveMx(domain);
  ok=mx.some(x=>x.exchange&&x.exchange!=='.');
 }catch(_){
  try{ok=(await dns.resolve4(domain)).length>0;}catch(_){ok=false;}
 }
 if(domainCache.size>1000)domainCache.clear();
 domainCache.set(domain,{ok,until:Date.now()+(ok?30:5)*60*1000});
 return ok;
}
// O contacto está já publicado na ficha da empresa, com nome/localidade/fonte.
// MX é facultativo: DNS bloqueado, intermitente ou sem MX não prova email inválido.
// Nunca afirmar que uma caixa postal existe apenas por passar estes controlos.
async function validateEmail(value,{requireMx=false}={}){
 if(!structurallyValid(value))return false;
 if(!requireMx)return true;
 return mailDomainExists(String(value).trim().toLowerCase().split('@')[1]);
}
module.exports={validateEmail,structurallyValid,mailDomainExists};
