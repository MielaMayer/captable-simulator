/* =============================================================================
   CAP TABLE ENGINE
   -----------------------------------------------------------------------------
   Pure math. No DOM. Everything here is share-count arithmetic; percentages are
   only ever derived at the end. That is deliberate: nearly every cap-table error
   in the wild comes from doing the math in percentages.

   Every function that changes the cap table also appends a human-readable
   `steps` trail with the actual arithmetic substituted in. The UI renders that
   trail verbatim. If a number appears on screen without a matching line in the
   trail, that is a bug.
   ========================================================================== */

(function (root) {
  'use strict';

  const EPS = 1e-9;

  // ---------------------------------------------------------------- utilities
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  function fmtShares(n) {
    return Math.round(n).toLocaleString('en-US');
  }
  function fmtMoney(n, dp) {
    const d = dp === undefined ? 0 : dp;
    const abs = Math.abs(n);
    if (abs >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return '$' + (n / 1e6).toFixed(abs >= 1e8 ? 0 : 1) + 'M';
    if (abs >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'k';
    return '$' + n.toFixed(d);
  }
  function fmtPps(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    if (n >= 100) return '$' + n.toFixed(2);
    if (n >= 1) return '$' + n.toFixed(4);
    return '$' + n.toFixed(6);
  }
  function fmtPct(x, dp) {
    return (x * 100).toFixed(dp === undefined ? 2 : dp) + '%';
  }

  /* ---------------------------------------------------------------------------
     HOLDER
     class: 'founder' | 'employee' | 'pool' | 'preferred' | 'common' | 'warrant'
     - 'pool'      : unissued option pool. Counts in fully-diluted. No owner.
     - 'employee'  : an issued option grant tranche. Has a strike and a headcount.
     - 'preferred' : a priced-round position. Has invested $, preference terms.
     - 'common'    : ex-preferred that was stripped (pay-to-play), or plain common.
     - 'warrant'   : penny warrants (strategic). Counted as common-equivalent.
  --------------------------------------------------------------------------- */
  function Holder(o) {
    return Object.assign(
      {
        id: o.id,
        name: o.name,
        cls: o.cls,
        shares: 0,
        // preferred-only
        invested: 0,
        origPps: null,        // original issue price (the conversion price basis)
        convPps: null,        // current conversion price after anti-dilution
        prefMultiple: 1,
        participating: false,
        participationCap: null, // e.g. 3 => capped at 3x invested total
        seniority: 0,           // higher number = paid earlier
        antiDilution: 'none',   // 'none' | 'bbwa' | 'nbwa' | 'ratchet'
        // employee-only
        strike: null,
        headcount: 0,
        tier: 'staff',          // 'exec' | 'senior' | 'staff'
        grantedAtRound: null,
        // bookkeeping
        isYou: false,           // "us" / Third Sphere, for the investor lens
        roundIndex: null,
        color: null
      },
      o
    );
  }

  /* ---------------------------------------------------------------------------
     STATE
  --------------------------------------------------------------------------- */
  function initState(scn) {
    const holders = [];
    (scn.founders || []).forEach((f, i) =>
      holders.push(
        Holder({ id: 'founder-' + i, name: f.name, cls: 'founder', shares: f.shares })
      )
    );
    if (scn.initialPool)
      holders.push(
        Holder({ id: 'pool', name: 'Option pool (unissued)', cls: 'pool', shares: scn.initialPool })
      );

    return {
      scn,
      holders,
      safes: [],            // outstanding convertibles awaiting a priced round
      nonDilutive: [],      // debt / grants / in-kind — no shares, tracked for panels
      fmv: scn.initialFmv || null, // current 409A common FMV per share
      lastPps: null,
      rounds: [],           // one record per priced round / recap
      timeline: [],         // one snapshot per event
      log: [],              // narrative audit trail
      months: 0
    };
  }

  // fully diluted = every share that exists or could exist
  function fdShares(st) {
    return sum(st.holders.map((h) => h.shares));
  }
  function outstandingShares(st) {
    // excludes the unissued pool
    return sum(st.holders.filter((h) => h.cls !== 'pool').map((h) => h.shares));
  }
  function poolHolder(st) {
    return st.holders.find((h) => h.cls === 'pool');
  }
  function ensurePool(st) {
    let p = poolHolder(st);
    if (!p) {
      p = Holder({ id: 'pool', name: 'Option pool (unissued)', cls: 'pool', shares: 0 });
      st.holders.push(p);
    }
    return p;
  }

  function snapshot(st, label, meta) {
    const fd = fdShares(st);
    st.timeline.push({
      label,
      months: st.months,
      fd,
      pps: st.lastPps,
      fmv: st.fmv,
      meta: meta || {},
      holders: st.holders.map((h) => ({
        id: h.id,
        name: h.name,
        cls: h.cls,
        shares: h.shares,
        pct: fd > 0 ? h.shares / fd : 0,
        strike: h.strike,
        isYou: h.isYou
      }))
    });
  }

  /* ===========================================================================
     SAFE / CONVERTIBLE CONVERSION
     ---------------------------------------------------------------------------
     Three instruments, three very different outcomes. This is the part founders
     most often get wrong, so the math is spelled out per instrument.

       post-money SAFE (YC 2018+, today's standard)
         The holder is promised a FIXED PERCENTAGE of the post-money
         capitalisation: pct = amount / cap. "Post-money" here means after all
         SAFEs convert but BEFORE the new round's money. So the SAFE holders'
         percentage is protected against each other; the new round dilutes them.

       pre-money SAFE (pre-2018 standard, still seen)
         Conversion price = cap / (pre-money FD shares EXCLUDING SAFE shares).
         Consequence: stacked pre-money SAFEs dilute each other AND push the
         round's price per share down, so the priced investor gets more shares
         than the headline pre-money implies. Founders eat the difference.

       uncapped SAFE (with or without MFN)
         No cap => converts at the round's own price per share. The early money
         gets no reward at all for being early. If the round happens at a high
         price, the uncapped SAFE holder bought late-stage risk at late-stage
         prices with pre-seed information.
  =========================================================================== */
  function safeConversionPct(safe) {
    if (safe.capType === 'uncapped') return 0;
    return safe.amount / safe.cap;
  }

  /* ===========================================================================
     ANTI-DILUTION
     ---------------------------------------------------------------------------
     A "ratchet" is a contractual promise to an EXISTING preferred holder: if the
     company later sells shares below the price you paid, your conversion price
     is retroactively lowered, so your money converts into more common shares.
     It costs the company nothing in cash — the shares come out of everyone who
     does not have the protection. That means: someone else's ratchet is a direct
     transfer out of the founders, the employees, and any investor without one.

       full ratchet   : conversion price resets all the way to the new price.
                        Brutal, and mostly a 2001/2009/2022 artefact.
       broad-based
       weighted avg   : conversion price falls only in proportion to how much
                        cheap stock was issued relative to the whole cap table.
                        CP2 = CP1 x (A + B) / (A + C)
                          A = fully-diluted shares before the round (broad-based
                              => includes the option pool and outstanding grants)
                          B = shares the new money WOULD have bought at CP1
                          C = shares the new money ACTUALLY buys at the new price
       narrow-based
       weighted avg   : same formula, but A counts only outstanding preferred
                        (as-converted). Smaller A => bigger adjustment => harsher.
  =========================================================================== */
  function antiDilutionNewCp(kind, cp1, newPps, A, newMoney) {
    if (newPps >= cp1 - EPS) return { cp2: cp1, applied: false };
    if (kind === 'ratchet') return { cp2: newPps, applied: true, A: A };
    const B = newMoney / cp1;
    const C = newMoney / newPps;
    const cp2 = cp1 * ((A + B) / (A + C));
    return { cp2: Math.min(cp1, cp2), applied: true, A: A, B: B, C: C };
  }

  /* ===========================================================================
     PRICED ROUND
     ---------------------------------------------------------------------------
     The circularity, stated plainly:
       price per share = pre-money valuation / pre-money fully-diluted shares
     but "pre-money fully-diluted shares" may itself include
       (a) a newly created option pool  (if the pool is taken "pre-money"), and
       (b) shares issued by anti-dilution ratchets, which depend on the price,
       (c) SAFE conversions, some of which depend on the price.
     So the price depends on the share count and the share count depends on the
     price. We solve it by iterating to a fixed point — which is exactly what a
     real financing model does, just with a spreadsheet's circular reference
     turned on.
  =========================================================================== */
  function applyPricedRound(st, ev) {
    const steps = [];
    const roundIdx = st.rounds.length;
    const newMoney = ev.amount;

    // --- 0. Establish the pre-money valuation ------------------------------
    let preMoney;
    if (ev.preMoney != null) preMoney = ev.preMoney;
    else if (ev.postMoney != null) preMoney = ev.postMoney - newMoney;
    else throw new Error(ev.name + ': need preMoney or postMoney');

    if (!(preMoney > 0)) {
      // Guard: a non-positive pre-money is not a price. Clamp so the arithmetic
      // stays meaningful and say so loudly.
      steps.push({
        k: 'Pre-money is not a valuation here',
        warn: true,
        v:
          'This round raises ' + fmtMoney(newMoney) + ' against a pre-money of ' +
          fmtMoney(preMoney) + '. A company cannot be worth nothing and sell shares — ' +
          'in practice this is a recapitalisation, where the old stack is torn up and ' +
          'everyone renegotiates. Clamped to a nominal floor so the rest of the ' +
          'arithmetic still runs; treat the output as directional only.'
      });
      preMoney = Math.max(newMoney * 0.10, 1);
    }
    if (ev._regimeClamped) {
      steps.push({
        k: 'Market regime clamped this round',
        warn: true,
        v:
          'The selected market regime would have priced this round below the amount ' +
          'being raised. That is not a down round any more, it is a recapitalisation. ' +
          'The price has been clamped to a floor of 10% of the raise so the model still ' +
          'produces readable numbers — but read this as "the company could not have ' +
          'raised this round on these terms at all".'
      });
    }

    const baseFd = fdShares(st); // everything already existing, incl. unissued pool
    steps.push({
      k: 'Starting point',
      v:
        'Fully diluted before this round: ' +
        fmtShares(baseFd) +
        ' shares. Pre-money valuation ' +
        fmtMoney(preMoney) +
        ', new money ' +
        fmtMoney(newMoney) +
        ', so post-money ' +
        fmtMoney(preMoney + newMoney) +
        '.'
    });

    const safePctTotal = sum(st.safes.map(safeConversionPct));
    const poolTarget = ev.poolTargetPct || 0;
    const poolTiming = ev.poolTiming || 'pre';

    // --- 1. Fixed-point solve ---------------------------------------------
    let pps = preMoney / Math.max(baseFd, 1);
    let safeShares = [];
    let adExtra = [];
    let poolNew = 0;
    let iter = 0;

    for (iter = 0; iter < 200; iter++) {
      // (a) anti-dilution shares for existing preferred priced above `pps`
      const A_broad = baseFd;
      const A_narrow = sum(
        st.holders.filter((h) => h.cls === 'preferred').map((h) => h.shares)
      );
      adExtra = st.holders.map((h) => {
        if (h.cls !== 'preferred' || h.antiDilution === 'none' || !h.convPps) return 0;
        const A = h.antiDilution === 'nbwa' ? A_narrow : A_broad;
        const r = antiDilutionNewCp(h.antiDilution, h.convPps, pps, A, newMoney);
        if (!r.applied) return 0;
        const target = h.invested / r.cp2;
        return Math.max(0, target - h.shares);
      });
      const adTotal = sum(adExtra);

      // (b) pre-money pool top-up (the standard, investor-favourable case)
      //     Target is a % of the POST-money fully diluted count, but the shares
      //     are created BEFORE pricing, so existing holders alone pay for it.
      //     Solve: (existingPool + poolNew) = target x totalPost
      //     with totalPost = base + safe + ad + poolNew + newShares
      const existingPool = poolHolder(st) ? poolHolder(st).shares : 0;
      const preShares = baseFd + adTotal + sumSafeShares(st, pps, baseFd + adTotal, 0);
      const newShares0 = newMoney / pps;
      if (poolTarget > 0) {
        const withoutPool = preShares + newShares0;
        poolNew = Math.max(0, (poolTarget * withoutPool - existingPool) / (1 - poolTarget));
      } else poolNew = 0;

      // (c) SAFE conversion, given the pre-money share base
      const preBaseForSafe =
        baseFd + adTotal + (poolTiming === 'pre' ? poolNew : 0);
      safeShares = safeSharesDetail(st, pps, preBaseForSafe, ev);

      // (d) re-price
      const denom =
        baseFd +
        adTotal +
        (poolTiming === 'pre' ? poolNew : 0) +
        sum(safeShares.map((s) => s.shares));
      const newPps = preMoney / Math.max(denom, 1);
      if (Math.abs(newPps - pps) < 1e-12) { pps = newPps; break; }
      pps = newPps;
    }

    // --- 1b. Is the anti-dilution promise even satisfiable? ------------------
    // A full ratchet promises the protected holder `invested / newPrice` shares.
    // Solving the fixed point gives  pps = (preMoney − protectedInvested) / (base − protectedShares).
    // If the protected capital is worth MORE than the entire pre-money valuation,
    // there is no positive price that satisfies the promise. That is not a bug in
    // the model — it is the exact moment a financing stops being a down round and
    // becomes a recapitalisation, because the contract cannot be honoured.
    let ratchetUnsatisfiable = false;
    if (!isFinite(pps) || pps <= 0) {
      ratchetUnsatisfiable = true;
      const protectedInv = sum(
        st.holders
          .filter((h) => h.cls === 'preferred' && h.antiDilution === 'ratchet')
          .map((h) => h.invested)
      );
      // Clamp: let the protected holders take at most `cap` of the pre-money
      // count, and price off that. Deliberately conservative, and flagged.
      const capPct = ev.maxRatchetPct != null ? ev.maxRatchetPct : 0.90;
      const others = baseFd - sum(
        st.holders.filter((h) => h.antiDilution === 'ratchet').map((h) => h.shares)
      );
      const protectedTarget = (capPct / (1 - capPct)) * others;
      const denom = others + protectedTarget;
      pps = preMoney / Math.max(denom, 1);
      adExtra = st.holders.map((h) =>
        h.antiDilution === 'ratchet' && h.cls === 'preferred'
          ? Math.max(0, protectedTarget * (h.invested / Math.max(protectedInv, 1)) - h.shares)
          : 0
      );
      poolNew = 0;
      safeShares = safeSharesDetail(st, pps, denom, ev);
      steps.push({
        k: 'The ratchet cannot be honoured',
        warn: true,
        v:
          'The protected round put in ' + fmtMoney(protectedInv) +
          ' but this round values the whole company at ' + fmtMoney(preMoney) +
          ' pre-money. A full ratchet would have to issue them more than 100% of the ' +
          'company, so there is no price that satisfies the contract. In the real ' +
          'world this is the point where the round stops being a down round and ' +
          'becomes a recapitalisation: the lawyers reopen the documents, the old ' +
          'preference stack gets torn up, and everyone renegotiates from scratch. ' +
          'The model clamps the protected holders at ' + fmtPct(capPct, 0) +
          ' so the rest of the arithmetic still runs — treat the output as directional.'
      });
    }

    const adTotal = sum(adExtra);
    const existingPool = poolHolder(st) ? poolHolder(st).shares : 0;
    const safeSharesTotal = sum(safeShares.map((s) => s.shares));
    const preMoneyFd =
      baseFd + adTotal + (poolTiming === 'pre' ? poolNew : 0) + safeSharesTotal;
    const newShares = newMoney / pps;

    // --- 2. Narrate, in order ---------------------------------------------
    if (st.safes.length) {
      st.safes.forEach((s, i) => {
        const d = safeShares[i];
        steps.push({
          k: 'Convert ' + s.name,
          v: d.explain
        });
      });
    }

    if (adTotal > EPS) {
      st.holders.forEach((h, i) => {
        if (adExtra[i] > EPS) {
          const A = h.antiDilution === 'nbwa'
            ? sum(st.holders.filter((x) => x.cls === 'preferred').map((x) => x.shares))
            : baseFd;
          const r = antiDilutionNewCp(h.antiDilution, h.convPps, pps, A, newMoney);
          const label = h.antiDilution === 'ratchet' ? 'Full ratchet' :
            h.antiDilution === 'nbwa' ? 'Narrow-based weighted average' :
              'Broad-based weighted average';
          steps.push({
            k: 'Anti-dilution: ' + h.name,
            warn: true,
            v:
              label + '. Paid ' + fmtPps(h.convPps) + '/share, new price ' + fmtPps(pps) +
              '. ' +
              (h.antiDilution === 'ratchet'
                ? 'Conversion price resets all the way to ' + fmtPps(pps) + '.'
                : 'CP2 = ' + fmtPps(h.convPps) + ' x (' + fmtShares(r.A) + ' + ' +
                  fmtShares(r.B) + ') / (' + fmtShares(r.A) + ' + ' + fmtShares(r.C) +
                  ') = ' + fmtPps(r.cp2) + '.') +
              ' Their ' + fmtMoney(h.invested) + ' now converts into ' +
              fmtShares(h.invested / r.cp2) + ' shares instead of ' +
              fmtShares(h.shares) + ' — ' + fmtShares(adExtra[i]) +
              ' extra shares, issued free, paid for by everyone without this protection.'
          });
        }
      });
    }

    if (poolNew > EPS) {
      steps.push({
        k: 'Option pool top-up',
        warn: poolTiming === 'pre',
        v:
          'Investor requires the unissued pool to be ' + fmtPct(poolTarget, 1) +
          ' of the post-money company. Pool goes from ' + fmtShares(existingPool) +
          ' to ' + fmtShares(existingPool + poolNew) + ' shares (' +
          fmtShares(poolNew) + ' created). Taken ' +
          (poolTiming === 'pre'
            ? 'PRE-money — so these shares sit inside the pre-money share count. ' +
              'That pushes the price per share DOWN, which means the new investor gets more ' +
              'shares for the same money. The founders and existing holders pay for the whole pool.'
            : 'POST-money — created after pricing, so the new investor is diluted by it too, ' +
              'alongside everyone else. Same headline valuation, materially better for founders.')
      });
    }

    steps.push({
      k: 'Price per share',
      hero: true,
      v:
        fmtPps(pps) + ' = pre-money ' + fmtMoney(preMoney) + ' / ' +
        fmtShares(preMoneyFd) + ' pre-money fully-diluted shares.'
    });
    steps.push({
      k: 'New investor shares',
      v:
        fmtShares(newShares) + ' = ' + fmtMoney(newMoney) + ' / ' + fmtPps(pps) +
        '. That is ' + fmtPct(newShares / (preMoneyFd + newShares), 1) +
        ' of the post-money company.'
    });

    // --- 3. Mutate state ---------------------------------------------------
    // capture "before" for the delta table
    const before = {};
    st.holders.forEach((h) => (before[h.id] = h.shares));
    const beforeFd = baseFd;

    // anti-dilution
    st.holders.forEach((h, i) => {
      if (adExtra[i] > EPS) {
        h.shares += adExtra[i];
        h.convPps = h.invested / h.shares;
      }
    });
    // pool
    if (poolNew > EPS) ensurePool(st).shares += poolNew;
    // SAFEs
    safeShares.forEach((d, i) => {
      const s = st.safes[i];
      st.holders.push(
        Holder({
          id: 'safe-' + roundIdx + '-' + i,
          name: s.name,
          cls: 'preferred',
          shares: d.shares,
          invested: s.amount,
          origPps: d.price,
          convPps: d.price,
          prefMultiple: s.prefMultiple != null ? s.prefMultiple : 1,
          participating: !!s.participating,
          seniority: ev.seniority != null ? ev.seniority : roundIdx,
          antiDilution: s.antiDilution || 'none',
          isYou: !!s.isYou,
          roundIndex: roundIdx
        })
      );
    });
    st.safes = [];

    // new money — split across named investors if given
    const parts = (ev.investors && ev.investors.length)
      ? ev.investors
      : [{ name: ev.name + ' investors', amount: newMoney }];
    parts.forEach((p, i) => {
      const sh = p.amount / pps;
      st.holders.push(
        Holder({
          id: 'r' + roundIdx + '-' + i,
          name: p.name,
          cls: 'preferred',
          shares: sh,
          invested: p.amount,
          origPps: pps,
          convPps: pps,
          prefMultiple: ev.prefMultiple != null ? ev.prefMultiple : 1,
          participating: !!ev.participating,
          participationCap: ev.participationCap != null ? ev.participationCap : null,
          seniority: ev.seniority != null ? ev.seniority : roundIdx + 1,
          antiDilution: ev.antiDilution || 'none',
          isYou: !!p.isYou,
          roundIndex: roundIdx
        })
      );
    });

    // pay-to-play: strip non-participants down to common
    if (ev.payToPlay) {
      st.holders.forEach((h) => {
        if (h.cls !== 'preferred' || h.roundIndex === roundIdx) return;
        const followed = (ev.followers || []).indexOf(h.id) >= 0 ||
          (ev.followers || []).indexOf(h.name) >= 0;
        if (followed) return;
        steps.push({
          k: 'Pay-to-play: ' + h.name,
          warn: true,
          v:
            'Did not invest their pro-rata in this round. Their preferred converts to ' +
            'COMMON: they lose ' + fmtMoney(h.invested * h.prefMultiple) +
            ' of liquidation preference, any anti-dilution protection, and their ' +
            'protective provisions. Their share count does not change — what changes is ' +
            'where they sit in the payout queue. This, not the low price, is what ' +
            'actually wipes out an early investor who sits out a down round.'
        });
        h.cls = 'common';
        h.prefMultiple = 0;
        h.participating = false;
        h.antiDilution = 'none';
        h.strippedFrom = 'preferred';
      });
    }

    // --- 4. Record ---------------------------------------------------------
    const postFd = fdShares(st);
    const isDown = st.lastPps != null && pps < st.lastPps - EPS;
    const isFlat = st.lastPps != null && Math.abs(pps - st.lastPps) <= EPS;

    const deltas = st.holders
      .map((h) => {
        const b = before[h.id];
        if (b === undefined) return null;
        return {
          id: h.id, name: h.name, cls: h.cls,
          pctBefore: b / beforeFd,
          pctAfter: h.shares / postFd,
          sharesBefore: b, sharesAfter: h.shares
        };
      })
      .filter(Boolean);

    const rec = {
      idx: roundIdx,
      kind: 'priced',
      name: ev.name,
      months: st.months,
      amount: newMoney,
      preMoney,
      postMoney: preMoney + newMoney,
      pps,
      prevPps: st.lastPps,
      priceChange: st.lastPps ? pps / st.lastPps - 1 : null,
      isDown, isFlat,
      preMoneyFd, postFd,
      newShares,
      poolNew,
      poolTiming,
      poolTarget,
      adTotal,
      safeSharesTotal,
      steps,
      deltas,
      iterations: iter,
      ev
    };
    st.rounds.push(rec);
    st.lastPps = pps;

    // 409A common FMV. Real-world: common is marked at a discount to the newest
    // preferred price, because common lacks the preference and the rights.
    const disc = ev.fmvDiscount != null ? ev.fmvDiscount
      : (st.scn.fmvDiscount != null ? st.scn.fmvDiscount : 0.30);
    st.fmv = pps * (1 - disc);
    rec.fmv = st.fmv;
    rec.fmvDiscount = disc;
    steps.push({
      k: 'New 409A / common FMV',
      v:
        fmtPps(st.fmv) + ' = ' + fmtPps(pps) + ' preferred price x (1 − ' +
        fmtPct(disc, 0) + ' common discount). This is the number every option ' +
        'granted from here on is struck at — and the number every existing strike ' +
        'is now judged against.'
    });

    snapshot(st, ev.name, {
      kind: 'priced', pps, isDown, isFlat, postMoney: preMoney + newMoney, roundIdx
    });
    return rec;
  }

  // helper: total SAFE shares at a trial price (used inside the fixed point)
  function sumSafeShares(st, pps, preBase, extra) {
    if (!st.safes.length) return 0;
    return sum(safeSharesDetail(st, pps, preBase).map((d) => d.shares));
  }

  function safeSharesDetail(st, pps, preBase, ev) {
    const postSafes = st.safes.filter((s) => s.capType === 'post');
    const pctTotal = sum(postSafes.map(safeConversionPct));
    // For post-money SAFEs: they own pctTotal of the post-SAFE, pre-new-money
    // cap table. So total = preBase / (1 - pctTotal).
    const totalPreNewMoney = pctTotal < 0.999 ? preBase / (1 - pctTotal) : preBase * 1000;

    return st.safes.map((s) => {
      if (s.capType === 'post') {
        const pct = safeConversionPct(s);
        const shares = pct * totalPreNewMoney;
        const price = s.amount / shares;
        return {
          shares, price,
          explain:
            'Post-money SAFE, ' + fmtMoney(s.amount) + ' on a ' + fmtMoney(s.cap) +
            ' post-money cap. Promised ' + fmtMoney(s.amount) + ' / ' + fmtMoney(s.cap) +
            ' = ' + fmtPct(pct, 2) + ' of the company measured AFTER all SAFEs convert ' +
            'but BEFORE the new round money. That works out to ' + fmtShares(shares) +
            ' shares at an effective ' + fmtPps(price) + '/share, versus the round price of ' +
            fmtPps(pps) + '. Discount to the round: ' + fmtPct(1 - price / pps, 0) + '.'
        };
      }
      if (s.capType === 'pre') {
        // conversion price = cap / pre-money FD excluding SAFE shares
        const price0 = s.cap / preBase;
        const disc = s.discount ? pps * (1 - s.discount) : Infinity;
        const price = Math.min(price0, disc);
        const shares = s.amount / price;
        return {
          shares, price,
          explain:
            'Pre-money SAFE, ' + fmtMoney(s.amount) + ' on a ' + fmtMoney(s.cap) +
            ' PRE-money cap. Conversion price = ' + fmtMoney(s.cap) + ' / ' +
            fmtShares(preBase) + ' pre-money shares (which exclude the SAFE shares ' +
            'themselves) = ' + fmtPps(price0) + '.' +
            (isFinite(disc) && disc < price0
              ? ' The ' + fmtPct(s.discount, 0) + ' discount to the round price gives ' +
                fmtPps(disc) + ', which is lower, so that is used.'
              : '') +
            ' Result: ' + fmtShares(shares) + ' shares. Note what just happened — ' +
            'these shares are inside the pre-money count, so they push the round price ' +
            'per share down and the new investor gets more shares. That extra dilution ' +
            'lands on the founders, not on the SAFE holder.'
        };
      }
      // uncapped
      const price = s.discount ? pps * (1 - s.discount) : pps;
      const shares = s.amount / price;
      return {
        shares, price,
        explain:
          'UNCAPPED SAFE, ' + fmtMoney(s.amount) + '. No cap, so it converts at the ' +
          'round price of ' + fmtPps(price) +
          (s.discount ? ' (after a ' + fmtPct(s.discount, 0) + ' discount)' : ' — no discount, no cap') +
          '. ' + fmtShares(shares) + ' shares. Being early bought nothing: this money ' +
          'took pre-seed risk and paid the later round\'s price. If the round happens at ' +
          'a high number, that gap is the entire loss.'
      };
    });
  }

  /* ===========================================================================
     OTHER EVENTS
  =========================================================================== */
  function applyGrant(st, ev) {
    const p = ensurePool(st);
    const fd = fdShares(st);
    let shares = ev.shares;
    if (ev.pctOfFd) shares = ev.pctOfFd * fd;
    shares = Math.min(shares, p.shares); // cannot grant more than the pool holds
    const strike = ev.strike != null ? ev.strike : (st.fmv || 0.01);
    p.shares -= shares;
    st.holders.push(
      Holder({
        id: 'grant-' + st.holders.length,
        name: ev.name,
        cls: 'employee',
        shares,
        strike,
        headcount: ev.headcount || 0,
        tier: ev.tier || 'staff',
        grantedAtRound: st.rounds.length - 1,
        equityShareOfComp: ev.equityShareOfComp != null ? ev.equityShareOfComp : 0.25
      })
    );
    st.log.push({
      kind: 'grant',
      months: st.months,
      text:
        'Granted ' + fmtShares(shares) + ' options to ' + ev.name +
        (ev.headcount ? ' (' + ev.headcount + ' people)' : '') +
        ' at a strike of ' + fmtPps(strike) +
        '. The strike is fixed at today\'s 409A and never changes. Everything that ' +
        'happens to the share price from here decides whether these are worth anything.'
    });
    snapshot(st, ev.name, { kind: 'grant', strike });
  }

  function applyPoolTopUp(st, ev) {
    const p = ensurePool(st);
    const fdNow = fdShares(st);
    const target = ev.targetPct;
    // standalone top-up (no new money): pool = target% of post-top-up FD
    const need = Math.max(0, (target * fdNow - p.shares) / (1 - target));
    p.shares += need;
    st.log.push({
      kind: 'pool',
      months: st.months,
      text:
        'Pool topped up by ' + fmtShares(need) + ' shares to reach ' +
        fmtPct(target, 1) + ' of fully diluted. Everyone existing is diluted by ' +
        fmtPct(need / (fdNow + need), 2) + '.'
    });
    snapshot(st, ev.name || 'Pool top-up', { kind: 'pool' });
  }

  function applyRegrant(st, ev) {
    // make-whole: for every underwater tranche, issue enough new options at the
    // current FMV to restore the holder's paper spread
    const p = ensurePool(st);
    const fmv = st.fmv;
    let issued = 0;
    const notes = [];
    st.holders.filter((h) => h.cls === 'employee').forEach((h) => {
      if (h.strike == null || fmv == null) return;
      if (h.strike <= fmv) return; // already in the money
      // restore the spread they were "promised" at grant: assume the target was
      // the spread they would have at a modest up-case, or simply zero-out the
      // strike by regranting at FMV on the same share count (cancel & regrant).
      if (ev.mode === 'cancel-and-regrant') {
        const newSh = Math.min(h.shares, p.shares);
        p.shares -= newSh;
        h.strike = fmv;
        h.shares = newSh;
        issued += 0;
        notes.push(h.name + ': cancelled and regranted at ' + fmtPps(fmv) + '.');
      } else {
        // top-up: grant extra shares so total intrinsic value matches the old
        // notional value of the grant (shares x original strike-era FMV spread)
        const targetValue = (ev.targetSpreadPerShare != null
          ? ev.targetSpreadPerShare
          : h.strike * 0.5) * h.shares;
        const perShare = Math.max(fmv * 0.999, 1e-9);
        const extra = Math.min(targetValue / perShare, p.shares);
        p.shares -= extra;
        st.holders.push(
          Holder({
            id: 'regrant-' + st.holders.length,
            name: h.name + ' (make-whole)',
            cls: 'employee',
            shares: extra,
            strike: fmv,
            headcount: h.headcount,
            tier: h.tier
          })
        );
        issued += extra;
        notes.push(
          h.name + ': ' + fmtShares(extra) + ' new options at ' + fmtPps(fmv) + '.'
        );
      }
    });
    st.log.push({
      kind: 'regrant',
      months: st.months,
      text:
        'Option make-whole. ' + notes.join(' ') +
        ' This is only affordable when total dilution from the event was small — ' +
        'which is the whole point of doing a 5% primary instead of a real round.'
    });
    snapshot(st, ev.name || 'Option make-whole', { kind: 'regrant' });
  }

  function applySecondary(st, ev) {
    // ownership transfer, zero dilution. Cash to the seller.
    const seller = st.holders.find((h) => h.id === ev.sellerId || h.name === ev.seller);
    if (!seller) return;
    const shares = Math.min(ev.shares != null ? ev.shares : (ev.pctOfHolding || 0) * seller.shares, seller.shares);
    const price = ev.pricePerShare != null ? ev.pricePerShare : st.lastPps;
    seller.shares -= shares;
    seller.secondaryProceeds = (seller.secondaryProceeds || 0) + shares * price;
    const buyerName = ev.buyer || 'Secondary buyer';
    let buyer = st.holders.find((h) => h.name === buyerName);
    if (!buyer) {
      buyer = Holder({
        id: 'secondary-' + st.holders.length, name: buyerName, cls: 'common', shares: 0
      });
      st.holders.push(buyer);
    }
    buyer.shares += shares;
    buyer.invested = (buyer.invested || 0) + shares * price;
    st.log.push({
      kind: 'secondary',
      months: st.months,
      text:
        seller.name + ' sold ' + fmtShares(shares) + ' shares at ' + fmtPps(price) +
        ' for ' + fmtMoney(shares * price) + ' in CASH. No new shares were created, so ' +
        'nobody was diluted — the ownership just moved. This is the move that solves ' +
        'retention outright instead of papering over it: paper becomes money.'
    });
    snapshot(st, ev.name || 'Secondary sale', { kind: 'secondary' });
  }

  function applyRecap(st, ev) {
    const steps = [];

    // Step 1: strip the whole existing preferred stack down to common.
    st.holders.forEach((h) => {
      if (h.cls !== 'preferred') return;
      if ((ev.exempt || []).indexOf(h.id) >= 0) return;
      h.cls = 'common';
      h.prefMultiple = 0;
      h.participating = false;
      h.antiDilution = 'none';
      h.strippedFrom = 'preferred';
    });
    steps.push({
      k: 'Every existing preferred is stripped to common',
      warn: true,
      v:
        'The entire old liquidation preference stack is deleted, along with all ' +
        'anti-dilution protection and protective provisions. Fresh money comes in ' +
        'on top as new senior preferred. Nobody below it has downside protection ' +
        'any more.'
    });

    // Step 2: the reverse split. Worth being precise about, because it is widely
    // misdescribed — including in my own earlier notes.
    const ratio = ev.reverseSplitRatio || 1;
    if (ratio > 1) {
      st.holders.forEach((h) => { h.shares = h.shares / ratio; });
      steps.push({
        k: 'Reverse split (1-for-' + ratio + ')',
        v:
          'Every ' + ratio + ' shares become 1. Worth being exact about this: a ' +
          'reverse split is PERCENTAGE-NEUTRAL. It divides every existing holder ' +
          'by the same number and, because the pre-money valuation is unchanged, it ' +
          'multiplies the price per share by the same number — so the new money buys ' +
          'proportionally fewer shares and everyone ends up exactly where they would ' +
          'have without it. It exists to make the share price look respectable again ' +
          'and to reset option strikes to a sane number. It is not the thing that ' +
          'hurts you. The thing that hurts you is the pre-money valuation on the next line.'
      });
    }
    steps.push({
      k: 'Where the damage actually comes from',
      warn: true,
      v:
        'New money of ' + fmtMoney(ev.amount) + ' at a pre-money of ' +
        fmtMoney(ev.preMoney != null ? ev.preMoney : (ev.postMoney - ev.amount)) +
        '. That single number is the cram-down: it hands the new investor ' +
        fmtPct(ev.amount / ((ev.preMoney != null ? ev.preMoney : ev.postMoney - ev.amount) + ev.amount), 1) +
        ' of the company in one event, and it is the reason everyone below ends up ' +
        'with a rounding error.'
    });
    const rec = applyPricedRound(st, Object.assign({}, ev, {
      name: ev.name, seniority: 999, antiDilution: ev.newAntiDilution || 'none'
    }));
    rec.kind = 'recap';
    rec.steps = steps.concat(rec.steps);
    return rec;
  }

  function applyNonDilutive(st, ev) {
    const rec = Object.assign({ months: st.months }, ev);
    rec.effectiveCapital = ev.kind === 'revolver'
      ? ev.amount * (ev.recycleTimes || 1)
      : ev.amount;
    st.nonDilutive.push(rec);
    st.log.push({
      kind: 'nonDilutive',
      months: st.months,
      text:
        ev.name + ': ' + fmtMoney(ev.amount) +
        (ev.kind === 'revolver'
          ? ' revolving facility, recycled ' + (ev.recycleTimes || 1) +
            'x => ' + fmtMoney(rec.effectiveCapital) + ' of total deployment'
          : '') +
        '. Zero shares issued. Zero dilution. ' +
        (ev.note || '')
    });
    snapshot(st, ev.name, { kind: 'nonDilutive' });
  }

  /* ===========================================================================
     RUN
  =========================================================================== */
  function run(scn) {
    const st = initState(scn);
    snapshot(st, 'Founding', { kind: 'start' });
    (scn.events || []).forEach((ev) => {
      st.months = ev.months != null ? ev.months : st.months;
      switch (ev.type) {
        case 'safe':
          st.safes.push(ev);
          st.log.push({
            kind: 'safe', months: st.months,
            text:
              ev.name + ': ' + fmtMoney(ev.amount) + ' on a ' +
              (ev.capType === 'uncapped' ? 'NO cap (uncapped)' :
                fmtMoney(ev.cap) + ' ' + (ev.capType === 'post' ? 'post-money' : 'pre-money') + ' cap') +
              (ev.discount ? ', ' + fmtPct(ev.discount, 0) + ' discount' : '') +
              '. No shares issued yet — a SAFE creates nothing until a priced round happens. ' +
              'It is a promise about a future share count.'
          });
          snapshot(st, ev.name, { kind: 'safe' });
          break;
        case 'priced': applyPricedRound(st, ev); break;
        case 'recap': applyRecap(st, ev); break;
        case 'grant': applyGrant(st, ev); break;
        case 'poolTopUp': applyPoolTopUp(st, ev); break;
        case 'regrant': applyRegrant(st, ev); break;
        case 'secondary': applySecondary(st, ev); break;
        case 'nonDilutive': applyNonDilutive(st, ev); break;
        default: throw new Error('unknown event type ' + ev.type);
      }
    });
    return st;
  }

  /* ===========================================================================
     EXIT WATERFALL
     ---------------------------------------------------------------------------
     This is where cap-table tools quietly go wrong, so here is the algorithm in
     full.

     1. Preferred holders have a LIQUIDATION PREFERENCE: a promise to be paid a
        fixed amount (usually 1x their money) before common sees anything.
     2. NON-PARTICIPATING preferred must CHOOSE: take the preference, OR convert
        to common and take their percentage. They take whichever is larger. That
        choice is per-holder and it depends on the exit value — and on what the
        others choose. So we iterate to a stable set.
     3. PARTICIPATING preferred does not choose: it takes the preference AND
        shares in the remainder (optionally capped at Nx its money).
     4. SENIORITY: in a "stacked" cap table the later money is paid first. Within
        the same tier, claims are paid pro-rata to claim size ("pari passu").
     5. Options only pay out if the per-share proceeds exceed the strike. An
        out-of-the-money option is worth exactly zero and is excluded from the
        denominator — which is why the residual per-share number moves as the
        exit value moves.
  =========================================================================== */
  function waterfall(st, exitValue, opts) {
    opts = opts || {};
    const prefs = st.holders.filter((h) => h.cls === 'preferred' && h.invested > 0);
    const converted = {};

    let result = null;
    for (let pass = 0; pass < 40; pass++) {
      result = distribute(st, exitValue, converted, opts);
      let changed = false;
      prefs.forEach((h) => {
        // Uncapped participating preferred never converts — it already gets its
        // money back AND its full percentage. Everyone else has a ceiling, and
        // converts to common the moment the as-converted value clears it.
        if (h.participating && h.participationCap == null) return;
        const asConv = result.commonPps * h.shares;
        const ceiling = h.participating
          ? h.invested * h.participationCap
          : h.invested * h.prefMultiple;
        const want = asConv > ceiling + 1e-6;
        if (!!converted[h.id] !== want) { converted[h.id] = want; changed = true; }
      });
      if (!changed) break;
    }
    result.converted = converted;
    result.exitValue = exitValue;
    return result;
  }

  function distribute(st, exitValue, converted, opts) {
    const rows = [];
    let remaining = exitValue;

    const prefs = st.holders.filter(
      (h) => h.cls === 'preferred' && h.invested > 0 && !converted[h.id]
    );
    // group by seniority, highest first
    const tiers = {};
    prefs.forEach((h) => {
      const k = opts.pariPassu ? 0 : h.seniority;
      (tiers[k] = tiers[k] || []).push(h);
    });
    const tierKeys = Object.keys(tiers).map(Number).sort((a, b) => b - a);

    const prefPaid = {};
    let totalPrefClaim = 0;
    tierKeys.forEach((k) => {
      const grp = tiers[k];
      const claims = grp.map((h) => h.invested * h.prefMultiple);
      const claim = sum(claims);
      totalPrefClaim += claim;
      if (remaining >= claim - EPS) {
        grp.forEach((h, i) => (prefPaid[h.id] = claims[i]));
        remaining -= claim;
      } else {
        const r = claim > 0 ? remaining / claim : 0;
        grp.forEach((h, i) => (prefPaid[h.id] = claims[i] * r));
        remaining = 0;
      }
    });
    // participating preferred that has already been paid its preference still
    // shares in the residual
    st.holders.forEach((h) => {
      if (h.cls === 'preferred' && h.invested > 0 && converted[h.id]) prefPaid[h.id] = 0;
    });

    // ---- residual to common ------------------------------------------------
    // Two interacting unknowns here, both solved by iteration:
    //   (a) which options are in the money (an out-of-the-money option is worth
    //       zero and drops out of the denominator, which raises the per-share
    //       number for everyone else),
    //   (b) which capped participating holders have hit their cap (once capped
    //       they stop sharing, and their forgone upside flows back to everyone
    //       still sharing — which can push a second holder over its own cap).
    const commonLike = st.holders.filter(
      (h) => h.cls === 'founder' || h.cls === 'common' || h.cls === 'warrant'
    );
    const grants = st.holders.filter((h) => h.cls === 'employee');
    const convertedPrefs = st.holders.filter(
      (h) => h.cls === 'preferred' && converted[h.id]
    );
    const participating = st.holders.filter(
      (h) => h.cls === 'preferred' && h.participating && !converted[h.id]
    );

    const cappedOut = {};
    let itm = grants.map(() => true);
    let commonPps = 0;
    const residOverride = {};

    for (let outer = 0; outer < 25; outer++) {
      const active = participating.filter((h) => !cappedOut[h.id]);
      const capped = participating.filter((h) => cappedOut[h.id]);

      // A capped holder takes exactly its cap in total (preference + share).
      let cappedNeed = capped.map((h) =>
        Math.max(0, h.invested * h.participationCap - (prefPaid[h.id] || 0))
      );
      let cappedTotal = sum(cappedNeed);
      let pool = remaining - cappedTotal;
      if (pool < 0) {
        // not enough residual to satisfy even the caps — pro-rate what exists
        const r = cappedTotal > 0 ? remaining / cappedTotal : 0;
        cappedNeed = cappedNeed.map((x) => x * r);
        pool = 0;
      }
      capped.forEach((h, i) => (residOverride[h.id] = cappedNeed[i]));

      // inner loop: which options are in the money
      for (let i = 0; i < 30; i++) {
        const denom =
          sum(commonLike.map((h) => h.shares)) +
          sum(convertedPrefs.map((h) => h.shares)) +
          sum(active.map((h) => h.shares)) +
          sum(grants.map((g, j) => (itm[j] ? g.shares : 0)));
        const exercise = sum(grants.map((g, j) => (itm[j] ? g.shares * (g.strike || 0) : 0)));
        const pps = denom > 0 ? (pool + exercise) / denom : 0;
        const next = grants.map((g) => pps > (g.strike || 0) + 1e-12);
        commonPps = pps;
        if (next.join() === itm.join()) break;
        itm = next;
      }

      // did anyone newly hit their cap?
      let changed = false;
      active.forEach((h) => {
        if (h.participationCap == null) return;
        const total = (prefPaid[h.id] || 0) + commonPps * h.shares;
        if (total > h.invested * h.participationCap + 1e-9) {
          cappedOut[h.id] = true;
          changed = true;
        }
      });
      if (!changed) break;
    }

    // ---- nobody left to receive the residual? ------------------------------
    // If every preferred holder took its preference and common has been diluted to
    // essentially nothing, the denominator collapses to zero and the leftover cash
    // would silently vanish. In reality the preferred holders would simply convert
    // and split it. Distribute it pro-rata across all outstanding shares so value
    // is always conserved.
    let orphanResidual = 0;
    {
      const denomFinal =
        sum(commonLike.map((h) => h.shares)) +
        sum(convertedPrefs.map((h) => h.shares)) +
        sum(participating.filter((h) => !cappedOut[h.id]).map((h) => h.shares)) +
        sum(grants.map((g, j) => (itm[j] ? g.shares : 0)));
      const cappedPaid = sum(Object.keys(residOverride).map((k) => residOverride[k]));
      if (denomFinal <= EPS && remaining - cappedPaid > EPS) {
        orphanResidual = remaining - cappedPaid;
      }
    }
    const orphanBase = orphanResidual > 0
      ? sum(st.holders.filter((h) => h.cls !== 'pool').map((h) => h.shares)) : 0;

    // ---- build rows --------------------------------------------------------
    const fd = fdShares(st);
    st.holders.forEach((h) => {
      let pref = 0, resid = 0, note = '';
      if (h.cls === 'preferred' && h.invested > 0) {
        if (converted[h.id]) {
          resid = commonPps * h.shares;
          note = 'Converted to common — worth more than the preference here';
        } else if (h.participating) {
          pref = prefPaid[h.id] || 0;
          resid = residOverride[h.id] != null ? residOverride[h.id] : commonPps * h.shares;
          note = 'Participating: takes ' + h.prefMultiple + 'x preference AND shares the rest' +
            (h.participationCap
              ? (residOverride[h.id] != null
                ? ' — capped out at ' + h.participationCap + 'x'
                : ' (cap of ' + h.participationCap + 'x not yet reached)')
              : ' — uncapped, the worst version for common');
        } else {
          pref = prefPaid[h.id] || 0;
          note = 'Took the ' + h.prefMultiple + 'x preference — more than converting';
        }
      } else if (h.cls === 'employee') {
        const inMoney = commonPps > (h.strike || 0) + 1e-12; // same threshold as the solver loop
        resid = inMoney ? (commonPps - h.strike) * h.shares : 0;
        note = inMoney
          ? 'In the money: ' + fmtPps(commonPps) + ' − ' + fmtPps(h.strike) + ' spread'
          : 'UNDERWATER: strike ' + fmtPps(h.strike) + ' vs ' + fmtPps(commonPps) + ' — worth $0';
      } else if (h.cls === 'pool') {
        note = 'Unissued — no owner, no payout. Counts in fully diluted only.';
      } else {
        resid = commonPps * h.shares;
        if (h.strippedFrom === 'preferred')
          note = 'Stripped to common (pay-to-play / recap) — no preference left';
      }
      if (orphanResidual > 0 && h.cls !== 'pool' && orphanBase > 0) {
        resid += orphanResidual * (h.shares / orphanBase);
        note = (note ? note + '. ' : '') +
          'Common was diluted to nothing, so the leftover proceeds are split pro-rata ' +
          'across all shares — in practice the preferred would convert and do exactly this';
      }
      const secondary = h.secondaryProceeds || 0;
      rows.push({
        id: h.id, name: h.name, cls: h.cls, shares: h.shares,
        pctFd: fd > 0 ? h.shares / fd : 0,
        invested: h.invested || 0,
        pref, resid, secondary,
        total: pref + resid + secondary,
        note, isYou: h.isYou, strike: h.strike, headcount: h.headcount, tier: h.tier
      });
    });

    return {
      rows, commonPps, totalPrefClaim,
      residualToCommon: remaining,
      exitValue
    };
  }

  // the exit value at which common first receives a dollar
  function commonBreakeven(st) {
    let lo = 0, hi = Math.max(1e6, totalPreference(st) * 3 + 1e6);
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      const r = waterfall(st, mid);
      const commonGets = sum(
        r.rows.filter((x) => x.cls === 'founder' || x.cls === 'common').map((x) => x.resid)
      );
      if (commonGets > 1) hi = mid; else lo = mid;
    }
    return hi;
  }
  function totalPreference(st) {
    return sum(
      st.holders
        .filter((h) => h.cls === 'preferred' && h.invested > 0)
        .map((h) => h.invested * h.prefMultiple)
    );
  }

  /* ===========================================================================
     UNDERWATER OPTIONS
  =========================================================================== */
  function optionAnalysis(st, priceOverride) {
    const ref = priceOverride != null ? priceOverride : st.fmv;
    const grants = st.holders.filter((h) => h.cls === 'employee');
    const tranches = grants.map((g) => {
      const under = g.strike > ref;
      return {
        name: g.name, shares: g.shares, strike: g.strike, headcount: g.headcount,
        tier: g.tier, fmv: ref,
        moneyness: g.strike > 0 ? ref / g.strike : Infinity,
        spread: Math.max(0, ref - g.strike),
        value: Math.max(0, ref - g.strike) * g.shares,
        underwater: under,
        lossVsGrant: under ? (g.strike - ref) * g.shares : 0
      };
    });
    const totalShares = sum(tranches.map((t) => t.shares));
    const underShares = sum(tranches.filter((t) => t.underwater).map((t) => t.shares));
    return {
      ref,
      tranches,
      totalShares,
      underShares,
      pctUnderwater: totalShares > 0 ? underShares / totalShares : 0,
      headcountAffected: sum(tranches.filter((t) => t.underwater).map((t) => t.headcount)),
      headcountTotal: sum(tranches.map((t) => t.headcount)),
      paperValue: sum(tranches.map((t) => t.value))
    };
  }

  /* ---------------------------------------------------------------------------
     OPTION HEALTH THROUGH TIME
     The terminal snapshot is misleading. A company can end up with everyone in
     the money and still have lost its head of engineering eighteen months
     earlier, when the strike was above the 409A. So we evaluate option health at
     every point in the story and surface the WORST one, not the last one.
  --------------------------------------------------------------------------- */
  function optionTimeline(st) {
    // Replay: which grants existed, and what the FMV was, at each round.
    const points = [];
    const grants = [];
    let fmv = st.scn.initialFmv || null;
    let roundIdx = -1;

    st.timeline.forEach((t) => {
      const kind = t.meta && t.meta.kind;
      if (kind === 'grant') {
        const h = t.holders.filter((x) => x.cls === 'employee');
        const newest = h[h.length - 1];
        if (newest) grants.push({ id: newest.id, name: newest.name, shares: newest.shares, strike: newest.strike });
      }
      if (kind === 'regrant') {
        // strikes were reset — rebuild from the snapshot
        grants.length = 0;
        t.holders.filter((x) => x.cls === 'employee').forEach((x) =>
          grants.push({ id: x.id, name: x.name, shares: x.shares, strike: x.strike }));
      }
      if (t.fmv != null) fmv = t.fmv;
      if (kind === 'priced' || kind === 'recap') roundIdx++;

      const live = grants.slice();
      const totalSh = sum(live.map((g) => g.shares));
      const underSh = sum(live.filter((g) => fmv != null && g.strike > fmv).map((g) => g.shares));
      points.push({
        label: t.label,
        kind: kind,
        months: t.months,
        pps: t.pps,
        fmv: fmv,
        roundIndex: roundIdx,
        isDown: !!(t.meta && t.meta.isDown),
        grantShares: totalSh,
        underwaterShares: underSh,
        pctUnderwater: totalSh > 0 ? underSh / totalSh : 0,
        grants: live.map((g) => ({
          name: g.name, shares: g.shares, strike: g.strike,
          underwater: fmv != null && g.strike > fmv,
          spread: fmv != null ? Math.max(0, fmv - g.strike) : 0
        }))
      });
    });
    let worst = points[0] || null;
    points.forEach((p) => {
      if (!worst || p.pctUnderwater > worst.pctUnderwater) worst = p;
    });
    return { points, worst };
  }

  // the FMV at the worst point, for use as a reference price
  function worstFmv(st) {
    const tl = optionTimeline(st);
    return tl.worst ? tl.worst.fmv : st.fmv;
  }

  /* ===========================================================================
     ATTRITION MODEL  (a MODEL, not measured data — see the research note)
     ---------------------------------------------------------------------------
     12-month probability that a given employee cohort departs:

       p = baseline
         + equityShock   = k_equity x underwaterness x equityShareOfComp
         + narrativeShock= k_narrative x downRoundSeverity

     underwaterness = clamp(1 - FMV/strike, 0, 1)   [1.0 = strike far above FMV]
     downRoundSeverity = clamp(-priceChange, 0, 1)  [0.5 = price halved]

     Baselines differ by seniority because senior people have more outside
     options and their equity is a bigger share of comp.
  =========================================================================== */
  const ATTRITION_DEFAULTS = {
    baseline: { exec: 0.14, senior: 0.18, staff: 0.24 },
    kEquity: { exec: 1.10, senior: 0.95, staff: 0.55 },
    kNarrative: { exec: 0.26, senior: 0.20, staff: 0.10 },
    equityShareOfComp: { exec: 0.40, senior: 0.28, staff: 0.15 },
    replacementMonths: { exec: 7, senior: 5, staff: 3 }
  };

  function attritionModel(st, params, atWorst) {
    const P = Object.assign({}, ATTRITION_DEFAULTS, params || {});
    // Evaluate at the WORST point in the story by default, not the last one —
    // people leave at the moment the options go underwater, and they do not come
    // back if the share price recovers two years later.
    const tl = optionTimeline(st);
    let severity = 0;
    let refFmv = st.fmv;
    if (atWorst !== false && tl.worst) {
      refFmv = tl.worst.fmv;
      const r = st.rounds[tl.worst.roundIndex];
      severity = r && r.priceChange != null ? clamp(-r.priceChange, 0, 1) : 0;
      // if the worst point is not itself a round, use the worst price change seen
      st.rounds.forEach((rr) => {
        if (rr.priceChange != null) severity = Math.max(severity, clamp(-rr.priceChange, 0, 1));
      });
    } else {
      const lastRound = st.rounds[st.rounds.length - 1];
      severity = lastRound && lastRound.priceChange != null
        ? clamp(-lastRound.priceChange, 0, 1) : 0;
    }
    const oa = optionAnalysis(st, refFmv);

    const cohorts = oa.tranches
      .filter((t) => t.headcount > 0)
      .map((t) => {
        const tier = t.tier || 'staff';
        const underwaterness = t.strike > 0 ? clamp(1 - t.fmv / t.strike, 0, 1) : 0;
        const base = P.baseline[tier];
        const eq = P.kEquity[tier] * underwaterness * P.equityShareOfComp[tier];
        const nar = P.kNarrative[tier] * severity;
        const p = clamp(base + eq + nar, 0, 0.95);
        return {
          name: t.name, tier, headcount: t.headcount, strike: t.strike, fmv: t.fmv,
          underwaterness, baseline: base, equityShock: eq, narrativeShock: nar,
          p, expectedDepartures: p * t.headcount,
          baselineDepartures: base * t.headcount,
          excessDepartures: (p - base) * t.headcount,
          replacementMonths: P.replacementMonths[tier]
        };
      });

    const headcount = sum(cohorts.map((c) => c.headcount));
    const expected = sum(cohorts.map((c) => c.expectedDepartures));
    const baseline = sum(cohorts.map((c) => c.baselineDepartures));
    const seniorCohorts = cohorts.filter((c) => c.tier !== 'staff');
    const seniorHc = sum(seniorCohorts.map((c) => c.headcount));
    const seniorExp = sum(seniorCohorts.map((c) => c.expectedDepartures));
    const seniorBase = sum(seniorCohorts.map((c) => c.baselineDepartures));

    // momentum cost: senior departures x replacement lag, expressed in
    // company-months of lost execution (deliberately crude, and labelled as such)
    const lostMonths = sum(
      seniorCohorts.map((c) => c.expectedDepartures * c.replacementMonths)
    );

    return {
      params: P, severity, cohorts,
      headcount, expected, baseline,
      rate: headcount > 0 ? expected / headcount : 0,
      baselineRate: headcount > 0 ? baseline / headcount : 0,
      hazardRatio: baseline > 0 ? expected / baseline : 1,
      seniorRate: seniorHc > 0 ? seniorExp / seniorHc : 0,
      seniorBaselineRate: seniorHc > 0 ? seniorBase / seniorHc : 0,
      seniorHazardRatio: seniorBase > 0 ? seniorExp / seniorBase : 1,
      seniorHeadcount: seniorHc,
      seniorExpected: seniorExp,
      lostExecutionMonths: lostMonths,
      pctUnderwater: oa.pctUnderwater
    };
  }

  /* ===========================================================================
     RETURNS BY HOLDER  (MOIC + IRR)
  =========================================================================== */
  function returnsByHolder(st, exitValue, exitMonths) {
    const wf = waterfall(st, exitValue);
    const byName = {};
    wf.rows.forEach((r) => {
      if (r.cls === 'pool') return;
      const k = r.name;
      byName[k] = byName[k] || { name: k, cls: r.cls, invested: 0, proceeds: 0, isYou: r.isYou, shares: 0, pctFd: 0 };
      byName[k].invested += r.invested;
      byName[k].proceeds += r.total;
      byName[k].shares += r.shares;
      byName[k].pctFd += r.pctFd;
    });
    // roll up investments made across multiple rounds by the same name
    const em = exitMonths != null ? exitMonths : (st.months + 24);
    return Object.values(byName).map((x) => {
      const moic = x.invested > 0 ? x.proceeds / x.invested : null;
      const years = Math.max(em / 12, 0.25);
      const irr = moic != null && moic > 0 ? Math.pow(moic, 1 / years) - 1 : null;
      return Object.assign(x, { moic, irr, years });
    });
  }

  /* ===========================================================================
     MAX DEFENSIBLE PRICE
     ---------------------------------------------------------------------------
     Answers "you can't know whether you'll need another round" without asking
     anyone to forecast. Instead of predicting, it computes a bound:

       Your next round will be priced off YOUR OWN plan — the revenue (or
       milestone) you expect to have when you go back out — times whatever
       multiple the market is paying then.

         next pre-money = planned metric at next raise x market multiple

       You have a down round iff next pre-money < today's post-money. So:

         max defensible post-money today = planned metric x market multiple

     Run it at a flat multiple and at a corrected one. The gap between the two is
     the size of the bet you are making when you take the higher number today.
  =========================================================================== */
  function maxDefensiblePrice(inp) {
    const m = inp.metricAtNextRaise;          // e.g. ARR in $ at the next raise
    const flat = inp.multipleFlat;            // revenue multiple, flat market
    const corrected = inp.multipleCorrected != null
      ? inp.multipleCorrected : flat * 0.5;
    const boom = inp.multipleBoom != null ? inp.multipleBoom : flat * 1.6;
    return {
      metric: m,
      flat: m * flat,
      corrected: m * corrected,
      boom: m * boom,
      multipleFlat: flat, multipleCorrected: corrected, multipleBoom: boom,
      proposedPost: inp.proposedPost,
      survivesFlat: inp.proposedPost <= m * flat,
      survivesCorrection: inp.proposedPost <= m * corrected,
      impliedMultipleToday: inp.currentMetric > 0
        ? inp.proposedPost / inp.currentMetric : null,
      requiredMultipleAtNext: m > 0 ? inp.proposedPost / m : null
    };
  }

  /* ===========================================================================
     HARDTECH PANELS
  =========================================================================== */
  function capitalSummary(st) {
    const equity = sum(st.rounds.map((r) => r.amount));
    const nd = st.nonDilutive;
    const ndTotal = sum(nd.map((x) => x.amount));
    const ndEffective = sum(nd.map((x) => x.effectiveCapital));
    const inKind = sum(nd.filter((x) => x.kind === 'inKind').map((x) => x.amount));
    return {
      equityRounds: st.rounds.length,
      equityRaised: equity,
      nonDilutiveRaised: ndTotal,
      nonDilutiveEffective: ndEffective,
      inKindValue: inKind,
      totalCapital: equity + ndEffective,
      equityIntensity: equity + ndEffective > 0 ? equity / (equity + ndEffective) : 1,
      dilutionEvents: st.rounds.length +
        st.timeline.filter((t) => t.meta && t.meta.kind === 'pool').length,
      byPhase: nd.map((x) => ({
        name: x.name, kind: x.kind, amount: x.amount,
        effective: x.effectiveCapital, months: x.months
      }))
    };
  }

  function founderPct(st) {
    const fd = fdShares(st);
    return fd > 0
      ? sum(st.holders.filter((h) => h.cls === 'founder').map((h) => h.shares)) / fd
      : 0;
  }
  function employeePct(st) {
    const fd = fdShares(st);
    return fd > 0
      ? sum(st.holders.filter((h) => h.cls === 'employee' || h.cls === 'pool').map((h) => h.shares)) / fd
      : 0;
  }
  function youPct(st) {
    const fd = fdShares(st);
    return fd > 0 ? sum(st.holders.filter((h) => h.isYou).map((h) => h.shares)) / fd : 0;
  }

  /* ===========================================================================
     MARKET REGIME — rescales every FUTURE round's price
  =========================================================================== */
  const REGIMES = {
    asWritten: { label: 'As written', f: () => 1,
      note: 'Use the prices exactly as the scenario specifies.' },
    flat: { label: 'Flat market', f: () => 1.0,
      note: 'Multiples stay where they are. Any price change comes from the company alone.' },
    correction: { label: '−50% correction', f: () => 0.5,
      note: 'The base rate at this point in a cycle. Every future round is priced on halved multiples.' },
    deep: { label: '−70% correction', f: () => 0.3,
      note: '2001 / 2009 / late-2022 severity.' },
    aiPremium: { label: 'AI strike zone (+60%)', f: () => 1.6,
      note: 'The category everyone has permission to overpay for. Assumes it lasts.' },
    boom: { label: 'Boom (+100%)', f: () => 2.0,
      note: 'The assumption embedded in every aggressive price. Worth seeing named.' }
  };

  function applyRegime(scn, regimeKey, fromRoundIndex) {
    const reg = REGIMES[regimeKey];
    if (!reg || regimeKey === 'asWritten') return scn;
    const mult = reg.f();
    const copy = JSON.parse(JSON.stringify(scn));
    let priced = 0;
    copy.events.forEach((ev) => {
      if (ev.type !== 'priced' && ev.type !== 'recap') return;
      priced++;
      if (priced <= (fromRoundIndex || 1)) return; // first round is "today"
      if (ev.preMoney != null) ev.preMoney *= mult;
      if (ev.postMoney != null) ev.postMoney = ev.preMoney != null
        ? ev.preMoney + ev.amount : ev.postMoney * mult;
      // A severe regime can scale a pre-money below the amount being raised, which
      // is not a valuation any more — it is a company raising more than it is
      // worth. Real life resolves that as a recapitalisation, not as negative
      // arithmetic. Clamp to a floor and flag it rather than emitting nonsense.
      const pre = ev.preMoney != null ? ev.preMoney
        : (ev.postMoney != null ? ev.postMoney - ev.amount : null);
      if (pre != null && pre < ev.amount * 0.10) {
        const floor = ev.amount * 0.10;
        ev._regimeClamped = true;
        if (ev.preMoney != null) ev.preMoney = floor;
        if (ev.postMoney != null) ev.postMoney = floor + ev.amount;
      }
    });
    copy._regime = regimeKey;
    return copy;
  }

  // --------------------------------------------------------------------------
  const API = {
    run, waterfall, distribute, commonBreakeven, totalPreference,
    optionAnalysis, optionTimeline, worstFmv,
    attritionModel, returnsByHolder, maxDefensiblePrice,
    capitalSummary, founderPct, employeePct, youPct,
    fdShares, outstandingShares, applyRegime, REGIMES, ATTRITION_DEFAULTS,
    antiDilutionNewCp,
    fmt: { shares: fmtShares, money: fmtMoney, pps: fmtPps, pct: fmtPct }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.CapTable = API;
})(typeof window !== 'undefined' ? window : globalThis);
