// DentistryUSA log in and create account (/login/, /login/?new=1).
// People sign in with an emailed link or with a password. A new account is a
// patient account or a dentist account, chosen once per email (choose_account
// in supabase/migrations/004_accounts.sql). Once signed in:
//   dentist -> /account/ (the portal)   patient -> /my/
// Managing a listing needs an email proven by an emailed link at least once
// (a password alone is not proof); the database checks that, this page explains it.
// /login/?reset=1 is where the "forgot password" email lands; /login/?out=1 logs out.
(function () {
  var C = window.DUSA || {}, root = document.getElementById('login');
  if (!root || !window.supabase) return;
  var sb = window.supabase.createClient(C.url, C.key, {auth: {persistSession: true, detectSessionInUrl: true}});
  var HOME = {dentist: '/account/', patient: '/patient/'};
  var MIN = 8;   // password length; Supabase's own minimum may be lower
  var params = new URLSearchParams(location.search);
  // An emailed link that failed (expired, or already opened: some mail apps open links
  // to check them) comes back with the reason in the address. Read it before supabase-js clears it.
  var linkError = new URLSearchParams(location.hash.replace(/^#/, '')).get('error_description') || params.get('error_description');
  var S = {mode: params.get('new') ? 'create' : 'login', how: 'link',
           kind: params.get('kind') === 'dentist' ? 'dentist' : 'patient', busy: false, reset: !!params.get('reset')};

  function h(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k === 'on') Object.keys(v).forEach(function (ev) { n.addEventListener(ev, v[ev]); });
      else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function put(kids) { root.textContent = ''; kids.forEach(function (k) { if (k) root.appendChild(k); }); }
  function err(msg) { return h('p', {class: 'err', role: 'alert', tabindex: '-1', text: msg}); }
  function store(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); }
    catch (e) { return null; }
  }
  function rpc(fn, args) {
    return sb.rpc(fn, args).then(function (r) {
      if (r.error) { var e = new Error(r.error.message); e.code = r.error.code; throw e; }
      return r.data;
    });
  }
  // The database does not have 004_accounts.sql yet.
  function missing(e) { return e.code === 'PGRST202' || /could not find the function/i.test(e.message); }
  function linkish(text, fn) { return h('button', {type: 'button', class: 'linkish', text: text, on: {click: fn}}); }
  function validEmail(v) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v); }
  function setMode(m) { S.mode = m; history.replaceState(null, '', m === 'create' ? '?new=1' : location.pathname); form(); }
  function setHow(x) { S.how = x; form(); }
  function sent(v, what) {
    put([h('div', {class: 'card formcard done', tabindex: '-1'}, [
      h('h2', {text: 'Check your email'}),
      h('p', {}, ['We sent a link to ', h('strong', {text: v}), '. Open it on this device ' + what + ' It expires in 1 hour.']),
      h('p', {class: 'muted'}, ['Wrong email or no email? ', linkish('Try again', function () { form(); })])])]);
    root.firstChild.focus();
  }
  function emailLink(v, what) {
    return sb.auth.signInWithOtp({email: v, options: {emailRedirectTo: location.origin + '/login/'}}).then(function (r) {
      if (r.error) throw r.error;
      sent(v, what);
    });
  }

  // ---------------------------------------------------------------- signed out: the form
  function form(note) {
    var create = S.mode === 'create', pw = S.how === 'password';
    var tabs = h('div', {class: 'tabs', role: 'tablist', 'aria-label': 'Log in or create an account'},
      [['login', 'Log in'], ['create', 'Create account']].map(function (t) {
        return h('button', {type: 'button', role: 'tab', class: 'tab', 'aria-selected': String(S.mode === t[0]), text: t[1],
                            on: {click: function () { if (S.mode !== t[0]) setMode(t[0]); }}});
      }));
    var how = h('div', {class: 'how', role: 'radiogroup', 'aria-label': create ? 'How to sign in' : 'How to log in'},
      [['link', 'Email me a link'], ['password', 'Use a password']].map(function (x) {
        return h('label', {class: 'how-opt'}, [h('input', {type: 'radio', name: 'how', value: x[0], checked: S.how === x[0],
                                                         on: {change: function () { setHow(x[0]); }}}), h('span', {text: x[1]})]);
      }));
    var email = h('input', {id: 'lemail', type: 'email', autocomplete: 'email', required: true, value: store('dusa-email') || ''});
    var pass = pw ? h('input', {id: 'lpass', type: 'password', required: true, minlength: create ? MIN : null,
                                autocomplete: create ? 'new-password' : 'current-password'}) : null;
    var show = pw ? h('label', {class: 'opt small'}, [h('input', {type: 'checkbox', on: {change: function (e) { pass.type = e.target.checked ? 'text' : 'password'; }}}), 'Show password']) : null;
    var msg = h('p', {class: 'muted', 'aria-live': 'polite'});
    var btn = h('button', {class: 'btn', type: 'submit',
                           text: create ? 'Create my account' : pw ? 'Log in' : 'Email me a log-in link'});
    var kinds = create ? h('fieldset', {class: 'kinds'}, [h('legend', {text: 'I am'})].concat(
      [['patient', 'A patient', 'Book visits and keep track of them in one place.'],
       ['dentist', 'A dentist or office staff', 'Manage your listing, calendar and online booking.']].map(function (k) {
        var r = h('input', {type: 'radio', name: 'kind', value: k[0], checked: S.kind === k[0],
                            on: {change: function () { S.kind = k[0]; }}});
        return h('label', {class: 'opt kind'}, [r, h('span', {}, [h('strong', {text: k[1]}), h('small', {text: k[2]})])]);
      }))) : null;

    function fail(e) { btn.disabled = false; msg.textContent = e.message || String(e); }
    var f = h('form', {class: 'card formcard', novalidate: true, on: {submit: function (e) {
      e.preventDefault();
      var v = email.value.trim();
      if (!validEmail(v)) { msg.textContent = 'Please enter a valid email address.'; email.focus(); return; }
      if (pw && !pass.value) { msg.textContent = 'Please enter your password.'; pass.focus(); return; }
      if (pw && create && pass.value.length < MIN) { msg.textContent = 'Please use at least ' + MIN + ' characters for your password.'; pass.focus(); return; }
      btn.disabled = true;
      msg.textContent = pw && !create ? 'Logging in…' : 'Sending…';
      // Remember what kind of account to set up once they are signed in.
      store('dusa-kind', create ? S.kind : null);
      store('dusa-email', v);
      if (!pw) return emailLink(v, create ? 'to finish creating your account.' : 'to log in.').catch(fail);
      if (!create) {
        return sb.auth.signInWithPassword({email: v, password: pass.value}).then(function (r) {
          if (!r.error) return;   // onAuthStateChange takes it from here
          if (/invalid login/i.test(r.error.message)) return fail(new Error('That email and password do not match. No password yet? Choose "Email me a link", or use "Forgot password?" to set one.'));
          if (/not confirmed/i.test(r.error.message)) return fail(new Error('Please confirm your email first: open the link we emailed you when you created the account.'));
          fail(r.error);
        });
      }
      sb.auth.signUp({email: v, password: pass.value, options: {emailRedirectTo: location.origin + '/login/'}}).then(function (r) {
        if (r.error) return fail(r.error);
        if (r.data.session) return;   // no email confirmation on this project: signed in already
        // Supabase answers the same for an email that already has an account (identities is empty then).
        if (r.data.user && r.data.user.identities && !r.data.user.identities.length) {
          return fail(new Error('This email already has an account. Please log in instead.'));
        }
        sent(v, 'to confirm your email and finish creating your account.');
      });
    }}}, [
      h('h1', {text: create ? 'Create your free account' : 'Log in'}),
      note ? err(note) : null,
      h('p', {text: create ? 'Choose an emailed link (no password) or a password.' :
                             'For patients and dentists. Log in with an emailed link or your password.'}),
      kinds,
      how,
      h('p', {}, [h('label', {for: 'lemail', text: 'Email'}), email]),
      pw ? h('p', {}, [h('label', {for: 'lpass', text: create ? 'Create a password' : 'Password'}), pass,
                      create ? h('span', {class: 'hint', text: 'At least ' + MIN + ' characters.'}) : null, show]) : null,
      btn,
      pw && !create ? h('p', {class: 'small'}, [linkish('Forgot password?', function () { forgot(email.value.trim(), msg); })]) : null,
      msg,
      create ? h('p', {class: 'muted small'}, ['Dentists: to manage your listing, use the email on your claim. Not claimed yet? ',
                                               h('a', {href: '/claim/', text: 'Claim your free listing'}), '.'])
             : h('p', {class: 'muted small'}, ['New here? ', linkish('Create an account', function () { setMode('create'); })])
    ]);
    put([tabs, f]);
  }

  function forgot(v, msg) {
    if (!validEmail(v)) { msg.textContent = 'Enter your email above, then choose "Forgot password?" again.'; document.getElementById('lemail').focus(); return; }
    msg.textContent = 'Sending…';
    store('dusa-email', v);
    sb.auth.resetPasswordForEmail(v, {redirectTo: location.origin + '/login/?reset=1'}).then(function (r) {
      if (r.error) { msg.textContent = r.error.message; return; }
      sent(v, 'to set a new password.');
    });
  }

  // Opened from the "forgot password" email: signed in for this, set the new password.
  function newPassword(note) {
    var pass = h('input', {id: 'npass', type: 'password', autocomplete: 'new-password', required: true, minlength: MIN});
    var msg = h('p', {class: 'muted', 'aria-live': 'polite'});
    var btn = h('button', {class: 'btn', type: 'submit', text: 'Save my password'});
    put([h('form', {class: 'card formcard', novalidate: true, on: {submit: function (e) {
      e.preventDefault();
      if (pass.value.length < MIN) { msg.textContent = 'Please use at least ' + MIN + ' characters.'; pass.focus(); return; }
      btn.disabled = true;
      msg.textContent = 'Saving…';
      // Save the link proof before the password: a first proof clears passwords set before it.
      rpc('remember_email_proof').catch(function () { return null; }).then(function () {
        return sb.auth.updateUser({password: pass.value});
      }).then(function (r) {
        if (r.error) { btn.disabled = false; msg.textContent = r.error.message; return; }
        S.reset = false;
        history.replaceState(null, '', location.pathname);
        route();
      });
    }}}, [h('h1', {text: 'Set a new password'}), note ? err(note) : null,
          h('p', {}, [h('label', {for: 'npass', text: 'New password'}), pass, h('span', {class: 'hint', text: 'At least ' + MIN + ' characters.'})]),
          btn, msg])]);
    pass.focus();
  }

  // ---------------------------------------------------------------- signed in: where to go
  // dusa-acct: the header (nav.js) hides "Claim a listing" for patients.
  function go(kind) { store('dusa-kind', null); store('dusa-acct', kind); location.replace(HOME[kind]); }

  function route() {
    if (S.busy || S.out) return;
    if (S.reset) return newPassword();
    S.busy = true;
    put([h('p', {class: 'muted', text: 'Logging you in…'})]);
    // First note an emailed link (so later password log-ins keep listing access).
    var cleared = false;
    rpc('remember_email_proof').catch(function () { return null; }).then(function (p) {
      cleared = !!(p && p.password_cleared);
      return rpc('my_user');
    }).then(function (u) {
      if (cleared) { S.busy = false; return passwordCleared(u); }
      next(u);
    }).catch(function (e) {
      S.busy = false;
      if (missing(e)) return chooser(null, true);
      put([err(e.message), signOut()]);
    });
  }

  // Where a signed-in user goes, from my_user().
  function next(u) {
    S.busy = true;
    // A session from before an emailed link proved this account (see 004_accounts.sql): start over.
    if (u.trusted === false && u.email_confirmed) {
      store('dusa-acct', null);
      return sb.auth.signOut().then(function () { S.busy = false; form('For your safety, please log in again.'); });
    }
    if (u.kind === 'dentist' && u.listing_email && !u.email_proven) { S.busy = false; return proveEmail(u.email); }
    if (u.kind) return go(u.kind);
    if (!u.email_confirmed) { S.busy = false; return form('Please open the link we emailed you to confirm your address.'); }
    if (u.listing_email) return choose('dentist');
    var want = store('dusa-kind');
    if (want === 'patient' || want === 'dentist') return choose(want);
    S.busy = false;
    chooser();
  }

  // The first emailed link for this account cleared a password set before the
  // email was proven (someone else may have set it). Offer to set a new one.
  function passwordCleared(u) {
    put([h('div', {class: 'card formcard'}, [
      h('h1', {text: 'Your email is confirmed'}),
      h('p', {text: 'For your safety we removed the password this account had before you confirmed the email. ' +
                    'You can set a new one now, or keep logging in with emailed links.'}),
      h('p', {class: 'kindbtns'}, [
        h('button', {type: 'button', class: 'btn', text: 'Set a new password', on: {click: function () { newPassword(); }}}),
        h('button', {type: 'button', class: 'btn ghost', text: 'Not now', on: {click: function () { next(u); }}})]),
      signOut()])]);
  }

  function choose(kind) {
    return rpc('choose_account', {p_kind: kind}).then(function (r) {
      if (kind === 'dentist' && r.listing_email && !r.email_proven) { S.busy = false; return proveEmail(r.email); }
      go(kind);
    }).catch(function (e) {
      S.busy = false;
      store('dusa-kind', null);
      if (missing(e)) { if (kind === 'dentist') return go('dentist'); return chooser(null, true); }
      chooser(e.message);
    });
  }

  // A dentist who logged in with a password, and whose email no emailed link has
  // proven yet. Once they open one, the password works for the portal too.
  function proveEmail(v) {
    var msg = h('p', {class: 'muted', 'aria-live': 'polite'});
    put([h('div', {class: 'card formcard'}, [
      h('h1', {text: 'Confirm your email once'}),
      h('p', {}, ['To protect your patients, the practice portal opens only after you open one emailed link for ',
                  h('strong', {text: v}), '. After that, your password is enough.']),
      h('p', {}, [h('button', {type: 'button', class: 'btn', text: 'Email me the link', on: {click: function (e) {
        e.target.disabled = true;
        msg.textContent = 'Sending…';
        emailLink(v, 'to open the portal.').catch(function (x) { e.target.disabled = false; msg.textContent = x.message; });
      }}})]),
      msg,
      h('p', {class: 'muted small'}, ['Or go to ', h('a', {href: '/account/', text: 'the portal'}), ' without your listing.']),
      signOut()])]);
  }

  // Signed in, but no kind of account yet (for example, they came from "Log in").
  // old: the database has no patient accounts yet, so only the portal works.
  function chooser(note, old) {
    put([h('div', {class: 'card formcard'}, [
      h('h1', {text: 'One more step'}),
      note ? err(note) : null,
      old ? err('Patient accounts are not available yet. Dentists can go to the portal.') : null,
      h('p', {text: 'What kind of account is this email for? You choose once.'}),
      h('p', {class: 'kindbtns'}, [
        old ? null : h('button', {type: 'button', class: 'btn', text: 'I am a patient', on: {click: function () { choose('patient'); }}}),
        h('button', {type: 'button', class: 'btn ghost', text: 'I am a dentist or office staff', on: {click: function () { choose('dentist'); }}})]),
      signOut()])]);
  }

  function signOut() {
    return h('p', {class: 'muted small'}, ['Not you? ', linkish('Log out', function () { store('dusa-acct', null); sb.auth.signOut().then(function () { form(); }); })]);
  }

  // setTimeout: supabase-js asks not to call the client from inside this callback.
  sb.auth.onAuthStateChange(function (ev, session) {
    if (ev === 'PASSWORD_RECOVERY') { S.reset = true; setTimeout(function () { newPassword(); }, 0); return; }
    if (ev === 'SIGNED_IN' && session) setTimeout(route, 0);
  });
  // "Log out" in the header's Account menu.
  if (params.get('out')) {
    S.out = true;   // route() does nothing while logging out
    store('dusa-acct', null);
    store('dusa-kind', null);
    put([h('p', {class: 'muted', text: 'Logging you out…'})]);
    sb.auth.signOut().then(function () { location.replace('/'); });
    return;
  }
  sb.auth.getSession().then(function (s) {
    if (s.data.session) return route();
    if (!S.reset) return form(linkError ? 'That link has expired or was already used. Enter your email to get a new one. (' + linkError + ')' : null);
    // A "forgot password" link that did not sign them in: expired or used.
    S.reset = false;
    S.how = 'password';
    history.replaceState(null, '', location.pathname);
    form('That password link has expired or was already used. Choose "Forgot password?" to get a new one.');
  });
})();
