'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Database=require('better-sqlite3');
const research=require('./prospect-research-queue');

test('consecutive rounds rotate through new districts, sectors and sources',()=>{
 const db=new Database(':memory:');
 try{
  research.ensure(db);
  const a=research.plan(db,{queries:9,seeds:3});
  const b=research.plan(db,{queries:9,seeds:3});
  assert.equal(a.queries.length,9);
  assert.equal(b.queries.length,9);
  assert.equal(new Set(a.queries.map(x=>x.query)).size,9);
  assert.equal(new Set([...a.queries,...b.queries].map(x=>x.query)).size,18);
  assert.ok(new Set(a.queries.map(x=>x.district)).size>=7);
  assert.ok(new Set(a.queries.map(x=>x.sector)).size>=7);
  assert.equal(research.stats(db).topicsTotal,288);
 }finally{db.close();}
});
test('automatic research is not silently capped at five public sources',()=>{
 const db=new Database(':memory:');
 try{
  research.ensure(db);
  const plan=research.plan(db,{queries:2,seeds:15});
  assert.equal(plan.sources.length,15);
 }finally{db.close();}
});
test('recently visited source URLs are not selected again',()=>{
 const db=new Database(':memory:');
 try{
  research.ensure(db);
  const first=research.plan(db,{queries:2,seeds:3});
  assert.equal(first.sources.length,3);
  first.sources.forEach(x=>research.recordUrl(db,x.url,{found:1}));
  const second=research.plan(db,{queries:2,seeds:3});
  assert.equal(second.sources.length,3);
  const used=new Set(first.sources.map(x=>research.normalizeUrl(x.url)));
  assert.ok(second.sources.every(x=>!used.has(research.normalizeUrl(x.url))));
  assert.ok(research.seenRecently(db,first.sources[0].url,21));
 }finally{db.close();}
});

test('automatic research still has fresh public pages after all fixed sources are in cooldown',()=>{
 const db=new Database(':memory:');
 try{
  research.ensure(db);
  const {getSources}=require('./prospect-sources');
  getSources().forEach(x=>research.recordUrl(db,x.url,{found:1}));
  const first=research.plan(db,{queries:9,seeds:15});
  assert.equal(first.sources.length,15);
  assert.ok(first.sources.every(x=>x.directory==='verportugal'&&x.location===''));
  first.sources.forEach(x=>research.recordUrl(db,x.url,{found:1}));
  const next=research.plan(db,{queries:9,seeds:15});
  assert.equal(next.sources.length,15);
  assert.ok(next.sources.every(x=>!first.sources.some(y=>x.url===y.url)));
 }finally{db.close();}
});
