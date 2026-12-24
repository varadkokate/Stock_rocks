from __future__ import annotations
import json, os, re
from functools import lru_cache
from .schemas import Rule, RuleSet

MODEL_ID = os.getenv("CATALYST_MODEL", "Qwen/Qwen2.5-1.5B-Instruct")
HYBRID_ID = f"rule-pattern-parser + {MODEL_ID} fallback"
SYSTEM = """Extract explicit trading rules only. Never invent or combine document rules. Return only JSON: {\"rules\":[...],\"warnings\":[],\"model\":\"...\"}. Every rule must contain action (BUY, SELL, FILTER, TARGET, STOP_LOSS, HOLD), metric (close, volume, rsi, ema, sma, macd, pe_ratio, pb_ratio, roe, debt_to_equity, revenue_growth, dividend_yield, target_pct, stop_loss_pct, max_holding_days), operator (<, <=, >, >=, ==) or null, value number or null, value_unit or null, period integer or null, compare_metric or null, compare_period or null, original_text copied exactly from input, source_page integer or null, confidence 0..1, ambiguous boolean, ambiguity_note or null, verified false. Incomplete or unclear conditions must be marked ambiguous. Example: input 'Buy when the 14-day RSI is below 30.' -> {\"action\":\"BUY\",\"metric\":\"rsi\",\"operator\":\"<\",\"value\":30,\"period\":14,\"original_text\":\"Buy when the 14-day RSI is below 30.\",\"source_page\":1,\"confidence\":0.8,\"ambiguous\":false,\"ambiguity_note\":null,\"verified\":false}."""

@lru_cache(maxsize=1)
def _model():
    from transformers import AutoModelForCausalLM, AutoTokenizer
    tokenizer = AutoTokenizer.from_pretrained(MODEL_ID)
    model = AutoModelForCausalLM.from_pretrained(MODEL_ID).to("cpu")
    model.eval()
    return tokenizer, model

def _operator(sentence: str) -> str | None:
    s = sentence.lower()
    if re.search(r"\b(?:at or above|at least|greater than or equal to)\b", s): return ">="
    if re.search(r"\b(?:at or below|at most|less than or equal to)\b", s): return "<="
    if re.search(r"\b(?:greater than|above|higher than|exceeds|over)\b", s): return ">"
    if re.search(r"\b(?:less than|below|lower than|under)\b", s): return "<"
    return None

def _action(sentence: str) -> str:
    s = sentence.lower().lstrip()
    if s.startswith(("enter", "buy")): return "BUY"
    if s.startswith(("exit", "sell", "close")): return "SELL"
    return "FILTER"

def _simple_rules(text: str) -> list[Rule]:
    """Parse clear, common rule forms directly; anything underspecified stays ambiguous for review."""
    pages = re.finditer(r"\[Page\s+(\d+)\]\s*(.*?)(?=\[Page\s+\d+\]|\Z)", text, re.S)
    found: list[Rule] = []
    seen: set[str] = set()
    for page in pages:
        page_no, body = int(page.group(1)), re.sub(r"\s+", " ", page.group(2)).strip()
        for raw in re.split(r"(?<=[.!?])\s+", body):
            start = re.search(r"\b(?:enter|buy|sell|exit|close|on the signal day|the signal.day|if neither|if no other|if no rule)\b", raw, re.I)
            if not start: continue
            quote = raw[start.start():].strip()
            heading = re.match(r"^(?:ENTRY|FILTER|STOP\s+LOSS|PROFIT\s+TARGET|TIME\s+EXIT|SIGNAL\s+EXIT|EXIT)\s*\d*\s+", quote)
            if heading:
                quote = quote[heading.end():].strip()
            key = quote.lower()
            if key in seen: continue
            seen.add(key)
            s = quote.lower()
            action = _action(quote)
            confidence = 0.82
            fields: dict = {"action": action, "original_text": quote, "source_page": page_no, "confidence": confidence, "verified": False}

            percent = re.search(r"(\d+(?:\.\d+)?)\s*(?:percent|%)", s)
            if percent and ("stop" in s or re.search(r"\b(?:below|under|loss)\b", s)):
                fields.update(action="STOP_LOSS", metric="stop_loss_pct", operator=">=", value=float(percent.group(1)), value_unit="percent")
            elif percent and ("target" in s or "profit" in s or re.search(r"\b(?:above|higher)\b", s)):
                fields.update(action="TARGET", metric="target_pct", operator=">=", value=float(percent.group(1)), value_unit="percent")
            elif (holding := re.search(r"\b(\d+)(?:st|nd|rd|th)?\s+(?:trading\s+)?(?:sessions?|days?)\b", s)) and ("position" in s or "holding" in s or "after entry" in s):
                fields.update(action="SELL", metric="max_holding_days", operator=">=", value=float(holding.group(1)), value_unit="sessions")
            elif "volume" in s and (mult := re.search(r"\b(?:greater than|above|more than|over)\s+(\d+(?:\.\d+)?)\s*(?:times|x)\b", s)):
                period = re.search(r"\bprevious\s+(\d+)(?:[- ]?days?|(?:\s+completed)?\s+(?:trading\s+)?sessions?)\b", s)
                fields.update(action="FILTER", metric="volume", operator=">", value=float(mult.group(1)), value_unit="average-volume multiple", period=int(period.group(1)) if period else None)
            elif "rsi" in s:
                threshold = re.search(r"\b(?:below|under|less than|above|over|greater than|at least|at or above)\s+(\d+(?:\.\d+)?)\b", s)
                op = _operator(s)
                period_match = re.search(r"\b(\d+)[- ]?day\s+RSI\b|\bRSI\s*\(\s*(\d+)\s*\)", s)
                period = int(next((x for x in period_match.groups() if x), "14")) if period_match else 14
                if threshold and op:
                    fields.update(metric="rsi", period=period, operator=op, value=float(threshold.group(1)))
                    if "bollinger" in s or "band" in s:
                        fields.update(ambiguous=True, ambiguity_note="This sentence includes a Bollinger Band condition that is not represented by the RSI rule.", confidence=0.6)
                else:
                    fields.update(metric="rsi", period=period, operator=op, value=None, ambiguous=True, ambiguity_note="The RSI threshold is incomplete.", confidence=0.4)
            elif "moving average" in s:
                op = _operator(s)
                period_match = re.search(r"\b(\d+)[- ]?day\s+(simple\s+|exponential\s+)?moving average\b", s)
                period = int(period_match.group(1)) if period_match else None
                kind = "ema" if period_match and period_match.group(2) and "exponential" in period_match.group(2) else "sma"
                fields.update(action=action, metric="close", operator=op, value=None, period=period, compare_metric=kind, compare_period=period,
                              ambiguous=op is None or period is None,
                              ambiguity_note="Moving-average comparison needs review." if op is None or period is None else None)
            elif "highest high" in s:
                op = _operator(s)
                period_match = re.search(r"\b(?:previous|prior)\s+(\d+)[- ]?(?:completed\s+)?(?:trading\s+)?sessions?\b", s)
                fields.update(action=action, metric="close", operator=op, value=None, period=int(period_match.group(1)) if period_match else None,
                              ambiguous=True, ambiguity_note="Rolling highest-high comparison is not supported by the current rule engine; review before confirming.", confidence=0.55)
            else:
                continue
            try:
                found.append(Rule.model_validate(fields))
            except Exception:
                continue
    return found

def extract_rules(text: str) -> RuleSet:
    simple = _simple_rules(text)
    if simple:
        return RuleSet(rules=simple, warnings=["Explicit supported patterns were parsed locally; review ambiguous or compound conditions before confirming."], model=HYBRID_ID)
    tokenizer, model = _model()
    prompt = tokenizer.apply_chat_template([
        {"role": "system", "content": SYSTEM},
        {"role": "user", "content": text[:90000]},
    ], tokenize=False, add_generation_prompt=True)
    inputs = tokenizer(prompt, return_tensors="pt", truncation=True, max_length=8192)
    output = model.generate(**inputs, max_new_tokens=800, do_sample=False)
    generated = tokenizer.decode(output[0][inputs["input_ids"].shape[1]:], skip_special_tokens=True).strip()
    decoder = json.JSONDecoder()
    data = None
    for start in (m.start() for m in re.finditer(r"\{", generated)):
        try:
            data, _ = decoder.raw_decode(generated[start:])
            if isinstance(data, dict) and isinstance(data.get("rules"), list): break
            data = None
        except json.JSONDecodeError:
            continue
    if data is None:
        return RuleSet(rules=[], warnings=["No supported rule patterns were found and the pretrained model did not return valid rule JSON; no candidates were saved."], model=MODEL_ID)
    warnings = list(data.get("warnings", []))
    valid = []
    for candidate in data.get("rules", []):
        try:
            valid.append(Rule.model_validate({**candidate, "verified": False}))
        except Exception as exc:
            warnings.append(f"A model candidate failed validation and was discarded: {str(exc).splitlines()[0]}")
    result = RuleSet(rules=valid, warnings=warnings, model=MODEL_ID)
    for rule in result.rules:
        if rule.original_text not in text:
            rule.ambiguous = True
            rule.ambiguity_note = "Source quote was not found verbatim in the PDF text."
    return result
