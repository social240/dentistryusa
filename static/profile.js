// DentistryUSA profile pages (design: Dentist-Profile v3): what a claimed listing's
// dentist added in the portal (photo, about, insurance, languages, services,
// website) and patient reviews. Unclaimed listings show only the NPI registry
// details already in the page. Also: Save (for a logged-in patient) and Share,
// and counts of profile views and phone and website clicks for the dentist's
// Insights page (one per visitor per day; bots and automated browsers are skipped).
(function () {
  var C = window.DUSA || {}, box = document.getElementById('pinfo');
  if (!box || !C.url) return;
  var npi = box.getAttribute('data-npi');
  var human = !navigator.webdriver && !/bot|crawl|spider|slurp|preview|lighthouse|headless/i.test(navigator.userAgent);

  // The logged-in patient's session (kept by supabase-js in localStorage), or null.
  function session() {
    try {
      if (localStorage.getItem('dusa-acct') !== 'patient') return null;
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!/^sb-.+-auth-token$/.test(k)) continue;
        var t = JSON.parse(localStorage.getItem(k) || 'null');
        if (t && t.access_token && t.expires_at * 1000 > Date.now() + 30000) return t.access_token;
      }
    } catch (e) { /* storage blocked */ }
    return null;
  }
  function rpc(fn, args, token) {
    var headers = {apikey: C.key, 'Content-Type': 'application/json'};
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch(C.url + '/rest/v1/rpc/' + fn, {method: 'POST', headers: headers, body: JSON.stringify(args || {}), keepalive: true})
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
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
  function tags(items) { return h('ul', {class: 'tags'}, items.map(function (x) { return h('li', {text: x}); })); }
  function plural(n) { return n + ' review' + (n === 1 ? '' : 's'); }
  function toast(msg) {
    var t = h('div', {class: 'toast', role: 'status', text: msg});
    box.parentNode.appendChild(t);
    setTimeout(function () { t.remove(); }, 2600);
  }

  // ---------------------------------------------------------------- the tabs under the name
  var tabs = document.getElementById('tabs');
  function addTab(id, label, beforeId) {
    if (!tabs) return;
    var before = tabs.querySelector('a[href="#' + beforeId + '"]');
    tabs.insertBefore(h('a', {href: '#' + id, text: label}), before);
  }
  if (tabs) tabs.addEventListener('click', function (e) {
    var a = e.target.closest('a');
    if (!a) return;
    Array.prototype.forEach.call(tabs.querySelectorAll('a'), function (x) { x.className = x === a ? 'active' : ''; });
  });

  // ---------------------------------------------------------------- save and share
  var save = document.getElementById('save'), share = document.getElementById('share');
  if (share) share.addEventListener('click', function () {
    var url = location.origin + location.pathname;
    if (navigator.share) { navigator.share({title: document.title, url: url}).catch(function () {}); return; }
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast('Link copied.'); }, function () { toast(url); });
  });
  if (save) {
    var token = session(), saved = false;
    function paint() {
      save.className = 'circle' + (saved ? ' on' : '');
      save.textContent = saved ? '♥' : '♡';
      save.setAttribute('aria-pressed', String(saved));
      save.setAttribute('aria-label', saved ? 'Saved. Remove from saved dentists' : 'Save this dentist');
    }
    if (token) rpc('my_patient', {}, token).then(function (d) {
      saved = ((d && d.saved) || []).some(function (x) { return String(x.npi) === npi; });
      paint();
    }).catch(function () {});
    save.addEventListener('click', function () {
      token = session();
      if (!token) { location.href = '/login/'; return; }   // saving needs a patient account
      save.disabled = true;
      rpc('save_dentist', {p_npi: npi, p_saved: !saved}, token).then(function () {
        saved = !saved; paint(); toast(saved ? 'Saved to your dentists.' : 'Removed from your saved dentists.');
      }).catch(function () { toast('We could not save this dentist. Please try again.'); })
        .then(function () { save.disabled = false; });
    });
  }

  // ---------------------------------------------------------------- what the practice added
  function reviewItem(r) {
    return h('div', {class: 'review'}, [starsEl(r.rating),
      r.comment ? h('p', {class: 'prewrap', text: r.comment}) : null,
      h('span', {class: 'muted small'}, [h('b', {text: r.author}), ' · ' + monthText(r.created_at)]),
      r.reply ? h('div', {class: 'reply'}, [h('b', {text: 'Reply from the office'}), h('p', {class: 'prewrap', text: r.reply})]) : null]);
  }
  function stat(p) {
    return h('div', {class: 'stats one'}, [h('div', {class: 'stat'}, [h('span', {text: 'Overall rating'}),
      h('strong', {}, [Number(p.rating).toFixed(1) + ' ', h('span', {class: 'stars', 'aria-hidden': 'true', text: '★'})]),
      h('span', {text: plural(p.review_count)})])]);
  }

  rpc('profile_view', {p_npi: npi, p_track: human}).then(function (p) {
    if (!p) return;
    var portrait = document.getElementById('portrait');
    if (p.photo_path && portrait) {
      portrait.replaceWith(h('img', {class: 'portrait', id: 'portrait', alt: '', width: '124', height: '124',
        src: C.url + '/storage/v1/object/public/listing-photos/' + p.photo_path}));
    }
    var rating = document.getElementById('rating'), hl = document.getElementById('hl');
    if (p.review_count && rating) {
      rating.appendChild(starsEl(p.rating));
      rating.appendChild(h('b', {text: Number(p.rating).toFixed(1)}));
      rating.appendChild(h('a', {href: '#reviews', text: plural(p.review_count)}));
      rating.hidden = false;
      if (hl) hl.insertBefore(h('div', {class: 'highlight'}, [h('div', {class: 'hi-icon', 'aria-hidden': 'true', text: '★'}),
        h('div', {}, [h('b', {text: 'Rated ' + Number(p.rating).toFixed(1) + ' by patients'}), h('span', {text: plural(p.review_count) + ' from patients who booked here'})])]), hl.firstChild);
    }

    // sections above "Office location"
    var parts = [];
    if (p.review_count) {
      parts.push(h('section', {id: 'review-summary'}, [h('h2', {text: 'What patients are saying'}), stat(p),
        h('div', {class: 'review-grid'}, p.reviews.filter(function (r) { return r.comment; }).slice(0, 2).map(function (r) {
          return h('div', {class: 'mini-review'}, [starsEl(r.rating), h('p', {class: 'prewrap', text: r.comment.length > 180 ? r.comment.slice(0, 180).trim() + '…' : r.comment}),
            h('span', {class: 'muted small', text: r.author})]);
        })),
        h('p', {}, [h('a', {class: 'link', href: '#reviews', text: 'Read all patient reviews →'})])]));
    }
    if (p.about) {
      var paras = p.about.split(/\n{2,}/), rest = h('div', {hidden: paras.length > 1 || undefined}, paras.slice(1).map(function (t) { return h('p', {class: 'prewrap', text: t}); }));
      var more = paras.length > 1 ? h('button', {type: 'button', class: 'link', 'aria-expanded': 'false', text: 'Show more', on: {click: function () {
        rest.hidden = !rest.hidden;
        more.textContent = rest.hidden ? 'Show more' : 'Show less';
        more.setAttribute('aria-expanded', String(!rest.hidden));
      }}}) : null;
      parts.push(h('section', {id: 'about'}, [h('h2', {text: 'About ' + ((document.querySelector('.dp h1') || {}).textContent || 'the dentist').split(',')[0]}),
        h('p', {class: 'prewrap', text: paras[0]}), rest, more]));
      addTab('about', 'About', 'location');
    }
    if (p.insurances.length) {
      parts.push(h('section', {id: 'insurances'}, [h('h2', {text: 'Does this dentist take your insurance?'}),
        h('h3', {text: 'Insurance carriers the office lists'}), tags(p.insurances),
        h('p', {class: 'tip', text: 'Plans change. Your exact plan, benefits and treatment coverage must be confirmed with the office before your visit.'})]));
      addTab('insurances', 'Insurances', 'location');
    }
    if (p.services.length) parts.push(h('section', {id: 'services'}, [h('h2', {text: 'Popular visit reasons'}), tags(p.services)]));
    parts.forEach(function (n) { box.appendChild(n); });
    box.hidden = !parts.length;

    // more rows in "Education and background"
    var facts = document.getElementById('facts');
    function row(k, v) { if (facts && v) { facts.appendChild(h('dt', {text: k})); facts.appendChild(typeof v === 'string' ? h('dd', {class: 'prewrap', text: v}) : h('dd', {}, [v])); } }
    row('Practice', p.practice_name);
    row('Education & training', p.education);
    row('Languages spoken', p.languages.join(', '));
    row('New patients', p.accepting_new ? 'Accepting new patients' : 'Not taking new patients online');
    if (p.website) row('Website', h('a', {class: 'link', href: p.website, rel: 'noopener nofollow ugc', target: '_blank', text: p.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''),
      on: {click: function () { if (human) rpc('track_click', {p_npi: npi, p_kind: 'website'}).catch(function () {}); }}}));

    // reviews, after the background
    var rev = document.getElementById('previews');
    if (!rev) return;
    var sec = h('section', {id: 'reviews'}, [h('h2', {text: 'Patient reviews'})]);
    if (p.review_count) {
      var list = h('div'), count = h('div', {class: 'muted small', 'aria-live': 'polite'});
      var search = h('input', {type: 'search', placeholder: 'Search reviews', 'aria-label': 'Search reviews'});
      var sort = h('select', {'aria-label': 'Sort reviews'}, ['Most recent', 'Highest rated', 'Lowest rated'].map(function (t) { return h('option', {text: t}); }));
      function draw() {
        var q = search.value.trim().toLowerCase();
        var rows = p.reviews.filter(function (r) { return !q || ((r.comment || '') + ' ' + r.author).toLowerCase().indexOf(q) >= 0; });
        if (sort.selectedIndex === 1) rows.sort(function (a, b) { return b.rating - a.rating; });
        else if (sort.selectedIndex === 2) rows.sort(function (a, b) { return a.rating - b.rating; });
        else rows.sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
        list.textContent = '';
        rows.forEach(function (r) { list.appendChild(reviewItem(r)); });
        count.textContent = q ? plural(rows.length) + ' found' : p.review_count > p.reviews.length ? 'Showing the ' + p.reviews.length + ' most recent of ' + plural(p.review_count) : plural(p.review_count);
      }
      search.addEventListener('input', draw);
      sort.addEventListener('change', draw);
      sec.appendChild(stat(p));
      if (p.reviews.length > 3) sec.appendChild(h('div', {class: 'reviewtools'}, [search, sort]));
      sec.appendChild(count);
      sec.appendChild(list);
      draw();
    } else {
      sec.appendChild(h('p', {class: 'muted', text: 'No reviews yet.'}));
    }
    sec.appendChild(h('div', {class: 'tip', text: 'Only patients who booked a visit through DentistryUSA can leave a review, after the visit. Paid placement does not change ratings.'}));
    rev.appendChild(sec);
    rev.hidden = false;
    addTab('reviews', 'Reviews', 'faqs');
  }).catch(function () { /* the profile works without these extras */ });

  // Phone clicks on this profile (the tel: links in the page and in the booking panel).
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="tel:"]');
    if (a && human) rpc('track_click', {p_npi: npi, p_kind: 'call'}).catch(function () {});
  });
})();
