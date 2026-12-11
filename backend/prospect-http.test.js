'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {fetchHtml,failure,safeUrl}=require('./prospect-http');

test('get public HTML without external redirects',async()=>{
 const fetcher=async url=>{
  assert.equal(url,'https://benedita.pt/diretorio/');
  return {ok:true,status:200,headers:{get:()=> 'text/html; charset=utf-8'},text:async()=>'<html><main>Diretório</main></html>'};
 };
 const result=await fetchHtml('https://benedita.pt/diretorio/',{fetcher,fallback:false});
 assert.match(result.html,/Diretório/);
 assert.equal(result.transport,'fetch');
});
test('HTTP 404 remains a genuine 404 and must not retry via IPv4',async()=>{
 let called=0;
 const fetcher=async()=>{called++;return {ok:false,status:404,headers:{get:()=>null}}};
 await assert.rejects(fetchHtml('https://benedita.pt/diretorio/invalido',{fetcher}),/HTTP 404/);
 assert.equal(called,1);
});
test('disallow external redirects and local addresses',async()=>{
 const fetcher=async()=>({ok:false,status:302,headers:{get:()=> 'https://localhost/admin'}});
 await assert.rejects(fetchHtml('https://benedita.pt/diretorio/',{fetcher,fallback:false}),/público|não público|externo/);
 assert.throws(()=>safeUrl('https://127.0.0.1/'),/não público/);
});
test('expose network cause rather than generic fetch failed',()=>{
 const inner=Object.assign(new Error('socket hang up'),{code:'ECONNRESET'});
 const outer=new TypeError('fetch failed',{cause:inner});
 assert.match(failure(outer),/ECONNRESET/);
});
