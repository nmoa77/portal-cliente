'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseRSS,searchBing}=require('./prospect-web-discovery');

const rss='<?xml version="1.0"?><rss version="2.0"><channel>'+
 '<item><title><![CDATA[Centro de Estudos Alfa - Leiria]]></title><link>https://alfa-estudos.pt/contactos</link></item>'+
 '<item><title>Social</title><link>https://www.facebook.com/centroalfa</link></item>'+
 '<item><title>Centro de Estudos Alfa duplicado</title><link>https://alfa-estudos.pt/contactos</link></item>'+
 '<item><title>Construção Delta</title><link>https://construcaodelta.com/empresa</link></item>'+
 '</channel></rss>';
test('RSS discovery keeps unique company pages and excludes social networks',()=>{
 const rows=parseRSS(rss);
 assert.deepEqual(rows.map(x=>x.url),[
  'https://alfa-estudos.pt/contactos','https://construcaodelta.com/empresa'
 ]);
});
test('search query is sent to free RSS endpoint and leads remain unverified',async()=>{
 const fetcher=async url=>{
  assert.match(url,/^https:\/\/www\.bing\.com\/search\?format=rss/);
  assert.match(url,/q=centro%20de%20estudos%20Leiria/);
  return {ok:true,status:200,text:async()=>rss};
 };
 const rows=await searchBing('centro de estudos Leiria',{fetcher,limit:8});
 assert.equal(rows.length,2);
 assert.ok(!rows[0].email);
});
test('Bing HTML alternative extracts only organic external websites',()=>{
 const html='<ol><li class="b_algo"><h2><a href="https://clinicaalfa.pt/contactos">Clínica Alfa</a></h2></li>'+
 '<li class="b_algo"><h2><a href="https://www.facebook.com/clinicaalfa">Facebook</a></h2></li></ol>';
 const {parseBingHTML}=require('./prospect-web-discovery');
 assert.deepEqual(parseBingHTML(html).map(x=>x.url),['https://clinicaalfa.pt/contactos']);
});
test('HTML pages masquerading as RSS do not become leads',()=>{
 assert.throws(()=>parseRSS('<html><title>Captcha</title></html>'),/RSS sem resultados/);
});
