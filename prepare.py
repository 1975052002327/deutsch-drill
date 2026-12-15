"""Generate real Pronunciada targets for deployment or an importable lesson pack.

Default (unchanged CI command):
    python prepare.py
Prepare a private/custom pack on a machine with pronunciada >= 1.3.2:
    python prepare.py --pack Deutsch-Drill-Pending.json --out Deutsch-Drill-Prepared.json

Only text is used. Recordings never enter this script.
"""
import argparse
import json
from pathlib import Path
from pronunciada.core import phones_for

ROOT = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--pack", type=Path, help="Exported lesson pack or flat lesson array")
parser.add_argument("--out", type=Path, help="Prepared JSON output file")
args = parser.parse_args()
source = args.pack if args.pack else ROOT / "lessons.json"
raw = json.loads(source.read_text(encoding="utf-8"))
lessons = raw.get("lessons") if isinstance(raw, dict) else raw
if not isinstance(lessons, list) or not lessons:
    raise ValueError("Expected a non-empty lesson list")
for lesson in lessons:
    text = lesson.get("text") if isinstance(lesson, dict) else None
    if not isinstance(text, str) or not text.strip():
        raise ValueError("Every lesson must contain non-empty text")
    lesson["target"] = phones_for(text, "de")
result = {"format": "deutsch-drill-pack-v1", "lessons": lessons} if args.pack else lessons
dest = args.out or (ROOT / "Deutsch-Drill-Prepared.json" if args.pack else ROOT / "targets.json")
tmp = dest.with_name(dest.name + ".tmp")
tmp.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
tmp.replace(dest)
print(f"Prepared {len(lessons)} real target(s) -> {dest}")
