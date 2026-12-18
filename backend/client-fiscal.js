'use strict';
const fields={nif:'NIF',fiscal_name:'Nome fiscal',fiscal_address:'Morada fiscal',fiscal_postal_code:'Código postal',fiscal_city:'Localidade',fiscal_country:'País'};
const validNif=value=>{const s=String(value||'').trim();if(!/^\d{9}$/.test(s)||s==='999999990'||/^0/.test(s))return false;const sum=[...s.slice(0,8)].reduce((n,d,i)=>n+Number(d)*(9-i),0);const check=11-sum%11;return Number(s[8])===(check>=10?0:check);};
function fiscalInput(body={}){
 const result={};
 for(const [key,label] of Object.entries(fields)){
  if(!Object.hasOwn(body,key)){result[key]=null;continue;}
  if(typeof body[key]!=='string')throw Error(label+' inválido.');
  const value=body[key].trim();
  if(value.length>({nif:9,fiscal_name:200,fiscal_address:250,fiscal_postal_code:20,fiscal_city:100,fiscal_country:2}[key])||/[\x00-\x1f\x7f]/.test(value))throw Error(label+' inválido.');
  if(key==='nif'&&value&&!validNif(value))throw Error('Indique um NIF português válido de 9 dígitos.');
  if(key==='fiscal_country'&&value&&!/^[a-z]{2}$/i.test(value))throw Error('Indique o código de país de duas letras (ex.: PT).');
  result[key]=key==='fiscal_country'?value.toUpperCase():value;
 }
 if(result.fiscal_postal_code&&result.fiscal_country==='PT'&&!/^\d{4}-\d{3}$/.test(result.fiscal_postal_code))throw Error('Código postal português inválido (ex.: 1000-001).');
 return result;
}
const normalized=v=>String(v||'').trim().normalize('NFC').replace(/\s+/g,' ').toLocaleLowerCase('pt-PT');
function fiscalMismatch(portal,customer){
 return [['nif','nif'],['fiscal_name','name'],['fiscal_address','address'],['fiscal_postal_code','postalCode'],['fiscal_city','city'],['fiscal_country','country']].filter(([p,c])=>normalized(portal[p])&&normalized(portal[p])!==normalized(customer[c])).map(([p])=>fields[p]);
}
module.exports={fields,validNif,fiscalInput,fiscalMismatch};
