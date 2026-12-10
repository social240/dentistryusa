// The practices page (/for-dentists/): the AI employee cards, the sample
// receptionist reply (read out by the browser, not a live call), the product
// preview tabs (sample figures, labelled as such), the growth calculator, the
// integration filter and the hero film's pause button. Every "get started"
// button on the page is a plain link to /claim/.
(function () {
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'text') n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  var modal = $('#modal');
  if (!modal) return;

  // AI employees: [name, one line, what it does, photo]
  var ROLES = [
    ['AI Receptionist', 'Answer every opportunity.', 'Handles incoming calls, scheduling, FAQs and escalation to your team.', 'biz-03'],
    ['Patient Acquisition', 'From inquiry to appointment.', 'Follows up with opted-in leads and helps them schedule a consultation.', 'biz-04'],
    ['Insurance Coordinator', 'Less insurance paperwork.', 'Retrieves available eligibility and benefit information, flags exceptions and prepares follow-up.', 'biz-08'],
    ['Administrative Assistant', 'Make paperwork lighter.', 'Sorts emails, extracts form data and prepares responses for review.', 'biz-06'],
    ['Reputation Manager', 'Turn feedback into insight.', 'Requests authentic reviews, drafts responses and flags patient concerns.', 'biz-09'],
    ['Marketing Manager', 'Make your practice visible.', 'Builds content, campaigns and advertising workflows with MosAIQ.', 'biz-10'],
    ['Patient Retention', 'Bring patients back.', 'Manages recalls, reminders, cancellations and overdue appointments.', 'biz-07'],
    ['Revenue Cycle Assistant', 'Stay on top of balances.', 'Organizes claims follow-up and outstanding balances for staff review.', 'biz-11'],
    ['Practice Consultant', 'See what moves the needle.', 'Summarizes practice activity, identifies bottlenecks and suggests next actions.', 'biz-12']
  ];
  function show(title, kids) {
    $('#modalTitle').textContent = title;
    var body = $('#modalBody');
    body.textContent = '';
    kids.forEach(function (k) { body.appendChild(k); });
    if (!modal.open) modal.showModal();
  }
  $('#modal .close').addEventListener('click', function () { modal.close(); });
  modal.addEventListener('click', function (e) { if (e.target === modal) modal.close(); });
  $$('[data-role]').forEach(function (b) {
    b.addEventListener('click', function () {
      var r = ROLES[+b.getAttribute('data-role')];
      show(r[0], [
        el('img', {src: '/img/' + r[3] + '.webp', alt: '', style: 'width:100%;height:210px;object-fit:cover;border-radius:12px;margin-bottom:15px'}),
        el('p', {}, [el('strong', {text: r[1]})]),
        el('p', {text: r[2]}),
        el('p', {class: 'note', text: 'Proposed service; activation depends on configuration, integration and permissions.'}),
        el('a', {class: 'btn', href: '/claim/', text: 'Get started →'})
      ]);
    });
  });

  // the row of AI employees: arrows and "Show all"
  var rail = $('#roles'), prev = $('#prev'), next = $('#next'), all = $('#showAll');
  function arrows() {
    prev.disabled = rail.scrollLeft < 2;
    next.disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 3;
  }
  prev.addEventListener('click', function () { rail.scrollBy({left: -rail.clientWidth * .8, behavior: 'smooth'}); });
  next.addEventListener('click', function () { rail.scrollBy({left: rail.clientWidth * .8, behavior: 'smooth'}); });
  rail.addEventListener('scroll', arrows);
  window.addEventListener('resize', arrows);
  all.addEventListener('click', function () {
    all.textContent = rail.classList.toggle('expanded') ? 'Show less' : 'Show all';
    arrows();
  });
  arrows();

  // the sample receptionist reply
  var SCENARIOS = [
    'Thank you for calling our dental practice! I would be happy to help you schedule a new patient visit. What day works best for you?',
    'Of course, I can help you reschedule. Once we confirm your appointment details, I can check the available times for you.',
    'I can help collect your insurance details and send them to our team for eligibility verification. We will confirm your benefits before your visit.'
  ];
  var chosen = 0, box = $('#demoBox'), play = $('#playDemo'), PLAY = '▷ Play sample response';
  function stopVoice() {
    if (window.speechSynthesis) speechSynthesis.cancel();
    box.classList.remove('speaking');
    play.textContent = PLAY;
  }
  function demo() { $('#demoCopy').textContent = SCENARIOS[chosen]; }
  $$('[data-scenario]').forEach(function (b) {
    b.addEventListener('click', function () {
      stopVoice();
      chosen = +b.getAttribute('data-scenario');
      $$('[data-scenario]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      demo();
    });
  });
  play.addEventListener('click', function () {
    if (!('speechSynthesis' in window)) return;   // the reply is already on the page as text
    if (speechSynthesis.speaking) { stopVoice(); return; }
    var u = new SpeechSynthesisUtterance(SCENARIOS[chosen]);
    u.rate = .96; u.lang = 'en-US';
    u.onend = u.onerror = function () { box.classList.remove('speaking'); play.textContent = PLAY; };
    box.classList.add('speaking');
    play.textContent = '■ Stop sample';
    speechSynthesis.speak(u);
  });
  demo();

  // product preview: sample figures only, and labelled so
  var VIEWS = [
    ['Practice overview', ['New patients', 'Appointments', 'AI calls handled', 'Hours saved'], ['48', '127', '386', '86'], [25, 39, 48, 65, 78, 95], 'Appointment inquiry processed · AI follow-up completed'],
    ['Appointment management', ['Upcoming', 'Confirmed', 'Waitlist', 'Rescheduled'], ['127', '108', '18', '12'], [40, 48, 69, 56, 80, 90], 'Sample appointment calendar activity'],
    ['AI employee performance', ['Calls handled', 'Follow-ups', 'Tasks completed', 'Escalations'], ['386', '92', '174', '11'], [25, 45, 50, 70, 85, 96], 'Review drafts and authorization exceptions awaiting staff'],
    ['Marketing performance', ['Leads', 'Appointments', 'Campaigns', 'Review requests'], ['94', '31', '4', '76'], [20, 35, 42, 72, 68, 90], 'Sample inquiry and conversion performance'],
    ['Practice analytics', ['New patients', 'Return visits', 'Tracked revenue', 'Time value'], ['48', '89', '$18,450', '$2,150'], [30, 45, 55, 66, 80, 97], 'Illustrative performance, not actual results']
  ];
  function dash(i) {
    var v = VIEWS[i], main = $('#dashMain');
    main.textContent = '';
    main.appendChild(el('div', {class: 'dash-title'}, [el('h3', {text: v[0]}), el('span', {class: 'demo-tag', text: 'Sample data'})]));
    main.appendChild(el('div', {class: 'kpis'}, v[1].map(function (t, j) {
      return el('div', {class: 'kpi'}, [el('small', {text: t}), el('strong', {text: v[2][j]})]);
    })));
    main.appendChild(el('div', {class: 'dash-chart'}, [
      el('h4', {text: 'Monthly activity · illustrative'}),
      el('div', {class: 'chart-bars', role: 'img', 'aria-label': 'Illustrative increasing monthly activity'},
        v[3].map(function (h) { return el('div', {style: '--h:' + h + '%'}); })),
      el('div', {class: 'chart-labels'}, ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map(function (m) { return el('span', {text: m}); }))
    ]));
    main.appendChild(el('div', {class: 'activity', text: v[4]}));
  }
  $$('[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('[data-tab]').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
      dash(+b.getAttribute('data-tab'));
    });
  });
  dash(0);

  // growth calculator: the visitor's own numbers
  function money(v) { return v.toLocaleString('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 0}); }
  function calc() {
    var p = +$('#patients').value, r = +$('#revenue').value, h = +$('#hours').value, w = +$('#wage').value;
    $('#patientsOut').textContent = p;
    $('#revenueOut').textContent = money(r);
    $('#hoursOut').textContent = h + ' hours';
    $('#wageOut').textContent = money(w);
    $('#revTotal').textContent = money(p * r);
    $('#timeTotal').textContent = money(h * w);
    $('#annualTotal').textContent = money((p * r + h * w) * 12);
  }
  $$('.range-row input').forEach(function (x) { x.addEventListener('input', calc); });
  calc();

  $('#integrationFilter').addEventListener('input', function (e) {
    var q = e.target.value.toLowerCase(), n = 0;
    $$('.integration').forEach(function (x) { x.hidden = x.textContent.toLowerCase().indexOf(q) < 0; if (!x.hidden) n++; });
    $('#noIntegrations').hidden = n > 0;
  });

  // hero: the film plays over the photos once it has loaded; it can be paused
  var media = $('#heroMedia'), video = media.querySelector('video'), pause = $('#pauseMedia');
  var paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function setPaused(v) {
    paused = v;
    media.classList.toggle('paused', v);
    pause.textContent = v ? '▷ Play' : 'Ⅱ Pause';
    pause.setAttribute('aria-label', v ? 'Play hero motion' : 'Pause hero motion');
    if (video) { if (v) video.pause(); else video.play().catch(function () { /* photos stay */ }); }
  }
  if (video) {
    video.addEventListener('playing', function () { media.classList.add('video-ready'); $('#mediaCaption').textContent = 'DentistryUSA • AI-generated brand film'; });
    video.addEventListener('error', function () { media.classList.remove('video-ready'); $('#mediaCaption').textContent = 'Dental practice visual preview'; });
  }
  pause.addEventListener('click', function () { setPaused(!paused); });
  setPaused(paused);
})();
