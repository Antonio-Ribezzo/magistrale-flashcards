"""Apply the PDF provenance map to the pre-reorganization CDG JSON corpus."""
import argparse
import json
import re
import subprocess
from pathlib import Path

RENUMBER={5:1,6:2,7:3,8:4,9:5,10:6,11:7,12:8,1:9,2:10,4:11,3:12}
ROOT=Path(__file__).resolve().parents[1]


def update(map_path,revision=None):
    mapping=json.loads(Path(map_path).read_text(encoding='utf-8'))
    fragments=mapping['fragments']
    def text(path):
        if revision:
            return subprocess.run(['git','-c','safe.directory='+ROOT.as_posix(),'show',revision+':'+path],cwd=ROOT,capture_output=True,check=True).stdout.decode('utf-8')
        return (ROOT/path).read_text(encoding='utf-8')
    load=lambda path:json.loads(text(path))
    readers={n:load(f'content/readers/cdg-c{n:02}.json') for n in range(1,4)}
    chapters={n:load(f'content/subjects/cdg/{n:02}-capitolo.json') for n in range(1,17)}
    assert any(s['id']=='bilancio' for s in readers[1]['sections']), 'Already reorganized'
    balance={'bilancio',*('2-'+s for s in 'abcdefghi')}
    management={'3-'+s for s in 'abcdefg'}

    def pages(text, chapter=None, section=None):
        candidates=[r for r in fragments if r['chapter']==chapter and (section is None or r['section']==section)]
        def replace(match):
            old=range(int(match[1]),int(match[2] or match[1])+1)
            new=[]
            for number in old:
                hits=[r['newPage'] for r in candidates if r['oldPage']==number]
                new.extend(hits or ([number+mapping['delta']] if number>=26 else []))
            if not new:
                return match[0]
            a,b=min(new),max(new)
            return f'pagina PDF {a}' if a==b else f'pagine PDF {a}–{b}'
        return re.sub(r'pagin[ae] PDF\s+(\d+)(?:\s*[–—-]\s*(\d+))?',replace,text,flags=re.I)

    def renumber(text):
        return re.sub(r'(?:(?<=§)|(?<=^)|(?<=\s))3\.(\d+)(?=[.\s–—]|$)',lambda m:'3.'+str(RENUMBER.get(int(m[1]),int(m[1]))),text)

    original_cards={card['id']:(n,card.copy()) for n,ch in chapters.items() for card in ch['cards']}
    topic_dest={'cdg-c01-t15':2,'cdg-c01-t16':3}
    moved_topics=[topic for topic in chapters[1]['chapter']['topics'] if topic['id'] in topic_dest]
    chapters[1]['chapter']['topics']=[topic for topic in chapters[1]['chapter']['topics'] if topic['id'] not in topic_dest]
    moved_cards=[card for card in chapters[1]['cards'] if card['topicId'] in topic_dest]
    chapters[1]['cards']=[card for card in chapters[1]['cards'] if card['topicId'] not in topic_dest]
    for topic in moved_topics:chapters[topic_dest[topic['id']]]['chapter']['topics'].append(topic)
    for card in moved_cards:chapters[topic_dest[card['topicId']]]['cards'].append(card)

    # Separate the concluding test from the conceptual bridge, retaining card IDs.
    chapters[3]['chapter']['topics'].append({'id':'cdg-c03-t13','title':'Verifica dell’apprendimento — teoria ed esercizi'})
    for card in chapters[3]['cards']:
        if card['topicId']=='cdg-c03-t04' and '§3.4' in card['reference']:card['topicId']='cdg-c03-t13'
    next(t for t in chapters[3]['chapter']['topics'] if t['id']=='cdg-c03-t04')['title']='Raccordo con i capitoli successivi'

    def card_context(card_id):
        old_n,old=original_cards[card_id]
        target=topic_dest.get(old['topicId'],old_n)
        reference=old['reference']
        section=None
        if old_n==1 and target==2:
            hit=re.search(r'§2\.([A-I])',reference);section='2-'+hit[1].lower() if hit else 'bilancio'
        elif old_n==1 and target==3:
            hit=re.search(r'§3\.([A-G])',reference);section='3-'+hit[1].lower() if hit else None
        elif old_n in (2,3):
            hit=re.search(r'§'+str(old_n)+r'\.(\d+)(?:\.(\d+))?',reference)
            if hit:
                section=str(old_n)+'-'+hit[1]
                if old_n==2 and hit[1]=='12' and hit[2]:section+='-'+hit[2]
            elif '§Introduzione' in reference:section='introduzione'
        return target,section

    # Coverage entries travel with their cards, so the checks remain complete.
    coverage={n:[] for n in chapters}
    for old_n,ch in chapters.items():
        for entry in ch.get('coverage',{}).get('sections',[]):
            for target in chapters:
                ids=[cid for cid in entry['cardIds'] if card_context(cid)[0]==target]
                if not ids:continue
                _,section=card_context(ids[0])
                label=pages(entry['label'],target if target<=3 else None,section)
                if old_n==3:label=renumber(label)
                coverage[target].append({**entry,'label':label,'cardIds':ids})
    for n,ch in chapters.items():
        if coverage[n] or 'coverage' in ch:ch.setdefault('coverage',{})['sections']=coverage[n]
        for card in ch['cards']:
            old_n,_=original_cards[card['id']]
            target,section=card_context(card['id'])
            for field in ['reference','detail','example','question','answer','mistakes']:
                if field in card:
                    card[field]=pages(card[field],target if target<=3 else None,section)
                    if old_n==3:card[field]=renumber(card[field])
            card['connections']=[renumber(pages(text,target,section)) if old_n==3 else pages(text,target if target<=3 else None,section) for text in card.get('connections',[])]
            if old_n==1 and target!=1:
                card['reference']=card['reference'].replace('Capitolo 1, '+chapters[1]['chapter']['title'],'Capitolo '+str(target)+', '+chapters[target]['chapter']['title'])
        if n<=3:
            actual=[r['newPage'] for r in fragments if r['chapter']==n]
            ch['source']=f'Controllo_di_Gestione_Manuale.pdf — Capitolo {n}, {ch["chapter"]["title"]}; pagine PDF {min(actual)}–{max(actual)}. Riordino didattico del 6 dicembre 2026; contenuti originali conservati.'
        else:ch['source']=pages(ch['source'])

    sections={s['id']:s for reader in readers.values() for s in reader['sections'] if s['id'] not in ['introduzione']}
    moved_balance=[s for s in readers[1]['sections'] if s['id'] in balance]
    moved_management=[s for s in readers[1]['sections'] if s['id'] in management]
    readers[1]['sections']=[s for s in readers[1]['sections'] if s['id'] not in balance|management]
    introductory=sections['fonti']['blocks'].pop()
    misplaced=sections['3-4']['blocks'][-1]['worked'].pop()
    assert 'organizzazione' in misplaced['heading']
    sections['1-a']['blocks']=[misplaced,introductory,*sections['1-a']['blocks']]
    sections['bilancio']['title']='Approfondimento fondamentale — leggere il bilancio dall’inizio alla fine'
    sections['3-a']['blocks'].insert(0,{'heading':'Approfondimenti conclusivi — progettare informazioni utili al management'})
    sections['3-4']['topics']=['cdg-c03-t13']
    old1={s['id']:s for s in readers[1]['sections']}
    readers[1]['sections']=[old1['introduzione'],*[old1[str(n)] for n in range(1,14)],*[old1['1-'+s] for s in 'abcd'],old1['14'],old1['fonti']]
    readers[2]['sections'].extend(moved_balance)
    old3={s['id']:s for s in readers[3]['sections']}
    readers[3]['sections']=[old3['introduzione'],*[old3['3-'+str(n)] for n in range(5,13)],old3['3-1'],old3['3-2'],*moved_management,old3['3-4'],old3['3-3']]

    relations=[r for reader in readers.values() for r in reader.get('relations',[])]
    for n,reader in readers.items():
        ids={s['id'] for s in reader['sections']}
        reader['relations']=[r for r in relations if r['from'] in ids and r['to'] in ids]
        if n==2:reader['relations'].append({'from':'2-14','to':'bilancio','relation':'applica i prospetti alla lettura completa del bilancio'})
        if n==3:reader['relations'].append({'from':'3-2','to':'3-a','relation':'si applica alla progettazione delle informazioni per il management'})
        def transform(value,section):
            if isinstance(value,str):
                text=pages(value,n,section)
                return renumber(text) if n==3 else text
            if isinstance(value,list):return [transform(item,section) for item in value]
            if isinstance(value,dict):return {k:v if k in ['id','topics','image','pageImage'] else transform(v,section) for k,v in value.items()}
            return value
        reader['sections']=[transform(s,s['id']) for s in reader['sections']]
        for section in reader['sections']:
            hit=[r['newPage'] for r in fragments if r['chapter']==n and r['section']==section['id']]
            assert hit,section['id']
            section['pages']=[min(hit),max(hit)] if min(hit)!=max(hit) else [min(hit)]
        ordered=[]
        for section in reader['sections']:
            for topic in section.get('topics',[]):
                if topic not in ordered:ordered.append(topic)
        chapters[n]['chapter']['topics'].sort(key=lambda topic:ordered.index(topic['id']) if topic['id'] in ordered else 1000)
    for n,ch in chapters.items():
        (ROOT/f'content/subjects/cdg/{n:02}-capitolo.json').write_text(json.dumps(ch,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        if n<=3:reader=readers[n]
        else:
            reader=load(f'content/readers/cdg-c{n:02}.json')
            def walk(value):
                if isinstance(value,str):return pages(value)
                if isinstance(value,list):return [walk(x) for x in value]
                if isinstance(value,dict):return {k:walk(v) for k,v in value.items()}
                return value
            reader=walk(reader)
        (ROOT/f'content/readers/cdg-c{n:02}.json').write_text(json.dumps(reader,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    # Case solutions have their own PDF anchors, independent of the card sources.
    path=ROOT/'js/verification-cases.js'
    lines=text('js/verification-cases.js').splitlines()
    in_cdg=False;number=0
    for i,line in enumerate(lines):
        if line.strip()=='cdg: [':in_cdg=True;continue
        if in_cdg and line.strip()=='],':break
        if in_cdg and line.lstrip().startswith("['"):
            number+=1
            match=re.search(r',(\d+)\],?$',line)
            if match:
                old=int(match[1]);hits=[r['newPage'] for r in fragments if r['chapter']==number and r['oldPage']==old]
                new=min(hits) if hits else old+mapping['delta']
                lines[i]=line[:match.start(1)]+str(new)+line[match.end(1):]
    path.write_text('\n'.join(lines)+'\n',encoding='utf-8')
    print(json.dumps({'cardsMoved':len(moved_cards),'sectionsMoved':len(moved_balance)+len(moved_management),'pages':mapping['pages']}))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--map',required=True)
    parser.add_argument('--revision',help='Read the original JSON corpus from this Git revision')
    args=parser.parse_args()
    update(args.map,args.revision)
