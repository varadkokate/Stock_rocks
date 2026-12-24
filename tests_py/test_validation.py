import pytest
from catalyst_core.schemas import Rule

def test_rule_is_unverified_by_default():
    rule = Rule(action="BUY", metric="rsi", operator="<", value=30, period=14, original_text="Buy if RSI < 30", confidence=.9)
    assert rule.verified is False

def test_incomplete_condition_is_ambiguous():
    rule = Rule(action="BUY", metric="rsi", original_text="Buy when RSI is low", confidence=.6)
    assert rule.ambiguous is True

def test_confidence_bounds():
    with pytest.raises(ValueError):
        Rule(action="BUY", metric="rsi", original_text="RSI", confidence=1.2)
