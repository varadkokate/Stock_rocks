from __future__ import annotations
import json, re
from pathlib import Path
from collections import Counter
from .extractor import extract_rules, PARSER_ID
from .pdfs import extract_pdf

DATA = Path(__file__).resolve().parent / "data" / "manual_eval.jsonl"
FIELDS = ("action", "metric", "operator", "value", "period", "compare_metric", "compare_period", "ambiguous")

def norm(s: str) -> str:
    return re.sub(r"\W+", " ", s.lower()).strip()

def score(expected: list[dict], predicted: list[dict]) -> dict:
    unmatched = list(predicted)
    tp = 0
    for gold in expected:
        match = next((i for i, pred in enumerate(unmatched) if norm(str(gold["original_text"])) == norm(str(pred.get("original_text", ""))) and all(gold.get(k) == pred.get(k) for k in FIELDS)), None)
        if match is not None:
            tp += 1
            unmatched.pop(match)
    fp, fn = len(unmatched), len(expected) - tp
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {"tp": tp, "fp": fp, "fn": fn, "precision": precision, "recall": recall, "f1": f1}

def main() -> None:
    totals = Counter()
    per_doc = []
    for line in DATA.read_text(encoding="utf-8").splitlines():
        row = json.loads(line)
        raw = (DATA.parent / row["pdf"]).read_bytes()
        text, _ = extract_pdf(raw)
        got = extract_rules(text)
        result = score(row["expected"], [r.model_dump() for r in got.rules])
        per_doc.append({"pdf": row["pdf"], **result})
        for key in ("tp", "fp", "fn"):
            totals[key] += result[key]
    precision = totals["tp"] / (totals["tp"] + totals["fp"]) if totals["tp"] + totals["fp"] else 0
    recall = totals["tp"] / (totals["tp"] + totals["fn"]) if totals["tp"] + totals["fn"] else 0
    report = {"extractor": PARSER_ID, "dataset": "manual demo PDF smoke set (2 documents; smoke coverage only)", "documents": per_doc,
              "micro": {"tp": totals["tp"], "fp": totals["fp"], "fn": totals["fn"], "precision": precision, "recall": recall,
                        "f1": 2 * precision * recall / (precision + recall) if precision + recall else 0}}
    output = DATA.parent / "evaluation-report.json"
    output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))

if __name__ == "__main__": main()
