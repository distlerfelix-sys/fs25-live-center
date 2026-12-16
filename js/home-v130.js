
import { supabase } from './config.js';

const $ = id => document.getElementById(id);

const put = (id, text) => {
    $(id).textContent = text;
};

let busy = false;
let adminAction = false;
let snapshot = null;
let readFailed = false;

function clearLive() {
    clearSave();
    snapshot = null;
    for (const id of ['time','date','status','sync','count','map','players','scale','age','xmlState','saveState']) put(id, '—');
    $('capacity').value = 0;
    $('jump').hidden = true;
}

function updateAge() {
    if (!snapshot) return;
    const d = snapshot;
    const stamp = Date.parse(d.last_xml_sync);
    const age = Number.isFinite(stamp) ? Math.max(0, Math.floor((Date.now()-stamp)/1000)) : null;
    const stale = age === null || age >= 120;
    put('age', age === null ? 'Keine XML-Daten' : 'Datenalter: '+age+' Sek.');
    let label = 'Status unbekannt', tone = 'warning';
    if (readFailed) label = 'App-Verbindung gestört';
    else if (d.connection_status === 'unreachable') { label = 'XML nicht erreichbar'; tone = 'bad'; }
    else if (d.connection_status === 'connection_error') label = 'XML-Verbindungsstörung';
    else if (stale) label = 'Serverdaten veraltet';
    else if (d.connection_status === 'online' && d.is_online === true) { label = 'Server erreichbar'; tone = 'good'; }
    put('connection', label);
    $('connection').className = 'connection '+tone;
    put('xmlState', 'Live-XML: '+label);
    $('age').className = stale || readFailed ? 'warning' : 'muted';
    put('status', stale || readFailed || d.connection_status !== 'online' ? 'Zeitstatus unbekannt' : d.is_paused === true ? 'Spielzeit pausiert' : d.is_paused === false ? 'Spielzeit läuft' : 'Zeitstatus wird ermittelt');
    $('status').style.color = !stale && !readFailed && d.connection_status === 'online' && d.is_paused === false ? '#00ff22' : '#ffaa33';
    put('scale', !stale && !readFailed && d.connection_status === 'online' && d.estimated_time_scale != null ? Number(d.estimated_time_scale).toLocaleString('de-AT')+'x' : '—');
    $('jump').hidden = stale || readFailed || !d.time_skip_detected;
}

// =========================================
// DASHBOARD LADEN
// =========================================

async function load() {

    if (busy || adminAction) return;

    busy = true;

    try {

        // =================================
        // BENUTZERSITZUNG PRÜFEN
        // =================================

        const {
            data: { session },
            error
        } = await supabase.auth.getSession();

        if (error) throw error;

        // =================================
        // APP-EINSTELLUNGEN LADEN
        // =================================

        const settings = await supabase
            .from('app_settings')
            .select('*')
            .eq('id', 1)
            .single();

        if (settings.error) {
            throw settings.error;
        }

        let admin = false;

        $('admin').hidden = true;
        $('users').replaceChildren();

        // =================================
        // BENUTZER ODER GAST PRÜFEN
        // =================================

        if (session) {

            const p = await supabase
                .from('profiles')
                .select('*')
                .eq('id', session.user.id)
                .single();

            if (p.error || !p.data.approved) {

                await supabase.auth.signOut();

                location.replace('index.html');
                return;
            }

            admin = p.data.role === 'admin';

            put(
                'identity',
                p.data.username + ' · ' +
                (admin ? 'Admin' : 'Spieler')
            );

        } else {

            if (
                sessionStorage.getItem('guest') !== '1'
                || !settings.data.guest_enabled
            ) {
                location.replace('index.html');
                return;
            }

            put('identity', 'Gast');
        }

        // =================================
        // WARTUNGSMODUS
        // =================================

        if (
            settings.data.maintenance_mode
            && !admin
        ) {

            clearLive();
            put('connection', 'Wartungsmodus');
            put('time', '—');
            put('date', 'Wartungsmodus');
            put('status', '—');
            put('sync', '');
            put('count', '—');
            put('map', '—');
            put('players', '—');

            put(
                'message',
                'Wartungsmodus aktiv.'
            );

            return;
        }

        // =================================
        // SERVERSTATUS LADEN
        // =================================

        const s = await supabase
            .from('server_status')
            .select('*')
            .eq('id', 1)
            .single();

        if (s.error) throw s.error;

        const d = s.data;
        snapshot = d;
        readFailed = false;
        $('capacity').max = Math.max(1, Number(d.max_players) || 1);
        $('capacity').value = Number(d.players_online) || 0;
        put('saveState', d.last_savegame_sync ? 'Savegame: '+new Date(d.last_savegame_sync).toLocaleString('de-AT') : 'Savegame: noch nicht angebunden');

        // =================================
        // AKTUELLE SPIELZEIT
        // =================================

        put(
            'time',
            d.game_time?.slice(0, 5) ?? '—'
        );

        put('date', 'Spielkalender wird geladen');

        // =================================
        // SERVER ONLINE / OFFLINE / PAUSIERT
        // =================================

        updateAge();

        // =================================
        // LETZTE AKTUALISIERUNG
        // =================================

        put(
            'sync',
            d.last_xml_sync
                ? 'Letzte XML-Abfrage: ' +
                  new Date(d.last_xml_sync)
                      .toLocaleString('de-AT')
                : 'Noch keine XML-Abfrage'
        );

        // =================================
        // SPIELERANZAHL UND KARTE
        // =================================

        put(
            'count',
            d.players_online == null
                ? '—'
                : d.players_online + ' / ' +
                  (d.max_players ?? '—')
        );

        put(
            'map',
            d.map_name ?? '—'
        );

        // =================================
        // ONLINE-SPIELER LADEN
        // =================================

        put('players', d.connection_status !== 'online'
            ? 'Aktuell nicht verfügbar'
            : d.players_online === 0 ? 'Keine Spieler online'
            : 'Spielernamen noch nicht angebunden');

        // =================================
        // ADMIN-BEREICH
        // =================================

        await loadSave();
        $('admin').hidden = !admin;

        if (admin) {

            const u = await supabase
                .from('profiles')
                .select(
                    'id,username,role,approved'
                )
                .order('created_at');

            if (u.error) throw u.error;

            $('users').replaceChildren();

            for (const x of u.data) {

                const row =
                    document.createElement('div');

                row.style.padding = '12px 0';
                row.style.borderBottom =
                    '1px solid #333';

                row.textContent =
                    x.username + ' · ' +
                    x.role + ' · ' +
                    (
                        x.approved
                            ? 'Freigeschaltet'
                            : 'Nicht freigeschaltet'
                    );

                // =========================
                // SPIELER VERWALTEN
                // =========================

                if (x.role !== 'admin') {

                    const b =
                        document.createElement(
                            'button'
                        );

                    b.textContent = x.approved
                        ? 'Sperren'
                        : 'Freischalten';

                    if (x.approved) {

                        b.style.background =
                            '#aa2222';

                        b.style.color = 'white';
                    }

                    b.onclick = async () => {

                        const confirmed = confirm(
                            x.username +
                            (
                                x.approved
                                    ? ' wirklich sperren?'
                                    : ' freischalten?'
                            )
                        );

                        if (!confirmed) return;

                        b.disabled = true;
                        adminAction = true;

                        try {

                            const r = await supabase
                                .from('profiles')
                                .update({
                                    approved: !x.approved
                                })
                                .eq('id', x.id)
                                .select('id')
                                .single();

                            if (r.error) {
                                throw r.error;
                            }

                            adminAction = false;
                            await load();

                        } catch (e) {

                            put(
                                'message',
                                e.message
                            );

                        } finally {

                            adminAction = false;
                            b.disabled = false;
                        }
                    };

                    row.append(b);
                }

                $('users').append(row);
            }
        }

        put('message', '');

    } catch (e) {

        clearSave();
        readFailed = true;
        if (snapshot) updateAge();
        else put('connection', 'Daten konnten nicht geladen werden');
        put(
            'message',
            'Fehler: ' + e.message
        );

    } finally {

        busy = false;
    }
}

// =========================================
// MANUELLE AKTUALISIERUNG
// =========================================

$('refresh').onclick = load;

// =========================================
// ABMELDEN
// =========================================

$('logout').onclick = async () => {

    const r = await supabase.auth.signOut();

    if (r.error) {

        put('message', r.error.message);
        return;
    }

    sessionStorage.removeItem('guest');

    location.replace('index.html');
};

// =========================================
// DASHBOARD STARTEN
// =========================================


// Kalender: nur bestätigte Daten aus der Dashboard-RPC.
const months = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const seasons = {spring:'Frühling',summer:'Sommer',autumn:'Herbst',winter:'Winter'};
let calendar = null;
function calendarPut(id, value) { const el=$(id); if(el) el.textContent=value; }
function renderCalendar() {
    const c=calendar;
    const valid=c && Number.isInteger(c.game_year) && c.game_year>=1 && Number.isInteger(c.game_month) && c.game_month>=1 && c.game_month<=12 && Number.isInteger(c.game_day) && Number.isInteger(c.days_per_period) && c.game_day>=1 && c.game_day<=c.days_per_period && Object.hasOwn(seasons,c.season) && ['confirmed','review_required'].includes(c.status);
    const fresh=saveStamp!==null && Date.now()-saveStamp<1200000;
    const observed=valid ? Date.parse(c.last_observed_at) : NaN;
    const current=valid && c.status==='confirmed' && fresh && Number.isFinite(observed) && Date.now()-observed<1200000 && calendarSourcesOk;
    const label=valid ? months[c.game_month-1]+' · Jahr '+c.game_year : '—';
    const day=valid ? 'Tag '+c.game_day+' von '+c.days_per_period : '—';
    const status=!valid?'Kalenderdaten nicht verfügbar':c.status==='review_required'?'Kalenderprüfung erforderlich – letzter bestätigter Stand':current?'Kalenderdaten bestätigt':'Kalenderdaten nicht aktuell – letzter bestätigter Stand';
    put('date',valid ? label+' · '+day+' · '+seasons[c.season]+(current?'':' (letzter bestätigter Stand)') : status);
    calendarPut('calendarDate',label); calendarPut('calendarDay',day);
    calendarPut('calendarSeason',valid?seasons[c.season]:'—');
    calendarPut('calendarStatus',status);
    calendarPut('calendarAge',Number.isFinite(observed)?'Letzte Beobachtung: '+new Date(observed).toLocaleString('de-AT'):'');
    const bar=$('calendarProgress'); if(bar){bar.max=valid?c.days_per_period:1;bar.value=valid?c.game_day:0;bar.hidden=!valid;}
    const state=$('calendarStatus'); if(state) state.className=current?'good':'warning';
}
let calendarSourcesOk=false;

const saveKeys = ['farms','vehicles','fields','farmlands','placeables','money'];
let saveStamp = null;
function clearSave(message = 'Savegame-Daten nicht verfügbar') {
    saveStamp = null;
    calendar=null; calendarSourcesOk=false; renderCalendar();
    for (const k of saveKeys) put('sg-'+k,'—');
    put('slotValue','—'); put('slotInfo','—'); put('saveAge','');
    $('slotBar').value=0; $('slotBar').style.accentColor='';
    $('slotValue').style.color=''; $('slotInfo').style.color='';
    put('saveHealth',message); $('saveHealth').className='warning';
}
function updateSaveAge() {
    renderCalendar();
    if (!saveStamp) return;
    const age=Math.max(0,Math.floor((Date.now()-saveStamp)/1000));
    put('saveAge','Letzte Prüfung: '+new Date(saveStamp).toLocaleString('de-AT')+' · '+Math.floor(age/60)+' Min.');
    if(age>=1200){put('saveHealth','Savegame-Daten veraltet'); $('saveHealth').className='warning';}
}
async function loadSave() {
    try {
        const {data:d,error}=await supabase.rpc('fs25_dashboard_summary');
        if(error || !d) {clearSave();return;}
        const fmt=new Intl.NumberFormat('de-AT');
        for(const k of saveKeys) put('sg-'+k,d[k]==null?'—':k==='money'?new Intl.NumberFormat('de-AT',{style:'currency',currency:'EUR'}).format(d[k]):fmt.format(d[k]));
        const n=d.slot_usage, limit=d.slot_limit;
        if(Number.isInteger(n)&&n>=0&&Number.isInteger(limit)&&limit>0){
            const pct=n/limit*100, color=pct>=90?'#ff4444':pct>=80?'#ffaa33':'#00ff22';
            put('slotValue',fmt.format(n)+' / '+fmt.format(limit));
            $('slotBar').max=limit; $('slotBar').value=Math.min(n,limit); $('slotBar').style.accentColor=color;
            $('slotValue').style.color=color; $('slotInfo').style.color=color;
            put('slotInfo',pct.toLocaleString('de-AT',{maximumFractionDigits:1})+' % · '+fmt.format(Math.max(0,limit-n))+' frei · '+(pct>=95?'Kritisch':pct>=90?'Hoch':pct>=80?'Erhöht':'Normal'));
        }else{put('slotValue','—');put('slotInfo','Keine gültigen Slot-Daten');$('slotBar').value=0;}
        saveStamp=Date.parse(d.last_sync)||null;
        calendar=d.calendar??null; calendarSourcesOk=d.sources_ok===true;
        put('saveHealth',d.sources_ok&&saveStamp?'Savegame synchronisiert':'Savegame-Status prüfen');
        $('saveHealth').className=d.sources_ok&&saveStamp?'good':'warning';
        updateSaveAge();
    } catch {clearSave();}
}

load();
setInterval(updateSaveAge,1000);

// Automatische Aktualisierung alle 15 Sekunden

setInterval(load, 15000);
setInterval(updateAge, 1000);
