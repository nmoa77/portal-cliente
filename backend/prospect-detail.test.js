'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {findLinks,fromProfile}=require('./prospect-detail');
test('follows same-site business profiles without municipal navigation',()=>{
 const html='<main><a href="/quinta-do-popa">Quinta do Pôpa</a><a href="/municipio/contactos">Contactos</a><a href="/casa-cimeira-6">Casa Cimeira</a></main>';
 const links=findLinks(html,'https://www.cm-tabuaco.pt/turismo/experimentar/enoturismo');
 assert.deepEqual(links.map(x=>x.label),['Quinta do Pôpa','Casa Cimeira']);
});
test('extracts one verified business contact and ignores municipal footer',()=>{
 const html='<main><h1>Quinta do Monte Travesso</h1><p>Produtores de vinhos de Tabuaço.</p><h2>Contactos e informações</h2><p>Email: info@quintadomontetravesso.com</p></main><footer><p>geral@cm-tabuaco.pt</p></footer>';
 const row=fromProfile(html,{url:'https://www.cm-tabuaco.pt/quinta-do-monte-travesso-75',location:'Tabuaço, Viseu',sector:'Vitivinicultura'},'https://www.cm-tabuaco.pt/quinta-do-monte-travesso-75');
 assert.equal(row.length,1);
 assert.equal(row[0].company,'Quinta do Monte Travesso');
 assert.equal(row[0].email,'info@quintadomontetravesso.com');
});
test('does not turn municipal pages into businesses',()=>{
 const html='<main><h1>Município de Tabuaço</h1><p>Email: geral@cm-tabuaco.pt</p></main>';
 assert.equal(fromProfile(html,{location:'Tabuaço, Viseu',sector:'Serviços'},'https://www.cm-tabuaco.pt/inicio').length,0);
});
