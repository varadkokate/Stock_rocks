import pytest
from catalyst_core.engine import ema, rsi, macd, backtest
from catalyst_core.schemas import Candle, Rule

def test_ema_seed_and_recursion():
    got = ema([1, 2, 3, 4], 3)
    assert got[:2] == [None, None]
    assert got[2] == pytest.approx(2)
    assert got[3] == pytest.approx(3)

def test_rsi_constant_series_is_100_after_warmup():
    got = rsi([10.0] * 16, 14)
    assert got[13] is None
    assert got[14] == 100

def test_macd_output_lengths():
    result = macd([float(i) for i in range(40)])
    assert all(len(series) == 40 for series in result)

def test_unverified_rules_never_execute():
    candles = [Candle(date=f"2024-01-0{i}", open=10, high=11, low=9, close=10, volume=20) for i in range(1, 4)]
    rule = Rule(action="BUY", metric="close", operator=">", value=5, original_text="close > 5", confidence=.9)
    result = backtest(candles, [rule], 1000, 0, 0, 0)
    assert result["trades"] == []

def test_next_open_fill_prevents_same_bar_lookahead():
    candles = [Candle(date=f"2024-01-0{i}", open=10+i, high=20+i, low=9+i, close=11+i, volume=20) for i in range(1, 5)]
    rule = Rule(action="BUY", metric="close", operator=">", value=0, original_text="close > 0", confidence=.9, verified=True)
    result = backtest(candles, [rule], 1000, 0, 0, 0)
    assert result["trades"][0]["entry"] == candles[2].open

def test_target_exit_uses_next_open_and_cost_assumptions():
    candles = [
        Candle(date="2024-01-01", open=10, high=11, low=9, close=10, volume=20),
        Candle(date="2024-01-02", open=11, high=12, low=10, close=11, volume=20),
        Candle(date="2024-01-03", open=12, high=14, low=11, close=13, volume=20),
        Candle(date="2024-01-04", open=14, high=15, low=13, close=14, volume=20),
    ]
    buy = Rule(action="BUY", metric="close", operator=">", value=0, original_text="close > 0", confidence=.9, verified=True)
    target = Rule(action="TARGET", metric="target_pct", operator=">=", value=5, original_text="target 5%", confidence=.9, verified=True)
    result = backtest(candles, [buy, target], 1000, 10, 5, 5)
    assert result["trades"][0]["entry_date"] == "2024-01-03"
    assert result["trades"][0]["exit_date"] == "2024-01-04"
    assert result["cost_bps_per_side"] == 20
