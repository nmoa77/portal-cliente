'use strict';
// A VerPortugal usa um bloco com título H3 seguido da morada e de Email.
// Extrair ao nível de cada empresa evita associar emails do rodapé ou de outra ficha.
const {getMailtos,toText,mainlandLocation,isProfessionalEmail}=require('./prospect-identify');
const bad=/^(?:pesquisar|publicidade|promo[çc][ãa]o|promova a sua empresa|encontrar|contatos?|contactos?|telefone|email|e-mail|ver portugal|sobre n[oó]s|informa[çc][ãa]o|coment[áa]rios|utilizadores|cl[ií]nicas veterin[áa]rias|restaurantes|gin[áa]sios)$/i;
const excludeEmails=/@verportugal\.net$/i;
function parseVerPortugal(html,source,{limit=250}={}){
 let page=String(html||'');
 const main=page.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
 if(main)page=main[1];
 else page=page.replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi,'')
   .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi,'')
   .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi,'');
 const headings=[...page.matchAll(/<h3\b[^>]*>([\s\S]{1,600}?)<\/h3>/gi)];
 const found=[],seen=new Set();
 for(let i=0;i<headings.length;i++){
  const h=headings[i],end=headings[i+1]?.index??page.length;
  if(end-h.index>12000)continue;
  const company=toText(h[1]).replace(/\s+/g,' ').trim();
  if(company.length<5||company.length>150||bad.test(company)||company.includes('@'))continue;
  const block=page.slice(h.index+h[0].length,end);
  const text=toText(block).replace(/\s+/g,' ').trim();
  if(!/\b(?:E-?mail)\s*:/i.test(text)&&!/mailto:/i.test(block))continue;
  if(!/\bMorada\s*:/i.test(text))continue;
  // A localização da ficha deve estar escrita na própria morada.
  // Nunca utilizar Portugal como localização presumida.
  const address=text.match(/\bMorada\s*:\s*(.{5,250}?)(?=\b(?:Telefone|Fax|E-?mail|www|Sobre N[oó]s)\s*:|$)/i);
  if(!address)continue;
  const location=mainlandLocation(address[1],{});
  if(!location)continue;
  const emails=getMailtos(block).filter(e=>isProfessionalEmail(e)&&!excludeEmails.test(e));
  if(emails.length!==1)continue;
  const email=emails[0];
  if(seen.has(email))continue;
  seen.add(email);
  let website='';
  const websiteMatch=block.match(/href\s*=\s*["'](https?:\/\/[^"'<> ]+)["']/i);
  if(websiteMatch){
   try{
    const u=new URL(websiteMatch[1]),root=new URL(source.url);
    if(u.hostname!==root.hostname&&!/(?:facebook|instagram|google|linkedin|youtube)\.com$/i.test(u.hostname))
     website=u.protocol==='http:'?'https://'+u.hostname+'/':u.origin+'/';
   }catch(_){}
  }
  found.push({
   company,email,location,sector:source.sector||'Serviços',
   source:source.url,evidence:(company+' — '+text).slice(0,650),
   status:'verified_public_listing',outreach_channel:'email',
   website,instagram:''
  });
  if(found.length>=limit)break;
 }
 return found;
}
module.exports={parseVerPortugal};
