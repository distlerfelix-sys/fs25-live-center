// FS25 RpFix1701 | Hofübersicht V1.4.0
// HTML-Vertrag: identity, farmStatus, farmAge, farmTotals, farmList,
// message, refresh, back, logout. Script als type="module" laden.
import { supabase } from './config.js';
const $ = id => document.getElementById(id);
const ids = ['identity','farmStatus','farmAge','farmTotals','farmList','message','refresh','back','logout'];
for (const id of ids) if (!$(id)) throw new Error('Fehlendes Seitenelement: '+id);
const number = new Intl.NumberFormat('de-AT',{maximumFractionDigits:2});
const currency = new Intl.NumberFormat('de-AT',{style:'currency',currency:'EUR'});
const fmt = (v, f=number) => typeof v==='number' && Number.isFinite(v) ? f.format(v) : 'Nicht verfügbar';
const date = v => typeof v==='string' && Number.isFinite(Date.parse(v)) ? new Date(v).toLocaleString('de-AT') : 'Nicht verfügbar';
const put = (id,v) => { $(id).textContent=v; };
function el(tag, text, cls) { const n=document.createElement(tag); if(text!=null)n.textContent=String(text); if(cls)n.className=cls; return n; }
function tile(label,value) { const n=el('div',null,'save-tile'); n.append(el('h3',label),el('div',value,'value')); return n; }
function line(parent,label,value) { parent.append(el('p',label+': '+value)); }
let busy=false, stopped=false, generation=0, controller=null, timer=null;
const opened=new Set();
function clear() { current=null; $('farmTotals').replaceChildren(); $('farmList').replaceChildren(); put('farmAge',''); }
function invalidate() { generation++; controller?.abort(); clear(); put('identity',''); put('farmStatus','Zugriff wird geprüft'); }
function fail(message) { clear(); put('farmStatus',message); $('farmStatus').className='warning'; }
function redirect() { stopped=true; clearInterval(timer); invalidate(); location.replace('index.html'); }
async function query(q, signal) { const {data,error}=await q.abortSignal(signal); if(error)throw error; return data; }
async function identity(signal) {
 const {data:{session},error}=await supabase.auth.getSession(); if(error)throw error;
 const settings=await query(supabase.from('app_settings').select('guest_enabled,maintenance_mode').eq('id',1).single(),signal);
 if(!session){ if(sessionStorage.getItem('guest')!=='1'||settings.guest_enabled!==true){redirect();return null;} if(settings.maintenance_mode!==false){fail('Wartungsmodus aktiv');return null;} return {role:'guest',name:'Gast',uid:null}; }
 const p=await query(supabase.from('profiles').select('username,approved,role').eq('id',session.user.id).single(),signal);
 if(p.approved!==true||!['admin','player'].includes(p.role)){redirect();return null;}
 if(settings.maintenance_mode!==false&&p.role!=='admin'){fail('Wartungsmodus aktiv');return null;}
 return {role:p.role,name:(p.username||'Benutzer')+' · '+(p.role==='admin'?'Admin':'Spieler'),uid:session.user.id};
}
let current=null;
function render(){
 const d=current; if(!d)return;
 const lands=$('kind').value==='lands'; const rows=lands?d.lands:d.fields;
 const q=$('search').value.trim().toLowerCase();
 $('farmTotals').replaceChildren(tile('Felder',fmt(d.fields.length)),tile('Grundstücke',fmt(d.lands.length)));
 const frag=document.createDocumentFragment();
 for(const f of rows){
  const name=(lands?'Grundstück ':'Feld ')+f.id;
  if(q&&!String(f.id).includes(q)&&!JSON.stringify(f).toLowerCase().includes(q))continue;
  const c=el('section',null,'card'); c.append(el('h3',name));
  if(lands){line(c,'Hof',f.farm_name??(f.farm_id>0?'Hof-ID '+f.farm_id:'Kein Spielerhof zugeordnet')); if(f.id===255)line(c,'Hinweis','Sondergrundstück');}
  else {line(c,'Frucht (XML)',f.fruit==='UNKNOWN'?'Unbekannt':f.fruit??'Nicht verfügbar');line(c,'Wachstum (XML-Rohwert)',fmt(f.growth));line(c,'Boden (XML)',f.ground??'Nicht verfügbar');line(c,'Rasterprüfung','Noch nicht angebunden');}
  frag.append(c);
 }
 if(!frag.childNodes.length)frag.append(el('p','Keine Treffer.'));
 $('farmList').replaceChildren(frag);
}
$('kind').addEventListener('change',render);$('search').addEventListener('input',render);
async function load(){
 if(busy||stopped||document.hidden)return;
 busy=true; const token=generation; controller=new AbortController();const signal=controller.signal;
 const timeout=setTimeout(()=>controller?.abort(),12000); $('refresh').disabled=true; $('farmList').setAttribute('aria-busy','true');
 try{
  const who=await identity(signal); if(!who||token!==generation||stopped)return;
  const d=await query(supabase.rpc('fs25_fields_overview_v150'),signal);
  if(!d||d.version!=='1.5.0'||d.viewer_role!==who.role||!Array.isArray(d.fields)||!Array.isArray(d.lands))throw new Error('Invalid response');
  if(token!==generation||stopped||signal.aborted)return;
  put('identity',who.name);put('message','');
  put('farmStatus',!d.data_available?'Keine vollständigen Daten':d.data_fresh?'XML-Synchronisierung aktuell':'XML-Daten möglicherweise veraltet');
  put('farmAge','Letzte Quellenprüfung: '+date(d.last_success_at));
  current=d.data_available?d:null; if(current)render();else clear();
 }catch(e){if(token===generation&&!stopped){fail(e?.code==='42501'?'Zugriff verweigert oder Wartungsmodus aktiv':'Felddaten konnten nicht geladen werden.');put('message','Bitte erneut aktualisieren.');}}
 finally{clearTimeout(timeout);busy=false;controller=null;$('refresh').disabled=false;$('farmList').setAttribute('aria-busy','false');if(token!==generation&&!stopped)queueMicrotask(load);}
}
$('refresh').addEventListener('click',load);
$('back').addEventListener('click',()=>{stopped=true;invalidate();location.href='home.html';});
$('logout').addEventListener('click',async()=>{stopped=true;invalidate();sessionStorage.removeItem('guest');try{const {error}=await supabase.auth.signOut();if(error)throw error;redirect();}catch{stopped=false;fail('Abmeldung fehlgeschlagen. Bitte erneut versuchen.');}});
supabase.auth.onAuthStateChange(event=>{if(['SIGNED_OUT','SIGNED_IN','USER_UPDATED'].includes(event)){invalidate();setTimeout(load,0);}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)invalidate();else load();});
window.addEventListener('pagehide',invalidate);window.addEventListener('pageshow',load);
put('farmStatus','Felddaten werden geladen …');timer=setInterval(load,15000);load();
