/* =============================================================================
   SCENARIO LIBRARY
   -----------------------------------------------------------------------------
   Naming convention: public examples carry a parenthetical, because the facts are
   published and the parenthetical is what makes the case legible. Private ones
   carry no parenthetical and no identifying detail. Rule of thumb: no
   parenthetical means it came out of our own portfolio or pipeline.

   Every scenario has:
     teaches   — what you are meant to see, in plain language, before you look
     watch     — the specific number to watch
     variants  — 2-4 paths that differ in exactly one decision, so the diff is
                 attributable to that decision and nothing else
   ========================================================================== */
(function (root) {
  'use strict';

  // shorthand
  const M = 1e6, B = 1e9;
  const grant = (name, pct, headcount, tier) =>
    ({ type: 'grant', name, pctOfFd: pct, headcount, tier });

  const SCENARIOS = [];
  const S = (o) => { SCENARIOS.push(o); return o; };

  /* ========================================================================= 1 */
  S({
    id: 'strategic-warrant',
    num: 1,
    name: 'The Strategic Warrant',
    source: null,
    group: 'Pricing',
    headline: 'A strategic partner\'s implied price is not a market price.',
    teaches:
      'A large corporate signs a commercial deal and takes warrants — the right to ' +
      'buy shares later, usually for almost nothing, earned by hitting milestones. ' +
      'Someone then tells the founder "our partner valued us at $50M." They did not. ' +
      'They never paid cash for shares, and no institutional investor treats a ' +
      'strategic\'s implied number as a price. Meanwhile the warrants are real ' +
      'dilution that arrives later, when you have forgotten about them. Watch what ' +
      'happens when the founder prices the seed off the strategic\'s implied number ' +
      'and then has to go raise from people who do not accept it.',
    watch:
      'Founder ownership after the Series A, and whether the Series A is an up or ' +
      'down round. The $50M path looks best today and worst in eighteen months.',
    variants: [
      {
        name: 'Priced at $20M post (defensible)',
        note: 'Priced off the company\'s own numbers, ignoring the strategic\'s implied value.',
        scn: {
          founders: [{ name: 'Founder', shares: 9000000 }],
          initialPool: 1000000,
          fmvDiscount: 0.30,
          events: [
            { type: 'safe', name: 'Angel SAFE', amount: 1.5 * M, cap: 12 * M, capType: 'post', months: 0 },
            {
              type: 'priced', name: 'Seed', amount: 3 * M, postMoney: 20 * M, months: 6,
              investors: [{ name: 'Early investor', amount: 1 * M, isYou: true }, { name: 'Seed lead', amount: 2 * M }]
            },
            { type: 'nonDilutive', name: 'Strategic warrants earned', kind: 'inKind', amount: 0, months: 8,
              note: 'Warrants for ~4% of the company, earned on delivery milestones. Dilution arrives at the A.' },
            grant('First 10 hires', 0.05, 10, 'senior'),
            { type: 'priced', name: 'Series A', amount: 8 * M, preMoney: 34 * M, months: 24, poolTargetPct: 0.14, poolTiming: 'pre' }
          ]
        }
      },
      {
        name: 'Priced at $30M post (stretch)',
        note: 'Splitting the difference between the plan and the strategic\'s implied number.',
        scn: {
          founders: [{ name: 'Founder', shares: 9000000 }],
          initialPool: 1000000,
          events: [
            { type: 'safe', name: 'Angel SAFE', amount: 1.5 * M, cap: 12 * M, capType: 'post', months: 0 },
            {
              type: 'priced', name: 'Seed', amount: 3 * M, postMoney: 30 * M, months: 6,
              investors: [{ name: 'Early investor', amount: 1 * M, isYou: true }, { name: 'Seed lead', amount: 2 * M }]
            },
            grant('First 10 hires', 0.05, 10, 'senior'),
            { type: 'priced', name: 'Series A', amount: 8 * M, preMoney: 34 * M, months: 24, poolTargetPct: 0.14, poolTiming: 'pre' }
          ]
        }
      },
      {
        name: 'Priced at $50M post (the strategic\'s implied number)',
        note: 'Taking the corporate\'s implied valuation as if it were a market price.',
        scn: {
          founders: [{ name: 'Founder', shares: 9000000 }],
          initialPool: 1000000,
          events: [
            { type: 'safe', name: 'Angel SAFE', amount: 1.5 * M, cap: 12 * M, capType: 'post', months: 0 },
            {
              type: 'priced', name: 'Seed', amount: 3 * M, postMoney: 50 * M, months: 6,
              investors: [{ name: 'Early investor', amount: 1 * M, isYou: true }, { name: 'Seed lead', amount: 2 * M }],
              antiDilution: 'bbwa'
            },
            grant('First 10 hires', 0.05, 10, 'senior'),
            { type: 'priced', name: 'Series A (down)', amount: 8 * M, preMoney: 34 * M, months: 24, poolTargetPct: 0.14, poolTiming: 'pre' }
          ]
        }
      }
    ]
  });

  /* ========================================================================= 2 */
  S({
    id: 'overpriced-preseed',
    num: 2,
    name: 'The Overpriced Pre-Seed',
    source: null,
    group: 'Pricing',
    headline: 'More money at a higher cap, versus less money at a lower one.',
    teaches:
      'A founder is offered $800k at a $25M cap and $500k at a $5M cap. She takes ' +
      'the $25M, reasoning that a higher price means less dilution and protects her ' +
      'from being "screwed over by venture valuations." On the arithmetic she is ' +
      'right — the $25M cap costs her far less ownership today. The question the ' +
      'arithmetic cannot answer is what happens when she goes back out. Toggle the ' +
      'market regime and watch the two paths swap places.',
    watch:
      'Ownership after the pre-seed (the high cap wins clearly), then ownership and ' +
      'option health after the next round in a corrected market (it reverses).',
    variants: [
      {
        name: '$800k at a $25M cap',
        note: 'More money, less dilution today, priced on the future.',
        scn: {
          founders: [{ name: 'Founder', shares: 10000000 }],
          events: [
            { type: 'safe', name: 'Pre-seed SAFE', amount: 0.8 * M, cap: 25 * M, capType: 'post', months: 0 },
            { type: 'priced', name: 'Seed', amount: 4 * M, preMoney: 18 * M, months: 18, poolTargetPct: 0.12, poolTiming: 'pre' },
            grant('First 8 hires', 0.05, 8, 'senior'),
            { type: 'priced', name: 'Series A', amount: 12 * M, preMoney: 45 * M, months: 40, poolTargetPct: 0.15, poolTiming: 'pre' }
          ]
        }
      },
      {
        name: '$500k at a $5M cap',
        note: 'Less money, much more dilution today, priced on what exists.',
        scn: {
          founders: [{ name: 'Founder', shares: 10000000 }],
          events: [
            { type: 'safe', name: 'Pre-seed SAFE', amount: 0.5 * M, cap: 5 * M, capType: 'post', months: 0 },
            { type: 'priced', name: 'Seed', amount: 4 * M, preMoney: 18 * M, months: 18, poolTargetPct: 0.12, poolTiming: 'pre' },
            grant('First 8 hires', 0.05, 8, 'senior'),
            { type: 'priced', name: 'Series A', amount: 12 * M, preMoney: 45 * M, months: 40, poolTargetPct: 0.15, poolTiming: 'pre' }
          ]
        }
      }
    ]
  });

  /* ========================================================================= 3 */
  S({
    id: 'peak-round',
    num: 3,
    name: 'The Peak Round',
    source: 'Airtable, 2026',
    group: 'Exit',
    headline: 'An $11B mark exits at ~$2.25B. Nobody is wiped out evenly.',
    teaches:
      'In August 2026 Bending Spoons agreed to buy Airtable at a $1.285B enterprise ' +
      'value, roughly $2.25B of equity value including net cash. Airtable had raised ' +
      'about $1.35B, including $735M in 2021 at an $11B pre-money and $270M shortly ' +
      'before at $5.5B pre. The press release contains one number. The waterfall ' +
      'contains five very different outcomes. Run it and see who got what — the ' +
      'answer is that the pain landed almost entirely on two groups: whoever bought ' +
      'the last mark, and everyone hired while that mark was live.',
    watch:
      'The 2021 round returns almost exactly 1.0x — it takes its money back and five ' +
      'years of nothing. The seed fund still does fine. The peak-era employee grants ' +
      'are worth exactly zero. Terms are illustrative (1x non-participating, no ' +
      'ratchets); actual Airtable terms are not public.',
    exitDefault: 2.25 * B,
    variants: [
      {
        name: 'As it happened',
        note: 'Peak round at $11B pre, exit at ~$2.25B equity value.',
        scn: {
          founders: [{ name: 'Founders + early common', shares: 60000000 }],
          initialPool: 6000000,
          events: [
            {
              type: 'priced', name: 'Seed', amount: 3 * M, postMoney: 30 * M, months: 0,
              investors: [{ name: 'Seed fund', amount: 3 * M, isYou: true }]
            },
            grant('Early team', 0.03, 40, 'senior'),
            { type: 'priced', name: 'Series A–B', amount: 52 * M, postMoney: 210 * M, months: 30, poolTargetPct: 0.12, poolTiming: 'pre' },
            { type: 'priced', name: 'Series C–D', amount: 185 * M, postMoney: 1.1 * B, months: 60, poolTargetPct: 0.13, poolTiming: 'pre' },
            { type: 'poolTopUp', targetPct: 0.13, name: 'Pool refresh' },
            { type: 'priced', name: 'Growth round ($5.5B pre)', amount: 270 * M, preMoney: 5.5 * B, months: 100 },
            grant('Peak-era hires', 0.055, 300, 'senior'),
            { type: 'priced', name: 'Peak round ($11B pre)', amount: 735 * M, preMoney: 11 * B, months: 106 }
          ]
        }
      },
      {
        name: 'If the peak round had never happened',
        note: 'Same company, same exit, but it stopped raising after the $5.5B round.',
        scn: {
          founders: [{ name: 'Founders + early common', shares: 60000000 }],
          initialPool: 6000000,
          events: [
            {
              type: 'priced', name: 'Seed', amount: 3 * M, postMoney: 30 * M, months: 0,
              investors: [{ name: 'Seed fund', amount: 3 * M, isYou: true }]
            },
            grant('Early team', 0.03, 40, 'senior'),
            { type: 'priced', name: 'Series A–B', amount: 52 * M, postMoney: 210 * M, months: 30, poolTargetPct: 0.12, poolTiming: 'pre' },
            { type: 'priced', name: 'Series C–D', amount: 185 * M, postMoney: 1.1 * B, months: 60, poolTargetPct: 0.13, poolTiming: 'pre' },
            { type: 'poolTopUp', targetPct: 0.13, name: 'Pool refresh' },
            { type: 'priced', name: 'Growth round ($5.5B pre)', amount: 270 * M, preMoney: 5.5 * B, months: 100 },
            grant('Later hires', 0.055, 300, 'senior')
          ]
        }
      },
      {
        name: 'Peak round with 2x participating preferred',
        note: 'The same headline valuation, dirtier terms. This is what "structure" costs.',
        scn: {
          founders: [{ name: 'Founders + early common', shares: 60000000 }],
          initialPool: 6000000,
          events: [
            {
              type: 'priced', name: 'Seed', amount: 3 * M, postMoney: 30 * M, months: 0,
              investors: [{ name: 'Seed fund', amount: 3 * M, isYou: true }]
            },
            grant('Early team', 0.03, 40, 'senior'),
            { type: 'priced', name: 'Series A–B', amount: 52 * M, postMoney: 210 * M, months: 30, poolTargetPct: 0.12, poolTiming: 'pre' },
            { type: 'priced', name: 'Series C–D', amount: 185 * M, postMoney: 1.1 * B, months: 60, poolTargetPct: 0.13, poolTiming: 'pre' },
            { type: 'poolTopUp', targetPct: 0.13, name: 'Pool refresh' },
            { type: 'priced', name: 'Growth round ($5.5B pre)', amount: 270 * M, preMoney: 5.5 * B, months: 100 },
            grant('Peak-era hires', 0.055, 300, 'senior'),
            {
              type: 'priced', name: 'Peak round (2x participating)', amount: 735 * M, preMoney: 11 * B,
              months: 106, prefMultiple: 2, participating: true, seniority: 50
            }
          ]
        }
      }
    ]
  });

  /* ========================================================================= 4 */
  S({
    id: 'reset-reserve',
    num: 4,
    name: 'The Reset Reserve',
    source: null,
    group: 'Down rounds',
    headline: 'We enter at $6M. It marks to $50M, resets to $8M, then exits at $2B.',
    teaches:
      'This is the question an early-stage fund actually needs answered: does passing ' +
      'through a high mark hurt us, and what happens if we sit out the reset? The ' +
      'answer is counterintuitive and it is the single most useful thing in this tool. ' +
      'A clean down round barely hurts us at all — our shares are the same shares, and ' +
      'at a good exit we would have converted to common anyway, so losing a 1x ' +
      'preference on a small cheque costs nearly nothing. What destroys us is ' +
      'specific and nameable: an anti-dilution ratchet held by the round above us, ' +
      'and a recapitalisation priced so low that our position becomes a rounding ' +
      'error. Both are survivable by writing a second cheque.',
    watch:
      'Our stake and our multiple across the four cases. Case A and Case D are both ' +
      'fine. Case B and Case C are not, and neither of them is caused by the low price ' +
      'as such.',
    exitDefault: 2 * B,
    variants: [
      {
        name: 'A. Clean down round, we sit out',
        note: 'No ratchet anywhere, no pay-to-play. Just a lower price.',
        scn: resetScn({ ad: 'none', follow: false, recap: false })
      },
      {
        name: 'B. The round above us holds weighted-average anti-dilution',
        note: 'The market-standard protection. Their insurance is paid for by us and by the founders.',
        scn: resetScn({ ad: 'bbwa', follow: false, recap: false })
      },
      {
        name: 'C. Recapitalisation, we sit out',
        note: 'The old preference stack is torn up and new money comes in at a cram-down price.',
        scn: resetScn({ ad: 'none', follow: false, recap: true })
      },
      {
        name: 'D. Clean down round, we write our pro-rata',
        note: 'Same company, same price. We just show up with reserves.',
        scn: resetScn({ ad: 'none', follow: true, recap: false })
      },
      {
        name: 'E. The round above us holds a FULL ratchet',
        note: 'The extreme version — and the arithmetic does not close. Read the ledger for why that matters.',
        scn: resetScn({ ad: 'ratchet', follow: false, recap: false })
      }
    ]
  });

  function resetScn(o) {
    const ev = [
      {
        type: 'priced', name: 'Seed (our entry)', amount: 1 * M, postMoney: 6 * M, months: 0,
        investors: [{ name: 'Early investor', amount: 1 * M, isYou: true }]
      },
      grant('Early team', 0.06, 12, 'senior'),
      {
        type: 'priced', name: 'Series A (the high mark)', amount: 12 * M, postMoney: 50 * M,
        months: 20, poolTargetPct: 0.13, poolTiming: 'pre',
        antiDilution: o.ad
      },
      grant('Post-A hires', 0.05, 35, 'senior'),
      grant('Post-A executives', 0.03, 4, 'exec')
    ];
    if (o.recap) {
      ev.push({
        type: 'recap', name: 'Recapitalisation', amount: 8 * M, preMoney: 2 * M,
        months: 38, reverseSplitRatio: 10, seniority: 99, poolTargetPct: 0.15, poolTiming: 'pre'
      });
    } else {
      ev.push({
        type: 'priced', name: 'Down round ($8M pre)', amount: 8 * M, preMoney: 8 * M,
        months: 38, seniority: 9, payToPlay: true,
        followers: o.follow ? ['Early investor'] : [],
        investors: o.follow
          ? [{ name: 'Down round lead', amount: 7 * M }, { name: 'Early investor', amount: 1 * M, isYou: true }]
          : [{ name: 'Down round lead', amount: 8 * M }]
      });
    }
    ev.push({ type: 'priced', name: 'Recovery round', amount: 40 * M, preMoney: 260 * M, months: 62 });
    return { founders: [{ name: 'Founders', shares: 8000000 }], initialPool: 1000000, events: ev };
  }

  /* ========================================================================= 5 */
  S({
    id: 'breakeven-fork',
    num: 5,
    name: 'The Break-Even Fork',
    source: null,
    group: 'Speedstrapping',
    headline: 'The same company, needing the round versus not needing it.',
    teaches:
      'This is the central Speedstrapping exhibit. Two identical companies eighteen ' +
      'months after a seed, in a market that has corrected 40%. One needs $15M to ' +
      'survive; it takes whatever price is available, with a pre-money pool top-up, ' +
      'and every option granted at the seed strike goes underwater. The other is at ' +
      'break-even; it sells about 5% of the company at a modest up price — not to ' +
      'fund operations, but to set a new 409A and create share headroom — then uses ' +
      'that headroom to make every underwater holder whole, and lets the team sell ' +
      'some shares for actual cash. Total dilution roughly 10% versus roughly 30%.',
    watch:
      'Founder ownership, percentage of options underwater, and the cash the team ' +
      'actually received. The third one is the reason the retention problem ' +
      'disappears rather than being papered over.',
    variants: [
      {
        name: 'Needs the round',
        note: '$15M raised in a corrected market, with a 15% pre-money pool top-up.',
        scn: {
          founders: [{ name: 'Founders', shares: 9000000 }],
          initialPool: 1000000,
          events: [
            { type: 'priced', name: 'Seed', amount: 6 * M, postMoney: 60 * M, months: 0 },
            grant('Team', 0.07, 30, 'senior'),
            grant('Executives', 0.02, 3, 'exec'),
            {
              type: 'priced', name: 'Series A (needed)', amount: 15 * M, preMoney: 35 * M,
              months: 20, poolTargetPct: 0.15, poolTiming: 'pre'
            }
          ]
        }
      },
      {
        name: 'At break-even: 5% primary + make-whole + secondary',
        note: 'Same company, same market. It just does not need the cash.',
        scn: {
          founders: [{ name: 'Founders', shares: 9000000 }],
          initialPool: 1000000,
          events: [
            { type: 'priced', name: 'Seed', amount: 6 * M, postMoney: 60 * M, months: 0 },
            grant('Team', 0.07, 30, 'senior'),
            grant('Executives', 0.02, 3, 'exec'),
            {
              type: 'priced', name: '5% primary', amount: 3.8 * M, preMoney: 72 * M, months: 20
            },
            { type: 'regrant', name: 'Option make-whole', mode: 'cancel-and-regrant' },
            {
              type: 'secondary', name: 'Team secondary', seller: 'Team',
              pctOfHolding: 0.20, buyer: 'Secondary buyer'
            }
          ]
        }
      },
      {
        name: 'At break-even but takes the max price anyway',
        note: 'The legitimate aggressive case: no dependency on a next round.',
        scn: {
          founders: [{ name: 'Founders', shares: 9000000 }],
          initialPool: 1000000,
          events: [
            { type: 'priced', name: 'Seed', amount: 6 * M, postMoney: 60 * M, months: 0 },
            grant('Team', 0.07, 30, 'senior'),
            grant('Executives', 0.02, 3, 'exec'),
            { type: 'priced', name: 'Growth round', amount: 20 * M, preMoney: 180 * M, months: 20 }
          ]
        }
      }
    ]
  });

  /* ========================================================================= 6 */
  S({
    id: 'blocking-bid',
    num: 6,
    name: 'The Blocking Bid',
    source: null,
    group: 'Pricing',
    headline: 'A large fund triples the price. That is a tactic, not a valuation.',
    teaches:
      'If you are a large fund and you want to own seed, the cheapest way to win is ' +
      'to reprice seed so smaller funds cannot participate. You do not have to be ' +
      'better at anything else. The founder experiences this as validation. What it ' +
      'actually is: your round has been priced by someone whose economics do not ' +
      'require this company to return capital, because their income is the management ' +
      'fee on a large fund. Two things to look at — what it does to the founder over ' +
      'three rounds, and what it costs a disciplined fund to walk away.',
    watch:
      'The founder is genuinely better off at the high price if the market cooperates. ' +
      'Switch the market regime to −50% and look again. Also look at what the ' +
      'excluded fund gave up by not paying.',
    variants: [
      {
        name: 'Market price ($12M post)',
        note: 'What the company would have been priced at on its own numbers.',
        scn: blockingScn(12 * M)
      },
      {
        name: 'Blocking bid ($36M post)',
        note: 'Three times the best offer, which is the standard move.',
        scn: blockingScn(36 * M)
      },
      {
        name: 'Blocking bid ($100M post)',
        note: 'The version that requires the company to be worth $10B for the math to work.',
        scn: blockingScn(100 * M)
      }
    ]
  });

  function blockingScn(post) {
    return {
      founders: [{ name: 'Founders', shares: 9000000 }],
      initialPool: 1000000,
      events: [
        {
          type: 'priced', name: 'Seed', amount: 5 * M, postMoney: post, months: 0,
          investors: post <= 12 * M
            ? [{ name: 'Early investor', amount: 1.5 * M, isYou: true }, { name: 'Seed lead', amount: 3.5 * M }]
            : [{ name: 'Large multi-stage fund', amount: 5 * M }]
        },
        grant('First 12 hires', 0.06, 12, 'senior'),
        { type: 'priced', name: 'Series A', amount: 15 * M, preMoney: 60 * M, months: 22, poolTargetPct: 0.14, poolTiming: 'pre' },
        grant('Series A hires', 0.04, 30, 'senior'),
        { type: 'priced', name: 'Series B', amount: 40 * M, preMoney: 200 * M, months: 44, poolTargetPct: 0.15, poolTiming: 'pre' }
      ]
    };
  }

  /* ========================================================================= 7 */
  S({
    id: 'two-raise',
    num: 7,
    name: 'The Two-Raise Company',
    source: 'generic',
    group: 'Speedstrapping',
    headline: 'If there is no third round to defend, take the maximum price.',
    teaches:
      'The whole down-round argument depends on one thing: that you have to go back ' +
      'to the market while you are still losing money. Remove that and the argument ' +
      'evaporates. A company that raises twice and reaches break-even has no round to ' +
      'defend, no strike price to apologise for, and no need to explain a mark to ' +
      'anyone. Here the aggressive price is not a gamble — it is free. This scenario ' +
      'exists so the tool cannot be accused of only ever arguing for lower prices.',
    watch:
      'Terminal founder ownership. The high-price two-round path beats every ' +
      'disciplined multi-round path by a wide margin, and nobody ends up underwater.',
    variants: [
      {
        name: 'Two rounds, priced aggressively, then break-even',
        note: 'Max the price. There is no next round.',
        scn: {
          founders: [{ name: 'Founders', shares: 9000000 }],
          initialPool: 1000000,
          events: [
            { type: 'priced', name: 'Seed', amount: 3 * M, postMoney: 30 * M, months: 0 },
            grant('First 8 hires', 0.05, 8, 'senior'),
            { type: 'priced', name: 'Series A (final)', amount: 12 * M, preMoney: 90 * M, months: 20, poolTargetPct: 0.13, poolTiming: 'pre' },
            grant('Scale hires', 0.04, 25, 'senior'),
            { type: 'nonDilutive', name: 'Break-even reached', kind: 'grant', amount: 0, months: 34,
              note: 'From here the company funds itself out of margin. No further equity.' }
          ]
        }
      },
      {
        name: 'Five rounds, priced modestly each time',
        note: 'The disciplined path — but five dilution events instead of two.',
        scn: {
          founders: [{ name: 'Founders', shares: 9000000 }],
          initialPool: 1000000,
          events: [
            { type: 'priced', name: 'Seed', amount: 2 * M, postMoney: 10 * M, months: 0 },
            grant('First hires', 0.04, 8, 'senior'),
            { type: 'priced', name: 'Series A', amount: 6 * M, preMoney: 24 * M, months: 18, poolTargetPct: 0.12, poolTiming: 'pre' },
            { type: 'priced', name: 'Series B', amount: 15 * M, preMoney: 60 * M, months: 36, poolTargetPct: 0.13, poolTiming: 'pre' },
            grant('Scale hires', 0.03, 25, 'senior'),
            { type: 'priced', name: 'Series C', amount: 35 * M, preMoney: 150 * M, months: 54, poolTargetPct: 0.14, poolTiming: 'pre' },
            { type: 'priced', name: 'Series D', amount: 70 * M, preMoney: 350 * M, months: 72, poolTargetPct: 0.15, poolTiming: 'pre' }
          ]
        }
      }
    ]
  });

  /* ========================================================================= 8 */
  S({
    id: 'safe-stack',
    num: 8,
    name: 'The SAFE Stack Surprise',
    source: 'generic',
    group: 'Instruments',
    headline: 'Four SAFEs that each felt small, converting at once.',
    teaches:
      'A post-money SAFE promises its holder a fixed percentage of the company: the ' +
      'amount divided by the cap. That promise is kept no matter how many other ' +
      'SAFEs exist — which means the percentages simply add up, and the founder ' +
      'absorbs all of it. Four SAFEs at 5%, 6%, 4% and 5% is not "a few small ' +
      'cheques," it is 20% of the company, gone, before the priced round dilutes ' +
      'anyone. Founders routinely do not add them up until the Series A term sheet ' +
      'arrives.',
    watch:
      'Founder ownership immediately before the Series A money goes in. Then compare ' +
      'against the same total dollars raised as one priced seed.',
    variants: [
      {
        name: 'Four stacked post-money SAFEs',
        note: 'Raised opportunistically over 20 months at rising caps.',
        scn: {
          founders: [{ name: 'Founders', shares: 10000000 }],
          events: [
            { type: 'safe', name: 'SAFE 1', amount: 0.5 * M, cap: 10 * M, capType: 'post', months: 0 },
            { type: 'safe', name: 'SAFE 2', amount: 0.9 * M, cap: 15 * M, capType: 'post', months: 6 },
            { type: 'safe', name: 'SAFE 3', amount: 0.8 * M, cap: 20 * M, capType: 'post', months: 12 },
            { type: 'safe', name: 'SAFE 4', amount: 1.4 * M, cap: 28 * M, capType: 'post', months: 18 },
            { type: 'priced', name: 'Series A', amount: 10 * M, preMoney: 40 * M, months: 26, poolTargetPct: 0.14, poolTiming: 'pre' }
          ]
        }
      },
      {
        name: 'The same $3.6M as one priced seed',
        note: 'Identical dollars, one negotiation, no stacking.',
        scn: {
          founders: [{ name: 'Founders', shares: 10000000 }],
          events: [
            { type: 'priced', name: 'Priced seed', amount: 3.6 * M, postMoney: 20 * M, months: 0 },
            { type: 'priced', name: 'Series A', amount: 10 * M, preMoney: 40 * M, months: 26, poolTargetPct: 0.14, poolTiming: 'pre' }
          ]
        }
      },
      {
        name: 'Four stacked PRE-money SAFEs',
        note: 'Same nominal caps, older instrument. The SAFE holders dilute each other instead.',
        scn: {
          founders: [{ name: 'Founders', shares: 10000000 }],
          events: [
            { type: 'safe', name: 'SAFE 1', amount: 0.5 * M, cap: 10 * M, capType: 'pre', months: 0 },
            { type: 'safe', name: 'SAFE 2', amount: 0.9 * M, cap: 15 * M, capType: 'pre', months: 6 },
            { type: 'safe', name: 'SAFE 3', amount: 0.8 * M, cap: 20 * M, capType: 'pre', months: 12 },
            { type: 'safe', name: 'SAFE 4', amount: 1.4 * M, cap: 28 * M, capType: 'pre', months: 18 },
            { type: 'priced', name: 'Series A', amount: 10 * M, preMoney: 40 * M, months: 26, poolTargetPct: 0.14, poolTiming: 'pre' }
          ]
        }
      }
    ]
  });

  /* ========================================================================= 9 */
  S({
    id: 'instrument-choice',
    num: 9,
    name: 'The Instrument Choice',
    source: 'generic',
    group: 'Instruments',
    headline: 'Capped SAFE, uncapped SAFE, or priced round — same $1M, same company.',
    teaches:
      'A cap is a ceiling on the valuation your early money converts at. It is the ' +
      'entire reason to be early. Remove it and you have written a cheque that buys ' +
      'shares at whatever price a later, better-informed investor negotiates — you ' +
      'took pre-seed risk and paid the Series A price. An uncapped SAFE is therefore ' +
      'only rational if you genuinely do not care about your entry price, or you are ' +
      'not coming back. A priced round costs legal fees and a real negotiation, but ' +
      'everyone knows exactly what they own the day it closes. The market has settled ' +
      'on capped, post-money, no discount, for good reason.',
    watch:
      'The early investor\'s final percentage and multiple across the four variants. ' +
      'The uncapped case is the one to sit with — and note it gets worse, not better, ' +
      'the more successful the company is at raising its next round.',
    variants: [
      {
        name: 'Capped post-money SAFE ($10M cap)',
        note: 'Today\'s standard instrument.',
        scn: instrumentScn({ kind: 'safe', capType: 'post', cap: 10 * M })
      },
      {
        name: 'Uncapped SAFE',
        note: 'No cap, no discount. Converts at whatever the round prices at.',
        scn: instrumentScn({ kind: 'safe', capType: 'uncapped' })
      },
      {
        name: 'Uncapped SAFE with a 20% discount',
        note: 'The "compromise" version. Watch how little the discount buys.',
        scn: instrumentScn({ kind: 'safe', capType: 'uncapped', discount: 0.20 })
      },
      {
        name: 'Priced seed at $10M post',
        note: 'Same economics as the capped SAFE, but settled today rather than later.',
        scn: instrumentScn({ kind: 'priced', post: 10 * M })
      }
    ]
  });

  function instrumentScn(o) {
    const first = o.kind === 'safe'
      ? {
        type: 'safe', name: 'Early money (us)', amount: 1 * M, cap: o.cap,
        capType: o.capType, discount: o.discount, months: 0, isYou: true
      }
      : {
        type: 'priced', name: 'Priced seed', amount: 1 * M, postMoney: o.post, months: 0,
        investors: [{ name: 'Early money (us)', amount: 1 * M, isYou: true }]
      };
    return {
      founders: [{ name: 'Founders', shares: 9000000 }],
      initialPool: 1000000,
      events: [
        first,
        grant('First hires', 0.05, 10, 'senior'),
        { type: 'priced', name: 'Series A (hot market)', amount: 15 * M, preMoney: 85 * M, months: 20, poolTargetPct: 0.14, poolTiming: 'pre' },
        { type: 'priced', name: 'Series B', amount: 40 * M, preMoney: 260 * M, months: 44, poolTargetPct: 0.15, poolTiming: 'pre' }
      ]
    };
  }

  /* ======================================================================== 10 */
  S({
    id: 'pool-shuffle',
    num: 10,
    name: 'The Pool Shuffle',
    source: 'generic',
    group: 'Terms',
    headline: 'Identical price. Identical money. Six points of founder ownership.',
    teaches:
      'An option pool is a block of shares set aside to grant to employees later. It ' +
      'is counted in "fully diluted" even though nobody owns it yet. The only ' +
      'question that matters is WHEN it is created. If the investor requires the pool ' +
      'to be in place before pricing — a "pre-money pool," which is the standard ask ' +
      '— then those shares sit inside the pre-money share count, the price per share ' +
      'drops, and the investor gets more shares for the same cheque. The founders pay ' +
      'for the entire pool. If it is created after pricing, the investor shares the ' +
      'cost. Same headline valuation, materially different deal, and it is almost ' +
      'never the thing founders negotiate.',
    watch:
      'The headline valuation is $20M pre / $25M post in every variant. Founder ' +
      'ownership moves by several points anyway. Read the round ledger to see exactly ' +
      'where the shares went.',
    variants: [
      {
        name: '15% pool, taken pre-money (the standard ask)',
        note: 'Investor gets exactly 20% of post. Founders fund the whole pool.',
        scn: poolScn(0.15, 'pre')
      },
      {
        name: '15% pool, taken post-money (founder-favourable)',
        note: 'Investor is diluted by the pool too, so gets 17% for the same money.',
        scn: poolScn(0.15, 'post')
      },
      {
        name: '10% pool, taken pre-money',
        note: 'The negotiation that is actually available: argue the size, not just the price.',
        scn: poolScn(0.10, 'pre')
      },
      {
        name: 'No pool top-up at all',
        note: 'The baseline, to isolate what the pool alone costs.',
        scn: poolScn(0, 'pre')
      }
    ]
  });

  function poolScn(pct, timing) {
    return {
      founders: [{ name: 'Founders', shares: 10000000 }],
      events: [
        {
          type: 'priced', name: 'Seed', amount: 5 * M, preMoney: 20 * M, months: 0,
          poolTargetPct: pct, poolTiming: timing,
          investors: [{ name: 'Seed investor', amount: 5 * M }]
        }
      ]
    };
  }

  /* ======================================================================== 11 */
  S({
    id: 'structured-up-round',
    num: 11,
    name: 'The Structured Up Round',
    source: 'generic',
    group: 'Terms',
    headline: 'A headline up round that is economically worse than a clean flat one.',
    teaches:
      'When the market turns, investors stop negotiating the price and start ' +
      'negotiating the structure — because the price is the number that gets ' +
      'announced and the structure is the number that gets paid. A 2x participating ' +
      'preference with a senior position and a full ratchet, at a headline valuation ' +
      '50% above the last round, hands the investor far more than a clean 1x ' +
      'non-participating deal at a flat price. The founder gets to announce an up ' +
      'round. The employees get a higher strike price on a company worth less. This ' +
      'was the dominant late-2022 pattern and it is back whenever things wobble.',
    watch:
      'The exit waterfall, not the ownership chart. Slide the exit value and watch ' +
      'where common starts receiving money in each variant — the "up round" needs a ' +
      'much larger exit before anyone below the new investor sees a dollar.',
    exitDefault: 200 * M,
    variants: [
      {
        name: 'Clean flat round, 1x non-participating',
        note: 'Announced as flat. Nobody enjoys it. Economically the best of these.',
        scn: structuredScn({ pre: 60 * M, mult: 1, part: false, ad: 'none' })
      },
      {
        name: '"Up round" at +50%, 2x participating, senior, full ratchet',
        note: 'Announced as a 50% up round. Read the waterfall.',
        scn: structuredScn({ pre: 90 * M, mult: 2, part: true, ad: 'ratchet', senior: true })
      },
      {
        name: '"Up round" at +50%, 1x participating, senior',
        note: 'The middle case, and the most common real-world compromise.',
        scn: structuredScn({ pre: 90 * M, mult: 1, part: true, ad: 'none', senior: true })
      }
    ]
  });

  function structuredScn(o) {
    return {
      founders: [{ name: 'Founders', shares: 9000000 }],
      initialPool: 1000000,
      events: [
        { type: 'priced', name: 'Seed', amount: 6 * M, postMoney: 60 * M, months: 0 },
        grant('Team', 0.06, 25, 'senior'),
        grant('Executives', 0.025, 4, 'exec'),
        {
          type: 'priced', name: 'Series A', amount: 20 * M, preMoney: o.pre, months: 22,
          prefMultiple: o.mult, participating: o.part, antiDilution: o.ad,
          seniority: o.senior ? 50 : 2, poolTargetPct: 0.14, poolTiming: 'pre'
        }
      ]
    };
  }

  /* ======================================================================== 12 */
  S({
    id: 'preempt',
    num: 12,
    name: 'The Preempt',
    source: null,
    group: 'Pricing',
    headline: 'Following a deal for a year, then getting priced out of it.',
    teaches:
      'A company we have tracked for eighteen months comes back to us raising — and a ' +
      'large fund has already set the price at a number that makes our entry ' +
      'meaningless. The counter is timing, not money: get to conviction early, write ' +
      'the memo, offer terms before the round is a round. This variant set puts a ' +
      'number on what the discipline is worth. Note the honest result — preempting at ' +
      'a fair price beats both alternatives, but paying the blocked price is not ' +
      'always wrong, and the tool will tell you when.',
    watch:
      'Our multiple at exit in each case, and the size of our position. Walking away ' +
      'is a real cost, not a free display of discipline.',
    exitDefault: 800 * M,
    variants: [
      {
        name: 'We preempt at $14M post',
        note: 'Conviction early, terms offered before the round forms.',
        scn: preemptScn('preempt')
      },
      {
        name: 'We pay the repriced round at $95M post',
        note: 'We wait, get outpriced, and pay anyway.',
        scn: preemptScn('pay')
      },
      {
        name: 'We wait, get outpriced, and pass',
        note: 'The disciplined pass. We own nothing.',
        scn: preemptScn('pass')
      }
    ]
  });

  function preemptScn(mode) {
    const ev = [];
    if (mode === 'preempt') {
      ev.push({
        type: 'priced', name: 'Preempted seed', amount: 2.5 * M, postMoney: 14 * M, months: 0,
        investors: [{ name: 'Early investor', amount: 2.5 * M, isYou: true }]
      });
    } else {
      ev.push({
        type: 'priced', name: 'Repriced seed', amount: 6 * M, postMoney: 95 * M, months: 0,
        investors: mode === 'pay'
          ? [{ name: 'Large fund', amount: 4.5 * M }, { name: 'Early investor', amount: 1.5 * M, isYou: true }]
          : [{ name: 'Large fund', amount: 6 * M }]
      });
    }
    ev.push(grant('First hires', 0.05, 12, 'senior'));
    ev.push({ type: 'priced', name: 'Series A', amount: 20 * M, preMoney: 120 * M, months: 24, poolTargetPct: 0.14, poolTiming: 'pre' });
    ev.push({ type: 'priced', name: 'Series B', amount: 50 * M, preMoney: 350 * M, months: 48, poolTargetPct: 0.15, poolTiming: 'pre' });
    return { founders: [{ name: 'Founders', shares: 9000000 }], initialPool: 1000000, events: ev };
  }

  /* ======================================================================== 13 */
  S({
    id: 'proof-surface',
    num: 13,
    name: 'The Proof-Surface Trap',
    source: 'Fervo vs XGS Energy',
    group: 'Hardtech',
    headline: 'The same class of milestone, reached on ~$200M of equity or on ~$55M.',
    teaches:
      'This is the most important scenario in the tool for anyone financing physical ' +
      'things, and it is not about price at all. When your technology is genuinely ' +
      'novel, no lender will underwrite it, so every dollar of de-risking has to be ' +
      'equity. Fervo needed roughly $200M of equity before a utility would sign a ' +
      'commercial-scale commitment. XGS Energy reached 265 MW of contracted capacity ' +
      'on roughly $55M of equity, after spending about $14M on a shallow field test ' +
      'that proved only the one genuinely new thing. Same class of milestone. That ' +
      'gap is not a negotiation — it is a decision about what you set out to prove.',
    watch:
      'Terminal founder ownership and the number of dilution events. Then note that ' +
      'the early investor does roughly as well either way. The cost of a wide proof ' +
      'surface is borne by founders and employees, not by us.',
    variants: [
      {
        name: 'Wide proof surface: seven rounds to the commitment',
        note: 'Everything is novel, so everything must be proven with equity.',
        scn: {
          founders: [{ name: 'Founders', shares: 10000000 }],
          initialPool: 1000000,
          events: [
            { type: 'priced', name: 'Seed', amount: 4 * M, postMoney: 20 * M, months: 0,
              investors: [{ name: 'Early investor', amount: 4 * M, isYou: true }] },
            { type: 'priced', name: 'Series A', amount: 10 * M, preMoney: 26 * M, months: 14, poolTargetPct: 0.12, poolTiming: 'pre' },
            grant('Team A', 0.04, 20, 'senior'),
            { type: 'priced', name: 'Series B', amount: 28 * M, preMoney: 90 * M, months: 30, poolTargetPct: 0.13, poolTiming: 'pre' },
            { type: 'priced', name: 'Series C', amount: 45 * M, preMoney: 220 * M, months: 44, poolTargetPct: 0.13, poolTiming: 'pre' },
            grant('Team B', 0.03, 60, 'senior'),
            { type: 'priced', name: 'Series C-2', amount: 55 * M, preMoney: 400 * M, months: 56, poolTargetPct: 0.14, poolTiming: 'pre' },
            { type: 'priced', name: 'Series D', amount: 60 * M, preMoney: 700 * M, months: 70, poolTargetPct: 0.15, poolTiming: 'pre' },
            { type: 'priced', name: 'Series D-2 (reaches the commitment)', amount: 45 * M, preMoney: 950 * M, months: 82, poolTargetPct: 0.15, poolTiming: 'pre' }
          ]
        }
      },
      {
        name: 'Narrow proof surface: isolate the one novel thing',
        note: 'A $14M field test proves only what is genuinely new. Then straight to commercial.',
        scn: {
          founders: [{ name: 'Founders', shares: 10000000 }],
          initialPool: 1000000,
          events: [
            { type: 'priced', name: 'Seed', amount: 6 * M, postMoney: 24 * M, months: 0,
              investors: [{ name: 'Early investor', amount: 6 * M, isYou: true }] },
            { type: 'nonDilutive', name: 'Shallow field test', kind: 'grant', amount: 14 * M, months: 12,
              note: 'Funded from the seed plus a technology grant. Proves the single novel material claim.' },
            grant('Team', 0.05, 20, 'senior'),
            { type: 'priced', name: 'Series A (reaches the commitment)', amount: 49 * M, preMoney: 200 * M, months: 26, poolTargetPct: 0.14, poolTiming: 'pre' }
          ]
        }
      }
    ]
  });

  /* ======================================================================== 14 */
  S({
    id: 'in-kind-strategic',
    num: 14,
    name: 'The In-Kind Strategic',
    source: 'Sage Geosystems',
    group: 'Hardtech',
    headline: 'Rigs, crews and an existing site instead of two equity rounds.',
    teaches:
      'This is the refinement to "a strategic\'s implied price is not a price." Both ' +
      'things are true at once: a strategic is a bad price-setter and can be an ' +
      'excellent capital-efficiency partner. Sage Geosystems took drilling rigs, ' +
      'field crews and subsurface expertise from a strategic at seed rather than a ' +
      'bigger cheque, ran its pilot on that infrastructure, and put its next facility ' +
      'at an existing plant belonging to another strategic — deleting greenfield ' +
      'siting risk entirely. Total equity across the whole story: about $114M. The ' +
      'in-kind contribution is not modelled by any other tool because it issues no ' +
      'shares; here it is modelled as equity avoided.',
    watch:
      'Founder ownership, and the "equity intensity" figure in the capital panel — ' +
      'what share of all the de-risking was paid for with equity.',
    variants: [
      {
        name: 'Strategic partner, in-kind, two rounds',
        note: 'A smaller cheque plus rigs, crews and a site. Two equity events total.',
        scn: {
          founders: [{ name: 'Founders', shares: 10000000 }],
          initialPool: 1000000,
          events: [
            { type: 'priced', name: 'Seed (with strategic)', amount: 17 * M, postMoney: 60 * M, months: 0,
              investors: [{ name: 'Strategic partner', amount: 8 * M }, { name: 'Early investor', amount: 9 * M, isYou: true }] },
            { type: 'nonDilutive', name: 'Rigs, crews, subsurface expertise', kind: 'inKind', amount: 25 * M, months: 4,
              note: 'Provided at cost by the strategic. Would otherwise have been an equity round.' },
            grant('Team', 0.06, 25, 'senior'),
            { type: 'nonDilutive', name: 'Facility sited at partner\'s existing plant', kind: 'inKind', amount: 30 * M, months: 30,
              note: 'Deletes greenfield siting, permitting and interconnection risk.' },
            { type: 'priced', name: 'Series B (strategic co-led)', amount: 97 * M, preMoney: 320 * M, months: 34, poolTargetPct: 0.14, poolTiming: 'pre' }
          ]
        }
      },
      {
        name: 'Financial investor at a better nominal price, four rounds',
        note: 'A higher valuation each time, and every input bought with cash.',
        scn: {
          founders: [{ name: 'Founders', shares: 10000000 }],
          initialPool: 1000000,
          events: [
            { type: 'priced', name: 'Seed', amount: 17 * M, postMoney: 75 * M, months: 0,
              investors: [{ name: 'Financial investor', amount: 17 * M, isYou: true }] },
            { type: 'priced', name: 'Series A (buy the rigs)', amount: 30 * M, preMoney: 120 * M, months: 8, poolTargetPct: 0.12, poolTiming: 'pre' },
            grant('Team', 0.06, 25, 'senior'),
            { type: 'priced', name: 'Series B (greenfield site)', amount: 35 * M, preMoney: 200 * M, months: 28, poolTargetPct: 0.13, poolTiming: 'pre' },
            { type: 'priced', name: 'Series C', amount: 97 * M, preMoney: 400 * M, months: 40, poolTargetPct: 0.14, poolTiming: 'pre' }
          ]
        }
      }
    ]
  });

  /* ======================================================================== 15 */
  S({
    id: 'collateral-ladder',
    num: 15,
    name: 'The Collateral Ladder',
    source: 'Zanskar',
    group: 'Hardtech',
    headline: 'A revolving facility replacing the most dilutive phase entirely.',
    teaches:
      'The genuinely new idea in hardtech financing: pre-development capital — the ' +
      'riskiest and historically most dilutive phase — can be debt rather than equity, ' +
      'once the technology is proven enough that a lender can underwrite the ' +
      'collateral value of the specific project rather than the company behind it. ' +
      'Zanskar closed a $40M non-recourse development facility in April 2026, ' +
      'structured to scale to $100M and secured only against named projects. Because ' +
      'it revolves, the same dollars fund a site, get repaid from construction ' +
      'financing once the site is proven, and go out again. Exploratory drilling has ' +
      'historically been a ~$30M bet at ~60% odds per site. Funding three of those ' +
      'with equity is two rounds. Funding them with a revolver is zero dilution.',
    watch:
      'Founder ownership, and the non-dilutive substitution figure: how much terminal ' +
      'ownership the facility bought, versus doing the same programme with equity.',
    variants: [
      {
        name: 'Three sites funded by a revolving facility',
        note: '$40M facility recycled three times = $120M deployed, zero shares issued.',
        scn: {
          founders: [{ name: 'Founders', shares: 10000000 }],
          initialPool: 1000000,
          events: [
            { type: 'priced', name: 'Seed', amount: 8 * M, postMoney: 40 * M, months: 0,
              investors: [{ name: 'Early investor', amount: 8 * M, isYou: true }] },
            grant('Team', 0.06, 22, 'senior'),
            { type: 'nonDilutive', name: 'Development facility (revolving)', kind: 'revolver', amount: 40 * M, recycleTimes: 3, months: 14,
              note: 'Non-recourse, secured on named projects, not the balance sheet or the IP. Draw, prove, repay from construction financing, redeploy.' },
            { type: 'priced', name: 'Series A', amount: 40 * M, preMoney: 260 * M, months: 40, poolTargetPct: 0.14, poolTiming: 'pre' }
          ]
        }
      },
      {
        name: 'The same three sites funded with equity',
        note: 'Identical programme, identical technical outcome, two extra rounds.',
        scn: {
          founders: [{ name: 'Founders', shares: 10000000 }],
          initialPool: 1000000,
          events: [
            { type: 'priced', name: 'Seed', amount: 8 * M, postMoney: 40 * M, months: 0,
              investors: [{ name: 'Early investor', amount: 8 * M, isYou: true }] },
            grant('Team', 0.06, 22, 'senior'),
            { type: 'priced', name: 'Series A (fund site 1+2)', amount: 60 * M, preMoney: 110 * M, months: 14, poolTargetPct: 0.13, poolTiming: 'pre' },
            { type: 'priced', name: 'Series B (fund site 3)', amount: 60 * M, preMoney: 240 * M, months: 28, poolTargetPct: 0.14, poolTiming: 'pre' },
            { type: 'priced', name: 'Series C', amount: 40 * M, preMoney: 420 * M, months: 40, poolTargetPct: 0.14, poolTiming: 'pre' }
          ]
        }
      }
    ]
  });

  /* ======================================================================== 16 */
  S({
    id: 'asset-rich-preseed',
    num: 16,
    name: 'The Asset-Rich Pre-Seed',
    source: null,
    group: 'Hardtech',
    headline: 'Land, a secured interconnection and an offtake are collateral, not story.',
    teaches:
      'A founder is negotiating hard over a pre-seed cap while sitting on assets a ' +
      'lender could underwrite today: secured grid interconnection, land under ' +
      'control, and proven generation technology. This is the same company as the ' +
      'pricing scenario, viewed from the other side. The pre-seed cap is worth a few ' +
      'points of ownership. Getting a development facility secured against those ' +
      'assets before a Series A is worth an order of magnitude more, because it ' +
      'removes rounds rather than repricing them. The distinction that makes it work ' +
      'is non-recourse and secured on named projects — not on the company or the IP.',
    watch:
      'Terminal founder ownership across the three paths. The price negotiation moves ' +
      'it by a few points. The financing architecture moves it by tens of points.',
    variants: [
      {
        name: 'Win the price fight, then raise equity all the way',
        note: 'A great pre-seed cap and five equity rounds after it.',
        scn: assetRichScn('price')
      },
      {
        name: 'Lose the price fight, then use the assets as collateral',
        note: 'A worse pre-seed cap, then project debt for everything proven.',
        scn: assetRichScn('collateral')
      },
      {
        name: 'Win the price fight AND use the collateral',
        note: 'What we would actually advise.',
        scn: assetRichScn('both')
      }
    ]
  });

  function assetRichScn(mode) {
    const goodPrice = mode === 'price' || mode === 'both';
    const useDebt = mode === 'collateral' || mode === 'both';
    const ev = [
      {
        type: 'safe', name: 'Pre-seed SAFE', amount: 0.8 * M,
        cap: goodPrice ? 12 * M : 6 * M, capType: 'post', months: 0
      },
      { type: 'priced', name: 'Seed', amount: 5 * M, preMoney: 20 * M, months: 12, poolTargetPct: 0.12, poolTiming: 'pre' },
      grant('Team', 0.05, 15, 'senior')
    ];
    if (useDebt) {
      ev.push({
        type: 'nonDilutive', name: 'Development facility on interconnect + land', kind: 'revolver',
        amount: 35 * M, recycleTimes: 2, months: 20,
        note: 'Non-recourse, secured on the named projects. Replaces two equity rounds of development capital.'
      });
      ev.push({ type: 'nonDilutive', name: 'Construction debt on proven generation', kind: 'projectDebt', amount: 60 * M, months: 34,
        note: 'Proven technology, contracted offtake — standard project finance.' });
      ev.push({ type: 'priced', name: 'Series A', amount: 25 * M, preMoney: 150 * M, months: 40, poolTargetPct: 0.14, poolTiming: 'pre' });
    } else {
      ev.push({ type: 'priced', name: 'Series A (development capital)', amount: 30 * M, preMoney: 70 * M, months: 20, poolTargetPct: 0.13, poolTiming: 'pre' });
      ev.push({ type: 'priced', name: 'Series B (development capital)', amount: 45 * M, preMoney: 160 * M, months: 32, poolTargetPct: 0.14, poolTiming: 'pre' });
      ev.push({ type: 'priced', name: 'Series C (construction)', amount: 70 * M, preMoney: 300 * M, months: 44, poolTargetPct: 0.14, poolTiming: 'pre' });
      ev.push({ type: 'priced', name: 'Series D', amount: 25 * M, preMoney: 480 * M, months: 56, poolTargetPct: 0.15, poolTiming: 'pre' });
    }
    return { founders: [{ name: 'Founder', shares: 10000000 }], initialPool: 1000000, events: ev };
  }

  /* ======================================================================== 17 */
  S({
    id: 'asymmetric-dilution',
    num: 17,
    name: 'The Asymmetric Dilution',
    source: 'Fervo, 2019–2026',
    group: 'Hardtech',
    headline: 'One cap table: founders at 2.89%, the Series A investor at 47x.',
    teaches:
      'The cleanest single proof that dilution is not a shared problem. Fervo IPO\'d ' +
      'in May 2026, raising $1.89B at a $10.21B valuation. Its two founders hold about ' +
      '2.89% of the economics between them — roughly $160M each — against a median of ' +
      '14% for founders across 120 recent SaaS IPOs. They kept control through a ' +
      'dual-class structure worth 54.37% of the voting power, but not the economics. ' +
      'Meanwhile an investor who took 10% at the $26M post-money Series A in 2019, ' +
      'wrote no follow-on cheques, and simply sat through roughly ten dilution events ' +
      'of about 20% each, retains around 1.1% — about 47x their money.\n\n' +
      'The uncomfortable consequence for us: our interests and a founder\'s are not ' +
      'symmetric on dilution. We survive ten rounds. They do not. The honest sentence ' +
      'is "we survive dilution, you don\'t — so let\'s design a capital plan where you ' +
      'don\'t have to eat ten rounds," which is a better and truer pitch than "take a ' +
      'lower price."',
    watch:
      'The founder band collapsing in the ownership river while the Series A band ' +
      'shrinks proportionally but ends up worth a fortune. Intermediate round sizes ' +
      'here are illustrative and editable; they are tuned to land on the published ' +
      'endpoints.',
    exitDefault: 10.21 * B,
    variants: [
      {
        name: 'As it happened: ten dilution events',
        note: 'Seven priced rounds, pool refreshes, and the IPO.',
        scn: {
          founders: [{ name: 'Founder 1', shares: 5000000 }, { name: 'Founder 2', shares: 5000000 }],
          initialPool: 800000,
          events: [
            { type: 'priced', name: 'Seed (2018)', amount: 3 * M, postMoney: 12 * M, months: 0 },
            {
              type: 'priced', name: 'Series A (2019)', amount: 8 * M, postMoney: 26 * M, months: 12,
              investors: [{ name: 'Series A lead', amount: 5.4 * M },
                { name: 'Series A investor (10%)', amount: 2.6 * M, isYou: true }]
            },
            grant('Early team', 0.05, 25, 'senior'),
            { type: 'priced', name: 'Series B (2020)', amount: 28 * M, preMoney: 95 * M, months: 26, poolTargetPct: 0.12, poolTiming: 'pre' },
            { type: 'priced', name: 'Series C (2022)', amount: 138 * M, preMoney: 520 * M, months: 48, poolTargetPct: 0.13, poolTiming: 'pre' },
            grant('Scale team', 0.03, 120, 'senior'),
            { type: 'priced', name: 'Series D (2024)', amount: 244 * M, preMoney: 1.15 * B, months: 66, poolTargetPct: 0.14, poolTiming: 'pre' },
            { type: 'priced', name: 'Series D-2 (2025)', amount: 206 * M, preMoney: 1.75 * B, months: 76, poolTargetPct: 0.14, poolTiming: 'pre' },
            { type: 'priced', name: 'Series E (Dec 2025)', amount: 320 * M, preMoney: 2.54 * B, months: 84, poolTargetPct: 0.15, poolTiming: 'pre' },
            { type: 'priced', name: 'IPO (May 2026)', amount: 1.89 * B, preMoney: 8.32 * B, months: 89 }
          ]
        }
      },
      {
        name: 'The same company on four rounds',
        note: 'Identical total capital, four events instead of ten. Look at the founders.',
        scn: {
          founders: [{ name: 'Founder 1', shares: 5000000 }, { name: 'Founder 2', shares: 5000000 }],
          initialPool: 800000,
          events: [
            { type: 'priced', name: 'Seed', amount: 11 * M, postMoney: 26 * M, months: 0,
              investors: [{ name: 'Series A lead', amount: 8.4 * M },
                { name: 'Series A investor (10%)', amount: 2.6 * M, isYou: true }] },
            grant('Early team', 0.05, 25, 'senior'),
            { type: 'nonDilutive', name: 'Project debt on proven phases', kind: 'projectDebt', amount: 400 * M, months: 30,
              note: 'The counterfactual: if the proof surface had been narrow enough for lenders.' },
            { type: 'priced', name: 'Series A', amount: 166 * M, preMoney: 520 * M, months: 40, poolTargetPct: 0.13, poolTiming: 'pre' },
            grant('Scale team', 0.03, 120, 'senior'),
            { type: 'priced', name: 'Series B', amount: 570 * M, preMoney: 2.54 * B, months: 70, poolTargetPct: 0.15, poolTiming: 'pre' },
            { type: 'priced', name: 'IPO', amount: 1.89 * B, preMoney: 8.32 * B, months: 89 }
          ]
        }
      }
    ]
  });

  /* ========================================================================= 18 */
  S({
    id: 'two-roads',
    num: 18,
    name: 'The Two Roads to $100M',
    source: null,
    group: 'Speedstrapping',
    headline: 'Two ways a founder takes home the same ~$110M — from a $180M exit or a $1.1B one.',
    teaches:
      'Every other scenario compares two paths at the same exit value. This one does ' +
      'the opposite, because that is how the decision actually presents itself: the ' +
      'speedstrapped company raises a pre-seed and a seed, takes venture debt instead ' +
      'of a third equity round, reaches profitability, and sells for $180M still ' +
      'owning 56% of the company. The blitzscaled company raises six rounds, builds ' +
      'something six times bigger, and sells for $1.1B — but the founders own 10% ' +
      'of it and $738M of preference sits ahead of them. Each path uses its OWN ' +
      'default exit (move the slider to force a shared one). The founder cheque is ' +
      'roughly the same. Everything else is different: the odds of a $180M exit ' +
      'versus a $1.1B one, the number of times the market had to cooperate to get ' +
      'there, and who controls the company at the end.',
    watch:
      'Founders receive at exit, on the Compare tab — roughly equal on both paths. ' +
      'Then look at how many financing events each path needed, and ask which exit ' +
      'value you would rather be required to hit.',
    variants: [
      {
        name: 'Speedstrapped: two rounds + venture debt, exit at $180M',
        note: 'Pre-seed and seed only, debt instead of a Series A, profitable, sold at $180M.',
        exitDefault: 180 * M,
        scn: {
          founders: [{ name: 'Founders', shares: 9000000 }],
          initialPool: 1000000,
          events: [
            {
              type: 'priced', name: 'Pre-seed', amount: 1 * M, postMoney: 6 * M, months: 0,
              investors: [{ name: 'Early investor', amount: 0.75 * M, isYou: true }, { name: 'Angels', amount: 0.25 * M }]
            },
            grant('First hires', 0.06, 12, 'senior'),
            {
              type: 'priced', name: 'Seed', amount: 3 * M, postMoney: 18 * M, months: 14,
              poolTargetPct: 0.10, poolTiming: 'pre',
              investors: [{ name: 'Early investor', amount: 0.5 * M, isYou: true }, { name: 'Seed lead', amount: 2.5 * M }]
            },
            { type: 'nonDilutive', name: 'Venture debt facility', kind: 'ventureDebt', amount: 4 * M, months: 26,
              note: 'The round that never happened: growth funded by debt against revenue, repaid from operations, zero dilution.' },
            grant('Growth team', 0.03, 20, 'senior')
          ]
        }
      },
      {
        name: 'Blitzscaled: six rounds, exit at $1.1B',
        note: 'Pre-seed through Series D, a 6x bigger outcome, a 5x smaller ownership stake.',
        exitDefault: 1.1 * B,
        scn: {
          founders: [{ name: 'Founders', shares: 9000000 }],
          initialPool: 1000000,
          events: [
            {
              type: 'priced', name: 'Pre-seed', amount: 1.5 * M, postMoney: 10 * M, months: 0,
              investors: [{ name: 'Early investor', amount: 0.75 * M, isYou: true }, { name: 'Angels', amount: 0.75 * M }]
            },
            grant('First hires', 0.06, 12, 'senior'),
            {
              type: 'priced', name: 'Seed', amount: 6 * M, postMoney: 24 * M, months: 12,
              poolTargetPct: 0.12, poolTiming: 'pre',
              investors: [{ name: 'Early investor', amount: 0.5 * M, isYou: true }, { name: 'Seed lead', amount: 5.5 * M }]
            },
            { type: 'priced', name: 'Series A', amount: 30 * M, postMoney: 100 * M, months: 26, poolTargetPct: 0.15, poolTiming: 'pre' },
            grant('Scale team', 0.05, 60, 'senior'),
            { type: 'priced', name: 'Series B', amount: 100 * M, postMoney: 350 * M, months: 40, poolTargetPct: 0.12, poolTiming: 'pre' },
            { type: 'priced', name: 'Series C', amount: 250 * M, postMoney: 800 * M, months: 54, poolTargetPct: 0.10, poolTiming: 'pre' },
            { type: 'priced', name: 'Series D', amount: 350 * M, postMoney: 1.4 * B, months: 68 },
            grant('Late hires', 0.03, 150, 'senior')
          ]
        }
      },
      {
        name: 'Speedstrapped, but equity instead of the debt',
        note: 'Identical to path A except the $4M of debt is a $4M equity round — isolates what the debt was worth.',
        exitDefault: 180 * M,
        scn: {
          founders: [{ name: 'Founders', shares: 9000000 }],
          initialPool: 1000000,
          events: [
            {
              type: 'priced', name: 'Pre-seed', amount: 1 * M, postMoney: 6 * M, months: 0,
              investors: [{ name: 'Early investor', amount: 0.75 * M, isYou: true }, { name: 'Angels', amount: 0.25 * M }]
            },
            grant('First hires', 0.06, 12, 'senior'),
            {
              type: 'priced', name: 'Seed', amount: 3 * M, postMoney: 18 * M, months: 14,
              poolTargetPct: 0.10, poolTiming: 'pre',
              investors: [{ name: 'Early investor', amount: 0.5 * M, isYou: true }, { name: 'Seed lead', amount: 2.5 * M }]
            },
            { type: 'priced', name: 'Growth round (instead of debt)', amount: 4 * M, postMoney: 44 * M, months: 26 },
            grant('Growth team', 0.03, 20, 'senior')
          ]
        }
      }
    ]
  });

  root.SCENARIOS = SCENARIOS;
  if (typeof module !== 'undefined' && module.exports) module.exports = SCENARIOS;
})(typeof window !== 'undefined' ? window : globalThis);
