from __future__ import annotations
from typing import Literal
from pydantic import BaseModel, Field, model_validator

Metric = Literal["close", "volume", "rsi", "ema", "sma", "macd", "pe_ratio", "pb_ratio", "roe", "debt_to_equity", "revenue_growth", "dividend_yield", "target_pct", "stop_loss_pct", "max_holding_days"]
Operator = Literal["<", "<=", ">", ">=", "=="]

class Rule(BaseModel):
    action: Literal["BUY", "SELL", "FILTER", "TARGET", "STOP_LOSS", "HOLD"]
    metric: Metric
    operator: Operator | None = None
    value: float | None = None
    value_unit: str | None = None
    period: int | None = Field(default=None, ge=1, le=1000)
    compare_metric: Literal["close", "volume", "rsi", "ema", "sma", "macd"] | None = None
    compare_period: int | None = Field(default=None, ge=1, le=1000)
    original_text: str = Field(min_length=1, max_length=1500)
    source_page: int | None = Field(default=None, ge=1)
    confidence: float = Field(ge=0, le=1)
    ambiguous: bool = False
    ambiguity_note: str | None = None
    verified: bool = False

    @model_validator(mode="after")
    def mark_incomplete(self):
        if self.metric not in {"target_pct", "stop_loss_pct", "max_holding_days"} and (self.operator is None or (self.value is None and self.compare_metric is None)):
            self.ambiguous = True
            self.ambiguity_note = self.ambiguity_note or "A comparison operator or threshold is missing."
        return self

class RuleSet(BaseModel):
    rules: list[Rule]
    warnings: list[str] = []
    model: str
    page_count: int = Field(default=0, ge=0)

class Candle(BaseModel):
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: float = 0

class BacktestRequest(BaseModel):
    candles: list[Candle]
    rules: list[Rule]
    initial_capital: float = Field(default=100000, gt=0)
    brokerage_bps: float = Field(default=10, ge=0)
    tax_bps: float = Field(default=0, ge=0)
    slippage_bps: float = Field(default=5, ge=0)
    start_index: int = Field(default=0, ge=0)

class SignalRequest(BaseModel):
    candles: list[Candle]
    rules: list[Rule]
    index: int = Field(ge=0)
