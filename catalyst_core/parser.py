"""Deterministic reader for trading-rule sentences.

Design rule: never guess. Each condition is read on its own and tied to its own operator and number. Anything that
cannot be represented exactly is returned as an "unsupported" or ambiguous candidate, so the user sees it and has to
deal with it before the strategy can be confirmed. No rule-like sentence is dropped silently.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from .schemas import Rule

VOLUME_MULTIPLE = "average-volume multiple"
MAX_RULES = 60
MAX_QUOTE = 1500

# ---------------------------------------------------------------- sentences

_PAGE = re.compile(r"\[Page\s+(\d+)\]\s*(.*?)(?=\[Page\s+\d+\]|\Z)", re.S)
_HEADING = re.compile(
    r"^(?:(?:ENTRY|EXIT|FILTER|STOP[\s-]+LOSS|PROFIT\s+TARGET|TARGET|TIME\s+EXIT|SIGNAL\s+EXIT|BUY\s+RULES?|SELL\s+RULES?|ENTRY\s+RULES?|EXIT\s+RULES?|RULES?)"
    r"\s*\d*\s*[:.)\-–]?\s+)(?=\S)")
_BULLET = re.compile(r"^(?:[•●▪◦‣*–—-]\s*|\(?\d{1,2}[.)]\s+|\(?[a-z][.)]\s+)")
_STARTS_NEW = re.compile(
    r"^(?:[•●▪◦‣*–—-]\s*\S|\(?\d{1,2}[.)]\s+\S|\(?[a-z][.)]\s+\S|(?:ENTRY|EXIT|FILTER|STOP|PROFIT|TARGET|TIME|SIGNAL|BUY|SELL|RULE|EXECUTION|BAND)\b"
    r"|(?:Buy|Sell|Enter|Entry|Exit|Filters?|Stop|Target|Take|Book|Hold|Close|Do not|Don't|Don’t|Never|Avoid|Short|Go long|Go short|Use a|Trail)\b)")
_CAPS_LINE = re.compile(r"^[^a-z]{3,60}$")


_SECTION = re.compile(r"^(?:rules? for )?(entry|entries|buy(?:ing)?|exit|exits|sell(?:ing)?|filters?|stop[- ]?loss|(?:profit )?targets?|(?:time|signal) exit)(?: (?:rules?|conditions?|criteria|signals?|setup))?\s*\d*\s*(:|[-–]\s|$)", re.I)
_SECTION_ACTION = {"e": "BUY", "b": "BUY", "f": "FILTER", "s": "SELL"}


def _section(s: str) -> tuple[str | None, bool]:
    """Returns (what this heading introduces, whether the text is only a heading)."""
    m = _SECTION.match(s)
    if not m:
        return None, False
    w = m.group(1).lower()
    kind = "STOP" if w.startswith("stop") else "TARGET" if "target" in w else "SELL" if w.startswith("ex") or "exit" in w or w.startswith("sell") else _SECTION_ACTION[w[0]]
    return kind, m.end() == len(s)


def sentences(text: str):
    """Yields (page number, sentence, section). Line breaks only split a sentence where a new bullet, heading or rule starts."""
    for page in _PAGE.finditer(text):
        chunks: list[str] = []
        for line in page.group(2).splitlines():
            line = line.strip()
            if not line:
                chunks.append("\n")
                continue
            if _STARTS_NEW.match(line) or _CAPS_LINE.match(line) or (chunks and _CAPS_LINE.match(chunks[-1])):
                chunks.append("\n")
            chunks.append(line)
        section: str | None = None
        for block in " ".join(chunks).split("\n"):
            block = _BULLET.sub("", re.sub(r"\s+", " ", block).strip())
            for raw in re.split(r"(?<=[.!?;])(?<!Rs\.)(?<!rs\.)(?<!No\.)(?<!vs\.)\s+(?=[A-Z0-9•(])", block):
                s = _BULLET.sub("", raw.strip())
                s = _HEADING.sub("", s).strip()
                if not s:
                    continue
                kind, only_heading = _section(s)
                if only_heading:
                    section = kind
                    continue
                if _CAPS_LINE.match(s) and not re.search(r"\d\s*%|[<>]", s):
                    section = None
                    continue
                yield int(page.group(1)), s, kind or section


# ---------------------------------------------------------------- vocabulary

_BUY = r"(?:buy|enter|go long|take (?:a )?long(?: position)?|open (?:a )?(?:long )?position|initiate (?:a )?long)"
_SELL = r"(?:sell|exit|close (?:the |a |any )?(?:open )?(?:long )?(?:position|trade)|book (?:the )?(?:profits?|loss(?:es)?)|take profits?|square off)"
_DIRECTIVE = re.compile(rf"\b(?:{_BUY}|{_SELL}|hold|short|trail|stop[- ]?loss|stop|target|must|should|only if|only when|needs? to|required?|avoid|never)\b")
_CONDITION = re.compile(r"\b(?:if|when|whenever|once|unless|above|below|under|over|greater|less|more|higher|lower|least|most|exceeds?|cross(?:es)?|between|equals?|within|after|until|at)\b|[<>=≥≤%]|\d")
_NEGATED_BUY = re.compile(rf"\b(?:do not|don['’]?t|never|avoid|no|not|refrain from|skip)\s+(?:\w+\s+){{0,2}}?(?:{_BUY}|buying|entering|entry|entries|new positions?|trades?)\b")
_NEGATION = re.compile(r"\b(?:do not|don['’]?t|never|avoid|refrain|unless|except|cannot|can['’]?t|without)\b")
_SHORT = re.compile(r"\b(?:go short|sell short|short[- ]sell|short (?:the|when|if|a|position|at|below)|enter (?:a )?short|buy (?:a )?put)\b")
_TIMEFRAME = re.compile(r"\b(?:weekly|monthly|hourly|intraday|\d+[- ]?(?:minutes?|mins?|hours?|hrs?|weeks?|months?))\b")
_UNKNOWN = re.compile(
    r"\b(?:bollinger|bands?|vwap|atr|average true range|adx|stochastics?|supertrend|ichimoku|fibonacci|pivots?|support|resistance|break ?outs?|break ?downs?|"
    r"highest|lowest|(?:52|all)[- ](?:week|time)|swing|gaps?|candles?|candlesticks?|engulfing|hammer|doji|divergence|trend(?:line|ing|s)?|momentum|sentiment|news|"
    r"earnings|eps|market cap(?:itali[sz]ation)?|promoters?|delivery|open interest|options?|beta|volatility|vix|nifty|sensex|index|sector|cci|obv|mfi|roc|williams|keltner|donchian|parabolic|sar|"
    r"previous (?:day|high|low|close)|yesterday|opening|open|high|low|intraday|consecutive|rising|falling|increasing|decreasing|sloping)\b")

# operator phrases -> symbols (longest / most specific first)
_OPS: list[tuple[str, str]] = [
    (r"(?:is |are |be )?(?:greater than or equal to|equal to or greater than|at or above|at least|no less than|not less than|not below|not lower than|not under|a minimum of|minimum of|>=|≥)", " ⟦>=⟧ "),
    (r"(?:is |are |be )?(?:less than or equal to|equal to or less than|at or below|at most|no more than|not more than|not above|not higher than|not over|not greater than|a maximum of|maximum of|<=|≤)", " ⟦<=⟧ "),
    (r"cross(?:es|ed|ing)?\s+(?:back\s+)?(?:above|over)|crossover above", " ⟦x>⟧ "),
    (r"cross(?:es|ed|ing)?\s+(?:back\s+)?(?:below|under)", " ⟦x<⟧ "),
    (r"(?:is |are |be )?(?:greater than|more than|higher than|larger than|above|over|exceeds?|exceeding|>)", " ⟦>⟧ "),
    (r"(?:is |are |be )?(?:less than|lower than|smaller than|fewer than|below|under|<)", " ⟦<⟧ "),
    (r"(?:is |are |be )?(?:equal to|equals|exactly|==|=)", " ⟦==⟧ "),
]
_OPS_C = [(re.compile(rf"(?<![\w<>=]){p}(?![\w=])" if p[0] != "c" else rf"\b(?:{p})\b"), sym) for p, sym in _OPS]
_OP_TOKEN = re.compile(r"⟦(x?[<>]=?|==)⟧")
_INVERT = {"<": ">=", "<=": ">", ">": "<=", ">=": "<"}

_NUM = r"(\d+(?:,\d{2,3})*(?:\.\d+)?)"


def _num(s: str) -> float:
    return float(s.replace(",", ""))


def _symbols(s: str) -> str:
    s = s.lower().replace("’", "'")
    s = re.sub(r"\b(?:should|must|can|is|are|does|do) not (?:be|go|rise|fall|move)\b", "is not", s)
    s = re.sub(rf"\b(?:is |be |stays? |remains? )?between\s+{_NUM}\s*%?\s+(?:and|to)\s+{_NUM}", r" ⟦GE⟧ \1 ⟦&⟧ ⟦LE⟧ \2", s)
    for rx, sym in _OPS_C:
        s = rx.sub(sym, s)
    s = s.replace("⟦GE⟧", "⟦>=⟧").replace("⟦LE⟧", "⟦<=⟧")
    return re.sub(r"\s+", " ", s).strip()


@dataclass
class Operand:
    metric: str
    period: int | None = None
    pos: int = 0
    end: int = 0
    note: str | None = None


_MA_DAYS = re.compile(r"\b(\d+)[- ]?(day|days|period|d|session|bar|week|month|hour|minute|min)?s?[- ]*(simple|exponential|weighted|hull)?\s*(moving average|sma|ema|dma|wma|ma)\b")
_RANGE = re.compile(r"\b(highest|lowest) (?:highs?|lows?)?\s*(?:of|over|in|for)?\s*(?:the )?(?:(?:previous|prior|last|past) (\d+)(?: completed)?(?: trading)? (?:sessions?|days?|bars?)|(\d+)[- ](?:day|session)s?)\b")
_MA_PAREN = re.compile(r"\b(sma|ema|dma|simple moving average|exponential moving average|moving average)\s*\(\s*(\d+)\s*\)")
_MA_BARE = re.compile(r"\b(?:(simple|exponential|weighted)\s+)?(moving average|sma|ema|dma)\b")
_RSI_DAYS = re.compile(r"\b(\d+)[- ]?(day|period|d|week|month|hour|minute)?s?[- ]+(?:rsi|relative strength index)\b")
_RSI = re.compile(r"\b(?:rsi|relative strength index)\b(?:\s*\(\s*(\d+)(?:[- ]day)?\s*\))?")
_FUND = [
    ("pe_ratio", r"\bp\s*/\s*e(?: ratio)?\b|\bpe ratio\b|\bprice[- ]to[- ]earnings(?: ratio)?\b|\bprice[- ]earnings ratio\b"),
    ("pb_ratio", r"\bp\s*/\s*b(?: ratio)?\b|\bpb ratio\b|\bprice[- ]to[- ]book(?: value)?(?: ratio)?\b"),
    ("debt_to_equity", r"\bdebt[- ]to[- ]equity(?: ratio)?\b|\bdebt\s*/\s*equity(?: ratio)?\b|\bd\s*/\s*e(?: ratio)?\b"),
    ("roe", r"\breturn on equity\b|\broe\b"),
    ("revenue_growth", r"\b(?:revenue|sales) growth\b"),
    ("dividend_yield", r"\bdividend yield\b"),
]


def _operands(s: str) -> list[Operand]:
    """Finds every metric named in a clause, left to right, without overlaps."""
    found: list[Operand] = []

    def add(m: re.Match, metric: str, period=None, note=None):
        if not any(m.start() < o.end and o.pos < m.end() for o in found):
            found.append(Operand(metric, period, m.start(), m.end(), note))

    for m in _RANGE.finditer(s): add(m, "highest_high" if m.group(1) == "highest" else "lowest_low", int(m.group(2) or m.group(3)))
    for metric, rx in _FUND:
        for m in re.finditer(rx, s): add(m, metric)
    for m in _MA_DAYS.finditer(s):
        unit, kind, word = m.group(2), m.group(3) or "", m.group(4)
        note = "Only daily bars are supported." if unit and unit[0] in "wmh" else "This moving-average type is not supported." if kind in ("weighted", "hull") or word == "wma" else None
        add(m, "ema" if kind == "exponential" or word == "ema" else "sma", int(m.group(1)), note)
    for m in _MA_PAREN.finditer(s): add(m, "ema" if m.group(1).startswith("e") else "sma", int(m.group(2)))
    for m in _RSI_DAYS.finditer(s): add(m, "rsi", int(m.group(1)), "Only daily bars are supported." if m.group(2) and m.group(2)[0] in "wmh" else None)
    for m in _RSI.finditer(s): add(m, "rsi", int(m.group(1)) if m.group(1) else 14)
    for m in re.finditer(r"\bmacd histogram\b|\bhistogram\b", s): add(m, "macd_hist")
    for m in re.finditer(r"\b(?:macd )?signal line\b|\bmacd signal\b", s): add(m, "macd_signal")
    for m in re.finditer(r"\bmacd(?: line)?\b", s): add(m, "macd")
    for m in _MA_BARE.finditer(s): add(m, "ema" if (m.group(1) == "exponential" or m.group(2) == "ema") else "sma", None)
    for m in re.finditer(r"\b(?:trading )?volumes?\b", s): add(m, "volume")
    for m in re.finditer(r"\bclosing price\b|\bclose[sd]?\b(?! the| any| a )|\b(?:stock |share |market )?price\b|\bstock\b(?= ⟦)|\bit\b(?= ⟦)", s): add(m, "close")
    return sorted(found, key=lambda o: o.pos)


@dataclass
class Condition:
    metric: str
    operator: str
    value: float | None = None
    period: int | None = None
    unit: str | None = None
    compare_metric: str | None = None
    compare_period: int | None = None
    note: str | None = None
    confidence: float = 0.85


_AVG_VOL = re.compile(r"\b(?:average|avg|mean)\b(?: (?:daily|trading|traded))*(?: volumes?)?|\bvolume (?:average|sma|moving average)\b|\bvolume ma\b")
_VOL_PERIOD = re.compile(r"\b(?:previous|prior|last|past)\s+(\d+)\b|\b(\d+)[- ]?(?:day|session|period|d)s?\b")
_PCT_AFTER = re.compile(rf"^\s*{_NUM}\s*(%|percent|per cent)?")


def _volume_multiple(op: str, right: str) -> Condition | None:
    if not _AVG_VOL.search(right):
        return None
    mult = re.search(rf"{_NUM}\s*(?:times|x|×)", right)
    pct = re.search(rf"{_NUM}\s*(?:%|percent)", right)
    period = _VOL_PERIOD.search(right)
    n = int(next(g for g in period.groups() if g)) if period else None
    if pct:
        return None
    value = _num(mult.group(1)) if mult else 2.0 if re.search(r"\b(?:twice|double)\b", right) else 1.0
    return Condition("volume", op, value, n or 20, VOLUME_MULTIPLE, note=None if n else "The document does not say how many days the average volume covers; 20 is assumed.")


def _clause(s: str, inherited: Operand | None) -> tuple[Condition | None, Operand | None, str | None]:
    """Reads one 'left operator right' clause. Returns (condition, subject, reason it is unsupported)."""
    ops = list(_OP_TOKEN.finditer(s))
    if len(ops) != 1:
        return None, None, "No clear comparison was found." if not ops else "This part contains more than one comparison."
    op = ops[0].group(1)
    left = s[:ops[0].start()]
    right = re.sub(r"^\s*(?:(?:rs\.?|inr|₹|\$|the|a|an|level|value|of|its)\s*)*", "", s[ops[0].end():])
    if _TIMEFRAME.search(s):
        return None, None, "Only daily bars are supported."
    lefts, rights = _operands(left), _operands(right)
    leftover = left
    for o in reversed(lefts): leftover = leftover[:o.pos] + " " + leftover[o.end:]
    if re.search(r"\d|%|\bpercent\b|\b(?:half|twice|double)\b", leftover):
        return None, (lefts[-1] if lefts else inherited), "Percentage or point distances are not supported in entry or exit conditions."
    subject = lefts[-1] if lefts else inherited
    outside = right
    for o in reversed(rights): outside = outside[:o.pos] + " " + outside[o.end:]
    unknown = _UNKNOWN.search(left[lefts[-1].end:] if lefts else left) or _UNKNOWN.search(outside) or (_UNKNOWN.search(left) if not lefts else None)
    if unknown:
        return None, subject, f"“{unknown.group(0).strip()}” is not supported yet."
    if subject is None:
        return None, None, "The quantity being compared was not recognised."
    if subject.note:
        return None, subject, subject.note
    crossed = op.startswith("x")
    op = op.lstrip("x")
    cross_note = "The document describes the moment of a crossover. Quantora can only check whether one value is currently above or below the other, on every day." if crossed else None

    if subject.metric == "volume":
        cond = _volume_multiple(op, right)
        if cond:
            cond.note = " ".join(x for x in (cond.note, cross_note) if x) or None
            return cond, subject, None

    number = _PCT_AFTER.match(right)
    target = rights[0] if rights else None
    if number and (target is None or number.end() <= target.pos):
        rest = right[number.end():]
        if target is not None or re.search(r"\b(?:times|x)\b", rest):
            return None, subject, "Offsets and multiples of an indicator are not supported."
        value = _num(number.group(1))
        scale = re.match(r"\s*(lakhs?|lacs?|crores?|millions?|thousand|k|mn|m|cr)\b", rest)
        if scale:
            if subject.metric != "volume":
                return None, subject, "The unit of this number was not recognised."
            value *= {"l": 1e5, "c": 1e7, "m": 1e6, "t": 1e3, "k": 1e3}[scale.group(1)[0]]
        if number.group(2) and subject.metric in {"close", "volume", "sma", "ema", "macd", "macd_signal", "macd_hist"}:
            return None, subject, "Percentage moves are not supported in entry or exit conditions."
        if subject.metric in {"sma", "ema"} and subject.period is None:
            return Condition(subject.metric, op, value, None, note="The moving-average period is missing.", confidence=0.4), subject, None
        if re.search(r"\d", rest):
            return None, subject, "This condition contains a second number that was not understood."
        return Condition(subject.metric, op, value, subject.period, note=cross_note), subject, None
    if target is not None:
        if target.note:
            return None, subject, target.note
        if re.search(rf"{_NUM}\s*(?:%|percent)", right):
            return None, subject, "Percentage distances from an indicator are not supported."
        if re.search(r"\d", right[:target.pos] + right[target.end:]):
            return None, subject, "Multiples and offsets of an indicator are not supported."
        note = cross_note
        if target.metric in {"highest_high", "lowest_low"} and re.search(r"highest low|lowest high", right):
            return None, subject, "Only the highest high and the lowest low are supported."
        if target.metric in {"sma", "ema"} and target.period is None:
            note = "The moving-average period is missing."
        # a bare "price vs N-day average" keeps the historical field layout: period mirrors the average's period
        period = subject.period if subject.metric != "close" else target.period
        return Condition(subject.metric, op, None, period, compare_metric=target.metric, compare_period=target.period, note=note), subject, None
    if re.search(r"\bzero\b", right):
        return Condition(subject.metric, op, 0.0, subject.period, note=cross_note), subject, None
    return None, subject, "The threshold is missing or was not recognised."


# ---------------------------------------------------------------- sentence -> rules

_PERCENT = re.compile(rf"{_NUM}\s*(?:%|percent|per cent)")
_ENTRY_REF = r"(?:entry|purchase|buy(?:ing)?|fill|cost|bought|initial)"


def _money_exit(low: str) -> tuple[str, float] | str | None:
    """Stop-loss / target sentences. Returns (metric, value), a reason string when unsupported, or None when not applicable."""
    pct = _PERCENT.findall(low)
    stopish = bool(re.search(r"\bstop(?:[- ]?loss)?\b|\bcut (?:the )?loss", low))
    targetish = bool(re.search(r"\btargets?\b|\btake[- ]profits?\b|\bbook (?:the )?profits?\b|\bprofits?\b|\bgains?\b", low))
    exitish = bool(re.search(rf"\b(?:{_SELL})\b", low))
    against_entry = bool(re.search(rf"\b(?:above|below|under|over|from|of|versus|vs)\b[^.]{{0,30}}\b{_ENTRY_REF}\b", low))
    if not (stopish or targetish or (exitish and against_entry)):
        return None
    if re.search(r"\btrail", low):
        return "Trailing stops are not supported."
    if re.search(r"\brisk\b.*\b(?:capital|portfolio|account)\b|\bcapital\b|\bportfolio\b", low):
        return "Position-sizing rules are set on the Backtesting page, not read from the document."
    if not pct:
        return "Stops and targets must be a percentage of the entry price." if (stopish or targetish) and re.search(r"\d|atr|low|high|support|resistance|average", low) else None
    if len(set(pct)) > 1:
        return "This sentence contains more than one percentage."
    value = _num(pct[0])
    down = bool(re.search(r"\b(?:below|under|loss|losses|falls?|drops?|declines?|down)\b", low))
    up = bool(re.search(r"\b(?:above|over|profits?|gains?|rises?|targets?|up|higher)\b", low))
    if stopish and not targetish:
        return ("stop_loss_pct", value)
    if targetish and not stopish and not (down and not up):
        return ("target_pct", value)
    if down != up:
        return ("stop_loss_pct" if down else "target_pct", value)
    return "It is not clear whether this is a stop-loss or a profit target."


def _holding(low: str) -> float | str | None:
    # "Exit after 20 trading days" names no position, but a sell verb directly followed by a day count can only mean one thing.
    timed_exit = re.search(r"\b(?:exit|sell|close)(?: out)? (?:after|within) (?:a maximum of |at most )?\d+ (?:trading |calendar )?(?:days?|sessions?|bars?|weeks?)\b", low)
    if not timed_exit and not re.search(r"\b(?:position|positions|holding|hold|held|after entry|after buying|trade)\b", low):
        return None
    m = re.search(r"\b(\d+)(?:st|nd|rd|th)?[- ]+(?:(?:trading|calendar|business|completed)\s+)?(sessions?|days?|bars?|weeks?|months?|years?)\b", low)
    if not m or not re.search(r"\b(?:hold|held|holding|exit|close|sell|after)\b", low):
        return None
    if re.search(r"\b(?:at least|minimum|not (?:sell|exit)|before)\b", low):
        return "Minimum holding periods are not supported."
    if m.group(2)[0] in "wmy" or "calendar" in m.group(0):
        return "Holding periods must be given in trading days."
    return float(m.group(1))


_MENTIONS = re.compile(
    r"\b(?:rsi|macd|moving average|sma|ema|dma|bollinger|vwap|stop[- ]?loss|trailing|profit target|exit rules?|entry fill|signals?|p/e|return on equity|dividend yield)\b"
    r"|\brisk\b.*\d|\b(?:position size|allocate|invest)\b.*\d|\bvolume\b.*\d")


@dataclass
class Parsed:
    rules: list[Rule] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)


def _rule(action: str, metric: str, quote: str, page: int, **kw) -> Rule:
    note = kw.pop("note", None)
    return Rule.model_validate({
        "action": action, "metric": metric, "original_text": quote[:MAX_QUOTE], "source_page": page, "verified": False,
        "confidence": kw.pop("confidence", 0.85), "ambiguous": bool(note), "ambiguity_note": note, **kw})


def _unsupported(action: str, quote: str, page: int, reason: str) -> Rule:
    return _rule(action, "unsupported", quote, page, confidence=0.3, note=reason)


def _exit_rule(metric: str, value: float, quote: str, page: int) -> Rule:
    limit = 50 if metric == "stop_loss_pct" else 200
    note = f"{value:g}% is unusually large. Check that the document really says this." if value > limit else "The percentage must be above zero." if value <= 0 else None
    return _rule("STOP_LOSS" if metric == "stop_loss_pct" else "TARGET", metric, quote, page, operator=">=", value=value, value_unit="percent", note=note)


def _strip_directive(s: str) -> str:
    """Removes 'Enter long at the next open when' / ', then buy' so only the conditions remain."""
    s = re.sub(rf"[,;]?\s*(?:then\s+)?(?:{_BUY}|{_SELL})(?: (?:the )?(?:stock|share|shares|long|position))*(?: (?:at|on) the (?:next )?(?:session |day )?(?:open|close|day))?[.!]?\s*$", "", s)
    m = re.search(r"\b(?:only if|only when|provided that|whenever|when|if|once|as soon as|that)\b", s)
    head = s[:m.start()] if m else ""
    if m and "⟦" not in head:
        s = s[m.end():]
    return re.sub(r"^\s*(?:on the signal[- ]day|the signal[- ]day|today'?s?|both|either)\b[, ]*", "", s).strip(" .,")


def parse_sentence(quote: str, page: int, section: str | None = None) -> tuple[list[Rule], bool]:
    """Returns (rules, looked_like_a_rule). `section` is the heading the sentence stands under, e.g. BUY for "Entry"."""
    low = _SECTION.sub("", quote.lower().replace("’", "'")).strip()
    if section and not re.search(rf"\b(?:{_BUY}|{_SELL}|stop|target)\b", low) and not _NEGATION.search(low):
        low = {"BUY": "buy when ", "SELL": "sell when ", "STOP": "stop loss ", "TARGET": "target ", "FILTER": "must "}[section] + low
    directive, conditional = _DIRECTIVE.search(low), _CONDITION.search(low)
    if not directive or not conditional:
        return [], False
    buy = bool(re.search(rf"\b(?:{_BUY})\b", low))
    sell = bool(re.search(rf"\b(?:{_SELL})\b", low))
    action = "BUY" if buy and not sell else "SELL" if sell and not buy else "FILTER"
    if buy and sell:
        return [_unsupported("FILTER", quote, page, "This sentence mixes buying and selling. Split it into separate rules.")], True
    if _SHORT.search(low):
        return [_unsupported("FILTER", quote, page, "Short selling is not supported. Quantora tests long positions only.")], True

    negated_buy = bool(_NEGATED_BUY.search(low))
    if len(_PERCENT.findall(low)) == 2 and not _NEGATION.search(low) and "trail" not in low:
        halves = [h for h in re.split(r"\s*(?:,\s*and\b|\band\b|\bwith\b|,|;|/)\s*", low) if _PERCENT.search(h)]
        money = [_money_exit(h) for h in halves]
        if len(halves) == 2 and all(isinstance(m, tuple) for m in money) and {m[0] for m in money} == {"stop_loss_pct", "target_pct"} and not buy:
            return [_exit_rule(m[0], m[1], quote, page) for m in money], True
    if not buy or negated_buy:
        money = None if negated_buy else _money_exit(low)
        if isinstance(money, str):
            return [_unsupported("SELL", quote, page, money)], True
        if money:
            if _NEGATION.search(low):
                return [_unsupported("SELL", quote, page, "This is worded as an exception, which is not supported.")], True
            return [_exit_rule(money[0], money[1], quote, page)], True
        hold = None if negated_buy else _holding(low)
        if isinstance(hold, str):
            return [_unsupported("SELL", quote, page, hold)], True
        if hold and not _operands(_symbols(re.sub(r"\bclose (?:the |of )?|at the close|\bposition\b", " ", low))):
            return [_rule("SELL", "max_holding_days", quote, page, operator=">=", value=hold, value_unit="sessions")], True

    sym = _symbols(low)
    has_op = bool(_OP_TOKEN.search(sym))
    starts = re.match(rf"^(?:always |only |then |if |when |once |whenever )?(?:{_BUY}|{_SELL}|do not|don't|never|avoid|hold|trail|use a|set (?:a|the)|place)\b", low)
    demands = re.search(r"\b(?:must|should|only if|only when|needs? to|required?)\b", low)
    trailing = re.search(rf"[,;]\s*(?:then\s+)?(?:{_BUY}|{_SELL})\b", low)
    if not (starts or demands or trailing) and not (has_op and _operands(sym)):
        return [], False
    if not (starts or demands or trailing) and not (buy or sell):
        return [], False

    if not has_op and not starts and not trailing:
        return [_unsupported(action, quote, page, "No numeric condition was recognised in this sentence.")], bool(_operands(sym) or _UNKNOWN.search(low))
    if negated_buy:
        body = _strip_directive(re.sub(_NEGATED_BUY, " ", sym, count=1))
    elif _NEGATION.search(low):
        return [_unsupported(action, quote, page, "This is worded as an exception, which is not supported. Rewrite it as a positive condition.")], True
    else:
        body = _strip_directive(sym)
    either = action == "SELL" and not re.search(r"\band\b|⟦&⟧|\bbut\b|\bwhile\b", body)
    if re.search(r"\bor\b", body) and not either:
        return [_unsupported(action, quote, page, "Either/or conditions are not supported. Every rule in a strategy must be true at the same time.")], True

    any_exit = either and bool(re.search(r"\bor\b", body))
    parts = [p for p in re.split(r"\s*(?:⟦&⟧|,?\s*\bor\b|,\s*and\b|\band\b|\bbut\b|\bwhile\b|;|,(?=[^⟧]*⟦))\s*", body) if p.strip(" .,")]
    conds: list[Condition] = []
    problems: list[str] = []
    subject: Operand | None = None
    for p in parts:
        cond, subj, reason = _clause(p, subject)
        subject = subj or subject
        if cond: conds.append(cond)
        else: problems.append(reason or "Not recognised.")
    if not conds:
        return [_unsupported(action, quote, page, " ".join(dict.fromkeys(problems)) or "No supported condition was recognised.")], True
    if action == "SELL" and len(conds) + len(problems) > 1 and not any_exit:
        return [_unsupported("SELL", quote, page, "This exit needs several conditions at once. Quantora closes a trade when any single exit rule is met, so it cannot be represented exactly.")], True
    if negated_buy:
        if len(conds) + len(problems) > 1 or conds[0].operator not in _INVERT:
            return [_unsupported("FILTER", quote, page, "This prohibits buying under several conditions, which is not supported.")], True
        c = conds[0]
        c.operator = _INVERT[c.operator]
        c.note = " ".join(x for x in ("Written as “do not buy”, so it was turned into the opposite requirement. Check that it is right.", c.note) if x)
        action = "FILTER"

    out: list[Rule] = []
    if problems:
        extra = f"This sentence also contains a condition that is not represented by this rule: {' '.join(dict.fromkeys(problems))}"
        for c in conds:
            c.note = " ".join(x for x in (extra, c.note) if x)
            c.confidence = min(c.confidence, 0.6)
    for c in conds:
        if c.metric == "rsi" and c.value is not None and not 0 < c.value < 100:
            c.note = " ".join(x for x in (c.note, "RSI is always between 0 and 100.") if x)
        out.append(_rule(action if c.metric != "volume" or action != "BUY" else "FILTER", c.metric, quote, page, operator=c.operator, value=c.value, value_unit=c.unit, period=c.period,
                         compare_metric=c.compare_metric, compare_period=c.compare_period, note=c.note, confidence=c.confidence))
    if problems:
        out.append(_unsupported(action, quote, page, " ".join(dict.fromkeys(problems))))
    return out, True


def parse_rules(text: str) -> Parsed:
    parsed, seen = Parsed(), set()
    buys = 0
    for page, sentence, section in sentences(text):
        key = re.sub(r"\W+", " ", sentence.lower()).strip()
        if key in seen:
            continue
        seen.add(key)
        rules, looked_like = parse_sentence(sentence, page, section)
        if rules and looked_like:
            parsed.rules.extend(rules)
            buys += any(r.action == "BUY" for r in rules)
        elif len(sentence) > 15 and _MENTIONS.search(sentence.lower()):
            parsed.skipped.append(sentence)
        if len(parsed.rules) >= MAX_RULES:
            parsed.skipped.append(f"Reading stopped after {MAX_RULES} rules.")
            break
    if buys > 1:
        parsed.skipped.insert(0, "__multiple_buys__")
    return parsed
