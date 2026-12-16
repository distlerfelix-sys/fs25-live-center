
import { supabase } from './config.js';

const $ = id => document.getElementById(id);

let mode = 'login';

const msg = text => {
    $('message').textContent = text;
};

// =========================================
// ANZEIGEMODUS
// =========================================

function setMode(m) {
    mode = m;

    const recovery = m === 'recovery';

    const titles = {
        login: 'Anmelden',
        register: 'Registrieren',
        reset: 'Reset-Link senden',
        recovery: 'Neues Passwort speichern'
    };

    $('heading').textContent = titles[m];
    $('submit').textContent = titles[m];

    $('nameLabel').hidden = m !== 'register';
    $('username').required = m === 'register';

    $('emailLabel').hidden = recovery;
    $('email').required = !recovery;

    $('passwordLabel').hidden = m === 'reset';
    $('password').required = m !== 'reset';

    $('password').minLength =
        m === 'register' || recovery ? 8 : 0;

    $('password').autocomplete =
        m === 'login'
        ? 'current-password'
        : 'new-password';

    $('register').hidden = m !== 'login';
    $('reset').hidden = m !== 'login';
    $('back').hidden = m === 'login';
    $('guest').hidden = recovery;

    msg('');
}

// =========================================
// WEITERLEITUNG
// =========================================

const redirect = new URL(
    'index.html',
    location.href
);

redirect.search = '';
redirect.hash = '';

// =========================================
// BUTTONS
// =========================================

$('register').onclick = () => {
    setMode('register');
};

$('reset').onclick = () => {
    setMode('reset');
};

$('back').onclick = () => {
    setMode('login');
};

// =========================================
// PASSWORT-WIEDERHERSTELLUNG
// =========================================

supabase.auth.onAuthStateChange(event => {
    if (event === 'PASSWORD_RECOVERY') {
        setMode('recovery');
    }
});

// =========================================
// GASTZUGANG
// =========================================

$('guest').onclick = async () => {
    try {
        const { data, error } = await supabase
            .from('app_settings')
            .select('guest_enabled')
            .eq('id', 1)
            .single();

        if (error) throw error;

        if (!data.guest_enabled) {
            return msg(
                'Gastzugang deaktiviert.'
            );
        }

        const result = await supabase.auth.signOut();

        if (result.error) {
            throw result.error;
        }

        sessionStorage.setItem('guest', '1');

        location.href = 'home.html';

    } catch (e) {
        msg(e.message);
    }
};

// =========================================
// FORMULAR VERARBEITEN
// =========================================

$('form').onsubmit = async e => {
    e.preventDefault();

    $('submit').disabled = true;

    try {
        const email = $('email').value.trim();
        const password = $('password').value;

        let r;

        // =================================
        // PASSWORT VERGESSEN
        // =================================

        if (mode === 'reset') {

            r = await supabase.auth
                .resetPasswordForEmail(email, {
                    redirectTo: redirect.href
                });

            if (r.error) throw r.error;

            msg(
                'Falls ein Konto besteht, ' +
                'erhältst du einen Reset-Link.'
            );

            return;
        }

        // =================================
        // NEUES PASSWORT SPEICHERN
        // =================================

        if (mode === 'recovery') {

            r = await supabase.auth.updateUser({
                password
            });

            if (r.error) throw r.error;

            await supabase.auth.signOut();

            setMode('login');

            msg(
                'Passwort geändert. ' +
                'Bitte anmelden.'
            );

            return;
        }

        // =================================
        // REGISTRIERUNG
        // =================================

        if (mode === 'register') {

            const s = await supabase
                .from('app_settings')
                .select('registration_enabled')
                .eq('id', 1)
                .single();

            if (s.error) throw s.error;

            if (!s.data.registration_enabled) {
                return msg(
                    'Registrierung deaktiviert.'
                );
            }

            r = await supabase.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        username: $('username')
                            .value.trim()
                    },
                    emailRedirectTo: redirect.href
                }
            });

            if (r.error) throw r.error;

            if (r.data.session) {
                await supabase.auth.signOut();
            }

            setMode('login');

            msg(
                'Registrierung abgeschlossen. ' +
                'Bitte E-Mail bestätigen, falls ' +
                'erforderlich, und auf ' +
                'Freischaltung warten.'
            );

            return;
        }

        // =================================
        // BENUTZER ANMELDEN
        // =================================

        r = await supabase.auth
            .signInWithPassword({
                email,
                password
            });

        if (r.error) throw r.error;

        // =================================
        // FREISCHALTUNG PRÜFEN
        // =================================

        const p = await supabase
            .from('profiles')
            .select('approved')
            .eq('id', r.data.user.id)
            .single();

        if (p.error || !p.data.approved) {

            await supabase.auth.signOut();

            return msg(
                p.error
                    ? 'Profil konnte nicht geladen werden.'
                    : 'Dein Konto wartet auf Freischaltung.'
            );
        }

        // =================================
        // DASHBOARD ÖFFNEN
        // =================================

        sessionStorage.removeItem('guest');

        location.href = 'home.html';

    } catch (e) {

        msg(e.message);

    } finally {

        $('submit').disabled = false;
    }
};
