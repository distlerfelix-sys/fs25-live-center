
import { supabase } from './config.js';

const $ = id => document.getElementById(id);

const put = (id, text) => {
    $(id).textContent = text;
};

let busy = false;

// =========================================
// DASHBOARD LADEN
// =========================================

async function load() {

    if (busy) return;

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

        // =================================
        // AKTUELLE SPIELZEIT
        // =================================

        put(
            'time',
            d.game_time?.slice(0, 5) ?? '—'
        );

        const months = [
            'Januar',
            'Februar',
            'März',
            'April',
            'Mai',
            'Juni',
            'Juli',
            'August',
            'September',
            'Oktober',
            'November',
            'Dezember'
        ];

        const dateParts = [
            d.game_month
                ? months[d.game_month - 1]
                : null,

            d.game_day != null
                ? 'Tag ' + d.game_day
                : null,

            d.game_year != null
                ? 'Jahr ' + d.game_year
                : null
        ];

        put(
            'date',
            dateParts.filter(Boolean).join(' · ')
            || 'Noch keine Serverdaten'
        );

        // =================================
        // SERVER ONLINE / OFFLINE / PAUSIERT
        // =================================

        let status = 'Unbekannt';

        if (d.is_online === true) {

            status = d.is_paused === true
                ? 'Pausiert'
                : 'Online';

        } else if (d.is_online === false) {

            status = 'Offline';
        }

        put('status', status);

        $('status').style.color =
            status === 'Online'
                ? '#00ff22'
                : status === 'Offline'
                    ? '#ff4444'
                    : '#ffaa33';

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

        const p = await supabase
            .from('online_players')
            .select('player_name')
            .order('player_name');

        if (p.error) throw p.error;

        put(
            'players',
            d.is_online === false
                ? 'Server offline'
                : p.data
                    .map(x => x.player_name)
                    .join(', ')
                  || (
                      d.last_xml_sync
                          ? 'Keine Einträge'
                          : 'Noch keine Daten'
                  )
        );

        // =================================
        // ADMIN-BEREICH
        // =================================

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

                            await load();

                        } catch (e) {

                            put(
                                'message',
                                e.message
                            );

                        } finally {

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

load();

// Automatische Aktualisierung alle 60 Sekunden

setInterval(load, 60000);
