// DentistryUSA online booking (designs: Dentist-Profile v3 and Patient-Journey):
//   * profile pages (#book): the panel beside the dentist's name. Reason for the
//     visit, new or existing patient, two weeks of open days, then a time;
//     "Continue booking" opens /book/ with those choices.
//   * /book/?npi=... (#bookpage): the booking steps (visit, patient, contact,
//     review) with a summary beside them. No account needed; a logged-in
//     patient's details are filled in and the visit lands on their calendar.
//   * /appointment/#<token> (#appt): the patient's own appointment, opened after
//     booking and from the private link. Confirmation, details, add to calendar,
//     move or cancel it; after the visit, rate it (the review shows on the
//     dentist's profile).
// The database functions (booking_slots, book_appointment, get_appointment,
// reschedule_appointment, cancel_appointment, submit_review) check everything again; the checks
// here only give quicker, clearer errors.
(function () {
  var C = window.DUSA || {};
  // Keep in step with private.visit_reasons() in supabase/migrations/001_booking.sql.
  var REASONS = ['Checkup and cleaning', 'Tooth pain', 'Dental emergency', 'Filling or crown',
                 'Tooth extraction', 'Braces or aligners consultation', 'Cosmetic consultation', 'Other'];
  var TZ_NAME = {'America/New_York': 'Eastern Time', 'America/Chicago': 'Central Time'};

  // A patient who is logged in (the session supabase-js keeps in localStorage):
  // their booking is sent as them, so the database puts it on their account
  // (/my/ and /patient/), and the form starts with their email. Null otherwise.
  function patient() {
    try {
      if (localStorage.getItem('dusa-acct') !== 'patient') return null;
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!/^sb-.+-auth-token$/.test(k)) continue;
        var t = JSON.parse(localStorage.getItem(k) || 'null');
        if (t && t.access_token && t.expires_at * 1000 > Date.now() + 30000) return {token: t.access_token, email: (t.user && t.user.email) || ''};
      }
    } catch (e) { /* storage blocked: book as a guest */ }
    return null;
  }
  function rpc(fn, args, guest) {
    var headers = {apikey: C.key, 'Content-Type': 'application/json'}, me = guest ? null : patient();
    if (me) headers.Authorization = 'Bearer ' + me.token;
    return fetch(C.url + '/rest/v1/rpc/' + fn, {
      method: 'POST', headers: headers, body: JSON.stringify(args || {})
    }).then(function (r) {
      // A session the server no longer accepts must not stop a booking: send it again as a guest.
      if (r.status === 401 && me) return rpc(fn, args, true);
      return r.json().catch(function () { return null; }).then(function (j) {
        if (!r.ok) {
          var e = new Error(j && j.message ? j.message : 'Something went wrong. Please try again.');
          e.hint = j && j.hint;
          throw e;
        }
        return j;
      });
    }, function () { throw new Error('We could not reach DentistryUSA. Check your connection and try again.'); });
  }

  // Small DOM builder; text always goes in as text, never as HTML.
  function h(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k === 'on') Object.keys(v).forEach(function (ev) { n.addEventListener(ev, v[ev]); });
      else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }

  // ---------------------------------------------------------------- dates and times
  var fmts = {};
  function fmt(tz, opts) {
    var k = tz + JSON.stringify(opts);
    if (!fmts[k]) { var o = {timeZone: tz}; Object.keys(opts).forEach(function (x) { o[x] = opts[x]; }); fmts[k] = new Intl.DateTimeFormat('en-US', o); }
    return fmts[k];
  }
  // The calendar day of an instant in a time zone, as YYYY-MM-DD.
  function dayKey(date, tz) {
    var p = {};
    fmt(tz, {year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(date).forEach(function (x) { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day;
  }
  function timeText(iso, tz) { return fmt(tz, {hour: 'numeric', minute: '2-digit'}).format(new Date(iso)); }
  function dateText(iso, tz) { return fmt(tz, {weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'}).format(new Date(iso)); }
  function whenText(iso, tz) { return dateText(iso, tz) + ' at ' + timeText(iso, tz); }
  function shortWhen(iso, tz) { return fmt(tz, {weekday: 'short', month: 'short', day: 'numeric'}).format(new Date(iso)) + ' at ' + timeText(iso, tz); }
  function tzName(tz) { return TZ_NAME[tz] || tz; }
  function phoneText(p) { var d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : p; }

  // Every calendar day from today, in the practice's time zone, for days_ahead days
  // (the same days the database offers times on).
  function dayList(tz, ahead) {
    var k = dayKey(new Date(), tz).split('-').map(Number), out = [];
    for (var i = 0; i <= ahead; i++) {
      var d = new Date(Date.UTC(k[0], k[1] - 1, k[2] + i, 12));
      out.push({key: dayKey(d, 'UTC'), wd: fmt('UTC', {weekday: 'short'}).format(d),
                md: fmt('UTC', {month: 'short', day: 'numeric'}).format(d),
                long: fmt('UTC', {weekday: 'long', month: 'long', day: 'numeric'}).format(d)});
    }
    return out;
  }

  // ---------------------------------------------------------------- add to calendar (.ics)
  function icsDate(d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
  function icsText(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function icsFold(line) {
    var out = [];
    while (line.length > 73) { out.push(line.slice(0, 73)); line = ' ' + line.slice(73); }
    out.push(line);
    return out.join('\r\n');
  }
  function saveIcs(a) {
    var start = new Date(a.starts_at), end = new Date(start.getTime() + a.minutes * 60000);
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DentistryUSA//Booking//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'BEGIN:VEVENT', 'UID:' + a.token + '@dentistryusa.com', 'DTSTAMP:' + icsDate(new Date()),
      'DTSTART:' + icsDate(start), 'DTEND:' + icsDate(end),
      'SUMMARY:' + icsText('Dentist appointment: ' + a.dentist),
      a.address ? 'LOCATION:' + icsText(a.address) : '',
      'DESCRIPTION:' + icsText('Reason: ' + a.reason + (a.phone ? '\nOffice phone: ' + phoneText(a.phone) : '') +
                               '\nChange or cancel: ' + a.link),
      'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).map(icsFold);
    var url = URL.createObjectURL(new Blob([lines.join('\r\n') + '\r\n'], {type: 'text/calendar;charset=utf-8'}));
    var link = h('a', {href: url, download: 'dentist-appointment.ics'});
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function manageLink(token) { return location.origin + '/appointment/#' + token; }

  // ---------------------------------------------------------------- two weeks of open days, then times
  // data: what booking_slots returns. onPick(iso or null) runs when a time is chosen or dropped.
  // start: a time to show as chosen at first.
  function slotGrid(box, data, onPick, start) {
    var tz, days, byDay, pages, pg = 0, day = null, chosen = start || null;
    var label = h('span', {'aria-live': 'polite'});
    var prev = h('button', {type: 'button', class: 'arrow', 'aria-label': 'Earlier dates', text: '‹', on: {click: function () { go(pg - 1); }}});
    var next = h('button', {type: 'button', class: 'arrow', 'aria-label': 'Later dates', text: '›', on: {click: function () { go(pg + 1); }}});
    var grid = h('div', {class: 'days daygrid'}), more = h('div'), title = h('h3', {class: 'times-title'}), times = h('div', {class: 'times slots'});
    clear(box);
    [h('div', {class: 'range'}, [prev, label, next]), grid, more, title, times].forEach(function (n) { box.appendChild(n); });

    function set(d) {
      tz = d.timezone; days = dayList(tz, d.days_ahead || 28); byDay = {}; pages = [];
      d.slots.forEach(function (iso) { var k = dayKey(new Date(iso), tz); (byDay[k] = byDay[k] || []).push(iso); });
      for (var i = 0; i < days.length; i += 14) pages.push(days.slice(i, i + 14));
      if (chosen && d.slots.indexOf(chosen) < 0) chosen = null;
      var first = chosen || d.slots[0];
      day = first ? dayKey(new Date(first), tz) : null;
      pg = 0;
      pages.forEach(function (p, i) { if (p.some(function (x) { return x.key === day; })) pg = i; });
      render();
    }
    function go(n) { pg = Math.max(0, Math.min(pages.length - 1, n)); render(); }
    function render() {
      var page = pages[pg] || [];
      label.textContent = page.length ? page[0].md + ' – ' + page[page.length - 1].md : '';
      prev.disabled = pg === 0;
      next.disabled = pg >= pages.length - 1;
      clear(grid);
      page.forEach(function (d) {
        var n = (byDay[d.key] || []).length, on = d.key === day;
        grid.appendChild(h('button', {type: 'button', class: 'day' + (on ? ' on' : ''), disabled: !n, 'aria-pressed': String(on),
          'aria-label': d.long + ', ' + (n ? n + (n === 1 ? ' open time' : ' open times') : 'no open times'),
          on: {click: function () { day = d.key; render(); title.focus(); }}},
          [h('span', {text: d.wd}), h('b', {text: d.md}), h('small', {text: n ? n + (n === 1 ? ' appt' : ' appts') : 'No appts'})]));
      });
      clear(more);
      var later = null;
      for (var j = pg + 1; j < pages.length && later === null; j++) if (pages[j].some(function (d) { return byDay[d.key]; })) later = j;
      if (later !== null) more.appendChild(h('button', {type: 'button', class: 'link small', text: 'View more availability →', on: {click: function () { go(later); }}}));
      clear(times);
      title.setAttribute('tabindex', '-1');
      var list = day && byDay[day] ? byDay[day] : [];
      if (!list.length) {
        title.textContent = 'Select a date to see times';
        return;
      }
      var info = days.filter(function (d) { return d.key === day; })[0];
      title.textContent = (info ? info.long : 'Open times') + ' (' + tzName(tz) + ')';
      list.forEach(function (iso) {
        var on = iso === chosen;
        times.appendChild(h('button', {type: 'button', class: on ? 'on' : null, 'aria-pressed': String(on), text: timeText(iso, tz),
          on: {click: function () { chosen = iso; render(); onPick(iso); }}}));
      });
    }
    set(data);
  }

  function field(id, label, input, hint) {
    input.id = id;
    return h('div', {class: 'field'}, [h('label', {for: id}, [label]), input, hint || null]);
  }
  function optional(text) { return h('span', {}, [text + ' ', h('span', {class: 'muted', text: '(optional)'})]); }
  function choice(name, value, label, checked, disabled) {
    return h('label', {class: 'choice'}, [h('input', {type: 'radio', name: name, value: value, checked: !!checked, disabled: !!disabled}), h('span', {text: label})]);
  }
  function picked(root, name) { var r = root.querySelector('input[name=' + name + ']:checked'); return r ? r.value : ''; }
  function fact(k, v) { return v ? h('div', {}, [h('dt', {text: k}), typeof v === 'string' ? h('dd', {text: v}) : h('dd', {}, [v])]) : null; }
  function initials(name) {
    var w = String(name || '').replace(/^Dr\.?\s+/i, '').split(',')[0].trim().split(/\s+/);
    return ((w[0] || 'D').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase();
  }
  // The dentist's photo when the practice added one, their initials otherwise.
  function avatar(name, photo) {
    return photo ? h('img', {src: C.url + '/storage/v1/object/public/listing-photos/' + photo, alt: '', width: '78', height: '78'})
                 : h('span', {class: 'av', 'aria-hidden': 'true', text: initials(name)});
  }
  function provider(name, line, photo) {
    return h('div', {class: 'provider'}, [avatar(name, photo), h('div', {}, [h('h3', {text: name}), h('span', {class: 'muted', text: line})])]);
  }

  // MM/DD/YYYY to YYYY-MM-DD, or '' if it is not a real date of birth.
  function dobIso(s) {
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
    if (!m) return '';
    var y = +m[3], mo = +m[1], d = +m[2], t = new Date(Date.UTC(y, mo - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return '';
    if (y < 1900 || t > new Date()) return '';
    return y + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2);
  }
  function dobText(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? m[2] + '/' + m[3] + '/' + m[1] : ''; }

  // ---------------------------------------------------------------- profile page: the booking panel
  function bookBox(sec) {
    var npi = sec.getAttribute('data-npi'), phone = sec.getAttribute('data-phone');
    rpc('booking_slots', {p_npi: npi}).then(function (data) {
      if (!data) return;
      var claim = document.getElementById('claimBox');
      if (data.claimed && claim) {
        clear(claim);
        claim.appendChild(document.createTextNode('This listing is managed by the practice. Are you the dentist? '));
        claim.appendChild(h('a', {href: '/account/', text: 'Sign in'}));
        claim.appendChild(document.createTextNode('.'));
      }
      if (data.enabled) buildPanel(sec, npi, phone, data, claim);
    }).catch(function () { /* the profile works without booking */ });
  }

  function buildPanel(sec, npi, phone, data, claim) {
    var chosen = null, newOk = data.accepting_new !== false, ptype = newOk ? 'new' : 'existing';
    var offered = REASONS.filter(function (r) { return !data.reasons || data.reasons.indexOf(r) >= 0; });
    var reason = h('select', {id: 'b-reason'}, offered.map(function (r) { return h('option', {value: r, text: r}); }));
    var go = h('button', {type: 'button', class: 'primary', disabled: true, text: 'Continue booking'});
    var types = h('div', {class: 'patienttype', role: 'group', 'aria-label': 'New or existing patient'});
    function drawTypes() {
      clear(types);
      [['new', 'New patient'], ['existing', 'Existing patient']].forEach(function (t) {
        types.appendChild(h('button', {type: 'button', class: ptype === t[0] ? 'on' : null, 'aria-pressed': String(ptype === t[0]),
          disabled: t[0] === 'new' && !newOk, text: t[1], on: {click: function () { ptype = t[0]; drawTypes(); }}}));
      });
    }
    drawTypes();
    var cal = h('div');
    clear(sec);
    [h('h2', {id: 'bookH', text: 'Book an appointment'}),
     h('p', {class: 'intro', text: 'Choose a visit that works for you. No booking fee and no account needed.'}),
     h('label', {for: 'b-reason', text: 'Reason for your visit'}), reason, types,
     newOk ? null : h('p', {class: 'note', text: 'This office books existing patients online. New patients, please call the office' + (phone ? ' at ' + phoneText(phone) : '') + '.'}),
     cal].forEach(function (n) { if (n) sec.appendChild(n); });
    if (!data.slots.length) {
      cal.appendChild(h('p', {class: 'note', text: 'No open times online right now. Please call the office' + (phone ? ' at ' + phoneText(phone) : '') + '.'}));
      if (phone) sec.appendChild(h('a', {class: 'primary', href: 'tel:+1' + phone.replace(/\D/g, ''), text: 'Call ' + phoneText(phone)}));
    } else {
      slotGrid(cal, data, function (iso) { chosen = iso; go.disabled = !iso; });
      go.addEventListener('click', function () {
        if (!chosen) return;
        location.href = '/book/?npi=' + npi + '&at=' + encodeURIComponent(chosen) + '&reason=' + encodeURIComponent(reason.value) + '&type=' + ptype;
      });
      sec.appendChild(go);
      sec.appendChild(h('p', {class: 'bookingnote', text: 'Times are in ' + tzName(data.timezone) + '. You confirm on the next page.'}));
    }
    if (claim) sec.appendChild(claim);
    // what the top of the profile says about booking, and the shortcut on phones
    var hl = document.getElementById('hl');
    if (hl) {
      hl.insertBefore(h('div', {class: 'highlight'}, [h('div', {class: 'hi-icon', 'aria-hidden': 'true', text: '✓'}),
        h('div', {}, [h('b', {text: newOk ? 'Welcoming new patients' : 'Books existing patients online'}),
          h('span', {text: data.slots.length ? 'Next available: ' + shortWhen(data.slots[0], data.timezone) : 'Call the office for the next opening.'})])]), hl.firstChild);
    }
    if (data.slots.length) (sec.closest('.dp') || document.body).appendChild(h('a', {class: 'mobile-book', href: '#book', text: 'View appointment availability'}));
  }

  // ---------------------------------------------------------------- /book/: the booking steps
  function bookPage(root) {
    var q = new URLSearchParams(location.search), npi = q.get('npi') || '';
    var STEPS = ['Visit', 'Patient', 'Contact', 'Review'];
    // What has been chosen and typed so far.
    var F = {slot: q.get('at') || null, reason: q.get('reason') || '', ptype: q.get('type') || '', who: 'self',
             first: '', last: '', dob: '', phone: '', email: '', note: ''};
    var doc = null, data = null, photo = null, step = 0, busy = false;

    function crumb() {
      return h('div', {class: 'crumb'}, [h('a', {href: '/patient/search/', text: 'Find a dentist'}), h('span', {text: '›'}),
        doc ? h('a', {href: doc.url, text: doc.full}) : null, doc ? h('span', {text: '›'}) : null, h('span', {text: 'Book your appointment'})]);
    }
    function intro() {
      return h('div', {class: 'intro'}, [h('span', {class: 'ey', text: 'Your dental care journey'}), h('h1', {text: 'Book your appointment'}),
        h('p', {class: 'muted', text: 'Choose your visit details, confirm who is attending, and review before booking.'})]);
    }
    function stop(title, text, link) {
      clear(root);
      [crumb(), intro(), h('section', {class: 'panel'}, [h('h2', {text: title}), h('p', {text: text}),
        h('a', {class: 'primary', href: link[0], text: link[1]})])].forEach(function (n) { root.appendChild(n); });
    }
    if (!/^\d{10}$/.test(npi)) return stop('Choose a dentist first', 'Pick a dentist who takes online bookings, then choose a time on their profile.', ['/patient/search/?online=1', 'Find a dentist']);

    var getDoc = fetch(C.url + '/rest/v1/dentists?select=npi,name,credential,specialty,city,address,phone,url&npi=eq.' + npi, {headers: {apikey: C.key}})
      .then(function (r) { return r.ok ? r.json() : []; }).then(function (a) { return a[0] || null; });
    Promise.all([getDoc, rpc('booking_slots', {p_npi: npi})]).then(function (v) {
      doc = v[0]; data = v[1];
      if (!doc) return stop('We could not find this dentist', 'The link may be out of date.', ['/patient/search/', 'Find a dentist']);
      doc.full = doc.name + (doc.credential ? ', ' + doc.credential : '');
      if (!data || !data.enabled) return stop('Online booking is not available', doc.full + ' does not take online bookings on DentistryUSA right now. The office phone is on the profile.', [doc.url, 'View the profile']);
      if (!data.slots.length) return stop('No open times right now', doc.full + ' has no open times online at the moment. Please call the office' + (doc.phone ? ' at ' + phoneText(doc.phone) : '') + '.', [doc.url, 'View the profile']);
      if (data.slots.indexOf(F.slot) < 0) F.slot = null;
      var offered = reasons();
      if (offered.indexOf(F.reason) < 0) F.reason = '';
      if (data.accepting_new === false) F.ptype = 'existing';
      else if (F.ptype !== 'new' && F.ptype !== 'existing') F.ptype = '';
      draw();
      // extras that may arrive later: the dentist's photo, and a logged-in patient's own details
      rpc('profile_view', {p_npi: npi, p_track: false}, true).then(function (p) { if (p && p.photo_path) { photo = p.photo_path; summary(); } }).catch(function () {});
      var me = patient();
      if (me) {
        if (!F.email) F.email = me.email;
        rpc('my_patient').then(function (d) {
          var p = (d && d.profile) || {};
          if (F.who === 'self') {
            if (!F.first) F.first = p.first_name || '';
            if (!F.last) F.last = p.last_name || '';
            if (!F.dob) F.dob = dobText(p.date_of_birth);
          }
          if (!F.phone) F.phone = phoneText(p.phone || '');
          if (step > 0) draw(); else summary();
        }).catch(function () {});
      }
    }).catch(function (e) { stop('Something went wrong', e.message, ['/patient/search/', 'Find a dentist']); });

    function reasons() { return REASONS.filter(function (r) { return !data.reasons || data.reasons.indexOf(r) >= 0; }); }

    var stage = h('div'), err = h('div', {class: 'error', role: 'alert', tabindex: '-1'}), steps = h('ol', {class: 'steps'}), side = h('aside', {class: 'panel summary'});
    var back = h('button', {type: 'button', class: 'secondary', text: 'Back', on: {click: function () { if (step > 0 && !busy) { step--; draw(); } }}});
    var next = h('button', {type: 'submit', class: 'primary', text: 'Continue'});
    var form = h('form', {novalidate: true, on: {submit: function (e) { e.preventDefault(); advance(); }}}, [stage, err, h('div', {class: 'actions'}, [back, next])]);

    function fail(msg, el) { err.textContent = msg; (el && el.focus ? el : err).focus(); return false; }

    function draw() {
      if (!form.parentNode) {
        clear(root);
        [crumb(), intro(), h('div', {class: 'cols'}, [h('section', {class: 'panel'}, [steps, form]), side])].forEach(function (n) { root.appendChild(n); });
      }
      clear(steps);
      STEPS.forEach(function (s, i) {
        steps.appendChild(h('li', {class: i < step ? 'on' : null, 'aria-current': i === step ? 'step' : null, text: (i + 1) + '. ' + s}));
      });
      err.textContent = '';
      clear(stage);
      [visit, who, contact, review][step]();
      back.disabled = step === 0;
      next.textContent = step === STEPS.length - 1 ? 'Book appointment' : 'Continue';
      next.disabled = false;
      summary();
    }

    function visit() {
      var sel = h('select', {on: {change: function () { F.reason = sel.value; summary(); }}},
        [h('option', {value: '', text: 'Choose a reason'})].concat(reasons().map(function (r) { return h('option', {value: r, selected: r === F.reason, text: r}); })));
      var newOk = data.accepting_new !== false;
      var types = h('div', {role: 'radiogroup', 'aria-label': 'Have you visited this dentist before?'}, [
        choice('ptype', 'new', newOk ? 'No, I am a new patient' : 'No, I am a new patient (this office books existing patients online)', F.ptype === 'new', !newOk),
        choice('ptype', 'existing', 'Yes, I have been here before', F.ptype === 'existing')]);
      types.addEventListener('change', function () { F.ptype = picked(types, 'ptype'); summary(); });
      var cal = h('div');
      [h('h2', {text: 'Choose your visit'}),
       field('bk-reason', 'Reason for visit', sel),
       h('div', {class: 'field'}, [h('span', {text: 'Have you visited this dentist before?'}), types]),
       h('div', {class: 'field'}, [h('span', {text: 'Date and time'}), cal]),
       h('p', {class: 'notice', text: 'These are the office’s open times. Nothing is booked until you confirm on the last step.'})
      ].forEach(function (n) { stage.appendChild(n); });
      slotGrid(cal, data, function (iso) { F.slot = iso; err.textContent = ''; summary(); }, F.slot);
    }

    function who() {
      var first = h('input', {autocomplete: F.who === 'self' ? 'given-name' : 'off', maxlength: '60', value: F.first, on: {input: function () { F.first = first.value; summary(); }}});
      var last = h('input', {autocomplete: F.who === 'self' ? 'family-name' : 'off', maxlength: '60', value: F.last, on: {input: function () { F.last = last.value; summary(); }}});
      var dob = h('input', {inputmode: 'numeric', autocomplete: F.who === 'self' ? 'bday' : 'off', placeholder: 'MM/DD/YYYY', maxlength: '10', value: F.dob});
      dob.addEventListener('input', function (e) {
        if (!(e.inputType && e.inputType.indexOf('delete') === 0)) {
          var d = dob.value.replace(/\D/g, '').slice(0, 8);
          dob.value = d.length > 4 ? d.slice(0, 2) + '/' + d.slice(2, 4) + '/' + d.slice(4) : d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d;
        }
        F.dob = dob.value;
      });
      var forWho = h('div', {role: 'radiogroup', 'aria-label': 'Who is this appointment for?'}, [
        choice('who', 'self', 'Me', F.who === 'self'), choice('who', 'someone_else', 'Someone else, such as my child', F.who === 'someone_else')]);
      forWho.addEventListener('change', function () {
        F.who = picked(forWho, 'who'); F.first = ''; F.last = ''; F.dob = '';
        draw();
        var r = stage.querySelector('input[name=who]:checked'); if (r) r.focus();
      });
      var other = F.who === 'someone_else';
      [h('h2', {text: 'Who is attending?'}), forWho,
       h('div', {class: 'two'}, [field('bk-first', other ? 'Patient’s first name' : 'First name', first), field('bk-last', other ? 'Patient’s last name' : 'Last name', last)]),
       field('bk-dob', other ? 'Patient’s date of birth' : 'Date of birth', dob),
       h('p', {class: 'notice', text: 'The dental office uses the name and date of birth to find or start the patient’s record.'})
      ].forEach(function (n) { stage.appendChild(n); });
    }

    function contact() {
      var phone = h('input', {type: 'tel', autocomplete: 'tel-national', maxlength: '20', value: F.phone, on: {input: function () { F.phone = phone.value; }}});
      var email = h('input', {type: 'email', autocomplete: 'email', maxlength: '254', value: F.email, on: {input: function () { F.email = email.value; }}});
      var count = h('span', {class: 'file-note', text: F.note.length + ' / 100'});
      var note = h('textarea', {maxlength: '100', rows: '2', on: {input: function () { F.note = note.value; count.textContent = note.value.length + ' / 100'; }}});
      note.value = F.note;
      [h('h2', {text: 'How can the office reach you?'}),
       h('div', {class: 'two'}, [field('bk-phone', 'Mobile phone', phone), field('bk-email', 'Email', email)]),
       field('bk-note', optional('Note for the office'), note, count),
       h('p', {class: 'notice', text: patient() ? 'Use your account email and this visit shows under My appointments.' : 'The office uses these to confirm or change your visit. No account is needed.'})
      ].forEach(function (n) { stage.appendChild(n); });
    }

    function review() {
      [h('h2', {text: 'Review and book'}),
       h('p', {class: 'muted', text: 'Please check the details. Your appointment is booked when you press Book appointment.'}),
       h('dl', {class: 'facts'}, [
         fact('Dentist', doc.full), fact('Date', dateText(F.slot, data.timezone)), fact('Time', timeText(F.slot, data.timezone) + ' ' + tzName(data.timezone)),
         fact('Visit', F.reason + ' · ' + (F.ptype === 'new' ? 'New patient' : 'Existing patient')),
         fact('Patient', F.first.trim() + ' ' + F.last.trim() + (F.who === 'someone_else' ? ' (booked by you)' : '')),
         fact('Date of birth', F.dob), fact('Mobile phone', F.phone), fact('Email', F.email), fact('Note', F.note.trim())]),
       h('p', {class: 'notice', text: 'For a medical emergency, call 911.'})
      ].forEach(function (n) { stage.appendChild(n); });
    }

    function summary() {
      clear(side);
      var tz = data.timezone, name = (F.first + ' ' + F.last).trim();
      [h('h2', {text: 'Appointment summary'}),
       provider(doc.full, doc.specialty + ' · ' + doc.city + ', FL', photo),
       h('dl', {class: 'facts'}, [
         fact('Patient', name || 'Not entered yet'), fact('Visit', F.reason || 'Not chosen yet'),
         fact('Date', F.slot ? dateText(F.slot, tz) : 'Not chosen yet'), fact('Time', F.slot ? timeText(F.slot, tz) + ' ' + tzName(tz) : 'Not chosen yet'),
         fact('Length', data.minutes ? data.minutes + ' minutes' : ''), fact('Location', doc.address || doc.city + ', FL')]),
       h('p', {class: 'notice', text: 'Nothing is booked until you confirm on the last step.'})
      ].forEach(function (n) { side.appendChild(n); });
    }

    function cleanPhone() { var p = F.phone.replace(/\D/g, ''); return p.length === 11 && p[0] === '1' ? p.slice(1) : p; }
    function advance() {
      if (busy) return;
      err.textContent = '';
      if (step === 0) {
        if (!F.reason) return fail('Please choose a reason for the visit.', stage.querySelector('select'));
        if (!F.ptype) return fail('Please say whether you have visited this dentist before.', stage.querySelector('input[name=ptype]'));
        if (!F.slot) return fail('Please choose a date and a time.');
      } else if (step === 1) {
        if (!F.first.trim() || !F.last.trim()) return fail('Please enter the patient’s first and last name.', document.getElementById(F.first.trim() ? 'bk-last' : 'bk-first'));
        if (!dobIso(F.dob)) return fail('Please enter a valid date of birth, like 04/27/1985.', document.getElementById('bk-dob'));
      } else if (step === 2) {
        if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(cleanPhone())) return fail('Please enter a 10-digit US phone number.', document.getElementById('bk-phone'));
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(F.email.trim())) return fail('Please enter a valid email address.', document.getElementById('bk-email'));
      } else {
        return send();
      }
      step++;
      draw();
      var hd = stage.querySelector('h2');
      if (hd) { hd.setAttribute('tabindex', '-1'); hd.focus(); }
    }

    function send() {
      busy = true;
      next.disabled = back.disabled = true;
      next.textContent = 'Booking…';
      rpc('book_appointment', {p_npi: npi, p_starts_at: F.slot, p_reason: F.reason, p_patient_type: F.ptype,
                               p_first_name: F.first.trim(), p_last_name: F.last.trim(), p_dob: dobIso(F.dob), p_phone: cleanPhone(),
                               p_email: F.email.trim(), p_booked_for: F.who, p_note: F.note.trim()})
        .then(function (res) {
          try { sessionStorage.setItem('dusa-booked', res.token); } catch (e) { /* the page still opens, without the welcome */ }
          location.href = '/appointment/#' + res.token;
        })
        .catch(function (er) {
          busy = false;
          if (er.hint !== 'slot_unavailable') { draw(); return fail(er.message); }
          // The time was just taken: back to the first step with the times open now.
          F.slot = null;
          rpc('booking_slots', {p_npi: npi}).then(function (d) { if (d && d.enabled) data = d; }).catch(function () {}).then(function () {
            step = 0;
            draw();
            fail(er.message);
          });
        });
    }
  }

  // ---------------------------------------------------------------- /appointment/: confirmation, details, move, cancel
  function starText(n) { return '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n); }

  function apptPage(root) {
    var token = '';
    try { token = decodeURIComponent(location.hash.replace(/^#/, '')).trim(); } catch (e) { token = ''; }
    var fresh = false;   // opened straight after booking: show the confirmation
    try { fresh = sessionStorage.getItem('dusa-booked') === token; } catch (e) { fresh = false; }
    var me = patient();
    function crumb(last) {
      return h('div', {class: 'crumb'}, me ? [h('a', {href: '/patient/', text: 'My DentistryUSA'}), h('span', {text: '›'}),
        h('a', {href: '/my/', text: 'Appointments'}), h('span', {text: '›'}), h('span', {text: last})]
        : [h('a', {href: '/', text: 'Home'}), h('span', {text: '›'}), h('span', {text: last})]);
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) return notFound();
    load('');

    function notFound() {
      clear(root);
      [crumb('Your appointment'), h('section', {class: 'panel'}, [h('h1', {text: 'We could not find this appointment'}),
        h('p', {text: 'Please open the full link you saved when you booked. To change an appointment another way, call the dental office.'}),
        me ? h('a', {class: 'primary', href: '/my/', text: 'My appointments'}) : null])].forEach(function (n) { root.appendChild(n); });
    }
    function load(msg) {
      rpc('get_appointment', {p_token: token}).then(function (a) {
        if (!a) return notFound();
        show(a, msg);
      }).catch(function (e) {
        clear(root);
        root.appendChild(h('p', {class: 'error', role: 'alert', text: e.message}));
      });
    }

    function show(a, msg) {
      var tz = a.timezone, past = new Date(a.starts_at) <= new Date(), cancelled = a.status === 'cancelled';
      var status = cancelled ? 'Cancelled' : past ? (a.attendance === 'no_show' ? 'Missed' : 'Completed') : 'Confirmed';
      var link = manageLink(token), tel = String(a.phone || '').replace(/\D/g, '');
      var appt = {token: token, starts_at: a.starts_at, minutes: a.minutes, dentist: a.dentist, address: a.address, phone: a.phone, reason: a.reason, link: link};
      var welcome = fresh && !cancelled && !past;
      var note = msg ? h('p', {class: 'notice success okmsg', role: 'status', tabindex: '-1', text: msg}) : null;
      var resched = h('section', {class: 'panel', hidden: true});

      var top = welcome
        ? h('section', {class: 'hero-confirm'}, [h('div', {class: 'circle', 'aria-hidden': 'true', text: '✓'}),
            h('span', {class: 'ey', text: 'Booking confirmation'}), h('h1', {text: 'You’re booked.'}),
            h('p', {text: whenText(a.starts_at, tz) + ' with ' + a.dentist + '. The dental office has your request on its calendar.'})])
        : h('div', {class: 'intro'}, [h('span', {class: 'ey', text: 'Your dental care journey'}), h('h1', {text: 'Appointment details'}),
            h('p', {class: 'muted', text: cancelled ? 'This appointment was cancelled.' : past ? 'This visit has passed.' : 'Everything you need before your dental visit.'})]);

      var detail = h('section', {class: 'panel'}, [
        h('div', {class: 'row between'}, [h('h2', {text: 'Your visit'}),
          h('span', {class: 'tag' + (cancelled || status === 'Missed' ? ' danger' : ''), text: status})]),
        provider(a.dentist, a.city ? a.city + ', FL' : '', null),
        h('dl', {class: 'facts'}, [
          fact('Date', dateText(a.starts_at, tz)), fact('Time', timeText(a.starts_at, tz) + ' ' + tzName(tz)),
          fact('Length', a.minutes + ' minutes'), fact('Patient', a.first_name),
          fact('Visit', a.reason + ' · ' + (a.patient_type === 'new' ? 'New patient' : 'Existing patient')),
          fact('Address', a.address), tel ? fact('Office phone', h('a', {class: 'link', href: 'tel:+1' + tel, text: phoneText(a.phone)})) : null]),
        cancelled ? h('p', {class: 'notice warning', text: 'This appointment was cancelled' + (a.cancelled_by === 'practice' ? ' by the office' : '') + '.'}) : null]);

      var ready = !cancelled && !past ? h('section', {class: 'panel'}, [h('h2', {text: 'Get ready for your visit'}),
        prep('1', 'Bring your insurance card and a photo ID', 'The office may ask for them when you arrive.'),
        prep('2', 'Arrive a few minutes early', 'New patients often have forms to fill in at the front desk.'),
        prep('3', 'Questions about your visit?', 'Call the office' + (tel ? ' at ' + phoneText(a.phone) : '') + ' about treatment, costs or directions.')]) : null;

      var manage = [];
      if (a.can_change) {
        manage.push(h('button', {type: 'button', class: 'primary', text: 'Add to calendar', on: {click: function () { saveIcs(appt); }}}),
          h('button', {type: 'button', class: 'secondary', text: 'Choose a different time', on: {click: function () { openResched(); }}}),
          h('button', {type: 'button', class: 'secondary danger', text: 'Cancel appointment', on: {click: askCancel}}));
      } else if (cancelled || past) {
        manage.push(h('a', {class: 'primary', href: a.url, text: cancelled ? 'Book another time' : 'Book again'}));
      }
      manage.push(h('a', {class: 'secondary', href: a.url, text: 'View dentist profile'}));
      if (me) manage.push(h('a', {class: 'secondary', href: '/my/', text: 'My appointments'}));

      var linkBox = h('input', {id: 'apLink', readonly: true, value: link});
      var copy = h('button', {type: 'button', class: 'secondary', text: 'Copy', on: {click: function () {
        linkBox.select();
        (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { copy.textContent = 'Copied'; },
          function () { if (document.execCommand) document.execCommand('copy'); copy.textContent = 'Copied'; });
      }}});
      var aside = h('aside', {class: 'stack'}, [
        h('section', {class: 'panel'}, [h('h2', {text: cancelled || past ? 'Next steps' : 'Manage appointment'}), h('div', {class: 'stack'}, manage)]),
        a.can_change ? h('section', {class: 'panel soft'}, [h('h3', {text: 'Your private link'}),
          h('p', {class: 'muted'}, [h('label', {for: 'apLink', text: me ? 'This page is also under My appointments. Anyone with this link can change the visit.' : 'Save this link. You need it to change or cancel online.'})]),
          h('div', {class: 'copyrow'}, [linkBox, copy])]) : null,
        h('section', {class: 'panel soft'}, [h('h3', {text: 'Need help?'}),
          h('p', {class: 'muted', text: 'Contact the dental office about your visit, treatment or urgent concerns. For a medical emergency, call 911.'}),
          tel ? h('a', {class: 'link', href: 'tel:+1' + tel, text: 'Call ' + phoneText(a.phone)}) : null])]);

      clear(root);
      [crumb(welcome ? 'Appointment confirmation' : 'Appointment details'), top, note,
       h('div', {class: 'cols'}, [h('div', {class: 'stack'}, [detail, resched, review(a), ready]), aside])
      ].forEach(function (n) { if (n) root.appendChild(n); });
      if (note) note.focus();

      function prep(n, title, text) {
        return h('div', {class: 'prep'}, [h('span', {class: 'tag', text: n}), h('div', {class: 'fill'}, [h('h3', {text: title}), h('p', {class: 'muted', text: text})])]);
      }

      function askCancel() {
        var keep = h('button', {type: 'button', class: 'secondary', text: 'Keep appointment'});
        var yes = h('button', {type: 'button', class: 'primary', text: 'Cancel appointment'});
        var problem = h('div', {class: 'error', role: 'alert'});
        var dlg = h('dialog', {'aria-labelledby': 'cxH'}, [h('h2', {id: 'cxH', text: 'Cancel this appointment?'}),
          h('p', {text: whenText(a.starts_at, tz) + ' with ' + a.dentist + '. The office is told right away.'}), problem,
          h('div', {class: 'actions'}, [keep, yes])]);
        root.appendChild(dlg);
        function close() { if (dlg.close) dlg.close(); dlg.remove(); }
        keep.addEventListener('click', close);
        dlg.addEventListener('cancel', function () { dlg.remove(); });
        yes.addEventListener('click', function () {
          yes.disabled = keep.disabled = true;
          rpc('cancel_appointment', {p_token: token}).then(function (res) { close(); fresh = false; show(res, 'Your appointment is cancelled.'); })
            .catch(function (er) { yes.disabled = keep.disabled = false; problem.textContent = er.message; });
        });
        if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
        keep.focus();
      }

      // msg: an error to show first (after the picked time was taken by someone else).
      function openResched(msg) {
        var chosen = null, err = h('div', {class: 'error', role: 'alert', tabindex: '-1', text: msg || ''});
        var move = h('button', {type: 'button', class: 'primary', disabled: true, text: 'Pick a new time'});
        var keep = h('button', {type: 'button', class: 'secondary', text: 'Keep my current time', on: {click: function () { resched.hidden = true; }}});
        var times = h('div', {}, [h('p', {class: 'muted', text: 'Loading open times…'})]);
        var title = h('h2', {tabindex: '-1', text: 'Choose a different time'});
        clear(resched);
        [title, err, times, h('div', {class: 'actions'}, [keep, move])].forEach(function (n) { resched.appendChild(n); });
        resched.hidden = false;
        (msg ? err : title).focus();
        rpc('booking_slots', {p_npi: a.npi}).then(function (d) {
          if (!d || !d.enabled || !d.slots.length) {
            clear(times).appendChild(h('p', {text: 'Online changes are not available right now. Please call the office' + (tel ? ' at ' + phoneText(a.phone) : '') + '.'}));
            return;
          }
          slotGrid(times, d, function (iso) {
            chosen = iso;
            err.textContent = '';
            move.disabled = !iso;
            move.textContent = iso ? 'Move to ' + shortWhen(iso, d.timezone) : 'Pick a new time';
          });
        }).catch(function (er) { clear(times).appendChild(h('p', {class: 'error', text: er.message})); });
        move.addEventListener('click', function () {
          if (!chosen) return;
          move.disabled = true;
          rpc('reschedule_appointment', {p_token: token, p_new_start: chosen})
            .then(function (res) { fresh = false; show(res, 'Your appointment is moved to ' + whenText(res.starts_at, res.timezone) + '.'); })
            .catch(function (er) {
              if (er.hint === 'slot_unavailable') return openResched(er.message);
              err.textContent = er.message;
              err.focus();
              move.disabled = false;
            });
        });
      }
    }

    // After the visit: the patient's review, or a form to write one (null before the visit).
    function review(a) {
      if (a.review) {
        var r = a.review;
        return h('section', {class: 'panel', id: 'review'}, [h('h2', {text: 'Your review'}),
          h('div', {class: 'stars read', role: 'img', 'aria-label': r.rating + ' out of 5 stars', text: starText(r.rating)}),
          r.comment ? h('p', {class: 'prewrap', text: r.comment}) : null,
          r.hidden ? h('p', {class: 'muted', text: 'This review is not shown on the profile.'})
                   : h('p', {class: 'muted'}, ['It shows on ', h('a', {class: 'link', href: a.url + '#reviews', text: 'the dentist’s profile'}), ' with your first name and last initial.']),
          r.reply ? h('div', {class: 'reply'}, [h('strong', {text: 'Reply from the office'}), h('p', {class: 'prewrap', text: r.reply})]) : null]);
      }
      if (!a.can_review) return null;
      var rating = 0, btns = [], WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
      var word = h('span', {class: 'muted', 'aria-live': 'polite'});
      var stars = h('div', {class: 'stars', role: 'radiogroup', 'aria-label': 'Overall rating'});
      function paint() {
        btns.forEach(function (b, j) { b.className = j < rating ? 'lit' : ''; b.setAttribute('aria-checked', String(j + 1 === rating)); });
        word.textContent = WORDS[rating];
      }
      for (var i = 1; i <= 5; i++) (function (n) {
        var b = h('button', {type: 'button', role: 'radio', 'aria-checked': 'false', 'aria-label': n + (n === 1 ? ' star' : ' stars') + ', ' + WORDS[n], text: '★',
          on: {click: function () { rating = n; paint(); }}});
        btns.push(b);
        stars.appendChild(b);
      })(i);
      var count = h('span', {class: 'file-note', text: '0 / 1000'});
      var comment = h('textarea', {id: 'rv-comment', maxlength: '1000', placeholder: 'What went well? What could have been better?',
        on: {input: function () { count.textContent = comment.value.length + ' / 1000'; }}});
      var err = h('div', {class: 'error', role: 'alert', tabindex: '-1'});
      var send = h('button', {class: 'primary', type: 'submit', text: 'Post review'});
      var form = h('form', {novalidate: true}, [
        h('h2', {text: 'How was your visit?'}), h('div', {class: 'row'}, [stars, word]),
        h('hr'),
        h('div', {class: 'field'}, [h('label', {for: 'rv-comment'}, [optional('Tell us about your experience')]), comment, count]),
        h('p', {class: 'muted', text: 'Please do not include private health information or other people’s names. Your review shows on the dentist’s profile with your first name and last initial.'}),
        err, h('div', {class: 'actions'}, [h('span'), send])]);
      var box = h('section', {class: 'panel', id: 'review'}, [h('span', {class: 'ey', text: 'Share your dental experience'}), form]);
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!rating) { err.textContent = 'Please choose from 1 to 5 stars.'; return err.focus(); }
        send.disabled = true;
        send.textContent = 'Posting…';
        rpc('submit_review', {p_token: token, p_rating: rating, p_comment: comment.value.trim()}).then(function (res) {
          var card = review(res);
          box.replaceWith(card);
          card.insertBefore(h('p', {class: 'notice success okmsg', role: 'status', tabindex: '-1', text: 'Thank you for your feedback.'}), card.firstChild).focus();
        }).catch(function (er) { send.disabled = false; send.textContent = 'Post review'; err.textContent = er.message; err.focus(); });
      });
      return box;
    }
  }

  var sec = document.getElementById('book');
  if (sec && C.url) bookBox(sec);
  var bp = document.getElementById('bookpage');
  if (bp && C.url) bookPage(bp);
  var appt = document.getElementById('appt');
  if (appt && C.url) {
    apptPage(appt);
    window.addEventListener('hashchange', function () { apptPage(appt); });
  }
})();
