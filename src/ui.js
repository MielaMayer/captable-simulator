/* =============================================================================
   CAP TABLE SIMULATOR — UI
   -----------------------------------------------------------------------------
   Design rule that governs everything here: no number appears without a way to
   see how it was calculated. Percentages are always accompanied by the share
   counts they came from, and every round has a step-by-step ledger.
   ========================================================================== */
(function () {
  'use strict';
  const CT = window.CapTable;
  const F = CT.fmt;
  const SCN = window.SCENARIOS;

  /* ------------------------------------------------------------------ colour */
  // Category colours for holders come from the secondary palette so that red and
  // green are never ambiguous — they only ever mean down/underwater and up/in-money.
  const CSSV = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const PALETTE = () => ({
    founder: CSSV('--fg'),
    employee: CSSV('--azure'),
    pool: CSSV('--line-strong'),
    you: CSSV('--blue'),
    series: [CSSV('--purple'), CSSV('--magenta'), CSSV('--orange'),
      '#6E6E6E', '#9E9E9E', CSSV('--azure'), '#B37700', '#00706E'],
    up: CSSV('--green'),
    down: CSSV('--red')
  });

  function holderColor(h, seriesIdx) {
    const P = PALETTE();
    if (h.isYou) return P.you;
    if (h.cls === 'founder') return P.founder;
    if (h.cls === 'employee') return P.employee;
    if (h.cls === 'pool') return P.pool;
    return P.series[seriesIdx % P.series.length];
  }

  /* ------------------------------------------------------------------- state */
  const ST = {
    scenarioId: SCN[0].id,
    variantA: 0,
    variantB: 1,
    regime: 'asWritten',
    exitValue: null,
    view: 'page',        // 'page' (everything on one page) | 'tabs'
    tab: 'primer',
    riverMode: 'pct',       // 'pct' | 'shares'
    pariPassu: false,
    fmvDiscount: 0.30,
    attrition: JSON.parse(JSON.stringify(CT.ATTRITION_DEFAULTS)),
    edits: {},              // scenarioId+variant -> edited scn JSON
    mdp: { currentMetric: 1e6, metricAtNextRaise: 5e6, multipleFlat: 12 }
  };

  const scenario = () => SCN.find((s) => s.id === ST.scenarioId);
  const variantKey = (i) => ST.scenarioId + '::' + i;

  function baseScn(i) {
    const s = scenario();
    const v = s.variants[Math.min(i, s.variants.length - 1)];
    const edited = ST.edits[variantKey(i)];
    const raw = edited ? edited : v.scn;
    const copy = JSON.parse(JSON.stringify(raw));
    copy.fmvDiscount = ST.fmvDiscount;
    return copy;
  }
  function runVariant(i) {
    let scn = baseScn(i);
    if (ST.regime !== 'asWritten') scn = CT.applyRegime(scn, ST.regime, 1);
    const st = CT.run(scn);
    const v = scenario().variants[Math.min(i, scenario().variants.length - 1)];
    if (v.exitDefault != null) st.variantExit = v.exitDefault;
    return st;
  }
  function exitValueFor(st) {
    if (ST.exitValue != null) return ST.exitValue;
    if (st.variantExit != null) return st.variantExit;
    const s = scenario();
    if (s.exitDefault) return s.exitDefault;
    const last = st.rounds[st.rounds.length - 1];
    return last ? last.postMoney * 2.5 : 1e8;
  }

  /* ------------------------------------------------------------------ helpers */
  const el = (tag, attrs, kids) => {
    const n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach((k) => {
      if (k === 'html') n.innerHTML = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] != null) n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach((c) => c && n.appendChild(c));
    return n;
  };
  const svg = (tag, attrs) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) Object.keys(attrs).forEach((k) => {
      if (k === 'text') n.textContent = attrs[k];
      else if (attrs[k] != null) n.setAttribute(k, attrs[k]);
    });
    return n;
  };
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // tooltip
  const tip = el('div', { id: 'tip' });
  document.body.appendChild(tip);
  function showTip(e, html) {
    tip.innerHTML = html;
    tip.style.opacity = 1;
    const r = tip.getBoundingClientRect();
    let x = e.clientX + 14, y = e.clientY + 14;
    if (x + r.width > window.innerWidth - 10) x = e.clientX - r.width - 14;
    if (y + r.height > window.innerHeight - 10) y = e.clientY - r.height - 14;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  const hideTip = () => { tip.style.opacity = 0; };
  function hoverable(node, htmlFn) {
    node.addEventListener('mousemove', (e) => showTip(e, htmlFn()));
    node.addEventListener('mouseleave', hideTip);
    return node;
  }

  /* =========================================================================
     GLOSSARY — used both as a tab and as inline hover definitions
  ========================================================================= */
  const GLOSSARY = {
    'fully diluted': 'Every share that exists or could exist: founder shares, investor shares, options already granted, AND the unissued option pool. It is the denominator for every percentage in this tool. Using a smaller denominator is the single most common way cap table percentages get quoted misleadingly.',
    'pre-money': 'The valuation of the company BEFORE the new investment goes in. Pre-money + amount raised = post-money. Price per share is always calculated off the pre-money number.',
    'post-money': 'Pre-money valuation plus the money raised. If someone says "we raised $5M at $50M" always ask which one they mean — $5M at $50M pre is a materially better deal for the founder than $5M at $50M post.',
    'price per share': 'Pre-money valuation divided by pre-money fully-diluted shares. Every other number in a financing falls out of this one.',
    'option pool': 'A block of shares set aside to grant to employees later. It counts in fully diluted even though nobody owns it yet. The critical question is whether it is created before pricing ("pre-money", so the founders pay for it) or after ("post-money", so everyone including the new investor pays).',
    'ratchet': 'Short for anti-dilution protection. A promise to an existing investor that if the company later sells shares below the price they paid, their money retroactively converts into MORE shares. It costs the company no cash — the shares come out of everyone who does not have the protection. A "full ratchet" resets their price all the way to the new price; a "weighted average" only adjusts it in proportion to how much cheap stock was issued.',
    'liquidation preference': 'A promise that an investor gets a fixed amount of money back — usually 1x what they put in — before common shareholders receive anything at an exit. It is the reason a company can sell for a big number and the founders still get nothing.',
    'participating': 'Preferred stock that takes its liquidation preference AND then also shares in whatever is left, as if it had converted. "Non-participating" must choose one or the other. Participating preferred is materially worse for founders and employees, and it is where "structure" hides.',
    'seniority': 'The order in which liquidation preferences get paid. In a "stacked" cap table the last money in gets paid first, so an early seed investor sits behind everything. "Pari passu" means everyone shares the same tier pro-rata.',
    'as-converted': 'What a preferred holder would own if they gave up their preference and became common. At a good exit they do exactly that, because their percentage is worth more than their money back.',
    '409A': 'An independent valuation of the COMMON stock, used to set option strike prices legally. Common is always marked below the latest preferred price — typically 20-40% below early on — because it lacks the preference and the rights.',
    'strike price': 'The price an employee has to pay to exercise an option. Fixed forever at the 409A on the day of the grant. If the company\'s value later falls below it, the option is "underwater" and worth exactly zero.',
    'underwater': 'An option whose strike price is above the current value of the stock. Worth nothing, and worse than nothing for retention — it is a standing reminder that the company is worth less than when you joined.',
    'pay-to-play': 'A term in a down round requiring existing investors to invest their pro-rata share or lose their preferred status, converting to common. It strips the preference, the anti-dilution protection and the protective provisions.',
    'recapitalisation': 'A reset that tears up the whole existing preference stack, converting everyone to common, and brings new money in as fresh senior preferred at a very low price. The low price is what does the damage — a reverse split, which usually accompanies it, is percentage-neutral.',
    'SAFE': 'Simple Agreement for Future Equity. Money now, shares later, at a price determined by the next priced round subject to a cap. Issues no shares and creates no price until it converts. A "post-money" SAFE promises a fixed percentage (amount ÷ cap); a "pre-money" SAFE promises a conversion price instead.',
    'cap': 'The maximum valuation at which a SAFE converts. It is the entire reason to be early — it is what stops your pre-seed cheque from buying shares at the Series A price.',
    'pro-rata': 'The right to invest enough in a future round to maintain your existing percentage. For an early-stage fund it is the main mechanism for defending a position, and the reason reserves matter.',
    'warrant': 'The right to buy shares later at a nominal price, usually earned by hitting commercial milestones. Common with strategic corporate partners. Real dilution that arrives later, and not a price signal.',
    'MOIC': 'Multiple on invested capital. Money out divided by money in. Ignores time, which is why it is paired with IRR.',
    'secondary': 'An existing shareholder selling their shares to someone else. No new shares are created, so nobody is diluted — the ownership just moves, and the seller gets cash instead of paper.'
  };

  function withDfns(html) {
    // wrap glossary terms in <dfn> the first time each appears in a block,
    // only inside text nodes — never inside tags/attributes or existing <dfn>s
    const parts = html.split(/(<[^>]*>)/);
    const used = {};
    let depth = 0;
    const inDfn = parts.map((p) => {
      if (p.startsWith('<')) {
        if (/^<dfn\b/i.test(p)) depth++;
        else if (/^<\/dfn/i.test(p)) depth--;
        const m = p.match(/^<dfn\b[^>]*data-g="([^"]+)"/i);
        if (m) used[m[1]] = 1;
        return true; // tags themselves are never rewritten
      }
      return depth > 0;
    });
    Object.keys(GLOSSARY).sort((a, b) => b.length - a.length).forEach((term) => {
      if (used[term]) return;
      const re = new RegExp('(?<![\\w>-])(' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?![\\w<-])', 'i');
      for (let i = 0; i < parts.length; i++) {
        if (inDfn[i]) continue;
        if (re.test(parts[i])) {
          parts[i] = parts[i].replace(re, '<dfn data-g="' + term + '">$1</dfn>');
          used[term] = 1;
          break;
        }
      }
    });
    return parts.join('');
  }
  function bindDfns(root) {
    root.querySelectorAll('dfn[data-g]').forEach((d) => {
      hoverable(d, () => '<b>' + esc(d.textContent) + '</b><br>' + esc(GLOSSARY[d.dataset.g]));
    });
  }

  /* =========================================================================
     RAIL
  ========================================================================= */
  function renderRail() {
    const s = scenario();
    const rail = $('#rail');
    rail.innerHTML = '';

    rail.appendChild(el('div', { class: 'masthead' }, [
      el('div', { class: 'kicker', text: 'Speedstrapping · Third Sphere' }),
      el('h1', { text: 'Cap Table Simulator' }),
      el('p', { class: 'tiny muted', html: 'A teaching tool for what actually happens to founders, employees and early investors across multiple rounds — including the bad ones.' })
    ]));

    // scenario picker, grouped
    const groups = {};
    SCN.forEach((x) => { (groups[x.group] = groups[x.group] || []).push(x); });
    const sel = el('select', { onchange: (e) => { ST.scenarioId = e.target.value; ST.variantA = 0; ST.variantB = 1; ST.exitValue = null; render(); } });
    Object.keys(groups).forEach((g) => {
      const og = el('optgroup', { label: g });
      groups[g].forEach((x) => og.appendChild(el('option', {
        value: x.id, selected: x.id === ST.scenarioId ? 'selected' : null,
        text: x.num + '. ' + x.name + (x.source && x.source !== 'generic' ? ' (' + x.source + ')' : '')
      })));
      sel.appendChild(og);
    });
    rail.appendChild(el('label', { class: 'fld' }, [el('span', { class: 'lab', text: 'Scenario' }), sel]));

    rail.appendChild(el('p', { class: 'tiny muted', html: s.source ? (s.source === 'generic' ? '<span class="pill">Generic pattern</span>' : '<span class="pill pub">Public: ' + esc(s.source) + '</span>') : '<span class="pill">Ours — anonymised</span>' }));

    // variants
    rail.appendChild(el('span', { class: 'lab', style: 'display:block;font-size:.74rem;text-transform:uppercase;letter-spacing:.07em;color:var(--fg-2);margin:14px 0 5px', text: 'Paths (click to view, shift-click to set as comparison)' }));
    const vl = el('div', { class: 'variant-list' });
    s.variants.forEach((v, i) => {
      const isA = i === ST.variantA, isB = i === ST.variantB;
      vl.appendChild(el('button', {
        class: 'variant-btn', 'aria-pressed': isA ? 'true' : 'false',
        onclick: (e) => {
          if (e.shiftKey) ST.variantB = i; else ST.variantA = i;
          render();
        }
      }, [
        el('span', { class: 'vn', html: esc(v.name) + (isA ? '<span class="cmp-badge cmp-a">A</span>' : '') + (isB ? '<span class="cmp-badge cmp-b">B</span>' : '') }),
        el('span', { class: 'vnote', text: v.note || '' })
      ]));
    });
    rail.appendChild(vl);

    // market regime
    const reg = el('select', { onchange: (e) => { ST.regime = e.target.value; render(); } });
    Object.keys(CT.REGIMES).forEach((k) => reg.appendChild(el('option', {
      value: k, selected: k === ST.regime ? 'selected' : null, text: CT.REGIMES[k].label
    })));
    rail.appendChild(el('label', { class: 'fld', style: 'margin-top:18px' }, [
      el('span', { class: 'lab', text: 'Market regime (applies to every round after the first)' }), reg,
      el('span', { class: 'tiny muted', style: 'display:block;margin-top:4px', text: CT.REGIMES[ST.regime].note })
    ]));

    // exit value
    const st = runVariant(ST.variantA);
    const ev = exitValueFor(st);
    const maxExit = Math.max(ev * 4, CT.totalPreference(st) * 6, 1e8);
    const slider = el('input', {
      type: 'range', min: 0, max: 1000, value: Math.round(Math.sqrt(ev / maxExit) * 1000),
      oninput: (e) => {
        const f = e.target.value / 1000;
        ST.exitValue = f * f * maxExit;
        renderMain(); $('#exitLabel').textContent = F.money(ST.exitValue);
      }
    });
    rail.appendChild(el('label', { class: 'fld', style: 'margin-top:6px' }, [
      el('span', { class: 'lab', text: 'Exit value (equity value to distribute)' }),
      el('div', { class: 'num', id: 'exitLabel', style: 'font-size:1.1rem;margin-bottom:4px', text: F.money(ev) }),
      slider,
      el('span', { class: 'tiny muted', style: 'display:block;margin-top:3px', text: 'What the company sells for. Everything in the waterfall depends on this one number.' })
    ]));

    // assumptions
    const det = el('details', { class: 'disc', style: 'margin-top:14px' }, [el('summary', { text: 'Assumptions' })]);
    det.appendChild(el('label', { class: 'fld' }, [
      el('span', { class: 'lab', text: 'Common (409A) discount to preferred price: ' + F.pct(ST.fmvDiscount, 0) }),
      el('input', {
        type: 'range', min: 0, max: 60, value: ST.fmvDiscount * 100,
        oninput: (e) => { ST.fmvDiscount = e.target.value / 100; render(); }
      }),
      el('span', { class: 'tiny muted', text: 'Option strikes are set off the common price, which is marked below the preferred price. This is why a flat round can still leave options underwater.' })
    ]));
    const pp = el('label', { class: 'fld' }, [
      el('span', { class: 'lab', text: 'Preference stack order' }),
      el('div', { class: 'seg' }, [
        el('button', { 'aria-pressed': !ST.pariPassu ? 'true' : 'false', text: 'Stacked (later first)', onclick: () => { ST.pariPassu = false; render(); } }),
        el('button', { 'aria-pressed': ST.pariPassu ? 'true' : 'false', text: 'Pari passu', onclick: () => { ST.pariPassu = true; render(); } })
      ])
    ]);
    det.appendChild(pp);
    rail.appendChild(det);
    rail.appendChild(roundEditor());

    rail.appendChild(el('div', { class: 'footer', style: 'margin-top:24px' }, [
      el('p', { class: 'tiny', html: 'Directional model for teaching, not a substitute for your cap table or for counsel. Nothing here leaves your browser.' }),
      el('button', {
        class: 'tiny', style: 'margin-top:6px', text: 'Toggle light / dark',
        onclick: () => {
          const cur = document.documentElement.getAttribute('data-theme');
          const next = cur === 'dark' ? 'light' : cur === 'light' ? 'dark'
            : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'light' : 'dark');
          document.documentElement.setAttribute('data-theme', next);
          render();
        }
      })
    ]));
  }

  /* -------------------------------------------------------------------------
     ROUND EDITOR
     Every scenario is a starting point, not a fixed exhibit. This edits the
     currently-selected path in place; the edit is remembered per path so you can
     flip between A and B without losing it. "Reset" restores the shipped numbers.
  ------------------------------------------------------------------------- */
  function roundEditor() {
    const key = variantKey(ST.variantA);
    const scn = ST.edits[key] ? ST.edits[key] : JSON.parse(JSON.stringify(scenario().variants[ST.variantA].scn));
    const det = el('details', { class: 'disc' }, [
      el('summary', { html: 'Edit this path&rsquo;s numbers' + (ST.edits[key] ? ' <span class="pill" style="border-color:var(--blue);color:var(--blue)">edited</span>' : '') })
    ]);
    det.appendChild(el('p', { class: 'tiny muted', text: 'Change anything. The whole tool recomputes, including the ledger, the waterfall and the attrition model.' }));

    const commit = () => {
      ST.edits[key] = scn;
      render();
      const d = $('#rail details.disc:last-of-type');
      if (d) d.open = true;
    };
    const numField = (label, get, set, step, help) => el('label', { class: 'fld', style: 'margin-bottom:8px' }, [
      el('span', { class: 'lab', style: 'text-transform:none;letter-spacing:0', text: label }),
      el('input', {
        type: 'number', value: get(), step: step || 1,
        onchange: (e) => { set(parseFloat(e.target.value)); commit(); }
      }),
      help ? el('span', { class: 'tiny muted', text: help }) : null
    ]);

    // founders + initial pool
    det.appendChild(el('h4', { style: 'margin:10px 0 4px;font-size:.8rem', text: 'Starting point' }));
    (scn.founders || []).forEach((f, i) => det.appendChild(
      numField(f.name + ' shares', () => f.shares, (v) => (scn.founders[i].shares = v), 100000)
    ));
    if (scn.initialPool != null) det.appendChild(
      numField('Initial unissued pool (shares)', () => scn.initialPool, (v) => (scn.initialPool = v), 100000)
    );

    (scn.events || []).forEach((ev, i) => {
      if (ev.type === 'priced' || ev.type === 'recap') {
        det.appendChild(el('h4', { style: 'margin:14px 0 4px;font-size:.8rem', text: ev.name }));
        det.appendChild(numField('Amount raised ($)', () => ev.amount, (v) => (ev.amount = v), 250000));
        if (ev.preMoney != null) {
          det.appendChild(numField('Pre-money valuation ($)', () => ev.preMoney, (v) => (ev.preMoney = v), 1000000,
            'Post-money will be ' + F.money((ev.preMoney || 0) + (ev.amount || 0))));
        } else {
          det.appendChild(numField('Post-money valuation ($)', () => ev.postMoney, (v) => (ev.postMoney = v), 1000000,
            'Pre-money will be ' + F.money((ev.postMoney || 0) - (ev.amount || 0))));
        }
        det.appendChild(numField('Option pool target (% of post)', () => (ev.poolTargetPct || 0) * 100,
          (v) => (ev.poolTargetPct = v / 100), 1, '0 = no top-up'));
        det.appendChild(el('label', { class: 'fld', style: 'margin-bottom:8px' }, [
          el('span', { class: 'lab', style: 'text-transform:none;letter-spacing:0', text: 'Pool taken' }),
          el('div', { class: 'seg' }, [
            el('button', { 'aria-pressed': (ev.poolTiming || 'pre') === 'pre' ? 'true' : 'false', text: 'Pre-money', onclick: () => { ev.poolTiming = 'pre'; commit(); } }),
            el('button', { 'aria-pressed': ev.poolTiming === 'post' ? 'true' : 'false', text: 'Post-money', onclick: () => { ev.poolTiming = 'post'; commit(); } })
          ])
        ]));
        det.appendChild(numField('Liquidation preference multiple', () => ev.prefMultiple != null ? ev.prefMultiple : 1,
          (v) => (ev.prefMultiple = v), 0.5, '1 = 1x, the market standard'));
        det.appendChild(el('label', { class: 'fld', style: 'margin-bottom:8px' }, [
          el('span', { class: 'lab', style: 'text-transform:none;letter-spacing:0', text: 'Participation' }),
          el('div', { class: 'seg' }, [
            el('button', { 'aria-pressed': !ev.participating ? 'true' : 'false', text: 'Non-participating', onclick: () => { ev.participating = false; commit(); } }),
            el('button', { 'aria-pressed': ev.participating ? 'true' : 'false', text: 'Participating', onclick: () => { ev.participating = true; commit(); } })
          ])
        ]));
        const adSel = el('select', { onchange: (e) => { ev.antiDilution = e.target.value; commit(); } });
        [['none', 'No anti-dilution'], ['bbwa', 'Broad-based weighted average'],
          ['nbwa', 'Narrow-based weighted average'], ['ratchet', 'Full ratchet']]
          .forEach(([v, l]) => adSel.appendChild(el('option', { value: v, selected: (ev.antiDilution || 'none') === v ? 'selected' : null, text: l })));
        det.appendChild(el('label', { class: 'fld', style: 'margin-bottom:8px' }, [
          el('span', { class: 'lab', style: 'text-transform:none;letter-spacing:0', text: 'Anti-dilution held by this round' }), adSel
        ]));
        det.appendChild(el('label', { class: 'fld', style: 'margin-bottom:8px' }, [
          el('span', { class: 'lab', style: 'text-transform:none;letter-spacing:0', text: 'Pay-to-play' }),
          el('div', { class: 'seg' }, [
            el('button', { 'aria-pressed': !ev.payToPlay ? 'true' : 'false', text: 'Off', onclick: () => { ev.payToPlay = false; commit(); } }),
            el('button', { 'aria-pressed': ev.payToPlay ? 'true' : 'false', text: 'On', onclick: () => { ev.payToPlay = true; commit(); } })
          ])
        ]));
      } else if (ev.type === 'safe') {
        det.appendChild(el('h4', { style: 'margin:14px 0 4px;font-size:.8rem', text: ev.name + ' (convertible)' }));
        det.appendChild(numField('Amount ($)', () => ev.amount, (v) => (ev.amount = v), 100000));
        if (ev.capType !== 'uncapped') det.appendChild(numField('Valuation cap ($)', () => ev.cap, (v) => (ev.cap = v), 1000000));
        const cs = el('select', { onchange: (e) => { ev.capType = e.target.value; commit(); } });
        [['post', 'Post-money cap (today’s standard)'], ['pre', 'Pre-money cap'], ['uncapped', 'Uncapped']]
          .forEach(([v, l]) => cs.appendChild(el('option', { value: v, selected: ev.capType === v ? 'selected' : null, text: l })));
        det.appendChild(el('label', { class: 'fld', style: 'margin-bottom:8px' }, [
          el('span', { class: 'lab', style: 'text-transform:none;letter-spacing:0', text: 'Cap type' }), cs
        ]));
        det.appendChild(numField('Discount to the round price (%)', () => (ev.discount || 0) * 100,
          (v) => (ev.discount = v / 100), 5, '0 = no discount'));
      } else if (ev.type === 'grant') {
        det.appendChild(el('h4', { style: 'margin:14px 0 4px;font-size:.8rem', text: ev.name + ' (option grant)' }));
        if (ev.pctOfFd != null) det.appendChild(numField('Size (% of fully diluted)', () => ev.pctOfFd * 100, (v) => (ev.pctOfFd = v / 100), 0.5));
        det.appendChild(numField('People in this tranche', () => ev.headcount || 0, (v) => (ev.headcount = v), 1,
          'Drives the attrition model'));
      } else if (ev.type === 'nonDilutive') {
        det.appendChild(el('h4', { style: 'margin:14px 0 4px;font-size:.8rem', text: ev.name + ' (non-dilutive)' }));
        det.appendChild(numField('Amount ($)', () => ev.amount, (v) => (ev.amount = v), 1000000));
        if (ev.kind === 'revolver') det.appendChild(numField('Times recycled', () => ev.recycleTimes || 1, (v) => (ev.recycleTimes = v), 1,
          'Draw, prove the asset, repay from construction financing, redeploy'));
      }
    });

    det.appendChild(el('button', {
      style: 'margin-top:12px', text: 'Reset this path to the shipped numbers',
      onclick: () => { delete ST.edits[key]; render(); }
    }));
    return det;
  }

  /* =========================================================================
     TABS
  ========================================================================= */
  const TABS = [
    ['primer', 'Start here'],
    ['river', 'Ownership river'],
    ['ledger', 'Round ledger'],
    ['options', 'Options & strikes'],
    ['attrition', 'Attrition'],
    ['waterfall', 'Exit waterfall'],
    ['returns', 'Returns'],
    ['compare', 'Compare A/B'],
    ['capital', 'Capital & proof'],
    ['price', 'Max defensible price'],
    ['glossary', 'Glossary']
  ];

  function render() {
    renderRail();
    const tabs = $('#tabs');
    tabs.innerHTML = '';
    const toggle = el('div', { class: 'view-toggle' }, [
      el('button', { 'aria-selected': ST.view === 'page' ? 'true' : 'false', text: 'One page', onclick: () => { ST.view = 'page'; render(); window.scrollTo({ top: 0 }); } }),
      el('button', { 'aria-selected': ST.view === 'tabs' ? 'true' : 'false', text: 'Tabs', onclick: () => { ST.view = 'tabs'; render(); window.scrollTo({ top: 0 }); } })
    ]);
    tabs.appendChild(toggle);
    TABS.forEach(([k, label]) => tabs.appendChild(el('button', {
      'aria-selected': ST.view === 'tabs' && ST.tab === k ? 'true' : 'false', text: label,
      onclick: () => {
        if (ST.view === 'page') {
          const sec = document.getElementById('sec-' + k);
          if (sec) sec.scrollIntoView({ behavior: 'smooth' });
        } else {
          ST.tab = k; render(); window.scrollTo({ top: 0 });
        }
      }
    })));
    renderMain();
  }

  const TAB_FNS = {
    primer: tabPrimer, river: tabRiver, ledger: tabLedger, options: tabOptions,
    attrition: tabAttrition, waterfall: tabWaterfall, returns: tabReturns,
    compare: tabCompare, capital: tabCapital, price: tabPrice, glossary: tabGlossary
  };

  function scenarioHeader(s) {
    const hdr = el('div', { class: 'card' }, [
      el('h2', { html: s.num + '. ' + esc(s.name) + (s.source && s.source !== 'generic' ? ' <span class="muted">(' + esc(s.source) + ')</span>' : '') }),
      el('p', { class: 'card-note strong', text: s.headline }),
      el('p', { html: withDfns(esc(s.variants[ST.variantA].name)) + ' — ' + esc(s.variants[ST.variantA].note || '') })
    ]);
    bindDfns(hdr);
    return hdr;
  }

  function renderMain() {
    const m = $('#panel');
    const scrollY = window.scrollY;
    m.innerHTML = '';
    const st = runVariant(ST.variantA);
    const s = scenario();

    if (ST.view === 'page') {
      TABS.forEach(([k, label]) => {
        const sec = el('section', { class: 'page-section', id: 'sec-' + k });
        sec.appendChild(el('h2', { class: 'section-title', text: label }));
        if (k === 'river') sec.appendChild(scenarioHeader(s));
        TAB_FNS[k](sec, st, s);
        m.appendChild(sec);
      });
      bindDfns(m);
      window.scrollTo({ top: scrollY });
      return;
    }

    if (ST.tab !== 'primer' && ST.tab !== 'glossary') {
      m.appendChild(scenarioHeader(s));
    }

    TAB_FNS[ST.tab](m, st, s);
    bindDfns(m);
  }

  /* =========================================================================
     TAB: PRIMER — the conceptual spine, in plain language
  ========================================================================= */
  function tabPrimer(m) {
    const c = el('div');
    c.innerHTML = withDfns(`
<div class="card">
  <h2>What this tool is for</h2>
  <p>Every other cap table tool answers one of two questions: <em>what do I own now</em>
  (Carta, Pulley — systems of record) or <em>what do I get at an exit</em> (waterfall
  calculators). This one answers a third: <strong>how do two different price paths for the
  same company diverge over time, and who bears the difference?</strong></p>
  <div class="thesis"><strong>The thesis:</strong> price alone does not punish you.
  <em>Needing to re-price</em> punishes you — and the punishment arrives as terms, not as
  valuation. That claim is falsifiable, and every scenario here either supports it or
  shows you where it breaks.</div>
</div>

<div class="card">
  <h2>The six mechanisms, and what each one is for</h2>
  <p class="card-note">These are not six things to memorise. They are the six places where
  money actually moves. Every scenario in this tool is one or more of them.</p>

  <h3>1. Dilution compounds, and it compounds on round <em>count</em></h3>
  <p>Each round you keep <span class="num">(1 − amount raised ÷ post-money)</span> of what you had.
  Across rounds those factors multiply. Ten rounds at 20% each leaves you
  <span class="num">0.8<sup>10</sup> = 10.7%</span>. Four rounds at 20% leaves
  <span class="num">41%</span>. A founder who negotiates 25% better on every one of ten
  rounds still ends up behind a founder who did four rounds at market. <strong>The number
  of rounds dominates the price of each round, and it is not close.</strong></p>

  <h3>2. The same dollars at a lower price cut deeper</h3>
  <p>$5M at a $50M post-money sells 10% of the company. The same $5M at $30M post sells
  16.7%. This is the mechanical reason a down round hurts: you are selling the same amount
  of cash for more of the company.</p>

  <h3>3. Terms, not price, do most of the damage</h3>
  <p>Two terms in particular. An <dfn data-g="option pool">option pool</dfn> taken
  "pre-money" means the shares set aside for future employees are created <em>before</em> the
  price is calculated — which lowers the price per share, hands the new investor more shares
  for the same cheque, and makes the founders pay for the entire pool alone. A
  <dfn data-g="ratchet">ratchet</dfn> is a promise to an earlier investor that if you ever
  sell shares cheaper than they paid, they retroactively get more shares for free — paid for
  by everyone who does not have the same protection. Neither of these is the valuation.
  Both can move founder ownership by more than the valuation does.</p>

  <h3>4. Option strikes are frozen; the company's value is not</h3>
  <p>You raise money to hire people. You pay those people partly in options, struck at the
  <dfn data-g="409A">409A</dfn> value on the day they join. That strike never changes. If the
  next round is lower, their options are <dfn data-g="underwater">underwater</dfn> — worth
  exactly zero — and the people you raised the money to hire have no financial reason to
  stay. This is the mechanism the whole tool was built around, and no other tool computes it,
  because no other tool tracks when each grant was struck.</p>

  <h3>5. At an exit, the preference stack gets paid before you do</h3>
  <p>Investors hold a <dfn data-g="liquidation preference">liquidation preference</dfn>: their
  money back before common gets anything. Those preferences accumulate round after round, and
  they do not shrink when the valuation falls. A company can sell for a headline number that
  sounds like a success while the founders and employees receive nothing. The press release
  never shows this. The waterfall tab does.</p>

  <h3>6. Equity is only one way to pay for de-risking</h3>
  <p>The prior question to "at what price" is "how much of this do I have to fund with equity
  at all?" Grants, project debt, revolving development facilities, and a strategic partner's
  in-kind contribution all buy progress without issuing shares. For anything capital-intensive
  this lever is worth more than any price negotiation, because it removes rounds instead of
  repricing them.</p>
</div>

<div class="card">
  <h2>Is this how founders should think about pricing their rounds?</h2>
  <p>Partly. Here is the honest version, because the tempting answer — "always raise low" —
  is wrong.</p>
  <p>A higher price is <strong>strictly better</strong> if you never have to come back to the
  market at a lower one. That is not a rare case: a company that reaches break-even, or that
  only ever intends to raise once or twice more, should take the maximum price available. The
  tool has scenarios for exactly this, and on those paths the aggressive price wins clearly.</p>
  <p>A higher price is <strong>a bet</strong> the moment you will need to raise again while
  still losing money. What you are betting on is not your own execution — it is that the
  market is paying the same multiples in eighteen months. Historically, at this point in a
  cycle, the base rate is a substantial correction.</p>
  <p>So the variable is not the price. <strong>It is your dependency on the next round.</strong>
  Price the round so that the option not to raise survives a bad market. And because you
  cannot know the future, do not forecast — stress-test. The <em>Max defensible price</em> tab
  turns the unknowable question into a bounded one you can compute from your own plan.</p>
  <div class="callout">
    <h4>The asymmetry that makes this a decision rule</h4>
    <p style="margin:0">If you take a defensible price and did not need the round, you gave up a
    few points of dilution — recoverable. If you take an aggressive price and <em>did</em> need
    the round, you get underwater options, senior departures, and possibly a recapitalisation.
    Three of the four cells are fine and one is catastrophic. Under genuine uncertainty you
    should be biased toward the price you can <em>defend</em>, not the price you can
    <em>get</em> — not because low prices are virtuous, but because the loss function is lopsided.</p>
  </div>
</div>

<div class="card">
  <h2>How to use it</h2>
  <p>Pick a scenario on the left. Each one has two to five <strong>paths</strong> that differ in
  exactly one decision, so any difference you see is attributable to that decision and nothing
  else. Click a path to view it; shift-click a second one to set it as the comparison, then open
  <em>Compare A/B</em>.</p>
  <p>Then change the <strong>market regime</strong>. Most scenarios reverse their conclusion
  between "flat market" and "−50% correction". That reversal is the entire argument.</p>
  <p>If a number looks wrong or surprising, open the <strong>Round ledger</strong>. Every round
  shows its arithmetic line by line with the inputs substituted in. Dotted-underlined words have
  definitions on hover.</p>
</div>`);
    m.appendChild(c);
  }

  /* =========================================================================
     TAB: OWNERSHIP RIVER
  ========================================================================= */
  function tabRiver(m, st) {
    const card = el('div', { class: 'card' });
    card.appendChild(el('h2', { text: 'Ownership river' }));
    card.appendChild(el('p', {
      class: 'card-note',
      text: 'Every band is a holder. The x-axis is each event in order, not calendar time. ' +
        'Hover any band to see the exact share count, the percentage, and the arithmetic behind it.'
    }));
    card.appendChild(el('div', { class: 'seg', style: 'max-width:320px;margin-bottom:14px' }, [
      el('button', { 'aria-pressed': ST.riverMode === 'pct' ? 'true' : 'false', text: 'Percentage of fully diluted', onclick: () => { ST.riverMode = 'pct'; renderMain(); } }),
      el('button', { 'aria-pressed': ST.riverMode === 'shares' ? 'true' : 'false', text: 'Absolute share counts', onclick: () => { ST.riverMode = 'shares'; renderMain(); } })
    ]));
    card.appendChild(riverChart(st));
    m.appendChild(card);

    // final table
    const fd = CT.fdShares(st);
    const rows = st.holders.slice().sort((a, b) => b.shares - a.shares);
    const t = el('table');
    t.appendChild(el('thead', {}, [el('tr', {}, [
      el('th', { text: 'Holder' }), el('th', { text: 'Type' }),
      el('th', { class: 'num', text: 'Shares' }), el('th', { class: 'num', text: '% fully diluted' }),
      el('th', { class: 'num', text: 'Invested' }), el('th', { class: 'num', text: 'Strike' })
    ])]));
    const tb = el('tbody');
    let si = 0;
    rows.forEach((h) => {
      const col = holderColor(h, h.cls === 'preferred' || h.cls === 'common' ? si++ : 0);
      const tr = el('tr', {}, [
        el('td', { html: '<span class="swatch" style="background:' + col + '"></span>' + esc(h.name) }),
        el('td', { text: clsLabel(h) }),
        el('td', { class: 'num', text: F.shares(h.shares) }),
        el('td', { class: 'num', text: F.pct(h.shares / fd) }),
        el('td', { class: 'num', text: h.invested ? F.money(h.invested) : '—' }),
        el('td', { class: 'num', text: h.strike != null ? F.pps(h.strike) : '—' })
      ]);
      hoverable(tr, () => '<b>' + esc(h.name) + '</b><br><span class="tk">' +
        F.pct(h.shares / fd) + ' = ' + F.shares(h.shares) + ' ÷ ' + F.shares(fd) + '</span>' +
        '<br>fully diluted denominator includes the ' + F.shares(poolSh(st)) + '-share unissued pool');
      tb.appendChild(tr);
    });
    tb.appendChild(el('tr', { class: 'total' }, [
      el('td', { text: 'Total fully diluted' }), el('td', {}),
      el('td', { class: 'num', text: F.shares(fd) }), el('td', { class: 'num', text: '100.00%' }),
      el('td', { class: 'num', text: F.money(st.rounds.reduce((a, r) => a + r.amount, 0)) }), el('td', {})
    ]));
    t.appendChild(tb);
    m.appendChild(el('div', { class: 'card' }, [
      el('h3', { text: 'Final cap table' }),
      el('p', { class: 'card-note', text: 'Percentages are always shares ÷ total fully diluted shares. Hover a row to see that division written out.' }),
      el('div', { class: 'scroll-x' }, [t])
    ]));
  }
  const poolSh = (st) => (st.holders.find((h) => h.cls === 'pool') || { shares: 0 }).shares;
  function clsLabel(h) {
    if (h.cls === 'founder') return 'Founder / common';
    if (h.cls === 'employee') return 'Employee options';
    if (h.cls === 'pool') return 'Unissued pool';
    if (h.cls === 'preferred') return 'Preferred';
    if (h.strippedFrom) return 'Common (stripped)';
    return 'Common';
  }

  function riverChart(st) {
    const W = 900, H = 380, L = 54, R = 168, T = 14, B = 74;
    const tl = st.timeline;
    const iw = W - L - R, ih = H - T - B;
    // stable holder ordering: founders, employees, pool, then investors by first appearance
    const order = [];
    tl.forEach((t) => t.holders.forEach((h) => { if (order.indexOf(h.id) < 0) order.push(h.id); }));
    const meta = {};
    st.holders.forEach((h) => (meta[h.id] = h));
    const rank = (id) => {
      const h = meta[id] || {};
      if (h.cls === 'founder') return 0;
      if (h.cls === 'employee') return 1;
      if (h.cls === 'pool') return 2;
      return 3 + order.indexOf(id) / 1000;
    };
    const ids = order.slice().sort((a, b) => rank(a) - rank(b));
    let si = 0;
    const colorOf = {};
    ids.forEach((id) => {
      const h = meta[id] || { cls: 'preferred', name: id };
      colorOf[id] = holderColor(h, (h.cls === 'preferred' || h.cls === 'common') ? si++ : 0);
    });

    const maxFd = Math.max.apply(null, tl.map((t) => t.fd));
    const x = (i) => L + (tl.length === 1 ? iw / 2 : (i / (tl.length - 1)) * iw);
    const yOf = (v) => T + ih - v * ih;

    const g = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img' });
    // axes
    const ticks = ST.riverMode === 'pct' ? [0, .25, .5, .75, 1] : [0, .25, .5, .75, 1];
    ticks.forEach((v) => {
      g.appendChild(svg('line', { x1: L, x2: L + iw, y1: yOf(v), y2: yOf(v), stroke: CSSV('--line'), 'stroke-width': 1 }));
      g.appendChild(svg('text', {
        x: L - 8, y: yOf(v) + 4, 'text-anchor': 'end', 'font-size': 10, fill: CSSV('--fg-3'),
        text: ST.riverMode === 'pct' ? Math.round(v * 100) + '%' : F.shares(v * maxFd)
      }));
    });

    // stacked bands
    const stackAt = {};
    tl.forEach((t, i) => {
      const denom = ST.riverMode === 'pct' ? t.fd : maxFd;
      let acc = 0;
      stackAt[i] = {};
      ids.forEach((id) => {
        const h = t.holders.find((z) => z.id === id);
        const v = h ? h.shares / denom : 0;
        stackAt[i][id] = [acc, acc + v];
        acc += v;
      });
    });
    ids.forEach((id) => {
      let d = '';
      tl.forEach((t, i) => { d += (i ? 'L' : 'M') + x(i) + ',' + yOf(stackAt[i][id][1]); });
      for (let i = tl.length - 1; i >= 0; i--) d += 'L' + x(i) + ',' + yOf(stackAt[i][id][0]);
      d += 'Z';
      const h = meta[id] || {};
      const path = svg('path', {
        d, fill: colorOf[id], 'fill-opacity': h.cls === 'pool' ? 0.45 : 0.85,
        stroke: CSSV('--bg'), 'stroke-width': 0.75
      });
      path.style.cursor = 'crosshair';
      hoverable(path, () => {
        const last = tl[tl.length - 1].holders.find((z) => z.id === id);
        const fd = tl[tl.length - 1].fd;
        if (!last) return esc(h.name || id);
        return '<b>' + esc(last.name) + '</b><br><span class="tk">' + F.pct(last.pct) + ' = ' +
          F.shares(last.shares) + ' ÷ ' + F.shares(fd) + '</span>' +
          (h.cls === 'pool' ? '<br>Unissued — nobody owns this yet, but it counts in the denominator.' : '') +
          (h.strike != null ? '<br>strike ' + F.pps(h.strike) : '');
      });
      g.appendChild(path);
    });

    // event markers
    tl.forEach((t, i) => {
      const isRound = t.meta && (t.meta.kind === 'priced' || t.meta.kind === 'recap');
      const col = t.meta && t.meta.isDown ? CSSV('--red') : isRound ? CSSV('--fg') : CSSV('--fg-3');
      g.appendChild(svg('line', {
        x1: x(i), x2: x(i), y1: T, y2: T + ih,
        stroke: col, 'stroke-width': isRound ? 1 : 0.5,
        'stroke-dasharray': isRound ? null : '2,3', 'stroke-opacity': isRound ? 0.5 : 0.35
      }));
      const lab = svg('text', {
        x: x(i), y: T + ih + 14, 'text-anchor': 'end', 'font-size': 10,
        fill: t.meta && t.meta.isDown ? CSSV('--red') : CSSV('--fg-2'),
        transform: 'rotate(-38,' + x(i) + ',' + (T + ih + 14) + ')',
        text: t.label.length > 26 ? t.label.slice(0, 25) + '…' : t.label
      });
      g.appendChild(lab);
      if (t.meta && t.meta.isDown) {
        g.appendChild(svg('circle', { cx: x(i), cy: T - 4, r: 3, fill: CSSV('--red') }));
      }
    });

    // right-hand direct labels (no legend hunting)
    const finals = ids.map((id) => {
      const h = tl[tl.length - 1].holders.find((z) => z.id === id);
      return { id, pct: h ? h.pct : 0, name: h ? h.name : id, mid: (stackAt[tl.length - 1][id][0] + stackAt[tl.length - 1][id][1]) / 2 };
    }).filter((f) => f.pct > 0.012);
    let lastY = -99;
    finals.sort((a, b) => b.mid - a.mid).forEach((f) => {
      let y = yOf(f.mid) + 3;
      if (y - lastY < 12) y = lastY + 12;
      lastY = y;
      g.appendChild(svg('text', {
        x: L + iw + 8, y, 'font-size': 10.5, fill: colorOf[f.id],
        text: (f.name.length > 22 ? f.name.slice(0, 21) + '…' : f.name) + '  ' + F.pct(f.pct, 1)
      }));
    });

    g.appendChild(svg('text', {
      x: L, y: H - 6, 'font-size': 10, fill: CSSV('--fg-3'),
      text: ST.riverMode === 'pct'
        ? 'Share of fully diluted, at each event. Red dot = down round.'
        : 'Absolute shares. The total grows as shares are issued — this is why percentages fall even when nobody sells anything.'
    }));
    return g;
  }

  /* =========================================================================
     TAB: ROUND LEDGER — the anti-leap-of-logic panel
  ========================================================================= */
  function tabLedger(m, st) {
    const intro = el('div', { class: 'card' }, [
      el('h2', { text: 'Round ledger' }),
      el('p', { class: 'card-note', html: 'Every round, step by step, with the arithmetic written out and the actual inputs substituted in. If a number anywhere else in this tool looks wrong, it should be explainable from here. Steps in red are the ones that cost someone money without changing the headline valuation.' })
    ]);
    m.appendChild(intro);

    if (!st.rounds.length) m.appendChild(el('p', { class: 'muted', text: 'No priced rounds in this path yet.' }));

    st.rounds.forEach((r) => {
      const tag = r.isDown ? 'DOWN ROUND' : r.isFlat ? 'FLAT' : r.prevPps ? 'UP ROUND' : 'FIRST PRICED ROUND';
      const tagCol = r.isDown ? 'var(--red)' : r.prevPps && !r.isFlat ? 'var(--green)' : 'var(--fg-2)';
      const body = el('div', { class: 'ledger-body' });
      r.steps.forEach((s) => {
        body.appendChild(el('div', { class: 'step' + (s.hero ? ' hero' : '') + (s.warn ? ' warn' : '') }, [
          el('div', { class: 'k', text: s.k }),
          el('div', { class: 'v', html: withDfns(esc(s.v)) })
        ]));
      });
      // who lost what
      if (r.deltas.length) {
        const t = el('table', { style: 'margin-top:10px' });
        t.appendChild(el('thead', {}, [el('tr', {}, [
          el('th', { text: 'Existing holder' }),
          el('th', { class: 'num', text: 'Shares before' }),
          el('th', { class: 'num', text: 'Shares after' }),
          el('th', { class: 'num', text: '% before' }),
          el('th', { class: 'num', text: '% after' }),
          el('th', { class: 'num', text: 'Change' })
        ])]));
        const tb = el('tbody');
        r.deltas.slice().sort((a, b) => b.pctBefore - a.pctBefore).forEach((d) => {
          const ch = d.pctAfter - d.pctBefore;
          tb.appendChild(el('tr', {}, [
            el('td', { text: d.name }),
            el('td', { class: 'num', text: F.shares(d.sharesBefore) }),
            el('td', { class: 'num', text: F.shares(d.sharesAfter) + (d.sharesAfter > d.sharesBefore + 1 ? ' ↑' : '') }),
            el('td', { class: 'num', text: F.pct(d.pctBefore) }),
            el('td', { class: 'num', text: F.pct(d.pctAfter) }),
            el('td', { class: 'num ' + (ch >= 0 ? 'up' : 'down'), text: (ch >= 0 ? '+' : '') + F.pct(ch) })
          ]));
        });
        t.appendChild(tb);
        body.appendChild(el('div', {}, [
          el('h4', { style: 'margin:14px 0 4px', text: 'Who lost what in this round' }),
          el('p', { class: 'tiny muted', text: 'Share counts only rise when someone is issued new shares — anti-dilution or a pool top-up. Percentages fall because the denominator grew.' }),
          el('div', { class: 'scroll-x' }, [t])
        ]));
      }
      const head = el('div', { class: 'ledger-head' }, [
        el('span', { class: 'rname', text: r.name }),
        el('span', { class: 'rtag', style: 'color:' + tagCol, text: tag }),
        el('span', { class: 'small muted num', text: F.money(r.amount) + ' at ' + F.money(r.preMoney) + ' pre / ' + F.money(r.postMoney) + ' post' }),
        el('span', { class: 'small num', style: 'color:' + tagCol, text: r.priceChange != null ? (r.priceChange >= 0 ? '+' : '') + F.pct(r.priceChange, 0) + ' price/share' : '' }),
        el('span', { class: 'tiny muted', style: 'margin-left:auto', text: 'month ' + r.months })
      ]);
      const wrapEl = el('div', { class: 'ledger-round' }, [head, body]);
      head.addEventListener('click', () => {
        body.style.display = body.style.display === 'none' ? '' : 'none';
      });
      m.appendChild(wrapEl);
    });

    // non-priced events
    if (st.log.length) {
      const c = el('div', { class: 'card' }, [
        el('h3', { text: 'Everything else that happened' }),
        el('p', { class: 'card-note', text: 'Events that do not price the company: convertibles issued, grants, pool top-ups, secondaries, and non-dilutive capital.' })
      ]);
      st.log.forEach((l) => c.appendChild(el('p', { class: 'small', html: '<span class="muted num">m' + l.months + '</span> &nbsp;' + withDfns(esc(l.text)) })));
      m.appendChild(c);
    }
  }

  /* =========================================================================
     TAB: OPTIONS & STRIKES
  ========================================================================= */
  function tabOptions(m, st) {
    const tl = CT.optionTimeline(st);
    const worst = tl.worst;
    const oaNow = CT.optionAnalysis(st);
    const oaWorst = CT.optionAnalysis(st, worst ? worst.fmv : st.fmv);

    m.appendChild(el('div', { class: 'card' }, [
      el('h2', { text: 'Options and strike prices' }),
      el('p', { class: 'card-note', html: withDfns('An option\'s strike price is frozen on the day it is granted, at that day\'s 409A common value. The company\'s value is not frozen. When the value falls below the strike, the option is worth exactly zero — and the person holding it knows it.') }),
      statBlock([
        ['% of granted options underwater', F.pct(oaWorst.pctUnderwater, 0), 'at the worst point in this path', oaWorst.pctUnderwater > 0.5 ? 'down' : ''],
        ['People affected', oaWorst.headcountAffected + ' of ' + oaWorst.headcountTotal, 'holding underwater grants', oaWorst.headcountAffected ? 'down' : ''],
        ['% underwater at the end', F.pct(oaNow.pctUnderwater, 0), 'after any later recovery', ''],
        ['Paper value of all grants now', F.money(oaNow.paperValue), 'intrinsic value at the final 409A', '']
      ])
    ]));

    if (worst && worst.pctUnderwater > 0 && oaNow.pctUnderwater < worst.pctUnderwater) {
      m.appendChild(el('div', { class: 'callout warn' }, [
        el('h4', { text: 'The end state hides the damage' }),
        el('p', {
          style: 'margin:0',
          text: 'At "' + worst.label + '" ' + F.pct(worst.pctUnderwater, 0) +
            ' of granted options were underwater. By the end of this path only ' +
            F.pct(oaNow.pctUnderwater, 0) + ' are. But people leave at the bad moment ' +
            'and they do not come back when the share price recovers two years later — so the ' +
            'attrition model uses the worst point, not the last one.'
        })
      ]));
    }

    m.appendChild(el('div', { class: 'card' }, [
      el('h3', { text: 'Price per share, and every strike price against it' }),
      el('p', { class: 'card-note', text: 'The solid line is the preferred price each round. The dashed line is the common (409A) value that strikes are set from. Each horizontal bar is one grant tranche, drawn at its strike — red where it sits above the common value.' }),
      strikeChart(st, tl)
    ]));

    // per-tranche table
    const t = el('table');
    t.appendChild(el('thead', {}, [el('tr', {}, [
      el('th', { text: 'Grant tranche' }), el('th', { text: 'Seniority' }),
      el('th', { class: 'num', text: 'People' }), el('th', { class: 'num', text: 'Shares' }),
      el('th', { class: 'num', text: 'Strike' }), el('th', { class: 'num', text: 'Worst 409A seen' }),
      el('th', { class: 'num', text: 'Final 409A' }), el('th', { text: 'Status at the worst point' })
    ])]));
    const tb = el('tbody');
    oaWorst.tranches.forEach((tr, i) => {
      const now = oaNow.tranches[i];
      tb.appendChild(el('tr', {}, [
        el('td', { text: tr.name }),
        el('td', { text: tr.tier === 'exec' ? 'Executive' : tr.tier === 'senior' ? 'Senior' : 'Staff' }),
        el('td', { class: 'num', text: tr.headcount || '—' }),
        el('td', { class: 'num', text: F.shares(tr.shares) }),
        el('td', { class: 'num', text: F.pps(tr.strike) }),
        el('td', { class: 'num', text: F.pps(tr.fmv) }),
        el('td', { class: 'num', text: F.pps(now.fmv) }),
        el('td', {
          class: tr.underwater ? 'down' : 'up',
          text: tr.underwater
            ? 'Underwater by ' + F.pps(tr.strike - tr.fmv) + '/share — worth $0'
            : 'In the money, ' + F.pps(tr.spread) + '/share of value'
        })
      ]));
    });
    t.appendChild(tb);
    m.appendChild(el('div', { class: 'card' }, [
      el('h3', { text: 'Grant tranches' }),
      el('p', { class: 'card-note', text: 'This is the table no other cap table tool produces, because none of them record when each grant was struck. It is the whole reason a valuation decision is also a retention decision.' }),
      el('div', { class: 'scroll-x' }, [t])
    ]));
  }

  function strikeChart(st, tl) {
    const W = 900, H = 320, L = 68, R = 120, T = 16, B = 66;
    const iw = W - L - R, ih = H - T - B;
    const pts = tl.points;
    const vals = [];
    pts.forEach((p) => { if (p.pps) vals.push(p.pps); if (p.fmv) vals.push(p.fmv); p.grants.forEach((g) => vals.push(g.strike)); });
    const maxV = Math.max.apply(null, vals.concat([0.01])) * 1.12;
    const x = (i) => L + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw);
    const y = (v) => T + ih - (v / maxV) * ih;

    const g = svg('svg', { viewBox: '0 0 ' + W + ' ' + H });
    [0, .25, .5, .75, 1].forEach((f) => {
      g.appendChild(svg('line', { x1: L, x2: L + iw, y1: y(maxV * f), y2: y(maxV * f), stroke: CSSV('--line') }));
      g.appendChild(svg('text', { x: L - 8, y: y(maxV * f) + 4, 'text-anchor': 'end', 'font-size': 10, fill: CSSV('--fg-3'), text: F.pps(maxV * f) }));
    });

    // grant strike bars, spanning from grant point to the end
    const P = PALETTE();
    const seen = {};
    pts.forEach((p, i) => {
      p.grants.forEach((gr) => {
        if (seen[gr.name]) return;
        seen[gr.name] = 1;
        const x1 = x(i), x2 = L + iw;
        const under = pts.some((q, j) => j >= i && q.fmv != null && gr.strike > q.fmv);
        const line = svg('line', {
          x1, x2, y1: y(gr.strike), y2: y(gr.strike),
          stroke: under ? P.down : P.up, 'stroke-width': 1.5, 'stroke-dasharray': '5,3', 'stroke-opacity': .9
        });
        hoverable(line, () => '<b>' + esc(gr.name) + '</b><br>strike <span class="tk">' + F.pps(gr.strike) +
          '</span><br>' + (under ? 'Goes underwater later in this path.' : 'Stays in the money throughout.'));
        g.appendChild(line);
        g.appendChild(svg('text', {
          x: x1 + 4, y: y(gr.strike) - 4, 'font-size': 9.5, fill: under ? P.down : P.up,
          text: gr.name + ' @ ' + F.pps(gr.strike)
        }));
      });
    });

    // pps + fmv lines
    ['pps', 'fmv'].forEach((key) => {
      let d = '', started = false;
      pts.forEach((p, i) => {
        if (p[key] == null) return;
        d += (started ? 'L' : 'M') + x(i) + ',' + y(p[key]); started = true;
      });
      if (!started) return;
      g.appendChild(svg('path', {
        d, fill: 'none', stroke: key === 'pps' ? CSSV('--fg') : CSSV('--fg-2'),
        'stroke-width': key === 'pps' ? 2 : 1.2, 'stroke-dasharray': key === 'fmv' ? '4,3' : null
      }));
      pts.forEach((p, i) => {
        if (p[key] == null) return;
        const c = svg('circle', {
          cx: x(i), cy: y(p[key]), r: key === 'pps' ? 3.2 : 2.2,
          fill: p.isDown && key === 'pps' ? CSSV('--red') : key === 'pps' ? CSSV('--fg') : CSSV('--fg-2')
        });
        hoverable(c, () => '<b>' + esc(p.label) + '</b><br>' +
          (key === 'pps' ? 'preferred price ' : 'common 409A ') + '<span class="tk">' + F.pps(p[key]) + '</span>' +
          '<br>' + F.pct(p.pctUnderwater, 0) + ' of granted options underwater here');
        g.appendChild(c);
      });
      g.appendChild(svg('text', {
        x: L + iw + 6, y: y(pts[pts.length - 1][key] || 0) + 4, 'font-size': 10,
        fill: key === 'pps' ? CSSV('--fg') : CSSV('--fg-2'),
        text: key === 'pps' ? 'preferred price' : 'common (409A)'
      }));
    });

    pts.forEach((p, i) => {
      if (!(p.kind === 'priced' || p.kind === 'recap')) return;
      g.appendChild(svg('text', {
        x: x(i), y: T + ih + 13, 'text-anchor': 'end', 'font-size': 9.5,
        fill: p.isDown ? CSSV('--red') : CSSV('--fg-2'),
        transform: 'rotate(-38,' + x(i) + ',' + (T + ih + 13) + ')',
        text: p.label.length > 24 ? p.label.slice(0, 23) + '…' : p.label
      }));
    });
    return g;
  }

  /* =========================================================================
     TAB: ATTRITION
  ========================================================================= */
  function tabAttrition(m, st) {
    const a = CT.attritionModel(st, ST.attrition);
    m.appendChild(el('div', { class: 'card' }, [
      el('h2', { text: 'What the down round does to the team' }),
      el('div', { class: 'callout warn' }, [
        el('h4', { text: 'Read this first: these are modelled numbers, not measured ones' }),
        el('p', {
          style: 'margin:0',
          html: 'Nobody has published a departure-rate curve for senior staff in the twelve months ' +
            'after a down round. The mechanism is asserted everywhere and measured nowhere. So this ' +
            'panel is a <strong>structural model with explicit assumptions you can change</strong>, ' +
            'not evidence. Its purpose is to make the assumption legible and arguable rather than ' +
            'buried. The research protocol that would actually test it is at the bottom of this tab.'
        })
      ]),
      statBlock([
        ['Senior 12-month departure rate', F.pct(a.seniorRate, 0), 'modelled, this path', a.seniorHazardRatio > 1.5 ? 'down' : ''],
        ['Baseline for comparison', F.pct(a.seniorBaselineRate, 0), 'no down round, same team', ''],
        ['Hazard ratio', a.seniorHazardRatio.toFixed(2) + '×', 'versus baseline', a.seniorHazardRatio > 1.5 ? 'down' : ''],
        ['Expected senior departures', a.seniorExpected.toFixed(1) + ' of ' + a.seniorHeadcount, 'people', ''],
        ['Lost execution', a.lostExecutionMonths.toFixed(0) + ' months', 'departures × replacement lag', '']
      ])
    ]));

    m.appendChild(el('div', { class: 'card' }, [
      el('h3', { text: 'How the number is built' }),
      el('p', { class: 'card-note', html: 'Three additive terms. No hidden factors. <span class="num">p = baseline + equity shock + narrative shock</span>' }),
      el('div', { class: 'gloss' }, [
        el('dt', { text: 'baseline' }),
        el('dd', { text: 'What this seniority tier does anyway in a normal year. Anchored loosely on Carta\'s finding that the average startup employee stays around two years, adjusted down for senior people who move less often.' }),
        el('dt', { text: 'equity shock' }),
        el('dd', { html: '<span class="num">k × underwaterness × equity share of comp</span>. Underwaterness is <span class="num">1 − (409A ÷ strike)</span>, clipped to 0–1: zero if the option is in the money, approaching 1 as the strike drifts far above the current value. Multiplied by how much of that person\'s compensation was equity in the first place — which is why it hits executives hardest.' }),
        el('dt', { text: 'narrative shock' }),
        el('dd', { text: 'A separate term for the fact that a down round damages the story independently of any individual\'s strike price. This is the "how\'s it going — let me introduce you to my friend at the company that just raised" effect. Scaled by how severe the price cut was.' })
      ]),
      attritionTable(a),
      el('p', { class: 'tiny muted', style: 'margin-top:10px', text: 'Evaluated at the worst point in the path, not the final state, because that is when people decide to leave.' })
    ]));

    // sensitivity sliders
    const sens = el('div', { class: 'card' }, [
      el('h3', { text: 'Argue with the assumptions' }),
      el('p', { class: 'card-note', text: 'If you think the model is too aggressive or too mild, change it. The headline numbers above update immediately.' })
    ]);
    [['baseline', 'Baseline annual departure rate', 0, 0.5],
      ['kEquity', 'Sensitivity to underwater options', 0, 2],
      ['kNarrative', 'Sensitivity to the down-round narrative', 0, 1],
      ['equityShareOfComp', 'Equity as a share of total compensation', 0, 0.8]
    ].forEach(([key, label, lo, hi]) => {
      const row = el('div', { style: 'margin-bottom:12px' }, [el('div', { class: 'tiny strong', text: label })]);
      ['exec', 'senior', 'staff'].forEach((tier) => {
        row.appendChild(el('label', { class: 'fld', style: 'margin-bottom:4px' }, [
          el('span', { class: 'lab', style: 'text-transform:none;letter-spacing:0', text: tier + ': ' + ST.attrition[key][tier].toFixed(2) }),
          el('input', {
            type: 'range', min: lo * 100, max: hi * 100, value: ST.attrition[key][tier] * 100,
            oninput: (e) => { ST.attrition[key][tier] = e.target.value / 100; renderMain(); }
          })
        ]));
      });
      sens.appendChild(row);
    });
    sens.appendChild(el('button', {
      text: 'Reset to defaults',
      onclick: () => { ST.attrition = JSON.parse(JSON.stringify(CT.ATTRITION_DEFAULTS)); renderMain(); }
    }));
    m.appendChild(sens);

    const res = el('div', { class: 'card' });
    res.innerHTML = `
<h3>The research that would settle this</h3>
<p class="card-note">The instinct that nobody has published this turns out to be correct, and the gap is
tractable. This is the protocol, stated precisely enough to be run and criticised.</p>
<h4>What exists today</h4>
<ul class="small">
  <li>Secfi estimated roughly 24% of startups on its platform reduced their 409A fair market value in 2022; an analysis of 4,300+ grants found nearly one in four cut FMV.</li>
  <li>Klarna went from $45.6B (mid-2021) to $6.7B (mid-2022) — an 85% decline, and a natural experiment nobody followed up on.</li>
  <li>PitchBook put roughly 25–30% of late-stage rounds in 2023–24 as flat or down.</li>
  <li>Carta analysis has suggested the average startup employee stays about two years.</li>
  <li>Practitioner sources uniformly <em>assert</em> that underwater options drive attrition of top performers. None measure it.</li>
</ul>
<p class="small"><strong>Nobody has published a departure-rate curve for senior individual
contributors and executives in the twelve months following a down round.</strong> That is the
empirical backbone of the whole argument, and it is missing.</p>
<h4>Protocol</h4>
<ol class="small">
  <li><strong>Treatment cohort.</strong> Companies with an identifiable down round, 2022–2025, from public reporting plus our own portfolio observations. Target n ≥ 60.</li>
  <li><strong>Matched control cohort.</strong> Same sector, stage and vintage, with a flat or up round in the same window. Match on headcount at T−6 to avoid comparing a 40-person company with a 400-person one.</li>
  <li><strong>Measurement.</strong> Role-level composition at T−6, T0, T+6 and T+12 months relative to the round. <em>Senior functional leadership only</em> — VP and above, plus heads of engineering, sales and product. Aggregate headcount is confounded by layoffs and must not be used as the outcome.</li>
  <li><strong>Outcome.</strong> Departure rate by seniority tier and function, treatment versus control. Report a hazard ratio with a confidence interval.</li>
  <li><strong>Pre-registered prediction.</strong> The model above implies a senior hazard ratio of roughly <strong>2.5–3×</strong> at 12 months for a severe (≥40%) down round, concentrated in sales and engineering leadership. If the real number comes back near 1.3×, the central Speedstrapping argument is much weaker than we are currently stating it and we should say so.</li>
</ol>
<h4>Known limitations, stated up front</h4>
<ul class="small">
  <li>Public profile data records that someone left, not why. Voluntary and involuntary departures are hard to separate — which is exactly why the senior-only restriction matters, since layoffs concentrate below that line.</li>
  <li>Down rounds are not random. Companies that take them are usually struggling on other dimensions, so a raw comparison overstates the causal effect of the round itself. Matching helps and does not solve it.</li>
  <li>Profile updates lag reality by weeks to months, which will blur the T+6 boundary.</li>
</ul>
<p class="small muted">Status: protocol written, not yet executed. The numbers in this tab are the
model's predictions, and should be labelled as such anywhere they are quoted.</p>`;
    m.appendChild(res);
  }

  function attritionTable(a) {
    const t = el('table', { style: 'margin-top:12px' });
    t.appendChild(el('thead', {}, [el('tr', {}, [
      el('th', { text: 'Cohort' }), el('th', { text: 'Tier' }), el('th', { class: 'num', text: 'People' }),
      el('th', { class: 'num', text: 'Strike' }), el('th', { class: 'num', text: '409A' }),
      el('th', { class: 'num', text: 'Underwaterness' }), el('th', { class: 'num', text: 'Baseline' }),
      el('th', { class: 'num', text: '+ equity' }), el('th', { class: 'num', text: '+ narrative' }),
      el('th', { class: 'num', text: '= 12-mo rate' }), el('th', { class: 'num', text: 'Expected leavers' })
    ])]));
    const tb = el('tbody');
    a.cohorts.forEach((c) => {
      tb.appendChild(el('tr', {}, [
        el('td', { text: c.name }), el('td', { text: c.tier }),
        el('td', { class: 'num', text: c.headcount }),
        el('td', { class: 'num', text: F.pps(c.strike) }),
        el('td', { class: 'num', text: F.pps(c.fmv) }),
        el('td', { class: 'num', text: c.underwaterness.toFixed(2) }),
        el('td', { class: 'num', text: F.pct(c.baseline, 0) }),
        el('td', { class: 'num', text: '+' + F.pct(c.equityShock, 0) }),
        el('td', { class: 'num', text: '+' + F.pct(c.narrativeShock, 0) }),
        el('td', { class: 'num strong ' + (c.p > c.baseline * 1.4 ? 'down' : ''), text: F.pct(c.p, 0) }),
        el('td', { class: 'num', text: c.expectedDepartures.toFixed(1) })
      ]));
    });
    t.appendChild(tb);
    return el('div', { class: 'scroll-x' }, [t]);
  }

  /* =========================================================================
     TAB: EXIT WATERFALL
  ========================================================================= */
  function tabWaterfall(m, st) {
    const E = exitValueFor(st);
    const w = CT.waterfall(st, E, { pariPassu: ST.pariPassu });
    const totalPref = CT.totalPreference(st);
    const be = CT.commonBreakeven(st);
    const founders = w.rows.filter((r) => r.cls === 'founder').reduce((a, b) => a + b.total, 0);
    const emp = w.rows.filter((r) => r.cls === 'employee').reduce((a, b) => a + b.total, 0);

    m.appendChild(el('div', { class: 'card' }, [
      el('h2', { text: 'Exit waterfall' }),
      el('p', { class: 'card-note', html: withDfns('Who actually receives the money, in what order. Investors are paid their liquidation preference before common gets anything, in seniority order. Non-participating preferred chooses between its preference and converting to common — whichever is worth more at this exit value, which is why the answer changes as you move the slider.') }),
      statBlock([
        ['Exit value', F.money(E), 'move the slider on the left', ''],
        ['Total preference ahead of common', F.money(totalPref), 'accumulated across all rounds', ''],
        ['Common breaks even at', F.money(be), 'below this, founders and staff get $0', ''],
        ['Founders receive', F.money(founders), F.pct(E > 0 ? founders / E : 0, 1) + ' of the exit', founders < 1 ? 'down' : ''],
        ['Employees receive', F.money(emp), 'after strike prices are paid', emp < 1 ? 'down' : '']
      ])
    ]));

    if (E < totalPref) {
      m.appendChild(el('div', { class: 'callout warn' }, [
        el('h4', { text: 'This is the headline-versus-reality gap' }),
        el('p', {
          style: 'margin:0',
          text: 'The company is selling for ' + F.money(E) + ', which sounds like a real outcome. ' +
            'But ' + F.money(totalPref) + ' of liquidation preference sits ahead of common, so the ' +
            'investors do not even get all their money back and the founders and employees get nothing. ' +
            'A press release announcing this number would not be lying. It would just be silent about ' +
            'the only question that matters.'
        })
      ]));
    }

    m.appendChild(el('div', { class: 'card' }, [
      el('h3', { text: 'Payout across every possible exit value' }),
      el('p', { class: 'card-note', text: 'Each band is what that group receives. The vertical line is the exit value you have selected. Watch where the founders\' band first lifts off zero — that is the breakeven.' }),
      waterfallCurve(st, E, be, totalPref)
    ]));

    const t = el('table');
    t.appendChild(el('thead', {}, [el('tr', {}, [
      el('th', { text: 'Holder' }), el('th', { class: 'num', text: '% FD' }),
      el('th', { class: 'num', text: 'Invested' }), el('th', { class: 'num', text: 'Preference paid' }),
      el('th', { class: 'num', text: 'Share of residual' }), el('th', { class: 'num', text: 'Total out' }),
      el('th', { class: 'num', text: 'Multiple' }), el('th', { text: 'What happened, and why' })
    ])]));
    const tb = el('tbody');
    w.rows.slice().sort((a, b) => b.total - a.total).forEach((r) => {
      if (r.cls === 'pool' && r.shares < 1) return;
      tb.appendChild(el('tr', {}, [
        el('td', { html: (r.isYou ? '<span class="swatch" style="background:var(--blue)"></span>' : '') + esc(r.name) }),
        el('td', { class: 'num', text: F.pct(r.pctFd, 1) }),
        el('td', { class: 'num', text: r.invested ? F.money(r.invested) : '—' }),
        el('td', { class: 'num', text: r.pref ? F.money(r.pref) : '—' }),
        el('td', { class: 'num', text: r.resid ? F.money(r.resid) : '—' }),
        el('td', { class: 'num strong', text: F.money(r.total) }),
        el('td', { class: 'num ' + (r.invested && r.total / r.invested < 1 ? 'down' : r.invested ? 'up' : ''), text: r.invested ? (r.total / r.invested).toFixed(2) + '×' : '—' }),
        el('td', { class: 'small muted', text: r.note })
      ]));
    });
    tb.appendChild(el('tr', { class: 'total' }, [
      el('td', { text: 'Total distributed' }), el('td', {}), el('td', {}), el('td', {}), el('td', {}),
      el('td', { class: 'num', text: F.money(w.rows.reduce((a, b) => a + b.total - b.secondary, 0)) }),
      el('td', {}), el('td', { class: 'small muted', text: 'Always equals the exit value exactly.' })
    ]));
    t.appendChild(tb);
    m.appendChild(el('div', { class: 'card' }, [
      el('h3', { text: 'Line by line at ' + F.money(E) }),
      el('p', { class: 'card-note num', text: 'Residual value per common share at this exit: ' + F.pps(w.commonPps) }),
      el('div', { class: 'scroll-x' }, [t])
    ]));
  }

  function waterfallCurve(st, E, be, totalPref) {
    const W = 900, H = 300, L = 62, R = 130, T = 14, B = 44;
    const iw = W - L - R, ih = H - T - B;
    const maxE = Math.max(E * 2, totalPref * 3, be * 2, 1e7);
    const N = 90;
    const groups = [
      { key: 'preferred', label: 'Investors (preference + share)', color: PALETTE().series[0] },
      { key: 'employee', label: 'Employee options', color: PALETTE().employee },
      { key: 'founder', label: 'Founders / common', color: PALETTE().founder }
    ];
    const data = [];
    for (let i = 0; i <= N; i++) {
      const ev = (i / N) * maxE;
      const w = CT.waterfall(st, ev, { pariPassu: ST.pariPassu });
      const agg = { preferred: 0, employee: 0, founder: 0 };
      w.rows.forEach((r) => {
        const k = r.cls === 'employee' ? 'employee'
          : (r.cls === 'founder' || r.cls === 'common') ? 'founder'
            : r.cls === 'pool' ? null : 'preferred';
        if (k) agg[k] += r.total - r.secondary;
      });
      data.push({ ev, agg });
    }
    const x = (v) => L + (v / maxE) * iw;
    const y = (v) => T + ih - (v / maxE) * ih;

    const g = svg('svg', { viewBox: '0 0 ' + W + ' ' + H });
    [0, .25, .5, .75, 1].forEach((f) => {
      g.appendChild(svg('line', { x1: L, x2: L + iw, y1: y(maxE * f), y2: y(maxE * f), stroke: CSSV('--line') }));
      g.appendChild(svg('text', { x: L - 8, y: y(maxE * f) + 4, 'text-anchor': 'end', 'font-size': 10, fill: CSSV('--fg-3'), text: F.money(maxE * f) }));
      g.appendChild(svg('text', { x: x(maxE * f), y: T + ih + 15, 'text-anchor': 'middle', 'font-size': 10, fill: CSSV('--fg-3'), text: F.money(maxE * f) }));
    });
    let base = data.map(() => 0);
    groups.forEach((grp) => {
      let d = '';
      data.forEach((p, i) => { d += (i ? 'L' : 'M') + x(p.ev) + ',' + y(base[i] + p.agg[grp.key]); });
      for (let i = data.length - 1; i >= 0; i--) d += 'L' + x(data[i].ev) + ',' + y(base[i]);
      d += 'Z';
      const path = svg('path', { d, fill: grp.color, 'fill-opacity': .82, stroke: CSSV('--bg'), 'stroke-width': .6 });
      hoverable(path, () => '<b>' + esc(grp.label) + '</b><br>at the selected exit they receive <span class="tk">' +
        F.money(data.reduce((acc, p) => Math.abs(p.ev - E) < Math.abs(acc.ev - E) ? p : acc, data[0]).agg[grp.key]) + '</span>');
      g.appendChild(path);
      data.forEach((p, i) => { base[i] += p.agg[grp.key]; });
    });
    // markers
    [[E, 'selected exit', CSSV('--blue')], [be, 'common breaks even', CSSV('--green')], [totalPref, 'total preference', CSSV('--red')]].forEach(([v, lab, col]) => {
      if (v > maxE || v <= 0) return;
      g.appendChild(svg('line', { x1: x(v), x2: x(v), y1: T, y2: T + ih, stroke: col, 'stroke-width': 1.2, 'stroke-dasharray': '4,3' }));
      g.appendChild(svg('text', { x: x(v) + 4, y: T + 11, 'font-size': 9.5, fill: col, text: lab }));
    });
    let ly = -99;
    groups.slice().reverse().forEach((grp) => {
      const last = data[data.length - 1];
      let acc = 0;
      groups.forEach((gg) => { if (groups.indexOf(gg) <= groups.indexOf(grp)) acc += last.agg[gg.key]; });
      let yy = y(acc - last.agg[grp.key] / 2) + 3;
      if (Math.abs(yy - ly) < 13) yy = ly + 13;
      ly = yy;
      g.appendChild(svg('text', { x: L + iw + 6, y: yy, 'font-size': 10, fill: grp.color, text: grp.label }));
    });
    g.appendChild(svg('text', { x: L, y: H - 4, 'font-size': 10, fill: CSSV('--fg-3'), text: 'Horizontal axis: exit value. Vertical axis: dollars received.' }));
    return g;
  }

  /* =========================================================================
     TAB: RETURNS
  ========================================================================= */
  function tabReturns(m, st) {
    const E = exitValueFor(st);
    const last = st.rounds[st.rounds.length - 1];
    const months = (last ? last.months : 0) + 24;
    const rows = CT.returnsByHolder(st, E, months).filter((r) => r.invested > 0 || r.proceeds > 0);

    const you = rows.filter((r) => r.isYou);
    if (you.length) {
      const inv = you.reduce((a, b) => a + b.invested, 0);
      const out = you.reduce((a, b) => a + b.proceeds, 0);
      m.appendChild(el('div', { class: 'card' }, [
        el('h2', { text: 'Early investor position' }),
        statBlock([
          ['Invested', F.money(inv), 'across every round we joined', ''],
          ['Proceeds at ' + F.money(E), F.money(out), '', ''],
          ['Multiple', inv > 0 ? (out / inv).toFixed(1) + '×' : '—', 'money out ÷ money in', out < inv ? 'down' : 'up'],
          ['IRR', inv > 0 ? F.pct(Math.pow(out / inv, 12 / months) - 1, 0) : '—', 'over ' + (months / 12).toFixed(1) + ' years', ''],
          ['Final stake', F.pct(CT.youPct(st), 2), 'of fully diluted', '']
        ])
      ]));
    }

    const t = el('table');
    t.appendChild(el('thead', {}, [el('tr', {}, [
      el('th', { text: 'Holder' }), el('th', { class: 'num', text: '% FD' }),
      el('th', { class: 'num', text: 'In' }), el('th', { class: 'num', text: 'Out' }),
      el('th', { class: 'num', text: 'MOIC' }), el('th', { class: 'num', text: 'IRR' })
    ])]));
    const tb = el('tbody');
    rows.sort((a, b) => (b.moic || 0) - (a.moic || 0)).forEach((r) => {
      tb.appendChild(el('tr', {}, [
        el('td', { html: (r.isYou ? '<span class="swatch" style="background:var(--blue)"></span>' : '') + esc(r.name) }),
        el('td', { class: 'num', text: F.pct(r.pctFd, 2) }),
        el('td', { class: 'num', text: r.invested ? F.money(r.invested) : '—' }),
        el('td', { class: 'num', text: F.money(r.proceeds) }),
        el('td', { class: 'num ' + (r.moic == null ? '' : r.moic < 1 ? 'down' : 'up'), text: r.moic == null ? '—' : r.moic.toFixed(2) + '×' }),
        el('td', { class: 'num', text: r.irr == null ? '—' : F.pct(r.irr, 0) })
      ]));
    });
    t.appendChild(tb);
    m.appendChild(el('div', { class: 'card' }, [
      el('h3', { text: 'Everyone\'s outcome at ' + F.money(E) }),
      el('p', { class: 'card-note', html: withDfns('MOIC is money out divided by money in. IRR annualises it over the elapsed months, which are approximate here — this is a teaching model, not a fund accounting system. Employee rows show proceeds with no "invested" because options are earned, not bought.') }),
      el('div', { class: 'scroll-x' }, [t])
    ]));

    m.appendChild(el('div', { class: 'callout' }, [
      el('h4', { text: 'The asymmetry worth internalising' }),
      el('p', { style: 'margin:0', html: 'Compare the early investor\'s multiple with the founders\' final percentage across the scenarios in the Hardtech group. The same ten rounds that leave founders at a few percent can still return dozens of times an early cheque. <strong>Dilution is not a shared problem.</strong> We survive it; founders and employees do not. The honest version of our pitch is "we survive dilution, you don\'t — so let\'s design a capital plan where you don\'t have to eat ten rounds," which is both truer and more useful than "take a lower price."' })
    ]));
  }

  /* =========================================================================
     TAB: COMPARE
  ========================================================================= */
  function tabCompare(m) {
    const s = scenario();
    const A = runVariant(ST.variantA), Bv = runVariant(ST.variantB);
    const EA = exitValueFor(A), EB = exitValueFor(Bv);
    const oA = CT.optionTimeline(A), oB = CT.optionTimeline(Bv);
    const aA = CT.attritionModel(A, ST.attrition), aB = CT.attritionModel(Bv, ST.attrition);
    const cA = CT.capitalSummary(A), cB = CT.capitalSummary(Bv);
    const wA = CT.waterfall(A, EA, { pariPassu: ST.pariPassu });
    const wB = CT.waterfall(Bv, EB, { pariPassu: ST.pariPassu });
    const fnd = (w) => w.rows.filter((r) => r.cls === 'founder').reduce((a, b) => a + b.total, 0);
    const empv = (w) => w.rows.filter((r) => r.cls === 'employee').reduce((a, b) => a + b.total, 0);
    const yv = (w) => w.rows.filter((r) => r.isYou).reduce((a, b) => a + b.total, 0);
    const yi = (st) => st.holders.filter((h) => h.isYou).reduce((a, b) => a + b.invested, 0);

    m.appendChild(el('div', { class: 'card' }, [
      el('h2', { text: 'Compare two paths' }),
      el('p', { class: 'card-note', html: 'Path <span class="cmp-badge cmp-a">A</span> <strong>' + esc(s.variants[ST.variantA].name) + '</strong> versus path <span class="cmp-badge cmp-b">B</span> <strong>' + esc(s.variants[ST.variantB].name) + '</strong>. Shift-click a path in the left rail to change B. These paths differ in exactly one decision, so every difference below is caused by that decision.' })
    ]));

    const metrics = [
      ['Priced rounds', A.rounds.length, Bv.rounds.length, (v) => v, false],
      ['Total equity raised', cA.equityRaised, cB.equityRaised, F.money, false],
      ['Non-dilutive capital deployed', cA.nonDilutiveEffective, cB.nonDilutiveEffective, F.money, true],
      ['Equity intensity of funding', cA.equityIntensity, cB.equityIntensity, (v) => F.pct(v, 0), false],
      ['Founder ownership at the end', CT.founderPct(A), CT.founderPct(Bv), (v) => F.pct(v, 1), true],
      ['Employee + pool at the end', CT.employeePct(A), CT.employeePct(Bv), (v) => F.pct(v, 1), true],
      ['Early investor stake at the end', CT.youPct(A), CT.youPct(Bv), (v) => F.pct(v, 2), true],
      ['Worst % of options underwater', oA.worst ? oA.worst.pctUnderwater : 0, oB.worst ? oB.worst.pctUnderwater : 0, (v) => F.pct(v, 0), false],
      ['Modelled senior departure rate', aA.seniorRate, aB.seniorRate, (v) => F.pct(v, 0), false],
      ['Total preference ahead of common', CT.totalPreference(A), CT.totalPreference(Bv), F.money, false],
      ['Exit value used', EA, EB, F.money, null],
      ['Founders receive at exit', fnd(wA), fnd(wB), F.money, true],
      ['Employees receive at exit', empv(wA), empv(wB), F.money, true],
      ['Early investor receives at exit', yv(wA), yv(wB), F.money, true],
      ['Early investor multiple', yi(A) ? yv(wA) / yi(A) : null, yi(Bv) ? yv(wB) / yi(Bv) : null, (v) => v == null ? '—' : v.toFixed(1) + '×', true]
    ];
    const t = el('table');
    t.appendChild(el('thead', {}, [el('tr', {}, [
      el('th', { text: 'Metric' }), el('th', { class: 'num', text: 'Path A' }),
      el('th', { class: 'num', text: 'Path B' }), el('th', { class: 'num', text: 'B − A' })
    ])]));
    const tb = el('tbody');
    metrics.forEach(([label, a, b, fmt, higherBetter]) => {
      let cls = '';
      if (higherBetter != null && typeof a === 'number' && typeof b === 'number' && Math.abs(b - a) > 1e-9) {
        cls = (b > a) === !!higherBetter ? 'up' : 'down';
      }
      const diff = (typeof a === 'number' && typeof b === 'number')
        ? ((b - a >= 0 ? '+' : '') + fmt(b - a)) : '—';
      tb.appendChild(el('tr', {}, [
        el('td', { text: label }),
        el('td', { class: 'num', text: a == null ? '—' : fmt(a) }),
        el('td', { class: 'num', text: b == null ? '—' : fmt(b) }),
        el('td', { class: 'num ' + cls, text: diff })
      ]));
    });
    t.appendChild(tb);
    m.appendChild(el('div', { class: 'card' }, [el('div', { class: 'scroll-x' }, [t]),
      el('p', { class: 'tiny muted', style: 'margin-top:8px', text: 'Green means path B is better on that row for the founder and the team; red means worse. Rows without a colour are neutral or context.' })]));

    m.appendChild(el('div', { class: 'card' }, [
      el('h3', { text: 'Ownership, side by side' }),
      el('div', { class: 'grid2' }, [
        el('div', {}, [el('h4', { html: '<span class="cmp-badge cmp-a">A</span> ' + esc(s.variants[ST.variantA].name) }), riverMini(A)]),
        el('div', {}, [el('h4', { html: '<span class="cmp-badge cmp-b">B</span> ' + esc(s.variants[ST.variantB].name) }), riverMini(Bv)])
      ]),
      riverLegend(),
      el('p', { class: 'tiny muted', text: 'Small multiples rather than one combined chart, so the shapes are directly comparable.' })
    ]));
  }

  function riverMini(st) {
    const W = 420, H = 190, L = 34, R = 8, T = 8, B = 30;
    const iw = W - L - R, ih = H - T - B;
    const tl = st.timeline;
    const groups = ['founder', 'employee', 'pool', 'preferred'];
    const P = PALETTE();
    const col = { founder: P.founder, employee: P.employee, pool: P.pool, preferred: P.series[0] };
    const x = (i) => L + (tl.length === 1 ? iw / 2 : (i / (tl.length - 1)) * iw);
    const y = (v) => T + ih - v * ih;
    const g = svg('svg', { viewBox: '0 0 ' + W + ' ' + H });
    [0, .5, 1].forEach((f) => {
      g.appendChild(svg('line', { x1: L, x2: L + iw, y1: y(f), y2: y(f), stroke: CSSV('--line') }));
      g.appendChild(svg('text', { x: L - 6, y: y(f) + 4, 'text-anchor': 'end', 'font-size': 9, fill: CSSV('--fg-3'), text: Math.round(f * 100) + '%' }));
    });
    let base = tl.map(() => 0);
    groups.forEach((grp) => {
      let d = '';
      tl.forEach((t, i) => {
        const v = t.holders.filter((h) => grp === 'preferred' ? (h.cls === 'preferred' || h.cls === 'common') : h.cls === grp)
          .reduce((a, b) => a + b.pct, 0);
        d += (i ? 'L' : 'M') + x(i) + ',' + y(base[i] + v);
        base[i] += v;
      });
      const back = base.slice();
      for (let i = tl.length - 1; i >= 0; i--) {
        const t = tl[i];
        const v = t.holders.filter((h) => grp === 'preferred' ? (h.cls === 'preferred' || h.cls === 'common') : h.cls === grp)
          .reduce((a, b) => a + b.pct, 0);
        d += 'L' + x(i) + ',' + y(back[i] - v);
      }
      d += 'Z';
      g.appendChild(svg('path', { d, fill: col[grp], 'fill-opacity': grp === 'pool' ? .45 : .82, stroke: CSSV('--bg'), 'stroke-width': .5 }));
    });
    tl.forEach((t, i) => {
      if (!(t.meta && t.meta.isDown)) return;
      g.appendChild(svg('line', { x1: x(i), x2: x(i), y1: T, y2: T + ih, stroke: CSSV('--red'), 'stroke-width': 1 }));
    });
    return g;
  }

  function riverLegend() {
    const P = PALETTE();
    const item = (color, label) => el('span', { class: 'li' }, [
      el('span', { class: 'swatch', style: 'background:' + color }),
      el('span', { text: label })
    ]);
    return el('div', { class: 'legend' }, [
      item(P.founder, 'Founders'),
      item(P.employee, 'Employees'),
      item(P.pool, 'Unissued pool'),
      item(P.series[0], 'Investors'),
      el('span', { class: 'li' }, [
        el('span', { class: 'swatch', style: 'background:' + CSSV('--red') }),
        el('span', { text: 'down round' })
      ])
    ]);
  }

  /* =========================================================================
     TAB: CAPITAL & PROOF
  ========================================================================= */
  function tabCapital(m, st) {
    const c = CT.capitalSummary(st);
    m.appendChild(el('div', { class: 'card' }, [
      el('h2', { text: 'Capital, and what it was spent proving' }),
      el('p', { class: 'card-note', html: 'The prior question to "at what price" is "how much of my de-risking do I have to fund with equity at all?" Every dollar of progress bought without issuing shares is a dollar that never dilutes anybody.' }),
      statBlock([
        ['Priced equity rounds', c.equityRounds, 'each one a dilution event', ''],
        ['Equity raised', F.money(c.equityRaised), '', ''],
        ['Non-dilutive capital deployed', F.money(c.nonDilutiveEffective), 'including recycled facility dollars', c.nonDilutiveEffective > 0 ? 'up' : ''],
        ['Equity intensity', F.pct(c.equityIntensity, 0), 'share of all funding that was equity', c.equityIntensity < 0.6 ? 'up' : ''],
        ['Founder ownership at the end', F.pct(CT.founderPct(st), 1), '', '']
      ])
    ]));

    if (c.byPhase.length) {
      const t = el('table');
      t.appendChild(el('thead', {}, [el('tr', {}, [
        el('th', { text: 'Instrument' }), el('th', { text: 'Kind' }), el('th', { class: 'num', text: 'Month' }),
        el('th', { class: 'num', text: 'Face amount' }), el('th', { class: 'num', text: 'Effective capital' }),
        el('th', { class: 'num', text: 'Shares issued' })
      ])]));
      const tb = el('tbody');
      c.byPhase.forEach((p) => {
        tb.appendChild(el('tr', {}, [
          el('td', { text: p.name }),
          el('td', { text: ({ revolver: 'Revolving facility', projectDebt: 'Project debt', inKind: 'In-kind (equity avoided)', grant: 'Grant / non-dilutive', ventureDebt: 'Venture debt' })[p.kind] || p.kind }),
          el('td', { class: 'num', text: p.months }),
          el('td', { class: 'num', text: p.amount ? F.money(p.amount) : '—' }),
          el('td', { class: 'num', text: p.effective ? F.money(p.effective) : '—' }),
          el('td', { class: 'num up', text: '0' })
        ]));
      });
      t.appendChild(tb);
      m.appendChild(el('div', { class: 'card' }, [
        el('h3', { text: 'Non-dilutive layer' }),
        el('p', { class: 'card-note', html: 'A revolving facility\'s <em>effective capital</em> is the face amount times how many times it is recycled: draw, prove the asset, repay from construction financing, redeploy. In-kind contributions are valued at the equity round they replaced — this is the piece no other tool models, because it issues no shares and therefore does not appear on a cap table at all.' }),
        el('div', { class: 'scroll-x' }, [t])
      ]));
    }

    const other = runVariant(ST.variantA === 0 ? 1 : 0);
    if (other && other !== st) {
      const co = CT.capitalSummary(other);
      const dPct = CT.founderPct(st) - CT.founderPct(other);
      m.appendChild(el('div', { class: 'callout ' + (dPct > 0 ? 'ok' : '') }, [
        el('h4', { text: 'Non-dilutive substitution' }),
        el('p', {
          style: 'margin:0',
          html: 'This path used ' + F.money(c.nonDilutiveEffective) + ' of non-dilutive capital across ' +
            c.equityRounds + ' equity rounds. The comparison path used ' + F.money(co.nonDilutiveEffective) +
            ' across ' + co.equityRounds + '. Difference in terminal founder ownership: <strong class="' +
            (dPct >= 0 ? 'up' : 'down') + '">' + (dPct >= 0 ? '+' : '') + F.pct(dPct, 1) + '</strong>. ' +
            'If the answer is "we need $X of non-dilutive capital to remove the next two rounds", ' +
            '<a href="https://capstackcompass.ai" target="_blank" rel="noopener">Capital Stack Compass</a> ' +
            'is where you go to find who provides it.'
        })
      ]));
    }

    m.appendChild(el('div', { class: 'card' }, [
      el('h3', { text: 'Why round count beats round price' }),
      el('p', { html: 'Dilution compounds multiplicatively. Ten rounds at 20% each leaves <span class="num">0.8<sup>10</sup> = 10.7%</span>. Four rounds at 20% leaves <span class="num">41%</span>. Negotiating 25% better dilution on all ten rounds — an unusually good outcome — still only gets you to <span class="num">19.7%</span>, which is less than half of what four rounds at market gives you.' }),
      roundCountChart()
    ]));
  }

  function roundCountChart() {
    const W = 760, H = 240, L = 46, R = 130, T = 12, B = 40;
    const iw = W - L - R, ih = H - T - B;
    const g = svg('svg', { viewBox: '0 0 ' + W + ' ' + H });
    const x = (n) => L + (n / 12) * iw;
    const y = (v) => T + ih - v * ih;
    [0, .25, .5, .75, 1].forEach((f) => {
      g.appendChild(svg('line', { x1: L, x2: L + iw, y1: y(f), y2: y(f), stroke: CSSV('--line') }));
      g.appendChild(svg('text', { x: L - 7, y: y(f) + 4, 'text-anchor': 'end', 'font-size': 10, fill: CSSV('--fg-3'), text: Math.round(f * 100) + '%' }));
    });
    for (let n = 0; n <= 12; n += 2) {
      g.appendChild(svg('text', { x: x(n), y: T + ih + 15, 'text-anchor': 'middle', 'font-size': 10, fill: CSSV('--fg-3'), text: n }));
    }
    [[0.15, '15% per round (great terms)', CSSV('--green')],
      [0.20, '20% per round (market)', CSSV('--fg')],
      [0.25, '25% per round (tough terms)', CSSV('--red')]].forEach(([d, lab, col]) => {
      let path = '';
      for (let n = 0; n <= 12; n += 0.25) path += (path ? 'L' : 'M') + x(n) + ',' + y(Math.pow(1 - d, n));
      g.appendChild(svg('path', { d: path, fill: 'none', stroke: col, 'stroke-width': 1.8 }));
      g.appendChild(svg('text', { x: L + iw + 6, y: y(Math.pow(1 - d, 12)) + 4, 'font-size': 10, fill: col, text: lab }));
    });
    // the comparison the argument turns on
    g.appendChild(svg('circle', { cx: x(4), cy: y(Math.pow(0.8, 4)), r: 4, fill: CSSV('--fg') }));
    g.appendChild(svg('text', { x: x(4) + 7, y: y(Math.pow(0.8, 4)) - 6, 'font-size': 10, fill: CSSV('--fg'), text: '4 rounds at market: 41%' }));
    g.appendChild(svg('circle', { cx: x(10), cy: y(Math.pow(0.85, 10)), r: 4, fill: CSSV('--green') }));
    g.appendChild(svg('text', { x: x(10) + 7, y: y(Math.pow(0.85, 10)) - 6, 'font-size': 10, fill: CSSV('--green'), text: '10 rounds, great terms: 19.7%' }));
    g.appendChild(svg('text', { x: L, y: H - 4, 'font-size': 10, fill: CSSV('--fg-3'), text: 'Number of dilution events →   (vertical: share of the company the founders keep)' }));
    return g;
  }

  /* =========================================================================
     TAB: MAX DEFENSIBLE PRICE
  ========================================================================= */
  function tabPrice(m, st) {
    const lastRound = st.rounds[st.rounds.length - 1];
    const proposed = lastRound ? lastRound.postMoney : 20e6;
    const inp = Object.assign({ proposedPost: proposed }, ST.mdp);
    const r = CT.maxDefensiblePrice(inp);

    const c = el('div', { class: 'card' }, [
      el('h2', { text: 'Max defensible price' }),
      el('p', { class: 'card-note', html: 'The honest objection to everything in this tool is: <em>you cannot know whether you will need another round.</em> Correct. So do not forecast — bound it. Your next round will be priced off your own plan: the metric you expect to have when you go back out, times whatever multiple the market is paying then. You have a down round if that number comes in below today\'s post-money. That converts an unknowable prediction into arithmetic.' })
    ]);

    [['currentMetric', 'Revenue (ARR) today', 'What you have now.'],
      ['metricAtNextRaise', 'Planned revenue at the next raise', 'Your own plan. Be honest — this is the number the whole thing rests on.'],
      ['multipleFlat', 'Revenue multiple in a flat market', 'What comparable companies are priced at today, as a multiple of revenue.']
    ].forEach(([k, label, help]) => {
      c.appendChild(el('label', { class: 'fld' }, [
        el('span', { class: 'lab', text: label }),
        el('input', {
          type: 'number', value: ST.mdp[k], step: k === 'multipleFlat' ? 0.5 : 100000,
          oninput: (e) => { ST.mdp[k] = parseFloat(e.target.value) || 0; renderMain(); }
        }),
        el('span', { class: 'tiny muted', text: help })
      ]));
    });

    c.appendChild(statBlock([
      ['Ceiling in a flat market', F.money(r.flat), F.money(r.metric) + ' × ' + r.multipleFlat + '×', ''],
      ['Ceiling after a −50% correction', F.money(r.corrected), 'the historical base rate', ''],
      ['Ceiling in a hot market', F.money(r.boom), 'if the premium holds', ''],
      ['This path prices at', F.money(r.proposedPost), 'post-money today', ''],
      ['Multiple you must earn', r.requiredMultipleAtNext ? r.requiredMultipleAtNext.toFixed(1) + '×' : '—', 'on planned revenue, just to stay flat', r.survivesFlat ? '' : 'down']
    ]));

    c.appendChild(el('div', { class: 'callout ' + (r.survivesCorrection ? 'ok' : r.survivesFlat ? '' : 'warn') }, [
      el('h4', {
        text: r.survivesCorrection ? 'Defensible even if the market corrects'
          : r.survivesFlat ? 'Defensible only if the market holds' : 'Not defensible on this plan'
      }),
      el('p', {
        style: 'margin:0',
        text: r.survivesCorrection
          ? 'At this price, hitting your plan gets you an up round even if multiples halve. This is the price you can defend rather than the price you can get, and the difference is the option to not raise.'
          : r.survivesFlat
            ? 'If multiples are where they are today when you go back out, you get an up round. If they halve — the historical base rate at this point in a cycle — you are raising a down round, and everything in the Options and Attrition tabs applies. That is the bet, stated plainly.'
            : 'Even in a flat market, your own plan does not support this price at the next round. You are not betting on the market; you are betting on beating your own plan by ' +
              ((r.requiredMultipleAtNext / r.multipleFlat - 1) * 100).toFixed(0) + '%.'
      })
    ]));
    m.appendChild(c);

    m.appendChild(el('div', { class: 'card' }, [
      el('h3', { text: 'What you are actually buying with a lower price' }),
      el('p', { html: 'Not virtue, and not a better cap table — a lower price gives you a <em>worse</em> cap table today, and this tool will show you that. What you are buying is <strong>the option not to raise.</strong> Capital efficiency is what makes that option real. Price the round so the option survives a bad market, and the whole down-round failure mode never gets a chance to happen.' }),
      el('p', { class: 'small muted', html: 'Caveat worth stating: this treats the next round as revenue-priced, which is right for most software and commercial-stage companies and wrong for pre-revenue deep tech, where rounds are priced off technical milestones. For those, substitute "milestone achieved" for revenue and treat the multiple as a judgement call rather than a comparable.' })
    ]));
  }

  /* =========================================================================
     TAB: GLOSSARY
  ========================================================================= */
  function tabGlossary(m) {
    const c = el('div', { class: 'card' }, [
      el('h2', { text: 'Glossary' }),
      el('p', { class: 'card-note', text: 'Plain-language definitions. These same definitions appear on hover anywhere a dotted-underlined term shows up in the tool.' })
    ]);
    const dl = el('dl', { class: 'gloss' });
    Object.keys(GLOSSARY).forEach((k) => {
      dl.appendChild(el('dt', { text: k }));
      dl.appendChild(el('dd', { text: GLOSSARY[k] }));
    });
    c.appendChild(dl);
    m.appendChild(c);

    const a = el('div', { class: 'card' });
    a.innerHTML = `
<h2>Assumptions and limits</h2>
<p class="card-note">Where this model is deliberately simpler than reality. None of these
change the direction of any conclusion in the tool, but you should know them before quoting a
number to a founder.</p>
<ul class="small">
  <li><strong>Common stock is marked at a fixed discount</strong> to the latest preferred price (adjustable in the left rail, default 30%). Real 409A valuations use option-pricing models and the discount narrows as a company matures.</li>
  <li><strong>No dividends, no interest on convertible notes, no taxes.</strong> Cumulative dividends on preferred would increase the preference over time.</li>
  <li><strong>Options are valued at intrinsic value only</strong> — the spread between the share price and the strike. No time value, no vesting schedules, no expiry, no early-exercise or 409A tax consequences.</li>
  <li><strong>Warrants are treated as common-equivalent shares</strong> rather than modelled with their own exercise price and milestone conditions.</li>
  <li><strong>IRR is annualised from the total multiple</strong> over elapsed months rather than computed from dated cash flows. Directionally right, not fund-accounting grade.</li>
  <li><strong>The market regime multiplier scales future round prices uniformly.</strong> Real corrections are uneven across sectors and stages.</li>
  <li><strong>The attrition model is a model.</strong> See that tab. It is not measured data and should never be quoted as if it were.</li>
  <li><strong>Public scenarios use published round sizes and valuations where available and illustrative numbers elsewhere</strong>, tuned to land on the published endpoints. Actual deal terms — preference multiples, participation, ratchets — are almost never public, so terms are set to plausible market standards and labelled in each scenario.</li>
</ul>
<h3>How to check the arithmetic</h3>
<p class="small">The engine ships with 80 assertions covering priced rounds, all three SAFE
types, pre- versus post-money option pools, both weighted-average anti-dilution formulas and
full ratchets, participation caps, seniority, pay-to-play, recapitalisations, and value
conservation in the waterfall at ten different exit values. Several of those tests exist
because they caught real errors during the build — including one case where a full ratchet is
mathematically unsatisfiable, and the discovery that a reverse split is percentage-neutral and
therefore not the thing that hurts you in a recapitalisation.</p>`;
    m.appendChild(a);
  }

  /* ---------------------------------------------------------------- stat block */
  function statBlock(items) {
    const g = el('div', { class: 'stats', style: 'margin-top:14px' });
    items.forEach(([label, value, sub, tone]) => {
      g.appendChild(el('div', { class: 'stat' }, [
        el('div', { class: 'sv ' + (tone || ''), text: value }),
        el('div', { class: 'sl', text: label }),
        sub ? el('div', { class: 'sx', text: sub }) : null
      ]));
    });
    return g;
  }

  /* ------------------------------------------------------------------- boot */
  document.addEventListener('DOMContentLoaded', render);
  if (document.readyState !== 'loading') render();
})();
