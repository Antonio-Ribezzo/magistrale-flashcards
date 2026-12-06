"""Recompose chapters 1–3 from the original PDF without rasterizing their content.

Requires PyMuPDF. Input is the pre-reorganization PDF; output must be a different
file. The provenance map is used to update the app's page references.
"""
import argparse
import json
import re
from collections import Counter
from pathlib import Path
import pymupdf as fitz

RENUMBER = {5: 1, 6: 2, 7: 3, 8: 4, 9: 5, 10: 6, 11: 7, 12: 8, 1: 9, 2: 10, 4: 11, 3: 12}
TOP, BOTTOM = 59, 727


def build(source, destination, map_path):
    assert Path(source).resolve() != Path(destination).resolve()
    doc = fitz.open(source)
    assert len(doc)==217, 'Expected the original 217-page CDG manual'
    original_toc = doc.get_toc()
    width, height = doc[1].rect.width, doc[1].rect.height
    located_titles = {}

    def locate(prefix, start=1, end=26):
        for i in range(start, end):
            for block in doc[i].get_text('dict')['blocks']:
                for line in block.get('lines', []):
                    text = ''.join(span['text'] for span in line['spans']).strip()
                    if text.startswith(prefix):
                        point = (i, line['bbox'][1] - 2)
                        located_titles[point] = text
                        return point
        raise ValueError('Heading not found: ' + prefix)

    c1 = locate('PARTE I ')
    c2 = locate('Capitolo 2.')
    c3 = locate('Capitolo 3.')
    part2 = locate('PARTE II ')
    balance = locate('Approfondimento fondamentale')
    management = locate('Approfondimenti conclusivi — progettare')
    organization = locate('Approfondimenti conclusivi — organizzazione')
    org_intro = locate('Le definizioni viste nel capitolo diventano operative')
    bibliography = locate('Bibliografia di lavoro')
    c1heads = {n: locate(str(n) + '. ') for n in range(1, 15)}
    orgheads = {s: locate('1.' + s.upper() + ' —') for s in 'abcd'}
    balheads = {s: locate('2.' + s.upper() + ' —') for s in 'abcdefghi'}
    mgtheads = {s: locate('3.' + s.upper() + ' —') for s in 'abcdefg'}
    c2heads = {n: locate('2.' + str(n) + ' ') for n in range(1, 15)}
    c2case = {n:locate('2.12.' + str(n) + ' ') for n in range(1,4)}
    c3heads = {n: locate('3.' + str(n) + ' ', 20) for n in range(1, 13)}

    # Replace only the numbering of chapter 3's headings, retaining their style.
    # Editing text operators avoids reprocessing the page's fonts and images.
    def remove_text_at(page, rectangles):
        for xref in page.get_contents():
            data=doc.xref_stream(xref).decode('latin1')
            def remove(match):
                positions=re.findall(r'1\s+0\s+0\s+1\s+([-\d.]+)\s+([-\d.]+)\s+Tm',match[0])
                if positions and all(any(rect.x0-.2<=float(x)<=rect.x1+.2 and rect.y0<=page.rect.height-float(y)<=rect.y1 for rect in rectangles) for x,y in positions):
                    return ''
                return match[0]
            doc.update_stream(xref,re.sub(r'\bBT\b.*?\bET\b',remove,data,flags=re.S).encode('latin1'))
    for i in range(c3[0], part2[0] + 1):
        replacements = []
        for block in doc[i].get_text('dict')['blocks']:
            for line in block.get('lines', []):
                for span in line['spans']:
                    match = re.match(r'^3\.(\d+)(?=[.\s])', span['text'])
                    if match and int(match[1]) in RENUMBER:
                        text = re.sub(r'^3\.\d+', '3.' + str(RENUMBER[int(match[1])]), span['text'])
                        replacements.append((span, text))
        if replacements:
            remove_text_at(doc[i],[fitz.Rect(span['bbox']) for span,_ in replacements])
            for span, text in replacements:
                font = 'calibriz.ttf' if 'Italic' in span['font'] else 'calibrib.ttf'
                colour = tuple(((span['color'] >> shift) & 255) / 255 for shift in (16, 8, 0))
                doc[i].insert_text(span['origin'], text, fontsize=span['size'],
                                   fontname='cdg-' + font[:-4], fontfile='C:/Windows/Fonts/' + font, color=colour)

    # One logical section can have several source fragments; IDs remain stable.
    sections = []
    def add(chapter, key, start, end, new_chapter=False):
        sections.append(dict(chapter=chapter, key=key, start=start, end=end, newChapter=new_chapter))
    add(1, 'introduzione', c1, c1heads[1], True)
    for n in range(1, 14):
        add(1, str(n), c1heads[n], c1heads[n + 1])
    add(1, '1-a', organization, c3heads[5])
    add(1, '1-a', org_intro, orgheads['a'])
    for j, letter in enumerate('abcd'):
        add(1, '1-' + letter, orgheads[letter], orgheads['abcd'[j+1]] if j < 3 else balance)
    add(1, '14', c1heads[14], bibliography)
    add(1, 'fonti', bibliography, org_intro)
    add(2, 'introduzione', c2, c2heads[1], True)
    for n in range(1, 15):
        if n == 12:
            add(2, '2-12', c2heads[n], c2case[1])
            for sub in range(1,4):
                add(2, '2-12-' + str(sub), c2case[sub], c2case[sub+1] if sub < 3 else c2heads[13])
        else:
            add(2, '2-' + str(n), c2heads[n], c2heads[n + 1] if n < 14 else c3)
    add(2, 'bilancio', balance, balheads['a'])
    for j, letter in enumerate('abcdefghi'):
        add(2, '2-' + letter, balheads[letter], balheads['abcdefghi'[j+1]] if j < 8 else management)
    add(3, 'introduzione', c3, c3heads[1], True)
    ends = {n: c3heads[n+1] if n < 12 else part2 for n in range(5, 13)}
    for n in range(5, 13):
        add(3, '3-' + str(n), c3heads[n], ends[n])
    add(3, '3-1', c3heads[1], c3heads[2])
    add(3, '3-2', c3heads[2], c3heads[3])
    add(3, '3-a', management, mgtheads['a'])
    for j, letter in enumerate('abcdefg'):
        add(3, '3-' + letter, mgtheads[letter], mgtheads['abcdefg'[j+1]] if j < 6 else c2)
    add(3, '3-4', c3heads[4], organization)
    add(3, '3-3', c3heads[3], c3heads[4])

    output = fitz.open()
    output.insert_pdf(doc, from_page=0, to_page=0)
    records, page, y = [], None, TOP
    protected = {}
    for i in range(1, 26):
        intervals = [(line['bbox'][1], line['bbox'][3]) for block in doc[i].get_text('dict')['blocks']
                     for line in block.get('lines', [])]
        intervals += [(block['bbox'][1], block['bbox'][3]) for block in doc[i].get_text('dict')['blocks'] if block['type'] == 1]
        intervals += [(table.bbox[1]-1, table.bbox[3]+1) for table in doc[i].find_tables().tables]
        protected[i] = intervals

    def new_page():
        nonlocal page, y
        page = output.new_page(width=width, height=height)
        y = TOP

    for section in sections:
        if page is None or section['newChapter'] and y > TOP:
            new_page()
        first, last = section['start'][0], section['end'][0]
        for i in range(first, last + 1):
            start = section['start'][1] if i == first else TOP
            end = section['end'][1] if i == last else BOTTOM
            if end <= start + 1:
                continue
            while start < end - .1:
                available = BOTTOM - y
                cut = min(end, start + available)
                if cut < end:
                    candidates = [bottom + 1 for top, bottom in protected[i] if start + 25 < bottom + 1 <= cut]
                    candidates = [p for p in candidates if not any(a < p < b for a, b in protected[i])]
                    if not candidates:
                        new_page()
                        continue
                    cut = max(candidates)
                if cut <= start:
                    raise ValueError('Cannot fit source content')
                clip = fitz.Rect(0, start, width, cut)
                page.show_pdf_page(fitz.Rect(0, y, width, y + cut-start), doc, i, clip=clip)
                records.append(dict(chapter=section['chapter'], section=section['key'], oldPage=i+1,
                                    newPage=page.number+1, y0=start, y1=cut, newY=y))
                for link in doc[i].get_links():
                    if link.get('uri') and clip.contains(link['from']):
                        rectangle = fitz.Rect(link['from']); rectangle.y0 += y-start; rectangle.y1 += y-start
                        page.insert_link({'kind':fitz.LINK_URI, 'from':rectangle, 'uri':link['uri']})
                y += cut - start
                start = cut
                if start < end - .1:
                    new_page()
        y += 5

    prefix_pages = len(output)
    # The rest of the manual keeps its original graphics and layout.
    page26=output.new_page(width=width,height=height)
    clip=fitz.Rect(0,part2[1],width,BOTTOM)
    page26.show_pdf_page(clip,doc,25,clip=clip)
    header=fitz.Rect(0,0,width,TOP)
    page26.show_pdf_page(header,doc,25,clip=header)
    output.insert_pdf(doc, from_page=26)
    delta = prefix_pages - 25
    for i in range(1, len(output)):
        p = output[i]
        # Word's transparency group is essential for the alpha graphics and text.
        # Page grafting alone does not carry this page-level dictionary across.
        output.xref_set_key(p.xref,'Group','<</Type/Group/S/Transparency/CS/DeviceRGB>>')
        p.draw_rect(fitz.Rect(0,p.rect.height-55,p.rect.width,p.rect.height-15),color=None,fill=(1,1,1))
        if i < prefix_pages:
            p.insert_text((316, 44), 'CONTROLLO DI GESTIONE / MANUALE UNIVERSITARIO', fontsize=8, color=(.12,.32,.55))
        p.insert_text((145, p.rect.height-38), 'CONTROLLO DI GESTIONE  |  MANUALE DI STUDIO  |  ' + str(i+1), fontsize=8, color=(.1,.2,.3))

    labels = {}
    for section in sections:
        label = located_titles[section['start']]
        if section['chapter'] == 3:
            if re.match(r'^3\.\d+',label):
                label = re.sub(r'^3\.(\d+)(?=[.\s])', lambda m:'3.' + str(RENUMBER[int(m[1])]), label)
        labels[section['key']] = label
    labels['bilancio'] = 'Approfondimento fondamentale — leggere il bilancio dall’inizio alla fine'
    toc = [[1, 'PARTE I — FONDAMENTI E CONTABILITÀ', 2]]
    roots = {1:'L’impresa e i fondamenti dell’organizzazione aziendale',2:'Contabilità generale e bilancio',3:'Contabilità direzionale e sistemi di misurazione dei costi'}
    for n in range(1,4):
        items = [r for r in records if r['chapter'] == n]
        toc.append([2,'Capitolo '+str(n)+'. '+roots[n],items[0]['newPage']])
        seen = set()
        for r in items:
            if r['section'] in seen or r['section']=='introduzione':continue
            seen.add(r['section'])
            toc.append([3,labels[r['section']],r['newPage']])
    for level, title, number in original_toc:
        if number >= 26:
            if title.startswith('3.'):continue
            toc.append([level,title,number+delta])
    output.set_toc(toc)
    output.set_metadata({**doc.metadata,'subject':'Capitoli 1–3 riordinati: teoria, approfondimenti, verifiche e raccordi.'})
    def body_tokens(document):
        return Counter(token.rstrip('.') for p in list(document)[1:] for token in
                       p.get_text(clip=fitz.Rect(0,TOP,p.rect.width,p.rect.height-55)).split())
    before, after = body_tokens(doc), body_tokens(output)
    assert before==after, {'missing':dict(before-after),'added':dict(after-before)}
    output.save(destination, garbage=4, deflate=True)
    Path(map_path).write_text(json.dumps(dict(originalPages=len(doc),pages=len(output),delta=delta,fragments=records),ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(dict(pages=len(output),prefixPages=prefix_pages,delta=delta,fragments=len(records))))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True)
    parser.add_argument('--output', required=True)
    parser.add_argument('--map', required=True)
    args = parser.parse_args()
    build(args.source, args.output, args.map)
