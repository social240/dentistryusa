// DentistryUSA dentist portal (/account/). Sign-in is an emailed link.
// Once signed in with the email on an approved claim (or an email the owner added
// to their team), the dentist and their office manage the listing here:
//   Home          today's schedule, numbers and a to-do list
//   Calendar      the week, with appointments, opening hours and time off
//   Appointments  upcoming, past and cancelled; move, cancel, mark, private notes
//   Patients      everyone who booked, with their visits
//   Availability  online booking, new patients, visit reasons, hours, time off
//   Profile       photo, about, languages, insurance, services, website
//   Reviews       patient reviews, public replies
//   Insights      profile views, calls, website clicks, bookings
//   Settings      team access, plan, account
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
  var ROUTES = [['home', 'Home'], ['calendar', 'Calendar'], ['appointments', 'Appointments'], ['patients', 'Patients'],
                ['availability', 'Availability'], ['profile', 'Profile'], ['reviews', 'Reviews'], ['insights', 'Insights'],
                ['settings', 'Settings']];
  var ICONS = {
    home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    appointments: 'M9 3h6v3H9zM7 4.5H5V21h14V4.5h-2M8 11h8M8 15h5',
    patients: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M16 3.5a4 4 0 0 1 0 7.5M22 21v-1a6 6 0 0 0-4-5.6',
    availability: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
    profile: 'M3 5h18v14H3zM9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5.5 16a3.5 3.5 0 0 1 7 0M14 9h4M14 13h4',
    reviews: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z',
    insights: 'M4 20V11M10 20V4M16 20v-8M2 20h20',
    settings: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
    out: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6'
  };
  // What is on screen. d: portal_data for the chosen listing.
  var S = {acct: null, npi: null, d: null, route: 'home', week: 0, tab: 'upcoming', q: '', pq: '', range: 30,
           showCancelled: false, revFilter: 'all', shownFor: null, loading: false, shell: null};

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
  var STATE_TEXT = {booked: 'Booked', completed: 'Completed', no_show: 'No-show', unmarked: 'Not marked', cancelled: 'Cancelled'};
  function stateBadge(a) {
    var s = state(a), t = STATE_TEXT[s];
    if (s === 'cancelled') t = a.cancelled_by === 'practice' ? 'Cancelled by office' : 'Cancelled by patient';
    return h('span', {class: 'badge st-' + s, text: t});
  }
  function appts() { return S.d.appointments; }
  function patientKey(a) { return (a.first_name + '|' + a.last_name + '|' + a.date_of_birth).toLowerCase(); }

  // ---------------------------------------------------------------- sign-in and loading
  function signIn(note) {
    S.shell = null;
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
                   ['availability', 'Online booking', 'Set your hours, visit reasons and time off. Patients book open times.'],
                   ['profile', 'Your profile', 'Add a photo, the insurance you take, languages and services.'],
                   ['reviews', 'Reviews', 'Patients rate their visit. Reply to them in public.'],
                   ['insights', 'Insights', 'See how many people view your profile and call you.']].map(function (x) {
        return h('li', {}, [icon(x[0]), h('div', {}, [h('strong', {text: x[1]}), h('span', {text: x[2]})])]);
      }))]);
    put(root, [h('div', {class: 'signin-wrap'}, [form, perks])]);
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
        put(root, [bar(), err(e.message)]);
      });
    });
  }

  // msg: a note to show at the top of the page after a change.
  function loadData(msg, keepScroll) {
    S.loading = true;
    return rpc('portal_data', {p_npi: S.npi}).then(function (d) {
      S.loading = false;
      S.d = d;
      store('dusa-npi', S.npi);
      render(msg, keepScroll);
    }).catch(function (e) { S.loading = false; put(root, [bar(), err(e.message)]); });
  }

  function bar() {
    return h('p', {class: 'muted adminbar'}, ['Signed in' + (S.acct ? ' as ' + S.acct.email : '') + ' · ', signOutBtn()]);
  }
  function signOutBtn() {
    return h('button', {type: 'button', class: 'linkish', text: 'Sign out', on: {click: function () { sb.auth.signOut().then(function () { signIn(); }); }}});
  }

  function noListing(acct) {
    S.shell = null;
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
    put(root, [h('div', {class: 'account-solo'}, kids)]);
  }

  // ---------------------------------------------------------------- the portal frame
  function routeFromHash() {
    var r = location.hash.replace(/^#\/?/, '');
    return ROUTES.some(function (x) { return x[0] === r; }) ? r : null;
  }

  function render(msg, keepScroll) {
    if (!S.shell) buildShell();
    fillSide();
    S.route = routeFromHash() || S.route || 'home';
    Array.prototype.forEach.call(S.shell.nav.querySelectorAll('a'), function (a) {
      if (a.getAttribute('data-r') === S.route) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var view = VIEWS[S.route]();
    var note = msg ? h('p', {class: 'ok', role: 'status', tabindex: '-1', text: msg}) : null;
    var y = window.scrollY;
    put(S.shell.main, [note].concat(view));
    if (keepScroll) window.scrollTo(0, y);
    else if (note) note.focus();
    return note;
  }

  function buildShell() {
    var nav = h('nav', {class: 'pnav', 'aria-label': 'Portal'}, ROUTES.map(function (r) {
      return h('a', {href: '#' + r[0], 'data-r': r[0]}, [icon(r[0]), h('span', {text: r[1]}), h('span', {class: 'pcount', hidden: true})]);
    }));
    var who = h('div', {class: 'pwho'});
    var foot = h('div', {class: 'pside-foot'});
    var main = h('div', {class: 'pmain', id: 'pmain'});
    var side = h('aside', {class: 'pside'}, [who, nav, foot]);
    put(root, [h('div', {class: 'portal'}, [side, main])]);
    S.shell = {who: who, nav: nav, foot: foot, main: main};
  }

  function fillSide() {
    var d = S.d, prof = d.profile || {}, list = S.acct.listings;
    var kids = [h('div', {class: 'pwho-row'}, [avatar(prof.photo_path, d.dentist, 'md'),
      h('div', {}, [h('strong', {text: d.dentist + (d.credential ? ', ' + d.credential : '')}),
                    h('span', {text: d.specialty + ' · ' + d.city + ', FL'})])])];
    if (list.length > 1) {
      var sel = h('select', {id: 'plisting', 'aria-label': 'Listing'}, list.map(function (l) {
        return h('option', {value: l.npi, text: l.dentist + ' (' + l.city + ')'});
      }));
      sel.value = S.npi;
      sel.addEventListener('change', function () { S.npi = sel.value; S.week = 0; loadData(); });
      kids.push(h('p', {class: 'pswitch'}, [h('label', {for: 'plisting', text: 'Listing'}), sel]));
    }
    put(S.shell.who, kids);
    put(S.shell.foot, [h('a', {href: d.url, target: '_blank', rel: 'noopener'}, [icon('out'), 'View your public profile']),
      h('p', {class: 'muted'}, [S.acct.email, h('br'), signOutBtn()])]);
    // counts beside the menu: unmarked past visits and reviews to reply to
    var counts = {appointments: appts().filter(function (a) { return state(a) === 'unmarked' && new Date(a.starts_at) > new Date(Date.now() - 14 * 864e5); }).length,
                  reviews: d.reviews.filter(function (r) { return !r.reply && !r.hidden; }).length};
    Array.prototype.forEach.call(S.shell.nav.querySelectorAll('a'), function (a) {
      var n = counts[a.getAttribute('data-r')] || 0, c = a.querySelector('.pcount');
      c.hidden = !n;
      c.textContent = n;
      c.setAttribute('aria-label', n + ' to do');
    });
  }

  function head(title, sub, extra) {
    return h('div', {class: 'phead2'}, [h('div', {}, [h('h1', {tabindex: '-1', text: title}), sub ? h('p', {class: 'muted', text: sub}) : null]), extra || null]);
  }

  // ---------------------------------------------------------------- dialog
  var dlg = null, dlgOpener = null;
  function openDialog(title, body, wide) {
    if (!dlg) {
      dlg = h('dialog', {class: 'pdlg', 'aria-labelledby': 'pdlgH'});
      dlg.addEventListener('close', function () { if (dlgOpener && document.contains(dlgOpener)) dlgOpener.focus(); });
      dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
      document.body.appendChild(dlg);
    }
    dlgOpener = document.activeElement;
    dlg.className = 'pdlg' + (wide ? ' wide' : '');
    put(dlg, [h('div', {class: 'pdlg-head'}, [h('h2', {id: 'pdlgH', text: title}),
      h('button', {type: 'button', class: 'x', 'aria-label': 'Close', text: '×', on: {click: function () { dlg.close(); }}})]),
      h('div', {class: 'pdlg-body'}, body)]);
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
    return dlg;
  }
  function closeDialog() { if (dlg && dlg.open) dlg.close(); }

  // ---------------------------------------------------------------- Home
  function viewHome() {
    var d = S.d, now = new Date(), t = today(), list = appts();
    var hour = Math.floor(minOfDay(now) / 60);
    var hello = (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening') + ', ' + d.dentist;
    var live = list.filter(function (a) { return a.status === 'booked'; });
    var todays = live.filter(function (a) { return dayKey(new Date(a.starts_at)) === t; });
    var week = live.filter(function (a) { var s = new Date(a.starts_at); return s > now && s < new Date(now.getTime() + 7 * 864e5); });
    var fresh = list.filter(function (a) { return new Date(a.created_at) > new Date(now.getTime() - 7 * 864e5); });
    var views = statSum('view', addDays(t, -29), t);
    var out = [head(hello, longDate(now.toISOString()))];
    if (!d.settings.booking_enabled) {
      out.push(h('div', {class: 'callout'}, [h('p', {}, [h('strong', {text: 'Online booking is off. '}),
        'Patients cannot book you on DentistryUSA yet. Set your hours and turn it on.']), h('a', {class: 'btn', href: '#availability', text: 'Set up online booking'})]));
    }
    out.push(h('ul', {class: 'kpis'}, [kpi('Today', todays.length, plural(todays.length, 'appointment')),
      kpi('Next 7 days', week.length, plural(week.length, 'appointment')),
      kpi('New bookings', fresh.length, 'in the last 7 days'),
      kpi('Profile views', views, 'in the last 30 days')]));
    var next = live.filter(function (a) { return new Date(a.starts_at) > now; })[0];
    var sched = h('section', {class: 'card'}, [h('h2', {text: 'Today’s schedule'}),
      todays.length ? apptList(todays, false) : h('p', {class: 'muted', text: 'No appointments today.' + (next ? ' Next: ' + name(next) + ', ' + whenText(next.starts_at) + '.' : '')}),
      h('p', {class: 'after'}, [h('a', {href: '#calendar', text: 'Open the calendar'})])]);
    out.push(h('div', {class: 'home-grid'}, [sched, todo()]));
    return out;
  }
  function kpi(label, n, sub) {
    return h('li', {class: 'kpi'}, [h('span', {class: 'kpi-l', text: label}), h('strong', {text: String(n)}), h('span', {class: 'kpi-s', text: sub})]);
  }
  function checklist() {
    var d = S.d, p = d.profile || {};
    return [[!!p.photo_path, 'Add a photo', '#profile'], [!!(p.about || '').trim(), 'Write a short About', '#profile'],
            [(p.insurances || []).length > 0, 'List the insurance you take', '#profile'],
            [(p.languages || []).length > 0, 'Add the languages you speak', '#profile'],
            [(p.services || []).length > 0, 'List your services', '#profile'],
            [d.hours.length > 0, 'Set your opening hours', '#availability'],
            [d.settings.booking_enabled, 'Turn on online booking', '#availability']];
  }
  function todo() {
    var d = S.d, items = [];
    var unmarked = appts().filter(function (a) { return state(a) === 'unmarked' && new Date(a.starts_at) > new Date(Date.now() - 14 * 864e5); });
    var noReply = d.reviews.filter(function (r) { return !r.reply && !r.hidden; });
    if (unmarked.length) items.push(h('li', {}, [h('a', {href: '#appointments', on: {click: function () { S.tab = 'past'; }}, text: 'Mark ' + plural(unmarked.length, 'past visit') + ' as completed or no-show'})]));
    if (noReply.length) items.push(h('li', {}, [h('a', {href: '#reviews', on: {click: function () { S.revFilter = 'reply'; }}, text: 'Reply to ' + plural(noReply.length, 'review')})]));
    var cl = checklist(), done = cl.filter(function (x) { return x[0]; }).length, pct = Math.round(done / cl.length * 100);
    return h('section', {class: 'card'}, [h('h2', {text: 'To do'}),
      items.length ? h('ul', {class: 'todo'}, items) : h('p', {class: 'muted', text: 'Nothing waiting on you.'}),
      h('h3', {text: 'Your profile is ' + pct + '% complete'}),
      h('div', {class: 'meter', role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': 'Profile complete'},
        [h('span', {style: 'width:' + pct + '%'})]),
      h('ul', {class: 'checks'}, cl.map(function (x) {
        return h('li', {class: x[0] ? 'yes' : 'no'}, [h('span', {class: 'sr', text: x[0] ? 'Done: ' : 'To do: '}),
          x[0] ? x[1] : h('a', {href: x[2], text: x[1]})]);
      }))]);
  }

  // A list of appointments; each opens its details.
  function apptList(list, withDate) {
    return h('ul', {class: 'alist'}, list.map(function (a) {
      return h('li', {}, [h('button', {type: 'button', class: 'arow st-' + state(a), on: {click: function () { apptDialog(a.id); }}}, [
        h('span', {class: 'atime'}, [withDate ? h('b', {text: keyText(dayKey(new Date(a.starts_at)))}) : null, timeText(a.starts_at)]),
        h('span', {class: 'awho'}, [h('strong', {text: name(a)}), h('span', {text: a.reason + ' · ' + (a.patient_type === 'new' ? 'New patient' : 'Returning')})]),
        stateBadge(a)])]);
    }));
  }

  // ---------------------------------------------------------------- Calendar
  function viewCalendar() {
    var t = today(), base = addDays(t, S.week * 7), monday = addDays(base, -((weekday(base) + 6) % 7));
    var days = [0, 1, 2, 3, 4, 5, 6].map(function (i) { return addDays(monday, i); });
    var list = appts().filter(function (a) {
      var k = dayKey(new Date(a.starts_at));
      return k >= days[0] && k <= days[6] && (S.showCancelled || a.status !== 'cancelled');
    });
    var hours = S.d.hours, from = 8 * 60, to = 18 * 60;
    hours.forEach(function (x) { from = Math.min(from, toMin(x.start)); to = Math.max(to, toMin(x.end)); });
    list.forEach(function (a) { var m = minOfDay(new Date(a.starts_at)); from = Math.min(from, m); to = Math.max(to, m + a.minutes); });
    from = Math.floor(from / 60) * 60; to = Math.min(24 * 60, Math.ceil(to / 60) * 60);
    var PX = 56 / 60;   // pixels per minute
    var label = keyText(days[0], {month: 'short', day: 'numeric'}) + ' – ' + keyText(days[6], {month: 'short', day: 'numeric', year: 'numeric'});
    var cancelled = h('input', {type: 'checkbox', id: 'calcx', checked: S.showCancelled, on: {change: function (e) { S.showCancelled = e.target.checked; render(null, true); }}});
    var tools = h('div', {class: 'caltools'}, [
      h('button', {type: 'button', class: 'wk', 'aria-label': 'Previous week', text: '‹', on: {click: function () { S.week--; render(null, true); }}}),
      h('button', {type: 'button', class: 'btn ghost sm', text: 'This week', disabled: S.week === 0, on: {click: function () { S.week = 0; render(null, true); }}}),
      h('button', {type: 'button', class: 'wk', 'aria-label': 'Next week', text: '›', on: {click: function () { S.week++; render(null, true); }}}),
      h('strong', {class: 'calweek', 'aria-live': 'polite', text: label}),
      h('label', {class: 'opt', for: 'calcx'}, [cancelled, ' Show cancelled']),
      h('button', {type: 'button', class: 'btn sm', text: 'Add time off', on: {click: timeOffDialog}})]);

    // grid: hour labels, then one column per day
    var gutter = h('div', {class: 'cal-gutter', 'aria-hidden': 'true'});
    for (var m = from; m < to; m += 60) gutter.appendChild(h('span', {style: 'height:' + 60 * PX + 'px', text: minText(m)}));
    var cols = days.map(function (k) {
      var col = h('div', {class: 'cal-col' + (k === t ? ' today' : ''), style: 'height:' + (to - from) * PX + 'px'});
      hours.filter(function (x) { return x.weekday === weekday(k); }).forEach(function (x) {
        col.appendChild(h('span', {class: 'cal-open', style: 'top:' + (toMin(x.start) - from) * PX + 'px;height:' + (toMin(x.end) - toMin(x.start)) * PX + 'px'}));
      });
      offOn(k).forEach(function (o) {
        var a = Math.max(o.from, from), b = Math.min(o.to, to);
        if (b > a) col.appendChild(h('span', {class: 'cal-off', style: 'top:' + (a - from) * PX + 'px;height:' + (b - a) * PX + 'px'}, [h('span', {text: o.label || 'Time off'})]));
      });
      list.filter(function (a) { return dayKey(new Date(a.starts_at)) === k; }).forEach(function (a) {
        var top = (minOfDay(new Date(a.starts_at)) - from) * PX;
        col.appendChild(h('button', {type: 'button', class: 'cal-appt st-' + state(a), style: 'top:' + top + 'px;height:' + Math.max(22, a.minutes * PX - 2) + 'px',
          'aria-label': name(a) + ', ' + keyText(k, {weekday: 'long', month: 'long', day: 'numeric'}) + ' at ' + timeText(a.starts_at) + ', ' + STATE_TEXT[state(a)],
          on: {click: function () { apptDialog(a.id); }}}, [h('b', {text: timeText(a.starts_at)}), ' ' + name(a)]));
      });
      return col;
    });
    var headRow = h('div', {class: 'cal-head'}, [h('span', {})].concat(days.map(function (k) {
      return h('span', {class: k === t ? 'today' : null}, [h('b', {text: keyText(k, {weekday: 'short'})}), keyText(k, {month: 'short', day: 'numeric'})]);
    })));
    var grid = h('div', {class: 'cal-grid'}, [headRow, h('div', {class: 'cal-body'}, [gutter].concat(cols))]);

    // phones: the same week as a list
    var agenda = h('div', {class: 'cal-agenda'}, days.map(function (k) {
      var dayList = list.filter(function (a) { return dayKey(new Date(a.starts_at)) === k; });
      var offs = offOn(k);
      return h('section', {class: 'agday' + (k === t ? ' today' : '')}, [h('h2', {text: keyText(k, {weekday: 'long', month: 'short', day: 'numeric'})}),
        offs.length ? h('p', {class: 'muted', text: offs.map(function (o) { return (o.label || 'Time off') + (o.from === 0 && o.to === 1440 ? ' (all day)' : ' ' + minText(o.from) + '–' + minText(o.to)); }).join(' · ')}) : null,
        dayList.length ? apptList(dayList, false) : h('p', {class: 'muted', text: 'No appointments.'})]);
    }));
    return [head('Calendar', 'Times are in ' + (TZ_NAME[tz()] || tz()) + '. Shaded hours are your opening hours.'), tools,
            h('div', {class: 'legend', 'aria-hidden': 'true'}, ['booked', 'completed', 'no_show', 'unmarked'].map(function (s) {
              return h('span', {class: 'lg st-' + s, text: STATE_TEXT[s]}); }).concat([h('span', {class: 'lg off', text: 'Time off'})])),
            grid, agenda];
  }
  function toMin(hhmm) { var p = hhmm.split(':'); return +p[0] * 60 + (+p[1]); }
  // Time off on one day, as minutes from midnight.
  function offOn(k) {
    var out = [];
    S.d.time_off.forEach(function (o) {
      var sk = dayKey(new Date(o.starts_at)), ek = dayKey(new Date(o.ends_at));
      var em = minOfDay(new Date(o.ends_at));
      if (em === 0) { ek = addDays(ek, -1); em = 1440; }
      if (k < sk || k > ek) return;
      out.push({from: k === sk ? minOfDay(new Date(o.starts_at)) : 0, to: k === ek ? em : 1440, label: o.label});
    });
    return out;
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
      ['Patient', (a.patient_type === 'new' ? 'New patient' : 'Returning patient') + (a.booked_for === 'someone_else' ? ', booked by someone else' : '')],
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
    ]);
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

  // ---------------------------------------------------------------- Appointments
  function viewAppointments() {
    var now = new Date(), all = appts();
    var groups = {
      upcoming: all.filter(function (a) { return a.status === 'booked' && ends(a) >= now; }),
      past: all.filter(function (a) { return a.status === 'booked' && ends(a) < now; }).reverse(),
      cancelled: all.filter(function (a) { return a.status === 'cancelled'; }).reverse()
    };
    var q = S.q.trim().toLowerCase(), digits = q.replace(/\D/g, '');
    var list = groups[S.tab].filter(function (a) {
      return !q || name(a).toLowerCase().indexOf(q) >= 0 || a.email.toLowerCase().indexOf(q) >= 0 || (digits.length >= 3 && a.phone.indexOf(digits) >= 0);
    });
    var tabs = h('div', {class: 'tabs', role: 'tablist', 'aria-label': 'Appointments'}, [['upcoming', 'Upcoming'], ['past', 'Past'], ['cancelled', 'Cancelled']].map(function (t) {
      return h('button', {type: 'button', role: 'tab', 'aria-selected': S.tab === t[0] ? 'true' : 'false', on: {click: function () { S.tab = t[0]; render(null, true); }}},
        [t[1] + ' ', h('small', {text: String(groups[t[0]].length)})]);
    }));
    var search = h('input', {type: 'search', id: 'aq', placeholder: 'Name, phone or email', value: S.q});
    var results = h('div', {});
    search.addEventListener('input', function () { S.q = search.value; put(results, [byDay(filterList())]); });
    function filterList() {
      var qq = S.q.trim().toLowerCase(), dd = qq.replace(/\D/g, '');
      return groups[S.tab].filter(function (a) {
        return !qq || name(a).toLowerCase().indexOf(qq) >= 0 || a.email.toLowerCase().indexOf(qq) >= 0 || (dd.length >= 3 && a.phone.indexOf(dd) >= 0);
      });
    }
    function byDay(l) {
      if (!l.length) return h('p', {class: 'muted empty', text: S.q ? 'No appointments match.' : S.tab === 'upcoming' ? 'No upcoming appointments.' + (S.d.settings.booking_enabled ? '' : ' Turn on online booking to take them.') : 'Nothing here yet.'});
      var out = h('div', {}), cur = null, chunk = [];
      function flush() { if (chunk.length) { out.appendChild(h('h2', {class: 'dayh', text: keyText(cur, {weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'})})); out.appendChild(apptList(chunk, false)); } }
      l.forEach(function (a) { var k = dayKey(new Date(a.starts_at)); if (k !== cur) { flush(); cur = k; chunk = []; } chunk.push(a); });
      flush();
      return out;
    }
    put(results, [byDay(list)]);
    var hint = S.tab === 'past' && groups.past.some(function (a) { return state(a) === 'unmarked'; })
      ? h('p', {class: 'muted', text: 'Open a past visit to mark it completed or a no-show. Only completed visits can be reviewed by the patient.'}) : null;
    return [head('Appointments', 'Bookings from your DentistryUSA profile.'), h('div', {class: 'listtools'}, [tabs,
      h('p', {class: 'searchp'}, [h('label', {class: 'sr', for: 'aq', text: 'Search appointments'}), search])]), hint, results];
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
      p.last = p.last;
      p.lastVisit = past.length ? past[past.length - 1] : null;
      p.next = up.length ? up[0] : null;
      p.done = past.filter(function (a) { return a.attendance !== 'no_show'; }).length;
      p.noShows = past.filter(function (a) { return a.attendance === 'no_show'; }).length;
      return p;
    }).sort(function (x, y) { return (x.last + x.first).toLowerCase() < (y.last + y.first).toLowerCase() ? -1 : 1; });
  }
  function viewPatients() {
    var all = patients();
    var search = h('input', {type: 'search', id: 'pq', placeholder: 'Search patients', value: S.pq});
    var body = h('div', {});
    function draw() {
      var q = S.pq.trim().toLowerCase();
      var l = all.filter(function (p) { return !q || (p.first + ' ' + p.last + ' ' + p.email + ' ' + p.phone).toLowerCase().indexOf(q) >= 0; });
      if (!l.length) return put(body, [h('p', {class: 'muted empty', text: all.length ? 'No patients match.' : 'Patients appear here once they book online.'})]);
      put(body, [h('div', {class: 'tablewrap'}, [h('table', {class: 'ptable'}, [
        h('thead', {}, [h('tr', {}, ['Patient', 'Date of birth', 'Phone', 'Visits', 'Last visit', 'Next visit'].map(function (t) { return h('th', {scope: 'col', text: t}); }))]),
        h('tbody', {}, l.map(function (p) {
          return h('tr', {}, [h('th', {scope: 'row'}, [h('button', {type: 'button', class: 'linkish', text: p.first + ' ' + p.last, on: {click: function () { patientDialog(p); }}})]),
            h('td', {text: dobText(p.dob)}), h('td', {}, [h('a', {href: 'tel:+1' + p.phone, text: phoneText(p.phone)})]),
            h('td', {text: String(p.done) + (p.noShows ? ' (' + plural(p.noShows, 'no-show') + ')' : '')}),
            h('td', {text: p.lastVisit ? dateText(p.lastVisit.starts_at) : '–'}),
            h('td', {text: p.next ? dateText(p.next.starts_at) : '–'})]);
        }))])]), h('p', {class: 'muted', text: plural(l.length, 'patient')})]);
    }
    search.addEventListener('input', function () { S.pq = search.value; draw(); });
    draw();
    return [head('Patients', 'Everyone who booked you on DentistryUSA, with their visits.'),
            h('p', {class: 'searchp'}, [h('label', {class: 'sr', for: 'pq', text: 'Search patients'}), search]), body];
  }
  function patientDialog(p) {
    openDialog(p.first + ' ' + p.last, [h('dl', {class: 'facts'}, [
      h('dt', {text: 'Date of birth'}), h('dd', {text: dobText(p.dob)}),
      h('dt', {text: 'Phone'}), h('dd', {}, [h('a', {href: 'tel:+1' + p.phone, text: phoneText(p.phone)})]),
      h('dt', {text: 'Email'}), h('dd', {}, [h('a', {href: 'mailto:' + p.email, text: p.email})]),
      h('dt', {text: 'Visits'}), h('dd', {text: p.done + ' completed or not marked' + (p.noShows ? ', ' + plural(p.noShows, 'no-show') : '')})]),
      h('h3', {text: 'Appointments'}), apptList(p.visits.slice().reverse(), true)]);
  }

  // ---------------------------------------------------------------- Availability
  function viewAvailability() {
    var d = S.d, st = d.settings, id = function (s) { return 'av-' + s; };
    var enabled = h('input', {type: 'checkbox', id: id('on'), checked: st.booking_enabled});
    var newPts = h('input', {type: 'checkbox', id: id('new'), checked: st.accepting_new});
    var slot = select(id('slot'), st.slot_minutes, [[15, '15 minutes'], [20, '20 minutes'], [30, '30 minutes'], [45, '45 minutes'], [60, '1 hour']]);
    var notice = select(id('notice'), st.min_notice_hours, [[0, 'No notice'], [1, '1 hour'], [2, '2 hours'], [4, '4 hours'], [12, '12 hours'], [24, '1 day'], [48, '2 days'], [72, '3 days']]);
    var ahead = select(id('ahead'), st.days_ahead, [[7, '1 week'], [14, '2 weeks'], [21, '3 weeks'], [28, '4 weeks'], [42, '6 weeks'], [60, '60 days']]);
    var zone = select(id('tz'), st.timezone, [['America/New_York', 'Eastern Time'], ['America/Chicago', 'Central Time (western Panhandle)']]);
    var reasons = h('fieldset', {class: 'checkgrid'}, [h('legend', {text: 'Visit reasons patients can book online'})].concat(st.all_reasons.map(function (r, i) {
      return h('label', {class: 'opt'}, [h('input', {type: 'checkbox', name: 'reason', value: r, checked: st.reasons.indexOf(r) >= 0, id: id('r' + i)}), ' ' + r]);
    })));
    var hours = hoursEditor(d);
    var e = h('p', {class: 'err', role: 'alert', tabindex: '-1', hidden: true});
    var btn = h('button', {class: 'btn', type: 'submit', text: 'Save availability'});
    zone.addEventListener('change', function () { hours.querySelector('legend').textContent = 'Opening hours (' + (TZ_NAME[zone.value] || zone.value) + ')'; });
    var form = h('form', {class: 'avform', novalidate: true}, [
      h('section', {class: 'card'}, [h('h2', {text: 'Online booking'}),
        h('label', {class: 'opt big', for: id('on')}, [enabled, h('span', {}, [h('strong', {text: 'Let patients book online'}), h('span', {class: 'hint', text: 'Open times show on your profile and in search.'})])]),
        h('label', {class: 'opt big', for: id('new')}, [newPts, h('span', {}, [h('strong', {text: 'Taking new patients'}), h('span', {class: 'hint', text: 'When off, only returning patients can book online.'})])])]),
      h('section', {class: 'card'}, [h('h2', {text: 'Appointment rules'}), h('div', {class: 'setgrid'}, [
        h('p', {}, [h('label', {for: id('slot'), text: 'Appointment length'}), slot]),
        h('p', {}, [h('label', {for: id('notice'), text: 'Notice you need before a visit'}), notice]),
        h('p', {}, [h('label', {for: id('ahead'), text: 'How far ahead patients can book'}), ahead]),
        h('p', {}, [h('label', {for: id('tz'), text: 'Time zone'}), zone])]), reasons]),
      h('section', {class: 'card'}, [hours]),
      h('div', {class: 'savebar'}, [e, btn])]);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      e.hidden = true;
      var got = collectHours(form);
      var picked = Array.prototype.map.call(form.querySelectorAll('input[name=reason]:checked'), function (x) { return x.value; });
      var bad = got.error || (!picked.length ? 'Choose at least one visit reason.' : '') ||
                (enabled.checked && !got.hours.length ? 'Add your opening hours before you turn on online booking.' : '');
      if (bad) { e.textContent = bad; e.hidden = false; e.focus(); return; }
      btn.disabled = true;
      btn.textContent = 'Saving…';
      rpc('save_availability', {p_npi: S.npi, p_enabled: enabled.checked, p_slot_minutes: +slot.value, p_min_notice_hours: +notice.value,
                                p_days_ahead: +ahead.value, p_timezone: zone.value, p_hours: got.hours,
                                p_accepting_new: newPts.checked, p_reasons: picked})
        .then(function () { return loadData(enabled.checked ? 'Saved. Patients can book open times on your profile.' : 'Saved. Online booking is off.'); })
        .catch(function (x) { btn.disabled = false; btn.textContent = 'Save availability'; e.textContent = x.message; e.hidden = false; e.focus(); });
    });
    return [head('Availability', 'When and how patients can book you online.'), form, timeOffCard()];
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
        h('button', {type: 'button', class: 'btn sm', text: 'Add time off', on: {click: timeOffDialog}})]),
      h('p', {class: 'muted', text: 'Holidays, conferences or a closed afternoon. Patients cannot book during time off.'}),
      list.length ? h('ul', {class: 'offlist'}, list.map(function (o) {
        return h('li', {}, [h('span', {}, [h('strong', {text: o.label || 'Time off'}), ' · ' + offText(o)]),
          h('button', {type: 'button', class: 'linkish', text: 'Remove', 'aria-label': 'Remove time off: ' + (o.label || '') + ' ' + offText(o), on: {click: function (e) {
            e.target.disabled = true;
            rpc('delete_time_off', {p_id: o.id}).then(function () { return loadData('Time off removed.', true); })
              .catch(function (x) { e.target.disabled = false; alert(x.message); });
          }}})]);
      })) : h('p', {class: 'muted', text: 'No time off coming up.'})]);
  }
  function timeOffDialog() {
    var t = today();
    var from = h('input', {type: 'date', id: 'tofrom', value: t, min: t, required: true});
    var to = h('input', {type: 'date', id: 'toto', value: t, min: t, required: true});
    var allDay = h('input', {type: 'checkbox', id: 'toall', checked: true});
    var ft = h('input', {type: 'time', id: 'toft', step: '900', value: '12:00'});
    var tt = h('input', {type: 'time', id: 'tott', step: '900', value: '17:00'});
    var times = h('div', {class: 'two', hidden: true}, [h('p', {}, [h('label', {for: 'toft', text: 'From'}), ft]), h('p', {}, [h('label', {for: 'tott', text: 'Until'}), tt])]);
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
    openDialog('Add time off', [form]);
    from.focus();
  }

  // ---------------------------------------------------------------- Profile
  function viewProfile() {
    var d = S.d, p = d.profile || {};
    var photoPath = p.photo_path || null;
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
      var cur = S.d.profile || {}, old = cur.photo_path;
      var body = {photo_path: path, practice_name: cur.practice_name || '', about: cur.about || '', education: cur.education || '',
                  languages: cur.languages || [], insurances: cur.insurances || [], services: cur.services || [], website: cur.website || ''};
      return rpc('save_profile', {p_npi: S.npi, p_profile: body}).then(function () {
        S.d.profile = Object.assign({}, cur, {photo_path: path});
        S.acct.listings.forEach(function (l) { if (l.npi === S.npi) l.photo_path = path; });
        if (old && old !== path) sb.storage.from('listing-photos').remove([old]);
        put(pic, [avatar(path, S.d.dentist, 'xl')]);
        removeBtn.hidden = !path;
        fillSide();
      });
    }
    var pname = h('input', {id: 'pname', maxlength: '120', value: p.practice_name || '', autocomplete: 'organization'});
    var about = h('textarea', {id: 'pabout', rows: '6', maxlength: '1500'});
    about.value = p.about || '';
    var aboutN = h('span', {class: 'hint', id: 'paboutN'});
    var countAbout = function () { aboutN.textContent = about.value.length + ' of 1,500 characters'; };
    about.addEventListener('input', countAbout); countAbout();
    var edu = h('textarea', {id: 'pedu', rows: '3', maxlength: '600'});
    edu.value = p.education || '';
    var site = h('input', {id: 'psite', type: 'url', inputmode: 'url', maxlength: '200', value: p.website || '', placeholder: 'www.yourpractice.com'});
    var langs = picker('Languages spoken', 'lang', LANGS, p.languages || [], 'Other languages, separated by commas');
    var ins = picker('Insurance accepted', 'ins', INSURANCE, p.insurances || [], 'Other plans, separated by commas');
    var srv = picker('Services', 'srv', SERVICES, p.services || [], 'Other services, separated by commas');
    var btn = h('button', {class: 'btn', type: 'submit', text: 'Save profile'});
    var form = h('form', {class: 'profform', novalidate: true}, [
      h('section', {class: 'card'}, [h('h2', {text: 'Photo'}), h('div', {class: 'photorow'}, [pic, h('div', {}, [
        h('p', {class: 'muted', text: 'A clear, friendly headshot works best. We crop it to a square.'}),
        h('p', {class: 'actions'}, [file, h('label', {for: 'pfile', class: 'btn ghost sm', text: photoPath ? 'Change photo' : 'Upload a photo'}), removeBtn]), pmsg])])]),
      h('section', {class: 'card'}, [h('h2', {text: 'About'}),
        h('p', {}, [h('label', {for: 'pname'}, ['Practice name ', h('span', {class: 'opt-label', text: '(optional)'})]), pname]),
        h('p', {}, [h('label', {for: 'pabout', text: 'About you and your practice'}), about, aboutN]),
        h('p', {}, [h('label', {for: 'pedu'}, ['Education and training ', h('span', {class: 'opt-label', text: '(optional)'})]), edu]),
        h('p', {}, [h('label', {for: 'psite'}, ['Website ', h('span', {class: 'opt-label', text: '(optional)'})]), site])]),
      h('section', {class: 'card'}, [h('h2', {text: 'Insurance'}), ins.el]),
      h('section', {class: 'card'}, [h('h2', {text: 'Languages'}), langs.el]),
      h('section', {class: 'card'}, [h('h2', {text: 'Services'}), srv.el]),
      h('section', {class: 'card'}, [h('h2', {text: 'From the NPI registry'}),
        h('p', {class: 'muted'}, ['These come from the public NPI registry. To correct them, update your NPI record, or email ', h('a', {href: 'mailto:' + SUPPORT, text: SUPPORT}), '.']),
        h('dl', {class: 'facts'}, [h('dt', {text: 'Name'}), h('dd', {text: d.dentist + (d.credential ? ', ' + d.credential : '')}),
          h('dt', {text: 'Specialty'}), h('dd', {text: d.specialty}), h('dt', {text: 'Address'}), h('dd', {text: d.address || 'Address on file'}),
          h('dt', {text: 'Phone'}), h('dd', {text: d.phone ? phoneText(d.phone) : '–'}), h('dt', {text: 'NPI'}), h('dd', {text: d.npi})])]),
      h('div', {class: 'savebar'}, [e, btn, h('a', {href: d.url, target: '_blank', rel: 'noopener', text: 'View your public profile'})])]);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      e.hidden = true;
      btn.disabled = true;
      btn.textContent = 'Saving…';
      var cur = S.d.profile || {};
      rpc('save_profile', {p_npi: S.npi, p_profile: {photo_path: cur.photo_path || null, practice_name: pname.value, about: about.value,
        education: edu.value, website: site.value, languages: langs.value(), insurances: ins.value(), services: srv.value()}})
        .then(function () { return loadData('Profile saved. It shows on your public profile now.'); })
        .catch(function (x) { btn.disabled = false; btn.textContent = 'Save profile'; showErr(x.message); });
    });
    return [head('Profile', 'What patients see on your DentistryUSA profile.'), form];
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
          .catch(function (x) { ev.target.disabled = false; alert(x.message); });
      }}})]) : null]);
  }

  // ---------------------------------------------------------------- Insights
  function statSum(kind, fromKey, toKey) {
    return S.d.stats.reduce(function (s, x) { return s + (x.kind === kind && x.day >= fromKey && x.day <= toKey ? Number(x.n) : 0); }, 0);
  }
  function viewInsights() {
    var n = S.range, t = today(), from = addDays(t, -(n - 1)), pFrom = addDays(from, -n), pTo = addDays(from, -1);
    var inRange = function (iso, a, b) { var k = dayKey(new Date(iso)); return k >= a && k <= b; };
    var all = appts();
    function count(test, a, b) { return all.filter(function (x) { return test(x) && inRange(x.created_at, a, b); }).length; }
    var booked = function () { return true; };
    var metric = [
      ['Profile views', statSum('view', from, t), statSum('view', pFrom, pTo)],
      ['Phone clicks', statSum('call', from, t), statSum('call', pFrom, pTo)],
      ['Website clicks', statSum('website', from, t), statSum('website', pFrom, pTo)],
      ['Bookings', count(booked, from, t), count(booked, pFrom, pTo)],
      ['Cancellations', all.filter(function (x) { return x.status === 'cancelled' && x.cancelled_at && inRange(x.cancelled_at, from, t); }).length, null],
      ['No-shows', all.filter(function (x) { return x.attendance === 'no_show' && inRange(x.starts_at, from, t); }).length, null]];
    var rangeTabs = h('div', {class: 'tabs', role: 'tablist', 'aria-label': 'Period'}, [[30, 'Last 30 days'], [90, 'Last 90 days']].map(function (r) {
      return h('button', {type: 'button', role: 'tab', 'aria-selected': S.range === r[0] ? 'true' : 'false', text: r[1], on: {click: function () { S.range = r[0]; render(null, true); }}});
    }));
    var kpis = h('ul', {class: 'kpis six'}, metric.map(function (m) {
      var diff = m[2] === null || !m[2] ? null : Math.round((m[1] - m[2]) / m[2] * 100);
      return h('li', {class: 'kpi'}, [h('span', {class: 'kpi-l', text: m[0]}), h('strong', {text: String(m[1])}),
        h('span', {class: 'kpi-s' + (diff === null ? '' : diff >= 0 ? ' up' : ' down'), text: diff === null ? (m[2] === null ? 'in this period' : 'vs. ' + m[2] + ' before') : (diff >= 0 ? '+' : '') + diff + '% vs. the ' + n + ' days before'})]);
    }));
    // daily views
    var days = [], max = 1;
    for (var i = 0; i < n; i++) { var k = addDays(from, i), v = statSum('view', k, k); days.push([k, v]); max = Math.max(max, v); }
    var chart = h('figure', {class: 'chart'}, [h('figcaption', {}, [h('strong', {text: 'Profile views per day'}), h('span', {class: 'muted', text: ' Each visitor counts once a day.'})]),
      h('div', {class: 'bars', 'aria-hidden': 'true'}, days.map(function (x) {
        return h('span', {class: 'vbar', title: keyText(x[0]) + ': ' + x[1], style: 'height:' + Math.max(x[1] ? 4 : 1, x[1] / max * 100) + '%'});
      })),
      h('div', {class: 'barlabels', 'aria-hidden': 'true'}, [h('span', {text: keyText(from, {month: 'short', day: 'numeric'})}), h('span', {text: keyText(t, {month: 'short', day: 'numeric'})})]),
      h('details', {}, [h('summary', {text: 'Show as a table'}), h('table', {class: 'ptable small'}, [h('thead', {}, [h('tr', {}, [h('th', {scope: 'col', text: 'Day'}), h('th', {scope: 'col', text: 'Views'})])]),
        h('tbody', {}, days.slice().reverse().map(function (x) { return h('tr', {}, [h('td', {text: keyText(x[0])}), h('td', {text: String(x[1])})]); }))])])]);
    // bookings by reason, new vs returning, busiest days
    var recent = all.filter(function (x) { return inRange(x.created_at, from, t); });
    var reasons = {};
    recent.forEach(function (x) { reasons[x.reason] = (reasons[x.reason] || 0) + 1; });
    var newN = recent.filter(function (x) { return x.patient_type === 'new'; }).length;
    var wd = [0, 0, 0, 0, 0, 0, 0];
    all.filter(function (x) { return x.status === 'booked' && inRange(x.starts_at, from, t); }).forEach(function (x) { wd[weekday(dayKey(new Date(x.starts_at)))]++; });
    return [head('Insights', 'How patients find and book you on DentistryUSA.'), rangeTabs, kpis, h('section', {class: 'card'}, [chart]),
      h('div', {class: 'home-grid'}, [
        h('section', {class: 'card'}, [h('h2', {text: 'Bookings by reason'}), hbars(Object.keys(reasons).sort(function (a, b) { return reasons[b] - reasons[a]; }).map(function (r) { return [r, reasons[r]]; }), 'No bookings in this period.'),
          recent.length ? h('p', {class: 'muted', text: newN + ' new and ' + (recent.length - newN) + ' returning patients booked.'}) : null]),
        h('section', {class: 'card'}, [h('h2', {text: 'Visits by weekday'}), hbars(DAYS.map(function (x) { return [x[1], wd[x[0]]]; }).filter(function (x) { return x[1]; }), 'No visits in this period.')])])];
  }
  function hbars(rows, empty) {
    if (!rows.length) return h('p', {class: 'muted', text: empty});
    var max = Math.max.apply(null, rows.map(function (r) { return r[1]; }));
    return h('ul', {class: 'dist wide'}, rows.map(function (r) {
      return h('li', {}, [h('span', {text: r[0]}), h('span', {class: 'distbar', 'aria-hidden': 'true'}, [h('span', {style: 'width:' + (r[1] / max * 100) + '%'})]), h('span', {text: String(r[1])})]);
    }));
  }

  // ---------------------------------------------------------------- Settings
  function viewSettings() {
    var d = S.d, owner = d.role === 'owner';
    var email = h('input', {type: 'email', id: 'temail', autocomplete: 'off', placeholder: 'name@yourpractice.com'});
    var e = h('p', {class: 'err', role: 'alert', tabindex: '-1', hidden: true});
    var team = h('section', {class: 'card'}, [h('h2', {text: 'Team'}),
      h('p', {class: 'muted', text: 'People on your team sign in here with their own email and can do everything except change the team.'}),
      h('ul', {class: 'offlist'}, [h('li', {}, [h('span', {}, [h('strong', {text: d.owner_email}), ' · Owner'])])].concat(d.team.map(function (m) {
        return h('li', {}, [h('span', {}, [h('strong', {text: m.email}), ' · Team since ' + dateText(m.added_at)]),
          owner || m.email === S.acct.email ? h('button', {type: 'button', class: 'linkish', text: m.email === S.acct.email ? 'Leave' : 'Remove', on: {click: function (ev) {
            if (!confirm(m.email === S.acct.email ? 'Leave this listing? You will lose access.' : 'Remove ' + m.email + ' from the team?')) return;
            ev.target.disabled = true;
            rpc('remove_team_member', {p_npi: S.npi, p_email: m.email}).then(function () {
              if (m.email === S.acct.email) { S.npi = null; return load('You left the listing.'); }
              return loadData('Removed ' + m.email + '.', true);
            }).catch(function (x) { ev.target.disabled = false; alert(x.message); });
          }}}) : null]);
      }))),
      owner ? h('form', {class: 'teamform', novalidate: true, on: {submit: function (ev) {
        ev.preventDefault();
        e.hidden = true;
        var v = email.value.trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { e.textContent = 'Please enter a valid email address.'; e.hidden = false; return e.focus(); }
        rpc('add_team_member', {p_npi: S.npi, p_email: v}).then(function () {
          return loadData('Added ' + v.toLowerCase() + '. They can sign in at ' + location.host + '/account/ with that email.', true);
        }).catch(function (x) { e.textContent = x.message; e.hidden = false; e.focus(); });
      }}}, [h('label', {for: 'temail', text: 'Add someone by email'}), h('span', {class: 'copyrow'}, [email, h('button', {type: 'submit', class: 'btn sm', text: 'Add'})]), e])
        : h('p', {class: 'muted', text: 'Only the owner can add or remove people.'})]);
    return [head('Settings', null),
      h('section', {class: 'card'}, [h('h2', {text: 'Your account'}), h('dl', {class: 'facts'}, [
        h('dt', {text: 'Signed in as'}), h('dd', {text: S.acct.email}),
        h('dt', {text: 'Your role'}), h('dd', {text: owner ? 'Owner' : 'Team member'}),
        h('dt', {text: 'Listing'}), h('dd', {}, [h('a', {href: d.url, text: d.dentist}), ' · NPI ' + d.npi])]),
        h('p', {class: 'actions'}, [signOutBtn()])]),
      team,
      h('section', {class: 'card'}, [h('h2', {text: 'Plan'}), h('p', {}, [h('strong', {text: 'Free listing. '}), 'Everything in this portal is free for now. Paid plans with sponsored placement are coming soon.']),
        h('p', {}, [h('a', {href: '/pricing/', text: 'See pricing'})])]),
      h('section', {class: 'card'}, [h('h2', {text: 'Help'}), h('p', {}, ['Questions, or a problem with your listing? Email ', h('a', {href: 'mailto:' + SUPPORT, text: SUPPORT}), '.']),
        h('p', {class: 'muted'}, ['To take your listing off DentistryUSA, ', h('a', {href: '/remove/?npi=' + d.npi, text: 'ask us to remove it'}), '.'])])];
  }

  var VIEWS = {home: viewHome, calendar: viewCalendar, appointments: viewAppointments, patients: viewPatients, availability: viewAvailability,
               profile: viewProfile, reviews: viewReviews, insights: viewInsights, settings: viewSettings};

  window.addEventListener('hashchange', function () {
    var r = routeFromHash();
    if (!r || !S.shell || !S.d) return;
    closeDialog();
    S.route = r;
    render();
    var h1 = S.shell.main.querySelector('h1');
    if (h1) h1.focus();
    window.scrollTo(0, 0);
  });
  // setTimeout: supabase-js asks not to call the client from inside this callback.
  sb.auth.onAuthStateChange(function (ev, session) {
    if (ev === 'SIGNED_IN' && session && session.user.id !== S.shownFor && !S.loading) setTimeout(load, 0);
    if (ev === 'SIGNED_OUT') { S.shownFor = null; S.d = null; setTimeout(function () { signIn(S.note); S.note = null; }, 0); }
  });
  load();
})();
