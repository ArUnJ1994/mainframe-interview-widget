#!/usr/bin/env python3
"""
generate_daily_qa.py
Generates fresh, non-repeating 9+ YoE Big-4 (Deloitte, KPMG, EY) Mainframe
Developer / Architect Q&A + "Did You Know?" cards and appends them to
mainframe_questions.json.

Uses the current Google GenAI Interactions API (google-genai >= 3.8.0) with
model "gemini-helium" and structured JSON output via response_format.

Required env var:
  GEMINI_API_KEY   (store in GitHub Actions Secrets — never hardcode!)

Usage:
  python3 generate_daily_qa.py              # adds 2 new cards (default)
  python3 generate_daily_qa.py --count 1    # adds 1 new card
  python3 generate_daily_qa.py --dry-run    # prints without modifying file
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

DECK_PATH = Path(__file__).parent / "mainframe_questions.json"
MODEL_NAME = os.environ.get("GEMINI_MODEL", "gemini-helium")
FIRMS = ["Deloitte", "KPMG", "EY"]

# Deep 9+ YoE mainframe syllabus to rotate through so topics stay varied
TOPIC_POOL = [
    "DB2 Data Sharing & GBP",
    "DB2 Bufferpool & EDM Tuning",
    "DB2 Stored Procedures & WLM",
    "DB2 Temporal & Archive Tables",
    "CICS Plex SM & WLM Routing",
    "CICS Security & OAuth2/JWT",
    "CICS TS Region Storage (EDSA/GDSA)",
    "CICS Liberty & Java Coexistence",
    "COBOL v6 Performance & Vector",
    "COBOL & Assembler Interop",
    "JCL, JES2/JES3 & Workload Scheduling",
    "DFSORT / ICETOOL Advanced",
    "VSAM RLS & Coupling Facility",
    "IBM MQ Shared Queues & Clustering",
    "IMS DB/TM & Fast Path DEDB",
    "z/OS Connect & API Gateway",
    "CDC Streaming (IIDR / Kafka)",
    "z/OS Workload Manager (WLM)",
    "SMF / RMF Capacity & R4HA Analysis",
    "Mainframe DevOps (DBB / Zowe / Git)",
    "RACF, ICSF & Pervasive Encryption",
    "SOX ITGC / PCI-DSS Audit Controls",
    "GDPS, Safeguarded Copy & Cyber Vault",
    "Parallel Sysplex & CF Sizing",
    "Mainframe Exit vs Coexistence Strategy",
    "Tailored Fit Pricing & FinOps",
    "Batch Window SLA & Incident Command",
    "Production Abend Forensics (CEEDUMP)",
]

REQUIRED_KEYS = {
    "type",
    "firmStyle",
    "topic",
    "difficulty",
    "didYouKnow",
    "question",
    "answer",
    "followUp",
}


def normalize(text: str) -> str:
    return re.sub(r"\W+", " ", text.lower()).strip()


def pick_targets(deck: list[dict[str, Any]], count: int) -> list[tuple[str, str]]:
    """Pick underrepresented (firm, topic) pairs."""
    firm_counts = {f: 0 for f in FIRMS}
    topic_counts = {t: 0 for t in TOPIC_POOL}
    for card in deck:
        f = card.get("firmStyle", "")
        if f in firm_counts:
            firm_counts[f] += 1
        t_norm = normalize(card.get("topic", ""))
        for pool_topic in TOPIC_POOL:
            if any(word in t_norm for word in normalize(pool_topic).split()[:2]):
                topic_counts[pool_topic] += 1

    sorted_firms = sorted(FIRMS, key=lambda f: firm_counts[f])
    sorted_topics = sorted(TOPIC_POOL, key=lambda t: topic_counts[t])

    targets = []
    for i in range(count):
        targets.append((sorted_firms[i % len(sorted_firms)], sorted_topics[i % len(sorted_topics)]))
    return targets


def is_duplicate(new_q: str, existing_questions: set[str]) -> bool:
    cand = normalize(new_q)
    cand_words = set(cand.split())
    if not cand_words:
        return True
    for old in existing_questions:
        if cand == old:
            return True
        old_words = set(old.split())
        overlap = len(cand_words & old_words) / max(1, min(len(cand_words), len(old_words)))
        if overlap > 0.72:
            return True
    return False


def build_schema() -> dict[str, Any]:
    return {
        "type": "object",
        "properties": {
            "cards": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "type": {"type": "string", "enum": ["qa", "dyk"]},
                        "firmStyle": {"type": "string", "enum": ["Deloitte", "KPMG", "EY"]},
                        "topic": {"type": "string"},
                        "difficulty": {
                            "type": "string",
                            "enum": ["9+ YoE Lead", "Architecture", "Executive"],
                        },
                        "didYouKnow": {"type": "string"},
                        "question": {"type": "string"},
                        "answer": {"type": "string"},
                        "followUp": {"type": "string"},
                    },
                    "required": sorted(REQUIRED_KEYS),
                },
            }
        },
        "required": ["cards"],
    }


def generate_cards(deck: list[dict[str, Any]], targets: list[tuple[str, str]]) -> list[dict[str, Any]]:
    from google import genai  # imported here so --validate works without SDK installed

    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("Missing GEMINI_API_KEY environment variable.")

    existing_summaries = "\n".join(
        f"- [{c.get('firmStyle')}] {c.get('topic')}: {c.get('question', '')[:110]}"
        for c in deck[-40:]
    )
    target_lines = "\n".join(
        f"{idx + 1}. firmStyle={firm}, focusTopic={topic}, type={'dyk' if idx % 2 == 1 else 'qa'}"
        for idx, (firm, topic) in enumerate(targets)
    )

    prompt = f"""You are a Principal Mainframe Architect and Big-4 (Deloitte, KPMG, EY) interview panelist.
Generate EXACTLY {len(targets)} brand-new, high-signal daily interview prep cards for a 9-year-experienced Mainframe Developer / Tech Lead.

Targets to generate:
{target_lines}

Quality bar:
- Must be realistic 9+ YoE scenarios (production incidents, tuning, compliance/SOX ITGC, architecture trade-offs, MIPS/MSU cost, modernization). NO beginner trivia like "What is COMP-3?" or "What is a GDG?".
- "didYouKnow": 1–2 crisp, non-obvious senior facts (<= 240 chars).
- "question": scenario-driven prompt that fits nicely on an iPhone widget (<= 220 chars).
- "answer": numbered, concrete architect-level steps citing exact z/OS, DB2, CICS, COBOL v6, MQ, SMF/RMF, or audit controls (<= 750 chars).
- "followUp": sharp second-level Big-4 interviewer probe (<= 160 chars).

DO NOT repeat or closely paraphrase any of these existing questions:
{existing_summaries}
"""

    client = genai.Client(api_key=api_key)
    interaction = client.interactions.create(
        model=MODEL_NAME,
        input=prompt,
        response_format={
            "type": "text",
            "mime_type": "application/json",
            "schema": build_schema(),
        },
        generation_config={"temperature": 0.7},
    )
    if not interaction.output_text:
        raise RuntimeError("Gemini returned empty output_text.")
    parsed = json.loads(interaction.output_text)
    cards = parsed.get("cards", [])
    if not isinstance(cards, list) or not cards:
        raise RuntimeError("Parsed JSON contained no 'cards' list.")
    return cards


def validate_and_append(
    deck: list[dict[str, Any]],
    new_cards: list[dict[str, Any]],
    today_iso: str,
) -> list[dict[str, Any]]:
    next_id = max((int(c.get("id", 0)) for c in deck), default=0) + 1
    existing_qs = {normalize(c.get("question", "")) for c in deck}
    accepted: list[dict[str, Any]] = []

    for card in new_cards:
        if not isinstance(card, dict) or not REQUIRED_KEYS.issubset(card.keys()):
            continue
        if card["firmStyle"] not in FIRMS:
            continue
        if any(not str(card[k]).strip() for k in REQUIRED_KEYS):
            continue
        if is_duplicate(card["question"], existing_qs):
            continue

        clean = {
            "id": next_id,
            "type": card["type"] if card["type"] in ("qa", "dyk") else "qa",
            "firmStyle": card["firmStyle"],
            "topic": card["topic"].strip(),
            "difficulty": card["difficulty"].strip(),
            "addedDate": today_iso,
            "didYouKnow": card["didYouKnow"].strip(),
            "question": card["question"].strip(),
            "answer": card["answer"].strip(),
            "followUp": card["followUp"].strip(),
        }
        accepted.append(clean)
        existing_qs.add(normalize(clean["question"]))
        next_id += 1

    return accepted


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate daily Big-4 mainframe Q&A cards.")
    parser.add_argument("--count", type=int, default=2, help="Number of new cards to add (default: 2)")
    parser.add_argument("--dry-run", action="store_true", help="Print generated cards without saving")
    parser.add_argument("--validate-only", action="store_true", help="Validate existing JSON deck and exit")
    args = parser.parse_args()

    with DECK_PATH.open("r", encoding="utf-8") as f:
        deck = json.load(f)
    if not isinstance(deck, list):
        raise ValueError("mainframe_questions.json must be a JSON array.")

    if args.validate_only:
        ids = [c.get("id") for c in deck]
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate card IDs found in deck!")
        for c in deck:
            missing = REQUIRED_KEYS - set(c.keys())
            if missing:
                raise ValueError(f"Card {c.get('id')} missing keys: {missing}")
        print(f"OK: {len(deck)} valid cards in {DECK_PATH.name}")
        return 0

    targets = pick_targets(deck, max(1, min(args.count, 5)))
    today_iso = dt.datetime.now(dt.timezone.utc).date().isoformat()
    raw_cards = generate_cards(deck, targets)
    accepted = validate_and_append(deck, raw_cards, today_iso)

    if not accepted:
        print("Warning: no unique valid cards accepted today.", file=sys.stderr)
        return 1

    if args.dry_run:
        print(json.dumps(accepted, indent=2, ensure_ascii=False))
        return 0

    deck.extend(accepted)
    tmp_path = DECK_PATH.with_suffix(".json.tmp")
    with tmp_path.open("w", encoding="utf-8") as f:
        json.dump(deck, f, indent=2, ensure_ascii=False)
        f.write("\n")
    tmp_path.replace(DECK_PATH)
    print(f"Added {len(accepted)} new card(s) for {today_iso}. Total deck size: {len(deck)}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
