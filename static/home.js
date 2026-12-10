// The home page: the arrows on the rows that scroll sideways, "Show all
// solutions", and "Dentists you can book online", which is filled from the
// database (online_listings, then the public dentists table) and stays hidden
// when no practice takes online bookings. Old /?q=... links go to the results page.
(function () {
  var q = new URLSearchParams(location.search).get('q');
  if (q) { location.replace('/patient/search/?q=' + encodeURIComponent(q)); return; }
  var C = window.DUSA || {};
  function h(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'text') n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-scroll]'), function (b) {
    var p = b.getAttribute('data-scroll').split(','), rail = document.getElementById(p[0]);
    if (rail) b.addEventListener('click', function () { rail.scrollBy({left: +p[1], behavior: 'smooth'}); });
  });
  var more = document.getElementById('toggleAI'), extra = document.getElementById('aiExtra');
  if (more && extra) more.addEventListener('click', function () {
    var open = extra.classList.toggle('open');
    more.textContent = open ? 'Show fewer solutions' : 'Show all solutions';
    more.setAttribute('aria-expanded', String(open));
  });

  var sec = document.getElementById('featured'), rail = document.getElementById('featured-rail');
  if (!sec || !rail || !C.url) return;
  function api(path, opts) {
    opts = opts || {};
    opts.headers = {apikey: C.key, 'Content-Type': 'application/json'};
    return fetch(C.url + path, opts).then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
  }
  function initials(name) {
    var p = name.replace(/^Dr\.?\s+/i, '').trim().split(/\s+/);
    return ((p[0] || '').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase() || 'D';
  }
  api('/rest/v1/rpc/online_listings', {method: 'POST', body: '{}'}).then(function (list) {
    list = (list || []).slice(0, 12);
    if (!list.length) return;
    return api('/rest/v1/dentists?select=npi,name,credential,specialty,city,url&npi=in.(' + list.map(function (x) { return x.npi; }).join(',') + ')').then(function (rows) {
      var by = {};
      rows.forEach(function (d) { by[d.npi] = d; });
      list.forEach(function (x) {
        var d = by[x.npi];
        if (!d) return;
        var next = x.next ? 'Next available ' + new Intl.DateTimeFormat('en-US', {timeZone: x.timezone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}).format(new Date(x.next)) : 'Books online';
        rail.appendChild(h('article', {class: 'dentist-card'}, [
          h('div', {class: 'doctor'}, [h('div', {class: 'avatar initials', 'aria-hidden': 'true', text: initials(d.name)}),
            h('div', {}, [h('h3', {class: 'dname'}, [h('a', {href: d.url, text: d.name + (d.credential ? ', ' + d.credential : '')})]),
              h('p', {class: 'dspec', text: d.specialty}), h('p', {class: 'meta', text: d.city + ', FL'})])]),
          h('div', {class: 'spacer-grow'}),
          h('div', {class: 'avail', text: next}),
          h('a', {class: 'book', href: d.url + '#book', text: 'Book online'})]));
      });
      sec.hidden = !rail.children.length;
    });
  }).catch(function () { /* the section stays hidden */ });
})();
