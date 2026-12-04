// DentistryUSA profile pages: what a claimed listing's dentist added in the portal
// (photo, about, insurance, languages, services, website) and patient reviews.
// Unclaimed listings show only the NPI registry details already in the page.
// Also counts profile views and phone and website clicks for the dentist's
// Insights page (one per visitor per day; bots and automated browsers are skipped).
(function () {
  var C = window.DUSA || {}, box = document.getElementById('pinfo');
  if (!box || !C.url) return;
  var npi = box.getAttribute('data-npi');
  var human = !navigator.webdriver && !/bot|crawl|spider|slurp|preview|lighthouse|headless/i.test(navigator.userAgent);

  function rpc(fn, args) {
    return fetch(C.url + '/rest/v1/rpc/' + fn, {
      method: 'POST', headers: {apikey: C.key, 'Content-Type': 'application/json'}, body: JSON.stringify(args || {}), keepalive: true
    }).then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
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
  function stars(n) { var r = Math.round(n || 0); return '★★★★★'.slice(0, r) + '☆☆☆☆☆'.slice(0, 5 - r); }
  function starsEl(n) { return h('span', {class: 'stars', role: 'img', 'aria-label': n + ' out of 5 stars', text: stars(n)}); }
  function monthText(iso) { return new Date(iso).toLocaleDateString('en-US', {month: 'long', year: 'numeric'}); }
  function chipList(items) { return h('ul', {class: 'tags'}, items.map(function (x) { return h('li', {text: x}); })); }

  rpc('profile_view', {p_npi: npi, p_track: human}).then(function (p) {
    if (!p) return;
    var head = document.querySelector('.phead');
    if (p.photo_path && head) {
      var av = head.querySelector('.av');
      var img = h('img', {class: 'av xl photo', src: C.url + '/storage/v1/object/public/listing-photos/' + p.photo_path,
                          alt: '', width: '144', height: '144'});
      if (av) av.replaceWith(img);
    }
    var lead = head && head.querySelector('.lead');
    if (lead) {
      var bits = [];
      if (p.review_count) bits.push(h('a', {href: '#reviews', class: 'prate'}, [starsEl(p.rating), ' ' + Number(p.rating).toFixed(1) + ' · ' + p.review_count + ' review' + (p.review_count === 1 ? '' : 's')]));
      bits.push(h('span', {class: 'badge ' + (p.accepting_new ? 'on' : 'off'), text: p.accepting_new ? 'Accepting new patients' : 'Not taking new patients online'}));
      if (p.practice_name) lead.parentNode.insertBefore(h('p', {class: 'muted pname', text: p.practice_name}), lead.nextSibling);
      head.querySelector('div').appendChild(h('p', {class: 'pbadges'}, bits));
    }
    var parts = [];
    if (p.about) parts.push(h('section', {class: 'card'}, [h('h2', {text: 'About'})].concat(p.about.split(/\n{2,}/).map(function (t) { return h('p', {class: 'prewrap', text: t}); }))));
    if (p.insurances.length) parts.push(h('section', {class: 'card'}, [h('h2', {text: 'Insurance accepted'}), chipList(p.insurances),
      h('p', {class: 'muted', text: 'Plans change. Please check with the office that they take your plan before your visit.'})]));
    var more = [];
    if (p.services.length) more.push(h('h3', {text: 'Services'}), chipList(p.services));
    if (p.languages.length) more.push(h('h3', {text: 'Languages spoken'}), chipList(p.languages));
    if (p.education) more.push(h('h3', {text: 'Education and training'}), h('p', {class: 'prewrap', text: p.education}));
    if (p.website) more.push(h('h3', {text: 'Website'}), h('p', {}, [h('a', {href: p.website, rel: 'noopener nofollow ugc', target: '_blank', text: p.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''),
      on: {click: function () { if (human) rpc('track_click', {p_npi: npi, p_kind: 'website'}).catch(function () {}); }}})]));
    if (more.length) parts.push(h('section', {class: 'card'}, more));
    // reviews
    var rev = [h('h2', {id: 'reviews', text: 'Patient reviews'})];
    if (p.review_count) {
      rev.push(h('p', {class: 'revhead'}, [h('strong', {class: 'big', text: Number(p.rating).toFixed(1)}), starsEl(p.rating),
        h('span', {class: 'muted', text: p.review_count + ' review' + (p.review_count === 1 ? '' : 's')})]));
      rev.push(h('ul', {class: 'revlist'}, p.reviews.map(function (r) {
        return h('li', {}, [h('p', {class: 'revmeta'}, [starsEl(r.rating), h('strong', {text: r.author}), h('span', {class: 'muted', text: monthText(r.created_at)})]),
          r.comment ? h('p', {class: 'prewrap', text: r.comment}) : null,
          r.reply ? h('div', {class: 'reply'}, [h('strong', {text: 'Reply from the office'}), h('p', {class: 'prewrap', text: r.reply})]) : null]);
      })));
      if (p.review_count > p.reviews.length) rev.push(h('p', {class: 'muted', text: 'Showing the ' + p.reviews.length + ' most recent reviews.'}));
    } else {
      rev.push(h('p', {class: 'muted', text: 'No reviews yet.'}));
    }
    rev.push(h('p', {class: 'muted', text: 'Only patients who booked a visit through DentistryUSA can leave a review, from the link they got when they booked.'}));
    parts.push(h('section', {class: 'card'}, rev));
    parts.forEach(function (n) { box.appendChild(n); });
    box.hidden = false;
  }).catch(function () { /* the profile works without these extras */ });

  // Phone clicks on this profile (the tel: links in the page and in the booking box).
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="tel:"]');
    if (a && human) rpc('track_click', {p_npi: npi, p_kind: 'call'}).catch(function () {});
  });
})();
