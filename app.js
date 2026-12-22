'use strict';

/* To turn on AI-written plans, deploy worker/worker.js and paste its URL here.
   While this is empty, the planner matches the posting to my projects by keyword. */
const CONFIG = { planApiUrl: '' };

(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- nav, rail, progress ---------- */
  const ids = ['about', 'projects', 'experience', 'plan', 'contact'];
  const sections = ids.map(id => document.getElementById(id));
  const navLinks = $$('.nav nav a');
  const stops = $$('#rail a');
  const fill = $('#fill');
  let active = -1;
  function setActive(i) {
    active = i;
    navLinks.forEach((a, k) => a.classList.toggle('on', k === i));
    stops.forEach((a, k) => { a.classList.toggle('on', k <= i); a.classList.toggle('cur', k === i); });
  }
  function onScroll() {
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
    fill.style.transform = 'scaleY(' + p.toFixed(4) + ')';
    const mid = innerHeight * 0.45;
    let idx = -1;
    sections.forEach((s, i) => { if (s.getBoundingClientRect().top < mid) idx = i; });
    if (idx !== active) setActive(idx);
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  onScroll();

  /* ---------- replay the light-up ---------- */
  const replay = () => window.dispatchEvent(new Event('henshin'));
  $('#logo').addEventListener('click', replay);
  let typed = '';
  addEventListener('keydown', e => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    typed = (typed + e.key.toLowerCase()).slice(-7);
    if (typed === 'henshin') replay();
  });

  /* ---------- resume button appears only if resume.pdf exists ---------- */
  fetch('resume.pdf', { method: 'HEAD' }).then(r => { if (r.ok) $('#resumeBtn').hidden = false; }).catch(() => {});

  /* ---------- basketball ---------- */
  (function () {
    const ball = $('#ball'), msg = $('#shotmsg');
    let makes = 0, busy = false;
    ball.addEventListener('click', () => {
      if (busy) return;
      busy = true;
      const score = Math.random() < 0.6;
      const frames = score
        ? [{ transform: 'translate(0,0)' }, { transform: 'translate(90px,-98px)', offset: 0.5 }, { transform: 'translate(152px,-62px)', offset: 0.72 }, { transform: 'translate(152px,-6px)' }]
        : [{ transform: 'translate(0,0)' }, { transform: 'translate(90px,-98px)', offset: 0.5 }, { transform: 'translate(176px,-72px)', offset: 0.7 }, { transform: 'translate(206px,-4px)' }];
      const anim = ball.animate(frames, { duration: reduce ? 1 : 1000, easing: 'ease-in-out' });
      anim.onfinish = () => {
        if (score) { makes++; msg.textContent = 'Swish. Makes: ' + makes; }
        else msg.textContent = 'Off the rim. Makes: ' + makes;
        busy = false;
      };
    });
  })();

  /* ---------- 90-day planner ---------- */
  const PROJECT_NAMES = ['DermAI', 'RosaBloom', 'CampusCompass', 'NBA Player Performance Analysis'];
  const THEMES = [
    { key: 'ml', re: /machine learning|\bml\b|deep learning|tensorflow|pytorch|computer vision|neural|model training|classification|\bmodels?\b|\bai\b|artificial intelligence/gi, projects: ['DermAI'] },
    { key: 'llm', re: /\bllms?\b|generative|\bgpt\b|\bagents?\b|\brag\b|prompt|\bnlp\b|chatbot|openai|anthropic/gi, projects: ['RosaBloom', 'CampusCompass'] },
    { key: 'web', re: /react|next\.?js|typescript|javascript|front-?end|full-?stack|back-?end|\bapis?\b|node|software engineer|\bswe\b/gi, projects: ['RosaBloom', 'CampusCompass'] },
    { key: 'data', re: /\bsql\b|analytics|analyst|dashboard|tableau|power bi|pandas|statistic|reporting|insights?\b|data pipeline|\bdata\b/gi, projects: ['NBA Player Performance Analysis'] }
  ];
  const LEARN = {
    ml: "Learn how {co} trains, evaluates and monitors its models, and reproduce one existing result end to end.",
    llm: "Study how {co} prompts, tests and guards its language-model features, and read the failure cases first.",
    web: "Read through {co}'s codebase and ship one small fix to learn the review, test and deploy flow.",
    data: "Learn {co}'s main data sources and metrics, and rebuild one existing report to check I read the numbers the same way."
  };
  const CONTRIB = {
    ml: "Run one small experiment: a baseline, one clear metric, and results broken out per class or segment, not only overall accuracy.",
    llm: "Add an evaluation set for one AI feature so quality changes show up before users see them.",
    web: "Own one small feature from ticket to production, with tests, and write down what I'd change next time.",
    data: "Deliver one analysis that answers a real question for the team, with the method and its limits written down."
  };
  const OWN = {
    ml: "Present the experiment to the team: what worked, what didn't, and a recommended next step.",
    llm: "Propose one improvement to an AI feature, backed by the evaluation results.",
    web: "Take on a recurring part of the product, such as a page or a service, and become the person who knows it.",
    data: "Turn the analysis into something the team can rerun, such as a notebook or a dashboard."
  };
  const GENERIC = {
    learn: "Meet the team, learn how work is planned and reviewed, and write up what I learn so the next person ramps up faster.",
    contrib: "Pick up well-scoped tasks, ask early when I'm blocked, and send short written updates.",
    own: "Document my work so someone else can pick it up, and ask for feedback on where to grow next."
  };
  const DOMAIN = [
    { re: /health|clinical|patient|medical|care\b/i, text: "Learn the privacy and safety expectations around health data before touching any of it." },
    { re: /fintech|finance|financial|bank|payment|trading|insurance|credit|risk/i, text: "Learn the compliance and risk constraints that shape how money-related features get built." }
  ];

  function generatePlan(input) {
    const co = input.company || 'the team';
    const text = (input.role + ' ' + input.jd);
    const scored = THEMES.map(t => ({ t, n: (text.match(t.re) || []).length })).filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 2);
    const keys = scored.map(x => x.t.key);
    const fill = s => s.replace(/\{co\}/g, co);
    const domain = DOMAIN.filter(d => d.re.test(text)).map(d => d.text);
    const learn = keys.map(k => fill(LEARN[k])).concat(domain).concat([GENERIC.learn]).slice(0, 4);
    const contrib = keys.map(k => fill(CONTRIB[k])).concat([GENERIC.contrib]).slice(0, 4);
    const own = keys.map(k => fill(OWN[k])).concat([GENERIC.own]).slice(0, 4);
    const draws = [];
    scored.forEach(x => x.t.projects.forEach(p => { if (!draws.includes(p)) draws.push(p); }));
    if (!draws.length) draws.push('DermAI', 'RosaBloom');
    const labels = { ml: 'machine learning', llm: 'AI features', web: 'software engineering', data: 'data analysis' };
    const matched = keys.length ? keys.map(k => labels[k]).join(' and ') : 'a general ramp-up';
    return {
      summary: 'A 30, 60 and 90 day plan for ' + (input.role || 'this role') + (input.company ? ' at ' + input.company : '') + ', centered on ' + matched + '.',
      phases: [
        { title: 'Days 1 to 30: learn', steps: learn },
        { title: 'Days 31 to 60: contribute', steps: contrib },
        { title: 'Days 61 to 90: own', steps: own }
      ],
      draws: draws.slice(0, 4)
    };
  }

  function validPlan(p) {
    if (!p || typeof p.summary !== 'string' || !Array.isArray(p.phases) || p.phases.length !== 3) return null;
    const phases = p.phases.map(ph => {
      if (!ph || typeof ph.title !== 'string' || !Array.isArray(ph.steps)) return null;
      const steps = ph.steps.filter(s => typeof s === 'string' && s.trim()).slice(0, 5).map(s => s.slice(0, 400));
      return steps.length ? { title: ph.title.slice(0, 80), steps } : null;
    });
    if (phases.some(x => !x)) return null;
    const draws = (Array.isArray(p.draws) ? p.draws : []).filter(d => PROJECT_NAMES.includes(d));
    return { summary: p.summary.slice(0, 400), phases, draws };
  }

  const out = $('#out');
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  let lastText = '';
  function renderPlan(plan, tag, note) {
    out.replaceChildren();
    out.appendChild(el('span', 'tag', tag));
    out.appendChild(el('p', 'sum', plan.summary));
    const grid = el('div', 'phases');
    plan.phases.forEach(ph => {
      const box = el('div', 'phase');
      box.appendChild(el('h4', null, ph.title));
      const ul = el('ul');
      ph.steps.forEach(s => ul.appendChild(el('li', null, s)));
      box.appendChild(ul);
      grid.appendChild(box);
    });
    out.appendChild(grid);
    if (plan.draws.length) {
      const row = el('div', 'draws');
      row.appendChild(el('span', null, 'Draws on'));
      const ul = el('ul', 'stack');
      plan.draws.forEach(d => ul.appendChild(el('li', null, d)));
      row.appendChild(ul);
      out.appendChild(row);
    }
    const foot = el('div', 'outfoot');
    const copy = el('button', 'btn', 'Copy plan');
    copy.type = 'button';
    lastText = plan.summary + '\n\n' + plan.phases.map(ph => ph.title + '\n' + ph.steps.map(s => '- ' + s).join('\n')).join('\n\n');
    copy.addEventListener('click', () => {
      try { navigator.clipboard.writeText(lastText).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Copy failed'; }); }
      catch (e) { copy.textContent = 'Copy failed'; }
    });
    foot.appendChild(copy);
    foot.appendChild(el('p', 'srcnote', note));
    out.appendChild(foot);
  }

  const NOTE_LOCAL = "Matched to my projects by keyword. No AI was used.";
  const NOTE_AI = "Drafted by an AI model using only the facts on this page. Read it before you rely on it.";
  const NOTE_FALLBACK = "The AI planner didn't respond, so this plan was matched by keyword instead.";

  renderPlan(
    generatePlan({ company: 'Acme Health', role: 'ML Engineer Intern', jd: 'Build and evaluate machine learning models for clinical image classification. Python, TensorFlow.' }),
    'Example',
    'A sample for a made-up posting. Fill in the form above for your own. ' + NOTE_LOCAL
  );

  const form = $('#planForm'), status = $('#status'), go = $('#go'), jd = $('#jd'), count = $('#count');
  const updateCount = () => { count.textContent = jd.value.length + ' / 4000'; };
  jd.addEventListener('input', updateCount); updateCount();

  function setStatus(msg, bad) { status.textContent = msg; status.classList.toggle('err', !!bad); }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const input = { company: $('#company').value.trim(), role: $('#role').value.trim(), jd: jd.value.trim() };
    if (!input.role && !input.jd) { setStatus('Add a role or paste part of the job posting.', true); return; }
    setStatus('');
    go.disabled = true;
    let plan = null, note = NOTE_LOCAL, tag = 'Keyword match';
    if (CONFIG.planApiUrl) {
      setStatus('Drafting your plan…');
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 25000);
      try {
        const res = await fetch(CONFIG.planApiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), signal: ctl.signal });
        if (res.status === 429) { setStatus('Too many plans from this connection. Try again in a few minutes.', true); }
        else if (res.ok) { plan = validPlan(await res.json()); if (plan) { note = NOTE_AI; tag = 'AI draft'; } }
      } catch (err) { /* fall through to the local plan */ }
      clearTimeout(timer);
      if (!plan) note = NOTE_FALLBACK;
    }
    if (!plan) plan = generatePlan(input);
    renderPlan(plan, tag, note);
    if (!status.classList.contains('err')) setStatus('Plan ready below.');
    go.disabled = false;
    out.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
  });
})();
