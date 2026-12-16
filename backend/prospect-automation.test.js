'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

// Regressão para um erro em produção: POST /run recebia (_req,res),
// mas acedia a req.body, causando "req is not defined" e HTTP 500.
test('a rota POST de prospeção usa o pedido recebido e inicia sem erro',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'prospect-automation.js'),'utf8');
 const routes={};
 const db={
  exec:()=>{},
  prepare(sql){
   return {
    all:()=>sql.startsWith('PRAGMA')?[{name:'progress_json'},{name:'custom_type'},{name:'custom_value'}]:[],
    get:()=>sql.includes('status=')?undefined:{value:'1'},
    run:()=>({lastInsertRowid:123,changes:1})
   };
  }
 };
 const research={ensure:()=>{},stats:()=>({topicsTotal:288}),plan:()=>({queries:[],sources:[]}),
  seenRecently:()=>false,recordUrl:()=>{},releaseUnusedTopics:()=>{},topicError:()=>{}};
 const imports={
  './db':db,
  './auth':{requireAdmin:(_req,_res,next)=>next?.()},
  './prospect-engine':{discover:async()=>({candidates:[],errors:[],checked:0,
   progress:{queriesDone:0,pagesDone:0,found:0,errors:0}})},
  './prospect-import':{importCandidates:()=>({imported:0,skipped:0,reasons:{},issues:[]})},
  './prospect-research-queue':research,
  './prospect-custom-input':{parseCustomInput:v=>({type:'query',value:v,display:v})},
  './prospect-topic-sources':{topicSources:async()=>({sources:[]})}
 };
 const mod={exports:{}};
 const sandbox={
  module:mod,exports:mod.exports,
  require:name=>{
   if(!(name in imports))throw Error('Dependência não simulada: '+name);
   return imports[name];
  },
  console:{log:()=>{},warn:()=>{},error:()=>{}},
  setInterval:()=>({unref:()=>{}}),setTimeout:()=>({unref:()=>{}}),
  Intl,Date,JSON,String,Number,Array,Promise,Math,RegExp
 };
 vm.runInNewContext(source,sandbox,{filename:'prospect-automation.js'});
 mod.exports({
  get:(route,...handlers)=>{routes['GET '+route]=handlers.at(-1);},
  post:(route,...handlers)=>{routes['POST '+route]=handlers.at(-1);}
 });
 const route=routes['POST /api/crm/prospect-automation/run'];
 assert.equal(typeof route,'function');
 const responses=[];
 const response={status(code){this.code=code;return this;},json(data){responses.push({code:this.code||200,data});return this;}};
 route({body:{}},response);
 assert.equal(responses[0].code,202);
 assert.equal(responses[0].data.status,'running');
 // Deixar o job assíncrono terminar antes de tentar nova execução.
 await new Promise(resolve=>setImmediate(resolve));
 route({body:{input:'imobiliárias em Vila Real'}},response);
 assert.equal(responses[1].code,202);
 assert.equal(responses[1].data.custom,'imobiliárias em Vila Real');
});
