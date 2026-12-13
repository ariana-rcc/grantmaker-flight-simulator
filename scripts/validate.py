"""Check data/cases.json against data/case.schema.json and report readiness.

Usage:  python3 scripts/validate.py [--final]

Errors (exit 1): schema violations, duplicate ids, verified answers without evidence.
With --final, also errors unless there are 30 cases, 10 holdout, all redactions checked
and every queued case hand-checked. Always prints proxy accuracy on hand-checked cases.
Stdlib only: implements the JSON Schema keywords case.schema.json uses.
"""
import argparse
import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TYPES = {"object": dict, "array": list, "string": str, "boolean": bool, "null": type(None),
         "integer": int, "number": (int, float)}


def type_ok(value, name):
    if name in ("integer", "number") and isinstance(value, bool):
        return False
    return isinstance(value, TYPES[name])


def check(value, schema, root, path, errors):
    if "$ref" in schema:
        schema = root["$defs"][schema["$ref"].split("/")[-1]]
    types = schema.get("type")
    if types:
        types = types if isinstance(types, list) else [types]
        if not any(type_ok(value, t) for t in types):
            errors.append(f"{path}: expected {'/'.join(types)}, got {type(value).__name__}")
            return
    if "enum" in schema and value not in schema["enum"]:
        errors.append(f"{path}: {value!r} not one of {schema['enum']}")
    if isinstance(value, str) and "pattern" in schema and not re.search(schema["pattern"], value):
        errors.append(f"{path}: {value!r} does not match {schema['pattern']}")
    if isinstance(value, (int, float)) and "minimum" in schema and value < schema["minimum"]:
        errors.append(f"{path}: {value} is below {schema['minimum']}")
    if isinstance(value, dict):
        for key in schema.get("required", []):
            if key not in value:
                errors.append(f"{path}: missing {key}")
        props = schema.get("properties", {})
        for key, v in value.items():
            if key in props:
                check(v, props[key], root, f"{path}.{key}", errors)
            elif schema.get("additionalProperties") is False:
                errors.append(f"{path}: unexpected field {key}")
    if isinstance(value, list) and "items" in schema:
        for i, v in enumerate(value):
            check(v, schema["items"], root, f"{path}[{i}]", errors)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--final", action="store_true", help="require a submission-ready case set")
    args = ap.parse_args()

    schema = json.load(open(ROOT / "data" / "case.schema.json"))
    cases = json.load(open(ROOT / "data" / "cases.json"))
    errors, warnings = [], []
    # hindsight_review.csv: cases a person compared with an archive and found clean (hindsight_signs_in_text = no)
    review = next((f for f in (ROOT / "hindsight_review.csv", ROOT / "data" / "hindsight_review.csv") if f.exists()), None)
    cleared = {r["case_id"].strip() for r in csv.DictReader(open(review))
               if r.get("hindsight_signs_in_text", "").strip().lower() == "no"} if review else set()

    for c in cases:
        check(c, schema, schema, c.get("id", "?"), errors)
    ids = [c["id"] for c in cases]
    if len(ids) != len(set(ids)):
        errors.append("duplicate case ids")

    for c in cases:
        for key, o in c["outcomes"].items():
            if o["source"] == "verified" and o["value"] is not None and not o["evidence"]:
                errors.append(f"{c['id']}.{key}: verified answer has no evidence URL")
        if c["text_flags"] and c["id"] not in cleared:
            warnings.append(f"{c['id']}: " + "; ".join(c["text_flags"]))

    holdout = sum(c["holdout"] for c in cases)
    funded = sum(c["actual_decision"]["funded"] for c in cases)
    unchecked = [c["id"] for c in cases if c["needs_verification"]
                 and any(o["source"] == "proxy" for o in c["outcomes"].values())]
    unredacted = sum(not c["redaction_checked"] for c in cases)
    if args.final:
        not_funded = len(cases) - funded
        if not 6 <= not_funded <= 10:
            errors.append(f"{not_funded} not-funded cases; version 1 needs 6 to 10 (target 8)")
        if len(cases) != 30:
            errors.append(f"expected 30 cases, found {len(cases)}")
        if holdout != 10:
            errors.append(f"expected 10 holdout cases, found {holdout}")
        if unredacted:
            errors.append(f"{unredacted} cases with redaction not yet checked")
        if unchecked:
            errors.append(f"queued for hand check but not done: {', '.join(unchecked)}")

    print(f"{len(cases)} cases: {funded} funded, {len(cases) - funded} unfunded, {holdout} holdout")
    types = {}
    for c in cases:
        t = c["actual_decision"]["type"]
        types[t] = types.get(t, 0) + 1
    print("  decision: " + ", ".join(f"{t} {n}" for t, n in sorted(types.items()))
          + "   (version 1 target: funded 22, not-funded 8)")
    for key in ("delivered", "follow_on"):
        vals = [c["outcomes"][key]["value"] for c in cases]
        src = [c["outcomes"][key]["source"] for c in cases]
        print(f"  {key:10} yes {vals.count(True):>2}  no {vals.count(False):>2}  unresolved {vals.count(None):>2}"
              f"   (verified {src.count('verified')})")
    print(f"  regrantor reasoning: {sum(bool(c['regrantor_reasoning']) for c in cases)} cases have some, "
          f"{sum(any(r['kind'] == 'grant rationale' for r in c['regrantor_reasoning']) for c in cases)} a grant rationale")
    print(f"  hand check: {sum(c['needs_verification'] for c in cases)} queued, {len(unchecked)} still to do;"
          f" redaction: {unredacted} still to check")

    print("proxy accuracy on hand-checked answers (where the automatic check gave yes/no):")
    for key in ("delivered", "follow_on"):
        pairs = [(o["proxy_value"], o["value"]) for c in cases for o in [c["outcomes"][key]]
                 if o["source"] == "verified" and o.get("proxy_value") is not None and o["value"] is not None]
        if pairs:
            right = sum(p == v for p, v in pairs)
            print(f"  {key:10} {right}/{len(pairs)} correct ({right / len(pairs):.0%})")
        else:
            print(f"  {key:10} no hand-checked answers yet")

    if cleared:
        print(f"\nhindsight: {len(cleared)} flagged texts cleared in {review.name}")
    if warnings:
        print(f"\n{len(warnings)} proposal texts to check for hindsight (compare with an archive snapshot):")
        for w in warnings:
            print("  " + w)
    if errors:
        print(f"\n{len(errors)} error(s):")
        for e in errors[:50]:
            print("  " + e)
        sys.exit(1)
    print("\nOK" + ("" if args.final else " (draft checks; run with --final before the demo)"))


if __name__ == "__main__":
    main()
