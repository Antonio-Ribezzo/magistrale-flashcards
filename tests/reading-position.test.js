import test from 'node:test';
import assert from 'node:assert/strict';
import {readingRouteTarget,captureReadingViewport,restoreReadingViewport} from '../js/reading-position.js';

test('continuità tra sezioni di studio; le normali pagine e gli aggiornamenti locali non cambiano destinazione',()=>{
  assert.equal(readingRouteTarget('#/manual/cdg/cdg-c01/3','#/manual/cdg/cdg-c02/bilancio'),'.manual-source-body');
  assert.equal(readingRouteTarget('#/learn/si/si-c01/section:1','#/learn/si/si-c02/section:2'),'.learning-content');
  assert.equal(readingRouteTarget('#/subject/cdg/chapter/cdg-c01/read/3','#/subject/cdg/chapter/cdg-c01/read/4'),'.reader-article');
  for(const [a,b] of [['#/manual/cdg/cdg-c01/3','#/manual/cdg/cdg-c01/3'],['#/manual/cdg','#/manual/cdg/cdg-c01'],['#/manual/cdg/cdg-c01','#/manual/si/si-c01'],['#/learn','#/settings'],['#/subject/cdg/chapter/cdg-c01/map','#/subject/cdg/chapter/cdg-c01/read/3']])assert.equal(readingRouteTarget(a,b),null);
});

test('un aggiornamento mantiene posizione, riquadri di lettura e dettagli aperti; un nuovo contenuto evita intestazione e indice',()=>{
  const calls=[],attributes={},win={scrollY:900,scrollX:0,innerHeight:900,scrollTo:value=>calls.push(value)};
  const source={scrollTop:230,scrollLeft:0,classList:{contains:()=>false,toggle(){}},querySelector:()=>null};
  const detail={open:true,querySelector:()=>({textContent:'Spiegazione estesa'})};
  const content={getBoundingClientRect:()=>({top:-400}),setAttribute:(key,value)=>{attributes[key]=value;},focus:options=>calls.push(options)};
  const root={querySelector:s=>s==='.learning-content'?content:s==='.topbar'?{getBoundingClientRect:()=>({bottom:68})}:null,
    querySelectorAll:s=>s==='details'?[detail]:s==='.manual-source-body'?[source]:[]};
  const snapshot=captureReadingViewport(root,win);
  source.scrollTop=0;detail.open=false;
  restoreReadingViewport(snapshot,root,win);
  assert.equal(source.scrollTop,230);assert.equal(detail.open,true);
  assert.deepEqual(calls[0],{left:0,top:900,behavior:'instant'});
  const next=captureReadingViewport(root,win,{target:'.learning-content'});
  content.getBoundingClientRect=()=>({top:200});
  restoreReadingViewport(next,root,win);
  assert.deepEqual(calls.at(-2),{left:0,top:1016,behavior:'instant'});
  assert.deepEqual(calls.at(-1),{preventScroll:true});
  assert.equal(attributes['data-reading-focus'],'.learning-content');
});
