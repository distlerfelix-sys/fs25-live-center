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
function clear() { $('farmTotals').replaceChildren(); $('farmList').replaceChildren(); put('farmAge',''); }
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
function valid(d,who){return d && d.version==='1.4.0' && d.viewer_role===who.role && typeof d.data_available==='boolean';}
function privateOK(f,who){return f.can_view_finances===true&&(who.role==='admin'||(who.role==='player'&&f.is_own_farm===true));}
function status(d){
 const current=d.data_available===true&&d.data_fresh===true&&d.freshness_status==='current';
 put('farmStatus',!d.data_available?'Keine vollständigen Savegame-Daten verfügbar':current?'Daten aktuell':'Daten möglicherweise veraltet');
 $('farmStatus').className=current?'good':'warning';
 const sources=Array.isArray(d.sources)?d.sources:[];
 const stamps=sources.map(s=>Date.parse(s.last_success_at));
 const oldest=stamps.length===4&&stamps.every(Number.isFinite)?new Date(Math.min(...stamps)).toISOString():null;
 put('farmAge','Älteste erfolgreiche Quellenprüfung: '+date(oldest)+' · Datenstand: '+date(d.snapshot_at));
}
function detailContent(box,f,who){
 box.replaceChildren();
 line(box,'Grundstücke',Array.isArray(f.farmland_ids)?(f.farmland_ids.length?f.farmland_ids.map(String).join(', '):'Keine'):'Nicht verfügbar');
 line(box,'Gesamtfläche',f.area_hectares==null?'Nicht verfügbar':fmt(f.area_hectares)+' ha');
 line(box,'Eigene Felder',fmt(f.field_count)); line(box,'Produktionen',fmt(f.production_count));
 if(privateOK(f,who)) line(box,'Mitgliedernamen',Array.isArray(f.member_names)?(f.member_names.length?f.member_names.join(', '):'Keine Namen verfügbar'):'Nicht verfügbar');
 // Finanz-Rohdaten werden bewusst nicht gerendert; eigenes Finanzmodul folgt.
}
function render(d,who,details){
 const farms=d.farms; if(!Array.isArray(farms))throw new Error('Invalid response');
 const total=k=>farms.every(f=>typeof f[k]==='number'&&Number.isFinite(f[k]))?fmt(farms.reduce((a,f)=>a+f[k],0)):'Nicht verfügbar';
 $('farmTotals').replaceChildren(tile('Höfe',fmt(d.farm_count)),tile('Hofmitglieder',total('member_count')),tile('Grundstücke gesamt',total('farmland_count')),tile('Fahrzeuge / Geräte',total('vehicle_count')));
 const list=document.createDocumentFragment();
 for(const f of farms){
  if(!Number.isInteger(f.farm_id)||f.farm_id<=0)throw new Error('Invalid farm ID');
  const card=el('section',null,'card farm-card'); card.append(el('h2',f.farm_name??'Unbenannter Hof'),el('small','Hof-ID '+f.farm_id+' · Farb-ID '+fmt(f.color_index)+(f.is_own_farm===true?' · Mein Hof':'')));
  if(privateOK(f,who)){const finances=el('div',null,'save-tile');finances.append(el('h3','Kontostand'),el('div',fmt(f.money,currency),'value'),el('p','Kredit: '+fmt(f.loan,currency)));const link=el('a','Finanzübersicht öffnen');link.href='finances.html?farm='+encodeURIComponent(f.farm_id);link.style.cssText='display:block;margin-top:12px;padding:12px;background:#22452a;color:#c0ffc4;text-align:center;border-radius:8px;font-weight:bold;text-decoration:none';finances.append(link);card.append(finances);}
  const grid=el('div',null,'grid save-grid'); for(const [label,key] of [['Mitglieder','member_count'],['Grundstücke','farmland_count'],['Fahrzeuge / Geräte','vehicle_count'],['Objekte','placeable_count']])grid.append(tile(label,fmt(f[key])));card.append(grid);
  const disclosure=el('details',null,'farm-details'); const summary=el('summary','Hofdetails'); const box=el('div'); disclosure.append(summary,box); disclosure.open=opened.has(f.farm_id);
  if(disclosure.open){const detail=details.get(f.farm_id); if(detail)detailContent(box,detail,who);else box.append(el('p','Details werden geladen oder sind nicht verfügbar.'));}
  disclosure.addEventListener('toggle',()=>{if(!disclosure.isConnected)return;if(disclosure.open){if(!opened.has(f.farm_id)){opened.add(f.farm_id);load();}}else opened.delete(f.farm_id);});
  card.append(disclosure);list.append(card);
 }
 if(!farms.length)list.append(el('p','Keine Höfe vorhanden.'));
 // Fokus bei automatischer Aktualisierung möglichst erhalten.
 const active=document.activeElement; const oldSummaries=[...$('farmList').querySelectorAll('summary')];const focusIndex=oldSummaries.indexOf(active);
 $('farmList').replaceChildren(list);if(focusIndex>=0)$('farmList').querySelectorAll('summary')[focusIndex]?.focus({preventScroll:true});
}
async function load(){
 if(busy||stopped||document.hidden)return;
 busy=true; const token=generation; controller=new AbortController();const signal=controller.signal;
 const timeout=setTimeout(()=>controller?.abort(),12000); $('refresh').disabled=true; $('farmList').setAttribute('aria-busy','true');
 try{
  const who=await identity(signal); if(!who||token!==generation||stopped)return;
  const d=await query(supabase.rpc('fs25_farms_summary'),signal);
  if(!valid(d,who))throw new Error('Invalid response');
  const details=new Map();
  if(d.data_available&&Array.isArray(d.farms)){
   const targets=d.farms.filter(f=>opened.has(f.farm_id));
   await Promise.all(targets.map(async f=>{const r=await query(supabase.rpc('fs25_farm_details',{p_farm_id:f.farm_id}),signal);if(!valid(r,who))throw new Error('Invalid details');if(r.data_available&&r.farm?.farm_id===f.farm_id)details.set(f.farm_id,r.farm);}));
  }
  if(token!==generation||stopped||signal.aborted)return;
  put('identity',who.name);status(d);put('message','');
  if(d.data_available)render(d,who,details);else {$('farmTotals').replaceChildren();$('farmList').replaceChildren();}
 }catch(e){if(token===generation&&!stopped){fail(e?.code==='42501'?'Zugriff verweigert oder Wartungsmodus aktiv':'Hofdaten konnten nicht geladen werden.');put('message','Bitte erneut aktualisieren.');}}
 finally{clearTimeout(timeout);busy=false;controller=null;$('refresh').disabled=false;$('farmList').setAttribute('aria-busy','false');if(token!==generation&&!stopped)queueMicrotask(load);}
}
$('refresh').addEventListener('click',load);
$('back').addEventListener('click',()=>{stopped=true;invalidate();location.href='home.html';});
$('logout').addEventListener('click',async()=>{stopped=true;invalidate();sessionStorage.removeItem('guest');try{const {error}=await supabase.auth.signOut();if(error)throw error;redirect();}catch{stopped=false;fail('Abmeldung fehlgeschlagen. Bitte erneut versuchen.');}});
supabase.auth.onAuthStateChange(event=>{if(['SIGNED_OUT','SIGNED_IN','USER_UPDATED'].includes(event)){invalidate();setTimeout(load,0);}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)invalidate();else load();});
window.addEventListener('pagehide',invalidate);window.addEventListener('pageshow',load);
put('farmStatus','Hofdaten werden geladen …');timer=setInterval(load,15000);load();
