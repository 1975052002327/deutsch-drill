import json
from pathlib import Path
from pronunciada.core import phones_for
p=Path(__file__).parent
lessons=json.loads((p/'lessons.json').read_text())
for lesson in lessons:
    lesson['target']=phones_for(lesson['text'],'de')
(p/'targets.json').write_text(json.dumps(lessons,ensure_ascii=False),encoding='utf-8')
