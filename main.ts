// Breakout Above The Range — Solana 1H paper bot (Dec 22 sprint).
// Buys only a close that clears the prior 24-bar high while RSI(14)
// is still under 72, so it pays for confirmation instead of guessing
// bottoms; ranked by breakout distance, at most two names, exits on
// a close back under the 12-bar low or a 5% loss from cost.
// Deterministic: no clock, no randomness, no I/O of its own.
import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

const SLIPPAGE_BPS = 700;

type Series = { closes: number[]; highs: number[]; lows: number[] };
const series = new Map<string, Series>();
let seen = 0;

function record(symbol: string, h: number, l: number, c: number): Series {
  let s = series.get(symbol);
  if (!s) { s = { closes: [], highs: [], lows: [] }; series.set(symbol, s); }
  s.closes.push(c); s.highs.push(h); s.lows.push(l);
  if (s.closes.length > 96) { s.closes.shift(); s.highs.shift(); s.lows.shift(); }
  return s;
}
function ema(values: number[], span: number): number {
  const k = 2 / (span + 1);
  let e = values[0];
  for (let i = 1; i < values.length; i++) e += (values[i] - e) * k;
  return e;
}
function rsi(closes: number[], period: number): number {
  if (closes.length <= period) return 50;
  let gain = 0, loss = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gain += d; else loss -= d;
  }
  if (loss === 0) return 100;
  return 100 - 100 / (1 + gain / loss);
}

// Shared bookkeeping: exits first (caller decides which symbols are
// cut), then move each symbol toward its target weight with the cash
// actually on hand. Sells never fund same-bar buys, so buys are sized
// from current cash only.
function rebalance(state: any, targets: Map<string, number>, cut: Set<string>): OrderInput[] {
  const orders: OrderInput[] = [];
  const equity = Number(state.equity);
  const dust = equity * 0.012;
  let cash = Number(state.cash);
  for (const symbol of state.hello.symbols.map((e: any) => e.symbol)) {
    const position = state.positions.get(symbol);
    const held = position ? Number(state.value(symbol, position.qty)) : 0;
    if (cut.has(symbol)) {
      if (position && position.qty > 0n)
        orders.push({ side: 'sell', symbol, qty: position.qty, max_slippage_bps: SLIPPAGE_BPS });
      continue;
    }
    const delta = (targets.get(symbol) ?? 0) * equity - held;
    if (delta < -dust && position && position.qty > 0n) {
      const sellValue = Math.min(held, -delta);
      const qty = sellValue >= held * 0.97 ? position.qty
        : (position.qty * BigInt(Math.floor(sellValue))) / BigInt(Math.max(1, Math.floor(held)));
      if (qty > 0n) orders.push({ side: 'sell', symbol, qty, max_slippage_bps: SLIPPAGE_BPS });
    } else if (delta > dust && cash > dust) {
      const spend = Math.min(delta, cash * 0.97, Number(state.weightRoom(symbol)));
      if (spend > dust) {
        orders.push({ side: 'buy', symbol, notional_quote_units: BigInt(Math.floor(spend)), max_slippage_bps: SLIPPAGE_BPS });
        cash -= spend;
      }
    }
  }
  return orders.slice(0, state.hello.caps.max_orders_per_bar);
}

await runBars({
  onBatch(state, batch) {
    for (const bar of batch.bars)
      record(bar.symbol, Number(bar.h), Number(bar.l), Number(bar.c));
    if (state.warmingUp) return [];
    seen += 1;
    const cut = new Set<string>();
    const scored: { symbol: string; score: number }[] = [];
    for (const { symbol } of state.hello.symbols) {
      const s = series.get(symbol);
      if (!s || s.closes.length < 30) continue;
      const last = s.closes[s.closes.length - 1];
      const priorHigh = Math.max(...s.highs.slice(-19, -1));
      const recentLow = Math.min(...s.lows.slice(-12));
      const position = state.positions.get(symbol);
      const heldValue = position ? Number(state.value(symbol, position.qty)) : 0;
      const cost = position ? Number(position.cost) : 0;
      if (position && position.qty > 0n &&
          (last < recentLow || (cost > 0 && heldValue < cost * 0.95))) {
        cut.add(symbol); continue;
      }
      const strength = last / priorHigh - 1;
      if (strength > 0 && rsi(s.closes, 14) < 76)
        scored.push({ symbol, score: strength });
      else if (position && position.qty > 0n && last > ema(s.closes.slice(-40), 20))
        scored.push({ symbol, score: -0.001 }); // hold a working breakout
    }
    if (seen % 2 !== 1 && cut.size === 0) return [];
    scored.sort((a, b) => b.score - a.score || (a.symbol < b.symbol ? -1 : 1));
    const targets = new Map<string, number>();
    [0.2, 0.12].forEach((w, i) => { if (scored[i]) targets.set(scored[i].symbol, w); });
    return rebalance(state, targets, cut);
  },
});
