from __future__ import annotations
from .parser import VOLUME_MULTIPLE
from .schemas import Candle, Rule

def ema(values: list[float], period: int) -> list[float | None]:
    if period < 1: raise ValueError("period must be positive")
    out: list[float | None] = [None] * len(values)
    if len(values) < period: return out
    current = sum(values[:period]) / period
    out[period - 1] = current
    alpha = 2 / (period + 1)
    for i in range(period, len(values)):
        current = values[i] * alpha + current * (1 - alpha)
        out[i] = current
    return out

def rsi(values: list[float], period: int = 14) -> list[float | None]:
    out: list[float | None] = [None] * len(values)
    if len(values) <= period: return out
    changes = [values[i] - values[i-1] for i in range(1, len(values))]
    gain = sum(max(x, 0) for x in changes[:period]) / period
    loss = sum(max(-x, 0) for x in changes[:period]) / period
    out[period] = 100.0 if loss == 0 else 100 - 100 / (1 + gain / loss)
    for i in range(period + 1, len(values)):
        change = changes[i - 1]
        gain = (gain * (period - 1) + max(change, 0)) / period
        loss = (loss * (period - 1) + max(-change, 0)) / period
        out[i] = 100.0 if loss == 0 else 100 - 100 / (1 + gain / loss)
    return out

def macd(values: list[float], fast: int = 12, slow: int = 26, signal: int = 9):
    f, s = ema(values, fast), ema(values, slow)
    line = [None if a is None or b is None else a - b for a, b in zip(f, s)]
    valid = [v for v in line if v is not None]
    sig_valid = ema(valid, signal)
    sig, hist, j = [None] * len(values), [None] * len(values), 0
    for i, v in enumerate(line):
        if v is not None:
            if sig_valid[j] is not None:
                sig[i] = sig_valid[j]
                hist[i] = v - sig[i]
            j += 1
    return line, sig, hist

def compare(actual: float, op: str, required: float) -> bool:
    return {"<": actual < required, "<=": actual <= required, ">": actual > required, ">=": actual >= required, "==": actual == required}[op]

def _series_value(metric: str, period: int | None, candles: list[Candle], index: int) -> float | None:
    """Value of one metric at `index`, using nothing after it."""
    past = candles[:index + 1]
    close = [c.close for c in past]
    if metric == "close": return close[index]
    if metric == "volume": return past[index].volume
    if metric == "ema": return ema(close, period)[index] if period else None
    if metric == "sma": return sum(close[index-period+1:index+1]) / period if period and index >= period-1 else None
    if metric == "rsi": return rsi(close, period or 14)[index]
    if metric in {"macd", "macd_signal", "macd_hist"}: return macd(close)[("macd", "macd_signal", "macd_hist").index(metric)][index]
    if metric in {"highest_high", "lowest_low"}:
        if not period or index < period: return None
        window = past[index-period:index]  # the previous sessions, excluding this one
        return max(c.high for c in window) if metric == "highest_high" else min(c.low for c in window)
    return None

def evaluate(rule: Rule, candles: list[Candle], index: int) -> dict:
    if not rule.verified: return {"status": "UNVERIFIED", "matched": False, "reason": "Rule requires user verification."}
    if index < 0 or index >= len(candles): return {"status": "NO_MATCH", "matched": False, "reason": "Index is outside price data."}
    if rule.metric not in {"close", "volume", "ema", "sma", "rsi", "macd", "macd_signal", "macd_hist"}:
        return {"status": "NO_MATCH", "matched": False, "reason": "Metric requires fundamentals or trade-state context."}
    actual, required = _series_value(rule.metric, rule.period, candles, index), rule.value
    if rule.metric == "volume" and rule.value_unit == VOLUME_MULTIPLE:
        n = rule.period or 20
        average = sum(c.volume for c in candles[index-n:index]) / n if index >= n else 0
        actual = candles[index].volume / average if average > 0 else None
    if rule.compare_metric:
        required = _series_value(rule.compare_metric, rule.compare_period or rule.period, candles, index)
    if actual is None or rule.operator is None or required is None:
        return {"status": "NO_MATCH", "matched": False, "reason": "Insufficient data or incomplete rule."}
    matched = compare(actual, rule.operator, required)
    return {"status": "MATCH" if matched else "NO_MATCH", "matched": matched, "actual": actual, "required": required, "date": candles[index].date}

def backtest(candles: list[Candle], rules: list[Rule], initial: float, brokerage_bps: float, tax_bps: float, slippage_bps: float, start_index: int = 0) -> dict:
    if len(candles) < 2: raise ValueError("At least two candles are required.")
    if any(candles[i].date >= candles[i+1].date for i in range(len(candles)-1)): raise ValueError("Candles must be strictly chronological.")
    capital, equity, peak, max_dd, positions, wins, trades = initial, initial, initial, 0.0, [], 0, []
    entry_rules = [r for r in rules if r.action == "BUY"]
    filter_rules = [r for r in rules if r.action == "FILTER"]
    sell_rules = [r for r in rules if r.action == "SELL"]
    target_rules = [r for r in rules if r.action == "TARGET"]
    stop_rules = [r for r in rules if r.action == "STOP_LOSS"]
    time_rules = [r for r in rules if r.metric == "max_holding_days" and r.value]
    cost_bps = brokerage_bps + tax_bps + slippage_bps
    for i in range(max(1, start_index), len(candles)-1):
        # Signal uses close at i and executes no earlier than next open (i+1).
        buy = bool(entry_rules) and all(evaluate(r, candles, i)["matched"] for r in entry_rules + filter_rules)
        sell = bool(sell_rules) and any(evaluate(r, candles, i)["matched"] for r in sell_rules)
        if not positions and buy:
            fill = candles[i+1].open * (1 + cost_bps / 10000)
            units = capital / fill
            positions.append((i+1, fill, units))
            capital = 0.0
        elif positions and (sell or any((candles[i].close - positions[0][1]) / positions[0][1] >= (r.value or 0) / 100 for r in target_rules) or any((candles[i].close - positions[0][1]) / positions[0][1] <= -(r.value or 0) / 100 for r in stop_rules) or any(i - positions[0][0] + 1 >= int(r.value or 0) for r in time_rules)):
            entered, fill, units = positions.pop()
            exit_fill = candles[i+1].open * (1 - cost_bps / 10000)
            proceeds = units * exit_fill
            pnl = proceeds - units * fill
            capital = proceeds
            wins += pnl > 0
            trades.append({"entry_date": candles[entered].date, "exit_date": candles[i+1].date, "entry": fill, "exit": exit_fill, "pnl": pnl})
        equity = capital if not positions else positions[0][2] * candles[i+1].close
        peak = max(peak, equity)
        max_dd = max(max_dd, (peak - equity) / peak if peak else 0)
    if positions:
        entered, fill, units = positions.pop()
        exit_fill = candles[-1].close * (1 - cost_bps / 10000)
        proceeds = units * exit_fill
        pnl = proceeds - units * fill
        capital = proceeds
        wins += pnl > 0
        trades.append({"entry_date": candles[entered].date, "exit_date": candles[-1].date, "entry": fill, "exit": exit_fill, "pnl": pnl})
    return {"trades": trades, "win_rate_pct": 100 * wins / len(trades) if trades else 0, "total_return_pct": 100 * (capital / initial - 1), "max_drawdown_pct": 100 * max_dd, "cost_bps_per_side": cost_bps}
