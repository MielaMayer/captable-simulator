/* Node test harness for the cap table engine.
   Run:  node test/engine.test.js
   These are the checks that matter — the ones where a plausible-looking
   implementation is silently wrong. */

const CT = require('../src/engine.js');
const F = CT.fmt;

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '\n         ' + detail : '')); }
}
function near(name, a, b, tol, detail) {
  const t = tol || 1e-6;
  const good = Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
  ok(name + '  (' + a + ' vs ' + b + ')', good, detail);
}
function section(s) { console.log('\n' + s); }

/* ------------------------------------------------------------------ 1. basics */
section('1. Basic priced round arithmetic');
{
  const st = CT.run({
    founders: [{ name: 'Founders', shares: 9000000 }],
    initialPool: 1000000,
    events: [{ type: 'priced', name: 'Seed', amount: 5000000, postMoney: 50000000 }]
  });
  const r = st.rounds[0];
  near('PPS = $50M post − $5M = $45M pre / 10M shares = $4.50', r.pps, 4.5);
  near('new investor shares = 5M/4.50', r.newShares, 5000000 / 4.5);
  near('post FD = 10M + 1,111,111', CT.fdShares(st), 10000000 + 5000000 / 4.5, 1e-9);
  near('new investor owns exactly 10% of post', r.newShares / CT.fdShares(st), 0.10, 1e-9);
  near('founders 9M / 11.111M = 81%', CT.founderPct(st), 9000000 / (10000000 + 5000000 / 4.5), 1e-9);
}

/* --------------------------------------------- 2. same $, lower price, deeper cut */
section('2. Same dollars at a lower price cuts deeper (Miela\'s Wonderfil intuition)');
{
  const mk = (post) => CT.run({
    founders: [{ name: 'Founders', shares: 10000000 }],
    events: [{ type: 'priced', name: 'R', amount: 5000000, postMoney: post }]
  });
  near('$5M at $50M post sells 10.0%', 1 - CT.founderPct(mk(50e6)), 0.10, 1e-9);
  near('$5M at $30M post sells 16.667%', 1 - CT.founderPct(mk(30e6)), 1 / 6, 1e-9);
  ok('lower price => more dilution for identical dollars',
    CT.founderPct(mk(30e6)) < CT.founderPct(mk(50e6)));
}

/* --------------------------------------------------- 3. post-money SAFE promise */
section('3. Post-money SAFE delivers exactly amount/cap of the pre-new-money company');
{
  const st = CT.run({
    founders: [{ name: 'Founders', shares: 8000000 }],
    initialPool: 2000000,
    events: [
      { type: 'safe', name: 'SAFE A', amount: 500000, cap: 10000000, capType: 'post' },
      { type: 'priced', name: 'Seed', amount: 4000000, preMoney: 16000000 }
    ]
  });
  const safe = st.holders.find((h) => h.name === 'SAFE A');
  const preNewMoney = CT.fdShares(st) - st.rounds[0].newShares;
  near('SAFE owns 500k/10M = 5.00% of the pre-new-money cap table',
    safe.shares / preNewMoney, 0.05, 1e-9);
  ok('SAFE conversion price is below the round price',
    safe.origPps < st.rounds[0].pps,
    'safe ' + F.pps(safe.origPps) + ' vs round ' + F.pps(st.rounds[0].pps));
}

/* ---------------------------------------- 4. two post-money SAFEs do not dilute
                                               each other, only the new money */
section('4. Stacked post-money SAFEs each keep their promised %');
{
  const st = CT.run({
    founders: [{ name: 'Founders', shares: 10000000 }],
    events: [
      { type: 'safe', name: 'Pre-seed SAFE', amount: 1000000, cap: 10000000, capType: 'post' },
      { type: 'safe', name: 'Seed SAFE', amount: 2000000, cap: 20000000, capType: 'post' },
      { type: 'priced', name: 'Series A', amount: 8000000, preMoney: 32000000 }
    ]
  });
  const preNew = CT.fdShares(st) - st.rounds[0].newShares;
  const a = st.holders.find((h) => h.name === 'Pre-seed SAFE');
  const b = st.holders.find((h) => h.name === 'Seed SAFE');
  near('pre-seed SAFE = 1/10 = 10%', a.shares / preNew, 0.10, 1e-9);
  near('seed SAFE = 2/20 = 10%', b.shares / preNew, 0.10, 1e-9);
  near('founders keep 80% pre-new-money', 10000000 / preNew, 0.80, 1e-9);
}

/* ------------------------------------------------ 5. uncapped SAFE gets nothing */
section('5. Uncapped SAFE converts at the round price — being early buys nothing');
{
  const st = CT.run({
    founders: [{ name: 'Founders', shares: 10000000 }],
    events: [
      { type: 'safe', name: 'Uncapped', amount: 500000, capType: 'uncapped' },
      { type: 'priced', name: 'Seed', amount: 5000000, preMoney: 95000000 }
    ]
  });
  const s = st.holders.find((h) => h.name === 'Uncapped');
  near('uncapped conversion price == round price', s.origPps, st.rounds[0].pps, 1e-9);
  ok('uncapped $500k at a $100M post round buys well under 1%',
    s.shares / CT.fdShares(st) < 0.006,
    F.pct(s.shares / CT.fdShares(st)));
}

/* ---------------------------------------------- 6. pre-money vs post-money cap
      NOTE: my first pass at this test assumed a pre-money cap was more dilutive.
      It is the other way round, and the engine caught it. At the SAME nominal
      number, a post-money cap is strictly worse for the founder — which is
      exactly why the market moved to post-money caps and why founders who still
      quote "a $10M cap" without saying which kind are quoting two different
      deals. */
section('6. Pre-money cap vs post-money cap at the same nominal number');
{
  const mk = (capType, cap) => CT.run({
    founders: [{ name: 'Founders', shares: 10000000 }],
    events: [
      { type: 'safe', name: 'S', amount: 2000000, cap: cap, capType: capType },
      { type: 'priced', name: 'Seed', amount: 5000000, preMoney: 20000000 }
    ]
  });
  const post = mk('post', 10e6), pre = mk('pre', 10e6);
  const share = (st) => {
    const s = st.holders.find((h) => h.name === 'S');
    return s.shares / (CT.fdShares(st) - st.rounds[0].newShares);
  };
  console.log('       $2M on a $10M POST cap => SAFE owns ' + F.pct(share(post)) +
    ' pre-new-money, round PPS ' + F.pps(post.rounds[0].pps));
  console.log('       $2M on a $10M PRE  cap => SAFE owns ' + F.pct(share(pre)) +
    ' pre-new-money, round PPS ' + F.pps(pre.rounds[0].pps));
  near('post-money cap gives exactly amount/cap = 20%', share(post), 0.20, 1e-9);
  near('pre-money cap gives amount/(cap+amount) = 2/12 = 16.67%', share(pre), 2 / 12, 1e-9);
  ok('=> at the same nominal number, a POST-money cap is more dilutive to founders',
    CT.founderPct(post) < CT.founderPct(pre),
    F.pct(CT.founderPct(post)) + ' vs ' + F.pct(CT.founderPct(pre)));
  // equivalence: a $10M post cap == an $8M pre cap
  const equiv = mk('pre', 8e6);
  near('a $10M post-money cap is the same deal as an $8M pre-money cap',
    share(equiv), 0.20, 1e-9);

  // Both instruments are deterministic for a SINGLE SAFE — the pool does not
  // move either one's percentage, because it scales the numerator and the
  // denominator together. The real difference shows up when SAFEs STACK.
  const withPool = (capType) => {
    const s = CT.run({
      founders: [{ name: 'Founders', shares: 10000000 }],
      events: [
        { type: 'safe', name: 'S', amount: 2000000, cap: 10000000, capType: capType },
        { type: 'priced', name: 'Seed', amount: 5000000, preMoney: 20000000,
          poolTargetPct: 0.15, poolTiming: 'pre' }
      ]
    });
    const sh = s.holders.find((h) => h.name === 'S');
    return sh.shares / (CT.fdShares(s) - s.rounds[0].newShares);
  };
  near('a single post-money SAFE is unaffected by the pool top-up', withPool('post'), 0.20, 1e-9);
  near('a single pre-money SAFE is also unaffected', withPool('pre'), 2 / 12, 1e-9);

  // Stacking: who absorbs the cost of there being several SAFEs?
  const stack = (capType) => CT.run({
    founders: [{ name: 'Founders', shares: 10000000 }],
    events: [
      { type: 'safe', name: 'S1', amount: 1000000, cap: 10000000, capType: capType },
      { type: 'safe', name: 'S2', amount: 2000000, cap: 20000000, capType: capType },
      { type: 'priced', name: 'Seed', amount: 5000000, preMoney: 30000000 }
    ]
  });
  const sPost = stack('post'), sPre = stack('pre');
  const pn = (st) => CT.fdShares(st) - st.rounds[0].newShares;
  const g = (st, n) => st.holders.find((h) => h.name === n).shares / pn(st);
  console.log('       stacked, POST caps: S1 ' + F.pct(g(sPost, 'S1')) + ', S2 ' +
    F.pct(g(sPost, 'S2')) + ', founders ' + F.pct(10000000 / pn(sPost)));
  console.log('       stacked, PRE  caps: S1 ' + F.pct(g(sPre, 'S1')) + ', S2 ' +
    F.pct(g(sPre, 'S2')) + ', founders ' + F.pct(10000000 / pn(sPre)));
  near('post caps: each SAFE gets exactly its promised amount/cap', g(sPost, 'S1'), 0.10, 1e-9);
  near('post caps: S2 likewise', g(sPost, 'S2'), 0.10, 1e-9);
  ok('pre caps: each SAFE gets LESS than its standalone share — they dilute each other',
    g(sPre, 'S1') < 1 / 11 - 1e-9 && g(sPre, 'S2') < 1 / 11 - 1e-9,
    F.pct(g(sPre, 'S1')) + ' / ' + F.pct(g(sPre, 'S2')) + ' vs 9.09% standalone');
  ok('pre caps: and the FOUNDER is better off than with post caps',
    10000000 / pn(sPre) > 10000000 / pn(sPost));
  console.log('       => post-money caps make the INVESTOR\'s % certain and the ' +
    'FOUNDER\'s total dilution the uncertain, additive part. Pre-money caps do ' +
    'the opposite. That is the whole difference, and it is why founders who ' +
    'stack post-money SAFEs get a nasty surprise at the priced round.');
}

/* ------------------------------------------------------- 7. option pool timing */
section('7. Pre-money vs post-money option pool at an identical headline price');
{
  const mk = (timing) => CT.run({
    founders: [{ name: 'Founders', shares: 10000000 }],
    events: [{
      type: 'priced', name: 'Seed', amount: 5000000, preMoney: 20000000,
      poolTargetPct: 0.15, poolTiming: timing
    }]
  });
  const pre = mk('pre'), post = mk('post');
  // With a PRE-money pool the investor gets exactly the % the term sheet says,
  // because the pool was carved out before pricing. With a POST-money pool the
  // investor shares the cost of the pool, so they get less for the same money.
  near('pre-money pool: investor gets exactly the 20% of post the term sheet says',
    pre.rounds[0].newShares / CT.fdShares(pre), 5 / 25, 1e-9);
  near('post-money pool: investor gets 20% x (1 − 15%) = 17%',
    post.rounds[0].newShares / CT.fdShares(post), 0.20 * 0.85, 1e-9);
  ok('pool reaches 15% of post in both cases',
    Math.abs(CT.employeePct(pre) - 0.15) < 1e-6 && Math.abs(CT.employeePct(post) - 0.15) < 1e-6,
    F.pct(CT.employeePct(pre)) + ' / ' + F.pct(CT.employeePct(post)));
  ok('founders strictly worse off with a pre-money pool',
    CT.founderPct(pre) < CT.founderPct(post),
    F.pct(CT.founderPct(pre)) + ' vs ' + F.pct(CT.founderPct(post)));
  console.log('       => the price was identical. The founder gave up ' +
    F.pct(CT.founderPct(post) - CT.founderPct(pre)) + ' to a TERM.');
}

/* --------------------------------------------------------- 8. anti-dilution math */
section('8. Anti-dilution formulas');
{
  // textbook BBWA worked example
  // CP1 = $1.00, A = 10,000,000 FD, new money $1,000,000 at $0.50
  const r = CT.antiDilutionNewCp('bbwa', 1.00, 0.50, 10000000, 1000000);
  // B = 1,000,000 ; C = 2,000,000
  // CP2 = 1.00 x (10M + 1M)/(10M + 2M) = 11/12 = 0.91667
  near('BBWA CP2 = 11/12', r.cp2, 11 / 12, 1e-12);
  const rr = CT.antiDilutionNewCp('ratchet', 1.00, 0.50, 10000000, 1000000);
  near('full ratchet CP2 = new price', rr.cp2, 0.50, 1e-12);
  const nb = CT.antiDilutionNewCp('nbwa', 1.00, 0.50, 2000000, 1000000);
  ok('narrow-based is harsher than broad-based (lower CP2)', nb.cp2 < r.cp2,
    F.pps(nb.cp2) + ' vs ' + F.pps(r.cp2));
  const none = CT.antiDilutionNewCp('bbwa', 1.00, 1.50, 10000000, 1000000);
  ok('no adjustment on an UP round', !none.applied && none.cp2 === 1.00);
}

/* ------------------------------ 9. THE FLIP: aggressive vs modest, with terms */
section('9. The flip — aggressive price wins on ownership until the terms land');
{
  const mk = (seedPost, aPre, opts) => {
    opts = opts || {};
    return CT.run({
      founders: [{ name: 'Founders', shares: 9000000 }],
      initialPool: 1000000,
      events: [
        {
          type: 'priced', name: 'Seed', amount: 5000000, postMoney: seedPost,
          antiDilution: opts.ad || 'none'
        },
        {
          type: 'grant', name: 'First 12 hires', pctOfFd: 0.05,
          headcount: 12, tier: 'senior'
        },
        {
          type: 'priced', name: 'Series A', amount: 8000000, preMoney: aPre,
          poolTargetPct: opts.pool || 0, poolTiming: 'pre'
        }
      ]
    });
  };
  const aggr = mk(50e6, 30e6);
  const mod = mk(20e6, 44e6);
  console.log('   aggressive: seed $50M post -> A at $30M pre (DOWN). founders ' +
    F.pct(CT.founderPct(aggr)));
  console.log('   modest    : seed $20M post -> A at $44M pre (UP).   founders ' +
    F.pct(CT.founderPct(mod)));
  ok('with no down-round terms, the aggressive path keeps MORE ownership',
    CT.founderPct(aggr) > CT.founderPct(mod));

  const aggrTerms = mk(50e6, 30e6, { ad: 'ratchet', pool: 0.15 });
  console.log('   aggressive + full ratchet + 15% pre-money pool: founders ' +
    F.pct(CT.founderPct(aggrTerms)));
  ok('turning on the terms flips the result',
    CT.founderPct(aggrTerms) < CT.founderPct(mod),
    F.pct(CT.founderPct(aggrTerms)) + ' vs ' + F.pct(CT.founderPct(mod)));

  const oa = CT.optionAnalysis(aggrTerms);
  ok('and the employees granted at the seed strike are underwater',
    oa.pctUnderwater > 0.99, F.pct(oa.pctUnderwater));
  const oam = CT.optionAnalysis(mod);
  ok('while on the modest path they are in the money',
    oam.pctUnderwater < 0.01, F.pct(oam.pctUnderwater));
}

/* --------------------------------------------------------- 10. waterfall basics */
section('10. Waterfall: convert-or-take-preference');
{
  const st = CT.run({
    founders: [{ name: 'Founders', shares: 8000000 }],
    events: [
      { type: 'priced', name: 'Seed', amount: 2000000, postMoney: 10000000 },
      { type: 'priced', name: 'Series A', amount: 10000000, postMoney: 50000000 }
    ]
  });
  const totalPref = CT.totalPreference(st);
  near('total 1x preference = $12M', totalPref, 12000000);

  // low exit: everyone takes preference, common gets zero
  const lo = CT.waterfall(st, 10000000);
  const commonLo = lo.rows.filter((r) => r.cls === 'founder')
    .reduce((a, b) => a + b.total, 0);
  near('at a $10M exit the founders get $0', commonLo, 0, 1e-6);
  near('and the $12M of claims share the $10M pro-rata by seniority',
    lo.rows.reduce((a, b) => a + b.total, 0), 10000000, 1e-6);

  // high exit: everyone converts
  const hi = CT.waterfall(st, 500000000);
  const A = hi.rows.find((r) => r.name.indexOf('Series A') === 0);
  ok('at a $500M exit Series A converts', !!hi.converted[
    st.holders.find((h) => h.name.indexOf('Series A') === 0).id]);
  near('total distributed == exit value', hi.rows.reduce((a, b) => a + b.total, 0),
    500000000, 1e-6);
  near('Series A gets its 20% of $500M', A.total, 100000000, 1e-4);

  // exactly at the indifference point for Series A: 20% x E = $10M => E = $50M
  const at = CT.waterfall(st, 50000000);
  const A2 = at.rows.find((r) => r.name.indexOf('Series A') === 0);
  near('at a $50M exit Series A is indifferent (gets ~$10M either way)',
    A2.total, 10000000, 1e-3);
}

/* ------------------------------------------- 11. participating preferred, capped */
section('11. Participating preferred and participation caps');
{
  const mk = (participating, cap) => CT.run({
    founders: [{ name: 'Founders', shares: 8000000 }],
    events: [{
      type: 'priced', name: 'A', amount: 10000000, postMoney: 50000000,
      participating: participating, participationCap: cap
    }]
  });
  const np = CT.waterfall(mk(false), 60000000);
  const p = CT.waterfall(mk(true), 60000000);
  const f = (w) => w.rows.filter((r) => r.cls === 'founder').reduce((a, b) => a + b.total, 0);
  ok('participating preferred takes more than non-participating at the same exit',
    f(p) < f(np), F.money(f(p)) + ' vs ' + F.money(f(np)));
  const inv = (w) => w.rows.find((r) => r.name === 'A investors').total;
  near('non-participating converts: 20% of $60M = $12M', inv(np), 12000000, 1e-4);
  near('participating: $10M pref + 20% of remaining $50M = $20M', inv(p), 20000000, 1e-4);
  const capped = CT.waterfall(mk(true, 1.5), 60000000);
  near('capped at 1.5x => $15M', inv(capped), 15000000, 1e-4);
  near('capped case still distributes the full exit',
    capped.rows.reduce((a, b) => a + b.total, 0), 60000000, 1e-6);
}

/* --------------------------------------------------------------- 12. seniority */
section('12. Seniority: last money in gets paid first');
{
  const st = CT.run({
    founders: [{ name: 'Founders', shares: 8000000 }],
    events: [
      { type: 'priced', name: 'Seed', amount: 3000000, postMoney: 10000000, seniority: 1 },
      { type: 'priced', name: 'B', amount: 20000000, postMoney: 80000000, seniority: 2 }
    ]
  });
  const w = CT.waterfall(st, 15000000);
  const seed = w.rows.find((r) => r.name.indexOf('Seed') === 0);
  const b = w.rows.find((r) => r.name.indexOf('B ') === 0);
  near('B (senior) is paid its full $20M claim first... but only $15M exists',
    b.total, 15000000, 1e-6);
  near('Seed gets $0 despite being 1x preferred', seed.total, 0, 1e-6);

  const pari = CT.waterfall(st, 15000000, { pariPassu: true });
  const seedP = pari.rows.find((r) => r.name.indexOf('Seed') === 0);
  near('pari passu instead: seed gets 3/23 of $15M', seedP.total, 15000000 * 3 / 23, 1e-4);
  console.log('       => identical company, identical exit. Seniority alone moved ' +
    F.money(seedP.total) + ' from the seed investor to the later round.');
}

/* --------------------------------------------- 13. what ACTUALLY wipes out an
      early investor who sits out a down round.
      NOTE: an earlier version of this test asserted that plain pay-to-play alone
      destroys the early holder. The engine says otherwise and the engine is
      right — losing a 1x preference on a small check is nearly costless at a big
      exit, because you would have converted to common anyway. Four cases below,
      which is what the tool ships. */
section('13. Sitting out a down round: four cases, only two of which hurt');
{
  const build = (mode) => {
    const ev = [
      {
        type: 'priced', name: 'Seed', amount: 1000000, postMoney: 6000000,
        investors: [{ name: 'Us', amount: 1000000, isYou: true }]
      },
      { type: 'priced', name: 'Series A', amount: 12000000, postMoney: 50000000,
        antiDilution: mode === 'ratchet' ? 'ratchet' : 'none' }
    ];
    if (mode === 'recap') {
      // A real cram-down: the damage is the pre-money number, not the split.
      ev.push({
        type: 'recap', name: 'Recapitalisation', amount: 8000000, preMoney: 1500000,
        reverseSplitRatio: 10, seniority: 99
      });
    } else {
      ev.push({
        type: 'priced', name: 'Down round', amount: 8000000, preMoney: 8000000,
        payToPlay: true, followers: mode === 'follow' ? ['Us'] : [], seniority: 9,
        investors: mode === 'follow'
          ? [{ name: 'Down investors', amount: 7000000 },
             { name: 'Us', amount: 1000000, isYou: true }]
          : [{ name: 'Down investors', amount: 8000000 }]
      });
    }
    return CT.run({ founders: [{ name: 'Founders', shares: 8000000 }], events: ev });
  };
  const val = (w) => w.rows.filter((r) => r.isYou).reduce((a, b) => a + b.total, 0);
  const inv = (st) => st.holders.filter((h) => h.isYou).reduce((a, b) => a + b.invested, 0);
  const cases = ['clean', 'ratchet', 'follow', 'recap'];
  const res = {};
  cases.forEach((m) => {
    const st = build(m);
    const w2 = CT.waterfall(st, 2000000000);
    res[m] = {
      pct: CT.youPct(st), out2b: val(w2), inv: inv(st),
      moic: val(w2) / inv(st)
    };
    console.log('       ' + m.padEnd(8) + ' our stake ' + F.pct(res[m].pct, 2) +
      ', at a $2B exit ' + F.money(res[m].out2b) + ' on ' + F.money(res[m].inv) +
      ' = ' + res[m].moic.toFixed(0) + 'x');
  });
  ok('sitting out a CLEAN down round barely hurts — still a big multiple',
    res.clean.moic > 90, res.clean.moic.toFixed(0) + 'x');
  ok('someone else\'s full ratchet is a direct transfer out of us',
    res.ratchet.pct < res.clean.pct * 0.6,
    F.pct(res.ratchet.pct) + ' vs ' + F.pct(res.clean.pct));
  ok('following the round roughly doubles the dollars back',
    res.follow.out2b > res.clean.out2b * 1.7);
  ok('a RECAP at a punitive pre-money cuts our stake by ~3x',
    res.recap.pct < res.clean.pct * 0.4,
    F.pct(res.recap.pct) + ' vs ' + F.pct(res.clean.pct));
  ok('and it costs roughly two thirds of the dollars back',
    res.recap.moic < res.clean.moic * 0.45,
    res.recap.moic.toFixed(0) + 'x vs ' + res.clean.moic.toFixed(0) + 'x');

  // and prove the reverse split itself is percentage-neutral
  const recapNoSplit = CT.run({
    founders: [{ name: 'Founders', shares: 8000000 }],
    events: [
      { type: 'priced', name: 'Seed', amount: 1000000, postMoney: 6000000,
        investors: [{ name: 'Us', amount: 1000000, isYou: true }] },
      { type: 'priced', name: 'Series A', amount: 12000000, postMoney: 50000000 },
      { type: 'recap', name: 'Recap', amount: 8000000, preMoney: 1500000,
        reverseSplitRatio: 1, seniority: 99 }
    ]
  });
  near('a 1-for-10 reverse split changes NOBODY\'s percentage',
    res.recap.pct, CT.youPct(recapNoSplit), 1e-9);
  console.log('       => so the lesson is not "a down round wipes you out", and it is ' +
    'not the reverse split either. It is: a ratchet you do not hold, and a ' +
    'cram-down pre-money you cannot defend.');
}

/* ------------------------------------------------------ 14. Airtable-shaped exit */
section('14. The peak-round exit (Airtable shape)');
{
  const st = CT.run({
    founders: [{ name: 'Founders + early common', shares: 60000000 }],
    initialPool: 5000000,
    events: [
      {
        type: 'priced', name: 'Seed', amount: 3000000, postMoney: 30000000,
        investors: [{ name: 'Seed fund', amount: 3000000, isYou: true }]
      },
      { type: 'grant', name: 'Early team', pctOfFd: 0.03, headcount: 40, tier: 'senior' },
      { type: 'priced', name: 'Growth', amount: 270000000, preMoney: 5500000000 },
      { type: 'poolTopUp', targetPct: 0.14 },
      { type: 'grant', name: 'Peak-era hires', pctOfFd: 0.05, headcount: 300, tier: 'senior' },
      { type: 'priced', name: 'Peak round', amount: 735000000, preMoney: 11000000000 }
    ]
  });
  const w = CT.waterfall(st, 2250000000);
  const peak = w.rows.find((r) => r.name.indexOf('Peak round') === 0);
  const growth = w.rows.find((r) => r.name.indexOf('Growth') === 0);
  const seed = w.rows.find((r) => r.name === 'Seed fund');
  const peakTeam = w.rows.find((r) => r.name === 'Peak-era hires');
  console.log('       peak round: in ' + F.money(peak.invested) + ', out ' +
    F.money(peak.total) + ' = ' + (peak.total / peak.invested).toFixed(2) + 'x');
  console.log('       growth    : in ' + F.money(growth.invested) + ', out ' +
    F.money(growth.total) + ' = ' + (growth.total / growth.invested).toFixed(2) + 'x');
  console.log('       seed fund : in ' + F.money(seed.invested) + ', out ' +
    F.money(seed.total) + ' = ' + (seed.total / seed.invested).toFixed(1) + 'x');
  console.log('       peak hires: ' + peakTeam.note);
  ok('peak round returns ~1.0x (takes its preference)',
    Math.abs(peak.total / peak.invested - 1) < 0.02);
  ok('seed fund still does well', seed.total / seed.invested > 5);
  ok('peak-era employee grants are worthless', peakTeam.total < 1);
  near('everything adds to the exit value',
    w.rows.reduce((a, b) => a + b.total, 0), 2250000000, 1e-5);
}

/* ------------------------------------------- 15. round count beats round price */
section('15. Round COUNT dominates round PRICE (the hardtech finding)');
{
  const path = (n, dilutionEach) => {
    const evs = [];
    let post = 20e6;
    for (let i = 0; i < n; i++) {
      const amt = post * dilutionEach;
      evs.push({ type: 'priced', name: 'R' + (i + 1), amount: amt, postMoney: post });
      post = post * 3;
    }
    return CT.run({ founders: [{ name: 'Founders', shares: 10000000 }], events: evs });
  };
  const ten = path(10, 0.20);
  const four = path(4, 0.20);
  console.log('       10 rounds at 20% each: founders ' + F.pct(CT.founderPct(ten)));
  console.log('        4 rounds at 20% each: founders ' + F.pct(CT.founderPct(four)));
  near('10 x 20% => 0.8^10 = 10.7%', CT.founderPct(ten), Math.pow(0.8, 10), 1e-6);
  near(' 4 x 20% => 0.8^4  = 41.0%', CT.founderPct(four), Math.pow(0.8, 4), 1e-6);

  // a founder who negotiates 25% better dilution on all ten rounds
  const tenBetter = path(10, 0.15);
  console.log('       10 rounds at 15% each (25% better every time): founders ' +
    F.pct(CT.founderPct(tenBetter)));
  ok('four rounds at market beats ten rounds negotiated 25% better',
    CT.founderPct(four) > CT.founderPct(tenBetter),
    F.pct(CT.founderPct(four)) + ' vs ' + F.pct(CT.founderPct(tenBetter)));
}

/* --------------------------------------------------- 16. break-even 5% manoeuvre */
section('16. The 5% primary + option make-whole');
{
  const common = {
    founders: [{ name: 'Founders', shares: 9000000 }],
    initialPool: 1000000
  };
  const setup = [
    { type: 'priced', name: 'Seed', amount: 6000000, postMoney: 60000000 },
    { type: 'grant', name: 'Team', pctOfFd: 0.07, headcount: 30, tier: 'senior' }
  ];
  // (a) needs the money: real round in a corrected market
  const needsIt = CT.run(Object.assign({}, common, {
    events: setup.concat([
      { type: 'priced', name: 'Series A (needed)', amount: 15000000, preMoney: 35000000,
        poolTargetPct: 0.15, poolTiming: 'pre' }
    ])
  }));
  // (b) at break-even: 5% primary at a modest up price, then make everyone whole
  const breakEven = CT.run(Object.assign({}, common, {
    events: setup.concat([
      { type: 'priced', name: '5% primary', amount: 3800000, preMoney: 72000000 },
      { type: 'regrant', name: 'Make-whole', mode: 'cancel-and-regrant' },
      { type: 'secondary', name: 'Employee secondary', seller: 'Team',
        pctOfHolding: 0.20, buyer: 'Secondary buyer' }
    ])
  }));
  console.log('       needs the round : founders ' + F.pct(CT.founderPct(needsIt)) +
    ', options underwater ' + F.pct(CT.optionAnalysis(needsIt).pctUnderwater));
  console.log('       at break-even   : founders ' + F.pct(CT.founderPct(breakEven)) +
    ', options underwater ' + F.pct(CT.optionAnalysis(breakEven).pctUnderwater));
  ok('break-even path keeps far more founder ownership',
    CT.founderPct(breakEven) > CT.founderPct(needsIt) + 0.10);
  ok('break-even path leaves nobody underwater',
    CT.optionAnalysis(breakEven).pctUnderwater < 0.01);
  ok('needing the round leaves the team underwater',
    CT.optionAnalysis(needsIt).pctUnderwater > 0.9);
}

/* ---------------------------------------------------------- 17. attrition model */
section('17. Attrition model responds correctly to underwater depth');
{
  const mk = (aPre) => CT.run({
    founders: [{ name: 'Founders', shares: 9000000 }],
    initialPool: 1000000,
    events: [
      { type: 'priced', name: 'Seed', amount: 5000000, postMoney: 50000000 },
      { type: 'grant', name: 'Senior hires', pctOfFd: 0.05, headcount: 15, tier: 'senior' },
      { type: 'grant', name: 'Execs', pctOfFd: 0.03, headcount: 4, tier: 'exec' },
      { type: 'priced', name: 'A', amount: 8000000, preMoney: aPre }
    ]
  });
  const up = CT.attritionModel(mk(90e6));
  const flat = CT.attritionModel(mk(45e6));
  const down = CT.attritionModel(mk(20e6));
  [['up round', up], ['flat-ish', flat], ['−55% down', down]].forEach(([n, m]) => {
    console.log('       ' + n.padEnd(10) + ' senior 12-mo departure ' +
      F.pct(m.seniorRate, 1) + ' (baseline ' + F.pct(m.seniorBaselineRate, 1) +
      ', hazard ' + m.seniorHazardRatio.toFixed(2) + 'x), lost execution ' +
      m.lostExecutionMonths.toFixed(1) + ' months');
  });
  near('an up round leaves attrition at baseline', up.seniorHazardRatio, 1, 0.001);
  ok('a down round raises it', down.seniorHazardRatio > 1.8);
  ok('monotone in severity', down.seniorRate > flat.seniorRate &&
    flat.seniorRate >= up.seniorRate);
  ok('rates stay in [0,1]', down.seniorRate < 1 && down.seniorRate > 0);
}

/* ------------------------------------------------------- 18. conservation checks */
section('18. Conservation: waterfalls always distribute exactly the exit value');
{
  const st = CT.run({
    founders: [{ name: 'F1', shares: 6000000 }, { name: 'F2', shares: 3000000 }],
    initialPool: 1000000,
    events: [
      { type: 'safe', name: 'SAFE', amount: 500000, cap: 8000000, capType: 'post' },
      { type: 'priced', name: 'Seed', amount: 3000000, postMoney: 15000000, antiDilution: 'bbwa' },
      { type: 'grant', name: 'Hires 1', pctOfFd: 0.04, headcount: 10, tier: 'senior' },
      { type: 'priced', name: 'A', amount: 10000000, postMoney: 60000000,
        poolTargetPct: 0.12, poolTiming: 'pre', participating: true, participationCap: 3 },
      { type: 'grant', name: 'Hires 2', pctOfFd: 0.05, headcount: 40, tier: 'staff' },
      { type: 'priced', name: 'Down', amount: 12000000, preMoney: 24000000,
        antiDilution: 'ratchet', seniority: 9 }
    ]
  });
  let allOk = true;
  [0, 1e6, 12e6, 25e6, 40e6, 75e6, 150e6, 400e6, 1e9, 5e9].forEach((E) => {
    const w = CT.waterfall(st, E);
    const tot = w.rows.reduce((a, b) => a + b.total, 0) -
      w.rows.reduce((a, b) => a + b.secondary, 0);
    if (Math.abs(tot - E) > Math.max(1, E * 1e-9)) {
      allOk = false;
      console.log('       MISMATCH at E=' + F.money(E) + ': distributed ' + F.money(tot));
    }
  });
  ok('all ten exit values conserve value exactly', allOk);
  const be = CT.commonBreakeven(st);
  console.log('       common breakeven exit = ' + F.money(be) +
    ' (total preference ' + F.money(CT.totalPreference(st)) + ')');
  ok('breakeven is at or above total preference', be >= CT.totalPreference(st) * 0.99);
  const below = CT.waterfall(st, be * 0.9);
  const fnd = below.rows.filter((r) => r.cls === 'founder').reduce((a, b) => a + b.total, 0);
  ok('just below breakeven, founders get ~nothing', fnd < 1e4, F.money(fnd));
}

/* ------------------------------------------------- 19. max defensible price */
section('19. Max defensible price');
{
  const r = CT.maxDefensiblePrice({
    currentMetric: 1000000, metricAtNextRaise: 5000000,
    multipleFlat: 12, proposedPost: 50000000
  });
  near('flat-market ceiling = $5M ARR x 12 = $60M', r.flat, 60000000);
  near('corrected ceiling = half that', r.corrected, 30000000);
  ok('$50M post survives a flat market', r.survivesFlat);
  ok('$50M post does NOT survive a correction', !r.survivesCorrection);
  near('required multiple at next raise = 10x', r.requiredMultipleAtNext, 10);
}

console.log('\n' + '='.repeat(64));
console.log(pass + ' passed, ' + fail + ' failed');
console.log('='.repeat(64));
process.exit(fail ? 1 : 0);
