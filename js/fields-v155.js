// FS25 RpFix1701 V1.5.5 — clickable field map, human-readable status.
// All data remain sourced from the authenticated read-only RPC.
import {supabase} from './config.js';
const $=id=>document.getElementById(id);
const ids=['identity','farmStatus','farmList','message','refresh','back','logout','tabMap','tabFields','tabLands','owner','search','mapMode','modeLabel','sort','sortWrap','mapPanel','mapTitle','mapFrame','fieldMap','mapLegend','mapHelp','mapStatus','selection','zoomIn','zoomOut','zoomReset'];
for(const id of ids)if(!$(id))throw Error('Fehlendes Seitenelement: '+id);
const fmt=new Intl.NumberFormat('de-AT',{maximumFractionDigits:2});
const money=new Intl.NumberFormat('de-AT',{style:'currency',currency:'EUR',maximumFractionDigits:0});
const time=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleTimeString('de-AT',{hour:'2-digit',minute:'2-digit'}):'–';
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('de-AT',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'–';
const put=(id,t)=>{$(id).textContent=t};
const el=(tag,t,cl)=>{const n=document.createElement(tag);if(t!=null)n.textContent=String(t);if(cl)n.className=cl;return n};
const svg=(tag,attrs={})=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n};
const idMap=arr=>new Map((Array.isArray(arr)?arr:[]).map(x=>[Number(x.id),x]));
const area=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?'≈ '+fmt.format(v/10000)+' ha':'–';
const FRUIT={UNKNOWN:'Nicht bestimmt',FALLOW:'Brache',WHEAT:'Weizen',BARLEY:'Gerste',OAT:'Hafer',CANOLA:'Raps',SOYBEAN:'Sojabohnen',MAIZE:'Mais',SUNFLOWER:'Sonnenblumen',POTATO:'Kartoffeln',SUGARBEET:'Zuckerrüben',GRASS:'Gras',COTTON:'Baumwolle',SORGHUM:'Hirse',RICE:'Reis',RICELONGGRAIN:'Langkornreis',ONION:'Zwiebeln',CARROT:'Karotten',PARSNIP:'Pastinaken',BEETROOT:'Rote Bete',PEA:'Erbsen',GREENBEAN:'Grüne Bohnen',SPINACH:'Spinat',RYE:'Roggen',TRITICALE:'Triticale',LUCERNE:'Luzerne',ALFALFA:'Luzerne',CLOVER:'Klee',POPLAR:'Pappeln',OILSEEDRADISH:'Ölrettich',MILLET:'Hirse',LINSEED:'Lein',MUSTARD:'Senf',BUCKWHEAT:'Buchweizen',LENTIL:'Linsen',SPELT:'Dinkel'};
const GROUND={PLOWED:'Gepflügt',CULTIVATED:'Gegrubbert',SEEDBED:'Saatbett',SOWN:'Gesät',PLANTED:'Gepflanzt',HARVEST_READY:'Erntereif',HARVEST_READY_OTHER:'Erntereif',GRASS:'Grasbestand',CUT_GRASS:'Gemäht',STUBBLE_TILLAGE:'Stoppelbearbeitung',HARVESTED:'Abgeerntet',NONE:'Nicht bestimmt',RIDGE:'Dämme',SOWN_DIRECT:'Direktsaat',SOWN_ROLLING:'Gesät',GROWING:'Im Wachstum',DEAD:'Vertrocknet'};
const COLORS=['#65a563','#bb9a43','#7095d9','#d27568','#a57bce','#57b0ae','#dca86e','#b3bc6b','#bb728c','#5e91b0','#a0aa78','#a58363'];
const FRUIT_COLORS={GRASS:'#4f9a55',WHEAT:'#d6bb61',BARLEY:'#c9a776',OAT:'#c0b889',CANOLA:'#dfcf4a',MAIZE:'#dc9b3b',SOYBEAN:'#70ad82',SUNFLOWER:'#cb9b55',SUGARBEET:'#bd7372',POTATO:'#a8855f',RICE:'#88b9b1',RYE:'#a4a659',TRITICALE:'#b5a56e',COTTON:'#bfc3cf',ONION:'#bd9478',CARROT:'#d6904d',UNKNOWN:'#56655a',FALLOW:'#706b59'};
const TINT={good:'#548b60',attention:'#d39642',unknown:'#56645a',inactive:'#56645a'};
const nameFruit=v=>FRUIT[v]??(typeof v==='string'&&v? v.toLowerCase().replace(/_/g,' ').replace(/^./,c=>c.toUpperCase()):'Nicht bestimmt');
const nameGround=v=>GROUND[v]??'Zustand nicht bestimmt';
const ownName=l=>!l?'Besitz nicht bestimmt':Number(l.farm_id)>0?(l.farm_name||'Hof '+l.farm_id):'Kein Spielerhof zugeordnet';
const ownKey=l=>!l?'unknown':Number(l.farm_id)>0?'farm-'+l.farm_id:'unassigned';
function colorKey(key){let h=0;for(const c of String(key))h=((h*31+c.charCodeAt(0))>>>0);return COLORS[h%COLORS.length]}
// Strictly below 2% is residual; exactly 2% remains significant.
const RESIDUAL_PERCENT=2;
const isResidual=n=>n<RESIDUAL_PERCENT;
const isNearlyAll=n=>n>100-RESIDUAL_PERCENT;
function percent(n){return n>0&&n<1?'unter 1 %':fmt.format(n)+' %'}
let current=null,view='map',selectedId=null,expanded=new Set(),busy=false,stopped=false,generation=0,controller=null,timer=null,deferredRender=false;
let definitions={},mapKnown=false,pfKnown=false;
let rows=[],landRows=[],modelById=new Map(),landById=new Map(),parcelCache=new Map(),parcelSignature=null,layers=new Map(),rules={},farmColors=new Map(),geometryCache=new Map(),bounds=null,box=null,geometrySignature='';
const pointers=new Map();let gesture=null;
function clear(){
 current=null;rows=[];landRows=[];modelById.clear();landById.clear();parcelCache.clear();parcelSignature=null;layers.clear();selectedId=null;bounds=null;box=null;geometrySignature='';geometryCache.clear();expanded.clear();pointers.clear();gesture=null;deferredRender=false;
 for(const id of ['fieldMap','selection','farmList','mapLegend'])$(id).replaceChildren();
 put('mapStatus','Keine Kartendaten verfügbar');$('mapFrame').hidden=true;$('mapHelp').hidden=true;
}
function invalidate(){generation++;controller?.abort();clear();put('identity','');put('farmStatus','Zugriff wird geprüft')}
function fail(message){clear();put('farmStatus',message);$('farmStatus').className='status warning'}
function redirect(){stopped=true;clearInterval(timer);invalidate();location.replace('index.html')}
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

// Affected shares are calculated from the measured field raster, not its dominant value.
// Do not treat unknown or stale data as "no work needed".
function distributionShare(rec,accepted,predicate){
 if(!rec||!Number.isInteger(rec.pixels)||rec.pixels<=0||!Array.isArray(rec.distribution)||!Number.isInteger(rec.other_pixels)||rec.other_pixels!==0)return null;
 let sum=0,affected=0;
 for(const pair of rec.distribution){
  if(!Array.isArray(pair)||pair.length!==2||!Number.isInteger(pair[0])||!Number.isInteger(pair[1])||pair[1]<0||!accepted(pair[0]))return null;
  sum+=pair[1];if(predicate(pair[0]))affected+=pair[1];
 }
 return sum===rec.pixels?100*affected/sum:null;
}
// A small unclassified remainder may be ignored only when even the worst-case
// interpretation is still below the tolerance. Never silently accept malformed
// histograms or establish a precise percentage from unknown values.
function tolerantShare(rec,accepted,predicate){
 const h=validHist(rec,65535);if(!h)return null;
 const exact=distributionShare(rec,accepted,predicate);
 if(exact!==null)return exact;
 let knownAffected=0,unclassified=h.rest;
 for(const [code,n] of h.h){if(!accepted(code))unclassified+=n;else if(predicate(code))knownAffected+=n;}
 if(isResidual(100*(knownAffected+unclassified)/h.total))return 0;
 if(isNearlyAll(100*knownAffected/h.total))return 100;
 return null;
}
function workStatus(key,id){
 const title={plow:'Pflügen',roller:'Walzen',stones:'Steine',weed:'Unkraut',lime:'Kalk',spray:'Düngung',stubble:'Mulchen'}[key];
 const layer=layers.get(key),rec=layer?.byId.get(id);
 const base={title,key,time:null,tone:'unknown',text:'Noch nicht verfügbar',share:null,need:false};
 if((key==='lime'||key==='spray')&&rules.precision_farming===true)return pfWork(key,id,base);
 if((key==='lime'||key==='spray')&&rules.precision_farming!==false)return {...base,text:'Düngesystem nicht bestimmt'};
 if(['lime','plow','stones','weed'].includes(key)){
  if(rules[key]===false)return {...base,tone:'inactive',text:'Deaktiviert'};
  if(rules[key]!==true)return {...base,text:'Spieleinstellung nicht bestimmt'};
 }
 if(!layer||!rec)return base;
 if(!layer.fresh)return {...base,time:layer.started_at,text:'Daten veraltet'};
 const common={...base,time:layer.started_at,older:layer.same_career_hash!==true};
 if(key==='spray'){
  const full=tolerantShare(rec,v=>v>=0&&v<=2,v=>v===2),none=tolerantShare(rec,v=>v>=0&&v<=2,v=>v===0);
  if(full!==null&&isNearlyAll(full))return {...common,tone:'good',text:'Voll gedüngt',share:0};
  if(none!==null&&isNearlyAll(none))return {...common,tone:'attention',text:'Nicht gedüngt',share:100,need:true};
  if(full===null||none===null)return {...common,text:'Nicht eindeutig'};
  return {...common,tone:'attention',text:isResidual(full)?'Nicht vollständig gedüngt':percent(full)+' voll gedüngt',share:100-full,need:true};
 }
 const accepted={plow:v=>v===0||v===1,roller:v=>v===0||v===1,stubble:v=>v===0||v===1,lime:v=>v>=0&&v<=3,stones:v=>v>=0&&v<=7,weed:v=>v>=0&&v<=15}[key];
 const predicate={plow:v=>v===0,roller:v=>v===1,lime:v=>v===0,stones:v=>v>0,weed:v=>v>0,stubble:v=>v===1}[key];
 if(!accepted||!predicate)return common;
 const share=tolerantShare(rec,accepted,predicate);if(share===null)return {...common,text:'Nicht eindeutig'};
 if(key==='stubble')return {...common,tone:isNearlyAll(share)?'good':'unknown',text:isResidual(share)?'Nicht gemulcht':isNearlyAll(share)?'Gemulcht':percent(share)+' gemulcht',share};
 const zero={plow:'Nicht erforderlich',roller:'Nicht erforderlich',lime:'Nicht erforderlich',stones:'Keine erkannt',weed:'Keines erkannt'}[key];
 if(isResidual(share))return {...common,tone:'good',text:zero,share};
 const prefix={plow:'Pflügen nötig',roller:'Walzen nötig',lime:'Kalken nötig',stones:'Steine erfasst',weed:'Unkraut erfasst'}[key];
 return {...common,tone:'attention',text:prefix+(isNearlyAll(share)?' (ganzes Feld)':' · '+percent(share)),share,need:key!=='weed'};
}
// Crop states from the map's foliage definitions, not fields.xml. The old XML
// only identifies the last recorded crop when no current crop is found.
const STATE={stubble:'Stoppelsturz',cultivated:'Gegrubbert',plowed:'Gepflügt',seedbed:'Saatbett',haulm:'Kraut entfernen',empty:'Kein Bestand',harvested:'Abgeerntet',ready:'Erntereif',growing:'Im Wachstum',withered:'Verdorrt / verfault',mixed:'Unterschiedliche Zustände',unknown:'Noch nicht eindeutig',prepared:'Abgeerntet / bearbeitet'};
const STATE_COLORS={stubble:'#7799aa',cultivated:'#328dcc',plowed:'#694b9b',seedbed:'#61c9d1',haulm:'#e57539',empty:'#70766c',prepared:'#815b43',harvested:'#ac90d1',ready:'#d9b346',growing:'#659951',withered:'#a04d49',mixed:'#8d7eae',unknown:'#56645a'};
// Base game fallback: publicly documented FS25 foliage states, only for unmodified
// external definitions. The exact installed build is not verified: flagged estimates.
const BASE_STATES={WHEAT:{8:'ready',9:'withered',10:'harvested'},BARLEY:{8:'ready',9:'withered',10:'harvested'},CANOLA:{9:'ready',10:'withered',11:'harvested'},MAIZE:{7:'ready',8:'withered',9:'harvested',10:'harvested'},POTATO:{6:'ready',7:'withered',8:'harvested'},SUGARBEET:{8:'ready',9:'withered',10:'harvested'},SOYBEAN:{7:'ready',8:'withered',9:'harvested'}};
const groundLabels=['Kein Feldboden','Stoppelbearbeitung','Gegrubbert','Saatbett','Gepflügt','Gewalztes Saatbett','Dämme','Gesät','Direktsaat','Gepflanzt','Dämme (gesät)','Walzspuren','Ernteboden','Ernteboden','Grasboden','Gemähter Grasboden'];
function validHist(rec,max){
 if(!rec||!Number.isInteger(rec.pixels)||rec.pixels<=0||!Number.isInteger(rec.other_pixels)||rec.other_pixels<0||!Array.isArray(rec.distribution))return null;
 const h=new Map();let total=rec.other_pixels;
 for(const a of rec.distribution){if(!Array.isArray(a)||a.length!==2||!Number.isInteger(a[0])||a[0]<0||a[0]>max||!Number.isInteger(a[1])||a[1]<=0||h.has(a[0]))return null;h.set(a[0],a[1]);total+=a[1]}
 return total===rec.pixels?{h,total,rest:rec.other_pixels}:null;
}
function groundFor(id){
 const l=layers.get('ground'),r=l?.byId.get(id);
 if(!mapKnown||!l?.fresh||l.channels!==16)return {text:'Noch nicht verfügbar',code:null};
 const h=validHist(r?.ground_types??r,r?.ground_types?15:65535);if(!h)return {text:'Noch nicht eindeutig',code:null};
 const counts=Array(16).fill(0);for(const [v,n] of h.h)counts[v&15]+=n;
 const code=counts.indexOf(Math.max(...counts)),share=100*counts[code]/h.total;
 if(share<70)return {text:'Unterschiedliche Bodenzustände',code:null,stamp:l.started_at};
 return {text:groundLabels[code]+(!isNearlyAll(share)?' · mind. '+percent(share):''),code,share,stamp:l.started_at};
}
function cropDefinition(type){
 if(!mapKnown)return null;
 if(Object.hasOwn(definitions,String(type)))return definitions[String(type)];
 // Independent comparisons from the supplied original Niederbeck savegame.
 if(type===7)return {name:'GRASS',states:{1:'growing',2:'harvested',3:'growing',4:'growing',5:'growing',6:'growing',7:'ready',8:'harvested',9:'harvested'},source:'prior_map_xml'};
 if(type===15)return {name:'SOYBEAN',states:{7:'ready'},source:'prior_savegame'};
 return null;
}
function cropFor(f,ground){
 const l=layers.get('fruits'),r=l?.byId.get(Number(f.id));
 const unknown={key:'UNKNOWN',text:'Noch nicht bestimmt',state:'unknown',stateText:'Noch nicht eindeutig',facts:[],stamp:l?.started_at,last:f.fruit&&f.fruit!=='UNKNOWN'?nameFruit(f.fruit):null};
 if(!l?.fresh||l.channels!==11||l.type_channels!==6)return {...unknown,stateText:l?'Fruchtdaten veraltet / nicht verfügbar':'Fruchtdaten fehlen'};
 const h=validHist(r,2047);if(!h)return unknown;
 const empty=100*(h.h.get(0)??0)/h.total;
 const groundStates={1:'stubble',2:'cultivated',3:'seedbed',4:'plowed',5:'seedbed',15:'harvested'};
 if(isNearlyAll(empty)){
  const state=groundStates[ground.code]??'empty';
  if(state!=='empty'&&ground.share>=70)return {...unknown,key:'FALLOW',text:'Kein Bestand',state,stateText:STATE[state]+(!isNearlyAll(ground.share)?' · '+percent(ground.share):''),facts:[],stamp:l.started_at};
  return {...unknown,key:'FALLOW',text:'Kein Bestand',state:'empty',stateText:'Kein Bestand',facts:[]};
 }
 const byType=new Map(),byState=new Map(),estimated=new Set();let unknownPixels=h.rest;
 for(const [code,n] of h.h){if(code===0)continue;const type=code&63,state=code>>6,def=cropDefinition(type);byType.set(type,(byType.get(type)??0)+n);
  let kind=def?.states?.[state];if(!kind&&def?.source==='external'){kind=BASE_STATES[def.name]?.[state];if(kind)estimated.add(kind);}
  if(!kind){unknownPixels+=n;continue;}byState.set(kind,(byState.get(kind)??0)+n);
 }
 const sorted=[...byType].sort((a,b)=>b[1]-a[1]),top=sorted[0],df=top&&cropDefinition(top[0]);
 const knownName=df&&df.source!=='nonfruit'?df.name:null;
 const crop=top&&knownName&&top[1]/h.total>=0.5?{key:knownName,text:nameFruit(knownName)}:{key:'UNKNOWN',text:sorted.length>1&&top?.[1]/h.total<0.5?'Gemischter Bestand':'Fruchtart noch nicht bestimmt'};
 const facts=[],rank=[...byState].sort((a,b)=>b[1]-a[1]);
 for(const [kind,n] of rank){const share=100*n/h.total;if(!isResidual(share)&&!isNearlyAll(share))facts.push({text:(estimated.has(kind)?'Vermutlich ':'')+STATE[kind]+' · '+percent(share),tone:kind==='withered'?'attention':kind==='ready'?'good':'unknown'});}
 if(!isResidual(empty))facts.push({text:'Ohne Bestand · '+percent(empty),tone:'unknown'});
 if(!isResidual(100*unknownPixels/h.total))facts.push({text:'Zustand noch offen · '+percent(100*unknownPixels/h.total),tone:'unknown'});
 const dead=100*(byState.get('withered')??0)/h.total,dominant=rank[0];let state='unknown',stateText='Wachstumszustand noch offen';
 if(!isResidual(dead)){state='withered';stateText=(estimated.has('withered')?'Vermutlich ':'')+(isNearlyAll(dead)?'verdorrt / verfault':'teilweise verdorben');stateText=stateText[0].toUpperCase()+stateText.slice(1)+(!isNearlyAll(dead)?' · '+percent(dead):'');}
 else if(dominant&&isNearlyAll(100*dominant[1]/h.total)){state=dominant[0];stateText=(estimated.has(state)?'Vermutlich ':'')+STATE[state];}
 else if(dominant&&dominant[1]/h.total>=.5){state=dominant[0];stateText=(estimated.has(state)?'Vermutlich ':'')+STATE[state]+' · '+percent(100*dominant[1]/h.total);}
 else if(rank.length>1){state='mixed';stateText=STATE.mixed;}
 return {...unknown,...crop,state,stateText,facts,estimated:estimated.has(state)};
}
function soilDistribution(id){
 const l=layers.get('soil'),r=l?.byId.get(id);if(!pfKnown||!l?.fresh)return null;
 const h=validHist(r,7);if(!h||h.rest!==0)return null;
 const sum=[0,0,0,0];for(const [v,n] of h.h)sum[v&3]+=n;
 return {rows:['Lehmiger Sand','Sandiger Lehm','Lehm','Schluffiger Ton'].map((name,i)=>({name,share:100*sum[i]/h.total})),stamp:l.started_at};
}
function pfMetric(layer,id,max,convert,unit){
 const l=layers.get(layer),r=l?.byId.get(id);if(!pfKnown||!l?.fresh)return null;
 const h=validHist(r,max);if(!h||h.rest!==0)return null;
 // Zero may represent unmeasured/empty areas, never present it as a laboratory value.
 let sum=0,n=0;for(const [raw,count] of h.h){if(raw===0)continue;n+=count;sum+=convert(raw)*count}
 if(!n||n/h.total<.90)return null;
 return {text:'Ø '+fmt.format(sum/n)+unit,time:l.started_at};
}
function pfWork(key,id,base){
 const metric=key==='lime'?pfMetric('ph',id,31,v=>4.5+(v-1)*.125,' pH'):pfMetric('nitrogen',id,45,v=>5*(v-1),' kg N/ha');
 const l=layers.get(key),r=l?.byId.get(id),common={...base,time:l?.fresh?l.started_at:metric?.time??null,metric:metric?.text,metricTime:metric?.time};
 // Standard counters are informative about cultivation history but not a PF optimum.
 if(!l?.fresh||!r)return {...common,text:metric?'PF-Messwert':'Noch nicht verfügbar'};
 if(key==='lime'){
  const high=tolerantShare(r,v=>v>=0&&v<=3,v=>v===3),zero=tolerantShare(r,v=>v>=0&&v<=3,v=>v===0);
  if(high!==null&&isNearlyAll(high))return {...common,tone:'good',text:'Gekalkt (Basiswert)'};
  if(high===null||zero===null)return {...common,text:'Kalkstatus nicht eindeutig'};
  return {...common,text:!isResidual(high)?percent(high)+' Kalkstufe vollständig':'PF-Kalkbedarf nicht bestimmt'};
 }
 const share=tolerantShare(r,v=>v>=0&&v<=2,v=>v>0);
 if(share===null)return {...common,text:'Düngestatus nicht eindeutig'};
 return {...common,tone:isNearlyAll(share)?'good':'unknown',text:isNearlyAll(share)?'Gedüngt (Basiswert)':!isResidual(share)?'Teilweise gedüngt · '+percent(share):'PF-Düngebedarf nicht bestimmt'};
}
function model(){
 const d=current,owners=idMap(d.lands),fields=idMap(d.map?.fields),lands=idMap(d.map?.lands);
 rules=d.rules??{};definitions=d.crop_definitions??{};mapKnown=d.map?.map_id==='FS25_Niederbeck_crossplay.MultifruitModMap'&&d.map_mod_version==='1.0.0.1';pfKnown=rules.precision_farming===true&&d.pf_version==='1.5.3.0';
 layers=new Map((d.layers??[]).map(l=>[l.layer,{...l,byId:idMap(l.fields)}]));
 rows=d.fields.map(f=>{const id=Number(f.id),g=fields.get(id),own=owners.get(Number(g?.parcel_id)),ground=groundFor(id),crop=cropFor(f,ground);
   const works=['plow','roller','stones','weed','lime','spray','stubble'].map(k=>workStatus(k,id));
   return {id,f,g,own,crop,ground,works};});
 landRows=[...new Set([...owners.keys(),...lands.keys()])].filter(id=>id>0&&id<255&&!lands.get(id)?.special).map(id=>({id,f:owners.get(id),g:lands.get(id),own:owners.get(id)}));
 landById=new Map(landRows.map(r=>[r.id,r]));
 modelById=new Map(rows.map(r=>[r.id,r]));
 const old=$('owner').value,opts=new Map();
 for(const l of d.lands)if(Number(l.farm_id)>0)opts.set(ownKey(l),ownName(l));
 const entries=[['all','Alle Höfe'],['unassigned','Nicht zugeordnet'],...[...opts].sort((a,b)=>a[1].localeCompare(b[1],'de'))];
 farmColors=new Map([...opts.keys()].sort((a,b)=>Number(a.slice(5))-Number(b.slice(5))).map((k,i)=>[k,COLORS[i]??('hsl('+Math.round((i*137.508)%360)+' 45% 51%)')]));
 const signature=JSON.stringify(entries);
 if($('owner').dataset.options!==signature){$('owner').dataset.options=signature;$('owner').replaceChildren(...entries.map(([value,label])=>{const o=el('option',label);o.value=value;return o}));$('owner').value=entries.some(([v])=>v===old)?old:'all';}
 for(const k of ['lime','spray']){const o=[...$('mapMode').options].find(x=>x.value===k);o.disabled=rules.precision_farming==null;o.textContent=rules.precision_farming===true?(k==='lime'?'Kalk (Basiswert)':'Düngung (Basiswert)'):(k==='lime'?'Kalkbedarf':'Düngung');}
 if($('mapMode').selectedOptions[0]?.disabled)$('mapMode').value='owner';
}
function matches(r,isLand=false){
 const owner=$('owner').value;if(owner!=='all'&&ownKey(r.own)!==owner)return false;
 const q=$('search').value.trim().toLowerCase();if(!q)return true;
 return [String(r.id),(isLand?'Grundstück ':'Feld ')+r.id,ownName(r.own),r.crop?.text,r.crop?.stateText,r.ground?.text,r.crop?.last].some(x=>String(x??'').toLowerCase().includes(q));
}
function condition(parent,label,text){const n=el('div',null,'condition');n.append(el('small',label),el('strong',text));parent.append(n)}
function workRow(w){const n=el('div',null,'work-row'),state=el('span',w.text,'work-state '+w.tone);if(w.metric)state.append(el('small',w.metric+(w.metricTime?' · '+time(w.metricTime):'')));if(w.time)state.append(el('small','Stand '+time(w.time)+(w.older?' · separater Spielstand':'')));n.append(el('span',w.title,'work-label'),state);return n}
function fieldCard(r,detail){
 const c=el('article',null,'field-card'),head=el('div',null,'field-head');head.append(el('h3','Feld '+r.id),el('span',area(r.g?.area_units),'field-area'));c.append(head,el('p',ownName(r.own),'owner-name'));
 const grid=el('div',null,'field-grid');condition(grid,'Frucht',r.crop.text);condition(grid,'Feldzustand',r.crop.stateText);c.append(grid);
 if(detail){
  const soil=el('p','Boden: '+r.ground.text+(r.ground.stamp?' · '+time(r.ground.stamp):''),'muted');c.append(soil);
  if(r.crop.last&&r.crop.key!==r.f.fruit)c.append(el('p','Letzte gespeicherte Frucht: '+r.crop.last,'muted'));
  if(r.crop.stamp)c.append(el('p','Fruchtstand '+time(r.crop.stamp),'muted'));
  if(r.crop.facts.length){const states=el('div',null,'summary-pills');for(const f of r.crop.facts)states.append(el('span',f.text,'pill '+f.tone));c.append(states);}
  if(r.g?.parcel_id!=null)c.append(el('p','Grundstück '+r.g.parcel_id,'muted'));
  const soilMix=soilDistribution(r.id);if(soilMix){const title=el('h4','Bodenverteilung (Precision Farming)');title.style.margin='14px 0 2px';c.append(title);const list=el('div',null,'work-list');for(const v of soilMix.rows){const n=el('div',null,'work-row');n.append(el('span',v.name),el('span',percent(v.share)));list.append(n)}c.append(list,el('p','Rasterauswertung · Stand '+time(soilMix.stamp)+' · Zuordnung noch im Spiel abgleichen','muted'));}

  const workTitle=el('h4','Feldarbeiten');workTitle.style.margin='14px 0 2px';c.append(workTitle);
  const work=el('div',null,'work-list');for(const w of r.works)work.append(workRow(w));c.append(work);
  if(rules.precision_farming===true)c.append(el('p','Precision Farming: Basiswerte zeigen Kalk-/Düngerstufen; pH und Stickstoff sind Messwerte. Ob das Ziel erreicht ist, hängt von Boden und Frucht ab.','muted'));
  c.append(el('p','Kein Bestand nach Bearbeitung beweist keine frühere Ernte. Fruchtzustände mit unbekannter Zuordnung bleiben offen; „vermutlich“ kennzeichnet Standardspiel-Schätzungen.','muted'));
  if(view==='map'){const b=el('button','Zurück zur Karte','more');b.type='button';b.addEventListener('click',()=>$('mapPanel').scrollIntoView({block:'start',behavior:'smooth'}));c.append(b);}
 }else{
  const alerts=r.works.filter(w=>w.tone==='attention'),pills=el('div',null,'summary-pills');
  for(const w of alerts.slice(0,3))pills.append(el('span',w.title,'pill attention'));
  if(alerts.length>3)pills.append(el('span','+'+(alerts.length-3),'pill'));
  if(!alerts.length)pills.append(el('span','Details zu Feldarbeiten','pill'));
  c.append(pills);const b=el('button','Feld öffnen','more');b.type='button';b.addEventListener('click',()=>{expanded.add(r.id);renderList();requestAnimationFrame(()=>document.getElementById('list-field-'+r.id)?.scrollIntoView({behavior:'smooth',block:'nearest'}))});c.append(b);
 }
 return c;
}
function landCard(r,detail=false){
 const c=el('article',null,'field-card'),head=el('div',null,'field-head');head.append(el('h3','Grundstück '+r.id),el('span',area(r.g?.area_units),'field-area'));c.append(head,el('p',ownName(r.own),'owner-name'));
 const grid=el('div',null,'field-grid');const linked=rows.filter(x=>Number(x.g?.parcel_id)===r.id);
 condition(grid,'Geschätzter Kartenpreis',Number.isFinite(r.g?.price_estimate)&&!r.g?.special?'≈ '+money.format(r.g.price_estimate):'–');
 condition(grid,'Feld',linked.length?linked.map(v=>v.id).join(', '):'Kein zugeordnetes Feld');
 condition(grid,'Feldfläche',linked.length&&linked.every(x=>Number.isFinite(x.g?.area_units))?area(linked.reduce((n,x)=>n+x.g.area_units,0)):'–');
 if(r.g?.visible===false)condition(grid,'Grundstück','Im Spiel ausgeblendet');
 c.append(grid);
 if(!detail){const b=el('button','Auf Karte anzeigen','more');b.type='button';b.addEventListener('click',()=>{$('search').value='';$('owner').value='all';$('mapMode').value='parcels';selectedId=r.id;changeView('map');showSelected(true)});c.append(b)}
 else{for(const x of linked){const b=el('button','Feld '+x.id+' öffnen','more');b.type='button';b.addEventListener('click',()=>{$('mapMode').value='owner';$('search').value='';$('search').placeholder='Feldnummer, Frucht oder Hof';selectedId=x.id;drawMap();showSelected(true)});c.append(b)}
 const b=el('button','Zurück zur Karte','more');b.type='button';b.addEventListener('click',()=>$('mapPanel').scrollIntoView({block:'start',behavior:'smooth'}));c.append(b);}
 return c;
}
function renderList(){
 const isLand=view==='lands',items=(isLand?landRows:rows).filter(r=>matches(r,isLand)).sort((a,b)=>$('sort').value==='area'?(b.g?.area_units??-1)-(a.g?.area_units??-1)||a.id-b.id:a.id-b.id);
 const frag=document.createDocumentFragment();
 for(const r of items){const isOpen=expanded.has(r.id);const c=isLand?landCard(r):fieldCard(r,isOpen);if(!isLand)c.id='list-field-'+r.id;
  if(!isLand&&isOpen){const b=el('button','Details schließen','more');b.type='button';b.addEventListener('click',()=>{expanded.delete(r.id);renderList()});c.append(b)}
  frag.append(c);}
 if(!items.length)frag.append(el('p','Keine passenden '+(isLand?'Grundstücke':'Felder')+'.','muted'));
 $('farmList').replaceChildren(frag);
}

// Original outline coordinates are X/Z. Even-odd fill preserves holes and cutouts.
function pointIn(p,pts){let hit=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const [x,y]=pts[i],[a,b]=pts[j];if((y>p[1])!==(b>p[1])&&p[0]<(a-x)*(p[1]-y)/(b-y)+x)hit=!hit}return hit}
function edgeDist(p,pts){let best=Infinity;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const [x,y]=pts[j],[u,v]=pts[i],dx=u-x,dy=v-y,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((p[0]-x)*dx+(p[1]-y)*dy)/l)):0;best=Math.min(best,Math.hypot(p[0]-x-t*dx,p[1]-y-t*dy))}return best}
function labelPoint(pts){
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const [x,y] of pts){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)}
 let best=[(x0+x1)/2,(y0+y1)/2],distance=-1;
 for(let j=0;j<12;j++)for(let i=0;i<12;i++){const p=[x0+(i+.5)*(x1-x0)/12,y0+(j+.5)*(y1-y0)/12];if(pointIn(p,pts)){const d=edgeDist(p,pts);if(d>distance){best=p;distance=d}}}
 return {x:best[0],y:best[1],size:Math.max(24,Math.min(54,distance*1.45))};
}
// Convert the checked parcel raster into exact pixel-edge rings, preserving holes
// and disconnected parts. Coordinates follow the same orientation as field links.
function parcelGeometry(r,g,landData){
 if(!r||r.format!=='grle-rle-v1'||!g||typeof r.data!=='string'||r.data.length>666668)throw Error('Missing parcel raster');
 const {width:w,height:h,orientation:o}=r;
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>4096||h>4096||w*h>16777216||!Number.isInteger(o)||o<0||o>7)throw Error('Parcel raster dimensions');
 const b=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0)),v=new DataView(b.buffer);
 if(b.length<22||String.fromCharCode(...b.subarray(0,4))!=='GRLE'||b[4]!==1||v.getUint32(5,true)!==w||v.getUint32(9,true)!==h||v.getUint32(13,true)!==1||v.getUint32(17,true)!==b.length-21)throw Error('Parcel header');
 const pixels=new Uint8Array(w*h),counts=new Uint32Array(256);let p=21,n=0;
 while(p<b.length){const value=b[p++];let len=1;if(p<b.length&&b[p]===value){p++;len=2;let extra;do{if(p>=b.length)throw Error('Incomplete run');extra=b[p++];len+=extra;}while(extra===255);}
  if(n+len>pixels.length)throw Error('Parcel overflow');pixels.fill(value,n,n+len);counts[value]+=len;n+=len;}
 if(n!==pixels.length)throw Error('Parcel pixel sum');
 const ids=new Map((landData??[]).map(l=>[Number(l.id),l]));
 for(let i=0;i<256;i++)if(counts[i]&&!ids.has(i)&&i!==0&&i!==255)throw Error('Unknown parcel');
 for(const [id,l] of ids){if(id<=0||id>=255||l.special)continue;const a=counts[id]*g.width*g.height/(w*h);if(!counts[id]||!Number.isFinite(l.area_units)||Math.abs(a-l.area_units)>Math.max(.001,a*1e-8))throw Error('Parcel area mismatch');}
 const stride=w+1,delta=[1,stride,-1,-stride],graphs=new Map(),best=new Map();let edgeCount=0;
 const regular=id=>id>0&&id<255&&ids.has(id)&&!ids.get(id).special;
 function add(id,key,dir){let m=graphs.get(id);if(!m){m=new Map();graphs.set(id,m)}m.set(key,(m.get(key)??0)|(1<<dir));if(++edgeCount>600000)throw Error('Parcel boundary limit');}
 for(let y=0;y<h;y++){
  let runStart=0;
  for(let x=0;x<w;x++){
   const k=y*w+x,id=pixels[k],key=y*stride+x;
   if(regular(id)){
    if(y===0||pixels[k-w]!==id)add(id,key,0);
    if(x===w-1||pixels[k+1]!==id)add(id,key+1,1);
    if(y===h-1||pixels[k+w]!==id)add(id,key+stride+1,2);
    if(x===0||pixels[k-1]!==id)add(id,key+stride,3);
   }
   if(x===w-1||pixels[k+1]!==id){
    const len=x+1-runStart;if(regular(id)){
     const mx=Math.floor(runStart+len/2);let up=0,down=0,cap=Math.min(64,Math.floor(len/2));
     while(up<cap&&y-up-1>=0&&pixels[(y-up-1)*w+mx]===id)up++;
     while(down<cap&&y+down+1<h&&pixels[(y+down+1)*w+mx]===id)down++;
     const score=Math.min(len/2,up+.5,down+.5);
     const old=best.get(id);if(!old||score>old.score||score===old.score&&len>old.len)best.set(id,{x:runStart+len/2,y:y+.5,len,score});
    }
    runStart=x+1;
   }
  }
 }
 const world=(x,y)=>{let a=x/w,b=y/h;if(o&1)a=1-a;if(o&2)b=1-b;if(o&4)[a,b]=[b,a];return [(a-.5)*g.width,(b-.5)*g.height]};
 const vertex=k=>world(k%stride,Math.floor(k/stride)).map(v=>Math.round(v*10000)/10000);
 const out=new Map();let traversed=0;
 for(const [id,edges] of graphs){
  const paths=[];let area2=0;
  while(edges.size){
   const start=edges.keys().next().value;let k=start,dir=[0,1,2,3].find(d=>edges.get(k)&(1<<d)),prev=-1;const pts=[];
   do{
    const mask=edges.get(k);if(!mask||!(mask&(1<<dir)))throw Error('Unclosed parcel boundary');
    if(dir!==prev)pts.push(k);
    const remain=mask&~(1<<dir);if(remain)edges.set(k,remain);else edges.delete(k);
    const next=k+delta[dir];area2+=(k%stride)*Math.floor(next/stride)-(next%stride)*Math.floor(k/stride);
    k=next;prev=dir;if(++traversed>edgeCount)throw Error('Parcel loop limit');
    if(k===start)break;
    const maskNext=edges.get(k)??0;dir=[(prev+1)%4,prev,(prev+3)%4,(prev+2)%4].find(d=>maskNext&(1<<d));
    if(dir===undefined)throw Error('Open parcel boundary');
   }while(k!==start);
   if(pts.length<4)throw Error('Degenerate parcel ring');
   paths.push('M '+pts.map(k=>vertex(k).join(' ')).join(' L ')+' Z');
  }
  if(area2!==2*counts[id])throw Error('Parcel outline area mismatch');
  const label=best.get(id),[x,y]=world(label.x,label.y);
  out.set(id,{d:paths.join(' '),label:{x,y,size:Math.max(20,Math.min(46,label.score*g.width/w*.85))}});
 }
 if(traversed!==edgeCount||out.size!==[...ids].filter(([id,l])=>id>0&&id<255&&!l.special).length)throw Error('Incomplete parcel outlines');
 return out;
}

function loadGeometry(){
 const g=current.geometry;
 if(!g||!Number.isFinite(g.width)||!Number.isFinite(g.height)||g.width<=0||g.height<=0||g.width>16384||g.height>16384||!Array.isArray(g.outlines))return false;
 const signature=JSON.stringify(g);
 if(signature!==geometrySignature){
  geometrySignature=signature;geometryCache=new Map();bounds={x:-g.width/2,y:-g.height/2,w:g.width,h:g.height};box={...bounds};
  for(const r of g.outlines){const id=Number(r.id);if(!Number.isInteger(id)||!Array.isArray(r.points)||r.points.length<3||r.points.length>10000)continue;
   const pts=r.points.map(p=>Array.isArray(p)&&p.length>=3?[p[0],p[2]]:[NaN,NaN]);
   if(pts.some(([x,y])=>!Number.isFinite(x)||!Number.isFinite(y)))continue;
   const d='M '+pts.map(([x,y])=>x+' '+y).join(' L ')+' Z';geometryCache.set(id,{d,label:labelPoint(pts)});
  }
 }
 return geometryCache.size>0;
}
function applyBox(){if(box)$('fieldMap').setAttribute('viewBox',[box.x,box.y,box.w,box.h].join(' '))}
function clampBox(){
 if(!box||!bounds)return;
 box.x=Math.max(bounds.x,Math.min(bounds.x+bounds.w-box.w,box.x));
 box.y=Math.max(bounds.y,Math.min(bounds.y+bounds.h-box.h,box.y));applyBox();
}
function clientToMap(x,y){const r=$('fieldMap').getBoundingClientRect(),s=Math.max(box.w/r.width,box.h/r.height);return {x:box.x+(x-r.left-r.width/2)*s+box.w/2,y:box.y+(y-r.top-r.height/2)*s+box.h/2,s}}
function zoom(factor,clientX,clientY){
 if(!box||!bounds)return;
 const r=$('fieldMap').getBoundingClientRect();const anchor=clientToMap(clientX??r.left+r.width/2,clientY??r.top+r.height/2);
 const w=Math.min(bounds.w,Math.max(bounds.w/8,box.w/factor)),ratio=w/box.w;
 box={x:anchor.x+(box.x-anchor.x)*ratio,y:anchor.y+(box.y-anchor.y)*ratio,w,h:box.h*ratio};clampBox();
}
function cardColor(r,mode){
 if(!r)return {key:'unknown',name:'Keine Daten',color:TINT.unknown};
 if(mode==='owner'||mode==='parcels'){
  const k=ownKey(r.own),n=ownName(r.own);
  return {key:k,name:n,color:k==='unassigned'||k==='unknown'?'#526257':(farmColors.get(k)??colorKey(k))};
 }
 if(mode==='state'){const k=r.crop.state;return {key:k+(r.crop.estimated?'-estimated':''),name:(r.crop.estimated?'Vermutlich ':'')+(STATE[k]??STATE.unknown),color:STATE_COLORS[k]??STATE_COLORS.unknown}}
 if(mode==='fruit'){const k=r.crop.key;return {key:k,name:r.crop.text,color:FRUIT_COLORS[k]??colorKey(k)}}
 const w=r.works.find(x=>x.key===mode),k=w?.tone??'unknown';let name;
 if(rules.precision_farming===true&&(mode==='lime'||mode==='spray'))return {key:k,name:k==='good'?(mode==='lime'?'Gekalkt (Basiswert)':'Gedüngt (Basiswert)'):'PF-Ziel nicht bestimmt',color:TINT[k]??TINT.unknown};
 if(k==='attention')name=mode==='weed'?'Unkraut erfasst':mode==='stones'?'Steine erfasst':mode==='spray'?'Nicht vollständig gedüngt':'Bedarf vorhanden';
 else if(k==='good')name=mode==='weed'||mode==='stones'?'Nichts erkannt':mode==='spray'?'Voll gedüngt':'Nicht erforderlich';
 else name=k==='inactive'?'Deaktiviert / nicht anwendbar':'Keine aktuellen Daten';
 return {key:k,name,color:TINT[k]??TINT.unknown};
}
function showSelected(scroll=false){
 const holder=$('selection'),landMode=$('mapMode').value==='parcels',r=(landMode?landById:modelById).get(selectedId);holder.replaceChildren();if(view!=='map')return;
 if(!r){holder.append(el('p',landMode?'Tippe auf ein Grundstück, um Fläche, Eigentümer und Preis zu sehen.':'Tippe auf ein Feld, um Fläche, Frucht und Feldarbeiten zu sehen.','selected-note'));return}
 holder.append(landMode?landCard(r,true):fieldCard(r,true));if(scroll)requestAnimationFrame(()=>holder.scrollIntoView({behavior:'smooth',block:'nearest'}));
}
function selectField(id){const landMode=$('mapMode').value==='parcels',models=landMode?landById:modelById;if(!models.has(id)||!matches(models.get(id),landMode))return;selectedId=id;for(const p of $('fieldMap').querySelectorAll('[data-field]')){const on=Number(p.dataset.field)===id;p.classList.toggle('is-selected',on);p.setAttribute('aria-pressed',String(on))}showSelected(true)}
function drawMap(){
 const target=$('fieldMap');if(!loadGeometry()){
  target.replaceChildren();$('mapFrame').hidden=true;$('mapHelp').hidden=true;put('mapStatus','Karte noch nicht verfügbar. Verwende die Ansicht „Felder“.');$('mapLegend').replaceChildren();showSelected();return
 }
 $('mapFrame').hidden=false;$('mapHelp').hidden=false;applyBox();
 const mode=$('mapMode').value,landMode=mode==='parcels',models=landMode?landById:modelById,legend=new Map(),shapes=svg('g'),labels=svg('g',{'aria-hidden':'true'}),chosen=models.get(selectedId);
 if(chosen&&!matches(chosen,landMode))selectedId=null;
 if(landMode){
  const r=current.parcel_raster,key=r&&[r.data,r.width,r.height,r.orientation,current.geometry.width,current.geometry.height,JSON.stringify(current.map?.lands)].join('|');
  if(key!==parcelSignature){parcelSignature=key;parcelCache=new Map();try{parcelCache=parcelGeometry(r,current.geometry,current.map?.lands);}catch(e){console.warn('Grundstücksgrenzen nicht verfügbar:',e.message);}}
  if(!parcelCache.size){target.replaceChildren();$('mapFrame').hidden=true;$('mapHelp').hidden=true;put('mapStatus','Grundstücksgrenzen fehlen noch. Bitte statische Karte synchronisieren.');$('mapLegend').replaceChildren();showSelected();return}
 }
 const activeGeometry=landMode?parcelCache:geometryCache;
 let count=0;
 for(const [id,g] of activeGeometry){
  const row=models.get(id),visible=!!row&&matches(row,landMode);if(visible)count++;
  const color=cardColor(row,mode),isSelected=id===selectedId;
  if(visible)legend.set(color.key,color);
  const p=svg('path',{d:g.d,fill:color.color,'fill-rule':'evenodd',opacity:visible?1:.17,class:'field-shape'+(isSelected?' is-selected':''),'data-field':id,tabindex:visible?0:-1,role:'button','aria-label':(landMode?'Grundstück ':'Feld ')+id+(row?' · '+(landMode?'':row.crop.text+' · ')+ownName(row.own):''),'aria-pressed':String(isSelected)});
  if(!visible){p.setAttribute('aria-disabled','true');p.style.pointerEvents='none'}
  if(isSelected)shapes.append(p);else shapes.insertBefore(p,shapes.firstChild);
  if(visible){const t=svg('text',{x:g.label.x,y:g.label.y,'font-size':g.label.size,class:'map-num'});t.textContent=String(id);labels.append(t)}
 }
 const bg=svg('rect',{x:bounds.x,y:bounds.y,width:bounds.w,height:bounds.h,fill:'#19261e'});
 target.replaceChildren(bg,shapes,labels);
 $('mapLegend').replaceChildren(...[...legend.values()].sort((a,b)=>a.name.localeCompare(b.name,'de')).map(v=>{const n=el('span'),s=el('i',null,'swatch');s.style.background=v.color;n.append(s,document.createTextNode(v.name));return n}));
 put('mapStatus',count+' von '+activeGeometry.size+(landMode?' Grundstücken':' Feldern')+' sichtbar');
 if(mode==='state'){const a=layers.get('fruits'),b=layers.get('ground');put('mapStatus',count+' Felder · Frucht '+(a?.fresh?time(a.started_at):'nicht aktuell')+' · Boden '+(b?.fresh?time(b.started_at):'nicht aktuell'))}
 else if(!['owner','fruit','parcels'].includes(mode)){const l=layers.get(mode);put('mapStatus',count+' Felder · '+(l?.fresh?'Stand '+date(l.started_at):'Keine aktuellen Arbeitsdaten'))}
 showSelected();
}
function render(){
 if(!current)return;model();
 $('mapPanel').hidden=view!=='map';$('selection').hidden=view!=='map';$('farmList').hidden=view==='map';$('sortWrap').hidden=view==='map';$('modeLabel').hidden=view!=='map';$('mapMode').hidden=view!=='map';
 if(view==='map')drawMap();else renderList();
}
function changeView(next){view=next;for(const [id,k] of [['tabMap','map'],['tabFields','fields'],['tabLands','lands']])$(id).setAttribute('aria-pressed',String(k===view));$('search').placeholder=(view==='lands'||view==='map'&&$('mapMode').value==='parcels')?'Grundstück oder Hof':'Feldnummer, Frucht oder Hof';render()}
for(const [id,k] of [['tabMap','map'],['tabFields','fields'],['tabLands','lands']])$(id).addEventListener('click',()=>changeView(k));
for(const id of ['owner','sort'])$(id).addEventListener('change',render);
$('mapMode').addEventListener('change',()=>{selectedId=null;$('search').placeholder=$('mapMode').value==='parcels'?'Grundstück oder Hof':'Feldnummer, Frucht oder Hof';render()});
$('search').addEventListener('input',render);
$('zoomIn').addEventListener('click',()=>zoom(1.5));$('zoomOut').addEventListener('click',()=>zoom(1/1.5));$('zoomReset').addEventListener('click',()=>{if(bounds){box={...bounds};applyBox()}});
const fieldMap=$('fieldMap');
fieldMap.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.dataset.field){e.preventDefault();selectField(Number(e.target.dataset.field))}});
fieldMap.addEventListener('wheel',e=>{if(!box)return;e.preventDefault();zoom(e.deltaY<0?1.2:1/1.2,e.clientX,e.clientY)},{passive:false});
const pair=()=>[...pointers.values()];
const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
fieldMap.addEventListener('pointerdown',e=>{
 if(!box||e.button!==0)return;
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pointers.size===1)gesture={x:e.clientX,y:e.clientY,field:Number(e.target.dataset.field),moved:false};
 else if(gesture)gesture.moved=true;
 try{fieldMap.setPointerCapture(e.pointerId)}catch{}
});
fieldMap.addEventListener('pointermove',e=>{
 if(!pointers.has(e.pointerId)||!box)return;const before=pair(),old=pointers.get(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const after=pair();
 if(after.length===1){const move=Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y);if(move>5)gesture.moved=true;if(gesture.moved){const {s}=clientToMap(e.clientX,e.clientY);box.x-=(e.clientX-old.x)*s;box.y-=(e.clientY-old.y)*s;clampBox()}}
 else if(after.length===2){gesture.moved=true;const m1=midpoint(...before),m2=midpoint(...after),oldDist=distance(...before),newDist=distance(...after);if(oldDist>0&&newDist>0){zoom(newDist/oldDist,m1.x,m1.y);const {s}=clientToMap(m2.x,m2.y);box.x-=(m2.x-m1.x)*s;box.y-=(m2.y-m1.y)*s;clampBox()}}
});
function endPointer(e,cancel=false){
 if(!pointers.has(e.pointerId))return;const tap=!cancel&&pointers.size===1&&gesture&&!gesture.moved;const id=gesture?.field;pointers.delete(e.pointerId);
 if(!pointers.size){gesture=null;if(deferredRender){deferredRender=false;render()}if(tap&&Number.isInteger(id))selectField(id)}
}
fieldMap.addEventListener('pointerup',e=>endPointer(e));fieldMap.addEventListener('pointercancel',e=>endPointer(e,true));fieldMap.addEventListener('lostpointercapture',e=>endPointer(e,true));
async function load(){
 if(busy||stopped||document.hidden)return;
 busy=true; const token=generation; controller=new AbortController();const signal=controller.signal;
 const timeout=setTimeout(()=>controller?.abort(),12000); $('refresh').disabled=true; $('farmList').setAttribute('aria-busy','true');
 try{
  const who=await identity(signal); if(!who||token!==generation||stopped)return;
  const d=await query(supabase.rpc('fs25_fields_overview_v155'),signal);
  if(!d||d.version!=='1.5.5'||d.viewer_role!==who.role||!Array.isArray(d.fields)||!Array.isArray(d.lands))throw new Error('Invalid response');
  if(token!==generation||stopped||signal.aborted)return;
  put('identity',who.name);put('message','');
  put('farmStatus',!d.data_available?'Keine vollständigen Felddaten':(d.data_fresh?'Spielstand geprüft: ':'Spielstand möglicherweise veraltet · ')+date(d.last_success_at));
  $('farmStatus').className='status'+(d.data_fresh?'':' warning');
  current=d.data_available?d:null; if(current){if(!pointers.size)render();else deferredRender=true;}else clear();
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
