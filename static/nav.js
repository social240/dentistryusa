// The header on every page.
//   * Menus (Browse, Log in, the patient's own menu) are <details>; this closes
//     them on Escape, on a click elsewhere, and when another one opens.
//   * Someone who is signed in (supabase-js keeps the session in localStorage
//     as sb-<project>-auth-token) gets a different header:
//       - a patient (dusa-acct, set by /login/ and the patient pages) gets the
//         patient menu from the designs: My DentistryUSA, My profile, Find a dentist,
//         Appointments, Saved dentists, and a menu under their name with
//         My account and Log out. No "For dentists" or "Sign up".
//       - anyone else signed in (a dentist) gets "My account" (/login/ sends
//         them to the portal) and "Log out" in place of Log in and Sign up.
// Logging out goes through /login/?out=1, which has the Supabase client.
(function () {
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'text') n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { n.appendChild(c); });
    return n;
  }
  function menus() { return Array.prototype.slice.call(document.querySelectorAll('header.site details')); }
  document.addEventListener('click', function (e) {
    menus().forEach(function (d) { if (d.open && !d.contains(e.target)) d.open = false; });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    menus().forEach(function (d) { if (d.open) { d.open = false; d.querySelector('summary').focus(); } });
  });

  function patientNav(nav) {
    var path = location.pathname, name = '';
    try { name = localStorage.getItem('dusa-name') || ''; } catch (e) { /* no name */ }
    var links = [['/patient/', 'My DentistryUSA'], ['/patient/profile/', 'My profile'], ['/patient/search/', 'Find a dentist'], ['/my/', 'Appointments'], ['/patient/#saved-dentists', 'Saved dentists']];
    var row = el('div', {class: 'sh-plinks'}, links.map(function (l) {
      var a = el('a', {href: l[0], text: l[1]});
      if (l[0] === path) a.setAttribute('aria-current', 'page');
      return a;
    }));
    var menu = el('div', {class: 'sh-pop sh-menu'}, [
      el('a', {href: '/patient/', text: 'My DentistryUSA'}), el('a', {href: '/patient/profile/', text: 'My profile'}), el('a', {href: '/my/', text: 'Appointments'}),
      el('a', {href: '/patient/#saved-dentists', text: 'Saved dentists'}), el('a', {href: '/my/account/', text: 'My account'}),
      el('hr'), el('a', {href: '/login/?out=1', text: 'Log out'})]);
    var user = el('details', {class: 'sh-dd sh-user', id: 'navUser'}, [
      el('summary', {'aria-label': 'Account menu'}, [el('span', {class: 'sh-initial', text: (name.charAt(0) || 'M').toUpperCase()}), el('span', {class: 'sh-name', text: name || 'Account'})]), menu]);
    nav.textContent = '';
    nav.className = 'sh-nav patient';
    nav.setAttribute('aria-label', 'Patient');
    nav.appendChild(row); nav.appendChild(user);
    var brand = document.querySelector('.sh-brand');
    if (brand) brand.setAttribute('href', '/patient/');
  }
  function draw() {
    try {
      var signedIn = false;
      for (var i = 0; i < localStorage.length; i++) {
        if (/^sb-.+-auth-token$/.test(localStorage.key(i))) { signedIn = true; break; }
      }
      if (!signedIn) { localStorage.removeItem('dusa-acct'); localStorage.removeItem('dusa-name'); return; }
      var nav = document.getElementById('siteNav');
      if (!nav) return;
      if (localStorage.getItem('dusa-acct') === 'patient') { patientNav(nav); return; }
      var d = document.getElementById('navLogin'), up = document.getElementById('navSignup');
      if (d) d.parentNode.replaceChild(el('a', {href: '/login/', class: 'sh-link', text: 'My account'}), d);
      if (up) { up.textContent = 'Log out'; up.setAttribute('href', '/login/?out=1'); }
    } catch (e) { /* storage blocked: keep the signed-out header */ }
  }
  draw();
  // The patient pages say when they have learned who is signed in (the name for the menu).
  document.addEventListener('dusa-account', draw);
})();
