// FS25 RpFix1701 | Felderübersicht V1.5.1
// HTML-Vertrag: identity, farmStatus, farmAge, farmTotals, farmList,
// message, refresh, back, logout. Script als type="module" laden.
import { supabase } from './config.js';
const $ = id => document.getElementById(id);
const ids = ['identity','farmStatus','farmAge','farmTotals','farmList','message','refresh','back','logout','kind','search','owner','sort','mapStatus'];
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
function clear() { current=null; $('farmTotals').replaceChildren(); $('farmList').replaceChildren(); put('farmAge','');put('mapStatus','Keine Kartendaten verfügbar'); }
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
const FRUIT={UNKNOWN:'Unbekannt',FALLOW:'Brache',WHEAT:'Weizen',BARLEY:'Gerste',OAT:'Hafer',CANOLA:'Raps',SOYBEAN:'Sojabohnen',MAIZE:'Mais',SUNFLOWER:'Sonnenblumen',POTATO:'Kartoffeln',SUGARBEET:'Zuckerrüben',GRASS:'Gras',COTTON:'Baumwolle',SORGHUM:'Hirse',RICE:'Reis',RICELONGGRAIN:'Langkornreis',ONION:'Zwiebeln',CARROT:'Karotten',PARSNIP:'Pastinaken',BEETROOT:'Rote Bete',PEA:'Erbsen',GREENBEAN:'Grüne Bohnen',SPINACH:'Spinat',RYE:'Roggen',TRITICALE:'Triticale',LUCERNE:'Luzerne',ALFALFA:'Luzerne',CLOVER:'Klee',POPLAR:'Pappeln',OILSEEDRADISH:'Ölrettich'};
const GROUND={PLOWED:'Gepflügt',CULTIVATED:'Gegrubbert',SEEDBED:'Saatbett',SOWN:'Gesät',PLANTED:'Gepflanzt',HARVEST_READY:'Erntereif (XML)',HARVEST_READY_OTHER:'Erntereif (XML)',GRASS:'Gras',CUT_GRASS:'Gemäht',STUBBLE_TILLAGE:'Stoppelbearbeitung',HARVESTED:'Abgeerntet',NONE:'Kein Wert'};
const LAYERS={fruits:'Frucht & Wachstum',ground:'Bodenzustand',groundFoliage:'Bodenbedeckung',stones:'Steine',weed:'Unkraut',lime:'Kalk',plow:'Pflügen',roller:'Walzen',spray:'Düngung',stubble:'Mulchen',fieldType:'Feldtyp',ph:'pH (Rohstufe)',nitrogen:'Stickstoff (Rohstufe)',soil:'Bodenart (Rohstufe)'};
const fruit=v=>FRUIT[v]??v??'Nicht verfügbar';
const ground=v=>GROUND[v]??v??'Nicht verfügbar';
const ha=v=>typeof v==='number'&&Number.isFinite(v)?'≈ '+fmt(v/10000)+' ha':'–';
const ownerName=l=>!l?'Nicht verfügbar':l.farm_name??(l.farm_id>0?'Hof-ID '+l.farm_id:'Kein Spielerhof zugeordnet');
const pct=(n,total)=>total>0?100*n/total:0;
const percent=(n,total)=>fmt(pct(n,total))+' %';
function cell(parent,label,value){const n=el('div',null,'field-cell');n.append(el('small',label),el('strong',value));parent.append(n);}
function mapById(list){return new Map((list??[]).map(f=>[f.id,f]));}
function candidateLabels(d,layer){
 const out=new Map();if(!layer?.same_career_hash||!layer.fresh||!d.data_fresh)return out;
 const rows=mapById(d.fields), groups=new Map();
 for(const x of layer.fields??[]){
  const best=x.crop_types?.distribution?.[0],name=rows.get(x.id)?.fruit;
  if(!best||!name||name==='UNKNOWN'||best[0]===0||pct(best[1],x.pixels)<90)continue;
  const g=groups.get(best[0])??[];g.push(name);groups.set(best[0],g);
 }
 for(const [code,names] of groups)if(names.length>=2&&new Set(names).size===1)out.set(code,names[0]);
 return out;
}
function rasterRow(parent,key,layer,rec,labels){
 const n=el('div',null,'raster-row');n.append(el('strong',LAYERS[key]));
 if(!layer||!rec){n.append(el('p','Noch nicht synchronisiert','field-meta'));parent.append(n);return;}
 const stale=!layer.fresh; const best=rec.distribution?.[0];
 n.append(el('p',(stale?'Veraltet · ':'')+date(layer.started_at)+' · '+(layer.same_career_hash?'Savegame stimmt mit XML überein':'Separater Savegame-Stand'),stale?'raster-warning':'field-meta'));
 if(best){
  const b=el('div',null,'raster-bar');const inner=el('span');inner.style.width=Math.max(0,Math.min(100,pct(best[1],rec.pixels)))+'%';b.append(inner);
  n.append(el('p','Häufigster Rastercode: '+best[0]+' · '+percent(best[1],rec.pixels)),b);
 }
 if(key==='fruits'&&rec.crop_types){
  n.append(el('p','Fruchttyp-Codes: '+rec.crop_types.distribution.map(([code,count])=>code+(labels.has(code)?' ('+fruit(labels.get(code))+'; Kandidat)':'')+': '+percent(count,rec.pixels)).join(' · ')));
  n.append(el('p','Wachstum (Bitgruppen): '+rec.distribution.slice(0,5).map(([v,c])=>'Typ '+(v&63)+' / Stufe '+(v>>6)+': '+percent(c,rec.pixels)).join(' · ')));
 }else{
  n.append(el('p','Rasterverteilung: '+rec.distribution.slice(0,6).map(([code,count])=>'Code '+code+': '+percent(count,rec.pixels)).join(' · ')));
 }
 if(rec.other_pixels||rec.distribution.length>6)n.append(el('p','Weitere Werte vorhanden · '+fmt(rec.distinct)+' verschiedene Codes','field-meta'));
 n.append(el('p','Erfasste Rasterpunkte: '+fmt(rec.pixels),'field-meta'));parent.append(n);
}
function render(){
 const d=current;if(!d)return;
 const isLand=$('kind').value==='lands', staticFields=mapById(d.map?.fields),staticLands=mapById(d.map?.lands);
 const owners=mapById(d.lands), layerMap=new Map((d.layers??[]).map(l=>[l.layer,{...l,byField:mapById(l.fields)}]));
 const fruitLayer=layerMap.get('fruits'),labels=candidateLabels(d,fruitLayer);
 const oldOwner=$('owner').value;const choices=new Map();
 for(const l of d.lands)if(l.farm_id>0)choices.set(String(l.farm_id),ownerName(l));
 const opts=[['all','Alle Höfe'],['unassigned','Kein Spielerhof zugeordnet'],...[...choices].sort((a,b)=>a[1].localeCompare(b[1],'de'))];
 $('owner').replaceChildren(...opts.map(([v,t])=>{const o=el('option',t);o.value=v;return o;}));
 if(opts.some(([v])=>v===oldOwner))$('owner').value=oldOwner;
 const selectedOwner=$('owner').value,q=$('search').value.trim().toLowerCase();
 const rows=(isLand?d.lands:d.fields).map(f=>{
  const g=(isLand?staticLands:staticFields).get(f.id);
  const own=isLand?f:owners.get(g?.parcel_id);
  return {f,g,own};
 }).filter(({f,own})=>{
  if(selectedOwner!=='all'&&(selectedOwner==='unassigned'?(!own||own.farm_id>0):String(own?.farm_id)!==selectedOwner))return false;
  return !q||[f.id,isLand?'Grundstück '+f.id:'Feld '+f.id,ownerName(own),fruit(f.fruit),ground(f.ground)].some(x=>String(x).toLowerCase().includes(q));
 });
 rows.sort((a,b)=>$('sort').value==='area'?((b.g?.area_units??-1)-(a.g?.area_units??-1)||a.f.id-b.f.id):a.f.id-b.f.id);
 const freshLayers=[...layerMap.values()].filter(l=>l.fresh).length;
 $('farmTotals').replaceChildren(tile('Felder',fmt(d.fields.length)),tile('Grundstücke',fmt(d.lands.length)),tile('Raster aktuell',freshLayers+' / '+Object.keys(LAYERS).length),tile('Treffer',fmt(rows.length)));
 put('mapStatus',d.map_available?'Kartenimport: '+date(d.map.imported_at)+' · Feldgrenzen statisch':'Kartenimport ausstehend – XML-Übersicht bleibt verfügbar');
 const frag=document.createDocumentFragment();
 for(const {f,g,own} of rows){
  const key=(isLand?'land-':'field-')+f.id,c=el('section',null,'card field-card'),head=el('div',null,'field-head');
  head.append(el('h3',(isLand?'Grundstück ':'Feld ')+f.id),el('span',ha(g?.area_units),'field-area'));c.append(head);
  c.append(el('p',ownerName(own),'field-meta'));
  const grid=el('div',null,'field-grid');
  if(isLand){
   cell(grid,'Grundstücksfläche',ha(g?.area_units));
   cell(grid,'Theoretischer Kartenpreis',g?.price_estimate!=null&&!g.special?'≈ '+fmt(g.price_estimate,currency):'–');
   const related=d.map?.fields?.filter(x=>x.parcel_id===f.id).map(x=>x.id)??[];
   cell(grid,'Zugeordnete Felder',related.length?related.join(', '):'–');
   if(f.id===255||g?.special)cell(grid,'Hinweis','Sondergrundstück');
   c.append(grid);
  }else{
   cell(grid,'Frucht · XML',fruit(f.fruit));
   cell(grid,'Wachstum · XML',fmt(f.growth));
   cell(grid,'Boden · XML',ground(f.ground));
   cell(grid,'Grundstück · Kandidat',g?.parcel_id!=null?String(g.parcel_id):'–');
   const rec=fruitLayer?.byField.get(f.id);const top=rec?.crop_types?.distribution?.[0];
   if(top)cell(grid,'Raster · häufigster Fruchttyp',(labels.has(top[0])?fruit(labels.get(top[0]))+' (Kandidat)':'Code '+top[0])+' · '+percent(top[1],rec.pixels)+(fruitLayer.fresh?'':' · veraltet'));
   cell(grid,'Rasterdaten',[...layerMap.values()].filter(l=>l.fresh&&l.byField.has(f.id)).length+' / '+Object.keys(LAYERS).length+' aktuell');
   c.append(grid);
   const detail=el('details');detail.open=opened.has(key);detail.append(el('summary','Rasterdetails anzeigen'));
   let filled=false;const fill=()=>{if(filled)return;filled=true;for(const k of Object.keys(LAYERS)){const l=layerMap.get(k);rasterRow(detail,k,l,l?.byField.get(f.id),labels);}};
   if(detail.open)fill();detail.addEventListener('toggle',()=>{if(detail.open){opened.add(key);fill();}else opened.delete(key);});
   c.append(detail);
  }
  frag.append(c);
 }
 if(!frag.childNodes.length)frag.append(el('p','Keine Treffer.'));
 $('farmList').replaceChildren(frag);
}
for(const id of ['kind','owner','sort'])$(id).addEventListener('change',render);
$('search').addEventListener('input',render);
async function load(){
 if(busy||stopped||document.hidden)return;
 busy=true; const token=generation; controller=new AbortController();const signal=controller.signal;
 const timeout=setTimeout(()=>controller?.abort(),12000); $('refresh').disabled=true; $('farmList').setAttribute('aria-busy','true');
 try{
  const who=await identity(signal); if(!who||token!==generation||stopped)return;
  const d=await query(supabase.rpc('fs25_fields_overview_v151'),signal);
  if(!d||d.version!=='1.5.1'||d.viewer_role!==who.role||!Array.isArray(d.fields)||!Array.isArray(d.lands))throw new Error('Invalid response');
  if(token!==generation||stopped||signal.aborted)return;
  put('identity',who.name);put('message','');
  put('farmStatus',!d.data_available?'Keine vollständigen Daten':d.data_fresh?'Savegame-XML aktuell':'XML-Daten möglicherweise veraltet');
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
