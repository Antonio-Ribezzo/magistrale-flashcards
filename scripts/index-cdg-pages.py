"""Index CDG reader sections against the current PDF (requires PyMuPDF).

Existing precise section ranges are retained. The source text is never rewritten.
Run after regenerating the PDF and the reader corpus from the original revision.
"""
import argparse
import json
import re
from pathlib import Path
import pymupdf

ROOT=Path(__file__).resolve().parents[1]
ALIASES={'cdg-c16/esercizi':'Come si usa questo fascicolo','cdg-c16/sol-sim-1':'III.1','cdg-c16/sol-sim-2':'III.4'}


def index(pdf):
    document=pymupdf.open(pdf)
    normalize=lambda text:re.sub(r'\s+',' ',text).strip().lower()
    pages=[page.get_text(sort=True) for page in document]
    outputs=[];count=0
    for n in range(1,17):
        reader_path=ROOT/f'content/readers/cdg-c{n:02}.json'
        chapter_path=ROOT/f'content/subjects/cdg/{n:02}-capitolo.json'
        reader=json.loads(reader_path.read_text(encoding='utf-8'))
        chapter=json.loads(chapter_path.read_text(encoding='utf-8'))
        match=re.search(r'pagine PDF (\d+)[–—-](\d+)',chapter['source'])
        first,last=map(int,match.groups())
        positions=[]
        for section in reader['sections']:
            if section.get('pages'):
                positions.append(section['pages'][0]);continue
            code=re.match(r'^(\d+\.\d+(?:\.\d+)?)(?=\s)',section['title'])
            target=ALIASES.get(f'cdg-c{n:02}/'+section['id'],section['title'])
            found=first if section['id']=='introduzione' else None
            for i,text in enumerate(pages):
                if found is not None:break
                if code and any(re.match('^'+re.escape(code[1])+r'\s',line.strip()) for line in text.splitlines()):found=i+1
                elif not code and first-1<=i+1<=last+1 and normalize(target) in normalize(text):found=i+1
            if found is None:raise ValueError(f'No PDF match for {n}/{section["id"]}: {target}')
            positions.append(found)
        end=max(last,*positions)
        for i,section in enumerate(reader['sections']):
            if not section.get('pages'):
                section['pages']=list(dict.fromkeys([positions[i],positions[i+1] if i+1<len(positions) else end]));count+=1
            assert 1<=min(section['pages'])<=max(section['pages'])<=len(document)
        if end!=last:
            chapter['source']=re.sub(r'(pagine PDF \d+[–—-])\d+',lambda match:match[1]+str(end),chapter['source'])
            outputs.append((chapter_path,chapter))
        outputs.append((reader_path,reader))
    for path,data in outputs:path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(f'Indexed {count} new section ranges; every CDG section has a PDF reference.')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pdf',default=str(ROOT/'docs/Controllo_di_Gestione_Manuale.pdf'))
    index(parser.parse_args().pdf)
