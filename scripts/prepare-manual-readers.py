"""Prepare manual-first source references (offline; requires PyMuPDF and Pillow).

Preserves all existing source blocks and IDs. Cybersecurity's original pages are
added before its existing summaries; SI already contains the original pages.
Images are rendered from the PDFs, never reconstructed from flashcards.
"""
import json
import re
from pathlib import Path
import pymupdf

ROOT = Path(__file__).resolve().parents[1]
NAMES = {'cyber': 'Fondamenti_di_Cybersecurity', 'si': 'Sistemi_Informativi',
         'mca': 'Marketing_e_Customer_Analytics'}


def normalized(text):
    return re.sub(r'[^\w]+', '', text).lower()


def slices(page):
    # Split only in whitespace between whole PDF blocks, including illustrations.
    intervals = sorted((max(0, b[1]), min(page.rect.height, b[3]))
                       for b in page.get_text('blocks') if b[3] > b[1])
    merged = []
    for top, bottom in intervals:
        if merged and top <= merged[-1][1]:
            merged[-1][1] = max(bottom, merged[-1][1])
        else:
            merged.append([top, bottom])
    gaps = [(a[1] + b[0]) / 2 / page.rect.height for a, b in zip(merged, merged[1:])]
    cuts = [0]
    for target in [1/3, 2/3]:
        valid = [gap for gap in gaps if abs(gap-target) < .14 and gap > cuts[-1]+.15]
        if valid:
            cuts.append(min(valid, key=lambda gap: abs(gap-target)))
    cuts.append(1)
    return [{'top': round(a, 6), 'bottom': round(b, 6)} for a, b in zip(cuts, cuts[1:])]


def main():
    for subject, name in NAMES.items():
        document = pymupdf.open(ROOT / f'docs/{name}_Manuale.pdf')
        texts = [normalized(page.get_text(sort=True)) for page in document]
        lesson_starts = {}
        if subject == 'mca':
            for n, page in enumerate(document, 1):
                if n < 4:  # Skip the table of contents, which repeats every title.
                    continue
                for line in page.get_text(sort=True).splitlines():
                    if heading := re.match(r'^Lezione (\d+)\.', line.strip()):
                        lesson_starts.setdefault(int(heading[1]), n)
            assert len(lesson_starts) == 28 and lesson_starts[1] == 4
            assert all(lesson_starts[n] < lesson_starts[n+1] for n in range(1, 28))
        if subject == 'cyber':
            for i, page in enumerate(document, 1):
                path = ROOT / f'content/readers/cyber-p{i}.webp'
                if not path.exists():
                    page.get_pixmap(matrix=pymupdf.Matrix(2, 2), alpha=False).pil_save(path, format='WEBP', quality=88, method=6)
        for chapter_path in sorted((ROOT / f'content/subjects/{subject}').glob('*.json')):
            chapter = json.loads(chapter_path.read_text(encoding='utf-8'))
            chapter_id = chapter['chapter']['id']
            path = ROOT / f'content/readers/{chapter_id}.json'
            reader = json.loads(path.read_text(encoding='utf-8'))
            match = re.search(r'pagine PDF (\d+)[–—-](\d+)', chapter['source'])
            first, last = map(int, match.groups())
            if subject == 'cyber':
                summaries = [section for section in reader['sections'] if not section['id'].startswith('p-')]
                for section in summaries:
                    section['sourceRole'] = 'summary'
                pages = []
                for n in range(first, last+1):
                    # Assign every topic once by its earliest referenced source page.
                    topics = []
                    for topic in chapter['chapter']['topics']:
                        references = [int(m[1]) for card in chapter['cards'] if card['topicId'] == topic['id']
                                      if (m := re.search(r'pagin[ae] PDF\s+(\d+)', card.get('reference', '')))]
                        if references and max(first, min(last, min(references))) == n:
                            topics.append(topic['id'])
                    label = next((topic['title'] for topic in chapter['chapter']['topics'] if topic['id'] in topics), '')
                    pages.append({'id': f'p-{n}', 'title': f'Pagina {n}' + (f' · {label}' if label else ' del manuale'), 'topics': topics,
                                  'pages': [n], 'blocks': [{'pageImage': f'cyber-p{n}.webp',
                                  'alt': f'Pagina originale {n} del manuale di Fondamenti di Cybersecurity.'}]})
                reader['sections'] = pages + summaries
            if subject in ['cyber', 'si']:
                for section in reader['sections']:
                    if section['id'].startswith('p-'):
                        n = int(section['id'][2:])
                        section['pages'] = [n]
                        section['readingSlices'] = slices(document[n-1])
                        section['pageRatio'] = document[n-1].rect.width / document[n-1].rect.height
            else:
                # Reader and PDF headings differ in numbering. Match heading words
                # within the source chapter; use a broad chapter range if ambiguous.
                positions = []
                for section in reader['sections']:
                    lower, upper = first, last
                    if lesson := re.match(r'l(\d+)-', section['id']):
                        lesson = int(lesson[1])
                        lower = lesson_starts.get(lesson, first)
                        upper = lesson_starts.get(lesson+1, min(last, 191)+1)-1
                    title = re.sub(r'^\d+\.\s*', '', section['title'])
                    needle = normalized(title)
                    candidates = [i+1 for i in range(lower-1, upper) if needle and needle in texts[i]]
                    if section['id'].endswith('-intro'):
                        candidates = [lower]
                    if section['id'] == 'appendice-e':
                        candidates = [194]
                    if not candidates:
                        starts = [normalized(block['text'])[:110] for block in section['blocks'] if block.get('text')]
                        candidates = [i+1 for i in range(lower-1, upper) if any(len(start)>30 and start in texts[i] for start in starts[:1])]
                    positions.append(candidates[0] if candidates else None)
                for i, section in enumerate(reader['sections']):
                    start = positions[i]
                    end = next((p for p in positions[i+1:] if p is not None and start is not None and p>=start), last)
                    section['pages'] = list(dict.fromkeys([start, max(start, end)])) if start else [first, last]
                    section['pageReference'] = 'section' if start else 'chapter'
            path.write_text(json.dumps(reader, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
        print(f'{subject}: original pages and source references prepared.')


if __name__ == '__main__':
    main()
