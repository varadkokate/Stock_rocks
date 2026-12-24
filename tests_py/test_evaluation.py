from catalyst_core.evaluate import score
from pathlib import Path
import json
from catalyst_core.extractor import extract_rules
from catalyst_core.pdfs import extract_pdf

def test_exact_prediction_metrics_are_perfect():
    rule = {"action": "BUY", "metric": "rsi", "operator": "<", "value": 30, "period": 14, "original_text": "Buy if RSI(14) is below 30."}
    result = score([rule], [rule])
    assert (result["precision"], result["recall"], result["f1"]) == (1, 1, 1)

def test_incorrect_and_missing_rules_are_counted():
    expected = [{"action": "BUY", "metric": "rsi", "operator": "<", "value": 30, "period": 14, "original_text": "Buy if RSI(14) is below 30."}]
    predicted = [{**expected[0], "value": 40}]
    result = score(expected, predicted)
    assert result["tp"] == 0 and result["fp"] == 1 and result["fn"] == 1
    assert result["precision"] == result["recall"] == result["f1"] == 0

def test_local_parser_matches_manual_demo_pdf_rules_without_loading_llm():
    data = Path(__file__).resolve().parents[1] / "catalyst_core" / "data"
    rows = [json.loads(line) for line in (data / "manual_eval.jsonl").read_text(encoding="utf-8").splitlines()]
    totals = {"tp": 0, "fp": 0, "fn": 0}
    for row in rows:
        text, _ = extract_pdf((data / row["pdf"]).read_bytes(), ocr=False)
        result = score(row["expected"], [rule.model_dump() for rule in extract_rules(text).rules])
        for key in totals: totals[key] += result[key]
    assert totals == {"tp": 12, "fp": 0, "fn": 0}
