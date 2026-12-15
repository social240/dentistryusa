// The patient's home (/patient/), where a patient lands after logging in.
// Everything on it is the patient's own, from my_patient() in the database
// (supabase/migrations/004_accounts.sql): their next visit, their appointment
// history, the insurance and details on their account, and the dentists they
// saved. "Dentists you can book online" is the real list (online_listings).
// Booking, moving and cancelling happen on /my/ and /appointment/#<token>.
(function () {
  var C = window.DUSA || {}, root = document.getElementById('phome'), wait = document.getElementById('phomeWait');
  if (!root || !window.supabase) return;
  var sb = window.supabase.createClient(C.url, C.key, {auth: {persistSession: true, detectSessionInUrl: true}});
  var $ = function (id) { return document.getElementById(id); };
  var D = null;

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
  var ICONS = {
    left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>',
    user: '<circle cx="12" cy="8" r="3.5"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h3m3 0h3"/>',
    heart: '<path d="M20 5c-3-3-7-1-8 1-1-2-5-4-8-1-5 5 2 12 8 16 6-4 13-11 8-16Z"/>',
    shield: '<path d="M12 2 3 6v6c0 5 5 9 9 10 4-1 9-5 9-10V6L12 2Z"/><path d="m8 12 3 3 5-6"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    message: '<path d="M21 4H3v14h5l4 4v-4h9Z"/><path d="M7 9h10M7 13h7"/>'
  };
  // The icon shapes above are fixed text from this file, never from the page or the database.
  function icon(name, small) {
    var t = document.createElement('template');
    t.innerHTML = '<svg class="p-icon' + (small ? ' small' : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS.right) + '</svg>';
    return t.content.firstChild;
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-icon]'), function (e) { e.appendChild(icon(e.getAttribute('data-icon'))); });

  var toastTimer;
  function toast(t) { var el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.hidden = true; }, 3600); }
  function rpc(fn, args) { return sb.rpc(fn, args).then(function (r) { if (r.error) throw new Error(r.error.message); return r.data; }); }
  function when(a, long) {
    var o = {timeZone: a.timezone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'};
    if (long) o.year = 'numeric';
    return new Intl.DateTimeFormat('en-US', o).format(new Date(a.starts_at)).replace(/, (\d{1,2}:)/, ' · $1');
  }
  function initials(name) {
    var p = String(name || '').replace(/^Dr\.?\s+/i, '').split(',')[0].trim().split(/\s+/);
    return ((p[0] || '').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase() || 'D';
  }
  function phone(p) { var x = String(p || '').replace(/\D/g, ''); return x.length === 10 ? '(' + x.slice(0, 3) + ') ' + x.slice(3, 6) + '-' + x.slice(6) : p; }

  // ------------------------------------------------------------ the pieces
  function upcoming(now) {
    return D.appointments.filter(function (a) { return a.status === 'booked' && new Date(a.starts_at) > now; })
      .sort(function (a, b) { return new Date(a.starts_at) - new Date(b.starts_at); });
  }
  function statusOf(a, now) {
    if (a.status === 'cancelled') return ['Cancelled', 'cancel'];
    if (a.attendance === 'no_show' || a.status === 'no_show') return ['Missed', 'cancel'];
    return new Date(a.starts_at) > now ? ['Upcoming', ''] : ['Completed', ''];
  }
  function nextCard(now) {
    var box = $('upcomingCard'), next = upcoming(now)[0];
    var photo = h('div', {class: 'p-appt-portrait'}, [h('img', {src: '/img/hero-patient.webp', alt: ''})]);
    box.textContent = '';
    if (!next) {
      box.appendChild(h('div', {}, [h('span', {class: 'p-tag', text: 'Your next visit'}), h('h2', {text: 'Ready for your next smile check?'}),
        h('p', {text: 'You have no upcoming appointments. Find dental care that fits your schedule.'}),
        h('div', {class: 'p-actions', style: 'margin-top:16px'}, [h('a', {class: 'p-primary', href: '/patient/search/', text: 'Find a dentist'}),
          h('a', {class: 'p-secondary', href: '/patient/search/?online=1', text: 'See who books online'})])]));
    } else {
      var who = next.booked_for === 'other' ? ' · for ' + [next.first_name, next.last_name].filter(Boolean).join(' ') : '';
      box.appendChild(h('div', {}, [h('span', {class: 'p-tag', text: 'Upcoming appointment'}), h('h2', {text: next.reason || 'Dental visit'}),
        h('p', {text: next.dentist + (next.city ? ' · ' + next.city + ', FL' : '') + who}),
        h('div', {class: 'p-date'}, [icon('calendar'), ' ' + when(next, true)]),
        h('div', {class: 'p-actions'}, [h('a', {class: 'p-primary', href: '/appointment/#' + next.token, text: 'View appointment'}),
          next.can_change ? h('a', {class: 'p-secondary', href: '/appointment/#' + next.token, text: 'Reschedule'}) : null])]));
    }
    box.appendChild(photo);
  }
  function history(now) {
    var box = $('historyList'), items = D.appointments.slice().sort(function (a, b) { return new Date(b.starts_at) - new Date(a.starts_at); });
    var up = upcoming(now).reverse();     // soonest last, so it sits just above the past ones
    items = up.concat(items.filter(function (a) { return up.indexOf(a) < 0; })).slice(0, 6);
    box.textContent = '';
    if (!items.length) { box.appendChild(h('div', {class: 'p-empty', text: 'No appointments yet. Visits you book while logged in, or booked earlier with this email address, appear here.'})); return; }
    items.forEach(function (a) {
      var st = statusOf(a, now);
      box.appendChild(h('div', {class: 'p-hist-row'}, [h('span', {class: 'p-mini-icon'}, [icon('calendar')]),
        h('div', {}, [h('b', {text: a.reason || 'Dental visit'}), h('small', {text: a.dentist + ' · ' + when(a, true)})]),
        h('span', {class: 'p-status ' + st[1], text: st[0]}),
        h('a', {class: 'p-arrow-btn', href: '/appointment/#' + a.token, 'aria-label': 'View ' + (a.reason || 'appointment')}, [icon('right', true)])]));
    });
    if (D.appointments.length > items.length) box.appendChild(h('p', {class: 'p-sample', style: 'margin:12px 0 0'}, [h('a', {class: 'p-link', href: '/my/', text: 'See all ' + D.appointments.length + ' on my calendar'})]));
  }
  // One dentist card. d: {npi, dentist, specialty, city, phone, url, books_online, next?, timezone?}
  function dentistCard(d, isSaved) {
    var fav = h('button', {class: 'p-fav', type: 'button', 'aria-pressed': String(isSaved), 'aria-label': (isSaved ? 'Remove ' : 'Save ') + d.dentist, text: isSaved ? '♥' : '♡'});
    fav.addEventListener('click', function () {
      fav.disabled = true;
      rpc('save_dentist', {p_npi: d.npi, p_saved: !isSaved}).then(function () { return rpc('my_patient'); }).then(function (x) {
        D = x; lists(); toast(isSaved ? 'Dentist removed from your saved list.' : 'Dentist saved.');
      }).catch(function (e) { fav.disabled = false; toast(e.message); });
    });
    var avail = d.next ? 'Next available ' + new Intl.DateTimeFormat('en-US', {timeZone: d.timezone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}).format(new Date(d.next))
      : d.books_online ? 'Books online' : d.phone ? 'Call ' + phone(d.phone) : '';
    return h('article', {class: 'p-dentist'}, [
      h('div', {class: 'p-dentist-top'}, [h('span'), fav]),
      h('div', {class: 'p-doc'}, [h('span', {class: 'p-ini', 'aria-hidden': 'true', text: initials(d.dentist)}),
        h('div', {}, [h('h3', {}, [h('a', {href: d.url, text: d.dentist})]), h('p', {text: d.specialty})])]),
      h('p', {text: d.city + ', FL'}),
      h('div', {class: 'p-available', text: avail}),
      d.books_online ? h('a', {class: 'p-primary', href: d.url + '#book', text: 'Book online'}) : h('a', {class: 'p-secondary', href: d.url, text: 'View profile'})
    ]);
  }
  var ONLINE = [];
  function lists() {
    var savedNpis = {};
    D.saved.forEach(function (s) { savedNpis[s.npi] = true; });
    var sr = $('savedRail');
    sr.textContent = '';
    if (!D.saved.length) sr.appendChild(h('div', {class: 'p-empty'}, ['Your list is empty. Tap the heart on a dentist, here or in ', h('a', {class: 'p-link', href: '/patient/search/', text: 'search results'}), ', to save them.']));
    D.saved.forEach(function (s) { sr.appendChild(dentistCard(s, true)); });
    var dr = $('dentistRail');
    dr.textContent = '';
    ONLINE.forEach(function (d) { dr.appendChild(dentistCard(d, !!savedNpis[d.npi])); });
    $('recommended').hidden = !ONLINE.length;
    requestAnimationFrame(arrows);
  }
  function loadOnline() {
    rpc('online_listings').then(function (list) {
      list = (list || []).slice(0, 12);
      if (!list.length) return;
      return sb.from('dentists').select('npi,name,credential,specialty,city,phone,url').in('npi', list.map(function (x) { return x.npi; })).then(function (r) {
        if (r.error) return;
        var by = {};
        r.data.forEach(function (d) { by[d.npi] = d; });
        ONLINE = list.filter(function (x) { return by[x.npi]; }).map(function (x) {
          var d = by[x.npi];
          return {npi: d.npi, dentist: d.name + (d.credential ? ', ' + d.credential : ''), specialty: d.specialty, city: d.city, phone: d.phone, url: d.url,
                  books_online: true, next: x.next, timezone: x.timezone};
        });
        lists();
      });
    }).catch(function () { /* the section stays hidden */ });
  }

  function render() {
    var p = D.profile || {}, now = new Date(D.now || Date.now());
    var first = (p.first_name || '').trim();
    $('welcomeName').textContent = first ? ', ' + first : '';
    try { localStorage.setItem('dusa-acct', 'patient'); localStorage.setItem('dusa-name', first || D.email.split('@')[0]); } catch (e) { /* header keeps the plain menu */ }
    document.dispatchEvent(new Event('dusa-account'));
    $('insuranceSummary').textContent = p.insurance ? p.insurance : 'Not added yet. Add your plan so it is ready when you book.';
    var det = [[p.first_name, p.last_name].filter(Boolean).join(' '), phone(p.phone), D.email].filter(Boolean);
    $('detailsSummary').textContent = first ? det.join(' · ') : 'Add your name and phone once and booking forms fill in for you.';
    nextCard(now); history(now); lists();
    wait.hidden = true; root.hidden = false;
    if (location.hash) { var t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
  }

  // -------------------------------------------------------- rails and tabs
  function arrows() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-rail]'), function (b) {
      var rail = $(b.getAttribute('data-rail'));
      if (!rail) return;
      b.disabled = +b.getAttribute('data-dir') < 0 ? rail.scrollLeft <= 2 : rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 2;
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-rail]'), function (b) {
    var rail = $(b.getAttribute('data-rail'));
    b.addEventListener('click', function () { rail.scrollBy({left: +b.getAttribute('data-dir') * rail.clientWidth * .8, behavior: 'smooth'}); });
    rail.addEventListener('scroll', arrows, {passive: true});
  });
  window.addEventListener('resize', arrows);
  ['location', 'specialty'].forEach(function (name, i, all) {
    $('tab-' + name).addEventListener('click', function () {
      all.forEach(function (n) { $('tab-' + n).setAttribute('aria-selected', String(n === name)); $('dir-' + n).hidden = n !== name; });
    });
  });

  // ---------------------------------------------------------------- loading
  sb.auth.getSession().then(function (s) {
    if (!s.data.session) return location.replace('/login/');
    rpc('my_patient').then(function (d) { D = d; render(); loadOnline(); }).catch(function (e) {
      // Not a patient account (a dentist, or no kind chosen yet): /login/ sorts it out.
      if (/patient account/i.test(e.message)) return location.replace('/login/');
      wait.textContent = '';
      wait.appendChild(h('p', {role: 'alert', text: e.message}));
      wait.appendChild(h('p', {}, [h('a', {class: 'p-link', href: '/login/', text: 'Log in again'})]));
    });
  });
})();
