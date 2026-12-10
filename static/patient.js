// DentistryUSA patient pages with the calendar ("Appointments" in the patient's menu;
// after logging in they land on /patient/, see patient-home.js):
//   /my/          appointments: a booking form (specialty, dentist, visit) beside
//                 a month calendar of their appointments and the chosen dentist's
//                 open times, then upcoming and past lists
//   /my/account/  their details (used to fill in the booking form), password,
//                 saved dentists, closing the account
// Both pages load this file; the header's Account menu (nav.js) links to the
// account page and logs out.
// The database functions (my_patient, save_patient_profile, save_dentist,
// delete_patient_account in supabase/migrations/004_accounts.sql) check who is
// asking; moving, cancelling and rating a visit happen on /appointment/#<token>.
(function () {
  var C = window.DUSA || {}, root = document.getElementById('mine');
  if (!root || !window.supabase) return;
  var sb = window.supabase.createClient(C.url, C.key, {auth: {persistSession: true, detectSessionInUrl: true}});
  var D = null;
  var now0 = new Date();
  // What is on screen. day: the selected day (YYYY-MM-DD) under the calendar.
  var S = {view: 'dashboard', y: now0.getFullYear(), m: now0.getMonth(), day: null};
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
  function when(a) {
    var o = {timeZone: a.timezone, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'};
    return new Intl.DateTimeFormat('en-US', o).format(new Date(a.starts_at));
  }
  function phone(p) { return p && p.length === 10 ? '(' + p.slice(0, 3) + ') ' + p.slice(3, 6) + '-' + p.slice(6) : p; }

  // ---------------------------------------------------------------- loading
  function load(note) {
    sb.auth.getSession().then(function (s) {
      if (!s.data.session) return location.replace('/login/');
      rpc('my_patient').then(function (d) { D = d; render(note); }).catch(function (e) {
        // Not a patient account (a dentist, or no kind chosen yet): /login/ sorts it out.
        if (/patient account/i.test(e.message)) return location.replace('/login/');
        put([err(e.message)]);
      });
    });
  }

  // Which page this is: /my/ (dashboard) or /my/account/ (data-view="account").
  // Logging out is in the header's Account menu (nav.js).
  function render(note) {
    try {   // for the header (nav.js): the patient menu, with their first name on it
      localStorage.setItem('dusa-acct', 'patient');
      localStorage.setItem('dusa-name', ((D.profile || {}).first_name || '').trim() || D.email.split('@')[0]);
    } catch (e) { /* the header keeps the plain menu */ }
    document.dispatchEvent(new Event('dusa-account'));
    S.view = root.getAttribute('data-view') === 'account' ? 'account' : 'dashboard';
    root.className = 'mine' + (S.view === 'dashboard' ? ' wide' : '');
    put([note ? h('p', {class: 'card done', role: 'status', text: note}) : null]
      .concat(S.view === 'account' ? viewAccount() : viewDashboard()));
  }

  function viewAccount() {
    return [
      h('p', {class: 'muted adminbar'}, ['Logged in as ' + D.email + ' · ', h('a', {href: '/my/', text: 'Back to my dashboard'})]),
      section('My details', details()),
      section('Password', passwordBox()),
      section('Saved dentists', D.saved.length ? h('ul', {class: 'saved'}, D.saved.map(saved)) :
        h('p', {class: 'muted', text: 'Dentists you save will show here.'})),
      section('Close my account', closeBox())
    ];
  }

  // ---------------------------------------------------------------- dashboard: book, on a calendar
  // Left: the booking form (specialty, then a dentist in it who books online, then
  // the visit and the patient). Right: the month calendar, with the patient's own
  // appointments and, once a dentist is chosen, that dentist's open times. Only
  // open times can be picked; nothing is booked before the confirmation.
  // Days are the dental office's days (its time zone), as on the appointment page.
  function dayOf(iso, tz) {
    return new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(iso));
  }
  function timeAt(iso, tz) {
    return new Intl.DateTimeFormat('en-US', {timeZone: tz, hour: 'numeric', minute: '2-digit'}).format(new Date(iso));
  }
  function longAt(iso, tz) {
    return new Intl.DateTimeFormat('en-US', {timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
                                             hour: 'numeric', minute: '2-digit', timeZoneName: 'short'}).format(new Date(iso));
  }
  function dayKey(a) { return dayOf(a.starts_at, a.timezone); }
  function timeOf(a) { return timeAt(a.starts_at, a.timezone); }
  function key(y, m, d) { return y + '-' + ('0' + (m + 1)).slice(-2) + '-' + ('0' + d).slice(-2); }
  function isUpcoming(a) { return a.status === 'booked' && new Date(a.starts_at) > new Date(); }
  function shortName(a) { return a.dentist.split(',')[0]; }
  function fullName(d) { return d.name + (d.credential ? ', ' + d.credential : ''); }

  // The booking in progress. online: dentists who take online bookings (null: loading).
  // data: booking_slots for the chosen dentist. f: what is typed in the form.
  var B = {online: null, onlineErr: null, spec: '', npi: '', data: null, loading: false, err: null, slot: null,
           reason: '', ptype: '', who: 'self', f: null, note: ''};
  var SPECS = window.DUSA_SPECS || [];   // [name, page] for every specialty on the site, from build.py

  function loadOnline() {
    rpc('online_listings').then(function (list) {
      list = list || [];
      if (!list.length) return [];
      return sb.from('dentists').select('npi,name,credential,specialty,city,url').in('npi', list.map(function (x) { return x.npi; }))
        .then(function (r) {
          if (r.error) throw new Error(r.error.message);
          var next = {};
          list.forEach(function (x) { next[x.npi] = x; });
          return r.data.map(function (d) { d.next = next[d.npi].next; d.timezone = next[d.npi].timezone; return d; })
            .sort(function (a, b) { return a.name < b.name ? -1 : 1; });
        });
    }).then(function (v) { B.online = v; }, function (e) { B.online = []; B.onlineErr = e.message; })
      .then(function () { if (D && S.view === 'dashboard') redraw(); });
  }

  // Redraw the dashboard and put the keyboard back where it was.
  function redraw(focusId) {
    var id = focusId || (document.activeElement && document.activeElement.id);
    render();
    var n = id && document.getElementById(id);
    if (n) n.focus();
  }

  function profileFields() {
    var p = D.profile;
    return {first: p.first_name || '', last: p.last_name || '', dob: p.date_of_birth || '', phone: phone(p.phone || '')};
  }

  function pickDentist(npi) {
    B.npi = npi; B.data = null; B.slot = null; B.err = null; B.reason = ''; B.ptype = '';
    if (!npi) return redraw('bkDentist');
    B.loading = true;
    redraw('bkDentist');
    loadSlots(true);
  }
  // jump: move the calendar to the first day with an open time.
  function loadSlots(jump) {
    var npi = B.npi;
    return rpc('booking_slots', {p_npi: npi}).then(function (d) {
      if (B.npi !== npi) return;
      B.loading = false; B.data = d;
      if (B.slot && d.slots.indexOf(B.slot) < 0) B.slot = null;
      if (jump && d.slots.length) {
        var k = dayOf(d.slots[0], d.timezone);
        S.y = +k.slice(0, 4); S.m = +k.slice(5, 7) - 1; S.day = k;
      }
      redraw();
    }).catch(function (e) { if (B.npi !== npi) return; B.loading = false; B.err = e.message; redraw(); });
  }
  function chosenDentist() {
    return (B.online || []).filter(function (d) { return d.npi === B.npi; })[0] || null;
  }

  function viewDashboard() {
    if (B.online === null && !B.started) { B.started = true; loadOnline(); }
    if (!B.f) B.f = profileFields();
    var up = D.appointments.filter(isUpcoming).reverse();   // soonest first
    var past = D.appointments.filter(function (a) { return !isUpcoming(a); });
    return [
      h('div', {class: 'dash'}, [
        h('div', {class: 'dash-left'}, [
          h('section', {class: 'card mysec dash-fav', 'aria-labelledby': 'favH'}, favorites()),
          h('section', {class: 'card mysec dash-book', 'aria-labelledby': 'bkH'}, [bookingForm()])]),
        h('section', {class: 'card mysec dash-cal', 'aria-labelledby': 'calH'}, [calendar()])]),
      section('Upcoming appointments', up.length ? h('ul', {class: 'appts'}, up.map(appt)) :
        h('p', {class: 'muted', text: 'Nothing booked yet.'})),
      past.length ? section('Past and cancelled', h('ul', {class: 'appts'}, past.slice(0, 50).map(appt))) : null
    ];
  }

  // ---------------------------------------------------------------- favorite dentists
  // The dentists the patient saved (the heart in search results and on /patient/),
  // above the booking form. "Book" on one who takes online bookings chooses them in
  // the form below and shows their open times on the calendar; the others show
  // their phone number.
  function favorites() {
    var kids = [h('h2', {id: 'favH', text: 'Favorite dentists'})];
    if (!D.saved.length) {
      kids.push(h('p', {class: 'muted'}, ['No favorites yet. Tap Save on a dentist in ', h('a', {href: '/patient/search/', text: 'search results'}),
        ' and they will show here, ready to book.']));
      return kids;
    }
    kids.push(h('ul', {class: 'favs'}, D.saved.map(function (d) {
      var chosen = B.npi === d.npi, tel = String(d.phone || '').replace(/\D/g, '');
      var act = d.books_online
        ? h('button', {type: 'button', class: 'fav-book' + (chosen ? ' on' : ''), 'aria-pressed': String(chosen), text: chosen ? 'Chosen' : 'Book',
            'aria-label': (chosen ? 'Chosen: ' : 'Book with ') + d.dentist,
            on: {click: function () { B.spec = d.specialty; pickDentist(d.npi); }}})
        : tel ? h('a', {class: 'fav-call', href: 'tel:+1' + tel, text: 'Call ' + phone(tel)}) : h('a', {class: 'fav-call', href: d.url, text: 'View profile'});
      return h('li', {}, [
        h('div', {}, [h('a', {href: d.url, text: d.dentist}), h('span', {class: 'muted', text: d.specialty + ' · ' + d.city + ', FL' + (d.books_online ? '' : ' · no online booking')})]),
        act]);
    })));
    return kids;
  }

  // ---------------------------------------------------------------- the booking form
  function bookingForm() {
    var inSpec = (B.online || []).filter(function (d) { return d.specialty === B.spec; });
    var counts = {};
    (B.online || []).forEach(function (d) { counts[d.specialty] = (counts[d.specialty] || 0) + 1; });
    var doc = chosenDentist(), data = B.data, tz = data && data.timezone;

    var spec = h('select', {id: 'bkSpec', on: {change: function (e) {
      B.spec = e.target.value; B.npi = ''; B.data = null; B.slot = null; B.err = null;
      redraw('bkSpec');
    }}}, [h('option', {value: '', text: B.online === null ? 'Loading…' : 'Choose a specialty'})].concat(SPECS.map(function (s) {
      return h('option', {value: s[0], selected: B.spec === s[0], text: s[0] + (B.online && counts[s[0]] ? ' (' + counts[s[0]] + ')' : '')});
    })));
    var kids = [h('h2', {id: 'bkH', text: 'Book an appointment'}),
      B.onlineErr ? err('We could not load the dentists. ' + B.onlineErr) : null,
      h('p', {}, [h('label', {for: 'bkSpec', text: '1. What kind of dentist do you need?'}), spec])];

    // 2. the dentist
    var page = (SPECS.filter(function (s) { return s[0] === B.spec; })[0] || [])[1];
    if (B.spec && B.online && !inSpec.length) {
      kids.push(h('p', {class: 'muted'}, ['No ' + B.spec + ' dentists take online bookings here yet. ',
        page ? h('a', {href: page, text: 'See all ' + B.spec + ' dentists'}) : null, page ? ' and call the office to book.' : null]));
    } else {
      kids.push(h('p', {}, [h('label', {for: 'bkDentist', text: '2. Choose a dentist'}),
        h('select', {id: 'bkDentist', disabled: !B.spec || !B.online, on: {change: function (e) { pickDentist(e.target.value); }}},
          [h('option', {value: '', text: B.spec ? 'Choose a dentist' : 'Choose a specialty first'})].concat(inSpec.map(function (d) {
            return h('option', {value: d.npi, selected: B.npi === d.npi,
                                text: fullName(d) + ' · ' + d.city + (d.next ? '' : ' (no open times)')});
          }))),
        B.spec ? h('span', {class: 'hint', text: 'Dentists in this specialty who take online bookings.'}) : null]));
    }
    if (B.loading) kids.push(h('p', {class: 'muted', 'aria-live': 'polite', text: 'Loading open times…'}));
    if (B.err) kids.push(err(B.err));
    if (!doc || !data) return h('div', {}, kids);

    if (!data.enabled || !data.slots.length) {
      kids.push(h('p', {class: 'muted'}, [fullName(doc) + ' has no open times online right now. ',
        h('a', {href: doc.url, text: 'See the profile'}), ' for the office phone.']));
      return h('div', {}, kids);
    }

    // 3. the time, picked on the calendar
    kids.push(h('div', {class: 'bk-time' + (B.slot ? ' set' : ''), 'aria-live': 'polite'}, [
      h('strong', {text: '3. Pick a time on the calendar'}),
      h('span', {text: B.slot ? longAt(B.slot, tz) : 'Days with open times are marked. Choose a day, then a time.'}),
      B.slot ? h('button', {type: 'button', class: 'linkish small', text: 'Change', on: {click: function () { B.slot = null; redraw('calH'); }}})
             : h('a', {class: 'small bk-jump', href: '#calH', text: 'Go to the calendar'})]));

    // 4. the visit and the patient
    var reasons = data.reasons || [], newOk = data.accepting_new !== false;
    if (!newOk) B.ptype = 'existing';
    function input(id, label, k, attrs) {
      var i = h('input', Object.assign({id: id, value: B.f[k], on: {input: function (e) { B.f[k] = e.target.value; }}}, attrs || {}));
      return h('p', {}, [h('label', {for: id, text: label}), i]);
    }
    function radios(name, legend, opts, cur, set) {
      return h('fieldset', {class: 'bk-radios'}, [h('legend', {text: legend})].concat(opts.map(function (o) {
        return h('label', {class: 'opt'}, [h('input', {type: 'radio', name: name, id: name + '-' + o[0], value: o[0], checked: cur === o[0],
          disabled: o[2], on: {change: function () { set(o[0]); }}}), o[1]]);
      })));
    }
    kids.push(
      h('p', {}, [h('label', {for: 'bkReason', text: '4. Reason for the visit'}),
        h('select', {id: 'bkReason', on: {change: function (e) { B.reason = e.target.value; }}},
          [h('option', {value: '', text: 'Choose a reason'})].concat(reasons.map(function (r) {
            return h('option', {value: r, selected: B.reason === r, text: r});
          })))]),
      radios('bkType', 'Have you visited this dentist before?',
             [['new', 'No, I am a new patient', !newOk], ['existing', 'Yes, I have been before']], B.ptype, function (v) { B.ptype = v; }),
      newOk ? null : h('p', {class: 'muted small', text: 'This office books returning patients online. New patients, please call the office.'}),
      radios('bkWho', 'Who is this appointment for?', [['self', 'Me'], ['someone_else', 'Someone else']], B.who, function (v) {
        B.who = v;
        B.f = v === 'self' ? profileFields() : {first: '', last: '', dob: '', phone: B.f.phone};
        redraw('bkWho-' + v);
      }),
      h('div', {class: 'two'}, [
        input('bkFirst', B.who === 'self' ? 'First name' : 'Patient’s first name', 'first', {autocomplete: B.who === 'self' ? 'given-name' : 'off', maxlength: 60}),
        input('bkLast', B.who === 'self' ? 'Last name' : 'Patient’s last name', 'last', {autocomplete: B.who === 'self' ? 'family-name' : 'off', maxlength: 60}),
        input('bkDob', 'Date of birth', 'dob', {type: 'date', min: '1900-01-01'}),
        input('bkPhone', 'Mobile phone', 'phone', {type: 'tel', autocomplete: 'tel-national', maxlength: 20})]),
      h('p', {}, [h('label', {for: 'bkNote'}, ['Note for the office ', h('span', {class: 'opt-label', text: '(optional)'})]),
        h('input', {id: 'bkNote', maxlength: 100, value: B.note, on: {input: function (e) { B.note = e.target.value; }}})]),
      h('p', {class: 'muted small', text: 'The confirmation goes with your email, ' + D.email + '.'}));

    var msg = h('p', {class: 'err', id: 'bkMsg', role: 'alert', tabindex: '-1', hidden: true});
    kids.push(msg, h('button', {type: 'button', class: 'btn', id: 'bkReview', text: 'Review and book', on: {click: function () {
      var problem = !B.slot ? 'Please pick a time on the calendar.'
        : !B.reason ? 'Please choose a reason for the visit.'
        : !B.ptype ? 'Please say whether you have visited this dentist before.'
        : !B.f.first.trim() || !B.f.last.trim() ? 'Please enter the patient’s first and last name.'
        : !B.f.dob ? 'Please enter the date of birth.'
        : B.f.phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '').length !== 10 ? 'Please enter a 10-digit US phone number.' : null;
      if (problem) { msg.textContent = problem; msg.hidden = false; msg.focus(); return; }
      msg.hidden = true;
      confirmBooking(doc, data);
    }}}));
    return h('div', {}, kids);
  }

  // ---------------------------------------------------------------- confirm, then book
  var dlg = null, dlgOpener = null;
  function confirmBooking(doc, data) {
    if (!dlg) {
      dlg = h('dialog', {class: 'pdlg', 'aria-labelledby': 'bkDlgH'});
      dlg.addEventListener('close', function () { if (dlgOpener && document.contains(dlgOpener)) dlgOpener.focus(); });
      dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
      document.body.appendChild(dlg);
    }
    dlgOpener = document.activeElement;
    var msg = h('p', {class: 'muted', 'aria-live': 'polite'});
    var yes = h('button', {type: 'button', class: 'btn', text: 'Confirm booking'});
    var no = h('button', {type: 'button', class: 'btn ghost', text: 'Go back', on: {click: function () { dlg.close(); }}});
    function row(k, v) { return [h('dt', {text: k}), h('dd', {text: v})]; }
    yes.addEventListener('click', function () {
      yes.disabled = no.disabled = true;
      msg.textContent = 'Booking…';
      sb.rpc('book_appointment', {p_npi: doc.npi, p_starts_at: B.slot, p_reason: B.reason, p_patient_type: B.ptype,
                                  p_first_name: B.f.first, p_last_name: B.f.last, p_dob: B.f.dob, p_phone: B.f.phone,
                                  p_email: D.email, p_booked_for: B.who, p_note: B.note}).then(function (r) {
        if (r.error) {
          yes.disabled = no.disabled = false;
          msg.textContent = '';
          dlg.close();
          B.err = r.error.message;
          if (r.error.hint === 'slot_unavailable') B.slot = null;   // the time was just taken: show what is open now
          return loadSlots(false);
        }
        var text = 'Booked: ' + longAt(B.slot, data.timezone) + ' with ' + fullName(doc) + '.';
        dlg.close();
        B.npi = ''; B.data = null; B.slot = null; B.reason = ''; B.ptype = ''; B.note = ''; B.who = 'self'; B.f = null; B.err = null;
        S.day = dayOf(r.data.starts_at, data.timezone);
        load(text);
        window.scrollTo(0, 0);
      });
    });
    dlg.textContent = '';
    dlg.appendChild(h('div', {class: 'pdlg-head'}, [h('h2', {id: 'bkDlgH', text: 'Confirm your appointment'}),
      h('button', {type: 'button', class: 'x', 'aria-label': 'Close', text: '×', on: {click: function () { dlg.close(); }}})]));
    dlg.appendChild(h('div', {class: 'pdlg-body'}, [
      h('p', {text: 'Please check the details. Nothing is booked until you confirm.'}),
      h('dl', {class: 'facts bk-sum'}, [].concat(
        row('Dentist', fullName(doc) + ' · ' + doc.specialty + ', ' + doc.city),
        row('When', longAt(B.slot, data.timezone) + ' (' + data.minutes + ' minutes)'),
        row('Reason', B.reason),
        row('Patient', B.f.first.trim() + ' ' + B.f.last.trim() + (B.who === 'someone_else' ? ' (booked by you)' : '') +
                       ' · ' + (B.ptype === 'new' ? 'new patient' : 'returning patient')),
        B.note.trim() ? row('Note', B.note.trim()) : [])),
      h('p', {class: 'actions'}, [yes, no]), msg]));
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    yes.focus();
  }

  // ---------------------------------------------------------------- the calendar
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
    var doc = chosenDentist(), data = doc && B.data && B.data.enabled ? B.data : null, tz = data && data.timezone;
    var byDay = {}, open = {};
    D.appointments.forEach(function (a) { (byDay[dayKey(a)] = byDay[dayKey(a)] || []).push(a); });
    Object.keys(byDay).forEach(function (k) { byDay[k].sort(function (a, b) { return new Date(a.starts_at) - new Date(b.starts_at); }); });
    if (data) data.slots.forEach(function (s) { var k = dayOf(s, tz); (open[k] = open[k] || []).push(s); });
    var t = new Date(), today = key(t.getFullYear(), t.getMonth(), t.getDate());
    var first = new Date(S.y, S.m, 1).getDay(), count = new Date(S.y, S.m + 1, 0).getDate();
    if (!S.day && today.slice(0, 7) === key(S.y, S.m, 1).slice(0, 7)) S.day = today;

    var cells = DOW.map(function (d) { return h('div', {class: 'pcal-dow', 'aria-hidden': 'true', text: d}); });
    for (var i = 0; i < first; i++) cells.push(h('div', {class: 'pcal-blank', 'aria-hidden': 'true'}));
    for (var d = 1; d <= count; d++) (function (d) {
      var k = key(S.y, S.m, d), list = byDay[k] || [], live = list.filter(function (a) { return a.status === 'booked'; });
      var free = open[k] || [];
      var label = MONTHS[S.m] + ' ' + d + (free.length ? ', ' + free.length + (free.length === 1 ? ' open time' : ' open times') : '') +
                  (list.length ? ', ' + list.length + (list.length === 1 ? ' appointment of yours' : ' appointments of yours') : '');
      // While a dentist is chosen, only days with an open time (or a visit of the patient's) can be opened.
      var off = !!data && !free.length && !list.length;
      cells.push(h('button', {type: 'button', id: 'day-' + k, disabled: off,
                              class: 'pcal-day' + (k === today ? ' today' : '') + (list.length ? ' has' : '') + (free.length ? ' open' : '') + (off ? ' off' : ''),
                              'aria-pressed': String(S.day === k), 'aria-label': label,
                              on: {click: function () { S.day = k; redraw('day-' + k); }}},
        [h('span', {class: 'pcal-num', text: String(d)})].concat(
          free.length ? [h('span', {class: 'pcal-open', text: free.length + ' open'})] : [],
          list.slice(0, free.length ? 1 : 2).map(function (a) {
            return h('span', {class: 'pcal-chip' + (a.status === 'cancelled' ? ' off' : isUpcoming(a) ? '' : ' past'), text: timeOf(a) + ' ' + shortName(a)});
          }),
          list.length > (free.length ? 1 : 2) ? [h('span', {class: 'pcal-more', text: '+' + (list.length - (free.length ? 1 : 2)) + ' more'})] : [],
          list.length || free.length ? [h('span', {class: 'pcal-dot' + (free.length ? ' open' : live.length ? '' : ' off'), 'aria-hidden': 'true'})] : [])));
    })(d);

    var sel = S.day && byDay[S.day] ? byDay[S.day] : [], selFree = S.day && open[S.day] ? open[S.day] : [];
    var selDate = S.day ? new Date(+S.day.slice(0, 4), +S.day.slice(5, 7) - 1, +S.day.slice(8, 10)) : null;
    var panel = null;
    if (selDate) {
      var kids = [h('h3', {text: selDate.toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric'})})];
      if (data) {
        kids.push(h('p', {class: 'muted small', text: selFree.length ? 'Open times with ' + fullName(doc) + ':' : 'No open times with ' + fullName(doc) + ' on this day.'}));
        if (selFree.length) kids.push(h('div', {class: 'pcal-times', role: 'group', 'aria-label': 'Open times'}, selFree.map(function (s, i) {
          return h('button', {type: 'button', class: 'pcal-time', id: 'slot-' + S.day + '-' + i, 'aria-pressed': String(B.slot === s), text: timeAt(s, tz),
                              on: {click: function () { B.slot = s; B.err = null; redraw('slot-' + S.day + '-' + i); }}});
        })));
      }
      if (sel.length) kids.push(data ? h('p', {class: 'muted small', text: 'Your appointments this day:'}) : null, h('ul', {class: 'appts'}, sel.map(appt)));
      else if (!data) kids.push(h('p', {class: 'muted', text: 'No appointments on this day.'}));
      panel = h('div', {class: 'pcal-sel', 'aria-live': 'polite'}, kids);
    }
    return h('div', {class: 'pcal'}, [
      h('div', {class: 'pcal-head'}, [
        h('h2', {id: 'calH', tabindex: '-1', 'aria-live': 'polite', text: MONTHS[S.m] + ' ' + S.y}),
        h('div', {class: 'pcal-nav'}, [
          h('button', {type: 'button', class: 'btn ghost sm', id: 'calPrev', 'aria-label': 'Previous month', text: '‹', on: {click: function () { shiftMonth(-1); }}}),
          h('button', {type: 'button', class: 'btn ghost sm', id: 'calToday', text: 'Today', on: {click: function () { showDay(today); }}}),
          h('button', {type: 'button', class: 'btn ghost sm', id: 'calNext', 'aria-label': 'Next month', text: '›', on: {click: function () { shiftMonth(1); }}})])]),
      h('p', {class: 'muted small pcal-key'}, data
        ? [h('span', {class: 'pcal-dot open', 'aria-hidden': 'true'}), ' Open times with ' + fullName(doc) + '  ', h('span', {class: 'pcal-dot', 'aria-hidden': 'true'}), ' Your appointments']
        : ['Your appointments. Choose a dentist to see their open times.']),
      h('div', {class: 'pcal-grid'}, cells),
      panel]);
  }

  function section(title, body) { return h('section', {class: 'card mysec'}, [h('h2', {text: title}), body]); }

  function appt(a) {
    var badge = a.status === 'cancelled' ? h('span', {class: 'badge cancelled', text: a.cancelled_by === 'practice' ? 'Cancelled by office' : 'Cancelled'})
              : a.attendance === 'no_show' ? h('span', {class: 'badge cancelled', text: 'Missed'})
              : new Date(a.starts_at) > new Date() ? h('span', {class: 'badge booked', text: 'Booked'})
              : h('span', {class: 'badge', text: 'Visited'});
    var link = '/appointment/#' + a.token;
    return h('li', {class: 'appt-row'}, [
      h('div', {}, [h('strong', {text: when(a)}), ' ', badge,
        h('div', {}, [h('a', {href: a.url, text: a.dentist}), ' · ' + a.specialty + ', ' + a.city]),
        h('div', {class: 'muted small', text: a.reason + (a.booked_for === 'someone_else' ? ' · for ' + a.first_name + ' ' + a.last_name : '') +
                                               (a.rating ? ' · You rated ' + a.rating + ' of 5' : '')})]),
      h('div', {class: 'appt-act'}, [
        a.can_change ? h('a', {class: 'btn sm', href: link, text: 'Change or cancel'}) : null,
        a.can_review ? h('a', {class: 'btn sm ghost', href: link, text: 'Rate this visit'}) : null,
        a.can_change && a.phone ? h('a', {class: 'small', href: 'tel:' + a.phone, text: phone(a.phone)}) : null])]);
  }

  function saved(s) {
    return h('li', {}, [h('a', {href: s.url, text: s.dentist}), ' · ' + s.specialty + ', ' + s.city + ' ',
      s.books_online ? h('span', {class: 'badge on', text: 'Books online'}) : null, ' ',
      h('button', {type: 'button', class: 'linkish small', text: 'Remove', on: {click: function () {
        rpc('save_dentist', {p_npi: s.npi, p_saved: false}).then(function () { load(); }).catch(function (e) { alert(e.message); });
      }}})]);
  }

  function details() {
    var p = D.profile;
    function field(id, label, v, attrs) {
      var i = h('input', Object.assign({id: id, value: v || ''}, attrs || {}));
      return [h('p', {}, [h('label', {for: id, text: label}), i]), i];
    }
    var fn = field('pfirst', 'First name', p.first_name, {autocomplete: 'given-name', maxlength: 60}),
        ln = field('plast', 'Last name', p.last_name, {autocomplete: 'family-name', maxlength: 60}),
        db = field('pdob', 'Date of birth', p.date_of_birth, {type: 'date', autocomplete: 'bday', min: '1900-01-01'}),
        ph = field('pphone', 'Mobile phone', phone(p.phone), {type: 'tel', autocomplete: 'tel-national', maxlength: 20}),
        ins = field('pins', 'Dental insurance (optional)', p.insurance, {maxlength: 80, placeholder: 'For example, Delta Dental'});
    var msg = h('p', {class: 'muted', 'aria-live': 'polite'});
    var btn = h('button', {class: 'btn', type: 'submit', text: 'Save my details'});
    return h('form', {class: 'formcard', novalidate: true, on: {submit: function (e) {
      e.preventDefault();
      btn.disabled = true;
      msg.textContent = 'Saving…';
      rpc('save_patient_profile', {p_first_name: fn[1].value, p_last_name: ln[1].value, p_dob: db[1].value || null,
                                   p_phone: ph[1].value, p_insurance: ins[1].value})
        .then(function (d) { D = d; render('Your details are saved.'); window.scrollTo(0, 0); })
        .catch(function (x) { btn.disabled = false; msg.textContent = x.message; });
    }}}, [h('p', {class: 'muted', text: 'We use these to fill in the booking form for you. Only the offices you book with see them.'}),
          h('div', {class: 'two'}, [fn[0], ln[0], db[0], ph[0]]), ins[0], btn, msg]);
  }

  // Set or change the password, for logging in without an emailed link.
  function passwordBox() {
    var pass = h('input', {id: 'ppass', type: 'password', autocomplete: 'new-password', minlength: 8});
    var msg = h('p', {class: 'muted', 'aria-live': 'polite'});
    var btn = h('button', {class: 'btn sm', type: 'submit', text: 'Save password'});
    return h('form', {class: 'formcard', novalidate: true, on: {submit: function (e) {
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
    }}}, [h('p', {class: 'muted', text: 'Log in with a password instead of an emailed link. You can still use a link any time.'}),
          h('p', {}, [h('label', {for: 'ppass', text: 'New password'}), pass, h('span', {class: 'hint', text: 'At least 8 characters.'})]),
          btn, msg]);
  }

  function closeBox() {
    return h('div', {}, [
      h('p', {class: 'muted', text: 'This deletes your details and saved dentists. Your appointments stay with the dental offices, so cancel any you no longer need first.'}),
      h('button', {type: 'button', class: 'btn ghost sm', text: 'Close my account', on: {click: function () {
        if (!confirm('Close your DentistryUSA patient account? This cannot be undone.')) return;
        try { localStorage.removeItem('dusa-acct'); } catch (x) { /* nothing stored */ }
        rpc('delete_patient_account').then(function () { return sb.auth.signOut(); })
          .then(function () { location.replace('/'); }).catch(function (e) { alert(e.message); });
      }}})]);
  }

  load();
})();
