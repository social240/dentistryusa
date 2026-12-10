// DentistryUSA search results (/patient/search/). Everything shown is real:
//   * the dentists come from /search.json (the directory build.py makes)
//   * address and phone for the ones on screen come from the database's public
//     dentists table
//   * "books online" and the 14 days of open times come from the database
//     (online_listings, booking_slots); other dentists show their phone number
//   * a logged-in patient can save dentists (save_dentist)
// The page reads ?care= (a treatment or specialty), ?location= (a city or ZIP
// code), ?q= (free text: a name, city, ZIP code or specialty; the header search
// box and old /?q= links use it), ?spec= (an exact specialty) and ?online=1.
// Treatments are matched to the specialties that usually offer them, and the
// page says so; it does not claim a dentist offers a treatment.
(function () {
  var C = window.DUSA || {}, app = document.getElementById('searchApp');
  if (!app) return;
  var $ = function (id) { return document.getElementById(id); };
  var PAGE = 10, DAYS = 14;
  var data = null, specs = [], online = {}, saved = null, sb = null, details = {}, slots = {};
  var P = new URLSearchParams(location.search);
  var S = {care: (P.get('care') || '').trim(), loc: (P.get('location') || '').trim(), q: (P.get('q') || '').trim(),
           spec: (P.get('spec') || '').trim(), online: P.get('online') === '1', sort: 'recommended', shown: PAGE, start: 0};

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
  function ico(name) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    s.setAttribute('class', 'ico'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + name); s.appendChild(u);
    return s;
  }
  var toastTimer;
  function toast(t) { var el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.hidden = true; }, 3600); }
  function api(path, opts) {
    opts = opts || {};
    opts.headers = Object.assign({apikey: C.key, 'Content-Type': 'application/json'}, opts.headers || {});
    return fetch(C.url + path, opts).then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
  }
  function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
  // Same text rules for what is typed and the data: lower case, letters and digits
  // only, and one spelling of saint/fort/mount (the data has both).
  function norm(s) {
    return (' ' + s.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ')
      .replace(/ saint /g, ' st ').replace(/ fort /g, ' ft ').replace(/ mount /g, ' mt ')
      .replace(/\s+/g, ' ').trim();
  }

  // ------------------------------------------------- what the search means
  // A treatment -> the specialties that usually offer it. First match wins, so
  // "deep cleaning" (gums) comes before "cleaning".
  var GENERAL = ['General Practice', 'Dentist'];
  var CARE = [
    [/periodont|gum|deep clean|scaling/, ['Periodontics']],
    [/root canal|endodont/, ['Endodontics']],
    [/brace|aligner|invisalign|retainer|orthodont/, ['Orthodontics']],
    [/pediatric|paediatric|child|kid|first dental visit/, ['Pediatric Dentistry']],
    [/extract|wisdom|oral surg|maxillofacial surg/, ['Oral and Maxillofacial Surgery']],
    [/implant/, ['Prosthodontics', 'Oral and Maxillofacial Surgery', 'Periodontics']],
    [/denture|bridge|full.?mouth|prosthodont/, ['Prosthodontics'].concat(GENERAL)],
    [/tmj|jaw pain|orofacial/, ['Orofacial Pain'].concat(GENERAL)],
    [/sedation|anesthes/, ['Dentist Anesthesiologist'].concat(GENERAL)],
    [/clean|exam|check.?up|consult|x.?ray|fluoride|sealant|screening|filling|cavit|crown|whiten|veneer|bonding|cosmetic|smile|emergency|toothache|tooth ache|dental pain|broken|chipped|abscess|general|family|all care/, GENERAL]
  ];
  var STOP = {dentist: 1, dentists: 1, dental: 1, dentistry: 1, dr: 1, doctor: 1, doctors: 1, near: 1, me: 1, in: 1,
              at: 1, fl: 1, florida: 1, the: 1, a: 1, an: 1, for: 1, of: 1, best: 1, top: 1, office: 1, clinic: 1};
  function words(raw) {
    var w = norm(raw).split(' ').filter(Boolean), keep = w.filter(function (x) { return !STOP[x]; });
    return keep.length || !w.length ? keep : [];
  }
  // {specs: [...]} when the text is a specialty or a known treatment; {words: [...]} otherwise.
  function careOf(text) {
    var t = norm(text);
    if (!t) return null;
    var exact = specs.filter(function (s) { return norm(s) === t; });
    if (exact.length) return {specs: exact, exact: true};
    for (var i = 0; i < CARE.length; i++) {
      if (CARE[i][0].test(t)) return {specs: CARE[i][1].filter(function (s) { return specs.indexOf(s) > -1; }), exact: false};
    }
    return {words: words(text)};
  }
  function wordTest(w) {
    if (/^\d{5}$/.test(w)) return function (d) { return d.zip === w; };
    if (/^\d{10}$/.test(w)) return function (d) { return d.npi === w; };
    return function (d) { return d.hay.indexOf(w) > -1; };
  }
  function matches() {
    var tests = [], notes = [];
    var care = S.spec ? {specs: [S.spec], exact: true} : careOf(S.care);
    if (care && care.specs) {
      tests.push(function (d) { return care.specs.indexOf(d.spec) > -1; });
      if (!care.exact) notes.push('“' + S.care + '” is usually done by ' + list(care.specs) + ' dentists, so those are shown. Ask the office to be sure they offer it.');
    } else if (care) care.words.forEach(function (w) { tests.push(wordTest(w)); });
    words(S.q).forEach(function (w) { tests.push(wordTest(w)); });
    var loc = norm(S.loc.replace(/,?\s*(fl|florida)\.?\s*$/i, ''));
    if (/^\d{5}$/.test(loc)) tests.push(function (d) { return d.zip === loc; });
    else if (loc) {
      var same = data.some(function (d) { return d.ncity === loc; });
      tests.push(same ? function (d) { return d.ncity === loc; } : function (d) { return d.ncity.indexOf(loc) > -1; });
    }
    if (S.online) tests.push(function (d) { return !!online[d.npi]; });
    var out = data.filter(function (d) { for (var i = 0; i < tests.length; i++) if (!tests[i](d)) return false; return true; });
    if (S.sort === 'recommended') {
      out = out.filter(function (d) { return online[d.npi]; }).sort(function (a, b) {
        return String(online[a.npi].next || '9').localeCompare(String(online[b.npi].next || '9'));
      }).concat(out.filter(function (d) { return !online[d.npi]; }));
    }
    return {list: out, notes: notes};
  }
  function list(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }

  // ------------------------------------------------------------- the dates
  function dayKey(date, tz) {   // YYYY-MM-DD of a moment, in the practice's time zone
    return new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'}).format(date);
  }
  function windowDays() {
    var out = [], d = new Date();
    d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + S.start);
    for (var i = 0; i < DAYS; i++) { out.push(new Date(d)); d.setDate(d.getDate() + 1); }
    return out;
  }
  function localKey(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function md(d) { return d.toLocaleDateString('en-US', {month: 'short', day: 'numeric'}); }

  // ------------------------------------------------------------- one result
  function isPO(a) { return /^\s*(P\.?\s*O\.?\s*BOX|POST OFFICE BOX)\b/i.test(a || ''); }
  function phoneText(p) { var x = String(p || '').replace(/\D/g, ''); return x.length === 10 ? '(' + x.slice(0, 3) + ') ' + x.slice(3, 6) + '-' + x.slice(6) : p; }
  function saveBtn(d) {
    var on = !!(saved && saved[d.npi]);
    var b = h('button', {class: 'savebtn' + (on ? ' saved' : ''), type: 'button', 'aria-pressed': String(on)}, [ico('heart'), on ? ' Saved' : ' Save']);
    b.addEventListener('click', function () {
      if (!sb || !saved) { location.href = '/login/'; return; }
      b.disabled = true;
      sb.rpc('save_dentist', {p_npi: d.npi, p_saved: !on}).then(function (r) {
        if (r.error) throw new Error(r.error.message);
        if (on) delete saved[d.npi]; else saved[d.npi] = true;
        toast(on ? 'Removed from your saved dentists.' : 'Saved. You will find this dentist on your home page.');
        b.replaceWith(saveBtn(d));
      }).catch(function (e) { b.disabled = false; toast(e.message); });
    });
    return b;
  }
  function calendar(d) {
    var box = h('div', {class: 'cal'});
    var o = online[d.npi];
    if (!o) {
      var det = details[d.npi], tel = det && String(det.phone || '').replace(/\D/g, '');
      box.className = 'cal nocal';
      box.appendChild(h('p', {text: 'This office does not take bookings on DentistryUSA yet.'}));
      if (tel) box.appendChild(h('a', {class: 'outline', href: 'tel:+1' + tel}, [ico('phone'), ' Call ' + phoneText(det.phone)]));
      return box;
    }
    var sl = slots[d.npi];
    if (!sl) {
      box.appendChild(h('div', {class: 'calhead'}, [h('span', {text: 'Appointment availability'}), h('b', {text: 'Loading…'})]));
      return box;
    }
    var by = {};
    (sl.slots || []).forEach(function (iso) { var k = dayKey(new Date(iso), sl.timezone); by[k] = (by[k] || 0) + 1; });
    var today = localKey(new Date()), first = (sl.slots || [])[0];
    var label = !first ? 'No open times right now' : dayKey(new Date(first), sl.timezone) === today ? 'Available today'
      : 'Next: ' + new Intl.DateTimeFormat('en-US', {timeZone: sl.timezone, weekday: 'short', month: 'short', day: 'numeric'}).format(new Date(first));
    box.appendChild(h('div', {class: 'calhead'}, [h('span', {text: 'Appointment availability'}), h('b', {text: label})]));
    box.appendChild(h('div', {class: 'days'}, windowDays().map(function (day) {
      var n = by[localKey(day)] || 0;
      var inner = [h('span', {class: 'weekday', text: day.toLocaleDateString('en-US', {weekday: 'short'})}), h('span', {class: 'date', text: md(day)}),
                   h('span', {class: 'slots'}, [n ? String(n) : 'No', h('small', {text: n === 1 ? 'appt' : 'appts'})])];
      var name = day.toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric'}) + ': ' + n + ' open time' + (n === 1 ? '' : 's');
      return n ? h('a', {class: 'day available', href: d.url + '#book', 'aria-label': name + '. Book with ' + d.name}, inner)
               : h('span', {class: 'day off', 'aria-label': name}, inner);
    })));
    box.appendChild(h('div', {class: 'calfoot'}, [h('span', {class: 'legendtext', text: 'Pick a date to choose a time on the dentist’s page'}),
      h('a', {class: 'linkbtn', href: d.url + '#book', text: 'All open times ›'})]));
    return box;
  }
  function card(d) {
    var det = details[d.npi], facts = [];
    var place = d.city + ', FL ' + d.zip;
    var street = det && det.address && !isPO(det.address) ? det.address : '';
    facts.push(h('div', {}, [ico('pin'), h('span', {text: street && street.toLowerCase().indexOf(d.city.toLowerCase()) < 0 ? street + ', ' + place : street || place})]));
    if (det && det.phone) facts.push(h('div', {}, [ico('phone'), h('a', {href: 'tel:+1' + String(det.phone).replace(/\D/g, ''), text: phoneText(det.phone)})]));
    if (online[d.npi]) facts.push(h('div', {class: 'network'}, [h('span', {text: 'Books online on DentistryUSA'})]));
    return h('article', {class: 'card', id: 'dentist-' + d.npi}, [
      h('div', {class: 'card-info'}, [
        h('div', {class: 'docrow'}, [h('span', {class: 'avatar initials', 'aria-hidden': 'true', text: d.ini}),
          h('div', {}, [h('a', {class: 'docname', href: d.url, text: d.name + (d.cred ? ', ' + d.cred : '')}), h('div', {class: 'specialty', text: d.spec})])]),
        h('div', {class: 'facts'}, facts),
        h('div', {class: 'docactions'}, [saveBtn(d), h('a', {class: 'linkbtn', href: d.url, text: 'View profile'})])
      ]),
      calendar(d)
    ]);
  }

  // ---------------------------------------------------------------- drawing
  var current = [];
  function draw() {
    var m = matches(), total = m.list.length;
    current = m.list.slice(0, S.shown);
    $('count').textContent = total.toLocaleString('en-US') + (total === 1 ? ' dentist' : ' dentists') + (S.online ? ' with online booking' : '');
    var bits = [];
    if (S.spec) bits.push(S.spec); else if (S.care) bits.push(S.care);
    if (S.q) bits.push('“' + S.q + '”');
    bits.push(S.loc || 'All of Florida');
    $('matchText').textContent = bits.join(' · ');
    var days = windowDays();
    $('rangeLabel').textContent = (S.start === 0 ? 'Today · ' : '') + md(days[0]) + ' – ' + md(days[DAYS - 1]);
    $('prevDates').disabled = S.start === 0;
    $('onlineOnly').setAttribute('aria-pressed', String(S.online));
    $('onlineOnly').classList.toggle('on', S.online);
    Array.prototype.forEach.call($('reasonRail').children, function (b) {
      var on = (b.getAttribute('data-spec') || '') === S.spec && (S.spec || !S.care);
      b.classList.toggle('active', !!on); b.setAttribute('aria-pressed', String(!!on));
    });
    var cards = $('cards');
    cards.textContent = '';
    m.notes.forEach(function (n) { cards.appendChild(h('p', {class: 'carenote', text: n})); });
    if (!total) {
      cards.appendChild(h('div', {class: 'empty'}, [h('h2', {text: 'No dentists match that search'}),
        h('p', {text: 'Try a city, a ZIP code, a specialty or a last name. DentistryUSA lists Florida dentists only for now.'}),
        h('button', {class: 'primary', type: 'button', text: 'Clear search', on: {click: reset}})]));
    }
    current.forEach(function (d) { cards.appendChild(card(d)); });
    var end = $('end');
    end.hidden = !total;
    end.textContent = '';
    if (total > current.length) {
      end.appendChild(h('button', {class: 'primary', type: 'button', text: 'Show more dentists', on: {click: function () { S.shown += PAGE; draw(); }}}));
      end.appendChild(h('p', {text: 'Showing ' + current.length + ' of ' + total.toLocaleString('en-US') + '.'}));
    } else if (total) end.appendChild(h('p', {text: 'That is every match. Listings come from the public NPI registry.'}));
    fill();
  }
  // Fetch what the cards on screen still need: address and phone, then open times.
  function fill() {
    var need = current.filter(function (d) { return details[d.npi] === undefined; }).map(function (d) { return d.npi; });
    if (need.length) {
      need.forEach(function (n) { details[n] = null; });
      api('/rest/v1/dentists?select=npi,address,phone&npi=in.(' + need.join(',') + ')')
        .then(function (rows) { rows.forEach(function (r) { details[r.npi] = r; }); redrawCards(need); })
        .catch(function () { /* the card still has name, specialty and city */ });
    }
    current.filter(function (d) { return online[d.npi] && slots[d.npi] === undefined; }).forEach(function (d) {
      slots[d.npi] = null;
      api('/rest/v1/rpc/booking_slots', {method: 'POST', body: JSON.stringify({p_npi: d.npi})})
        .then(function (x) { slots[d.npi] = x || {slots: []}; redrawCards([d.npi]); })
        .catch(function () { slots[d.npi] = {slots: []}; redrawCards([d.npi]); });
    });
  }
  function redrawCards(npis) {
    npis.forEach(function (n) {
      var old = $('dentist-' + n), d = current.filter(function (x) { return x.npi === n; })[0];
      if (old && d) old.replaceWith(card(d));
    });
  }
  function setUrl() {
    var q = new URLSearchParams();
    if (S.care) q.set('care', S.care);
    if (S.loc) q.set('location', S.loc);
    if (S.q) q.set('q', S.q);
    if (S.spec) q.set('spec', S.spec);
    if (S.online) q.set('online', '1');
    var s = q.toString();
    history.replaceState(null, '', location.pathname + (s ? '?' + s : ''));
  }
  function again() { S.shown = PAGE; setUrl(); draw(); }
  function reset() {
    S.care = S.loc = S.q = S.spec = ''; S.online = false; S.start = 0;
    $('care').value = ''; $('location').value = '';
    again();
  }

  // ------------------------------------------------------------------ start
  $('care').value = S.spec || S.care || S.q;
  $('location').value = S.loc;
  if (S.q && !S.care && !S.spec) { S.care = S.q; S.q = ''; }
  $('searchForm').addEventListener('submit', function (e) {
    e.preventDefault();
    S.care = $('care').value.trim(); S.loc = $('location').value.trim(); S.q = ''; S.spec = '';
    again();
  });
  $('onlineOnly').addEventListener('click', function () { S.online = !S.online; again(); });
  $('reset').addEventListener('click', reset);
  $('sort').addEventListener('change', function (e) { S.sort = e.target.value; S.shown = PAGE; draw(); });
  $('prevDates').addEventListener('click', function () { S.start = Math.max(0, S.start - DAYS); draw(); });
  $('nextDates').addEventListener('click', function () { S.start += DAYS; draw(); });
  $('todayDates').addEventListener('click', function () { S.start = 0; draw(); });
  var rail = $('reasonRail');
  $('reasonPrev').addEventListener('click', function () { rail.scrollBy({left: -rail.clientWidth * .8, behavior: 'smooth'}); });
  $('reasonNext').addEventListener('click', function () { rail.scrollBy({left: rail.clientWidth * .8, behavior: 'smooth'}); });

  var getOnline = api('/rest/v1/rpc/online_listings', {method: 'POST', body: '{}'})
    .then(function (list) { (list || []).forEach(function (x) { online[x.npi] = x; }); })
    .catch(function () { /* the list works without it */ });
  // A logged-in patient's saved dentists (anyone else can still search).
  var getSaved = Promise.resolve();
  try {
    var signedIn = false;
    for (var i = 0; i < localStorage.length; i++) if (/^sb-.+-auth-token$/.test(localStorage.key(i))) signedIn = true;
    if (signedIn && window.supabase && localStorage.getItem('dusa-acct') === 'patient') {
      sb = window.supabase.createClient(C.url, C.key, {auth: {persistSession: true, detectSessionInUrl: false}});
      getSaved = sb.rpc('my_patient').then(function (r) {
        if (r.error || !r.data) return;
        saved = {};
        (r.data.saved || []).forEach(function (x) { saved[x.npi] = true; });
      }).catch(function () { /* search still works */ });
    }
  } catch (e) { /* storage blocked: search still works */ }

  fetch('/search.json').then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then(function (j) {
    specs = j.specs;
    data = j.rows.map(function (r) {
      var city = j.cities[r[3]], spec = j.specs[r[4]], parts = r[1].split(' ');
      return {npi: r[0], name: 'Dr. ' + r[1], cred: r[2], city: city, spec: spec, zip: r[5], url: '/dentist/' + r[0] + '-' + slug(r[1]) + '/',
              ini: ((parts[0] || '').charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase() || 'D',
              ncity: norm(city), hay: norm(r[1] + ' ' + city + ' ' + spec)};
    });
    [''].concat(specs).forEach(function (s) {
      rail.appendChild(h('button', {class: 'reason', type: 'button', 'data-spec': s, 'aria-pressed': 'false', text: s || 'All dentists',
        on: {click: function () { S.spec = s; S.care = ''; S.q = ''; $('care').value = s; again(); }}}));
    });
    return Promise.all([getOnline, getSaved]);
  }).then(draw).catch(function () {
    $('matchText').textContent = '';
    $('cards').appendChild(h('div', {class: 'empty'}, [h('h2', {text: 'The directory did not load'}),
      h('p', {}, ['Check your connection and try again, or ', h('a', {href: '/fl/', text: 'browse Florida dentists by city'}), '.'])]));
  });
})();
