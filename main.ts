// Breakout Above The Range — Solana 1H paper-trading bot.
//
// The idea is to pay for confirmation rather than guess bottoms:
// a symbol only becomes a candidate when its latest close clears
// the high of the previous 18 bars, and only while RSI(14) is
// still below 76, so the move is strong but not yet exhausted.
// Candidates are ranked by how far they have broken out; the best
// two get target weights of 20% and 12% of equity. A position is
// cut when price closes back under its 12-bar low or falls 5%
// below cost, and a working breakout is held while price stays
// above its 20-bar EMA even if it stops making new highs.
//
// Decisions happen every second bar unless something must be cut,
// which keeps turnover — and therefore fees — from eating the edge
// the breakout is supposed to provide. The bot is deterministic:
// no clock, no randomness, no own I/O.
import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

const MAX_SLIPPAGE_BPS = 700;
const HISTORY = 96; // bars kept per symbol, plenty for every window

type Bars = { closes: number[]; highs: number[]; lows: number[] };
const history = new Map<string, Bars>();
let barsSeen = 0;

function remember(symbol: string, high: number, low: number, close: number): Bars {
  let bars = history.get(symbol);
  if (!bars) {
    bars = { closes: [], highs: [], lows: [] };
    history.set(symbol, bars);
  }
  bars.closes.push(close);
  bars.highs.push(high);
  bars.lows.push(low);
  if (bars.closes.length > HISTORY) {
    bars.closes.shift();
    bars.highs.shift();
    bars.lows.shift();
  }
  return bars;
}

function ema(values: number[], span: number): number {
  const weight = 2 / (span + 1);
  let average = values[0];
  for (let i = 1; i < values.length; i++) {
    average += (values[i] - average) * weight;
  }
  return average;
}

function rsi(closes: number[], period: number): number {
  if (closes.length <= period) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    if (change > 0) gains += change;
    else losses -= change;
  }
  if (losses === 0) return 100;
  return 100 - 100 / (1 + gains / losses);
}

// Turn target weights into orders. Cut symbols are sold in full;
// the rest are trimmed or topped up toward their target. Buys are
// sized from cash on hand only — sells never fund same-bar buys —
// and moves smaller than 1.2% of equity are treated as dust.
function ordersToward(
  state: any,
  targets: Map<string, number>,
  cut: Set<string>,
): OrderInput[] {
  const orders: OrderInput[] = [];
  const equity = Number(state.equity);
  const dust = equity * 0.012;
  let cash = Number(state.cash);
  for (const symbol of state.hello.symbols.map((e: any) => e.symbol)) {
    const position = state.positions.get(symbol);
    const held = position ? Number(state.value(symbol, position.qty)) : 0;
    if (cut.has(symbol)) {
      if (position && position.qty > 0n) {
        orders.push({
          side: 'sell', symbol, qty: position.qty,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        });
      }
      continue;
    }
    const delta = (targets.get(symbol) ?? 0) * equity - held;
    if (delta < -dust && position && position.qty > 0n) {
      const sellValue = Math.min(held, -delta);
      const qty = sellValue >= held * 0.97
        ? position.qty
        : (position.qty * BigInt(Math.floor(sellValue))) /
          BigInt(Math.max(1, Math.floor(held)));
      if (qty > 0n) {
        orders.push({
          side: 'sell', symbol, qty, max_slippage_bps: MAX_SLIPPAGE_BPS,
        });
      }
    } else if (delta > dust && cash > dust) {
      const spend = Math.min(delta, cash * 0.97, Number(state.weightRoom(symbol)));
      if (spend > dust) {
        orders.push({
          side: 'buy', symbol,
          notional_quote_units: BigInt(Math.floor(spend)),
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        });
        cash -= spend;
      }
    }
  }
  return orders.slice(0, state.hello.caps.max_orders_per_bar);
}

await runBars({
  onBatch(state, batch) {
    for (const bar of batch.bars) {
      remember(bar.symbol, Number(bar.h), Number(bar.l), Number(bar.c));
    }
    if (state.warmingUp) return [];
    barsSeen += 1;

    const cut = new Set<string>();
    const candidates: { symbol: string; score: number }[] = [];
    for (const { symbol } of state.hello.symbols) {
      const bars = history.get(symbol);
      if (!bars || bars.closes.length < 30) continue;
      const last = bars.closes[bars.closes.length - 1];
      const priorHigh = Math.max(...bars.highs.slice(-19, -1));
      const recentLow = Math.min(...bars.lows.slice(-12));
      const position = state.positions.get(symbol);
      const heldValue = position ? Number(state.value(symbol, position.qty)) : 0;
      const cost = position ? Number(position.cost) : 0;

      const broken = last < recentLow;
      const stopped = cost > 0 && heldValue < cost * 0.95;
      if (position && position.qty > 0n && (broken || stopped)) {
        cut.add(symbol);
        continue;
      }

      const breakout = last / priorHigh - 1;
      if (breakout > 0 && rsi(bars.closes, 14) < 76) {
        candidates.push({ symbol, score: breakout });
      } else if (
        position && position.qty > 0n &&
        last > ema(bars.closes.slice(-40), 20)
      ) {
        // Not breaking out any more, but still above trend: hold it
        // with a score that ranks below any fresh breakout.
        candidates.push({ symbol, score: -0.001 });
      }
    }

    if (barsSeen % 2 !== 1 && cut.size === 0) return [];
    candidates.sort(
      (a, b) => b.score - a.score || (a.symbol < b.symbol ? -1 : 1),
    );
    const targets = new Map<string, number>();
    [0.2, 0.12].forEach((weight, i) => {
      if (candidates[i]) targets.set(candidates[i].symbol, weight);
    });
    return ordersToward(state, targets, cut);
  },
});
