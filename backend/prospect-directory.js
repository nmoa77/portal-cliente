'use strict';
const {getMailtos,toText,isProfessionalEmail,mainlandLocation}=require('./prospect-identify');
const STOP=/^(?:hor[áa]rio|contactos?|telefone|email|e-mail|morada|redes sociais|website|servi[çc]os|[a-z]|\d+|diret[óo]rio|lojas|empresas|neg[óo]cios|informa[çc][õo]es|pesquisa|home|ver mais|saiba mais)$/i;
const INSTITUTIONAL=/\b(?:c[âa]mara municipal|munic[ií]pio|junta de freguesia|pol[ií]tica de privacidade)\b/i;
function headingCards(html,source,{max=350}={}){
 const page=String(html||'');
 let body=page;
 const main=page.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
 if(main)body=main[1];
 else body=body.replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi,'')
   .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi,'')
   .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi,'');
 body=body.replace(/<(?:script|style|svg)\b[^>]*>[\s\S]*?<\/(?:script|style|svg)>/gi,' ');
 const heads=[...body.matchAll(/<h([2-5])\b[^>]*>([\s\S]{1,400}?)<\/h\1>/gi)];
 const found=[],seen=new Set();
 for(let i=0;i<heads.length;i++){
  const h=heads[i],start=h.index+h[0].length,end=heads[i+1]?.index??body.length;
  if(end-start>12000)continue;
  const company=toText(h[2]).replace(/\s+/g,' ').trim();
  if(company.length<4||company.length>140||STOP.test(company)||INSTITUTIONAL.test(company))continue;
  const part=body.slice(start,end);
  if(!/\b(?:email|e-mail|mailto:|@)\b/i.test(part)&&!part.includes('@'))continue;
  const emails=getMailtos(part).filter(isProfessionalEmail);
  if(emails.length!==1)continue;
  const email=emails[0];
  if(seen.has(email))continue;
  const location=mainlandLocation(part,{})||mainlandLocation(part,source);
  if(!location)continue;
  const desc=toText(part).replace(/\s+/g,' ');
  const activity=desc.match(/\bAtividade\s+(.{4,105}?)\s+(?:Morada|Telefone|E-mail|Email)\b/i);
  const sector=activity?activity[1].trim().slice(0,100):(source.sector||'Serviços');
  if(!desc.toLowerCase().includes(email)&&!part.toLowerCase().includes('mailto:'+email))continue;
  let website='';
  for(const a of part.matchAll(/href\s*=\s*["'](https?:\/\/[^"'<> ]+)["']/gi)){
   try{
    const u=new URL(a[1]),site=new URL(source.url);
    if(u.hostname!==site.hostname&&!/^(?:facebook|instagram|youtube|google|linkedin)\.com$/i.test(u.hostname)){
     website=u.origin+'/';break;
    }
   }catch(_){}
  }
  found.push({company,email,location,sector,website,instagram:'',
   source:source.url,evidence:(company+' — '+desc).slice(0,650),
   status:'verified_public_listing',outreach_channel:'email'});
  seen.add(email);
  if(found.length>=max)break;
 }
 return found;
}
module.exports={headingCards};
