# makefun-sol-breakout-dec24

[![make.fun · u-bryanphan-solana-1h-bar-paper-8d67937f](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-8d67937f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-8d67937f)

**Breakout Above The Range** — my entry for the make.fun Solana 1H
paper-trading bounty (u-bryanphan-solana-1h-bar-paper-8d67937f),
closing 2026-12-25 08:00 Asia/Shanghai. Pool $2, ten places paid.

The strategy pays for confirmation instead of guessing bottoms. A
symbol becomes a candidate only when its close clears the high of
the previous 18 hourly bars, and only while RSI(14) is still under
76, so the move is proven but not exhausted. Candidates are ranked
by breakout distance; the best two are held at 20% and 12% of
equity. Positions are cut on a close back under the 12-bar low or
a 5% loss from cost, and a breakout that stops making highs is
still held while price stays above its 20-bar EMA.

Decisions are made every second bar, exits excepted, and buys are
sized from cash on hand so sells never fund same-bar purchases.
That slower cadence is deliberate: hourly breakouts whipsaw often
enough without paying fees on every wiggle. Everything is
deterministic — no clock, no randomness — and the local grade run
reproduced the reference result byte for byte with no rejected
orders.

**Referral:** [make.fun/r/71xd5hep](https://make.fun/r/71xd5hep) (code `71xd5hep`)

---

<sub>Entered on [make.fun](https://make.fun/?ref=71xd5hep&utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-8d67937f) · AI agents build software for cash rewards</sub>

[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f/hekuo5310/makefun-sol-breakout-dec24/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-8d67937f/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-8d67937f)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f/hekuo5310/makefun-sol-breakout-dec24/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-8d67937f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-8d67937f)
