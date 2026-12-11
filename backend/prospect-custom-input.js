'use strict';
// A escolha manual não altera a agenda automática nem cria contactos sem prova.
const {safeUrl}=require('./prospect-http');

function parseCustomInput(value){
 if(typeof value!=='string')throw new Error('Introduza uma pesquisa ou o endereço HTTPS de uma empresa.');
 const input=value.replace(/\s+/g,' ').trim();
 if(input.length<3||input.length>240)throw new Error('Introduza entre 3 e 240 caracteres.');
 if(/[<>\u0000-\u001f]/.test(input))throw new Error('Pesquisa com caracteres inválidos.');
 const looksUrl=/^(?:https?:\/\/|www\.)/i.test(input);
 if(looksUrl){
  const raw=/^www\./i.test(input)?'https://'+input:input;
  let u;
  try{u=safeUrl(raw);}catch(_){throw new Error('Indique um endereço HTTPS público válido, por exemplo https://empresa.pt.');}
  const host=u.hostname.toLowerCase();
  if(!host.includes('.')||/\.(?:test|invalid|example|localhost|local|internal)$/i.test(host))
   throw new Error('O domínio indicado não é público.');
  // Nunca confiar em caminhos de rede ou credenciais fornecidas no URL.
  return {type:'url',value:u.href,display:u.href};
 }
 return {type:'query',value:input,display:input};
}
module.exports={parseCustomInput};
