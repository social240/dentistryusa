// DentistryUSA: the logged-in patient's pages (designs: Patient-Appointments,
// Patient-My-Profile, Patient-Settings). After logging in they land on /patient/
// (see patient-home.js); this file fills, by the data-view on #mine:
//   /my/               "dashboard": next visit, appointment history (tabs, search,
//                      sort), then favorite dentists and a month calendar of visits
//   /patient/profile/  "profile": next visit, care journey, care team, insurance
//   /my/account/       "account": details, insurance, password, saved dentists,
//                      closing the account
// Booking happens on /book/ and moving, cancelling and rating a visit on
// /appointment/#<token> (booking.js). The database functions (my_patient,
// save_patient_profile, save_dentist, delete_patient_account in
// supabase/migrations/004_accounts.sql) check who is asking.
(function () {
  var C = window.DUSA || {}, root = document.getElementById('mine');
  if (!root || !window.supabase) return;
  var sb = window.supabase.createClient(C.url, C.key, {auth: {persistSession: true, detectSessionInUrl: true}});
  var VIEW = root.getAttribute('data-view') || 'dashboard';
  var D = null;
  var now0 = new Date();
  // What is on screen. day: the selected day (YYYY-MM-DD) under the calendar.
  var S = {y: now0.getFullYear(), m: now0.getMonth(), day: null, tab: 'all', sort: 'recent', q: ''};
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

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
  function rpc(fn, args) {
    return sb.rpc(fn, args).then(function (r) { if (r.error) throw new Error(r.error.message); return r.data; });
  }
  function phone(p) { return p && p.length === 10 ? '(' + p.slice(0, 3) + ') ' + p.slice(3, 6) + '-' + p.slice(6) : p; }
  function toast(msg) {
    var t = h('div', {class: 'p-toast', role: 'status', text: msg});
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2800);
  }
  function setText(id, text) { var n = document.getElementById(id); if (n) n.textContent = text; }

  // ---------------------------------------------------------------- loading
  function load(note) {
    sb.auth.getSession().then(function (s) {
      if (!s.data.session) return location.replace('/login/');
      rpc('my_patient').then(function (d) {
        D = d; render(note);
        // a link to a part of the page (/my/account/#insurance): it exists only now
        var target = /^#[\w-]+$/.test(location.hash) && document.getElementById(location.hash.slice(1));
        if (target) target.scrollIntoView();
      }).catch(function (e) {
        // Not a patient account (a dentist, or no kind chosen yet): /login/ sorts it out.
        if (/patient account/i.test(e.message)) return location.replace('/login/');
        put([err(e.message)]);
      });
    });
  }

  function firstName() { return ((D.profile || {}).first_name || '').trim() || D.email.split('@')[0]; }
  function render(note) {
    try {   // for the header (nav.js): the patient menu, with their first name on it
      localStorage.setItem('dusa-acct', 'patient');
      localStorage.setItem('dusa-name', firstName());
    } catch (e) { /* the header keeps the plain menu */ }
    document.dispatchEvent(new Event('dusa-account'));
    var msg = note ? h('p', {class: 'ah-okmsg', role: 'status', text: note}) : null;
    put([msg].concat(VIEW === 'account' ? viewAccount() : VIEW === 'profile' ? viewProfile() : viewDashboard()));
  }
  // Redraw and put the keyboard back where it was.
  function redraw(focusId) {
    var was = document.activeElement, id = focusId || (was && was.id);
    var caret = was && was.id === id && was.type === 'search' ? was.selectionStart : null;
    render();
    var n = id && document.getElementById(id);
    if (!n) return;
    n.focus();
    if (caret !== null) n.setSelectionRange(caret, caret);   // keep typing where they were
  }

  // ---------------------------------------------------------------- dates and names
  // Days and times are the dental office's (its time zone), as on the appointment page.
  function part(a, opts) {
    var o = {timeZone: a.timezone};
    Object.keys(opts).forEach(function (k) { o[k] = opts[k]; });
    return new Intl.DateTimeFormat('en-US', o).format(new Date(a.starts_at));
  }
  function dayKey(a) {
    return new Intl.DateTimeFormat('en-CA', {timeZone: a.timezone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(a.starts_at));
  }
  function timeOf(a) { return part(a, {hour: 'numeric', minute: '2-digit'}); }
  function key(y, m, d) { return y + '-' + ('0' + (m + 1)).slice(-2) + '-' + ('0' + d).slice(-2); }
  function isUpcoming(a) { return a.status === 'booked' && new Date(a.starts_at) > new Date(); }
  function shortName(a) { return a.dentist.split(',')[0]; }
  function initials(name) {
    var w = String(name || '').replace(/^Dr\.?\s+/i, '').split(',')[0].trim().split(/\s+/);
    return ((w[0] || 'D').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase();
  }
  // 'upcoming', 'completed' or 'cancelled' (a missed visit counts as cancelled), and the words for it.
  function kind(a) { return a.status === 'cancelled' || a.attendance === 'no_show' ? 'cancelled' : isUpcoming(a) ? 'upcoming' : 'completed'; }
  function statusTag(a) {
    var k = kind(a);
    var text = a.status === 'cancelled' ? (a.cancelled_by === 'practice' ? 'Cancelled by office' : 'Cancelled') : a.attendance === 'no_show' ? 'Missed' : k === 'upcoming' ? 'Confirmed' : 'Completed';
    return h('span', {class: 'ah-tag' + (k === 'upcoming' ? '' : ' ' + k), text: text});
  }
  function link(a) { return '/appointment/#' + a.token; }
  function forWho(a) { return a.booked_for === 'someone_else' ? 'For ' + a.first_name + ' ' + a.last_name : 'For ' + (a.first_name || 'you'); }

  // ---------------------------------------------------------------- /my/: my appointments
  function dateBox(a) {
    return h('div', {class: 'ah-date'}, [h('span', {text: part(a, {month: 'short'})}), h('b', {text: part(a, {day: 'numeric'})}), h('span', {text: part(a, {weekday: 'short'})})]);
  }
  function visitCore(a) {
    return h('div', {class: 'ah-visit-core'}, [dateBox(a),
      h('div', {}, [h('p', {class: 'ah-title', text: a.reason}),
        h('div', {class: 'ah-provider'}, [h('a', {href: a.url, text: a.dentist})]),
        h('div', {class: 'ah-meta', text: a.city + ', FL · ' + timeOf(a)}),
        h('div', {class: 'ah-meta', text: a.specialty + (a.rating ? ' · You rated ' + a.rating + ' of 5' : '')})]),
      h('span', {class: 'ah-av', 'aria-hidden': 'true', text: initials(a.dentist)})]);
  }
  function visitActions(a) {
    var k = kind(a), kids = [h('a', {class: 'p-secondary', href: link(a), text: 'View details'})];
    if (a.can_change) kids.push(h('a', {class: 'p-secondary', href: link(a), text: 'Reschedule'}), h('a', {class: 'ah-cancel', href: link(a), text: 'Cancel appointment'}));
    if (k !== 'upcoming') kids.push(h('a', {class: 'p-secondary', href: a.url, text: 'Book again'}));
    if (a.can_review) kids.push(h('a', {class: 'p-secondary', href: link(a) , text: 'Leave a review'}));
    return h('div', {class: 'ah-actions'}, kids);
  }
  function visitCard(a) {
    return h('article', {class: 'ah-visit'}, [h('div', {class: 'ah-visit-top'}, [statusTag(a), h('span', {class: 'ah-patient', text: forWho(a)})]),
      visitCore(a), visitActions(a)]);
  }
  function nextVisit(a) {
    return h('section', {class: 'ah-next', 'aria-label': 'Your next appointment'}, [
      h('div', {class: 'ah-next-head'}, [h('span', {text: 'YOUR NEXT APPOINTMENT'}), statusTag(a)]),
      h('div', {class: 'ah-next-inner'}, [
        h('div', {class: 'ah-visit-top'}, [h('span', {class: 'ah-patient', text: forWho(a)}), h('span', {class: 'ah-muted', text: part(a, {weekday: 'long', month: 'long', day: 'numeric'})})]),
        visitCore(a), visitActions(a)])]);
  }
  function searchIcon() {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>';
    return svg;
  }

  function viewDashboard() {
    var all = D.appointments, up = all.filter(isUpcoming).reverse();   // soonest first
    var extras = h('div', {class: 'ah-extras'}, [h('h2', {text: 'Favorite dentists and calendar'}),
      h('div', {class: 'dash'}, [
        h('section', {class: 'card mysec dash-fav', 'aria-labelledby': 'favH'}, favorites()),
        h('section', {class: 'card mysec dash-cal', 'aria-labelledby': 'calH'}, [calendar()])])]);
    if (!all.length) {
      return [h('div', {class: 'ah-empty'}, [h('h2', {text: 'Stay on top of your appointments'}),
        h('p', {text: 'Your dental care journey starts here. Book your first appointment and we’ll keep your visits organized in one place.'}),
        h('a', {class: 'p-primary', href: '/patient/search/?online=1', text: 'Find a dentist →'}),
        h('a', {class: 'ah-small-link', href: '/patient/profile/', text: 'Open my profile'})]), extras];
    }
    var q = S.q.trim().toLowerCase();
    var rows = all.filter(function (a) {
      return (S.tab === 'all' || kind(a) === S.tab) && (!q || (a.dentist + ' ' + a.reason + ' ' + a.specialty + ' ' + a.city).toLowerCase().indexOf(q) >= 0);
    });
    rows.sort(function (a, b) { return (new Date(b.starts_at) - new Date(a.starts_at)) * (S.sort === 'recent' ? 1 : -1); });
    var counts = {upcoming: 0, completed: 0, cancelled: 0};
    all.forEach(function (a) { counts[kind(a)]++; });

    var search = h('input', {id: 'ahQuery', type: 'search', placeholder: 'Search dentist or treatment', 'aria-label': 'Search dentist or treatment', value: S.q,
      on: {input: function (e) { S.q = e.target.value; redraw('ahQuery'); }}});
    var tabs = h('div', {class: 'ah-tabs', role: 'group', 'aria-label': 'Filter appointments'},
      [['all', 'All visits'], ['upcoming', 'Upcoming'], ['completed', 'Completed'], ['cancelled', 'Cancelled']].map(function (t) {
        return h('button', {type: 'button', id: 'ahTab-' + t[0], 'aria-pressed': String(S.tab === t[0]), text: t[1], on: {click: function () { S.tab = t[0]; redraw('ahTab-' + t[0]); }}});
      }));
    var sort = h('select', {id: 'ahSort', on: {change: function (e) { S.sort = e.target.value; redraw('ahSort'); }}},
      [h('option', {value: 'recent', selected: S.sort === 'recent', text: 'Most recent'}), h('option', {value: 'oldest', selected: S.sort === 'oldest', text: 'Oldest first'})]);
    function stat(label, n) { return h('div', {class: 'ah-stat'}, [h('span', {text: label}), h('strong', {text: String(n)})]); }

    return [
      h('div', {class: 'ah-controls'}, [h('span', {class: 'ah-muted', text: 'Logged in as ' + D.email}), h('label', {class: 'ah-search'}, [searchIcon(), search])]),
      h('div', {class: 'ah-grid'}, [
        h('div', {class: 'ah-primary'}, [
          up.length ? nextVisit(up[0]) : null,
          h('section', {class: 'ah-list-section'}, [
            h('div', {class: 'ah-list-head'}, [h('h2', {text: 'Appointment history'}), h('span', {class: 'ah-muted', 'aria-live': 'polite', text: rows.length + (rows.length === 1 ? ' visit' : ' visits')})]),
            tabs,
            h('div', {class: 'ah-list-toolbar'}, [h('label', {}, ['Sort by ', sort])]),
            rows.length ? h('div', {}, rows.slice(0, 100).map(visitCard)) : h('div', {class: 'ah-list-empty', text: q ? 'No appointments match your search.' : 'Nothing here yet.'})])]),
        h('aside', {class: 'ah-side'}, [
          h('section', {class: 'ah-sidecard'}, [h('h2', {text: 'Your care at a glance'}), h('div', {}, [stat('Upcoming', counts.upcoming), stat('Completed', counts.completed), stat('Cancelled', counts.cancelled)])]),
          h('section', {class: 'ah-sidecard ah-prep'}, [h('h2', {text: 'Get ready for your visit'}),
            h('p', {text: 'Bring your insurance card, ID and any dental records your practice has requested.'}),
            h('a', {class: 'ah-small-link', href: '/patient/profile/', text: 'Open my profile →'})]),
          h('section', {class: 'ah-sidecard'}, [h('h2', {text: 'Need help?'}),
            h('p', {text: 'Contact your dental practice directly for clinical concerns or changes to treatment.'}),
            h('a', {class: 'ah-small-link', href: '/patient/profile/#team', text: 'View your care team →'})])])]),
      extras];
  }

  // ---------------------------------------------------------------- favorite dentists
  // The dentists the patient saved (the heart in search results, on profiles and on
  // /patient/). "Book" opens the booking steps for one who takes online bookings;
  // the others show their phone number.
  function favorites() {
    var kids = [h('h2', {id: 'favH', text: 'Favorite dentists'})];
    if (!D.saved.length) {
      kids.push(h('p', {class: 'muted'}, ['No favorites yet. Tap Save on a dentist in ', h('a', {href: '/patient/search/', text: 'search results'}),
        ' and they will show here, ready to book.']));
      return kids;
    }
    kids.push(h('ul', {class: 'favs'}, D.saved.map(function (d) {
      var tel = String(d.phone || '').replace(/\D/g, '');
      var act = d.books_online ? h('a', {class: 'fav-book', href: '/book/?npi=' + d.npi, 'aria-label': 'Book with ' + d.dentist, text: 'Book'})
        : tel ? h('a', {class: 'fav-call', href: 'tel:+1' + tel, text: 'Call ' + phone(tel)}) : h('a', {class: 'fav-call', href: d.url, text: 'View profile'});
      return h('li', {}, [
        h('div', {}, [h('a', {href: d.url, text: d.dentist}), h('span', {class: 'muted', text: d.specialty + ' · ' + d.city + ', FL' + (d.books_online ? '' : ' · no online booking')})]),
        act]);
    })));
    return kids;
  }

  // ---------------------------------------------------------------- the calendar of visits
  function showDay(k) {
    S.y = +k.slice(0, 4); S.m = +k.slice(5, 7) - 1; S.day = k;
    redraw('calH');
  }
  function shiftMonth(n) {
    var d = new Date(S.y, S.m + n, 1);
    S.y = d.getFullYear(); S.m = d.getMonth(); S.day = null;
    redraw(n < 0 ? 'calPrev' : 'calNext');
  }
  function calendar() {
    var byDay = {};
    D.appointments.forEach(function (a) { (byDay[dayKey(a)] = byDay[dayKey(a)] || []).push(a); });
    Object.keys(byDay).forEach(function (k) { byDay[k].sort(function (a, b) { return new Date(a.starts_at) - new Date(b.starts_at); }); });
    var t = new Date(), today = key(t.getFullYear(), t.getMonth(), t.getDate());
    var first = new Date(S.y, S.m, 1).getDay(), count = new Date(S.y, S.m + 1, 0).getDate();
    if (!S.day && today.slice(0, 7) === key(S.y, S.m, 1).slice(0, 7)) S.day = today;

    var cells = DOW.map(function (d) { return h('div', {class: 'pcal-dow', 'aria-hidden': 'true', text: d}); });
    for (var i = 0; i < first; i++) cells.push(h('div', {class: 'pcal-blank', 'aria-hidden': 'true'}));
    for (var d = 1; d <= count; d++) (function (d) {
      var k = key(S.y, S.m, d), list = byDay[k] || [], live = list.filter(function (a) { return a.status === 'booked'; });
      var label = MONTHS[S.m] + ' ' + d + (list.length ? ', ' + list.length + (list.length === 1 ? ' appointment' : ' appointments') : '');
      cells.push(h('button', {type: 'button', id: 'day-' + k, class: 'pcal-day' + (k === today ? ' today' : '') + (list.length ? ' has' : ''),
                              'aria-pressed': String(S.day === k), 'aria-label': label, on: {click: function () { S.day = k; redraw('day-' + k); }}},
        [h('span', {class: 'pcal-num', text: String(d)})].concat(
          list.slice(0, 2).map(function (a) {
            return h('span', {class: 'pcal-chip' + (a.status === 'cancelled' ? ' off' : isUpcoming(a) ? '' : ' past'), text: timeOf(a) + ' ' + shortName(a)});
          }),
          list.length > 2 ? [h('span', {class: 'pcal-more', text: '+' + (list.length - 2) + ' more'})] : [],
          list.length ? [h('span', {class: 'pcal-dot' + (live.length ? '' : ' off'), 'aria-hidden': 'true'})] : [])));
    })(d);

    var sel = S.day && byDay[S.day] ? byDay[S.day] : [];
    var selDate = S.day ? new Date(+S.day.slice(0, 4), +S.day.slice(5, 7) - 1, +S.day.slice(8, 10)) : null;
    var panel = selDate ? h('div', {class: 'pcal-sel', 'aria-live': 'polite'}, [
      h('h3', {text: selDate.toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric'})}),
      sel.length ? h('ul', {class: 'appts'}, sel.map(calRow)) : h('p', {class: 'muted', text: 'No appointments on this day.'})]) : null;
    return h('div', {class: 'pcal'}, [
      h('div', {class: 'pcal-head'}, [
        h('h2', {id: 'calH', tabindex: '-1', 'aria-live': 'polite', text: MONTHS[S.m] + ' ' + S.y}),
        h('div', {class: 'pcal-nav'}, [
          h('button', {type: 'button', class: 'btn ghost sm', id: 'calPrev', 'aria-label': 'Previous month', text: '‹', on: {click: function () { shiftMonth(-1); }}}),
          h('button', {type: 'button', class: 'btn ghost sm', id: 'calToday', text: 'Today', on: {click: function () { showDay(today); }}}),
          h('button', {type: 'button', class: 'btn ghost sm', id: 'calNext', 'aria-label': 'Next month', text: '›', on: {click: function () { shiftMonth(1); }}})])]),
      h('p', {class: 'muted small pcal-key', text: 'Your appointments. Choose a day to see them.'}),
      h('div', {class: 'pcal-grid'}, cells),
      panel]);
  }
  function calRow(a) {
    return h('li', {class: 'appt-row'}, [
      h('div', {}, [h('strong', {text: timeOf(a)}), ' ', statusTag(a),
        h('div', {}, [h('a', {href: a.url, text: a.dentist}), ' · ' + a.specialty + ', ' + a.city]),
        h('div', {class: 'muted small', text: a.reason})]),
      h('div', {class: 'appt-act'}, [h('a', {class: 'btn sm ghost', href: link(a), text: 'View details'})])]);
  }

  // ---------------------------------------------------------------- /patient/profile/: my profile
  function viewProfile() {
    setText('welcomeName', firstName() + '.');
    var up = D.appointments.filter(isUpcoming).reverse(), next = up[0], p = D.profile || {};
    // the care team: saved dentists, then dentists visited or booked
    var team = [], seen = {};
    D.saved.forEach(function (s) { seen[s.npi] = 1; team.push({npi: s.npi, name: s.dentist, line: s.specialty + ' · ' + s.city + ', FL', url: s.url, book: s.books_online, saved: true}); });
    D.appointments.forEach(function (a) {
      if (seen[a.npi] || a.status === 'cancelled') return;
      seen[a.npi] = 1;
      team.push({npi: a.npi, name: a.dentist, line: a.specialty + ' · ' + a.city + ', FL', url: a.url, book: false, saved: false});
    });

    var nextCard = h('section', {class: 'mp-next', id: 'nextVisit'}, [
      h('div', {class: 'mp-head'}, [h('div', {}, [h('div', {class: 'mp-kicker', text: 'Your next visit'}), h('h2', {text: next ? 'You’re on the calendar' : 'No visit booked'})]),
        next ? h('span', {class: 'mp-tag done', text: 'Confirmed'}) : null]),
      next ? h('div', {}, [
        h('div', {class: 'mp-next-main'}, [
          h('div', {class: 'mp-date'}, [h('span', {text: part(next, {month: 'short'})}), h('strong', {text: part(next, {day: 'numeric'})}), h('span', {text: part(next, {weekday: 'short'})})]),
          h('div', {}, [h('b', {text: next.reason}), h('p', {text: next.dentist + ' · ' + next.city + ', FL'}), h('p', {text: part(next, {weekday: 'long', month: 'long', day: 'numeric'}) + ' at ' + timeOf(next)})])]),
        h('div', {class: 'mp-actions'}, [h('a', {class: 'p-primary', href: link(next), text: 'View appointment'}), h('a', {class: 'p-secondary', href: link(next), text: 'Reschedule'})])])
      : h('div', {}, [h('p', {class: 'mp-empty', text: 'Find a dentist who takes online bookings and pick a time that works for you.'}),
          h('div', {class: 'mp-actions'}, [h('a', {class: 'p-primary', href: '/patient/search/?online=1', text: 'Book an appointment'})])])]);

    var journey = h('section', {class: 'mp-card', id: 'journey'}, [
      h('div', {class: 'mp-head'}, [h('div', {}, [h('h2', {text: 'My care journey'}), h('p', {text: 'Upcoming visits, completed appointments and cancellations.'})]),
        h('a', {class: 'mp-textbtn', href: '/my/', text: 'View all'})]),
      D.appointments.length ? h('div', {}, D.appointments.slice(0, 8).map(function (a) {
        var k = kind(a);
        return h('div', {class: 'mp-timeline-row'}, [h('time', {datetime: a.starts_at, text: part(a, {month: 'short', day: 'numeric', year: 'numeric'})}),
          h('span', {class: 'mp-dot' + (k === 'upcoming' ? ' up' : ''), 'aria-hidden': 'true'}),
          h('div', {}, [h('h3', {}, [h('a', {href: link(a), text: a.reason})]), h('p', {text: a.dentist + ' · ' + a.city + ', FL'}),
            h('span', {class: 'mp-tag' + (k === 'upcoming' ? ' done' : k === 'completed' ? ' plan' : ''), text: k === 'upcoming' ? 'Upcoming' : k === 'completed' ? 'Completed' : a.attendance === 'no_show' ? 'Missed' : 'Cancelled'})])]);
      })) : h('p', {class: 'mp-empty', text: 'Your visits will show here once you book.'})]);

    var teamCard = h('section', {class: 'mp-card', id: 'team'}, [
      h('div', {class: 'mp-head'}, [h('div', {}, [h('h2', {text: 'Your care team'}), h('p', {text: 'The dental professionals you saved or visited.'})]),
        h('a', {class: 'mp-textbtn', href: '/patient/search/', text: '+ Add'})]),
      team.length ? h('div', {}, team.slice(0, 12).map(function (d) {
        return h('div', {class: 'mp-team-row'}, [h('span', {class: 'mp-av', 'aria-hidden': 'true', text: initials(d.name)}),
          h('div', {}, [h('b', {}, [h('a', {href: d.url, text: d.name})]), h('small', {text: d.line + (d.saved ? ' · Saved' : '')})]),
          h('a', {class: 'mp-textbtn', href: d.book ? '/book/?npi=' + d.npi : d.url, text: d.book ? 'Book' : 'Profile'})]);
      })) : h('p', {class: 'mp-empty', text: 'Save a dentist from search results and they will show here.'}),
      h('div', {class: 'mp-actions'}, [h('a', {class: 'p-secondary', href: '/patient/search/', text: 'Find a new dentist'})])]);

    var insCard = h('section', {class: 'mp-card', id: 'insurance'}, [
      h('div', {class: 'mp-head'}, [h('div', {}, [h('h2', {text: 'My dental insurance'}), h('p', {text: 'The carrier you gave us, for your own reference.'})]),
        h('a', {class: 'mp-textbtn', href: '/my/account/#insurance', text: p.insurance ? 'Edit' : 'Add'})]),
      h('div', {class: 'mp-ins'}, [h('div', {}, [h('b', {text: p.insurance || 'No insurance added'}), h('small', {text: p.insurance ? 'Dental insurance carrier' : 'Add your carrier in your account settings.'})])]),
      h('div', {class: 'mp-notice', text: 'DentistryUSA does not check coverage or costs. Confirm your benefits with your insurer and the dental office.'})]);

    function pref(title, text, href) {
      return h('div', {class: 'mp-team-row'}, [h('div', {class: 'grow'}, [h('b', {text: title}), h('small', {text: text})]), h('a', {class: 'mp-textbtn', href: href, text: 'Edit'})]);
    }
    var prefs = h('section', {class: 'mp-card'}, [
      h('div', {class: 'mp-head'}, [h('div', {}, [h('h2', {text: 'My details'}), h('p', {text: 'Used to fill in the booking form for you.'})])]),
      pref('Personal information', [((p.first_name || '') + ' ' + (p.last_name || '')).trim(), phone(p.phone || '')].filter(Boolean).join(' · ') || 'Not added yet', '/my/account/#details'),
      pref('Sign-in', D.email, '/my/account/#security')]);

    return [h('div', {class: 'mp-grid'}, [h('div', {class: 'mp-col'}, [nextCard, journey]), h('div', {class: 'mp-col'}, [teamCard, insCard, prefs])]),
      h('div', {class: 'mp-bottom'}, [h('div', {}, [h('h3', {text: 'Need a little help finding the right care?'}), h('p', {text: 'Choose a visit reason and explore dentists in your area.'})]),
        h('a', {class: 'p-primary', href: '/patient/search/', text: 'Find a dentist'})])];
  }

  // ---------------------------------------------------------------- /my/account/: account settings
  function viewAccount() {
    var p = D.profile || {}, full = ((p.first_name || '') + ' ' + (p.last_name || '')).trim();
    setText('heroInitial', (firstName().charAt(0) || 'M').toUpperCase());
    setText('heroName', full || D.email);
    function sec(id, title, text, body) {
      return h('section', {id: id}, [h('div', {class: 'ps-section-head'}, [h('h2', {text: title}), h('p', {text: text})]), body]);
    }
    var cats = [['details', 'Personal information'], ['insurance', 'Dental insurance'], ['security', 'Sign-in and security'], ['saved', 'Saved dentists'], ['close', 'Close account']];
    var current = (location.hash || '#details').slice(1);
    var nav = h('nav', {class: 'ps-nav', 'aria-label': 'Settings categories'}, cats.map(function (c) {
      return h('a', {href: '#' + c[0], 'aria-current': current === c[0] ? 'true' : null, text: c[1], on: {click: function () {
        Array.prototype.forEach.call(nav.querySelectorAll('a'), function (x) { x.removeAttribute('aria-current'); });
        this.setAttribute('aria-current', 'true');
      }}});
    }));
    return [h('div', {class: 'ps-layout'}, [
      h('aside', {class: 'ps-side'}, [nav,
        h('div', {class: 'ps-help'}, [h('h3', {text: 'Need help?'}), h('p', {text: 'Questions about managing your account or privacy?'}),
          h('a', {href: 'mailto:support@dentistryusa.com', text: 'Contact support →'})])]),
      h('div', {class: 'ps-panel'}, [
        sec('details', 'Personal information', 'We use these to fill in the booking form for you. Only the offices you book with see them.', details()),
        sec('insurance', 'Dental insurance', 'Your carrier, shown on your home and profile pages. DentistryUSA does not check coverage.', insurance()),
        sec('security', 'Sign-in and security', 'How you log in to DentistryUSA.', security()),
        sec('saved', 'Saved dentists', 'Dentists you saved from search results and profiles.', savedBox()),
        sec('close', 'Close account', 'Delete your DentistryUSA patient account.', closeBox())])])];
  }

  function field(id, label, v, attrs) {
    var i = h('input', Object.assign({id: id, value: v || ''}, attrs || {}));
    return [h('div', {}, [h('label', {for: id, text: label}), i]), i];
  }
  function saveProfile(values, btn, msg, done) {
    var p = D.profile || {};
    btn.disabled = true;
    msg.textContent = 'Saving…';
    rpc('save_patient_profile', {
      p_first_name: 'first' in values ? values.first : p.first_name || '', p_last_name: 'last' in values ? values.last : p.last_name || '',
      p_dob: 'dob' in values ? values.dob || null : p.date_of_birth || null, p_phone: 'phone' in values ? values.phone : p.phone || '',
      p_insurance: 'insurance' in values ? values.insurance : p.insurance || ''
    }).then(function (d) { D = d; render(); toast(done); })
      .catch(function (x) { btn.disabled = false; msg.textContent = x.message; });
  }
  function details() {
    var p = D.profile || {};
    var fn = field('pfirst', 'First name', p.first_name, {autocomplete: 'given-name', maxlength: 60}),
        ln = field('plast', 'Last name', p.last_name, {autocomplete: 'family-name', maxlength: 60}),
        db = field('pdob', 'Date of birth', p.date_of_birth, {type: 'date', autocomplete: 'bday', min: '1900-01-01'}),
        ph = field('pphone', 'Mobile phone', phone(p.phone), {type: 'tel', autocomplete: 'tel-national', maxlength: 20});
    var msg = h('p', {class: 'ps-msg', 'aria-live': 'polite'});
    var btn = h('button', {class: 'ps-btn primary', type: 'submit', text: 'Save my details'});
    return h('form', {class: 'ps-box pad ps-form', novalidate: true, on: {submit: function (e) {
      e.preventDefault();
      saveProfile({first: fn[1].value, last: ln[1].value, dob: db[1].value, phone: ph[1].value}, btn, msg, 'Your details are saved.');
    }}}, [h('div', {class: 'two'}, [fn[0], ln[0], db[0], ph[0]]), h('div', {class: 'ps-form-actions'}, [btn]), msg]);
  }
  function insurance() {
    var p = D.profile || {};
    var ins = field('pins', 'Dental insurance carrier (optional)', p.insurance, {maxlength: 80, placeholder: 'For example, Delta Dental'});
    var msg = h('p', {class: 'ps-msg', 'aria-live': 'polite'});
    var btn = h('button', {class: 'ps-btn primary', type: 'submit', text: 'Save insurance'});
    return h('form', {class: 'ps-box pad ps-form', novalidate: true, on: {submit: function (e) {
      e.preventDefault();
      saveProfile({insurance: ins[1].value}, btn, msg, 'Your insurance is saved.');
    }}}, [ins[0], h('div', {class: 'ps-form-actions'}, [btn]), msg]);
  }

  // The email they log in with, and setting or changing the password.
  function security() {
    var pass = h('input', {id: 'ppass', type: 'password', autocomplete: 'new-password', minlength: 8});
    var msg = h('p', {class: 'ps-msg', 'aria-live': 'polite'});
    var btn = h('button', {class: 'ps-btn', type: 'submit', text: 'Save password'});
    var form = h('form', {class: 'ps-form', novalidate: true, on: {submit: function (e) {
      e.preventDefault();
      if (pass.value.length < 8) { msg.textContent = 'Please use at least 8 characters.'; pass.focus(); return; }
      btn.disabled = true;
      msg.textContent = 'Saving…';
      sb.auth.updateUser({password: pass.value}).then(function (r) {
        btn.disabled = false;
        if (r.error) { msg.textContent = r.error.message; return; }
        pass.value = '';
        msg.textContent = 'Saved. You can now log in with your email and this password.';
      });
    }}}, [h('label', {for: 'ppass', text: 'New password'}), pass, h('p', {class: 'ps-small', text: 'At least 8 characters.'}), h('div', {class: 'ps-form-actions'}, [btn]), msg]);
    return h('div', {class: 'ps-box'}, [
      h('div', {class: 'ps-row'}, [h('div', {}, [h('strong', {text: 'Email'}), h('span', {class: 'ps-value', text: D.email}), h('p', {text: 'Your booking confirmations and log-in links go here.'})])]),
      h('div', {class: 'ps-row'}, [h('div', {style: 'flex:1'}, [h('strong', {text: 'Password'}),
        h('p', {text: 'Log in with a password instead of an emailed link. You can still use a link any time.'}), form])]),
      h('div', {class: 'ps-row'}, [h('div', {}, [h('strong', {text: 'Log out'}), h('p', {text: 'End your session on this device.'})]), h('a', {class: 'ps-link', href: '/login/?out=1', text: 'Log out'})])]);
  }

  function savedBox() {
    if (!D.saved.length) return h('div', {class: 'ps-empty'}, ['Dentists you save will show here. ', h('a', {class: 'ps-link', href: '/patient/search/', text: 'Find a dentist'})]);
    return h('div', {class: 'ps-box'}, D.saved.map(function (s) {
      return h('div', {class: 'ps-row'}, [
        h('div', {}, [h('strong', {}, [h('a', {href: s.url, text: s.dentist}), s.books_online ? h('span', {class: 'ps-status', text: 'Books online'}) : null]),
          h('span', {class: 'ps-value', text: s.specialty + ' · ' + s.city + ', FL'})]),
        h('button', {type: 'button', class: 'ps-link', 'aria-label': 'Remove ' + s.dentist + ' from saved dentists', text: 'Remove', on: {click: function (e) {
          e.target.disabled = true;
          rpc('save_dentist', {p_npi: s.npi, p_saved: false}).then(function () { return rpc('my_patient'); })
            .then(function (d) { D = d; render(); toast('Removed from your saved dentists.'); })
            .catch(function (x) { e.target.disabled = false; toast(x.message); });
        }}})]);
    }));
  }

  function closeBox() {
    return h('div', {class: 'ps-box ps-danger-zone'}, [h('div', {class: 'ps-row'}, [
      h('div', {}, [h('strong', {text: 'Close my account'}),
        h('p', {text: 'This deletes your details and saved dentists. Your appointments stay with the dental offices, so cancel any you no longer need first.'})]),
      h('button', {type: 'button', class: 'ps-btn danger', text: 'Close my account', on: {click: function () {
        if (!confirm('Close your DentistryUSA patient account? This cannot be undone.')) return;
        rpc('delete_patient_account').then(function () { return sb.auth.signOut(); })
          .then(function () {
            try { localStorage.removeItem('dusa-acct'); localStorage.removeItem('dusa-name'); } catch (x) { /* nothing stored */ }
            location.replace('/');
          }).catch(function (e) { alert(e.message); });
      }}})])]);
  }

  load();
})();
