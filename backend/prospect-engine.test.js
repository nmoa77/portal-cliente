'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {discover}=require('./prospect-engine');

test('Google blocking does not stop evaluation of fresh public directories',async()=>{
 const url='https://empresas.verportugal.net/activity/190/86?pg=2&sc=';
 const queries=[{id:1,query:'veterinários'},{id:2,query:'dentistas'},{id:3,query:'arquitetos'}];
 const fetched=[];
 const fetcher=async address=>{
  fetched.push(address);
  if(address.includes('google.com'))return {status:429,ok:false};
  return {status:200,ok:true,headers:{get:()=> 'text/html'},text:async()=>'<main><h3>Clínica Veterinária Teste Lda</h3><p>Morada: Rua Major João Gomes 34-r Mafra</p><p>Email: geral@clinicaficticia.pt</p></main>'};
 };
 const result=await discover({fetcher,researchPlan:{queries,sources:[{url,sector:'Veterinária',directory:'verportugal',follow:false}]}});
 assert.equal(result.progress.googleStatus,'unavailable');
 assert.equal(result.progress.queriesDone,2);
 assert.equal(result.checked,1);
 assert.equal(result.candidates.length,1);
 assert.equal(result.candidates[0].email,'geral@clinicaficticia.pt');
 assert.equal(fetched.at(-1),url);
});
