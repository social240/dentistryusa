// DentistryUSA dentist portal (/account/), in the design of DentistryUSA-Dentist-Portal-v01.
// Sign-in is an emailed link. Once signed in with the email on an approved claim (or an
// email the owner added to their team), the dentist and their office manage the listing:
//   Home              numbers, booking readiness, what needs attention, today's schedule
//   Inbox             new bookings, reschedules, cancellations and past visits; move,
//                     cancel, mark, private notes
//   Calendar          a day or a week, with appointments, opening hours and time off
//   Patients          everyone who booked, with their visits
//   Performance       profile views, calls, website clicks, bookings
//   Reviews           patient reviews, public replies
//   Providers         the account's listings; photo, education, languages, services
//   Booking channels  where patients book, and the booking link
//   Settings          practice details, hours, visit reasons, insurance, booking link, team
//   Help & support
// Parts of the design with nothing behind them in the database are left out (patient
// intake, sponsored campaigns, locations, billing, Google Business Profile, appointments
// made by the office).
// The database functions (supabase/migrations/003_dentist_portal.sql) check who
// is asking on every call; this page only shows what they return.
(function () {
  var C = window.DUSA || {}, root = document.getElementById('account');
  if (!root || !window.supabase) return;
  var sb = window.supabase.createClient(C.url, C.key, {auth: {persistSession: true, detectSessionInUrl: true}});
  var PHOTO = C.url + '/storage/v1/object/public/listing-photos/';
  var SUPPORT = 'support@dentistryusa.com';
  var DAYS = [[1, 'Monday'], [2, 'Tuesday'], [3, 'Wednesday'], [4, 'Thursday'], [5, 'Friday'], [6, 'Saturday'], [0, 'Sunday']];
  var TZ_NAME = {'America/New_York': 'Eastern Time', 'America/Chicago': 'Central Time'};
  var LANGS = ['English', 'Spanish', 'Haitian Creole', 'Portuguese', 'French', 'Russian', 'Chinese', 'Vietnamese',
               'Arabic', 'Hindi', 'Tagalog', 'Italian', 'German', 'Hebrew', 'Korean', 'Polish'];
  var INSURANCE = ['Aetna', 'Ameritas', 'Blue Cross Blue Shield', 'Careington', 'Cigna', 'Delta Dental', 'DentaQuest',
                   'Florida Blue', 'Guardian', 'Humana', 'LIBERTY Dental', 'MCNA Dental', 'Medicaid', 'Medicare Advantage',
                   'MetLife', 'Principal', 'Sun Life', 'UnitedHealthcare', 'United Concordia'];
  var SERVICES = ['Cleanings and exams', 'X-rays', 'Fillings', 'Crowns', 'Bridges', 'Root canals', 'Extractions',
                  'Wisdom teeth removal', 'Dental implants', 'Dentures', 'Teeth whitening', 'Veneers', 'Clear aligners',
                  'Braces', 'Gum disease treatment', 'Children’s dentistry', 'Emergency care', 'Sedation',
                  'Night guards', 'Bonding'];
  // The menu, in the design's groups: [route, label, icon].
  var NAV = [['Workspace', [['home', 'Home', 'home'], ['inbox', 'Inbox', 'inbox'], ['calendar', 'Calendar', 'calendar'], ['patients', 'Patients', 'users']]],
             ['Grow your practice', [['performance', 'Performance', 'chart'], ['reviews', 'Reviews', 'star'], ['providers', 'Providers', 'badge'], ['channels', 'Booking channels', 'grid']]],
             ['Manage', [['settings', 'Settings', 'settings'], ['help', 'Help & support', 'help']]]];
  var TITLES = {};
  NAV.forEach(function (g) { g[1].forEach(function (r) { TITLES[r[0]] = r[1]; }); });
  // Links from before this design (bookmarks) still open the right page.
  var MOVED = {appointments: 'inbox', availability: 'settings/availability', profile: 'providers/profile', insights: 'performance'};
  var ICONS = {
    home: 'M3 10 12 3l9 7v10H3z M9 20v-7h6v7',
    inbox: 'M3 4h18v15H3z M3 12h5l2 3h4l2-3h5',
    calendar: 'M3 5h18v16H3z M7 2v6 M17 2v6 M3 10h18',
    chart: 'M3 3v18h18 M6 15l5-5 4 3 5-7',
    star: 'm12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
    users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M22 21v-2a4 4 0 0 0-3-4 M16 3a4 4 0 0 1 0 8',
    badge: 'M3 5h18v14H3z M9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M5.5 16a3.5 3.5 0 0 1 7 0 M14 9h4 M14 13h4',
    grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2',
    help: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20 M9 8a3 3 0 1 1 4 3l-1 2 M12 17h.01',
    bell: 'M18 8a6 6 0 0 0-12 0v6l-2 3h16l-2-3z M10 21h4',
    menu: 'M3 6h18 M3 12h18 M3 18h18',
    plus: 'M12 5v14 M5 12h14',
    check: 'm4 12 5 5L20 6',
    clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20 M12 6v6l4 2',
    phone: 'M5 3h4l2 5-3 2a13 13 0 0 0 6 6l2-3 5 2v4c0 2-2 3-4 2C8 19 5 16 3 7c-1-2 0-4 2-4z',
    pin: 'M12 22s8-8 8-13A8 8 0 0 0 4 9c0 5 8 13 8 13z M12 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
    out: 'M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6'
  };
  // What is on screen. d: portal_data for the chosen listing. all: portal_data by NPI, for
  // the account's other listings (Providers). cal: the calendar's day, month and display choices.
  var S = {acct: null, npi: null, d: null, all: {}, route: 'home', sub: '', q: '', pq: '', newest: true, range: 30,
           cal: null, showCancelled: false, revFilter: 'all', shownFor: null, loading: false, shell: null};

  // ---------------------------------------------------------------- small helpers
  // DOM builder; text always goes in as text, never as HTML.
  function h(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k === 'on') Object.keys(v).forEach(function (ev) { n.addEventListener(ev, v[ev]); });
      else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function icon(name) {
    var ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'ic');
    p.setAttribute('d', ICONS[name]);
    s.appendChild(p);
    return s;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function put(n, kids) { clear(n); kids.forEach(function (k) { if (k) n.appendChild(k); }); return n; }
  function err(msg) { return h('p', {class: 'err', role: 'alert', tabindex: '-1', text: msg}); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function phoneText(p) { var d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : p; }
  function dobText(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? m[2] + '/' + m[3] + '/' + m[1] : d; }
  function stars(n) { var r = Math.round(n || 0); return '★★★★★'.slice(0, r) + '☆☆☆☆☆'.slice(0, 5 - r); }
  function starsEl(n, cls) { return h('span', {class: 'stars' + (cls ? ' ' + cls : ''), role: 'img', 'aria-label': (Math.round(n * 10) / 10) + ' out of 5 stars', text: stars(n)}); }
  function initials(name) { var p = String(name || '').replace(/^Dr\.\s*/, '').split(/\s+/); return ((p[0] || 'D')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function avatar(path, name, cls) {
    return path ? h('img', {class: 'pav ' + (cls || ''), src: PHOTO + path, alt: ''}) : h('span', {class: 'pav ' + (cls || ''), 'aria-hidden': 'true', text: initials(name)});
  }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function rpc(fn, args) {
    return sb.rpc(fn, args).then(function (r) { if (r.error) { var e = new Error(r.error.message); e.hint = r.error.hint; throw e; } return r.data; });
  }

  // ---------------------------------------------------------------- dates, in the practice's time zone
  var fmts = {};
  function fmt(tz, o) {
    var k = tz + JSON.stringify(o);
    if (!fmts[k]) { var x = {timeZone: tz}; Object.keys(o).forEach(function (y) { x[y] = o[y]; }); fmts[k] = new Intl.DateTimeFormat('en-US', x); }
    return fmts[k];
  }
  function tz() { return S.d ? S.d.settings.timezone : 'America/New_York'; }
  function dayKey(date, z) {
    var p = {};
    fmt(z || tz(), {year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(date).forEach(function (x) { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day;
  }
  function minOfDay(date) {
    var p = {};
    fmt(tz(), {hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(date).forEach(function (x) { p[x.type] = x.value; });
    return (+p.hour % 24) * 60 + (+p.minute);
  }
  function keyDate(key) { return new Date(key + 'T12:00:00Z'); }
  function addDays(key, n) { var d = keyDate(key); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function weekday(key) { return keyDate(key).getUTCDay(); }
  function keyText(key, o) { return fmt('UTC', o || {weekday: 'short', month: 'short', day: 'numeric'}).format(keyDate(key)); }
  function today() { return dayKey(new Date()); }
  function timeText(iso) { return fmt(tz(), {hour: 'numeric', minute: '2-digit'}).format(new Date(iso)); }
  function dateText(iso) { return fmt(tz(), {weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'}).format(new Date(iso)); }
  function longDate(iso) { return fmt(tz(), {weekday: 'long', month: 'long', day: 'numeric'}).format(new Date(iso)); }
  function whenText(iso) { return dateText(iso) + ', ' + timeText(iso); }
  function minText(m) { var hh = Math.floor(m / 60) % 24, mm = m % 60; return ((hh % 12) || 12) + (mm ? ':' + ('0' + mm).slice(-2) : '') + (hh < 12 ? ' AM' : ' PM'); }
  function ends(a) { return new Date(new Date(a.starts_at).getTime() + a.minutes * 60000); }

  // ---------------------------------------------------------------- appointments
  function name(a) { return a.first_name + ' ' + a.last_name; }
  // booked, completed, no_show, unmarked (past, not marked) or cancelled
  function state(a) {
    if (a.status === 'cancelled') return 'cancelled';
    if (a.attendance) return a.attendance;
    return ends(a) < new Date() ? 'unmarked' : 'booked';
  }
  var STATE_TEXT = {booked: 'Confirmed', completed: 'Completed', no_show: 'No-show', unmarked: 'Not marked', cancelled: 'Cancelled'};
  function stateBadge(a) {
    var s = state(a), t = STATE_TEXT[s];
    if (s === 'cancelled') t = a.cancelled_by === 'practice' ? 'Cancelled by office' : 'Cancelled by patient';
    return pill(t, {booked: 'blue', completed: 'green', no_show: 'red', unmarked: 'amber', cancelled: 'red'}[s]);
  }
  function appts() { return S.d.appointments; }
  function patientKey(a) { return (a.first_name + '|' + a.last_name + '|' + a.date_of_birth).toLowerCase(); }

  // ---------------------------------------------------------------- sign-in and loading
  function signIn(note) {
    var email = h('input', {id: 'demail', type: 'email', autocomplete: 'email', required: true});
    var msg = h('p', {class: 'muted', 'aria-live': 'polite'});
    var btn = h('button', {class: 'btn', type: 'submit', text: 'Email me a sign-in link'});
    var form = h('form', {class: 'card formcard signin', on: {submit: function (e) {
      e.preventDefault();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.value.trim())) { msg.textContent = 'Please enter a valid email address.'; return; }
      btn.disabled = true;
      msg.textContent = 'Sending…';
      sb.auth.signInWithOtp({email: email.value.trim(), options: {emailRedirectTo: location.origin + '/account/'}})
        .then(function (r) {
          btn.disabled = false;
          msg.textContent = r.error ? r.error.message : 'Check your email for a sign-in link. It expires in 1 hour.';
        });
    }}}, [h('h1', {text: 'Dentist sign-in'}), note ? err(note) : null,
          h('p', {text: 'Use the email on your approved claim, or the email your office added to its team. We will email you a link to sign in. No password needed.'}),
          h('p', {}, [h('label', {for: 'demail', text: 'Email'}), email]), btn, msg,
          h('p', {class: 'muted'}, ['Have a password? ', h('a', {href: '/login/', text: 'Log in with your password'}), '.']),
          h('p', {class: 'muted'}, ['Not claimed yet? ', h('a', {href: '/claim/', text: 'Claim your free listing'}), '.'])]);
    var perks = h('section', {class: 'perks', 'aria-labelledby': 'perksH'}, [h('h2', {id: 'perksH', text: 'Your practice, in one place'}),
      h('ul', {}, [['calendar', 'Calendar and appointments', 'See every booking, move or cancel it, and mark visits.'],
                   ['clock', 'Online booking', 'Set your hours, visit reasons and time off. Patients book open times.'],
                   ['badge', 'Your profile', 'Add a photo, the insurance you take, languages and services.'],
                   ['star', 'Reviews', 'Patients rate their visit. Reply to them in public.'],
                   ['chart', 'Insights', 'See how many people view your profile and call you.']].map(function (x) {
        return h('li', {}, [icon(x[0]), h('div', {}, [h('strong', {text: x[1]}), h('span', {text: x[2]})])]);
      }))]);
    solo([h('div', {class: 'signin-wrap'}, [form, perks])]);
  }

  function load(msg) {
    S.loading = true;
    sb.auth.getSession().then(function (s) {
      var session = s.data.session;
      if (!session) { S.loading = false; return signIn(); }
      // Note an emailed link first, so later password log-ins keep the listing (004_accounts.sql).
      sb.rpc('remember_email_proof').then(function () {}, function () {}).then(function () { return rpc('portal_listings'); }).then(function (acct) {
        S.acct = acct;
        S.shownFor = session.user.id;
        if (!acct.listings.length) { S.loading = false; return noListing(acct); }
        var saved = store('dusa-npi');
        S.npi = acct.listings.some(function (l) { return l.npi === S.npi; }) ? S.npi
              : acct.listings.some(function (l) { return l.npi === saved; }) ? saved : acct.listings[0].npi;
        return loadData(msg);
      }).catch(function (e) {
        S.loading = false;
        // A session the database no longer trusts (from before the email was proven): start over.
        if (/sign in again/i.test(e.message)) { S.note = 'For your safety, please sign in again.'; return sb.auth.signOut(); }
        solo([bar(), err(e.message)]);
      });
    });
  }

  // msg: a note to show at the top of the page after a change.
  function loadData(msg, keepScroll) {
    S.loading = true;
    return rpc('portal_data', {p_npi: S.npi}).then(function (d) {
      S.loading = false;
      S.d = S.all[S.npi] = d;
      store('dusa-npi', S.npi);
      render(msg, keepScroll);
    }).catch(function (e) { S.loading = false; solo([bar(), err(e.message)]); });
  }

  function bar() {
    return h('p', {class: 'muted adminbar'}, ['Signed in' + (S.acct ? ' as ' + S.acct.email : '') + ' · ', signOutBtn()]);
  }
  function signOutBtn() {
    return h('button', {type: 'button', class: 'linkish', text: 'Sign out', on: {click: function () { sb.auth.signOut().then(function () { signIn(); }); }}});
  }

  function noListing(acct) {
    var kids = [bar(), h('h1', {text: 'Your DentistryUSA listing'})];
    acct.pending.forEach(function (c) {
      kids.push(h('div', {class: 'card'}, [h('p', {}, ['Your claim for ', h('a', {href: c.url, text: c.dentist}), ' in ' + c.city +
        ', FL is waiting for review. Your portal opens here once it is approved.'])]));
    });
    if (acct.needs_proof) {
      // Logged in with a password; a claim or team invite is waiting, but no emailed link has proven the email yet.
      var pmsg = h('p', {class: 'muted', 'aria-live': 'polite'});
      kids.push(h('div', {class: 'card'}, [h('h2', {text: 'Confirm your email once'}),
        h('p', {text: 'To protect your patients, your practice opens here only after you open one emailed link for ' + acct.email + '. After that, your password is enough.'}),
        h('p', {}, [h('button', {type: 'button', class: 'btn', text: 'Email me the link', on: {click: function (e) {
          e.target.disabled = true;
          pmsg.textContent = 'Sending…';
          sb.auth.signInWithOtp({email: acct.email, options: {emailRedirectTo: location.origin + '/account/'}}).then(function (r) {
            e.target.disabled = !r.error;
            pmsg.textContent = r.error ? r.error.message : 'Check your email and open the link on this device. It expires in 1 hour.';
          });
        }}})]), pmsg]));
    } else if (!acct.pending.length) {
      kids.push(h('div', {class: 'card'}, [h('h2', {text: 'No listing yet'}),
        h('p', {text: 'There is no approved listing for ' + acct.email + '. If you claimed your listing with another email, sign out and sign in with that one. If you work at a practice, ask the owner to add you to their team.'}),
        h('p', {}, [h('a', {class: 'btn', href: '/claim/', text: 'Claim your free listing'})])]));
    }
    solo([h('div', {class: 'account-solo'}, kids)]);
  }

  // ---------------------------------------------------------------- the portal frame
  // The address is #page or #page/part (#inbox/new, #calendar/week, #settings/users).
  function parseHash() {
    var p = location.hash.replace(/^#\/?/, '').split('/');
    if (MOVED[p[0]]) p = MOVED[p[0]].split('/');
    return TITLES[p[0]] ? {route: p[0], sub: p[1] || ''} : null;
  }
  function href(route, sub) { return '#' + route + (sub ? '/' + sub : ''); }
  // Sign-in and "no listing yet" use the site's own header and footer; the portal hides them.
  function leaveApp() { S.shell = null; document.documentElement.classList.remove('dpt-app'); }
  function solo(kids) { leaveApp(); put(root, [h('div', {class: 'wrap xwide page'}, kids)]); }

  function render(msg, keepScroll) {
    if (!S.shell) buildShell();
    var at = parseHash() || {route: S.route || 'home', sub: S.sub || ''};
    S.route = at.route; S.sub = at.sub;
    fillSide();
    S.shell.title.textContent = TITLES[S.route];
    document.title = TITLES[S.route] + ' | Dentist Portal | DentistryUSA';
    var y = window.scrollY;
    put(S.shell.main, VIEWS[S.route]());
    if (keepScroll) window.scrollTo(0, y);
    if (msg) toast(msg);
  }
  // Redraw the page and put the keyboard back on the control that was used.
  function again(id) { render(null, true); var n = document.getElementById(id); if (n) n.focus(); }

  function buildShell() {
    var nav = h('nav', {class: 'nav', 'aria-label': 'Portal'});
    var side = h('aside', {class: 'sidebar', id: 'pside'});
    var menu = h('button', {type: 'button', class: 'pb icon mobile-menu', 'aria-label': 'Menu', 'aria-controls': 'pside', 'aria-expanded': 'false', on: {click: function () {
      menu.setAttribute('aria-expanded', String(side.classList.toggle('open')));
    }}}, [icon('menu')]);
    function closeMenu() { side.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); }
    NAV.forEach(function (g) {
      nav.appendChild(h('div', {class: 'nav-label', text: g[0]}));
      g[1].forEach(function (r) {
        nav.appendChild(h('a', {href: href(r[0]), 'data-r': r[0], on: {click: closeMenu}}, [icon(r[2]), h('span', {text: r[1]}), h('span', {class: 'count', hidden: true})]));
      });
    });
    var practice = h('div', {class: 'practice-box'}), foot = h('div', {class: 'sidefoot'});
    put(side, [h('a', {class: 'brand', href: href('home'), on: {click: closeMenu}}, [h('img', {src: '/img/logo.webp', alt: 'DentistryUSA', width: '186', height: '53'}), h('small', {text: 'Dentist portal'})]),
      practice, nav, foot]);
    var title = h('b', {});
    var bell = h('button', {type: 'button', class: 'pb icon', on: {click: notifications}});
    var pub = h('a', {class: 'pb location-top', target: '_blank', rel: 'noopener'}, [icon('out'), 'View public profile']);
    var main = h('div', {class: 'main', id: 'pmain'});
    put(root, [h('div', {class: 'shell'}, [side, h('div', {class: 'workspace'}, [
      h('div', {class: 'ptop'}, [h('div', {class: 'crumb'}, [menu, h('span', {text: 'Dentist portal'}), h('span', {'aria-hidden': 'true', text: '›'}), title]),
        h('div', {class: 'top-actions'}, [pub, bell, h('a', {class: 'pb icon', href: href('help'), 'aria-label': 'Help and support'}, [icon('help')])])]),
      main,
      h('div', {class: 'pfoot'}, [h('span', {text: '© ' + new Date().getFullYear() + ' DentistryUSA · Dentist workspace'}),
        h('span', {}, ['Questions? ', h('a', {class: 'plink', href: 'mailto:' + SUPPORT, text: SUPPORT})])])])])]);
    document.documentElement.classList.add('dpt-app');
    S.shell = {practice: practice, nav: nav, foot: foot, main: main, title: title, bell: bell, pub: pub};
  }

  function isNew(a) { return a.status === 'booked' && new Date(a.starts_at) > new Date() && new Date(a.created_at) > new Date(Date.now() - 7 * 864e5); }
  function needsMark(a) { return state(a) === 'unmarked' && new Date(a.starts_at) > new Date(Date.now() - 14 * 864e5); }
  // What is waiting on the office: new bookings, past visits to mark, reviews to answer.
  function attention() {
    var d = S.d, out = [];
    var fresh = appts().filter(isNew).length, unmarked = appts().filter(needsMark).length;
    var noReply = d.reviews.filter(function (r) { return !r.reply && !r.hidden; }).length;
    if (fresh) out.push({n: fresh, tone: 'amber', title: 'New bookings', text: 'Booked in the last 7 days', route: 'inbox', sub: 'new'});
    if (unmarked) out.push({n: unmarked, tone: 'blue', title: 'Visits to mark', text: 'Mark past visits completed or no-show', route: 'inbox', sub: 'past'});
    if (noReply) out.push({n: noReply, tone: 'blue', title: 'Reviews to answer', text: 'Your reply shows in public', route: 'reviews', sub: '', pre: function () { S.revFilter = 'reply'; }});
    if (!d.settings.booking_enabled) out.push({n: 0, tone: 'red', title: 'Online booking is off', text: 'Patients cannot book you on DentistryUSA yet', route: 'settings', sub: 'booking'});
    return out;
  }
  function todoRows(items) {
    return items.map(function (x) {
      return h('div', {class: 'listrow'}, [pill(x.n ? String(x.n) : '!', x.tone),
        h('div', {class: 'grow'}, [h('b', {text: x.title}), h('small', {text: x.text})]),
        h('a', {class: 'plink', href: href(x.route, x.sub), 'aria-label': x.title + ': review', text: 'Review →', on: {click: function () { if (x.pre) x.pre(); closeDialog(); }}})]);
    });
  }

  function fillSide() {
    var d = S.d, prof = d.profile || {}, list = S.acct.listings, owner = d.role === 'owner';
    var label = (prof.practice_name || '').trim() || d.dentist;
    var kids = [h('div', {class: 'practice'}, [h('div', {class: 'mark', 'aria-hidden': 'true', text: initials(label)}),
      h('div', {}, [h('b', {text: label}), h('small', {text: (list.length > 1 ? list.length + ' listings' : d.city + ', FL') + ' · ' + (owner ? 'Owner' : 'Team')})])])];
    if (list.length > 1) {
      var sel = h('select', {id: 'plisting', 'aria-label': 'Listing'}, list.map(function (l) {
        return h('option', {value: l.npi, text: l.dentist + ' (' + l.city + ')'});
      }));
      sel.value = S.npi;
      sel.addEventListener('change', function () { S.npi = sel.value; S.cal = null; loadData(); });
      kids.push(sel);
    }
    put(S.shell.practice, kids);
    S.shell.pub.href = d.url;
    put(S.shell.foot, [avatar(prof.photo_path, d.dentist), h('div', {class: 'grow'}, [h('b', {text: d.dentist}), h('small', {text: S.acct.email})]),
      h('button', {type: 'button', class: 'pb icon sm', 'aria-label': 'Account menu', text: '⌄', on: {click: accountMenu}})]);
    var todo = attention(), n = todo.reduce(function (s, x) { return s + x.n; }, 0), counts = {};
    todo.forEach(function (x) { counts[x.route] = (counts[x.route] || 0) + x.n; });
    put(S.shell.bell, [icon('bell'), n ? h('span', {class: 'num', text: String(n)}) : null]);
    S.shell.bell.setAttribute('aria-label', 'Notifications' + (n ? ', ' + n + ' to review' : ''));
    Array.prototype.forEach.call(S.shell.nav.querySelectorAll('a'), function (a) {
      var r = a.getAttribute('data-r'), c = a.querySelector('.count'), k = r === 'settings' ? 0 : counts[r] || 0;
      if (r === S.route) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      c.hidden = !k;
      c.textContent = k;
      c.setAttribute('aria-label', k + ' to review');
    });
  }
  function notifications() {
    var todo = attention();
    openDialog('Notifications', todo.length ? todoRows(todo) : [h('p', {class: 'muted', text: 'You are all caught up.'})], 'drawer');
  }
  function accountMenu() {
    var d = S.d;
    openDialog('Practice account', [
      h('div', {class: 'row nowrap'}, [avatar((d.profile || {}).photo_path, d.dentist, 'lg'), h('div', {class: 'grow'}, [h('b', {text: d.dentist}), h('br'), h('small', {text: S.acct.email})])]),
      h('p', {class: 'muted', text: d.role === 'owner' ? 'You own this listing.' : 'You are on this listing’s team.'}),
      h('div', {class: 'stack'}, [lb(href('settings', 'users'), 'Users & permissions'), lb(href('settings', 'account'), 'Account'),
        h('a', {class: 'pb', href: d.url, target: '_blank', rel: 'noopener', text: 'View public profile'})]),
      h('p', {}, [signOutBtn()])], 'drawer');
  }

  // ---------------------------------------------------------------- parts of a page
  function head(title, sub, actions) {
    return h('div', {class: 'page-head'}, [h('div', {}, [h('div', {class: 'eyebrow', text: 'Practice workspace'}), h('h1', {tabindex: '-1', text: title}), sub ? h('p', {text: sub}) : null]),
      actions && actions.length ? h('div', {class: 'actions'}, actions) : null]);
  }
  function card(title, body, act, cls) {
    return h('section', {class: 'card' + (cls ? ' ' + cls : '')}, [h('div', {class: 'cardhead'}, [h('h2', {text: title}), act || null])].concat(body));
  }
  function kcard(label, value, sub, ic) {
    return h('div', {class: 'card kcard'}, [h('span', {class: 'symbol'}, [icon(ic)]), h('div', {class: 'metric-label', text: label}),
      h('div', {class: 'metric', text: String(value)}), h('div', {class: 'ksub', text: sub})]);
  }
  function pill(text, tone) { return h('span', {class: 'pill' + (tone ? ' ' + tone : ''), text: text}); }
  function lb(to, kids, cls) { return h('a', {class: cls || 'pb', href: to}, typeof kids === 'string' ? [kids] : kids); }
  function table(heads, rows) {
    return h('div', {class: 'tablewrap'}, [h('table', {class: 'dtable'}, [
      h('thead', {}, [h('tr', {}, heads.map(function (t) { return h('th', {scope: 'col'}, [t || h('span', {class: 'sr', text: 'Open'})]); }))]), h('tbody', {}, rows)])]);
  }
  function empty(title, text, ic) { return h('div', {class: 'pempty'}, [icon(ic || 'inbox'), h('h3', {text: title}), h('p', {text: text})]); }
  function divider() { return h('div', {class: 'divider'}); }
  function statline(label, value) { return h('div', {class: 'statline'}, [h('span', {text: label}), h('b', {text: String(value)})]); }
  function fieldEl(label, input, full, hint) { return h('label', {class: 'field' + (full ? ' full' : '')}, [label, input, hint || null]); }
  function switchEl(on, label, change) {
    var box = h('input', {type: 'checkbox', checked: on, 'aria-label': label});
    box.addEventListener('change', function () { change(box.checked, box); });
    return h('label', {class: 'switch'}, [box, h('span', {})]);
  }
  function setRow(title, text, control) {
    return h('div', {class: 'settings-row'}, [h('div', {}, [h('h3', {text: title}), text ? h('p', {text: text}) : null]), control]);
  }
  var toastT = null;
  function toast(text) {
    var old = document.querySelector('.ptoast');
    if (old) old.remove();
    var n = h('div', {class: 'ptoast', role: 'status', text: text});
    (dlg && dlg.open ? dlg : root).appendChild(n);   // an open dialog is drawn over the rest of the page
    clearTimeout(toastT);
    toastT = setTimeout(function () { n.remove(); }, Math.min(9000, 3200 + text.length * 40));
  }

  // ---------------------------------------------------------------- dialog and drawer
  var dlg = null, dlgOpener = null;
  // kind: 'drawer' slides in from the right (an appointment, notifications); true is a wide dialog.
  function openDialog(title, body, kind) {
    if (!dlg || !root.contains(dlg)) {
      dlg = h('dialog', {'aria-labelledby': 'pdlgH'});
      dlg.addEventListener('close', function () { if (dlgOpener && document.contains(dlgOpener)) dlgOpener.focus(); });
      dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
      root.appendChild(dlg);
    }
    if (!dlg.open) dlgOpener = document.activeElement;
    dlg.className = 'pdlg' + (kind === 'drawer' ? ' drawer' : kind ? ' wide' : '');
    put(dlg, [h('div', {class: 'pdlg-head'}, [h('h2', {id: 'pdlgH', text: title}),
      h('button', {type: 'button', class: 'x', 'aria-label': 'Close', text: '×', on: {click: function () { dlg.close(); }}})]),
      h('div', {class: 'pdlg-body'}, body)]);
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
    return dlg;
  }
  function closeDialog() { if (dlg && dlg.open) dlg.close(); }

  // ---------------------------------------------------------------- Home
  function monthOf(iso) { return dayKey(new Date(iso)).slice(0, 7); }
  function prevMonth(m) { return addDays(m + '-01', -1).slice(0, 7); }
  function isNewPatient(a) { return a.patient_type === 'new'; }
  function viewHome() {
    var d = S.d, now = new Date(), t = today(), list = appts();
    var hour = Math.floor(minOfDay(now) / 60);
    var hello = (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening') + ', ' + d.dentist;
    var m = t.slice(0, 7), cur = list.filter(function (a) { return monthOf(a.created_at) === m; });
    var before = list.filter(function (a) { return monthOf(a.created_at) === prevMonth(m); }).length;
    var newN = cur.filter(isNewPatient).length;
    var diff = before ? Math.round((cur.length - before) / before * 100) : null;
    var shown = d.reviews.filter(function (r) { return !r.hidden; });
    var avg = shown.length ? shown.reduce(function (s, r) { return s + r.rating; }, 0) / shown.length : 0;
    var todo = attention(), waiting = todo.reduce(function (s, x) { return s + x.n; }, 0);
    var live = list.filter(function (a) { return a.status === 'booked'; });
    var todays = live.filter(function (a) { return dayKey(new Date(a.starts_at)) === t; });
    var next = live.filter(function (a) { return new Date(a.starts_at) > now; })[0];
    var cl = checklist(), done = cl.filter(function (x) { return x[0]; }).length, pct = Math.round(done / cl.length * 100);
    return [
      head(hello, longDate(now.toISOString()) + ' · Here is what needs your attention today.',
        [lb(href('calendar'), 'View calendar'), lb(href('inbox'), [icon('inbox'), 'Open inbox'], 'pb primary')]),
      h('div', {class: 'grid kgrid'}, [
        kcard('Bookings this month', cur.length, diff === null ? 'None the month before' : (diff >= 0 ? '↑ ' : '↓ ') + Math.abs(diff) + '% vs. last month', 'calendar'),
        kcard('New patients', newN, cur.length ? Math.round(newN / cur.length * 100) + '% of this month’s bookings' : 'No bookings yet this month', 'users'),
        kcard('Needs attention', waiting, waiting ? 'Bookings, visits and reviews' : 'Nothing waiting on you', 'inbox'),
        kcard('Patient rating', shown.length ? avg.toFixed(1) : '–', shown.length ? plural(shown.length, 'review') : 'No reviews yet', 'star')]),
      h('div', {class: 'grid two'}, [
        card('Booking readiness', [
          h('div', {class: 'row between end'}, [h('div', {}, [h('div', {class: 'bignum'}, [done + ' ', h('span', {text: 'of ' + cl.length})]),
            h('p', {class: 'muted', text: 'Steps done to be found and booked online'})]), pill(pct + '% ready', pct === 100 ? 'green' : 'amber')]),
          h('div', {class: 'bar', role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': 'Booking readiness'},
            [h('span', {class: 'done', style: 'width:' + pct + '%'}), h('span', {class: 'wait', style: 'width:' + (100 - pct) + '%'})]),
          h('div', {class: 'plegend'}, cl.map(function (x) {
            return h('div', {class: 'row between'}, [h('span', {}, [h('i', {class: 'dot ' + (x[0] ? 'done' : 'wait'), 'aria-hidden': 'true'}), x[1]]),
              x[0] ? h('b', {text: 'Done'}) : h('a', {class: 'plink', href: x[2], 'aria-label': x[1], text: 'Do this →'})]);
          }))], lb(href('providers', 'profile'), 'Edit profile', 'pb sm')),
        card('Action center', todo.length ? todoRows(todo) : [h('p', {class: 'muted', text: 'Nothing is waiting on you.'})])]),
      h('div', {class: 'grid two sectiongap'}, [
        card('Booking performance', [monthChart()], lb(href('performance'), 'View report', 'pb sm')),
        card('Today’s schedule', [todays.length ? apptList(todays, false)
          : h('p', {class: 'muted', text: 'No appointments today.' + (next ? ' Next: ' + name(next) + ', ' + whenText(next.starts_at) + '.' : '')})],
          lb(href('calendar'), 'Full schedule', 'pb sm'))])];
  }
  function checklist() {
    var d = S.d, p = d.profile || {};
    return [[!!p.photo_path, 'Add a photo', href('providers', 'profile')], [!!(p.about || '').trim(), 'Write a short About', href('settings')],
            [(p.insurances || []).length > 0, 'List the insurance you take', href('settings', 'insurance')],
            [(p.languages || []).length > 0, 'Add the languages you speak', href('providers', 'profile')],
            [(p.services || []).length > 0, 'List your services', href('providers', 'profile')],
            [d.hours.length > 0, 'Set your opening hours', href('settings', 'availability')],
            [d.settings.booking_enabled, 'Turn on online booking', href('settings', 'booking')]];
  }
  // Bookings made in each of the last seven months, new and existing patients side by side.
  function monthChart() {
    var months = [], m = today().slice(0, 7), i;
    for (i = 0; i < 7; i++) { months.unshift(m); m = prevMonth(m); }
    var rows = months.map(function (k) {
      var l = appts().filter(function (a) { return monthOf(a.created_at) === k; }), n = l.filter(isNewPatient).length;
      return [k + '-01', n, l.length - n];
    });
    var max = Math.max.apply(null, rows.map(function (r) { return Math.max(r[1], r[2], 1); }));
    return h('div', {}, [
      h('div', {class: 'mchart', role: 'img', 'aria-label': 'Bookings made per month. ' + rows.map(function (r) { return keyText(r[0], {month: 'long'}) + ': ' + (r[1] + r[2]); }).join(', ')},
        rows.map(function (r) {
          return h('div', {class: 'chartcol', title: keyText(r[0], {month: 'long', year: 'numeric'}) + ': ' + r[1] + ' new, ' + r[2] + ' existing'}, [
            h('div', {class: 'bars'}, [h('i', {style: 'height:' + r[1] / max * 100 + '%'}), h('i', {style: 'height:' + r[2] / max * 100 + '%'})]),
            h('small', {text: keyText(r[0], {month: 'short'})})]);
        })),
      h('div', {class: 'chartkey'}, [h('span', {}, [h('i', {class: 'dot new', 'aria-hidden': 'true'}), 'New patients']), h('span', {}, [h('i', {class: 'dot old', 'aria-hidden': 'true'}), 'Existing patients'])])]);
  }

  // A list of appointments; each opens its details.
  function apptList(list, withDate) {
    return h('div', {class: 'apptlist'}, list.map(function (a) {
      return h('button', {type: 'button', class: 'listrow', on: {click: function () { apptDialog(a.id); }}}, [
        h('b', {class: 'when'}, [withDate ? h('small', {text: keyText(dayKey(new Date(a.starts_at)))}) : null, timeText(a.starts_at)]),
        h('span', {class: 'pav sm', 'aria-hidden': 'true', text: initials(name(a))}),
        h('span', {class: 'grow'}, [h('b', {text: name(a)}), h('small', {text: a.reason + ' · ' + (isNewPatient(a) ? 'New patient' : 'Existing patient')})]),
        stateBadge(a)]);
    }));
  }

  // ---------------------------------------------------------------- Calendar
  function toMin(hhmm) { var p = hhmm.split(':'); return +p[0] * 60 + (+p[1]); }
  // Time off on one day, as minutes from midnight.
  function offOn(k) {
    var out = [];
    S.d.time_off.forEach(function (o) {
      var sk = dayKey(new Date(o.starts_at)), ek = dayKey(new Date(o.ends_at));
      var em = minOfDay(new Date(o.ends_at));
      if (em === 0) { ek = addDays(ek, -1); em = 1440; }
      if (k < sk || k > ek) return;
      out.push({from: k === sk ? minOfDay(new Date(o.starts_at)) : 0, to: k === ek ? em : 1440, label: o.label, off: o});
    });
    return out;
  }
  // How each kind of appointment is drawn on the calendar.
  var EVENT = {booked: 'appointment', completed: 'completed', unmarked: 'requested', no_show: 'noshow', cancelled: 'cancelled'};
  function viewCalendar() {
    var t = today(), d = S.d;
    if (!S.cal) S.cal = {date: t, month: t.slice(0, 7), appts: true, open: true, off: true, q: ''};
    var c = S.cal, week = S.sub === 'week';
    var monday = addDays(c.date, -((weekday(c.date) + 6) % 7));
    var days = week ? [0, 1, 2, 3, 4, 5, 6].map(function (i) { return addDays(monday, i); }) : [c.date];
    function show(k, id) { c.date = k; c.month = k.slice(0, 7); again(id); }
    function check(label, key, obj) {
      var id = 'calshow-' + key, box = h('input', {type: 'checkbox', id: id, checked: obj[key]});
      box.addEventListener('change', function () { obj[key] = box.checked; again(id); });
      return h('label', {class: 'checkrow'}, [box, label]);
    }

    // the month beside the calendar: pick a day
    var first = c.month + '-01', start = addDays(first, -weekday(first)), busy = {};
    appts().forEach(function (a) { if (a.status === 'booked') busy[dayKey(new Date(a.starts_at))] = 1; });
    var cells = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(function (x) { return h('small', {'aria-hidden': 'true', text: x}); });
    for (var i = 0; i < 42; i++) (function (k) {
      cells.push(h('button', {type: 'button', id: 'md-' + k, 'aria-pressed': String(k === c.date),
        class: (k === c.date ? 'selected ' : '') + (k.slice(0, 7) !== c.month ? 'off ' : '') + (k === t ? 'today ' : '') + (busy[k] ? 'has' : ''),
        'aria-label': keyText(k, {weekday: 'long', month: 'long', day: 'numeric'}) + (busy[k] ? ', has appointments' : ''), text: String(+k.slice(8)),
        on: {click: function () { show(k, 'md-' + k); }}}));
    })(addDays(start, i));
    function month(n, id) { c.month = n < 0 ? prevMonth(c.month) : addDays(c.month + '-28', 7).slice(0, 7); again(id); }
    var aside = h('aside', {class: 'card calaside'}, [
      h('div', {class: 'row between nowrap'}, [
        h('button', {type: 'button', class: 'pb sm', id: 'calMprev', 'aria-label': 'Previous month', text: '‹', on: {click: function () { month(-1, 'calMprev'); }}}),
        h('b', {'aria-live': 'polite', text: keyText(first, {month: 'long', year: 'numeric'})}),
        h('button', {type: 'button', class: 'pb sm', id: 'calMnext', 'aria-label': 'Next month', text: '›', on: {click: function () { month(1, 'calMnext'); }}})]),
      h('div', {class: 'minical'}, cells), divider(),
      h('h3', {text: 'Time zone'}), h('p', {class: 'muted small', text: TZ_NAME[tz()] || tz()}), divider(),
      h('h3', {text: 'Display on calendar'}), check('Appointments', 'appts', c), check('Opening hours', 'open', c), check('Time off', 'off', c),
      check('Cancelled appointments', 'showCancelled', S), divider(),
      h('h3', {text: 'Provider'}), h('p', {class: 'muted small', text: d.dentist + (d.credential ? ', ' + d.credential : '')})]);

    // the grid: a column of times, then one column per day
    var gridBox = h('div', {class: 'cal-scroll'});
    function drawGrid() {
      var q = c.q.trim().toLowerCase();
      var list = !c.appts ? [] : appts().filter(function (a) {
        return days.indexOf(dayKey(new Date(a.starts_at))) >= 0 && (S.showCancelled || a.status !== 'cancelled') && (!q || name(a).toLowerCase().indexOf(q) >= 0);
      });
      var from = 8 * 60, to = 18 * 60;
      d.hours.forEach(function (x) { from = Math.min(from, toMin(x.start)); to = Math.max(to, toMin(x.end)); });
      list.forEach(function (a) { var m = minOfDay(new Date(a.starts_at)); from = Math.min(from, m); to = Math.max(to, m + a.minutes); });
      from = Math.floor(from / 60) * 60; to = Math.min(1440, Math.ceil(to / 60) * 60);
      var PX = 50 / 30, height = (to - from) * PX;   // half an hour is 50 pixels tall
      function box(a, b) {
        a = Math.max(a, from); b = Math.min(b, to);
        return b > a ? 'top:' + ((a - from) * PX + 2) + 'px;height:' + Math.max(21, (b - a) * PX - 4) + 'px' : null;
      }
      var grid = h('div', {class: 'calendar' + (week ? ' week' : ''), style: 'grid-template-columns:62px repeat(' + days.length + ',minmax(' + (week ? '125px' : '0') + ',1fr))'});
      grid.appendChild(h('div', {class: 'timehead'}, [h('small', {text: tz() === 'America/Chicago' ? 'CT' : 'ET'})]));
      days.forEach(function (k) {
        grid.appendChild(h('div', {class: 'colhead' + (k === t ? ' today' : '')}, week
          ? [h('span', {}, [h('b', {text: keyText(k, {weekday: 'short'})}), ' ' + keyText(k, {month: 'short', day: 'numeric'})])]
          : [avatar((d.profile || {}).photo_path, d.dentist, 'sm'), h('span', {}, [h('b', {text: d.dentist}), ' · ' + keyText(k, {weekday: 'long', month: 'short', day: 'numeric'})])]));
      });
      var line = h('div', {class: 'timeline', style: 'height:' + height + 'px', 'aria-hidden': 'true'});
      for (var m = from; m < to; m += 30) line.appendChild(h('span', {class: 'timelabel', style: 'top:' + (m - from) * PX + 'px', text: minText(m)}));
      grid.appendChild(line);
      days.forEach(function (k) {
        var col = h('div', {class: 'daycol' + (k === t ? ' today' : ''), style: 'height:' + height + 'px'});
        if (c.open) d.hours.filter(function (x) { return x.weekday === weekday(k); }).forEach(function (x) {
          var s = box(toMin(x.start), toMin(x.end));
          if (s) col.appendChild(h('div', {class: 'event availability', style: s}, [h('b', {text: d.settings.booking_enabled ? 'Open for booking' : 'Opening hours'}),
            minText(toMin(x.start)) + ' – ' + minText(toMin(x.end))]));
        });
        if (c.off) offOn(k).forEach(function (o) {
          var s = box(o.from, o.to);
          if (s) col.appendChild(h('button', {type: 'button', class: 'event out', style: s, on: {click: function () { offDialog(o.off); }}},
            [h('b', {text: o.label || 'Time off'}), o.from === 0 && o.to === 1440 ? 'All day' : minText(o.from) + ' – ' + minText(o.to)]));
        });
        list.filter(function (a) { return dayKey(new Date(a.starts_at)) === k; }).forEach(function (a) {
          var s0 = minOfDay(new Date(a.starts_at)), s = box(s0, s0 + a.minutes);
          if (s) col.appendChild(h('button', {type: 'button', class: 'event ' + EVENT[state(a)], style: s,
            'aria-label': name(a) + ', ' + keyText(k, {weekday: 'long', month: 'long', day: 'numeric'}) + ' at ' + timeText(a.starts_at) + ', ' + STATE_TEXT[state(a)],
            on: {click: function () { apptDialog(a.id); }}}, [h('b', {text: name(a)}), h('span', {text: timeText(a.starts_at) + ' – ' + minText(s0 + a.minutes)}), h('span', {text: a.reason})]));
        });
        grid.appendChild(col);
      });
      put(gridBox, [grid]);
    }

    var title = week ? keyText(days[0], {month: 'short', day: 'numeric'}) + ' – ' + keyText(days[6], {month: 'short', day: 'numeric', year: 'numeric'})
                     : keyText(c.date, {weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'});
    function step(n, id) { show(addDays(c.date, n * (week ? 7 : 1)), id); }
    var search = h('input', {type: 'search', id: 'calq', placeholder: 'Search patient', 'aria-label': 'Search patient on the calendar', value: c.q});
    search.addEventListener('input', function () { c.q = search.value; drawGrid(); });
    var add = h('select', {id: 'caladd', 'aria-label': 'Add to the calendar'}, [['', '+ Add'], ['busy', 'Busy block'], ['out', 'Out of office'], ['hours', 'Opening hours']].map(function (o) {
      return h('option', {value: o[0], text: o[1]});
    }));
    add.addEventListener('change', function () {
      var v = add.value;
      add.value = '';
      if (v === 'hours') location.hash = href('settings', 'availability');
      else if (v) timeOffDialog({date: c.date, allDay: v === 'out', title: v === 'out' ? 'Out of office' : 'Busy block'});
    });
    var tools = h('div', {class: 'caltoolbar'}, [h('h2', {'aria-live': 'polite', text: title}),
      h('button', {type: 'button', class: 'pb sm', id: 'calToday', text: 'Today', on: {click: function () { show(t, 'calToday'); }}}),
      h('button', {type: 'button', class: 'pb sm', id: 'calPrev', 'aria-label': week ? 'Previous week' : 'Previous day', text: '‹', on: {click: function () { step(-1, 'calPrev'); }}}),
      h('button', {type: 'button', class: 'pb sm', id: 'calNext', 'aria-label': week ? 'Next week' : 'Next day', text: '›', on: {click: function () { step(1, 'calNext'); }}}),
      search, add]);
    var legend = h('div', {class: 'callegend', 'aria-hidden': 'true'}, [['appointment', 'Confirmed'], ['completed', 'Completed'], ['requested', 'Not marked'],
      ['cancelled', 'Cancelled or no-show'], ['availability', 'Opening hours'], ['out', 'Time off']].map(function (x) { return h('span', {}, [h('i', {class: 'event ' + x[0]}), x[1]]); }));
    drawGrid();
    return [head('Calendar', 'Appointments, opening hours and time off for ' + d.dentist + '.', [
        h('a', {class: 'pb' + (week ? '' : ' on'), href: href('calendar'), 'aria-current': week ? null : 'page', text: 'Day view'}),
        h('a', {class: 'pb' + (week ? ' on' : ''), href: href('calendar', 'week'), 'aria-current': week ? 'page' : null, text: 'Week view'}),
        h('button', {type: 'button', class: 'pb primary', on: {click: function () { timeOffDialog({date: c.date}); }}}, [icon('plus'), 'Add time off'])]),
      h('div', {class: 'calwrap'}, [aside, h('section', {class: 'card calarea'}, [tools, gridBox, legend])])];
  }
  // One block of time off, opened from the calendar.
  function offDialog(o) {
    var e = h('p', {class: 'err', role: 'alert', hidden: true});
    openDialog(o.label || 'Time off', [h('p', {text: offText(o)}), h('p', {class: 'muted', text: 'Patients cannot book during time off. Appointments already booked stay booked.'}), e,
      h('p', {class: 'actions'}, [h('button', {type: 'button', class: 'btn ghost', text: 'Remove time off', on: {click: function (ev) {
        ev.target.disabled = true;
        rpc('delete_time_off', {p_id: o.id}).then(function () { closeDialog(); return loadData('Time off removed.', true); })
          .catch(function (x) { ev.target.disabled = false; e.textContent = x.message; e.hidden = false; });
      }}})])]);
  }

  // ---------------------------------------------------------------- one appointment
  function apptDialog(id, msg) {
    var a = appts().filter(function (x) { return x.id === id; })[0];
    if (!a) return closeDialog();
    var s = state(a), now = new Date(), upcoming = a.status === 'booked' && new Date(a.starts_at) > now;
    var markable = a.status === 'booked' && new Date(a.starts_at) <= new Date(now.getTime() + 3600e3);
    var others = appts().filter(function (x) { return patientKey(x) === patientKey(a) && x.id !== a.id; });
    var noteBox = h('textarea', {id: 'pnote', rows: '3', maxlength: '1000'});
    noteBox.value = a.practice_note || '';
    var noteMsg = h('span', {class: 'hint', 'aria-live': 'polite'});
    var bErr = h('p', {class: 'err', role: 'alert', tabindex: '-1', hidden: true});
    var moveBox = h('div', {class: 'movebox', hidden: true});
    function fail(e) { bErr.textContent = e.message; bErr.hidden = false; bErr.focus(); }
    function after(text) { return loadData(null, true).then(function () { apptDialog(id, text); }); }
    var actions = [];
    if (upcoming) {
      actions.push(h('button', {type: 'button', class: 'btn', text: 'Move', on: {click: function () { openMove(a, moveBox, fail, after); }}}));
      actions.push(h('button', {type: 'button', class: 'btn ghost', text: 'Cancel appointment', on: {click: function (e) {
        if (!confirm('Cancel ' + name(a) + '’s appointment on ' + whenText(a.starts_at) + '?\n\nThe patient is not told automatically. Please call or email them.')) return;
        e.target.disabled = true;
        rpc('dentist_cancel', {p_id: a.id}).then(function (ok) {
          if (!ok) throw new Error('This appointment can no longer be cancelled.');
          return after('Cancelled. Please let ' + a.first_name + ' know.');
        }).catch(function (x) { e.target.disabled = false; fail(x); });
      }}}));
    }
    if (markable) {
      var mark = function (val, text) {
        return function (e) {
          e.target.disabled = true;
          rpc('portal_set_attendance', {p_id: a.id, p_attendance: val}).then(function () { return after(text); })
            .catch(function (x) { e.target.disabled = false; fail(x); });
        };
      };
      if (s !== 'completed') actions.push(h('button', {type: 'button', class: 'btn ghost', text: 'Mark completed', on: {click: mark('completed', 'Marked as completed.')}}));
      if (s !== 'no_show') actions.push(h('button', {type: 'button', class: 'btn ghost', text: 'Mark no-show', on: {click: mark('no_show', 'Marked as a no-show.')}}));
      if (a.attendance) actions.push(h('button', {type: 'button', class: 'linkish', text: 'Clear the mark', on: {click: mark(null, 'Mark cleared.')}}));
    }
    var facts = [['When', whenText(a.starts_at) + ' (' + a.minutes + ' min)'], ['Reason', a.reason],
      ['Patient', (a.patient_type === 'new' ? 'New patient' : 'Existing patient') + (a.booked_for === 'someone_else' ? ', booked by someone else' : '')],
      ['Date of birth', dobText(a.date_of_birth)], ['Phone', h('a', {href: 'tel:+1' + a.phone, text: phoneText(a.phone)})],
      ['Email', h('a', {href: 'mailto:' + a.email, text: a.email})],
      a.note ? ['Patient’s note', a.note] : null,
      ['Booked', whenText(a.created_at) + (a.rescheduled_at ? ' · moved ' + whenText(a.rescheduled_at) : '')],
      a.rating ? ['Review', starsEl(a.rating)] : null].filter(Boolean);
    openDialog(name(a), [msg ? h('p', {class: 'ok', role: 'status', text: msg}) : null,
      h('p', {}, [stateBadge(a)]),
      h('dl', {class: 'facts'}, facts.reduce(function (acc, f) { return acc.concat([h('dt', {text: f[0]}), h('dd', {}, [f[1]])]); }, [])),
      bErr, actions.length ? h('p', {class: 'actions'}, actions) : null, moveBox,
      h('form', {class: 'pnoteform', on: {submit: function (e) {
        e.preventDefault();
        noteMsg.textContent = 'Saving…';
        rpc('portal_note', {p_id: a.id, p_note: noteBox.value}).then(function () {
          a.practice_note = noteBox.value.trim();
          noteMsg.textContent = 'Saved.';
        }).catch(function (x) { noteMsg.textContent = ''; fail(x); });
      }}}, [h('label', {for: 'pnote', text: 'Private note (only your office sees it)'}), noteBox,
            h('p', {class: 'actions'}, [h('button', {type: 'submit', class: 'btn ghost sm', text: 'Save note'}), noteMsg])]),
      others.length ? h('div', {}, [h('h3', {text: 'Other visits by ' + a.first_name}), apptList(others.slice(-6).reverse(), true)]) : null
    ], 'drawer');
  }

  // Pick a new time for an appointment (the same open times patients see).
  function openMove(a, box, fail, after) {
    box.hidden = false;
    put(box, [h('p', {class: 'muted', text: 'Loading open times…'})]);
    rpc('portal_open_slots', {p_id: a.id}).then(function (o) {
      if (!o.enabled || !o.slots.length) {
        put(box, [h('p', {text: o.enabled ? 'There are no open times to move to. Change your hours or time off first.'
                                         : 'Moving needs online booking on (Availability). You can still cancel and call the patient.'})]);
        return;
      }
      var byDay = {}, order = [];
      o.slots.forEach(function (iso) { var k = dayKey(new Date(iso)); if (!byDay[k]) { byDay[k] = []; order.push(k); } byDay[k].push(iso); });
      var sel = h('select', {id: 'pmoveday'}, order.map(function (k) { return h('option', {value: k, text: keyText(k, {weekday: 'long', month: 'long', day: 'numeric'}) + ' (' + byDay[k].length + ')'}); }));
      var times = h('div', {class: 'times'});
      var go = h('button', {type: 'button', class: 'btn', disabled: true, text: 'Choose a time'}), chosen = null;
      function show() {
        put(times, byDay[sel.value].map(function (iso) {
          return h('button', {type: 'button', class: 'slot', 'aria-pressed': iso === chosen ? 'true' : 'false', text: timeText(iso), on: {click: function () {
            chosen = iso; go.disabled = false; go.textContent = 'Move to ' + whenText(iso); show();
          }}});
        }));
      }
      sel.addEventListener('change', function () { chosen = null; go.disabled = true; go.textContent = 'Choose a time'; show(); });
      go.addEventListener('click', function () {
        go.disabled = true;
        rpc('portal_reschedule', {p_id: a.id, p_new_start: chosen}).then(function (r) {
          return after('Moved to ' + whenText(r.starts_at) + '. The patient is not told automatically. Please let them know.');
        }).catch(function (x) { go.disabled = false; fail(x); if (x.hint === 'slot_unavailable') openMove(a, box, fail, after); });
      });
      put(box, [h('h3', {text: 'Move to'}), h('p', {}, [h('label', {for: 'pmoveday', text: 'Day'}), sel]), times, h('p', {class: 'actions'}, [go])]);
      show();
      sel.focus();
    }).catch(function (x) { box.hidden = true; fail(x); });
  }

  // ---------------------------------------------------------------- Inbox
  var INBOX = [['', 'All'], ['new', 'New bookings'], ['moved', 'Reschedules'], ['cancelled', 'Cancellations'], ['past', 'Past visits']];
  function inInbox(a, tab) {
    var up = a.status === 'booked' && ends(a) >= new Date();
    return tab === 'new' ? isNew(a) : tab === 'moved' ? up && !!a.rescheduled_at : tab === 'cancelled' ? a.status === 'cancelled'
         : tab === 'past' ? a.status === 'booked' && !up : true;
  }
  // When a booking last changed: made, moved or cancelled.
  function updated(a) {
    return Math.max.apply(null, [a.created_at, a.rescheduled_at, a.cancelled_at].filter(Boolean).map(function (x) { return new Date(x).getTime(); }));
  }
  function ago(ms) {
    var m = Math.round((Date.now() - ms) / 60000);
    return m < 1 ? 'Just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : m < 14 * 1440 ? Math.round(m / 1440) + 'd ago' : dateText(new Date(ms).toISOString());
  }
  function activity(a) {
    if (a.status === 'cancelled') return pill('Cancellation', 'red');
    if (state(a) === 'unmarked') return pill('Needs marking', 'amber');
    if (isNew(a)) return pill('New booking', 'amber');
    if (a.rescheduled_at && ends(a) >= new Date()) return pill('Rescheduled', 'blue');
    return h('small', {text: 'All caught up'});
  }
  function viewInbox() {
    var tab = INBOX.some(function (x) { return x[0] === S.sub; }) ? S.sub : '', all = appts();
    var mine = all.filter(function (a) { return inInbox(a, tab); });
    var search = h('input', {type: 'search', class: 'search', id: 'aq', placeholder: 'Search by patient name, phone or email', 'aria-label': 'Search bookings', value: S.q});
    var count = h('small', {'aria-live': 'polite'}), body = h('div', {});
    var sort = h('button', {type: 'button', class: 'pb sm', on: {click: function () { S.newest = !S.newest; draw(); }}});
    function draw() {
      var q = S.q.trim().toLowerCase(), digits = q.replace(/\D/g, '');
      var l = mine.filter(function (a) {
        return !q || name(a).toLowerCase().indexOf(q) >= 0 || a.email.toLowerCase().indexOf(q) >= 0 || (digits.length >= 3 && a.phone.indexOf(digits) >= 0);
      });
      l.sort(function (x, y) { return (updated(y) - updated(x)) * (S.newest ? 1 : -1); });
      count.textContent = plural(l.length, 'booking');
      sort.textContent = 'Last updated ' + (S.newest ? '↓' : '↑');
      sort.setAttribute('aria-label', 'Sort by last updated, ' + (S.newest ? 'newest first' : 'oldest first'));
      if (!l.length) {
        return put(body, [empty(q ? 'No matching bookings' : 'Nothing here yet', q ? 'Try another name, phone number or email.'
          : tab === 'new' ? 'Bookings made in the last 7 days show here.' : 'Bookings from your DentistryUSA profile show here.')]);
      }
      put(body, [table(['Updated', 'Patient', 'Appointment', 'Reason', 'Status', 'Activity', ''], l.slice(0, 200).map(function (a) {
        return h('tr', {class: 'rowlink', on: {click: function (e) { if (!e.target.closest('button,a')) apptDialog(a.id); }}}, [
          h('td', {text: ago(updated(a))}),
          h('td', {}, [h('b', {text: name(a)}), h('br'), h('small', {text: isNewPatient(a) ? 'New patient' : 'Existing patient'})]),
          h('td', {}, [dateText(a.starts_at), h('br'), h('small', {text: timeText(a.starts_at)})]),
          h('td', {class: 'wrap', text: a.reason}), h('td', {}, [stateBadge(a)]), h('td', {}, [activity(a)]),
          h('td', {}, [h('button', {type: 'button', class: 'pb sm', 'aria-label': 'Open ' + name(a) + ', ' + whenText(a.starts_at), text: '›', on: {click: function () { apptDialog(a.id); }}})])]);
      })), l.length > 200 ? h('p', {class: 'muted small', text: 'Showing the first 200. Search to find others.'}) : null]);
    }
    search.addEventListener('input', function () { S.q = search.value; draw(); });
    draw();
    return [head('Inbox', 'New bookings, changes and past visits in one place.', [lb(href('calendar'), [icon('calendar'), 'Open calendar'])]),
      h('div', {class: 'split'}, [
        h('nav', {class: 'card subnav', 'aria-label': 'Inbox'}, INBOX.map(function (x) {
          return h('a', {href: href('inbox', x[0]), 'aria-current': x[0] === tab ? 'page' : null}, [x[1], h('span', {text: String(all.filter(function (a) { return inInbox(a, x[0]); }).length)})]);
        })),
        h('section', {class: 'card'}, [
          h('div', {class: 'toolbar'}, [search, h('button', {type: 'button', class: 'pb', text: 'Clear', on: {click: function () { S.q = search.value = ''; draw(); search.focus(); }}})]),
          h('div', {class: 'row between gapb'}, [count, sort]), body, divider(),
          h('div', {class: 'row between'}, [h('span', {class: 'muted small', text: tab === 'past' ? 'Open a past visit to mark it completed or a no-show. Only completed visits can be reviewed by the patient.'
            : 'Looking for one patient’s visits?'}), lb(href('patients'), 'Go to patients', 'plink')])])])];
  }

  // ---------------------------------------------------------------- Patients
  function patients() {
    var by = {}, now = new Date();
    appts().forEach(function (a) {
      var k = patientKey(a), p = by[k];
      if (!p) p = by[k] = {key: k, first: a.first_name, last: a.last_name, dob: a.date_of_birth, visits: [], phone: a.phone, email: a.email};
      p.visits.push(a);
      p.phone = a.phone; p.email = a.email;   // the latest booking's contact details
    });
    return Object.keys(by).map(function (k) {
      var p = by[k];
      var past = p.visits.filter(function (a) { return a.status === 'booked' && new Date(a.starts_at) < now; });
      var up = p.visits.filter(function (a) { return a.status === 'booked' && new Date(a.starts_at) >= now; });
      p.lastVisit = past.length ? past[past.length - 1] : null;
      p.next = up.length ? up[0] : null;
      p.done = past.filter(function (a) { return a.attendance !== 'no_show'; }).length;
      p.noShows = past.filter(function (a) { return a.attendance === 'no_show'; }).length;
      return p;
    }).sort(function (x, y) { return (x.last + x.first).toLowerCase() < (y.last + y.first).toLowerCase() ? -1 : 1; });
  }
  function viewPatients() {
    var all = patients();
    var search = h('input', {type: 'search', class: 'search', id: 'pq', placeholder: 'Search patients', 'aria-label': 'Search patients', value: S.pq});
    var body = h('div', {}), count = h('small', {'aria-live': 'polite'});
    function draw() {
      var q = S.pq.trim().toLowerCase();
      var l = all.filter(function (p) { return !q || (p.first + ' ' + p.last + ' ' + p.email + ' ' + p.phone).toLowerCase().indexOf(q) >= 0; });
      count.textContent = plural(l.length, 'patient');
      if (!l.length) {
        return put(body, [empty(all.length ? 'No patients match' : 'No patients yet', all.length ? 'Try another name, phone number or email.' : 'Patients appear here once they book online.', 'users')]);
      }
      put(body, [table(['Patient', 'Date of birth', 'Phone', 'Visits', 'Last visit', 'Next visit'], l.map(function (p) {
        return h('tr', {}, [h('td', {}, [h('button', {type: 'button', class: 'linkish', text: p.first + ' ' + p.last, on: {click: function () { patientDialog(p); }}})]),
          h('td', {text: dobText(p.dob)}), h('td', {}, [h('a', {class: 'plink', href: 'tel:+1' + p.phone, text: phoneText(p.phone)})]),
          h('td', {text: String(p.done) + (p.noShows ? ' (' + plural(p.noShows, 'no-show') + ')' : '')}),
          h('td', {text: p.lastVisit ? dateText(p.lastVisit.starts_at) : '–'}),
          h('td', {text: p.next ? dateText(p.next.starts_at) : '–'})]);
      }))]);
    }
    search.addEventListener('input', function () { S.pq = search.value; draw(); });
    draw();
    return [head('Patients', 'Everyone who booked you on DentistryUSA, with their visits.'),
      h('section', {class: 'card'}, [h('div', {class: 'toolbar'}, [search, count]), body])];
  }
  function patientDialog(p) {
    openDialog(p.first + ' ' + p.last, [h('dl', {class: 'facts'}, [
      h('dt', {text: 'Date of birth'}), h('dd', {text: dobText(p.dob)}),
      h('dt', {text: 'Phone'}), h('dd', {}, [h('a', {href: 'tel:+1' + p.phone, text: phoneText(p.phone)})]),
      h('dt', {text: 'Email'}), h('dd', {}, [h('a', {href: 'mailto:' + p.email, text: p.email})]),
      h('dt', {text: 'Visits'}), h('dd', {text: p.done + ' completed or not marked' + (p.noShows ? ', ' + plural(p.noShows, 'no-show') : '')})]),
      h('h3', {text: 'Appointments'}), apptList(p.visits.slice().reverse(), true)], 'drawer');
  }

  // ---------------------------------------------------------------- Settings
  var SETTINGS = [['', 'Practice details'], ['availability', 'Hours & availability'], ['reasons', 'Visit reasons'], ['insurance', 'Insurance'],
                  ['booking', 'Booking link'], ['users', 'Users & permissions'], ['account', 'Account']];
  // The database saves the booking settings together and the profile together. These send
  // what is saved now, with only the patch changed. d: another of the account's listings.
  function saveAvail(patch, d) {
    d = d || S.d;
    var st = d.settings, v = function (k, cur) { return k in patch ? patch[k] : cur; };
    return rpc('save_availability', {p_npi: d.npi, p_enabled: v('enabled', st.booking_enabled), p_slot_minutes: v('slot', st.slot_minutes),
      p_min_notice_hours: v('notice', st.min_notice_hours), p_days_ahead: v('ahead', st.days_ahead), p_timezone: v('timezone', st.timezone),
      p_hours: v('hours', d.hours), p_accepting_new: v('accepting_new', st.accepting_new), p_reasons: v('reasons', st.reasons)})
      .then(function (r) { delete S.all[d.npi]; return r; });
  }
  function saveProf(patch) {
    var cur = S.d.profile || {}, v = function (k, none) { return k in patch ? patch[k] : cur[k] || none; };
    return rpc('save_profile', {p_npi: S.npi, p_profile: {photo_path: v('photo_path', null), practice_name: v('practice_name', ''), about: v('about', ''),
      education: v('education', ''), website: v('website', ''), languages: v('languages', []), insurances: v('insurances', []), services: v('services', [])}});
  }
  // A switch that saves as soon as it is flipped, and flips back if the save fails.
  function liveSwitch(on, label, save, done) {
    return switchEl(on, label, function (val, box) {
      box.disabled = true;
      save(val).then(function () { return loadData(done(val), true); })
        .catch(function (x) { box.disabled = false; box.checked = !val; toast(x.message); });
    });
  }
  function bookingSwitch(d) {
    d = d || S.d;
    return liveSwitch(d.settings.booking_enabled, 'Online booking for ' + d.dentist, function (val) {
      if (val && !d.hours.length) return Promise.reject(new Error('Add opening hours first, in Settings under Hours & availability.'));
      return saveAvail({enabled: val}, d);
    }, function (val) { return val ? 'Online booking is on. Patients can book open times.' : 'Online booking is off.'; });
  }
  function copyBtn(box) {
    return h('button', {type: 'button', class: 'pb', text: 'Copy link', on: {click: function () {
      box.select();
      (navigator.clipboard ? navigator.clipboard.writeText(box.value) : Promise.reject()).then(function () { toast('Link copied.'); },
        function () { toast(document.execCommand && document.execCommand('copy') ? 'Link copied.' : 'Select the link and copy it.'); });
    }}});
  }
  function bookingLink() { return location.origin + S.d.url; }

  function viewSettings() {
    var tab = SETTINGS.some(function (x) { return x[0] === S.sub; }) ? S.sub : '';
    var parts = {'': setPractice, availability: setAvailability, reasons: setReasons, insurance: setInsurance, booking: setBooking, users: setUsers, account: setAccount};
    return [head('Settings', 'Manage your practice, online booking and team.'),
      h('div', {class: 'split'}, [
        h('nav', {class: 'card subnav', 'aria-label': 'Settings'}, SETTINGS.map(function (x) {
          return h('a', {href: href('settings', x[0]), 'aria-current': x[0] === tab ? 'page' : null, text: x[1]});
        })),
        h('div', {class: 'stack'}, parts[tab]())])];
  }
  function setPractice() {
    var d = S.d, p = d.profile || {};
    var pname = h('input', {maxlength: '120', value: p.practice_name || '', autocomplete: 'organization'});
    var site = h('input', {type: 'url', inputmode: 'url', maxlength: '200', value: p.website || '', placeholder: 'www.yourpractice.com'});
    var about = h('textarea', {rows: '6', maxlength: '1500'});
    about.value = p.about || '';
    var aboutN = h('small', {});
    var countAbout = function () { aboutN.textContent = about.value.length + ' of 1,500 characters'; };
    about.addEventListener('input', countAbout); countAbout();
    var e = h('p', {class: 'err', role: 'alert', tabindex: '-1', hidden: true});
    var btn = h('button', {class: 'pb primary', type: 'submit', text: 'Save changes'});
    var form = h('form', {novalidate: true, on: {submit: function (ev) {
      ev.preventDefault();
      e.hidden = true;
      btn.disabled = true;
      btn.textContent = 'Saving…';
      saveProf({practice_name: pname.value, website: site.value, about: about.value})
        .then(function () { return loadData('Saved. It shows on your public profile now.'); })
        .catch(function (x) { btn.disabled = false; btn.textContent = 'Save changes'; e.textContent = x.message; e.hidden = false; e.focus(); });
    }}}, [h('div', {class: 'formgrid'}, [fieldEl('Practice name (optional)', pname), fieldEl('Public website (optional)', site), fieldEl('About you and your practice', about, true, aboutN)]),
          e, h('div', {class: 'form-actions'}, [h('a', {class: 'pb', href: d.url, target: '_blank', rel: 'noopener', text: 'View public profile'}), btn])]);
    return [card('Practice details', [form]),
      card('From the NPI registry', [
        h('p', {class: 'muted'}, ['These come from the public NPI registry. To correct them, update your NPI record, or email ', h('a', {class: 'plink', href: 'mailto:' + SUPPORT, text: SUPPORT}), '.']),
        h('dl', {class: 'facts'}, [h('dt', {text: 'Name'}), h('dd', {text: d.dentist + (d.credential ? ', ' + d.credential : '')}),
          h('dt', {text: 'Specialty'}), h('dd', {text: d.specialty}), h('dt', {text: 'Address'}), h('dd', {text: d.address || 'Address on file'}),
          h('dt', {text: 'Phone'}), h('dd', {text: d.phone ? phoneText(d.phone) : '–'}), h('dt', {text: 'NPI'}), h('dd', {text: d.npi})])])];
  }
  function setAvailability() {
    var d = S.d, st = d.settings;
    var slot = select('av-slot', st.slot_minutes, [[15, '15 minutes'], [20, '20 minutes'], [30, '30 minutes'], [45, '45 minutes'], [60, '1 hour']]);
    var notice = select('av-notice', st.min_notice_hours, [[0, 'No notice'], [1, '1 hour'], [2, '2 hours'], [4, '4 hours'], [12, '12 hours'], [24, '1 day'], [48, '2 days'], [72, '3 days']]);
    var ahead = select('av-ahead', st.days_ahead, [[7, '1 week'], [14, '2 weeks'], [21, '3 weeks'], [28, '4 weeks'], [42, '6 weeks'], [60, '60 days']]);
    var zone = select('av-tz', st.timezone, [['America/New_York', 'Eastern Time'], ['America/Chicago', 'Central Time (western Panhandle)']]);
    var hours = hoursEditor(d);
    var e = h('p', {class: 'err', role: 'alert', tabindex: '-1', hidden: true});
    var btn = h('button', {class: 'pb primary', type: 'submit', text: 'Save availability'});
    zone.addEventListener('change', function () { hours.querySelector('legend').textContent = 'Opening hours (' + (TZ_NAME[zone.value] || zone.value) + ')'; });
    var form = h('form', {class: 'avform', novalidate: true}, [
      h('div', {class: 'formgrid'}, [fieldEl('Appointment length', slot), fieldEl('Notice you need before a visit', notice),
        fieldEl('How far ahead patients can book', ahead), fieldEl('Time zone', zone)]),
      divider(), hours, e, h('div', {class: 'form-actions'}, [btn])]);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      e.hidden = true;
      var got = collectHours(form);
      var bad = got.error || (st.booking_enabled && !got.hours.length ? 'Online booking is on, so keep at least one day of opening hours.' : '');
      if (bad) { e.textContent = bad; e.hidden = false; e.focus(); return; }
      btn.disabled = true;
      btn.textContent = 'Saving…';
      saveAvail({slot: +slot.value, notice: +notice.value, ahead: +ahead.value, timezone: zone.value, hours: got.hours})
        .then(function () { return loadData(st.booking_enabled ? 'Saved. Patients can book the new open times.' : 'Saved. Turn on online booking under Booking link when you are ready.'); })
        .catch(function (x) { btn.disabled = false; btn.textContent = 'Save availability'; e.textContent = x.message; e.hidden = false; e.focus(); });
    });
    return [card('Hours & availability', [form]), timeOffCard()];
  }
  function setReasons() {
    var st = S.d.settings;
    return [card('Visit reasons', [h('p', {class: 'muted', text: 'The reasons patients can choose from when they book you online.'})].concat(st.all_reasons.map(function (r) {
      return setRow(r, 'Offer this visit reason online.', liveSwitch(st.reasons.indexOf(r) >= 0, r, function (val) {
        var next = st.all_reasons.filter(function (x) { return x === r ? val : st.reasons.indexOf(x) >= 0; });
        if (!next.length) return Promise.reject(new Error('Keep at least one visit reason.'));
        return saveAvail({reasons: next});
      }, function (val) { return (val ? 'Now offered online: ' : 'No longer offered online: ') + r + '.'; }));
    })))];
  }
  function setInsurance() {
    var cur = (S.d.profile || {}).insurances || [];
    var same = function (a, b) { return a.toLowerCase() === b.toLowerCase(); };
    var has = function (c) { return cur.some(function (x) { return same(x, c); }); };
    var others = cur.filter(function (c) { return !INSURANCE.some(function (x) { return same(x, c); }); });
    var other = h('input', {maxlength: '300', value: others.join(', '), placeholder: 'For example, Solstice, Sunshine Health'});
    var e = h('p', {class: 'err', role: 'alert', tabindex: '-1', hidden: true});
    var btn = h('button', {class: 'pb primary', type: 'submit', text: 'Save other plans'});
    var form = h('form', {novalidate: true, on: {submit: function (ev) {
      ev.preventDefault();
      e.hidden = true;
      btn.disabled = true;
      saveProf({insurances: INSURANCE.filter(has).concat(other.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean))})
        .then(function () { return loadData('Insurance saved.', true); })
        .catch(function (x) { btn.disabled = false; e.textContent = x.message; e.hidden = false; e.focus(); });
    }}}, [h('div', {class: 'formgrid'}, [fieldEl('Other plans, separated by commas', other, true)]), e, h('div', {class: 'form-actions'}, [btn])]);
    return [card('Insurance', [h('p', {class: 'muted', text: 'The plans your office accepts. Patients see them on your profile.'})].concat(INSURANCE.map(function (c) {
      return setRow(c, 'Show this plan on your profile.', liveSwitch(has(c), c, function (val) {
        return saveProf({insurances: cur.filter(function (x) { return !same(x, c); }).concat(val ? [c] : [])});
      }, function (val) { return c + (val ? ' added to your profile.' : ' removed from your profile.'); }));
    }))), card('Other plans', [form])];
  }
  function setBooking() {
    var d = S.d, box = h('input', {readonly: true, value: bookingLink(), 'aria-label': 'Your booking link'});
    return [card('Booking link', [
      h('p', {class: 'muted', text: 'Put this link on your website, emails and social pages. It opens your DentistryUSA profile, where patients pick an open time.'}),
      h('div', {class: 'row linkrow'}, [box, copyBtn(box)]), divider(),
      setRow('Enable online booking', 'Open times show on your profile and in search.', bookingSwitch()),
      setRow('Taking new patients', 'When off, only existing patients can book online.', liveSwitch(d.settings.accepting_new, 'Taking new patients',
        function (val) { return saveAvail({accepting_new: val}); },
        function (val) { return val ? 'New patients can book online.' : 'Only existing patients can book online now.'; }))])];
  }
  function setUsers() {
    var d = S.d, owner = d.role === 'owner';
    var email = h('input', {type: 'email', autocomplete: 'off', placeholder: 'name@yourpractice.com'});
    var e = h('p', {class: 'err', role: 'alert', tabindex: '-1', hidden: true});
    function removeBtn(m) {
      var me = m.email === S.acct.email;
      return h('button', {type: 'button', class: 'pb sm', 'aria-label': (me ? 'Leave' : 'Remove ' + m.email), text: me ? 'Leave' : 'Remove', on: {click: function (ev) {
        if (!confirm(me ? 'Leave this listing? You will lose access.' : 'Remove ' + m.email + ' from the team?')) return;
        ev.target.disabled = true;
        rpc('remove_team_member', {p_npi: S.npi, p_email: m.email}).then(function () {
          if (me) { S.npi = null; return load('You left the listing.'); }
          return loadData('Removed ' + m.email + '.', true);
        }).catch(function (x) { ev.target.disabled = false; toast(x.message); });
      }}});
    }
    var rows = [h('tr', {}, [h('td', {}, [h('b', {text: d.owner_email})]), h('td', {text: 'Owner'}), h('td', {text: '–'}), h('td', {})])].concat(d.team.map(function (m) {
      return h('tr', {}, [h('td', {text: m.email}), h('td', {text: 'Team member'}), h('td', {text: dateText(m.added_at)}),
        h('td', {}, [owner || m.email === S.acct.email ? removeBtn(m) : null])]);
    }));
    var add = owner ? h('form', {class: 'sectiongap', novalidate: true, on: {submit: function (ev) {
      ev.preventDefault();
      e.hidden = true;
      var v = email.value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { e.textContent = 'Please enter a valid email address.'; e.hidden = false; return e.focus(); }
      rpc('add_team_member', {p_npi: S.npi, p_email: v}).then(function () {
        return loadData('Added ' + v.toLowerCase() + '. They can sign in at ' + location.host + '/account/ with that email.', true);
      }).catch(function (x) { e.textContent = x.message; e.hidden = false; e.focus(); });
    }}}, [h('div', {class: 'formgrid'}, [fieldEl('Add someone by email', email, true)]), e,
          h('div', {class: 'form-actions'}, [h('button', {type: 'submit', class: 'pb primary', text: 'Add user'})])])
      : h('p', {class: 'muted sectiongap', text: 'Only the owner can add or remove people.'});
    return [card('Users & permissions', [
      h('p', {class: 'muted', text: 'People on your team sign in here with their own email and can do everything except change the team.'}),
      table(['Email', 'Role', 'Added', ''], rows), add])];
  }
  function setAccount() {
    var d = S.d, owner = d.role === 'owner';
    return [card('Account', [
      setRow('Signed in as', S.acct.email, signOutBtn()),
      setRow('Your role', owner ? 'You manage this listing and its team.' : 'You can do everything except change the team.', pill(owner ? 'Owner' : 'Team member', 'blue')),
      setRow('Plan', 'Free listing. Everything in this portal is free for now. Paid plans with sponsored placement are coming soon.', h('a', {class: 'plink', href: '/pricing/', text: 'See pricing'})),
      setRow('Listing', d.dentist + ' · NPI ' + d.npi, h('a', {class: 'plink', href: d.url, target: '_blank', rel: 'noopener', text: 'View profile'})),
      setRow('Remove your listing', 'Ask us to take your listing off DentistryUSA.', h('a', {class: 'plink', href: '/remove/?npi=' + d.npi, text: 'Ask to remove'}))])];
  }
  function select(id, value, opts) {
    var s = h('select', {id: id}, opts.map(function (o) { return h('option', {value: String(o[0]), text: o[1]}); }));
    if (!opts.some(function (o) { return String(o[0]) === String(value); })) s.appendChild(h('option', {value: String(value), text: String(value)}));
    s.value = String(value);
    return s;
  }
  // One row per weekday: open or closed, and one or more time ranges.
  function hoursEditor(d) {
    var byDay = {}, fresh = !d.hours.length;
    d.hours.forEach(function (x) { (byDay[x.weekday] = byDay[x.weekday] || []).push(x); });
    return h('fieldset', {class: 'hours'}, [h('legend', {text: 'Opening hours (' + (TZ_NAME[d.settings.timezone] || d.settings.timezone) + ')'}),
      h('p', {class: 'hint', text: 'Patients can book times inside these hours. Add a second range for a lunch break.' +
        (fresh ? ' Monday to Friday, 9 to 5 is filled in to start; nothing is saved until you press Save.' : '')})]
      .concat(DAYS.map(function (x) { return dayRow(x[0], x[1], byDay[x[0]] || (fresh && x[0] >= 1 && x[0] <= 5 ? [{start: '09:00', end: '17:00'}] : [])); })));
  }
  function dayRow(wd, label, ranges) {
    var box = h('input', {type: 'checkbox', checked: ranges.length > 0});
    var list = h('div', {class: 'ranges'});
    var add = h('button', {type: 'button', class: 'linkish add', text: 'Add hours', on: {click: function () { addRange('', ''); }}});
    function addRange(s, e) {
      var start = h('input', {type: 'time', step: '900', value: s, 'aria-label': label + ' opens'});
      var end = h('input', {type: 'time', step: '900', value: e, 'aria-label': label + ' closes'});
      var row = h('span', {class: 'range'}, [start, h('span', {class: 'to', text: 'to'}), end]);
      row.appendChild(h('button', {type: 'button', class: 'linkish', text: 'Remove', 'aria-label': 'Remove these ' + label + ' hours', on: {click: function () {
        row.remove();
        if (!list.children.length) { box.checked = false; sync(); }
      }}}));
      list.appendChild(row);
      if (!s) start.focus();
    }
    function sync() {
      list.hidden = add.hidden = !box.checked;
      if (box.checked && !list.children.length) addRange('09:00', '17:00');
    }
    box.addEventListener('change', sync);
    ranges.forEach(function (r) { addRange(r.start, r.end); });
    sync();
    return h('div', {class: 'hrow', 'data-wd': String(wd)}, [h('label', {class: 'opt'}, [box, ' ' + label]), list, add]);
  }
  function collectHours(form) {
    var out = [], bad = '';
    Array.prototype.forEach.call(form.querySelectorAll('.hrow'), function (row) {
      if (!row.querySelector('input[type=checkbox]').checked) return;
      var wd = +row.getAttribute('data-wd');
      Array.prototype.forEach.call(row.querySelectorAll('.range'), function (r) {
        var t = r.querySelectorAll('input[type=time]'), s = t[0].value, e = t[1].value;
        if (!s || !e) { bad = bad || 'Fill in both times for each range of hours, or remove it.'; return; }
        if (e <= s) { bad = bad || 'Each closing time must be after the opening time.'; return; }
        out.push({weekday: wd, start: s, end: e});
      });
    });
    return {hours: out, error: bad};
  }

  // ---------------------------------------------------------------- time off
  function offText(o) {
    var sk = dayKey(new Date(o.starts_at)), ek = dayKey(new Date(o.ends_at));
    var sm = minOfDay(new Date(o.starts_at)), em = minOfDay(new Date(o.ends_at));
    if (sm === 0 && em === 0) {
      ek = addDays(ek, -1);
      return sk === ek ? keyText(sk, {weekday: 'short', month: 'short', day: 'numeric'}) + ', all day'
                       : keyText(sk, {weekday: 'short', month: 'short', day: 'numeric'}) + ' – ' + keyText(ek, {weekday: 'short', month: 'short', day: 'numeric'}) + ', all day';
    }
    return sk === ek ? keyText(sk) + ', ' + minText(sm) + ' – ' + minText(em)
                     : keyText(sk) + ', ' + minText(sm) + ' – ' + keyText(ek) + ', ' + minText(em);
  }
  function timeOffCard() {
    var list = S.d.time_off.filter(function (o) { return new Date(o.ends_at) > new Date(); });
    return h('section', {class: 'card', id: 'timeoff'}, [h('div', {class: 'cardhead'}, [h('h2', {text: 'Time off'}),
        h('button', {type: 'button', class: 'pb sm', text: 'Add time off', on: {click: timeOffDialog}})]),
      h('p', {class: 'muted', text: 'Holidays, conferences or a closed afternoon. Patients cannot book during time off.'}),
      list.length ? h('ul', {class: 'offlist'}, list.map(function (o) {
        return h('li', {}, [h('span', {}, [h('strong', {text: o.label || 'Time off'}), ' · ' + offText(o)]),
          h('button', {type: 'button', class: 'linkish', text: 'Remove', 'aria-label': 'Remove time off: ' + (o.label || '') + ' ' + offText(o), on: {click: function (e) {
            e.target.disabled = true;
            rpc('delete_time_off', {p_id: o.id}).then(function () { return loadData('Time off removed.', true); })
              .catch(function (x) { e.target.disabled = false; toast(x.message); });
          }}})]);
      })) : h('p', {class: 'muted', text: 'No time off coming up.'})]);
  }
  // o: {date, allDay, title} when opened from the calendar; a click event otherwise.
  function timeOffDialog(o) {
    o = o && o.date ? o : {};
    var t = today(), day = o.date > t ? o.date : t;
    var from = h('input', {type: 'date', id: 'tofrom', value: day, min: t, required: true});
    var to = h('input', {type: 'date', id: 'toto', value: day, min: t, required: true});
    var allDay = h('input', {type: 'checkbox', id: 'toall', checked: o.allDay !== false});
    var ft = h('input', {type: 'time', id: 'toft', step: '900', value: '12:00'});
    var tt = h('input', {type: 'time', id: 'tott', step: '900', value: '17:00'});
    var times = h('div', {class: 'two', hidden: allDay.checked}, [h('p', {}, [h('label', {for: 'toft', text: 'From'}), ft]), h('p', {}, [h('label', {for: 'tott', text: 'Until'}), tt])]);
    var label = h('input', {id: 'tolabel', maxlength: '80', placeholder: 'e.g. Thanksgiving'});
    var e = h('p', {class: 'err', role: 'alert', tabindex: '-1', hidden: true});
    var btn = h('button', {type: 'submit', class: 'btn', text: 'Add time off'});
    allDay.addEventListener('change', function () { times.hidden = allDay.checked; });
    from.addEventListener('change', function () { if (to.value < from.value) to.value = from.value; });
    var form = h('form', {novalidate: true}, [h('div', {class: 'two'}, [h('p', {}, [h('label', {for: 'tofrom', text: 'First day'}), from]),
        h('p', {}, [h('label', {for: 'toto', text: 'Last day'}), to])]),
      h('label', {class: 'opt', for: 'toall'}, [allDay, ' All day']), times,
      h('p', {}, [h('label', {for: 'tolabel'}, ['Label ', h('span', {class: 'opt-label', text: '(optional)'})]), label]),
      e, h('p', {class: 'actions'}, [btn]),
      h('p', {class: 'muted', text: 'Times are in ' + (TZ_NAME[tz()] || tz()) + '. Appointments already booked in this time stay booked.'})]);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      e.hidden = true;
      if (!from.value || !to.value) { e.textContent = 'Choose the first and last day.'; e.hidden = false; return e.focus(); }
      btn.disabled = true;
      rpc('add_time_off', {p_npi: S.npi, p_from: from.value, p_from_time: allDay.checked ? null : ft.value || null,
                           p_to: to.value, p_to_time: allDay.checked ? null : tt.value || null, p_label: label.value})
        .then(function (r) {
          closeDialog();
          return loadData('Time off added.' + (r.booked ? ' You have ' + plural(r.booked, 'booked appointment') + ' in that time. They are not cancelled: check them in Appointments.' : ''), true);
        }).catch(function (x) { btn.disabled = false; e.textContent = x.message; e.hidden = false; e.focus(); });
    });
    openDialog(o.title || 'Add time off', [form]);
    from.focus();
  }

  // ---------------------------------------------------------------- Providers
  function viewProviders() {
    if (S.sub === 'profile') return viewProviderProfile();
    var list = S.acct.listings;
    // Whether the account's other listings take bookings: asked once, when this page first opens.
    // In S.all: undefined is not asked yet, false is on its way, null could not be loaded.
    var ask = list.filter(function (l) { return S.all[l.npi] === undefined; }).slice(0, 24);
    if (ask.length) {
      ask.forEach(function (l) { S.all[l.npi] = false; });
      Promise.all(ask.map(function (l) {
        return rpc('portal_data', {p_npi: l.npi}).then(function (x) { S.all[l.npi] = x; }, function () { S.all[l.npi] = null; });
      })).then(function () { if (S.shell && S.route === 'providers' && !S.sub) render(null, true); });
    }
    var known = list.map(function (l) { return S.all[l.npi]; }).filter(Boolean), cities = {};
    list.forEach(function (l) { cities[l.city] = 1; });
    function open(l, route, sub, text) {
      return h('a', {class: 'plink', href: href(route, sub), 'aria-label': text.replace(' →', '') + ': ' + l.dentist, text: text,
        on: {click: function () { if (l.npi !== S.npi) { S.npi = l.npi; S.cal = null; loadData(); } }}});
    }
    return [head('Providers', 'Your listings on DentistryUSA: profiles and booking readiness.', [lb(href('settings', 'availability'), 'Manage availability')]),
      h('div', {class: 'grid kgrid'}, [
        kcard('Total providers', list.length, plural(Object.keys(cities).length, 'city', 'cities'), 'users'),
        kcard('Ready to book', known.filter(function (x) { return x.settings.booking_enabled; }).length, 'Online booking is on', 'check'),
        kcard('Missing availability', known.filter(function (x) { return !x.hours.length; }).length, 'No opening hours yet', 'calendar'),
        kcard('With a photo', list.filter(function (l) { return l.photo_path; }).length, 'Profiles with a photo get noticed', 'badge')]),
      h('div', {class: 'grid three'}, list.map(function (l) {
        var x = S.all[l.npi];
        var st = x === null ? pill('Could not load', 'red') : !x ? pill('Checking…') : x.settings.booking_enabled ? pill('Bookable online', 'green')
               : pill(x.hours.length ? 'Booking off' : 'No availability', 'amber');
        return h('article', {class: 'card provider-card'}, [
          h('div', {class: 'row nowrap'}, [avatar(l.photo_path, l.dentist, 'lg'), h('div', {class: 'grow'}, [h('h3', {text: l.dentist + (l.credential ? ', ' + l.credential : '')}), h('p', {text: l.specialty})])]),
          divider(), h('p', {}, [icon('pin'), ' ' + l.city + ', FL']),
          h('div', {class: 'row between sectiongap'}, [st, x ? bookingSwitch(x) : null]), divider(),
          h('div', {class: 'row between'}, [open(l, 'providers', 'profile', 'Manage profile'), open(l, 'settings', 'availability', 'Availability →')])]);
      }))];
  }
  // The dentist's own part of the public profile: photo, education, languages, services.
  function viewProviderProfile() {
    var d = S.d, p = d.profile || {}, photoPath = p.photo_path || null;
    var pic = h('div', {class: 'photo'}, [avatar(photoPath, d.dentist, 'xl')]);
    var file = h('input', {type: 'file', id: 'pfile', accept: 'image/jpeg,image/png,image/webp', class: 'sr'});
    var pmsg = h('p', {class: 'hint', 'aria-live': 'polite'});
    var removeBtn = h('button', {type: 'button', class: 'linkish', text: 'Remove photo', hidden: !photoPath});
    var e = h('p', {class: 'err', role: 'alert', tabindex: '-1', hidden: true});
    function showErr(m) { e.textContent = m; e.hidden = false; e.focus(); }
    file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      file.value = '';
      if (!f) return;
      if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return showErr('Please choose a JPG, PNG or WebP photo.');
      if (f.size > 15 * 1024 * 1024) return showErr('That photo is too large. Please choose one under 15 MB.');
      pmsg.textContent = 'Uploading…';
      squareJpeg(f, 600).then(function (blob) {
        var path = S.npi + '/' + uuid() + '.jpg';
        return sb.storage.from('listing-photos').upload(path, blob, {contentType: 'image/jpeg', upsert: false}).then(function (r) {
          if (r.error) throw new Error(r.error.message);
          return savePhoto(path);
        });
      }).then(function () { pmsg.textContent = 'Photo saved.'; })
        .catch(function (x) { pmsg.textContent = ''; showErr(x.message || 'The photo could not be uploaded.'); });
    });
    removeBtn.addEventListener('click', function () {
      if (!confirm('Remove your photo?')) return;
      savePhoto(null).then(function () { pmsg.textContent = 'Photo removed.'; }).catch(function (x) { showErr(x.message); });
    });
    // Saves the photo on its own (other unsaved edits on the page stay as they are).
    function savePhoto(path) {
      var old = (S.d.profile || {}).photo_path;
      return saveProf({photo_path: path}).then(function () {
        S.d.profile = Object.assign({}, S.d.profile || {}, {photo_path: path});
        S.acct.listings.forEach(function (l) { if (l.npi === S.npi) l.photo_path = path; });
        if (old && old !== path) sb.storage.from('listing-photos').remove([old]);
        put(pic, [avatar(path, S.d.dentist, 'xl')]);
        removeBtn.hidden = !path;
        fillSide();
      });
    }
    var edu = h('textarea', {rows: '3', maxlength: '600'});
    edu.value = p.education || '';
    var langs = picker('Languages spoken', 'lang', LANGS, p.languages || [], 'Other languages, separated by commas');
    var srv = picker('Services', 'srv', SERVICES, p.services || [], 'Other services, separated by commas');
    var btn = h('button', {class: 'pb primary', type: 'submit', text: 'Save profile'});
    var form = h('form', {class: 'profform', novalidate: true}, [
      h('div', {class: 'formgrid'}, [fieldEl('Education and training (optional)', edu, true)]),
      h('h3', {class: 'sectiongap', text: 'Languages spoken'}), langs.el,
      h('h3', {class: 'sectiongap', text: 'Services'}), srv.el,
      e, h('div', {class: 'form-actions'}, [lb(href('providers'), 'Cancel'), btn])]);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      e.hidden = true;
      btn.disabled = true;
      btn.textContent = 'Saving…';
      saveProf({education: edu.value, languages: langs.value(), services: srv.value()})
        .then(function () { return loadData('Profile saved. It shows on your public profile now.'); })
        .catch(function (x) { btn.disabled = false; btn.textContent = 'Save profile'; showErr(x.message); });
    });
    return [head('Provider profile', 'What patients see about ' + d.dentist + ' on DentistryUSA.',
        [lb(href('providers'), 'All providers'), h('a', {class: 'pb', href: d.url, target: '_blank', rel: 'noopener', text: 'View public profile'})]),
      h('section', {class: 'card narrow'}, [
        h('div', {class: 'photorow'}, [pic, h('div', {}, [h('h2', {text: d.dentist + (d.credential ? ', ' + d.credential : '')}),
          h('p', {class: 'muted', text: d.specialty + ' · ' + d.city + ', FL'}),
          h('p', {class: 'actions'}, [file, h('label', {for: 'pfile', class: 'pb', text: photoPath ? 'Change photo' : 'Upload a photo'}), removeBtn]), pmsg,
          h('p', {class: 'muted small', text: 'A clear, friendly headshot works best. We crop it to a square.'})])]),
        divider(), form,
        h('div', {class: 'notice sectiongap'}, [icon('badge'), h('span', {}, ['Your practice name, About and website are in ', h('a', {class: 'plink', href: href('settings'), text: 'Settings'}),
          ', and the insurance you take is under ', h('a', {class: 'plink', href: href('settings', 'insurance'), text: 'Insurance'}), '.'])])])];
  }
  // Checkboxes for the common choices, and a text box for the rest.
  function picker(legend, key, choices, current, otherLabel) {
    var lower = choices.map(function (c) { return c.toLowerCase(); });
    var others = current.filter(function (c) { return lower.indexOf(c.toLowerCase()) < 0; });
    var boxes = choices.map(function (c, i) {
      var on = current.some(function (x) { return x.toLowerCase() === c.toLowerCase(); });
      return h('label', {class: 'opt'}, [h('input', {type: 'checkbox', value: c, checked: on, id: key + i}), ' ' + c]);
    });
    var other = h('input', {id: key + '-other', value: others.join(', ')});
    var el = h('div', {}, [h('fieldset', {class: 'checkgrid'}, [h('legend', {class: 'sr', text: legend})].concat(boxes)),
      h('p', {}, [h('label', {for: key + '-other', text: otherLabel}), other])]);
    return {el: el, value: function () {
      var v = Array.prototype.filter.call(el.querySelectorAll('input[type=checkbox]'), function (b) { return b.checked; }).map(function (b) { return b.value; });
      return v.concat(other.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean));
    }};
  }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var x = Array.prototype.map.call(b, function (n) { return ('0' + n.toString(16)).slice(-2); }).join('');
    return x.slice(0, 8) + '-' + x.slice(8, 12) + '-' + x.slice(12, 16) + '-' + x.slice(16, 20) + '-' + x.slice(20);
  }
  // The middle square of a photo, size x size, as a JPEG.
  function squareJpeg(file, size) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas');
        c.width = c.height = Math.min(size, s);
        c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('The photo could not be read.')); }, 'image/jpeg', 0.86);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('The photo could not be read.')); };
      img.src = url;
    });
  }

  // ---------------------------------------------------------------- Reviews
  function viewReviews() {
    var all = S.d.reviews, shown = all.filter(function (r) { return !r.hidden; });
    var avg = shown.length ? shown.reduce(function (s, r) { return s + r.rating; }, 0) / shown.length : 0;
    var list = all.filter(function (r) { return S.revFilter === 'all' || (!r.reply && !r.hidden); });
    var summary = h('section', {class: 'card revsum'}, shown.length ? [
      h('div', {class: 'revavg'}, [h('strong', {text: (Math.round(avg * 10) / 10).toFixed(1)}), starsEl(avg, 'lg'), h('span', {class: 'muted', text: plural(shown.length, 'review')})]),
      h('ul', {class: 'dist'}, [5, 4, 3, 2, 1].map(function (n) {
        var c = shown.filter(function (r) { return r.rating === n; }).length;
        return h('li', {}, [h('span', {text: n + ' star' + (n === 1 ? '' : 's')}), h('span', {class: 'distbar', 'aria-hidden': 'true'}, [h('span', {style: 'width:' + (c / shown.length * 100) + '%'})]), h('span', {text: String(c)})]);
      }))] : [h('p', {class: 'muted', text: 'No reviews yet. After a visit, patients can rate it from the private link they got when they booked. Mark visits as completed so patients know it counted.'})]);
    var filter = h('div', {class: 'tabs', role: 'tablist', 'aria-label': 'Reviews'}, [['all', 'All'], ['reply', 'Needs a reply']].map(function (t) {
      return h('button', {type: 'button', role: 'tab', 'aria-selected': S.revFilter === t[0] ? 'true' : 'false', text: t[1], on: {click: function () { S.revFilter = t[0]; render(null, true); }}});
    }));
    return [head('Reviews', 'Patients rate visits from their appointment link. Replies are public.'), summary, all.length ? filter : null,
      all.length && !list.length ? h('p', {class: 'muted empty', text: 'Every review has a reply.'}) : null,
      h('ul', {class: 'revlist'}, list.map(reviewItem))];
  }
  function reviewItem(r) {
    var visit = appts().filter(function (a) { return a.id === r.appointment_id; })[0];
    var box = h('textarea', {rows: '3', maxlength: '1000', id: 'rr' + r.id});
    box.value = r.reply || '';
    var e = h('p', {class: 'err', role: 'alert', hidden: true});
    var form = h('form', {class: 'replyform', hidden: !!r.reply}, [h('label', {for: 'rr' + r.id, text: 'Your public reply'}), box, e,
      h('p', {class: 'actions'}, [h('button', {type: 'submit', class: 'btn sm', text: 'Post reply'}),
        r.reply ? h('button', {type: 'button', class: 'linkish', text: 'Cancel', on: {click: function () { form.hidden = true; }}}) : null])]);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      rpc('portal_reply_review', {p_id: r.id, p_reply: box.value}).then(function () { return loadData(box.value.trim() ? 'Reply posted.' : 'Reply removed.', true); })
        .catch(function (x) { e.textContent = x.message; e.hidden = false; });
    });
    return h('li', {class: 'card review' + (r.hidden ? ' off' : '')}, [
      h('div', {class: 'inbox-head'}, [h('span', {}, [starsEl(r.rating), ' ', h('strong', {text: r.author})]), h('span', {class: 'muted', text: dateText(r.created_at)})]),
      r.hidden ? h('p', {}, [h('span', {class: 'badge st-cancelled', text: 'Hidden by DentistryUSA'})]) : r.reported ? h('p', {}, [h('span', {class: 'badge st-unmarked', text: 'Reported, waiting for us'})]) : null,
      r.comment ? h('p', {class: 'revtext', text: r.comment}) : h('p', {class: 'muted', text: 'No comment, just a rating.'}),
      visit ? h('p', {class: 'muted'}, ['Visit: ' + visit.reason + ', ' + dateText(visit.starts_at) + ' · ', h('button', {type: 'button', class: 'linkish', text: 'Open', on: {click: function () { apptDialog(visit.id); }}})]) : null,
      r.reply ? h('div', {class: 'reply'}, [h('strong', {text: 'Your reply'}), h('p', {text: r.reply}),
        h('p', {class: 'actions'}, [h('button', {type: 'button', class: 'linkish', text: 'Edit reply', on: {click: function () { form.hidden = false; box.focus(); }}})])]) : null,
      form,
      !r.reported && !r.hidden ? h('p', {class: 'muted'}, [h('button', {type: 'button', class: 'linkish', text: 'Report this review', on: {click: function (ev) {
        if (!confirm('Ask DentistryUSA to look at this review? It stays up unless we find it breaks our rules (for example, it is not about a real visit, or it is abusive).')) return;
        ev.target.disabled = true;
        rpc('portal_report_review', {p_id: r.id}).then(function () { return loadData('Thanks. We will look at the review.', true); })
          .catch(function (x) { ev.target.disabled = false; toast(x.message); });
      }}})]) : null]);
  }

  // ---------------------------------------------------------------- Performance
  function statSum(kind, fromKey, toKey) {
    return S.d.stats.reduce(function (s, x) { return s + (x.kind === kind && x.day >= fromKey && x.day <= toKey ? Number(x.n) : 0); }, 0);
  }
  function downloadText(file, text, type) {
    var url = URL.createObjectURL(new Blob([text], {type: type}));
    var a = h('a', {href: url, download: file});
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function viewPerformance() {
    var n = S.range, t = today(), from = addDays(t, -(n - 1)), pFrom = addDays(from, -n), pTo = addDays(from, -1);
    var inRange = function (iso, a, b) { var k = dayKey(new Date(iso)); return k >= a && k <= b; };
    var all = appts();
    var cur = all.filter(function (x) { return inRange(x.created_at, from, t); });
    var before = all.filter(function (x) { return inRange(x.created_at, pFrom, pTo); }).length;
    var newN = cur.filter(isNewPatient).length, views = statSum('view', from, t);
    function versus(now, was) {
      if (!was) return 'None in the ' + n + ' days before';
      var p = Math.round((now - was) / was * 100);
      return (p >= 0 ? '↑ ' : '↓ ') + Math.abs(p) + '% vs. the ' + n + ' days before';
    }
    var period = h('select', {id: 'perfp', 'aria-label': 'Period'}, [[30, 'Last 30 days'], [90, 'Last 90 days']].map(function (r) { return h('option', {value: String(r[0]), text: r[1]}); }));
    period.value = String(n);
    period.addEventListener('change', function () { S.range = +period.value; again('perfp'); });
    // one row per day: views, phone clicks, website clicks, bookings made
    var made = {}, days = [], max = 1;
    cur.forEach(function (x) { var k = dayKey(new Date(x.created_at)); made[k] = (made[k] || 0) + 1; });
    for (var i = 0; i < n; i++) {
      var k = addDays(from, i), v = statSum('view', k, k);
      days.push([k, v, statSum('call', k, k), statSum('website', k, k), made[k] || 0]);
      max = Math.max(max, v);
    }
    var reasons = {};
    cur.forEach(function (x) { reasons[x.reason] = (reasons[x.reason] || 0) + 1; });
    var wd = [0, 0, 0, 0, 0, 0, 0];
    all.filter(function (x) { return x.status === 'booked' && inRange(x.starts_at, from, t); }).forEach(function (x) { wd[weekday(dayKey(new Date(x.starts_at)))]++; });
    var share = function (x) { return cur.length ? Math.round(x / cur.length * 100) : 0; };
    return [head('Performance', 'How patients find and book you on DentistryUSA.', [h('button', {type: 'button', class: 'pb', text: 'Export report (CSV)', on: {click: function () {
        downloadText('dentistryusa-performance-' + from + '-to-' + t + '.csv', 'Day,Profile views,Phone clicks,Website clicks,Bookings\n' +
          days.map(function (r) { return r.join(','); }).join('\n') + '\n', 'text/csv');
      }}})]),
      h('div', {class: 'toolbar'}, [period, h('small', {text: 'Each visitor counts once a day.'})]),
      h('div', {class: 'grid kgrid'}, [
        kcard('Total bookings', cur.length, versus(cur.length, before), 'calendar'),
        kcard('New patients', newN, cur.length ? share(newN) + '% of bookings' : 'No bookings in this period', 'users'),
        kcard('Profile views', views, versus(views, statSum('view', pFrom, pTo)), 'chart'),
        kcard('Views to bookings', views ? (cur.length / views * 100).toFixed(1) + '%' : '–', 'Bookings for every 100 profile views', 'check')]),
      h('div', {class: 'grid two'}, [
        card('Profile views per day', [
          h('div', {class: 'bars', 'aria-hidden': 'true'}, days.map(function (x) {
            return h('span', {class: 'vbar', title: keyText(x[0]) + ': ' + x[1], style: 'height:' + Math.max(x[1] ? 4 : 1, x[1] / max * 100) + '%'});
          })),
          h('div', {class: 'barlabels', 'aria-hidden': 'true'}, [h('span', {text: keyText(from, {month: 'short', day: 'numeric'})}), h('span', {text: keyText(t, {month: 'short', day: 'numeric'})})]),
          h('details', {}, [h('summary', {text: 'Show as a table'}), table(['Day', 'Views', 'Phone clicks', 'Website clicks', 'Bookings'], days.slice().reverse().map(function (x) {
            return h('tr', {}, [h('td', {text: keyText(x[0])})].concat(x.slice(1).map(function (c) { return h('td', {text: String(c)}); })));
          }))])]),
        card('Bookings by patient type', [h('div', {class: 'bignum', text: String(cur.length)}), h('p', {class: 'muted', text: 'Bookings made in this period'}),
          h('div', {class: 'bar sectiongap', 'aria-hidden': 'true'}, [h('span', {class: 'new', style: 'width:' + share(newN) + '%'}), h('span', {class: 'old', style: 'width:' + (cur.length ? 100 - share(newN) : 0) + '%'})]),
          statline('New patients', newN + ' (' + share(newN) + '%)'), statline('Existing patients', (cur.length - newN) + ' (' + (cur.length ? 100 - share(newN) : 0) + '%)')])]),
      h('div', {class: 'grid two sectiongap'}, [
        card('Bookings by visit reason', [Object.keys(reasons).length ? table(['Visit reason', 'Bookings', 'Share'], Object.keys(reasons).sort(function (a, b) { return reasons[b] - reasons[a]; }).map(function (r) {
          return h('tr', {}, [h('td', {text: r}), h('td', {text: String(reasons[r])}), h('td', {text: share(reasons[r]) + '%'})]);
        })) : h('p', {class: 'muted', text: 'No bookings in this period.'})]),
        card('More activity', [statline('Phone clicks', statSum('call', from, t)), statline('Website clicks', statSum('website', from, t)),
          statline('Cancellations', all.filter(function (x) { return x.status === 'cancelled' && x.cancelled_at && inRange(x.cancelled_at, from, t); }).length),
          statline('No-shows', all.filter(function (x) { return x.attendance === 'no_show' && inRange(x.starts_at, from, t); }).length),
          statline('New reviews', S.d.reviews.filter(function (r) { return inRange(r.created_at, from, t); }).length),
          h('h3', {class: 'sectiongap', text: 'Visits by weekday'}), hbars(DAYS.map(function (x) { return [x[1], wd[x[0]]]; }).filter(function (x) { return x[1]; }), 'No visits in this period.')])])];
  }
  function hbars(rows, empty) {
    if (!rows.length) return h('p', {class: 'muted', text: empty});
    var max = Math.max.apply(null, rows.map(function (r) { return r[1]; }));
    return h('ul', {class: 'dist wide'}, rows.map(function (r) {
      return h('li', {}, [h('span', {text: r[0]}), h('span', {class: 'distbar', 'aria-hidden': 'true'}, [h('span', {style: 'width:' + (r[1] / max * 100) + '%'})]), h('span', {text: String(r[1])})]);
    }));
  }

  // ---------------------------------------------------------------- Booking channels
  function viewChannels() {
    var d = S.d, on = d.settings.booking_enabled, t = today(), box = h('input', {readonly: true, class: 'sr', tabindex: '-1', value: bookingLink(), 'aria-hidden': 'true'});
    function channel(ic, title, text, foot) {
      return h('div', {class: 'card'}, [h('div', {class: 'symbol big'}, [icon(ic)]), h('h2', {class: 'sectiongap', text: title}), h('p', {class: 'muted chtext', text: text}),
        h('div', {class: 'row between'}, foot)]);
    }
    return [head('Booking channels', 'Where patients find your practice and book a visit.'),
      h('div', {class: 'hero-banner'}, [h('div', {}, [h('h2', {text: 'Be bookable in more places.'}),
        h('p', {text: 'One calendar and one booking link, wherever your patients find you.'})]), lb(href('settings', 'booking'), 'Manage booking link')]),
      h('div', {class: 'grid three'}, [
        channel('grid', 'DentistryUSA search', 'Patients find you in search and on your profile, and book an open time.',
          [pill(on ? 'Bookable online' : 'Listed, booking off', on ? 'green' : 'amber'), bookingSwitch()]),
        channel('calendar', 'Your practice website', 'Put your booking link on your website, in emails and on social pages.',
          [pill(on ? 'Link ready' : 'Turn on booking first', on ? 'green' : 'amber'), h('span', {}, [box, copyBtn(box)])]),
        channel('phone', 'Phone calls', d.phone ? 'Your office phone, ' + phoneText(d.phone) + ', shows on your profile for patients who prefer to call.'
          : 'There is no office phone on your NPI record, so patients cannot call from your profile.',
          [pill(d.phone ? 'On your profile' : 'No phone listed', d.phone ? 'green' : 'amber'),
           h('small', {text: plural(statSum('call', addDays(t, -29), t), 'click') + ' in 30 days'})])])];
  }

  // ---------------------------------------------------------------- Help & support
  function viewHelp() {
    return [head('Help & support', 'Find your way around, and reach us when you need to.'),
      h('div', {class: 'grid two'}, [
        card('Getting started', [['home', '', 'Your practice dashboard'], ['inbox', '', 'Manage bookings and mark visits'], ['calendar', '', 'See your day or week'],
          ['settings', 'availability', 'Set opening hours and time off'], ['providers', 'profile', 'Add your photo, languages and services'],
          ['settings', 'booking', 'Turn on online booking and copy your link'], ['settings', 'users', 'Give your team access']].map(function (x) {
            return h('div', {class: 'listrow'}, [h('div', {class: 'grow', text: x[2]}), h('a', {class: 'plink', href: href(x[0], x[1]), 'aria-label': x[2], text: 'Open →'})]);
          })),
        card('Good to know', [
          h('div', {class: 'notice'}, [icon('bell'), h('span', {text: 'Patients are not told automatically when you move or cancel a visit. Please call or email them.'})]),
          h('p', {class: 'muted', text: 'Patients can review a visit only after it happened, from the private link they got when they booked. Mark visits completed in the Inbox.'}),
          h('p', {class: 'muted', text: 'Your name, specialty, address and phone come from the public NPI registry.'}),
          divider(),
          h('p', {}, ['Questions, or a problem with your listing? Email ', h('a', {class: 'plink', href: 'mailto:' + SUPPORT, text: SUPPORT}), '.'])])])];
  }

  var VIEWS = {home: viewHome, inbox: viewInbox, calendar: viewCalendar, patients: viewPatients, performance: viewPerformance, reviews: viewReviews,
               providers: viewProviders, channels: viewChannels, settings: viewSettings, help: viewHelp};

  window.addEventListener('hashchange', function () {
    if (!parseHash() || !S.shell || !S.d) return;
    closeDialog();
    render();
    var h1 = S.shell.main.querySelector('h1');
    if (h1) h1.focus();
    window.scrollTo(0, 0);
  });
  // On phones the menu covers the page: a tap outside it closes it.
  document.addEventListener('click', function (e) {
    var side = document.getElementById('pside');
    if (side && side.classList.contains('open') && !e.target.closest('#pside, .mobile-menu')) {
      side.classList.remove('open');
      var m = document.querySelector('.mobile-menu'); if (m) m.setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', function (e) {
    var side = e.key === 'Escape' && document.getElementById('pside');
    if (side) side.classList.remove('open');
  });
  // setTimeout: supabase-js asks not to call the client from inside this callback.
  sb.auth.onAuthStateChange(function (ev, session) {
    if (ev === 'SIGNED_IN' && session && session.user.id !== S.shownFor && !S.loading) setTimeout(load, 0);
    if (ev === 'SIGNED_OUT') { S.shownFor = null; S.d = null; setTimeout(function () { signIn(S.note); S.note = null; }, 0); }
  });
  load();
})();
