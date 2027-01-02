import builtins from './targets.json';
import {createScorer,to16k} from 'pronunciada';

/*
 * German natural variants, supplemental to Pronunciada 1.4.
 * Sources: Duden, Das Aussprachewörterbuch, 7th ed., p. 75 (weak forms);
 * Pronunciada 1.4 German front end and ZIPA token conventions.
 * New variants are added only to compatible, known targets. Existing
 * targets/priors/stress and stored data are never changed. No second scoring
 * run, no score bonuses, and no new whole-word alternatives.
 */
const DE_COMMON=Math.log(.5),DE_MEDIUM=Math.log(.25);
const DE_MAX_ALTS=8;
const DE_RHOTICS=['ʀ','ʁ','r','ɾ'];
const DE_VOWEL=/^[aeiouyæøœɐɑɒɔɘəɛɜɞɤɨɪɯɵɶʉʊʌʏ]/u;
// Exact input phone sequence, followed by extra [index, realization, prior] entries.
// Phones here use ZIPA spelling (IPA's non-syllabic diacritic is not a token).
const DE_WEAK_RULES=new Map([
 ['der', [['d','eːɐ'],[[1,'eɐ',DE_MEDIUM],[1,'ɛɐ',DE_MEDIUM],[1,'ɐ',DE_MEDIUM],[1,'ə',DE_MEDIUM]]]],
 ['er', [['eːɐ'],[[0,'eɐ',DE_MEDIUM],[0,'ɛɐ',DE_MEDIUM],[0,'ɐ',DE_MEDIUM]]]],
 ['mir', [['m','iːɐ'],[[1,'iɐ',DE_MEDIUM],[1,'ɪɐ',DE_MEDIUM],[1,'ɐ',DE_MEDIUM]]]],
 ['dir', [['d','iːɐ'],[[1,'iɐ',DE_MEDIUM],[1,'ɪɐ',DE_MEDIUM],[1,'ɐ',DE_MEDIUM]]]],
 ['wir', [['v','iːɐ'],[[1,'iɐ',DE_MEDIUM],[1,'ɪɐ',DE_MEDIUM],[1,'ɐ',DE_MEDIUM]]]],
 ['ihr', [['iːɐ'],[[0,'iɐ',DE_MEDIUM],[0,'ɪɐ',DE_MEDIUM],[0,'ɐ',DE_MEDIUM]]]],
 ['vor', [['f','oːɐ'],[[1,'oɐ',DE_MEDIUM],[1,'ɔɐ',DE_MEDIUM],[1,'ɔ',DE_MEDIUM]]]],
 ['für', [['f','yːɐ'],[[1,'yɐ',DE_MEDIUM],[1,'ʏɐ',DE_MEDIUM],[1,'ʏ',DE_MEDIUM]]]],
 ['du', [['d','uː'],[[1,'u',DE_COMMON],[1,'ʊ',DE_COMMON],[1,'ə',DE_MEDIUM]]]],
 ['zu', [['ts','uː'],[[1,'u',DE_COMMON],[1,'ʊ',DE_COMMON],[1,'ə',DE_MEDIUM]]]],
 ['sie', [['z','iː'],[[1,'i',DE_COMMON],[1,'ɪ',DE_COMMON],[1,'ə',DE_MEDIUM]]]],
 ['die', [['d','iː'],[[1,'i',DE_COMMON],[1,'ɪ',DE_COMMON]]]],
 ['das', [['d','a','s'],[[1,'ə',DE_COMMON]]]],
 ['des', [['d','eː','s'],[[1,'ə',DE_COMMON]]]],
 ['dem', [['d','eː','m'],[[1,'e',DE_COMMON],[1,'ə',DE_COMMON]]]],
 ['den', [['d','ə','n'],[[1,'e',DE_COMMON]]]],
 ['ein', [['ai','n'],[[0,'ə',DE_COMMON]]]],
 ['es', [['eː','s'],[[0,'ə',DE_COMMON]]]],
 ['ihm', [['iː','m'],[[0,'i',DE_COMMON],[0,'ɪ',DE_COMMON],[0,'ə',DE_MEDIUM]]]],
 ['ihn', [['iː','n'],[[0,'i',DE_COMMON],[0,'ɪ',DE_COMMON],[0,'ə',DE_MEDIUM]]]],
 ['in', [['ɪ','n'],[[0,'ə',DE_COMMON]]]],
 ['nach', [['n','ɑː','x'],[[1,'a',DE_COMMON]]]],
]);
// The following are documented multi-syllable weak forms. Only add the
// changes inside a connected phrase, not as isolated or accentuated words.
// Keep the word's distinguishing nasal/consonant; no whole-word skip.
const DE_MULTI_WEAK_RULES=new Map([
 ['einer',[['ai','n','ə','ʀ'],[[0,'',DE_MEDIUM]]]],
 ['einem',[['ai','n','ə','m'],[[0,'',DE_MEDIUM],[1,'',DE_MEDIUM]]]],
 ['ihren',[['iː','ʀ','ə','n'],[[0,'i',DE_MEDIUM],[0,'ɪ',DE_MEDIUM],[1,'ɐ',DE_MEDIUM]]]],
 ['ihrem',[['iː','ʀ','ə','m'],[[0,'i',DE_MEDIUM],[0,'ɪ',DE_MEDIUM],[1,'ɐ',DE_MEDIUM]]]],
 ['ihnen',[['iː','n','ə','n'],[[0,'i',DE_MEDIUM],[0,'ɪ',DE_MEDIUM],[1,'',DE_MEDIUM]]]],
 ['über',[['yː','b','ə','ʀ'],[[0,'y',DE_MEDIUM],[0,'ʏ',DE_MEDIUM]]]],
 ['werden',[['v','eː','ʀ','d','ə','n'],[[3,'',DE_MEDIUM]]]],
]);
const DE_PREP_CONTEXT=new Set(['an','auf','aus','bei','hinter','in','mit','nach','neben','seit','über','unter','von','vor','zu','zwischen']);
const DE_NASAL_CONTEXT=new Set(['den','ein','einen','in','an','von','ihn']);
const DE_COMMON_FINAL_T=new Set(['machst','ist','sind','nicht','jetzt','hast','bist']);
const DE_EQUIVALENT=new Map([['ai','aɪ'],['aɪ','ai'],['au','aʊ'],['aʊ','au'],['ɑː','aː'],['aː','ɑː']]);
function validDeSpan(word,text){
 const span=word?.char_span;
 return typeof word?.text==='string'&&Array.isArray(span)&&span.length===2&&Number.isInteger(span[0])&&Number.isInteger(span[1])&&span[0]>=0&&span[1]>span[0]&&span[1]<=text.length&&text.slice(span[0],span[1])===word.text?span:null;
}
function expandGermanTarget(target){
 if(target?.format!=='pronunciada-target'||target.version!==1||target.lang!=='de'||typeof target.text!=='string'||!Array.isArray(target.words))return {target,changes:[]};
 const words=target.words,text=target.text,changes=[],slots=new Map();
 function add(slot,ipa,prior,rule){
  const p=slot?.phone;
  if(!p||p.ipa===ipa||!Array.isArray(p.alts)||p.alts.some(a=>!Array.isArray(a)||a.length!==2||typeof a[0]!=='string'||!Number.isFinite(a[1]))||p.alts.some(a=>a[0]===ipa))return;
  const key=slot.wi+'|'+slot.si+'|'+slot.pi;
  const existing=slots.get(key)||[];
  if(p.alts.length+existing.length>=DE_MAX_ALTS||existing.some(x=>x.ipa===ipa))return;
  const c={wi:slot.wi,si:slot.si,pi:slot.pi,word:words[slot.wi].text,from:p.ipa,ipa,prior,rule};
  existing.push(c);slots.set(key,existing);changes.push(c);
 }
 function flat(w,wi){
  if(w?.uncertain!==false||w?.oov!==false||!validDeSpan(w,text)||!Array.isArray(w.syllables)||!w.syllables.length)return null;
  const out=[];
  for(let si=0;si<w.syllables.length;si++){
   const syllable=w.syllables[si];
   if(!Array.isArray(syllable?.phones)||!syllable.phones.length)return null;
   for(let pi=0;pi<syllable.phones.length;pi++){
    const phone=syllable.phones[pi];
    if(typeof phone?.ipa!=='string'||!phone.ipa||typeof phone.nucleus!=='boolean')return null;
    out.push({wi,si,pi,syllable,phone});
   }
   if(syllable.phones.filter(p=>p.nucleus===true).length!==1)return null;
  }
  return out;
 }
 const lists=words.map(flat);
 const spans=words.map(w=>validDeSpan(w,text));
 const adjacent=(a,b)=>a&&b&&a[1]<=b[0]&&/^\s+$/.test(text.slice(a[1],b[0]));
 for(let wi=0;wi<words.length;wi++){
  const w=words[wi],p=lists[wi];if(!p?.length)continue;
  const lower=w.text.toLocaleLowerCase('de');
  const normalCase=w.text!==w.text.toLocaleUpperCase('de');
  const before=wi>0&&adjacent(spans[wi-1],spans[wi]);
  const after=wi+1<words.length&&adjacent(spans[wi],spans[wi+1]);
  const connected=normalCase&&(before||after);
  const knownShape=rule=>rule&&p.length===rule[0].length&&p.every((s,i)=>s.phone.ipa===rule[0][i]);
  const rule=DE_WEAK_RULES.get(lower);
  if(connected&&knownShape(rule)&&w.syllables.length===1&&[null,0].includes(w.syllables[0].stress)){
   for(const [i,ipa,prior] of rule[1])add(p[i],ipa,prior,'weak');
  }
  const multi=DE_MULTI_WEAK_RULES.get(lower);
  if(connected&&before&&after&&knownShape(multi)){
   for(const [i,ipa,prior] of multi[1])add(p[i],ipa,prior,'weak-multisyllable');
  }
  // Strong reductions with a nasal core. The first sound must not be
  // isolated, and the recognized consonant cannot itself be deleted.
  if(connected&&before&&w.syllables.length===1&&[null,0].includes(w.syllables[0].stress)){
   if(['ihm','ihn'].includes(lower)&&knownShape(rule)&&!p[1].phone.alts?.some(a=>a[0]==='')){
    add(p[0],'',DE_MEDIUM,'weak-clitic');add(p[1],p[1].phone.ipa+'̩',DE_MEDIUM,'weak-clitic');
   }
   if(lower==='dem'&&knownShape(rule)&&DE_PREP_CONTEXT.has(words[wi-1].text.toLocaleLowerCase('de'))&&!p[2].phone.alts?.some(a=>a[0]==='')){
    add(p[0],'',DE_MEDIUM,'weak-clitic');add(p[1],'',DE_MEDIUM,'weak-clitic');add(p[2],'m̩',DE_MEDIUM,'weak-clitic');
   }
  }
  // Strong deletion variants only in a documented clitic context; never
  // make an entire word optional or introduce broad deletion combinations.
  if(connected&&after&&w.syllables.length===1&&[null,0].includes(w.syllables[0].stress)){
   if(lower==='ich'&&p.length===2&&p[0].phone.ipa==='ɪ'&&p[1].phone.ipa==='ç')add(p[0],'',DE_MEDIUM,'weak-clitic');
   if(lower==='in'&&p.length===2&&p[0].phone.ipa==='ɪ'&&p[1].phone.ipa==='n')add(p[0],'',DE_MEDIUM,'weak-clitic');
  }
  // Established German/ZIPA realizations, preserving phonemic contrasts.
  for(let i=0;i<p.length;i++){
   const slot=p[i],f=slot.phone,ipa=f.ipa,prev=p[i-1],next=p[i+1];
   const same=DE_EQUIVALENT.get(ipa);if(same)add(slot,same,DE_COMMON,'equivalent');
   if(f.nucleus&&/^[ieouyø]ː$/u.test(ipa)&&slot.syllable.stress===0)add(slot,ipa.slice(0,-1),DE_COMMON,'unstressed-length');
   if(i===p.length-1&&f.nucleus&&['eː','e'].includes(ipa)&&w.syllables.length>1&&lower.endsWith('e')&&[0,null].includes(slot.syllable.stress))add(slot,'ə',DE_COMMON,'final-schwa');
   if(DE_RHOTICS.includes(ipa)){
    for(const rh of DE_RHOTICS)if(rh!==ipa)add(slot,rh,DE_COMMON,'r-variants');
    if(prev?.phone.nucleus&&(!next||!next.phone.nucleus)&&(prev.phone.ipa.endsWith('ː')||prev.phone.ipa==='ə')){
     add(slot,'ɐ',DE_COMMON,'r-vocalization');
     if(!next&&prev.phone.ipa==='ə'&&lower.endsWith('er')){
      add(prev,'ɐ',DE_COMMON,'r-vocalization');
      add(slot,'',DE_COMMON,'r-vocalization');
     }
    }
   }
   if(f.nucleus&&ipa.endsWith('ɐ')&&ipa.length>1){
    const v=ipa.slice(0,-1);
    if(/^(?:[aeiouyøɛɪʊɔʏœɑ]ː?|a[iuɪʊ])$/u.test(v)){
     for(const rh of DE_RHOTICS)add(slot,v+rh,DE_MEDIUM,'r-variants');
    }
   }
   // The model's existing schwa deletion rule, plus explicit syllabic sonorant.
   if(i===p.length-2&&ipa==='ə'&&f.nucleus&&[null,0].includes(slot.syllable.stress)&&/(?:en|em|el)$/u.test(lower)&&['n','m','l'].includes(next?.phone.ipa)){
    add(slot,'',DE_COMMON,'syllabic-sonorant');
    add(next,next.phone.ipa+'̩',DE_COMMON,'syllabic-sonorant');
    if(next.phone.ipa==='m'&&next.phone.alts?.some(a=>a[0]==='n'))add(next,'n̩',DE_MEDIUM,'syllabic-sonorant');
   }
   if(i===p.length-1&&f.nucleus&&/^[nml]̩$/u.test(ipa)&&/(?:en|em|el)$/u.test(lower)&&[null,0].includes(slot.syllable.stress))add(slot,'ə'+ipa[0],DE_COMMON,'syllabic-sonorant');
   if(i===0&&f.nucleus&&DE_VOWEL.test(ipa))add(slot,'ʔ'+ipa,DE_MEDIUM,'glottal-onset');
  }
  const last=p.at(-1),nextFirst=after?lists[wi+1]?.[0]:null;
  if(connected&&DE_COMMON_FINAL_T.has(lower)&&last.phone.ipa==='t'&&p.length>1&&!p.at(-2).phone.nucleus)add(last,'',DE_MEDIUM,'common-final-t');
  if(nextFirst&&!nextFirst.phone.nucleus){
   if(last.phone.ipa==='t'&&p.length>1&&!p.at(-2).phone.nucleus)add(last,'',DE_MEDIUM,'connected-t');
   if(connected&&DE_NASAL_CONTEXT.has(lower)&&last.phone.ipa==='n'&&!last.phone.nucleus){
    const c=nextFirst.phone.ipa;
    if(/^[pbm]/u.test(c))add(last,'m',DE_MEDIUM,'nasal-assimilation');
    if(/^[kg]/u.test(c))add(last,'ŋ',DE_MEDIUM,'nasal-assimilation');
   }
  }
 }
 if(!changes.length)return {target,changes};
 const copy=structuredClone(target);
 for(const c of changes)copy.words[c.wi].syllables[c.si].phones[c.pi].alts.push([c.ipa,c.prior]);
 return {target:copy,changes};
}

// V1.24 audited, reversible lexical corrections. Stored targets, card IDs,
// reference audio and attempt history are NEVER rewritten.
// BEGIN DD_IPA_REVIEW
const DD124_IG=new Set("richtig langweilig zwanzig wichtig regelmäßig billig schwierig stressig traurig ständig dreißig tätig selbstständig günstig zweiundzwanzig fünfundvierzig vierzig fünfundzwanzig witzig nötig ewig wahnsinnig riesig gleichzeitig gegenseitig langfristig fünfunddreißig neunzig achtundzwanzig sonnig ruhig hundertzwanzig übrig zweiundsechzig nervig zufällig völlig einig niedrig zuverlässig vierundzwanzig sechsundvierzig vierhundertachtzig neunhundertzwanzig tausendzweihundertfünfzig siebenundzwanzig neununddreißig zweiundvierzig einundfünfzig dreiundsechzig fünfundachtzig vierundneunzig neunhundertvierundachtzig achttausenddreihundertneunundvierzig siebentausendfünfhundertzweiunddreißig zweiundfünfzigtausenddreihunderteinundfünfzig dreißigtausendzweihundertneunzig tausendvierundzwanzig neunundneunzig einundzwanzig dreiundfünfzig lustig neunhundertfünfzig rechtzeitig hundertneunzig zweihundertfünfzig dreiunddreißig vierunddreißig siebenunddreißig großartig fünfzig siebzehnhundertsechsundfünfzig siebzehnhunderteinundneunzig neunundfünfzig neunzehnhundertsechzig neunzehnhundertsechsundsechzig neunzehnhundertzweiundsiebzig windig vielseitig abhängig schmutzig superwichtig zweiunddreißig wolkig fünfundneunzig weiträumig ungeduldig fleißig zornig vorsichtig notwendig auswendig zuständig".split(' '));
const DD124_KEY='deutsch-drill-v124-lexical-corrections';
let dd124TargetsOn=true;
try{dd124TargetsOn=localStorage.getItem(DD124_KEY)!=='off'}catch{}
function dd124Target(target,enabled=dd124TargetsOn){
 if(!enabled||target?.format!=='pronunciada-target'||target.version!==1||target.lang!=='de'||!Array.isArray(target.words))return target;
 let copy=null;
 for(const [wi,w] of target.words.entries()){
  if(!w||w.uncertain!==false||w.oov!==false||!validDeSpan(w,target.text)||!Array.isArray(w.syllables)||w.alternatives?.length)continue;
  const phones=w.syllables.flatMap(s=>s.phones||[]);
  if(!phones.length||w.syllables.some(s=>!Array.isArray(s.phones)||s.phones.filter(p=>p.nucleus===true).length!==1)||phones.some(p=>typeof p.ipa!=='string'||!Array.isArray(p.alts)))continue;
  const shape=phones.map(p=>p.ipa).join('|'),word=w.text,lower=word.toLocaleLowerCase('de');
  let action=null;
  // Exact lexical spelling and exact old reference shape, not global phoneme replacements.
  if(lower==='tun'&&shape==='t|j|uː|n'&&w.syllables.length===1)action='tun';
  else if(word==='Uni'&&shape==='yː|n|iː'&&w.syllables.length===2&&(w.char_span[0]>0||target.text.trim()==='Uni'))action='uni';
  else if(word==='Lust'&&shape==='l|uː|s|t')action='lust';
  else if(word==='Bus'&&shape==='b|uː|s')action='bus';
  else if(word==='Weg'&&shape==='v|ɛ|k'&&(w.char_span[0]>0||target.text.trim()==='Weg'))action='weg';
  else if(word==='Sommer'&&shape==='s|ɔ|m|ə|ʀ')action='sommer';
  else if(word==='Sport'&&shape==='ʃ|p|oːɐ|t'&&w.syllables.length===1)action='sport';
  else if(lower==='vielleicht'&&shape==='f|iː|l|ai|ç|t'&&w.syllables[0].stress===0&&!phones[1].alts.some(a=>a[0]==='ɪ')&&phones[1].alts.length<DE_MAX_ALTS)action='vielleicht';
  else if(DD124_IG.has(lower)&&phones.length>=2&&phones.at(-2).ipa==='ɪ'&&phones.at(-1).ipa==='k'&&!phones.at(-1).nucleus)action='ig';
  if(!action)continue;
  copy??=structuredClone(target);
  const x=copy.words[wi],ps=x.syllables.flatMap(s=>s.phones);
  const replace=(p,ipa,alts=[])=>{p.ipa=ipa;p.alts=alts};
  if(action==='tun')x.syllables[0].phones.splice(1,1);
  if(action==='uni'){replace(ps[0],'ʊ');replace(ps[2],'i');x.syllables[0].stress=1;x.syllables[1].stress=0}
  if(action==='lust'||action==='bus')replace(ps[1],'ʊ');
  if(action==='weg')replace(ps[1],'eː');
  if(action==='sommer')replace(ps[0],'z',[['s',Math.log(.25)]]);
  if(action==='sport'){
   replace(ps[2],'ɔ');const r={...ps[3],ipa:'ʀ',nucleus:false,alts:[['ʁ',Math.log(.5)],['r',Math.log(.5)],['ɾ',Math.log(.5)]]};
   x.syllables[0].phones.splice(3,0,r);
  }
  if(action==='vielleicht')ps[1].alts.push(['ɪ',Math.log(.5)]);
  if(action==='ig'){const p=ps.at(-1);replace(p,'ç',[['k',Math.log(.5)],...p.alts.filter(a=>a[0]!=='k'&&a[0]!=='ç')].slice(0,DE_MAX_ALTS))}
 }
 return copy||target;
}
const DD124_DISPLAY=new Map([
 ['hotel',[['ˈhoːtəl'],'hoˈtɛl']],
 ['hotels',[['ˈhoːtəls'],'hoˈtɛls']],
 ['hotelzimmer',[['ˈhoːtəltsˌɪmɐ'],'hoˈtɛlˌtsɪmɐ']],
 ['der',[['dɛʁ','ˈdɛʁ'],'deːɐ̯']],
 ['etwas',[['ˈɛtvaːs'],'ˈɛtvas']],
 ['vor',[['ˈfɔʁ','fɔʁ'],'foːɐ̯']],
 ['kurs',[['ˈkuːʁs','kuːʁs'],'kʊʁs']],
 ['wochenende',[['ˈvɔxənəndə'],'ˈvɔxənˌʔɛndə']],
 ['nächste',[['ˈnɛçstə'],'ˈnɛːçstə']],
 ['nächsten',[['ˈnɛçstən'],'ˈnɛːçstən']],
 ['nächstes',[['ˈnɛçstəs'],'ˈnɛːçstəs']],
 ['nächster',[['ˈnɛçstɐ'],'ˈnɛːçstɐ']],

 ['natürlich',[['naːtˈyːʁlɪç'],'naˈtyːɐ̯lɪç']],
 ['gehört',[['ɡəhˈœʁt','gəhˈœʁt','ɡəˈhœʁt'],'ɡəˈhøːɐ̯t']],
 ['dafür',[['daːfˈyːʁ'],'daˈfyːɐ̯']],
 ['danach',[['danˈax','daˈnax'],'daˈnaːx']],
 ['werden',[['ˌvɛʁdən','ˈvɛʁdən'],'ˈveːɐ̯dən']],
 ['vierzehn',[['ˈfiːʁtseːn'],'ˈfɪʁtseːn']],
 ['viertel',[['ˈfiːʁtəl'],'ˈfɪʁtəl']],
 ['hallo',[['ˈhaloː'],'haˈloː']],
 ['büro',[['ˈbyːʁoː'],'byˈʁoː']],
 ['kaputt',[['ˈkapʊt'],'kaˈpʊt']],
 ['uni',[['ˈuːniː','ˈuːni','yːˈniː'],'ˈʊni']],
 ['weg',[['ˈvɛk','vɛk'],'veːk']],
 ['bus',[['buːs','ˈbuːs'],'bʊs']],
 ['lust',[['ˈluːst','luːst'],'ˈlʊst']],
 ['tun',[['ˈtjuːn','tjuːn'],'tuːn']],
]);
function dd124Display(item){
 const original=typeof item?.ipa==='string'?item.ipa:'';
 if(!item||item.target?.text!==item.text||!Array.isArray(item.target.words))return original;
 if(!original.trim()){
  if(item.id==='8b0a4095-4cd8-4586-80ce-fe82f39faaf2'&&item.text==='Mein Schulranzen ist blau.')return 'maɪn ˈʃuːlˌʁantsən ɪst blaʊ';
  if(item.id==='6a9c5302-047e-4f3d-9ff8-6678fb48ea77'&&item.text==='Ehrenamtliche Schülerpaten')return 'ˈeːʁənˌʔamtlɪçə ˈʃyːlɐˌpaːtən';
  return original;
 }
 const ts=original.trim().split(/\s+/),ws=item.target.words;
 if(ts.length!==ws.length){
  // The exact audited card has a split rendering of Wellnesshotel.
  if(item.id==='nwn-b11-b1-003-00'&&item.text.includes('im Hotel erholen')&&(original.match(/ˈhoːtəl/g)||[]).length===1)return original.replace('ˈhoːtəl','hoˈtɛl');
  return original;
 }
 let changed=false;
 for(let i=0;i<ws.length;i++){
  const w=ws[i],lower=w.text.toLocaleLowerCase('de');if(!validDeSpan(w,item.text))continue;
  const rule=DD124_DISPLAY.get(lower);if(!rule||!rule[0].includes(ts[i]))continue;
  if(['weg','uni','bus'].includes(lower)&&(w.text!==({weg:'Weg',uni:'Uni',bus:'Bus'})[lower]||(lower!=='bus'&&w.char_span[0]===0&&item.text.trim()!==w.text)))continue;
  ts[i]=rule[1];changed=true;
 }
 return changed?ts.join(' '):original;
}
function dd124WordIPA(w){
 return w.syllables.map(s=>(s.stress===1?'ˈ':s.stress===2?'ˌ':'')+s.phones.map(p=>p.ipa).join('')).join('');
}
// END DD_IPA_REVIEW

// V1.25: independently sourced STANDARD surface readings, only diagnostic.
// The production scorer stays calibrated to V1.24; recordings/history are untouched.
// Exact audited lexical whitelist + shape guard: no global phonetic replacement.
const DD125_ER=new Set("aber abteilungsleiter aller alster altenpfleger alter amphitheater anders anfänger angenehmer anrufbeantworter anrufer arbeiter arbeitnehmer arbeitszimmer armer aufeinander ausdauer auslandssemester autofahrer außer badezimmer bechern begeistert besonders besser besserer besucher bewohner bilder bildern billiger brandenburger bruder burgtheater bäcker bücher büchern bürger computer computern containern cooler dahinter darsteller darüber dauern dauert deiner dezember dieser durcheinander dörfern echter effektiver eher eigener eimer einander einer einfacher einhundert einiger elektriker eltern emmentaler enger entspannter entweder erinnern erinnert erleichtert erster erzieher eröffnungsfeier eu-ländern euer extra-zimmer fahrkartenschalter fahrräder fairer fehler fehlern feier feiern feiert felder fenster fernseher fieber flexibler flieger flugbegleiter flüssiger freier früher fächer fächern gastgeber gedauert gefeiert gefördert gegenüber gekleckert gekümmert genauer geschirrspüler geschwister geschäftspartner geschäftspartnern gespeichert gestern gewandert gewitter gewittern geändert geärgert gläser gläsern großer größer guter hamburger hausmeister hausnummer helfer herstellers hinter hoher hotelzimmer hundert hunger häufiger häuser häusern höhenmeter höhenmetern höher hörer ihrer immer interessanter internationaler interviewer italiener jahrhundert jeder kaffeehäuser kalender keiner kellner kieler kilometer kinder kindern kinobesucher kitesurfer kleiner klettern koffer kopfhörer krankenpfleger krankenschwester kursleiter kurzer körper körpers kühler kümmern kümmert künstler kürzer lager lagerhäuser lagerhäusern langsamer lautsprecher lecker lehrer lehrern leichter leider leipziger leiser leitungswasser lernkoffer lieber lieblingsfächer lieblingslieder lieblingsschauspieler lieder liedern lockert lustiger länder ländern länger längerer maler malern mallehrer mauer meiner milder mistwetter mitarbeiter mitarbeitern miteinander mitglieder mobiler motorräder musiker mutter mäßiger nebeneinander nervöser neuer niedriger nummer nüchtern oder offener opern ordner partner partners passwörter persönlicher plätschert praktischer pullover pünktlicher quadratmeter regelmäßiger reiseführer richtiger ritter roboter roter ruhiger sauber sauer schalter schaufenstern schauspieler schietwetter schildern schlafzimmer schließfächer schneller schreiner schulfächer schwacher schwerer schwester schwestern schwieriger schöner schüchtern schüler schülern schülers sechster segelschüler seiner semester september sicher sicherer siebenhundert sinfonieorchester sommer sondern spannender speicher spieler sportlern später stadtführer starker super superteuer surfer sänger tagsüber taxifahrer teenager telefonnummer teller tellern teuer teurer theater tierbilder tochter toller traumwetter täler ufer umweltfreundlicher unser unserer unsicher unter unternehmer urlaubern vater verbessern verbessert verkäufer vermieter verzögert verändern verändert vieler vorleser vorsitzender wandern wandert wasser weiter weiterer weiterwandern welcher weniger westlicher wetter wichtiger wichtigster wieder winter woanders wohnzimmer worüber wunder wundert wärmer wörter zimmer zimmern zuhörer zweihundert zweitausendfünfhundert zweiter ähnlicher älter ämtern ändern ändert ärger ärgern öfter öfters über übers".split(' '));
const DD125_E=new Set("abende abendkasse abstrakte adresse aktuelle alle alleine alleinerziehende allgemeinere alte alternative andere angebote anhaltende anschlussflüge anschlussstelle anzeige apfelsaftschorle apotheke arbeite arbeitsgruppe arbeitsplätze arbeitsschritte arbeitsstelle arme atmosphäre aufgabe auftritte aufträge ausflüge ausnahme aussprache auszüge badestrände bahnhofshalle bankkarte barkasse baustelle bedürfnisse beginne begriffe beide beispiele bekannte bekomme benutzername bequeme berate berge berichtete berufsschule berühmte bespreche bessere beste bestellte bestimmte besuche betreue betriebe beute bewege bezahlbare billige biologe bitte bleibe blicke blumenstraße bluse blöde boote brauche brauchte brille bringe brote brüllte buche buchmesse bunte bushaltestelle busse böse bühne checke computeranlage coole dachte danke deine denke deutsche deutschkenntnisse diese dieselbe dinge dokumente dritte drucke durchsage durchschnittliche durfte dürfte ecke ehrenamtliche eigene eile eine einfache einige einkaufsstraße einzelne einzige elbe elegante empfehle ende engagiere entdeckte entscheidungsprozesse entschuldige entspanne erinnerte erkenntnisse erkläre erklärte erlebe erledige erste erwachsene erzähle espressokanne esse eure europäische ewige fabrikgelände fahre fahrgäste fahrkarte fahrradrundreise familie fange fantasie-geschichte farbe feinde felsberge feste festere festival-gelände filme finde fingerabdrücke flasche fliege fluggäste fläche formulare fortschritte fotoapparate fotografiere frage fragerunde fragte französische frauenstraße freie freiwillige fremdsprache freude freue freunde freundliche frische frösche früchte frühstücke fußballschuhe fußgängerzone fälle fände fühle fürchte füße ganze garage gartenfreunde gebe gebäude geehrte gefühle gehe gehöre gehörte geldbörse gemeinsame gemälde gemüse gerade geregelte gerne geräte gesamtschule geschenke geschichte geschäfte gespräche getränke gewisse gitarre glaube gleiche glücklicherweise goldene grade greifzange grenze großbaustelle große grundschule gruppe größere gründe grüne grüße gurke gute gäbe gäste haare habe halbe halle halte haltestelle handschuhe hase hatte hauptsache hausaufgabe hausbesuche hause heiße helfe hellbraune heute heutzutage hilfe hinfahre hinkomme historische hitze hoffe hohe hole holte hose hunde hygiene hätte höre hörte ideale ihre instrumente interessante interessanteste interesse irgendeine jacke jahre jede jogge joggingschuhe jugendherberge jugendliche junge kaffeemaschine kalte kampagne kanadische kannte kaputte karlsstraße karriere karte kasse katastrophe katze kaufe kaufte keine kekse kenne kette kindergeburtstage kinofilme kirche klasse kleine kleinere klügere kneipe koche kollege komme komplette kompromisse konnte kontinente kontrolle konzerte kostenlose kranke kredithöhe kreditkarte kriege krise kulturangebote kunde kunsthalle kunsthistorische kunstprojekte kunstwerke kurse kurze kältere käse köche könnte küche kühe kühlschränke kümmere lachte lade lage lampe lange langweilige lasse laufe laune laute lebe lehre lehrkräfte lehrstelle leibliche leise lerne lernende lese letzte leute liebe lustige längere längste löwe mache mai-woche male manche marke maschine medikamente mehrere meine melde menge messegelände methode miete minute missverständnisse mitte mode moderne monate monatliche musikschule musste märkte möchte müde müllerstraße mündliche müsste nachspeise nachteile name nationalpark-informationsstelle naturhistorische negative nehme nette neue niederlande niedrigere nordseeschule normale normalerweise norwegische note nutze nächste nächte nähe ohne organisiere orte ottohalle papiere parkplätze passagiere passende pate pause pendle perfekte pflanze pflegekräfte pläne plätze populäre poste postzentrale praktische preise private probe probiere probleme produkte programme programmpunkte projekte prüfe punkte quelle rannte rate realistische recherchiere rechte regenjacke regionale reihe reise reisegruppe reportage reserviere richtige riesengroße riesige ringstraße rolle rote rufe ruhe runde räume römerspiele rückseite sache sagte salbe schade schaffe schalte schaue schauspielerische schiffe schlafe schlage schlechte schlimme schokolade schorle schreibe schreibtischlampe schuhe schulausflüge schule schulkantine schulklasse schultüte schwache schwierige schwimme schwäche schätze schöne schönere schönste segelboote segle sehe seine seite sekunde seminare serie singe sinne sinnvolle sitze sitzplätze solche sollte sommerbluse sonne sonnenbrille sorge soziale spannende spare speisekarte spiele sporthalle sportmesse sportschuhe sprache sprachkenntnisse sprachschule spreche stadtgeschichte stadthalle stadtmitte stammte starke statue stecke stehe stehplätze stelle stellte stimme strafe straße strecke strände studie studiere studierende stunde städte störe suche superklasse superschöne suppe surfe surfer-freunde szene sächsische säfte sätze tage tanze tasche tausch-familie teile telefoniere telefonische termine teure texte themenbereiche themenwoche tiefstwerte tiere tolle tomate tomatensauce tonhalle tore traditionelle trainiere transportiere traurige treffe treppe trinke trompete träume tüte umfrage umwelt-messe umweltfeindlichste umweltfrage umweltfreundliche unendliche unfälle unnötige unsere unterhalte unterschiede unterschiedliche untersuche urlaube verbinde verdiene vergleiche verkaufe vermisse vermute verrückte verschiedene versichertenkarte versicherungskarte verstehe versuche verträge viele viertelstunde violine vorhersage vorne vorschläge vorsätze vorteile wanderschuhe wanderwege ware warme warte wartete waschmaschine webseite wege weibliche weinberge weise weitere welche weltweite wenige werbetexte werde werke werte wertvolle wichtige wichtigste wiederhole wiese winterjacke witze witzige woche wochenende wochenmitte wochentage wohne wohngebäude wolkendecke wollte worte wunde wunderbare wunderschöne wurde wusste wäre wünsche würde würste wüste zahle zahlreiche zeige zeigte zeugnisse ziehe ziele zug-geschichte zugfahrkarte zuhause zunge zurückkomme zweite zweitgrößte zähle züge älteste ärzte öffentliche übe überlegte überprüfte übersetze".split(' '));
function dd125Standard(t){
 if(t?.format!=='pronunciada-target'||t.version!==1||t.lang!=='de'||!Array.isArray(t.words))return {target:t,changes:[]};
 let out=null;const changes=[];
 for(const [wi,w] of t.words.entries()){
  if(w?.uncertain!==false||w?.oov!==false||!validDeSpan(w,t.text)||!Array.isArray(w.syllables)||w.syllables.length<2||!Array.isArray(w.alternatives)||w.alternatives.length)continue;
  const s=w.syllables.at(-1),ps=s.phones,l=w.text.toLocaleLowerCase('de');
  if(s.stress!==0||!Array.isArray(ps)||ps.filter(p=>p.nucleus===true).length!==1)continue;
  let rule=null,index=-1;
  if(DD125_ER.has(l)){
   const suffix=l.endsWith('er')?'':l.endsWith('ern')?'n':l.endsWith('ers')?'s':l.endsWith('ert')?'t':null;
   if(suffix!==null){index=ps.findIndex((p,i)=>p.ipa==='ə'&&p.nucleus&&p.alts?.some(a=>a[0]==='ɐ')&&DE_RHOTICS.includes(ps[i+1]?.ipa)&&ps[i+1].nucleus===false&&ps.slice(i+2).map(p=>p.ipa).join('|')===suffix);if(index>=0)rule='er';}
  }
  if(!rule&&DD125_E.has(l)&&['eː','e'].includes(ps.at(-1)?.ipa)&&ps.at(-1).nucleus&&ps.at(-1).alts?.some(a=>a[0]==='ə')){rule='e';index=ps.length-1;}
  if(!rule)continue;
  out??=structuredClone(t);const nw=out.words[wi],np=nw.syllables.at(-1).phones;
  const old=dd124WordIPA(w);
  if(rule==='er'){
   // A coherent single-vowel reading, not independent substitutions that can
   // accidentally accept plain schwa without r. Keep the existing reading as a full-word variant.
   nw.alternatives.push(structuredClone(w.syllables));
   np[index]={...np[index],ipa:'ɐ',alts:[],length:null};np.splice(index+1,1);
  }else{
   // For verified unstressed -e words, the standard diagnostic target is schwa.
   np[index]={...np[index],ipa:'ə',alts:[],length:null};
  }
  changes.push({wi,word:w.text,rule,old,standard:dd124WordIPA(nw)});
 }
 return {target:out||t,changes};
}


// V1.26: additive, corpus-wide, language- and context-guarded regional variants.
// Applied at runtime for every profile. All stored targets and scores remain intact.
// No score boosts, no extra scoring pass, no general consonant-confusion rules.
const DD126_KEY='deutsch-drill-v126-standard-variants';
let dd126VariantsOn=true;
try{dd126VariantsOn=localStorage.getItem(DD126_KEY)!=='off'}catch{}
const DD126_IG_MORE=new Set('eilig fertig hungrig wenig sechsundsiebzig fünfundsechzigtausendzweihunderteinundsiebzig hallig leipzig venedig'.split(' '));
const DD126_IG_INTERNAL=new Set('wichtigste wichtigsten wichtigster wenigstens sehenswürdigkeiten arbeitslosigkeit schwierigkeiten fähigkeiten einundzwanzigsten geschwindigkeit neuigkeiten schwierigkeit sechzigsten siebenundzwanzigsten tätigkeit unabhängigkeit zuverlässigkeit zwanzigsten'.split(' '));
const DD126_CH=new Map([['chemie',['ç','k','x','ʃ']],['chemikerin',['ç','k','x','ʃ']],['chemiker',['ç','k','x','ʃ']],['china',['ç','k','x']],['chinesisch',['ç','k','x']],['chinese',['ç','k','x']],['chinesen',['ç','k','x']],['chinesin',['ç','k','x']]]);
// Regional unvoiced initial s is accepted only for an existing z target or
// this short reviewed list of German words with a voiced standard onset.
const DD126_S_VOICED=new Set('sommerbluse sommerfestival sommer sonne sonntag'.split(' '));
const DD126_S_NAMES=new Set('saalfeld salomon simic simon sokolowski sophia'.split(' '));
const DD126_SHORT_VOWELS=new Set(['a','ɑ','ɛ','ɪ','ʊ','ɔ','œ','ʏ']);
const DD126_STOP=new Set(['b','p','g','k','d','t']);
function dd126Expand(target,enabled=dd126VariantsOn){
 if(!enabled||target?.format!=='pronunciada-target'||target.version!==1||target.lang!=='de'||!Array.isArray(target.words))return {target,changes:[]};
 let out=null;const changes=[];
 for(const [wi,w] of target.words.entries()){
  if(w?.uncertain!==false||w?.oov!==false||!validDeSpan(w,target.text)||!Array.isArray(w.syllables)||!w.syllables.length)continue;
  if(w.syllables.some(s=>!Array.isArray(s.phones)||s.phones.filter(p=>p.nucleus===true).length!==1||s.phones.some(p=>typeof p.ipa!=='string'||!p.ipa||!Array.isArray(p.alts)||p.alts.some(a=>!Array.isArray(a)||a.length!==2||typeof a[0]!=='string'||!Number.isFinite(a[1])))))continue;
  const p=w.syllables.flatMap((s,si)=>s.phones.map((phone,pi)=>({phone,si,pi,s}))),word=w.text,l=word.toLocaleLowerCase('de');
  const dest=x=>{out??=structuredClone(target);return out.words[wi].syllables[x.si].phones[x.pi]};
  function add(x,ipa,rule,prior=DE_COMMON){
   if(!x)return;const q=out?out.words[wi].syllables[x.si].phones[x.pi]:x.phone;
   if(q.ipa===ipa||q.alts.some(a=>a[0]===ipa)||q.alts.length>=DE_MAX_ALTS)return;
   dest(x).alts.push([ipa,prior]);changes.push({wi,si:x.si,pi:x.pi,word,from:q.ipa,ipa,rule,kind:'alt'});
  }
  function actual(x){return out?out.words[wi].syllables[x.si].phones[x.pi]:x.phone}
  const last=p.at(-1),pre=p.at(-2),first=p[0];
  // Final -ig (including explicitly reviewed place names). Do not apply to
  // Schurig or arbitrary proper names, Teig, Steig, etc., and never to -ig + vowel.
  const finalIG=DD124_IG.has(l)||DD126_IG_MORE.has(l)||/^(?:ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun)und(?:zwanzig|dreißig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig)$/u.test(l);
  if(finalIG&&l.endsWith('ig')&&pre?.phone.ipa==='ɪ'&&pre.phone.nucleus&&['ç','k'].includes(last.phone.ipa)&&!last.phone.nucleus)add(last,last.phone.ipa==='ç'?'k':'ç','ig-final');
  if(DD126_IG_INTERNAL.has(l)&&/ig(?:st\w*|keit\w*)$/u.test(l)){
   const hits=p.filter((x,i)=>i>0&&i+1<p.length&&p[i-1].phone.ipa==='ɪ'&&p[i-1].phone.nucleus&&['ç','k'].includes(x.phone.ipa)&&!x.phone.nucleus&&['s','k'].includes(p[i+1].phone.ipa));
   if(hits.length===1){const x=hits[0];add(x,x.phone.ipa==='ç'?'k':'ç','ig-before-suffix');}
  }
  // Initial ch is lexical. Never generalise to Buch, machen, ich or Chef.
  const ch=DD126_CH.get(l);
  if(ch&&first&&!first.phone.nucleus){
   if(l==='china'&&p.map(x=>x.phone.ipa).join('|')==='tʃ|iː|n|a'&&w.alternatives?.length===0){const q=dest(first);q.ipa='ç';changes.push({wi,si:first.si,pi:first.pi,word,from:'tʃ',ipa:'ç',rule:'china-primary',kind:'primary'});}
   if(ch.includes(actual(first).ipa))for(const variant of ch)add(first,variant,'ch-lexical');
  }
  if(!DD126_S_NAMES.has(l)&&/^s[aeiouyäöü]/u.test(l)&&first.phone.ipa==='z'&&!first.phone.nucleus)add(first,'s','s-initial-regional');
  if(DD126_S_VOICED.has(l)&&first.phone.ipa==='s'&&!first.phone.nucleus)add(first,'z','s-initial-regional');
  // Diphthong notation/realization: guarded by German eu/äu spelling.
  for(const [i,x] of p.entries()){
   const ph=x.phone,prev=p[i-1],next=p[i+1];
   if(ph.nucleus&&/(?:eu|äu)/u.test(l)&&['ɔɪ','ɔʏ'].includes(ph.ipa))add(x,ph.ipa==='ɔɪ'?'ɔʏ':'ɔɪ','eu-diphthong');
   if(ph.nucleus&&l.includes('ä')&&ph.ipa==='ɛː')add(x,'eː','ae-long-regional');
   if(DE_RHOTICS.includes(ph.ipa)&&!ph.nucleus&&prev?.phone.nucleus&&DD126_SHORT_VOWELS.has(prev.phone.ipa)&&(!next||!next.phone.nucleus)&&!ph.alts.some(a=>a[0]==='ɐ')&&/r/u.test(l))add(x,'ɐ','r-short-coda');
   // Duden explicitly documents this r realization in Luxembourg/East Belgium.
   if(['sport','hart'].includes(l)&&DE_RHOTICS.includes(ph.ipa)&&!ph.nucleus&&prev?.phone.nucleus&&DD126_SHORT_VOWELS.has(prev.phone.ipa)&&next?.phone.ipa==='t'&&i===p.length-2)add(x,'x','r-rhenish',DE_MEDIUM);
  }
  // Normal connected speech: nasal assimilation only after one labial/velar stop,
  // only when the previous rule already permits syncope, never delete another sound.
  if(l.endsWith('en')&&w.syllables.length>1&&last.phone.ipa==='n'&&!last.phone.nucleus&&pre?.phone.ipa==='ə'&&pre.phone.nucleus&&pre.s.stress===0&&pre.phone.alts.some(a=>a[0]==='')&&last.phone.alts.some(a=>a[0]==='n̩')){
   const c=p.at(-3)?.phone.ipa,older=p.at(-4)?.phone.ipa;
   if(!DD126_STOP.has(older)&&['b','p','g','k'].includes(c))add(last,['b','p'].includes(c)?'m̩':'ŋ̩','syllabic-nasal-assimilation');
  }
 }
 return {target:out||target,changes};
}

// V1.29.3: Whole-word pronunciations are paired with the exact lexical
// reference. The list is deliberately restricted to non-contrastive,
// documented dictionary readings; ambiguous homographs are NOT generalized.
// Source: Pronunciada 1.4 German lexicon (ipa-dict de, MIT, open-dict-data),
// with Pension entries from Duden Aussprachewörterbuch (Pension).
// No stored card, sound, setting, history or link is rewritten.
/*
 * ipa-dict lexical data subset, MIT License
 * Copyright (c) 2016 dohliam
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
const DD1293_LEX = new Map(Object.entries({"abhängig":[[[1,"a p"],[2,"h ɛ"],[0,"ŋ ɪ k"]],[[1,"a p"],[2,"h ɛ"],[0,"ŋ ɪ ç"]]],"achtundzwanzig":[[[1,"a x"],[0,"t ʊ n t"],[2,"ts v a n"],[0,"ts ɪ k"]],[[1,"a x"],[0,"t ʊ n t"],[2,"ts v a n"],[0,"ts ɪ ç"]]],"aktuell":[[[0,"a k"],[0,"t uː"],[1,"ɛ l"]],[[0,"a k"],[0,"t uː"],[1,"ʔ ɛ l"]]],"aktuelle":[[[0,"a k"],[0,"t uː"],[1,"ɛ"],[0,"l eː"]],[[0,"a k"],[0,"t uː"],[1,"ʔ ɛ"],[0,"l eː"]]],"aktuellen":[[[0,"a k"],[0,"t uː"],[1,"ɛ"],[0,"l ə n"]],[[0,"a k"],[0,"t uː"],[1,"ʔ ɛ"],[0,"l ə n"]]],"anfragen":[[[1,"a n"],[2,"f ʀ ɑː"],[0,"g ə n"]],[[1,"a n"],[2,"f ʀ ɑː"],[0,"g ŋ̩"]]],"angezogen":[[[1,"a n"],[0,"g ə"],[2,"ts oː"],[0,"g ə n"]],[[1,"a n"],[0,"g ə"],[2,"ts oː"],[0,"g ŋ̩"]]],"arbeitslosigkeit":[[[1,"a ʀ"],[0,"b ai ts"],[0,"l oː"],[0,"z ɪ k"],[0,"k ai t"]],[[1,"a ʀ"],[0,"b ai ts"],[0,"l oː"],[0,"z ɪ ç"],[0,"k ai t"]]],"aufgegeben":[[[1,"au f"],[0,"g ə"],[2,"g eː"],[0,"b ə m"]],[[1,"au f"],[0,"g ə"],[2,"g eː"],[0,"b ə n"]]],"aussteigen":[[[1,"au s"],[2,"ʃ t ai"],[0,"g ə n"]],[[1,"au s"],[2,"ʃ t ai"],[0,"g ŋ̩"]]],"auswendig":[[[1,"au"],[2,"s v ɛ n"],[0,"d ɪ k"]],[[1,"au"],[2,"s v ɛ n"],[0,"d ɪ ç"]]],"balkon":[[[0,"b a l"],[1,"k oː n"]],[[0,"b a l"],[1,"k ɔ̃ː"]]],"bedanken":[[[0,"b ə"],[1,"d a ŋ"],[0,"k ə n"]],[[0,"b ə"],[1,"d a ŋ"],[0,"k ŋ̩"]]],"begeben":[[[0,"b ə"],[1,"g eː"],[0,"b ə m"]],[[0,"b ə"],[1,"g eː"],[0,"b ə n"]]],"beigetragen":[[[1,"b ai"],[0,"g ə"],[2,"t ʀ ɑː"],[0,"g ə n"]],[[1,"b ai"],[0,"g ə"],[2,"t ʀ ɑː"],[0,"g ŋ̩"]]],"bergen":[[[1,"b ɛ ʀ"],[0,"g ə n"]],[[1,"b ɛ ʀ"],[0,"g ŋ̩"]]],"beschreiben":[[[0,"b ə"],[1,"ʃ ʀ ai"],[0,"b ə m"]],[[0,"b ə"],[1,"ʃ ʀ ai"],[0,"b ə n"]]],"billig":[[[1,"b ɪ"],[0,"l ɪ k"]],[[1,"b ɪ"],[0,"l ɪ ç"]]],"bleiben":[[[1,"b l ai"],[0,"b ə m"]],[[1,"b l ai"],[0,"b ə n"]]],"chance":[[[0,"ʃ a ŋ s"]],[[0,"ʃ ɑ̃ː s"]]],"chancen":[[[1,"ʃ a ŋ"],[0,"s ə n"]],[[1,"ʃ ɑ̃ː"],[0,"s ə n"]]],"diät":[[[0,"d iː"],[1,"ɛː t"]],[[0,"d iː"],[1,"ʔ ɛː t"]]],"dreiundfünfzig":[[[1,"d ʀ ai"],[0,"ʔ ʊ n t"],[2,"f ʏ n f"],[0,"ts ɪ k"]],[[1,"d ʀ ai"],[0,"ʔ ʊ n t"],[2,"f ʏ n f"],[0,"ts ɪ ç"]]],"dreiundsechzig":[[[1,"d ʀ ai"],[0,"ʔ ʊ n t"],[2,"z ɛ ç"],[0,"ts ɪ k"]],[[1,"d ʀ ai"],[0,"ʔ ʊ n t"],[2,"z ɛ ç"],[0,"ts ɪ ç"]]],"dreißig":[[[1,"d ʀ ai"],[0,"s ɪ k"]],[[1,"d ʀ ai"],[0,"s ɪ ç"]]],"eben":[[[1,"eː"],[0,"b ə n"]],[[1,"eː"],[0,"b ə m"]]],"eilig":[[[1,"ai"],[0,"l ɪ k"]],[[1,"ai"],[0,"l ɪ ç"]]],"einig":[[[1,"ai"],[0,"n ɪ k"]],[[1,"ai"],[0,"n ɪ ç"]]],"einundfünfzig":[[[1,"ai n"],[0,"ʔ ʊ n t"],[2,"f ʏ n f"],[0,"ts ɪ k"]],[[1,"ai n"],[0,"ʔ ʊ n t"],[2,"f ʏ n f"],[0,"ts ɪ ç"]]],"einundzwanzig":[[[1,"ai"],[0,"n ʊ n t"],[2,"ts v a n"],[0,"ts ɪ k"]],[[1,"ai"],[0,"n ʊ n t"],[2,"ts v a n"],[0,"ts ɪ ç"]]],"einundzwanzigsten":[[[1,"ai n"],[0,"ʔ ʊ n t"],[1,"ts v a n"],[0,"ts ɪ k"],[0,"s t ə n"]],[[1,"ai n"],[0,"ʔ ʊ n t"],[1,"ts v a n"],[0,"ts ɪ ç"],[0,"s t ə n"]]],"engagement":[[[0,"ɑ̃"],[0,"g a"],[0,"ʒ ə"],[1,"m ɑ̃ː"]],[[0,"ɑ̃"],[0,"g a ʒ"],[1,"m ɑ̃ː"]]],"erleben":[[[0,"ɛ ʀ"],[1,"l eː"],[0,"b ə m"]],[[0,"ɛ ʀ"],[1,"l eː"],[0,"b ə n"]]],"eventuell":[[[0,"eː"],[0,"v ɛ n"],[0,"t uː"],[1,"ɛ l"]],[[0,"eː"],[0,"v ɛ n"],[0,"t uː"],[1,"ʔ ɛ l"]]],"ewig":[[[1,"eː"],[0,"v ɪ k"]],[[1,"eː"],[0,"v ɪ ç"]]],"farben":[[[1,"f a ʀ"],[0,"b ə m"]],[[1,"f a ʀ"],[0,"b ə n"]]],"fertig":[[[1,"f ɛ ʀ"],[0,"t ɪ k"]],[[1,"f ɛ ʀ"],[0,"t ɪ ç"]]],"festlegen":[[[1,"f ɛ s t"],[2,"l eː"],[0,"g ə n"]],[[1,"f ɛ s t"],[2,"l eː"],[0,"g ŋ̩"]]],"fleißig":[[[1,"f l ai"],[0,"s ɪ k"]],[[1,"f l ai"],[0,"s ɪ ç"]]],"folgen":[[[1,"f ɔ l"],[0,"g ə n"]],[[1,"f ɔ l"],[0,"g ŋ̩"]]],"fragen":[[[1,"f ʀ ɑː"],[0,"g ə n"]],[[1,"f ʀ ɑː"],[0,"g ŋ̩"]]],"frühstücken":[[[1,"f ʀ yː"],[2,"ʃ t ʏ"],[0,"k ə n"]],[[1,"f ʀ yː"],[2,"ʃ t ʏ"],[0,"k ŋ̩"]]],"fähigkeiten":[[[1,"f ɛː"],[0,"ɪ k"],[0,"k ai"],[0,"t ə n"]],[[1,"f ɛː"],[0,"ɪ ç"],[0,"k ai"],[0,"t ə n"]]],"fünf":[[[0,"f ʏ n f"]],[[0,"f ʏ ɱ f"]]],"fünft":[[[0,"f ʏ n f t"]],[[0,"f ʏ ɱ f t"]]],"fünfundachtzig":[[[2,"f ʏ n f"],[0,"ʔ ʊ n t"],[1,"ʔ a x"],[0,"ts ɪ k"]],[[2,"f ʏ n f"],[0,"ʔ ʊ n t"],[1,"ʔ a x"],[0,"ts ɪ ç"]]],"fünfunddreißig":[[[1,"f ʏ n"],[0,"f ʊ n t"],[2,"d ʀ ai"],[0,"s ɪ k"]],[[1,"f ʏ n"],[0,"f ʊ n t"],[2,"d ʀ ai"],[0,"s ɪ ç"]]],"fünfundvierzig":[[[1,"f ʏ n f"],[0,"ʔ ʊ n t"],[2,"f ɪ ʀ"],[0,"ts ɪ k"]],[[1,"f ʏ n f"],[0,"ʔ ʊ n t"],[2,"f ɪ ʀ"],[0,"ts ɪ ç"]]],"fünfundzwanzig":[[[1,"f ʏ n"],[0,"f ʊ n t"],[2,"ts v a n"],[0,"ts ɪ k"]],[[1,"f ʏ n"],[0,"f ʊ n t"],[2,"ts v a n"],[0,"ts ɪ ç"]]],"fünfzig":[[[1,"f ʏ n f"],[0,"ts ɪ k"]],[[1,"f ʏ n f"],[0,"ts ɪ ç"]]],"geben":[[[1,"g eː"],[0,"b ə m"]],[[1,"g eː"],[0,"b ə n"]]],"geblieben":[[[0,"g ə"],[1,"b l iː"],[0,"b ə m"]],[[0,"g ə"],[1,"b l iː"],[0,"b ə n"]]],"gegeben":[[[0,"g ə"],[1,"g eː"],[0,"b ə m"]],[[0,"g ə"],[1,"g eː"],[0,"b ə n"]]],"gegenseitig":[[[1,"g eː"],[0,"g ə n"],[2,"z ai"],[0,"t ɪ k"]],[[1,"g eː"],[0,"g ə n"],[2,"z ai"],[0,"t ɪ ç"]]],"geschrieben":[[[0,"g ə"],[1,"ʃ ʀ iː"],[0,"b ə m"]],[[0,"g ə"],[1,"ʃ ʀ iː"],[0,"b ə n"]]],"geschwindigkeit":[[[0,"g ə"],[1,"ʃ v ɪ n"],[0,"d ɪ k"],[0,"k ai t"]],[[0,"g ə"],[1,"ʃ v ɪ n"],[0,"d ɪ ç"],[0,"k ai t"]]],"gestorben":[[[0,"g ə"],[1,"ʃ t ɔ ʀ"],[0,"b ə m"]],[[0,"g ə"],[1,"ʃ t ɔ ʀ"],[0,"b ə n"]]],"getrunken":[[[0,"g ə"],[1,"t ʀ ʊ ŋ"],[0,"k ə n"]],[[0,"g ə"],[1,"t ʀ ʊ ŋ"],[0,"k ŋ̩"]]],"gleichzeitig":[[[1,"g l ai ç"],[2,"ts ai"],[0,"t ɪ k"]],[[1,"g l ai ç"],[2,"ts ai"],[0,"t ɪ ç"]]],"großartig":[[[1,"g ʀ oː s"],[2,"ʔ aːɐ"],[0,"t ɪ k"]],[[1,"g ʀ oː s"],[2,"ʔ aːɐ"],[0,"t ɪ ç"]]],"günstig":[[[1,"g ʏ n"],[0,"s t ɪ k"]],[[1,"g ʏ n"],[0,"s t ɪ ç"]]],"haben":[[[1,"h ɑː"],[0,"b ə m"]],[[1,"h ɑː"],[0,"b ə n"]]],"hallig":[[[1,"h a"],[0,"l ɪ k"]],[[1,"h a"],[0,"l ɪ ç"]]],"hierbleiben":[[[1,"h iːɐ"],[2,"b l ai"],[0,"b ə m"]],[[1,"h iːɐ"],[2,"b l ai"],[0,"b ə n"]]],"ideal":[[[0,"iː"],[0,"d eː"],[1,"ɑː l"]],[[0,"iː"],[0,"d eː"],[1,"ʔ ɑː l"]]],"ideale":[[[0,"iː"],[0,"d eː"],[1,"ɑː"],[0,"l eː"]],[[0,"iː"],[0,"d eː"],[1,"ʔ ɑː"],[0,"l eː"]]],"individuell":[[[2,"ɪ n"],[0,"d iː"],[0,"v iː"],[0,"d uː"],[1,"ɛ l"]],[[2,"ɪ n"],[0,"d iː"],[0,"v iː"],[0,"d uː"],[1,"ʔ ɛ l"]]],"kilometer":[[[1,"k iː"],[0,"l oː"],[2,"m eː"],[0,"t ə ʀ"]],[[2,"k iː"],[0,"l oː"],[1,"m eː"],[0,"t ə ʀ"]]],"kredit":[[[0,"k ʀ eː"],[1,"d iː t"]],[[0,"k ʀ eː"],[1,"d ɪ t"]]],"kreditkarte":[[[0,"k ʀ eː"],[1,"d iː t"],[2,"k a ʀ"],[0,"t eː"]],[[0,"k ʀ eː"],[1,"d ɪ t"],[2,"k a ʀ"],[0,"t eː"]]],"langfristig":[[[1,"l a ŋ"],[2,"f ʀ ɪ"],[0,"s t ɪ k"]],[[1,"l a ŋ"],[2,"f ʀ ɪ"],[0,"s t ɪ ç"]]],"langweilig":[[[1,"l a ŋ"],[0,"v ai"],[0,"l ɪ k"]],[[1,"l a ŋ"],[0,"v ai"],[0,"l ɪ ç"]]],"leben":[[[1,"l eː"],[0,"b ə m"]],[[1,"l eː"],[0,"b ə n"]]],"legen":[[[1,"l eː"],[0,"g ə n"]],[[1,"l eː"],[0,"g ŋ̩"]]],"leipzig":[[[1,"l ai p"],[0,"ts ɪ k"]],[[1,"l ai p"],[0,"ts ɪ ç"]]],"lustig":[[[1,"l ʊ"],[0,"s t ɪ k"]],[[1,"l ʊ"],[0,"s t ɪ ç"]]],"mitzuschreiben":[[[1,"m ɪ t"],[0,"ts uː"],[2,"ʃ ʀ ai"],[0,"b ə m"]],[[1,"m ɪ t"],[0,"ts uː"],[2,"ʃ ʀ ai"],[0,"b ə n"]]],"neben":[[[1,"n eː"],[0,"b ə m"]],[[1,"n eː"],[0,"b ə n"]]],"nervig":[[[1,"n ɛ ʀ"],[0,"f ɪ k"]],[[1,"n ɛ ʀ"],[0,"f ɪ ç"]]],"neuigkeiten":[[[1,"n ɔɪ"],[0,"ɪ k"],[0,"k ai"],[0,"t ə n"]],[[1,"n ɔɪ"],[0,"ɪ ç"],[0,"k ai"],[0,"t ə n"]]],"neununddreißig":[[[1,"n ɔɪ"],[0,"n ʊ n t"],[2,"d ʀ ai"],[0,"s ɪ k"]],[[1,"n ɔɪ"],[0,"n ʊ n t"],[2,"d ʀ ai"],[0,"s ɪ ç"]]],"neunundfünfzig":[[[1,"n ɔɪ n"],[0,"ʔ ʊ n t"],[2,"f ʏ n f"],[0,"ts ɪ k"]],[[1,"n ɔɪ n"],[0,"ʔ ʊ n t"],[2,"f ʏ n f"],[0,"ts ɪ ç"]]],"neunundneunzig":[[[1,"n ɔɪ n"],[0,"ʔ ʊ n t"],[1,"n ɔɪ n"],[0,"ts ɪ k"]],[[1,"n ɔɪ n"],[0,"ʔ ʊ n t"],[1,"n ɔɪ n"],[0,"ts ɪ ç"]]],"neunzig":[[[1,"n ɔɪ n"],[0,"ts ɪ k"]],[[1,"n ɔɪ n"],[0,"ts ɪ ç"]]],"niedrig":[[[1,"n iː"],[0,"d ʀ ɪ k"]],[[1,"n iː"],[0,"d ʀ ɪ ç"]]],"norwegen":[[[1,"n ɔ ʀ"],[2,"v eː"],[0,"g ə n"]],[[1,"n ɔ ʀ"],[2,"v eː"],[0,"g ŋ̩"]]],"notwendig":[[[1,"n oː"],[0,"t v ɛ n"],[0,"d ɪ k"]],[[1,"n oː"],[0,"t v ɛ n"],[0,"d ɪ ç"]]],"nötig":[[[1,"n øː"],[0,"t ɪ k"]],[[1,"n øː"],[0,"t ɪ ç"]]],"oben":[[[1,"oː"],[0,"b ə m"]],[[1,"oː"],[0,"b ə n"]]],"pension":[[[0,"p a ŋ"],[1,"z j oː n"]],[[0,"p ɑ̃"],[1,"z j oː n"]],[[0,"p ɛ n"],[1,"z j oː n"]],[[0,"p ɑ̃"],[1,"s j oː n"]]],"pflegen":[[[1,"pf l eː"],[0,"g ə n"]],[[1,"pf l eː"],[0,"g ŋ̩"]]],"proben":[[[1,"p ʀ oː"],[0,"b ə m"]],[[1,"p ʀ oː"],[0,"b ə n"]]],"pullover":[[[0,"p ʊ"],[1,"l oː"],[0,"v ə ʀ"]],[[0,"p ʊ l"],[1,"ʔ oː"],[0,"v ə ʀ"]]],"rechtzeitig":[[[1,"ʀ ɛ ç t"],[2,"ts ai"],[0,"t ɪ k"]],[[1,"ʀ ɛ ç t"],[2,"ts ai"],[0,"t ɪ ç"]]],"regelmäßig":[[[1,"ʀ eː"],[0,"g ə l"],[2,"m ɛː"],[0,"s ɪ k"]],[[1,"ʀ eː"],[0,"g ə l"],[2,"m ɛː"],[0,"s ɪ ç"]]],"restaurant":[[[0,"ʀ ɛ"],[0,"s t oː"],[1,"ʀ ɑ̃ː"]],[[2,"ʀ ɛ"],[0,"s t oː"],[1,"ʀ a n t"]]],"restaurants":[[[0,"ʀ ɛ"],[0,"s t oː"],[1,"ʀ ɑ̃ː s"]],[[2,"ʀ ɛ"],[0,"s t oː"],[1,"ʀ a ŋ s"]]],"richtig":[[[1,"ʀ ɪ"],[0,"ç t ɪ k"]],[[1,"ʀ ɪ"],[0,"ç t ɪ ç"]]],"riesig":[[[1,"ʀ iː"],[0,"z ɪ k"]],[[1,"ʀ iː"],[0,"z ɪ ç"]]],"ruhig":[[[1,"ʀ uː"],[0,"ɪ k"]],[[1,"ʀ uː"],[0,"ɪ ç"]]],"sagen":[[[1,"z ɑː"],[0,"g ə n"]],[[1,"z ɑː"],[0,"g ŋ̩"]]],"schmutzig":[[[1,"ʃ m ʊ"],[0,"ts ɪ k"]],[[1,"ʃ m ʊ"],[0,"ts ɪ ç"]]],"schreiben":[[[1,"ʃ ʀ ai"],[0,"b ə m"]],[[1,"ʃ ʀ ai"],[0,"b ə n"]]],"schwierig":[[[1,"ʃ v iː"],[0,"ʀ ɪ k"]],[[1,"ʃ v iː"],[0,"ʀ ɪ ç"]]],"schwierigkeit":[[[1,"ʃ v iː"],[0,"ʀ ɪ k"],[0,"k ai t"]],[[1,"ʃ v iː"],[0,"ʀ ɪ ç"],[0,"k ai t"]]],"schwierigkeiten":[[[1,"ʃ v iː"],[0,"ʀ ɪ k"],[0,"k ai"],[0,"t ə n"]],[[1,"ʃ v iː"],[0,"ʀ ɪ ç"],[0,"k ai"],[0,"t ə n"]]],"sechsundvierzig":[[[2,"z ɛ k s"],[0,"ʔ ʊ n t"],[1,"f ɪ ʀ"],[0,"ts ɪ k"]],[[2,"z ɛ k s"],[0,"ʔ ʊ n t"],[1,"f ɪ ʀ"],[0,"ts ɪ ç"]]],"sechzigsten":[[[1,"z ɛ ç"],[0,"ts ɪ k"],[0,"s t ə n"]],[[1,"z ɛ ç"],[0,"ts ɪ ç"],[0,"s t ə n"]]],"selbstständig":[[[1,"z ɛ l p s t"],[0,"ʃ t ɛ n"],[0,"d ɪ k"]],[[1,"z ɛ l p s t"],[0,"ʃ t ɛ n"],[0,"d ɪ ç"]]],"sieben":[[[1,"z iː"],[0,"b ə m"]],[[1,"z iː"],[0,"b ə n"]]],"siebenunddreißig":[[[1,"z iː"],[0,"b ə"],[0,"n ʊ n t"],[2,"d ʀ ai"],[0,"s ɪ k"]],[[1,"z iː"],[0,"b ə"],[0,"n ʊ n t"],[2,"d ʀ ai"],[0,"s ɪ ç"]]],"siebenundzwanzig":[[[1,"z iː"],[0,"b ə"],[0,"n ʊ n t"],[2,"ts v a n"],[0,"ts ɪ k"]],[[1,"z iː"],[0,"b ə"],[0,"n ʊ n t"],[2,"ts v a n"],[0,"ts ɪ ç"]]],"sonnig":[[[1,"z ɔ"],[0,"n ɪ k"]],[[1,"z ɔ"],[0,"n ɪ ç"]]],"spontan":[[[0,"s p ɔ n"],[1,"t ɑː n"]],[[0,"ʃ p ɔ n"],[1,"t ɑː n"]]],"stressig":[[[1,"ʃ t ʀ ɛ"],[0,"s ɪ k"]],[[1,"ʃ t ʀ ɛ"],[0,"s ɪ ç"]]],"ständig":[[[1,"ʃ t ɛ n"],[0,"d ɪ k"]],[[1,"ʃ t ɛ n"],[0,"d ɪ ç"]]],"tagen":[[[1,"t ɑː"],[0,"g ə n"]],[[1,"t ɑː"],[0,"g ŋ̩"]]],"theater":[[[0,"t eː"],[1,"ɑː"],[0,"t ə ʀ"]],[[0,"t eː"],[1,"ʔ ɑː"],[0,"t ə ʀ"]]],"theaterstück":[[[0,"t eː"],[1,"ɑː"],[0,"t ə ʀ"],[2,"ʃ t ʏ k"]],[[0,"t eː"],[1,"ʔ ɑː"],[0,"t ə ʀ"],[2,"ʃ t ʏ k"]]],"traurig":[[[1,"t ʀ au"],[0,"ʀ ɪ k"]],[[1,"t ʀ au"],[0,"ʀ ɪ ç"]]],"trinken":[[[1,"t ʀ ɪ ŋ"],[0,"k ə n"]],[[1,"t ʀ ɪ ŋ"],[0,"k ŋ̩"]]],"trocken":[[[1,"t ʀ ɔ"],[0,"k ə n"]],[[1,"t ʀ ɔ"],[0,"k ŋ̩"]]],"tätig":[[[1,"t ɛː"],[0,"t ɪ k"]],[[1,"t ɛː"],[0,"t ɪ ç"]]],"tätigkeit":[[[1,"t ɛː"],[0,"t ɪ k"],[0,"k ai t"]],[[1,"t ɛː"],[0,"t ɪ ç"],[0,"k ai t"]]],"unabhängigkeit":[[[1,"ʊ n"],[0,"ʔ a p"],[2,"h ɛ"],[0,"ŋ ɪ k"],[0,"k ai t"]],[[1,"ʊ n"],[0,"ʔ a p"],[2,"h ɛ"],[0,"ŋ ɪ ç"],[0,"k ai t"]]],"ungeduldig":[[[1,"ʊ n"],[0,"g ə"],[0,"d ʊ l"],[0,"d ɪ k"]],[[1,"ʊ n"],[0,"g ə"],[0,"d ʊ l"],[0,"d ɪ ç"]]],"unterschreiben":[[[2,"ʊ n"],[0,"t ə ʀ"],[1,"ʃ ʀ ai"],[0,"b ə m"]],[[2,"ʊ n"],[0,"t ə ʀ"],[1,"ʃ ʀ ai"],[0,"b ə n"]]],"unterschrieben":[[[2,"ʊ n"],[0,"t ə ʀ"],[1,"ʃ ʀ iː"],[0,"b ə m"]],[[2,"ʊ n"],[0,"t ə ʀ"],[1,"ʃ ʀ iː"],[0,"b ə n"]]],"venedig":[[[0,"v eː"],[1,"n eː"],[0,"d ɪ k"]],[[0,"v eː"],[1,"n eː"],[0,"d ɪ ç"]]],"vielseitig":[[[1,"f iː l"],[2,"z ai"],[0,"t ɪ k"]],[[1,"f iː l"],[2,"z ai"],[0,"t ɪ ç"]]],"vierunddreißig":[[[1,"f iːɐ"],[0,"ʊ n t"],[2,"d ʀ ai"],[0,"s ɪ k"]],[[1,"f iːɐ"],[0,"ʊ n t"],[2,"d ʀ ai"],[0,"s ɪ ç"]]],"vierundzwanzig":[[[1,"f iːɐ"],[0,"ʊ n t"],[2,"ts v a n"],[0,"ts ɪ k"]],[[1,"f iːɐ"],[0,"ʊ n t"],[2,"ts v a n"],[0,"ts ɪ ç"]]],"vorschreiben":[[[1,"f oːɐ"],[2,"ʃ ʀ ai"],[0,"b ə m"]],[[1,"f oːɐ"],[2,"ʃ ʀ ai"],[0,"b ə n"]]],"vorsichtig":[[[1,"f oːɐ"],[2,"z ɪ"],[0,"ç t ɪ k"]],[[1,"f oːɐ"],[2,"z ɪ"],[0,"ç t ɪ ç"]]],"völlig":[[[1,"f œ"],[0,"l ɪ k"]],[[1,"f œ"],[0,"l ɪ ç"]]],"wahnsinnig":[[[1,"v ɑː n"],[2,"z ɪ"],[0,"n ɪ k"]],[[1,"v ɑː n"],[2,"z ɪ"],[0,"n ɪ ç"]]],"weiträumig":[[[1,"v ai"],[2,"t ʀ ɔɪ"],[0,"m ɪ k"]],[[1,"v ai"],[2,"t ʀ ɔɪ"],[0,"m ɪ ç"]]],"wenig":[[[1,"v eː"],[0,"n ɪ k"]],[[1,"v eː"],[0,"n ɪ ç"]]],"wenigstens":[[[1,"v eː"],[0,"n ɪ k"],[0,"s t ə n s"]],[[1,"v eː"],[0,"n ɪ ç"],[0,"s t ə n s"]]],"wichtig":[[[1,"v ɪ"],[0,"ç t ɪ k"]],[[1,"v ɪ"],[0,"ç t ɪ ç"]]],"wichtigste":[[[1,"v ɪ"],[0,"ç t ɪ k"],[0,"s t eː"]],[[1,"v ɪ"],[0,"ç t ɪ ç"],[0,"s t eː"]]],"wichtigsten":[[[1,"v ɪ"],[0,"ç t ɪ k"],[0,"s t ə n"]],[[1,"v ɪ"],[0,"ç t ɪ ç"],[0,"s t ə n"]]],"wichtigster":[[[1,"v ɪ"],[0,"ç t ɪ k"],[0,"s t ə ʀ"]],[[1,"v ɪ"],[0,"ç t ɪ ç"],[0,"s t ə ʀ"]]],"windig":[[[1,"v ɪ n"],[0,"d ɪ k"]],[[1,"v ɪ n"],[0,"d ɪ ç"]]],"witzig":[[[1,"v ɪ"],[0,"ts ɪ k"]],[[1,"v ɪ"],[0,"ts ɪ ç"]]],"wolkig":[[[1,"v ɔ l"],[0,"k ɪ k"]],[[1,"v ɔ l"],[0,"k ɪ ç"]]],"zeigen":[[[1,"ts ai"],[0,"g ə n"]],[[1,"ts ai"],[0,"g ŋ̩"]]],"zornig":[[[1,"ts ɔ ʀ"],[0,"n ɪ k"]],[[1,"ts ɔ ʀ"],[0,"n ɪ ç"]]],"zufällig":[[[1,"ts uː"],[0,"f ɛ"],[0,"l ɪ k"]],[[1,"ts uː"],[0,"f ɛ"],[0,"l ɪ ç"]]],"zusammenzuleben":[[[0,"ts uː"],[1,"z a"],[0,"m ə n"],[0,"ts uː"],[2,"l eː"],[0,"b ə m"]],[[0,"ts uː"],[1,"z a"],[0,"m ə n"],[0,"ts uː"],[2,"l eː"],[0,"b ə n"]]],"zuständig":[[[1,"ts uː"],[2,"ʃ t ɛ n"],[0,"d ɪ k"]],[[1,"ts uː"],[2,"ʃ t ɛ n"],[0,"d ɪ ç"]]],"zuverlässig":[[[1,"ts uː"],[0,"f ɛ ʀ"],[2,"l ɛ"],[0,"s ɪ k"]],[[1,"ts uː"],[0,"f ɛ ʀ"],[2,"l ɛ"],[0,"s ɪ ç"]]],"zuverlässigkeit":[[[1,"ts uː"],[0,"f ɛ ʀ"],[2,"l ɛ"],[0,"s ɪ k"],[0,"k ai t"]],[[1,"ts uː"],[0,"f ɛ ʀ"],[2,"l ɛ"],[0,"s ɪ ç"],[0,"k ai t"]]],"zwanzig":[[[1,"ts v a n"],[0,"ts ɪ k"]],[[1,"ts v a n"],[0,"ts ɪ ç"]]],"zwanzigsten":[[[1,"ts v a n"],[0,"ts ɪ k"],[0,"s t ə n"]],[[1,"ts v a n"],[0,"ts ɪ ç"],[0,"s t ə n"]]],"zweiundsechzig":[[[1,"ts v ai"],[0,"ʔ ʊ n t"],[2,"z ɛ ç"],[0,"ts ɪ k"]],[[1,"ts v ai"],[0,"ʔ ʊ n t"],[2,"z ɛ ç"],[0,"ts ɪ ç"]]],"zweiundvierzig":[[[1,"ts v ai"],[0,"ʔ ʊ n t"],[2,"f ɪ ʀ"],[0,"ts ɪ k"]],[[1,"ts v ai"],[0,"ʔ ʊ n t"],[2,"f ɪ ʀ"],[0,"ts ɪ ç"]]],"zweiundzwanzig":[[[1,"ts v ai"],[0,"ʊ n t"],[2,"ts v a n"],[0,"ts ɪ k"]],[[1,"ts v ai"],[0,"ʊ n t"],[2,"ts v a n"],[0,"ts ɪ ç"]]],"übertrieben":[[[0,"yː"],[0,"b ə ʀ"],[1,"t ʀ iː"],[0,"b ə m"]],[[0,"yː"],[0,"b ə ʀ"],[1,"t ʀ iː"],[0,"b ə n"]]],"übrig":[[[1,"yː"],[0,"b ʀ ɪ k"]],[[1,"yː"],[0,"b ʀ ɪ ç"]]]}));
function dd1293Key(syllables){
 return syllables.flatMap(s=>s.phones.map(p=>p.ipa.replace(/^[ʁrɾ]$/u,'ʀ').replace(/^aɪ$/u,'ai').replace(/^aʊ$/u,'au').replace(/^aː$/u,'ɑː'))).join(' ');
}
function dd1293Shape(syllables){return syllables.map(s=>(s.stress??0)+':'+dd1293Key([s])).join('|')}
function dd1293Build(reading){
 return reading.map(([stress,phones])=>({text:'',stress,tone:null,tone_lexical:null,tone_alts:[],phones:phones.split(' ').map(ipa=>({ipa,nucleus:DE_VOWEL.test(ipa)||ipa.includes('̩'),alts:[],tense:null,length:null}))}));
}
function dd1293Options(w,text){
 if(!w||w.uncertain!==false||w.oov!==false||!validDeSpan(w,text)||!Array.isArray(w.syllables)||!w.syllables.length)return [];
 const lex=DD1293_LEX.get(w.text.toLocaleLowerCase('de'));if(!lex)return [];
 const source=w.syllables,readings=lex.map(dd1293Build).filter(s=>s.every(y=>y.phones.filter(p=>p.nucleus).length===1));
 const shape=dd1293Shape(source);
 // For a monosyllable the model can mark primary or no stress; otherwise
 // require matching primary stress and matching sequence of sounds.
 const mono=source.length===1;
 if(!readings.some(s=>dd1293Shape(s)===shape||(mono&&s.length===1&&dd1293Key(s)===dd1293Key(source))))return [];
 const proposed=readings.filter(s=>dd1293Shape(s)!==shape&&!(mono&&s.length===1&&dd1293Key(s)===dd1293Key(source))).map(s=>{
  if(mono&&s.length===1)s[0].stress=source[0].stress;
  return s;
 });
 // Enrich the complete alternative with the SAME previously enabled
 // contextual rules, without inventing independent lexical combinations.
 return proposed;
}
function dd1293Expand(target){
 if(!dd126VariantsOn||target?.lang!=='de'||!Array.isArray(target.words))return target;
 let result;
 for(const [i,w] of target.words.entries()){
  const options=dd1293Options(w,target.text);
  if(!options.length)continue;
  const known=new Set((w.alternatives||[]).map(dd1293Shape));
  const fresh=options.filter(s=>!known.has(dd1293Shape(s))).slice(0,Math.max(0,16-(w.alternatives||[]).length));
  if(fresh.length){result??=structuredClone(target);const rw=result.words[i];rw.alternatives=[...(rw.alternatives||[]),...fresh]}
 }
 return result||target;
}
// Re-score a single established allophonic realization from the prior
// rules in any card, including future imported cards, on a contradictory
// near-zero word score. A different lexical vowel, deletion, or unreviewed
// variant is never created by this fallback.
function dd1293AllophoneOptions(w,text){
 if(!w||w.uncertain!==false||w.oov!==false||!validDeSpan(w,text)||!Array.isArray(w.syllables))return [];
 const forms=[],flat=w.syllables.flatMap((s,si)=>s.phones.map((p,pi)=>({p,s,si,pi})));
 const lower=w.text.toLocaleLowerCase('de');
 for(let i=0;i<flat.length;i++){
  const {p,s,si,pi}=flat[i];
  for(const [alt] of p.alts||[]){
   if(!alt||alt===p.ipa)continue;
   const safe=DE_RHOTICS.includes(p.ipa)&&DE_RHOTICS.includes(alt)
    || p.nucleus&&/(?:eu|äu)/u.test(lower)&&['ɔɪ','ɔʏ'].includes(p.ipa)&&['ɔɪ','ɔʏ'].includes(alt)
    || p.nucleus&&lower.includes('ä')&&p.ipa==='ɛː'&&alt==='eː'
    || p.nucleus&&i===flat.length-1&&lower.endsWith('e')&&[0,null].includes(s.stress)&&((['e','eː'].includes(p.ipa)&&alt==='ə')||(p.ipa==='ə'&&['e','eː'].includes(alt)))
    || !p.nucleus&&i===flat.length-1&&lower.endsWith('ig')&&(DD124_IG.has(lower)||DD126_IG_MORE.has(lower))&&((p.ipa==='ç'&&alt==='k')||(p.ipa==='k'&&alt==='ç'))
    || !p.nucleus&&i===0&&DD126_CH.get(lower)?.includes(p.ipa)&&DD126_CH.get(lower)?.includes(alt)
    || p.nucleus&&p.ipa.endsWith('ɐ')&&p.ipa.length>1&&DE_RHOTICS.some(r=>alt===p.ipa.slice(0,-1)+r);
   if(!safe)continue;
   const v=structuredClone(w.syllables),q=v[si].phones[pi],previous=q.ipa;
   q.ipa=alt;q.alts=q.alts.filter(a=>a[0]!==alt&&a[0]!==previous);
   forms.push(v);
  }
 }
 // A fully syllabic final sonorant replaces the complete unstressed
 // schwa+sonorant syllable, never a stressed vowel or a whole word.
 const last=w.syllables.at(-1),q=last?.phones;
 if(w.syllables.length>1&&last?.stress===0&&/(?:en|em|el)$/u.test(lower)&&q?.length===2&&q[0].ipa==='ə'&&q[0].nucleus&&q[0].alts?.some(a=>a[0]==='')&&['n','m','l'].includes(q[1].ipa)&&!q[1].nucleus&&q[1].alts?.some(a=>a[0]===q[1].ipa+'̩')){
  const v=structuredClone(w.syllables),end=v.at(-1);
  end.phones=[{...end.phones[1],ipa:end.phones[1].ipa+'̩',nucleus:true,alts:[]}];forms.push(v);
 }
 return forms;
}
function dd1294PhoneMean(w){
 const scores=Array.isArray(w?.phones)?w.phones.map(p=>p.prob):[];
 return scores.length&&scores.every(p=>Number.isFinite(p)&&p>=0&&p<=1)?scores.reduce((a,b)=>a+b,0)/scores.length:null;
}
function dd1294NearZero(w){
 const mean=dd1294PhoneMean(w);
 return !!w&&!w.omitted&&Number.isFinite(w.prob)&&w.prob<.005&&mean!==null&&mean>=.85&&w.phones.every(p=>p.prob>=.5);
}
function dd1293Disagreement(w){
 // Do not infer word correctness solely from phone scores; stress, length,
 // identity and presence also contribute to the engine's word probability.
 if(dd1294NearZero(w))return true;
 const mean=dd1294PhoneMean(w);
 return !!w&&!w.omitted&&Number.isFinite(w.prob)&&w.prob<.85&&mean!==null&&mean>=.85&&mean-w.prob>=.20&&w.phones.every(p=>p.prob>=.65);
}
function dd1293ValidResult(result,target){
 return Number.isFinite(result?.prob)&&Number.isFinite(result.completeness)&&Array.isArray(result.words)&&result.words.length===target.words.length&&result.words.every((w,i)=>w.text===target.words[i].text&&Number.isFinite(w.prob));
}
function dd1293Improves(base,next,i,target){
 if(!dd1293ValidResult(next,target)||next.completeness+1e-6<base.completeness||next.prob+1e-6<base.prob)return false;
 const a=base.words[i],b=next.words[i];if(b.omitted||!(b.prob>=a.prob+.04))return false;
 if(Number.isFinite(b.present_prob)&&b.present_prob<.5)return false;
 // Keep the entire engine result. Reject an alternative that steals
 // alignment from another word, even if its own probability increases.
 for(let j=0;j<base.words.length;j++){
  const x=base.words[j],y=next.words[j];
  if(j!==i&&((!x.omitted&&y.omitted)||y.prob<x.prob-.08))return false;
 }
 if(Number.isFinite(a.start)&&Number.isFinite(a.end)&&Number.isFinite(b.start)&&Number.isFinite(b.end)&&a.end>a.start&&b.end>b.start){
  const overlap=Math.max(0,Math.min(a.end,b.end)-Math.max(a.start,b.start));
  if(overlap<.5*Math.min(a.end-a.start,b.end-b.start))return false;
 }
 return true;
}
function dd1294Exact(syllables){return syllables.map(s=>(s.stress??0)+':'+s.phones.map(p=>p.ipa).join(' ')).join('|')}
function dd1294Candidates(target,base){
 if(!dd126VariantsOn||!dd1293ValidResult(base,target))return [];
 return target.words.map((w,i)=>{
  const options=dd1293Options(w,target.text);
  if(dd1293Disagreement(base.words[i])){
   const alternatives=dd1293AllophoneOptions(w,target.text);
   // Try a changed nucleus / syllabic ending before a rhotic-only variant.
   const nuclei=s=>s.flatMap(y=>y.phones.filter(p=>p.nucleus).map(p=>p.ipa)).join(' ');
   const core=nuclei(w.syllables);
   alternatives.sort((a,b)=>Number(nuclei(b)!==core)-Number(nuclei(a)!==core));
   options.push(...alternatives);
  }
  return {i,options:[...new Map(options.map(s=>[dd1294Exact(s),s])).values()]};
 }).filter(c=>c.options.length&&!base.words[c.i].omitted&&base.words[c.i].prob<.90)
 .sort((a,b)=>Number(dd1294NearZero(base.words[b.i]))-Number(dd1294NearZero(base.words[a.i]))||
  Number(dd1293Disagreement(base.words[b.i]))-Number(dd1293Disagreement(base.words[a.i]))||
  ((dd1294PhoneMean(base.words[b.i])??0)-base.words[b.i].prob)-((dd1294PhoneMean(base.words[a.i])??0)-base.words[a.i].prob)||
  base.words[a.i].prob-base.words[b.i].prob);
}
function dd1294AutoBudget(base,seconds,elapsedMs){
 // Never add a repeat to a long/slow ordinary evaluation. Rare severe
 // discrepancies retain the earlier bounded full-word review on fast devices.
 if(!Number.isFinite(elapsedMs)||elapsedMs<0||elapsedMs>8000||seconds>12)return {maxChecks:0,maxExtraMs:0};
 const severe=base.words?.some(dd1294NearZero);
 return {maxChecks:severe&&elapsedMs<3500&&seconds<8?4:1,maxExtraMs:8000};
}
async function dd1293Rescore(engine,audio,target,base,onProgress=()=>{},limits={}){
 const candidates=dd1294Candidates(target,base);
 let result=base,working=target,checks=0,accepted=0;
 const maxChecks=Math.min(4,Math.max(0,limits.maxChecks??4)),maxExtraMs=limits.maxExtraMs??Infinity;
 const begun=performance.now(),pending=()=>checks<maxChecks&&performance.now()-begun<maxExtraMs;
 const total=candidates.reduce((n,c)=>n+c.options.length,0);
 for(const {i,options} of candidates){
  if(!pending())break;
  let best=result,bestTarget=working;
  for(const s of options){
   if(!pending())break;
   let trial=structuredClone(working);
   const tw=trial.words[i];
   // Retain original contextual rules in the rest of the sentence.
   // Preserve original phone alternatives for identical phones only at
   // identical locations; otherwise the lexical alternative is independent.
   tw.syllables=structuredClone(s);tw.alternatives=[];
   trial=dd126Expand(expandGermanTarget(trial).target).target;
   onProgress(++checks);
   // Worker score() may transfer its input buffer. Every run gets a copy.
   let tested;
   try{tested=await engine.score(audio.slice(),trial)}catch(e){
    // A valid first score must never be lost because an optional extra
    // analysis fails, e.g. due to a mobile memory limit.
    console.warn('Optional pronunciation check interrupted',e);
    return {result:best,target:bestTarget,checks,accepted:accepted+Number(best!==result),failed:true,deferred:total>checks};
   }
   if(dd1293Improves(best,tested,i,trial)){best=tested;bestTarget=trial;}
  }
  if(best!==result){result=best;working=bestTarget;accepted++}
 }
 return {result,target:working,checks,accepted,deferred:total>checks};
}

function germanScoringTarget(target){
 let prior;try{prior=expandGermanTarget(dd124Target(target)).target}catch(e){console.warn('Natural pronunciation reference not expanded; using stored reference',e);return target}try{return dd1293Expand(dd126Expand(prior).target)}catch(e){console.warn('V1.26 variant expansion failed; using V1.25 reference',e);return prior}
}


// Only trim extremely quiet edge frames. Do not remove internal pauses,
// change sample rate, denoise or normalize. Keep 350 ms safety on each edge.
// Extremely quiet recordings and all-silent recordings go through unchanged.
function prepareEvaluationAudio(samples, enabled=true){
 const original=samples.length,unchanged={samples,original,removed:0,leading:0,trailing:0};
 if(!enabled||original<24000)return unchanged;
 let peak=0;for(let i=0;i<original;i++){const a=Math.abs(samples[i]);if(!Number.isFinite(a))return unchanged;if(a>peak)peak=a}
 if(peak<.015)return unchanged;
 const frame=320,guard=5600,minRemoved=9600;
 // An edge frame has to be quiet both absolutely and relative to the original signal.
 const limit=Math.min(.002,.012*peak),rmsLimit=limit*.45;
 const quiet=(a,b)=>{let energy=0;for(let j=a;j<b;j++){const v=samples[j];if(Math.abs(v)>limit)return false;energy+=v*v}return energy<=(b-a)*rmsLimit*rmsLimit};
 let left=0,right=original;
 while(left+frame<=original&&quiet(left,left+frame))left+=frame;
 while(right-frame>=left&&quiet(right-frame,right))right-=frame;
 if(right<=left)return unchanged;
 const a=Math.max(0,left-guard),b=Math.min(original,right+guard);
 const removed=a+original-b;
 if(b-a<16000||removed<minRemoved)return unchanged;
 return {samples:samples.slice(a,b),original,removed,leading:a,trailing:original-b};
}

// V1.29.4: inspect only the learner's decoded audio; never modify playback,
// original human clips, or the user's saved grade. RMS gaps are estimates,
// not speech recognition or a claim that the learner omitted a sound.
function dd1294QuietInfo(samples){
 const duration=samples.length/16000,none={duration,leading:0,trailing:0,internalCount:0,internalSeconds:0,longest:0,pauseCount:0,pauseRemoved:0};
 if(samples.length<1600)return none;
 let peak=0;for(let i=0;i<samples.length;i++){if(!Number.isFinite(samples[i]))return none;peak=Math.max(peak,Math.abs(samples[i]))}
 if(peak<.015)return none;
 const frame=320,limit=Math.min(.0031623,peak*.012),strictPeak=Math.min(.0007,peak*.003),strictRms=Math.min(.00022,strictPeak*.45);
 let first=-1,last=-1,regular=[],strict=[],a=-1,b=-1;
 for(let i=0;i+frame<=samples.length;i+=frame){
  let sq=0,m=0;
  for(let j=i;j<i+frame;j++){const v=samples[j];sq+=v*v;m=Math.max(m,Math.abs(v))}
  const rms=Math.sqrt(sq/frame),quiet=rms<limit,veryQuiet=m<=strictPeak&&rms<=strictRms;
  if(!quiet){if(first<0)first=i;last=i+frame;}
  if(quiet&&a<0)a=i;if(!quiet&&a>=0){regular.push([a,i]);a=-1}
  if(veryQuiet&&b<0)b=i;if(!veryQuiet&&b>=0){strict.push([b,i]);b=-1}
 }
 if(first<0||last<=first)return none;
 const internal=regular.filter(([x,y])=>x>=first&&y<=last&&y-x>=3840);
 // Strictly quiet internal intervals of 700 ms or longer. Keep 250 ms on
 // EACH side; shorten only the middle for a manual diagnostic comparison.
 // Original pacing and all official scores remain unchanged.
 const cuts=strict.filter(([x,y])=>x>first&&y<last&&y-x>=11200).map(([x,y])=>[x+4000,y-4000]);
 const lengths=internal.map(([x,y])=>(y-x)/16000);
 return {duration,leading:first/16000,trailing:(samples.length-last)/16000,internalCount:lengths.length,
  internalSeconds:lengths.reduce((x,y)=>x+y,0),longest:Math.max(0,...lengths),
  pauseCount:cuts.length,pauseRemoved:cuts.reduce((n,[x,y])=>n+(y-x)/16000,0),cuts};
}
function dd1294ShortenSilence(samples){
 const info=dd1294QuietInfo(samples),cuts=info.cuts||[];
 if(!cuts.length)return {samples,removed:0,count:0};
 const removed=cuts.reduce((n,[x,y])=>n+y-x,0),out=new Float32Array(samples.length-removed);
 let from=0,to=0;
 for(const [a,b] of cuts){out.set(samples.subarray(from,a),to);to+=a-from;from=b}
 out.set(samples.subarray(from),to);
 return {samples:out,removed:removed/16000,count:cuts.length};
}
const DD1294_WORD_FIELDS=['rating','sounds','stress','length','presence','contrast','tone'];
const DD1294_SENT_FIELDS=['accuracy','fluency','prosody','rating','native'];
function dd1294Pct(v){return typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1?Math.round(v*100):null}
function dd1294Prop(o,keys){for(const k of keys){const v=dd1294Pct(o?.[k]);if(v!==null)return v}return null}
function dd1294Bound(v,min,max){return typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max?Math.round(v*1000)/1000:null}
function dd1294CleanFields(raw,keys){
 const obj={};if(!raw||typeof raw!=='object')return obj;
 for(const k of keys){const n=dd1294Bound(raw[k],0,100);if(n!==null)obj[k]=Math.round(n)}
 return obj;
}
function dd1294CleanWord(raw){
 if(!raw||typeof raw!=='object')return null;
 const out=dd1294CleanFields(raw,DD1294_WORD_FIELDS);
 const start=dd1294Bound(raw.start,0,180),end=dd1294Bound(raw.end,0,180);
 if(start!==null&&end!==null&&end>=start){out.start=start;out.end=end}
 return Object.keys(out).length?out:null;
}
function dd1294WordMetrics(w,offset=0){
 const out={rating:dd1294Prop(w,['score']),sounds:dd1294Prop(w,['sounds_prob','soundsProb']),
  stress:dd1294Prop(w,['stress_prob','stressProb']),length:dd1294Prop(w,['length_prob','lengthProb']),
  presence:dd1294Prop(w,['present_prob','presentProb']),contrast:dd1294Prop(w,['contrast_prob','contrastProb']),
  tone:dd1294Prop(w,['tone_prob','toneProb'])};
 if(Number.isFinite(w?.start)&&Number.isFinite(w?.end)){out.start=w.start+offset;out.end=w.end+offset}
 return dd1294CleanWord(out);
}
function dd1294CleanDiagnostic(raw){
 if(!raw||raw.v!==1)return null;
 const d={v:1,...dd1294CleanFields(raw,DD1294_SENT_FIELDS)};
 for(const k of ['duration','leading','trailing','internalSeconds','longest','pauseRemoved','trimLeading','trimTrailing']){
  const v=dd1294Bound(raw[k],0,180);if(v!==null)d[k]=v;
 }
 for(const k of ['internalCount','pauseCount','checks','accepted']){
  const v=dd1294Bound(raw[k],0,1000);if(v!==null)d[k]=Math.floor(v);
 }
 for(const k of ['analysisMs','decodeMs','baselineMs']){
  const v=dd1294Bound(raw[k],0,600000);if(v!==null)d[k]=Math.round(v);
 }
 d.fullCheck=raw.fullCheck===true;d.deferred=raw.deferred===true;d.failed=raw.failed===true;return d;
}
function dd1294SentenceMetrics(r,acoustic,lead,trail,review={}){
 const scores=r?.scores;
 const out={v:1,accuracy:dd1294Prop(scores,['accuracy']),fluency:dd1294Prop(scores,['fluency'])??dd1294Prop(r,['fluency']),
  prosody:dd1294Prop(scores,['prosodic','prosody']),rating:dd1294Prop(scores,['total']),
  native:dd1294Prop(r,['nativeness']),...acoustic,trimLeading:lead,trimTrailing:trail,
  checks:review.checks,accepted:review.accepted,deferred:review.deferred,failed:review.failed};
 return dd1294CleanDiagnostic(out);
}

const $=id=>document.getElementById(id);
async function boot(){
const LEVELS=['A1.1','A1.2','A2.1','A2.2','B1.1','B1.2'];
const KEY='drill-v13';
// V1.19: a reversible, device-wide scoring preparation preference only.
const FAST_EVAL_KEY='deutsch-drill-v119-fast-evaluation';
let fastEvaluation=true;
try{fastEvaluation=localStorage.getItem(FAST_EVAL_KEY)!=='off'}catch{}
function renderFastEvaluation(){const el=$('fast-evaluation');if(el)el.checked=fastEvaluation}

const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const pct=n=>Number.isFinite(n)?clamp(Math.round(n*100),0,100):null;
const color=n=>n==null?'#aab9cf':n<50?'#f87171':n<70?'#fb923c':n<80?'#facc15':n<90?'#86efac':'#4ade80';
const scoreInk=n=>n==null?'var(--score-null)':n<50?'var(--score-low)':n<70?'var(--score-mid)':n<80?'var(--score-fair)':n<90?'var(--score-close)':'var(--score-high)';
const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k))??fallback}catch{return fallback}};
const uuid=()=>globalThis.crypto?.randomUUID?.()||('local-'+Date.now()+'-'+Math.random().toString(36).slice(2));
const safeId=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,100}$/.test(s)&&!['constructor','prototype','__proto__'].includes(s);
const str=(s,max=1000)=>typeof s==='string'?s.trim().slice(0,max):'';
const hasTarget=x=>x?.target!=null&&typeof x.target==='object'&&Object.keys(x.target).length>0;
const targetCompatible=x=>hasTarget(x)&&x.target.format==='pronunciada-target'&&x.target.version===1&&x.target.lang==='de'&&x.target.text===x.text&&Array.isArray(x.target.words)&&x.target.words.length>0&&x.target.words.every(w=>typeof w.text==='string'&&Array.isArray(w.syllables)&&typeof w.uncertain==='boolean'&&typeof w.oov==='boolean');
// V1.12: verified phonemic references for the previously listen-only cards.
// Exact ID and text match; existing valid targets, source text and audio are untouched.
const preparedListeningTargets={"nwn-a11-k01-kennenlernen-003":{"format":"pronunciada-target","version":1,"lang":"de","text":"Hallo Valentin, ich bin Kilian.","warnings":[],"words":[{"text":"Hallo","char_span":[0,5],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"oː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Valentin","char_span":[6,14],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"v","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[["ɑː",-1.3862943611198906]],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɛ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[["i",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"ich","char_span":[16,19],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɪ","nucleus":true,"alts":[["ʔɪ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"ç","nucleus":false,"alts":[["x",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"bin","char_span":[20,23],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"b","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɪ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Kilian","char_span":[24,30],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iaː","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ia","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}]],"uncertain":false,"oov":false}]},"nwn-a11-k01-kennenlernen-005":{"format":"pronunciada-target","version":1,"lang":"de","text":"Kilian.","warnings":[],"words":[{"text":"Kilian","char_span":[0,6],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iaː","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ia","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}]],"uncertain":false,"oov":false}]},"nwn-a11-k01-kennenlernen-006":{"format":"pronunciada-target","version":1,"lang":"de","text":"Hallo Conny!","warnings":[],"words":[{"text":"Hallo","char_span":[0,5],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"oː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Conny","char_span":[6,11],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɔ","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"i","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false}]},"nwn-a11-k01-vorstellung-007":{"format":"pronunciada-target","version":1,"lang":"de","text":"Mein Name ist Lorena Steiner.","warnings":[],"words":[{"text":"Mein","char_span":[0,4],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ai","nucleus":true,"alts":[["aɪ",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Name","char_span":[5,9],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɑː","nucleus":true,"alts":[["aː",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[["e",-0.6931471805599453],["ə",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"ist","char_span":[10,13],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɪ","nucleus":true,"alts":[["ʔɪ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"t","nucleus":false,"alts":[["",-1.3862943611198906]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Lorena","char_span":[14,20],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"o","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ʁ","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Steiner","char_span":[21,28],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ʃ","nucleus":false,"alts":[["s",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ai","nucleus":true,"alts":[["aɪ",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["ɐ",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453],["ɐ",-0.6931471805599453],["",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false}]},"nwn-a11-k01-vorstellung-008":{"format":"pronunciada-target","version":1,"lang":"de","text":"Ich komme aus der Schweiz und wohne in Zürich.","warnings":[],"words":[{"text":"Ich","char_span":[0,3],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɪ","nucleus":true,"alts":[["ʔɪ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"ç","nucleus":false,"alts":[["x",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"komme","char_span":[4,9],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɔ","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[["e",-0.6931471805599453],["ə",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"aus","char_span":[10,13],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"au","nucleus":true,"alts":[["aʊ",-0.6931471805599453],["ʔau",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"der","char_span":[14,17],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"d","nucleus":false,"alts":[["dɛ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"eːɐ","nucleus":true,"alts":[["ɐ",-0.6931471805599453],["əʀ",-0.6931471805599453],["eːʀ",-0.6931471805599453],["eː",-1.3862943611198906]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Schweiz","char_span":[18,25],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ʃ","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"v","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ai","nucleus":true,"alts":[["aɪ",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"ts","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"und","char_span":[26,29],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ʊ","nucleus":true,"alts":[["n̩",-1.3862943611198906],["ʔʊ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[["",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"d","nucleus":false,"alts":[["",-0.6931471805599453],["t",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"wohne","char_span":[30,35],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"v","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"oː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[["e",-0.6931471805599453],["ə",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"in","char_span":[36,38],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɪ","nucleus":true,"alts":[["iː",-0.6931471805599453],["ʔɪ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Zürich","char_span":[39,45],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"yː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ʁ","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɪ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"ç","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"yː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ʁ","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɪ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"x","nucleus":false,"alts":[],"tense":null,"length":null}]}]],"uncertain":false,"oov":false}]},"nwn-a11-k01-dialoge-001":{"format":"pronunciada-target","version":1,"lang":"de","text":"Hallo Nina! Hallo Niklas! Wie geht’s? Danke, sehr gut! Und dir? Ganz gut, danke.","warnings":[],"words":[{"text":"Hallo","char_span":[0,5],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"oː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Nina","char_span":[6,10],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Hallo","char_span":[12,17],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"oː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Niklas","char_span":[18,24],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɪ","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Wie","char_span":[26,29],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"v","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[["i",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"geht’s","char_span":[30,36],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"g","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ʔ","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɛ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Danke","char_span":[38,43],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"d","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"ŋ","nucleus":false,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[["e",-0.6931471805599453],["ə",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"sehr","char_span":[45,49],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"z","nucleus":false,"alts":[["s",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"eːɐ","nucleus":true,"alts":[["eːʀ",-0.6931471805599453],["eː",-1.3862943611198906]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"gut","char_span":[50,53],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"g","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"uː","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Und","char_span":[55,58],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ʊ","nucleus":true,"alts":[["n̩",-1.3862943611198906],["ʔʊ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[["",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"d","nucleus":false,"alts":[["",-0.6931471805599453],["t",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"dir","char_span":[59,62],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"d","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iːɐ","nucleus":true,"alts":[["iːʀ",-0.6931471805599453],["iː",-1.3862943611198906]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Ganz","char_span":[64,68],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"g","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ts","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"gut","char_span":[69,72],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"g","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"uː","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"danke","char_span":[74,79],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"d","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"ŋ","nucleus":false,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[["e",-0.6931471805599453],["ə",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false}]},"nwn-a11-k01-dialoge-004":{"format":"pronunciada-target","version":1,"lang":"de","text":"Auf Wiedersehen, Herr Hansen. Tschüs, Frau Weber. Auf Wiedersehen, Frau Kowalski. Auf Wiedersehen!","warnings":[],"words":[{"text":"Auf","char_span":[0,3],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"au","nucleus":true,"alts":[["aʊ",-0.6931471805599453],["ʔau",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"f","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Wiedersehen","char_span":[4,15],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"v","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"d","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["ɐ",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453],["ɐ",-0.6931471805599453],["",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":2,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"z","nucleus":false,"alts":[["s",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[["e",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ə","nucleus":true,"alts":[["",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Herr","char_span":[17,21],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɛ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453],["ɐ",-0.6931471805599453],["",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Hansen","char_span":[22,28],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"z","nucleus":false,"alts":[["s",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Tschüs","char_span":[30,36],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"tʃ","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"yː","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Frau","char_span":[38,42],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"f","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"au","nucleus":true,"alts":[["aʊ",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Weber","char_span":[43,48],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"v","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"b","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["ɐ",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453],["ɐ",-0.6931471805599453],["",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Auf","char_span":[50,53],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"au","nucleus":true,"alts":[["aʊ",-0.6931471805599453],["ʔau",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"f","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Wiedersehen","char_span":[54,65],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"v","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"d","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["ɐ",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453],["ɐ",-0.6931471805599453],["",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":2,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"z","nucleus":false,"alts":[["s",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[["e",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ə","nucleus":true,"alts":[["",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Frau","char_span":[67,71],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"f","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"au","nucleus":true,"alts":[["aʊ",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Kowalski","char_span":[72,80],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"o","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"v","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"i","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Auf","char_span":[82,85],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"au","nucleus":true,"alts":[["aʊ",-0.6931471805599453],["ʔau",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"f","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Wiedersehen","char_span":[86,97],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"v","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"d","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["ɐ",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453],["ɐ",-0.6931471805599453],["",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":2,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"z","nucleus":false,"alts":[["s",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[["e",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ə","nucleus":true,"alts":[["",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false}]},"nwn-a11-batch2-hobbys-001":{"format":"pronunciada-target","version":1,"lang":"de","text":"Hallo, Emily.","warnings":[],"words":[{"text":"Hallo","char_span":[0,5],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"oː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Emily","char_span":[7,12],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"eː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"eː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"i","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"i","nucleus":true,"alts":[],"tense":null,"length":null}]}],[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɛ","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"i","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"i","nucleus":true,"alts":[],"tense":null,"length":null}]}]],"uncertain":false,"oov":false}]},"nwn-a11-batch2-hobbys-006":{"format":"pronunciada-target","version":1,"lang":"de","text":"Hallo Maja.","warnings":[],"words":[{"text":"Hallo","char_span":[0,5],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"oː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Maja","char_span":[6,10],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"j","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"aː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"aː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"j","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]}]],"uncertain":false,"oov":false}]},"nwn-a11-batch2-hobbys-013":{"format":"pronunciada-target","version":1,"lang":"de","text":"Hallo Maja.","warnings":[],"words":[{"text":"Hallo","char_span":[0,5],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"oː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Maja","char_span":[6,10],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"j","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"aː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"aː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"j","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]}]],"uncertain":false,"oov":false}]},"nwn-a11-batch2-dialekt-001":{"format":"pronunciada-target","version":1,"lang":"de","text":"Na, des geht leider net.","warnings":[],"words":[{"text":"Na","char_span":[0,2],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"des","char_span":[4,7],"syllables":[{"text":"","stress":null,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"d","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɛ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"geht","char_span":[8,12],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"g","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"leider","char_span":[13,19],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ai","nucleus":true,"alts":[["aɪ",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"d","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["ɐ",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453],["ɐ",-0.6931471805599453],["",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"net","char_span":[20,23],"syllables":[{"text":"","stress":null,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[[{"text":"","stress":null,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɛ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null}]}]],"uncertain":false,"oov":false}]},"nwn-a11-batch2-dialoge1-001":{"format":"pronunciada-target","version":1,"lang":"de","text":"Guten Abend, ich bin Peer Claasen. Und wie heißen Sie? Hallo, ich bin Susanne Müller.","warnings":[],"words":[{"text":"Guten","char_span":[0,5],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"g","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"uː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Abend","char_span":[6,11],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɑː","nucleus":true,"alts":[["aː",-0.6931471805599453],["ʔɑː",-1.3862943611198906]],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"b","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"m","nucleus":false,"alts":[["n",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"ich","char_span":[13,16],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɪ","nucleus":true,"alts":[["ʔɪ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"ç","nucleus":false,"alts":[["x",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"bin","char_span":[17,20],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"b","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɪ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Peer","char_span":[21,25],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"p","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eːɐ","nucleus":true,"alts":[["eːʀ",-0.6931471805599453],["eː",-1.3862943611198906]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Claasen","char_span":[26,33],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"aː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"z","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Und","char_span":[35,38],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ʊ","nucleus":true,"alts":[["n̩",-1.3862943611198906],["ʔʊ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[["",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"d","nucleus":false,"alts":[["",-0.6931471805599453],["t",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"wie","char_span":[39,42],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"v","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[["i",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"heißen","char_span":[43,49],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ai","nucleus":true,"alts":[["aɪ",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Sie","char_span":[50,53],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"z","nucleus":false,"alts":[["s",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[["ə",-1.3862943611198906],["i",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Hallo","char_span":[55,60],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"oː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"ich","char_span":[62,65],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɪ","nucleus":true,"alts":[["ʔɪ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"ç","nucleus":false,"alts":[["x",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"bin","char_span":[66,69],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"b","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɪ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Susanne","char_span":[70,77],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"z","nucleus":false,"alts":[["s",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"uː","nucleus":true,"alts":[["u",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"z","nucleus":false,"alts":[["s",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[["e",-0.6931471805599453],["ə",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Müller","char_span":[78,84],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ʏ","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["ɐ",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453],["ɐ",-0.6931471805599453],["",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false}]},"nwn-a11-batch2-dialoge1-002":{"format":"pronunciada-target","version":1,"lang":"de","text":"Hallo, ich heiße Thomas. Und wer bist du? Maja. Entschuldigung, wie heißt du? Maja, ich heiße Maja.","warnings":[],"words":[{"text":"Hallo","char_span":[0,5],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"oː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"ich","char_span":[7,10],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɪ","nucleus":true,"alts":[["ʔɪ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"ç","nucleus":false,"alts":[["x",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"heiße","char_span":[11,16],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ai","nucleus":true,"alts":[["aɪ",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[["e",-0.6931471805599453],["ə",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Thomas","char_span":[17,23],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"oː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Und","char_span":[25,28],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ʊ","nucleus":true,"alts":[["n̩",-1.3862943611198906],["ʔʊ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[["",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"d","nucleus":false,"alts":[["",-0.6931471805599453],["t",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"wer","char_span":[29,32],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"v","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eːɐ","nucleus":true,"alts":[["eːʀ",-0.6931471805599453],["eː",-1.3862943611198906]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"bist","char_span":[33,37],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"b","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɪ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"t","nucleus":false,"alts":[["",-1.3862943611198906]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"du","char_span":[38,40],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"d","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"uː","nucleus":true,"alts":[["u",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Maja","char_span":[42,46],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"j","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"aː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"aː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"j","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]}]],"uncertain":false,"oov":false},{"text":"Entschuldigung","char_span":[48,62],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɛ","nucleus":true,"alts":[["ʔɛ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ʃ","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ʊ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"d","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɪ","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"g","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ʊ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"ŋ","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"wie","char_span":[64,67],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"v","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[["i",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"heißt","char_span":[68,73],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ai","nucleus":true,"alts":[["aɪ",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"t","nucleus":false,"alts":[["",-1.3862943611198906]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"du","char_span":[74,76],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"d","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"uː","nucleus":true,"alts":[["u",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Maja","char_span":[78,82],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"j","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"aː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"aː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"j","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]}]],"uncertain":false,"oov":false},{"text":"ich","char_span":[84,87],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɪ","nucleus":true,"alts":[["ʔɪ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"ç","nucleus":false,"alts":[["x",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"heiße","char_span":[88,93],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ai","nucleus":true,"alts":[["aɪ",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[["e",-0.6931471805599453],["ə",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Maja","char_span":[94,98],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"j","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"aː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"aː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"j","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]}]],"uncertain":false,"oov":false}]},"nwn-a11-batch2-beruf-009":{"format":"pronunciada-target","version":1,"lang":"de","text":"Was sind Sie von Beruf, Herr Atan?","warnings":[],"words":[{"text":"Was","char_span":[0,3],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"v","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"sind","char_span":[4,8],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"z","nucleus":false,"alts":[["s",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"ɪ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"t","nucleus":false,"alts":[["d",-0.6931471805599453],["",-1.3862943611198906]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Sie","char_span":[9,12],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"z","nucleus":false,"alts":[["s",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[["ə",-1.3862943611198906],["i",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"von","char_span":[13,16],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"f","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"oː","nucleus":true,"alts":[["ɔ",-0.6931471805599453],["o",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Beruf","char_span":[17,22],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"b","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"uː","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"f","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Herr","char_span":[24,28],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɛ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453],["ɐ",-0.6931471805599453],["",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Atan","char_span":[29,33],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"aː","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false}]},"nwn-a11-batch2-beruf-012":{"format":"pronunciada-target","version":1,"lang":"de","text":"Ich arbeite in einem großen Krankenhaus in Berlin, in der Charité.","warnings":[],"words":[{"text":"Ich","char_span":[0,3],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɪ","nucleus":true,"alts":[["ʔɪ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"ç","nucleus":false,"alts":[["x",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"arbeite","char_span":[4,11],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"a","nucleus":true,"alts":[["ʔa",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453],["ɐ",-0.6931471805599453],["",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"b","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ai","nucleus":true,"alts":[["aɪ",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[["e",-0.6931471805599453],["ə",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"in","char_span":[12,14],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɪ","nucleus":true,"alts":[["iː",-0.6931471805599453],["ʔɪ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"einem","char_span":[15,20],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ai","nucleus":true,"alts":[["aɪ",-0.6931471805599453],["ʔai",-1.3862943611198906]],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"m","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"großen","char_span":[21,27],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"g","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"oː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Krankenhaus","char_span":[28,39],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"ŋ","nucleus":false,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]},{"text":"","stress":2,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"au","nucleus":true,"alts":[["aʊ",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"s","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"in","char_span":[40,42],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɪ","nucleus":true,"alts":[["iː",-0.6931471805599453],["ʔɪ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Berlin","char_span":[43,49],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"b","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɛ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453],["ɐ",-0.6931471805599453],["",-0.6931471805599453]],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"in","char_span":[51,53],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ɪ","nucleus":true,"alts":[["iː",-0.6931471805599453],["ʔɪ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"der","char_span":[54,57],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"d","nucleus":false,"alts":[["dɛ",-1.3862943611198906]],"tense":null,"length":null},{"ipa":"eːɐ","nucleus":true,"alts":[["ɐ",-0.6931471805599453],["əʀ",-0.6931471805599453],["eːʀ",-0.6931471805599453],["eː",-1.3862943611198906]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Charité","char_span":[58,65],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ʃ","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"ʁ","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"i","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"eː","nucleus":true,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false}]},"nwn-a11-batch2-beruf-017":{"format":"pronunciada-target","version":1,"lang":"de","text":"Vielen Dank, Herr Atan.","warnings":[],"words":[{"text":"Vielen","char_span":[0,6],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"f","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"iː","nucleus":true,"alts":[],"tense":null,"length":null}]},{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"l","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ə","nucleus":true,"alts":[["",-0.6931471805599453]],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Dank","char_span":[7,11],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"d","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"ŋ","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"k","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Herr","char_span":[13,17],"syllables":[{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"h","nucleus":false,"alts":[],"tense":null,"length":null},{"ipa":"ɛ","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"ʀ","nucleus":false,"alts":[["ʁ",-0.6931471805599453],["ɾ",-0.6931471805599453],["r",-0.6931471805599453],["ɐ",-0.6931471805599453],["",-0.6931471805599453]],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false},{"text":"Atan","char_span":[18,22],"syllables":[{"text":"","stress":0,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"a","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"t","nucleus":false,"alts":[],"tense":null,"length":null}]},{"text":"","stress":1,"tone":null,"tone_lexical":null,"tone_alts":[],"phones":[{"ipa":"aː","nucleus":true,"alts":[],"tense":null,"length":null},{"ipa":"n","nucleus":false,"alts":[],"tense":null,"length":null}]}],"alternatives":[],"uncertain":false,"oov":false}]}};
// V1.13: per-trainee automatic advancement. Existing databases and backup schema are unchanged.
const advanceInt=(value,fallback,min,max)=>value===null||value===''||!Number.isFinite(Number(value))?fallback:clamp(Math.round(Number(value)),min,max);
const advancePrefs=p=>({autoAdvance:p?.autoAdvance===true,autoAdvanceScore:advanceInt(p?.autoAdvanceScore,90,50,100),autoAdvanceSeconds:advanceInt(p?.autoAdvanceSeconds,5,1,60)});
// V1.18: display-only per-profile choices, isolated from cards and results.
const appearanceThemes=Object.freeze([
 {id:'midnight',label:'أزرق ليلي',sw1:'#142539',sw2:'#4e80b1'},
 {id:'onyx',label:'أسود وبنفسجي',sw1:'#181522',sw2:'#8c72bc'},
 {id:'ocean',label:'أزرق هادئ',sw1:'#3a566e',sw2:'#a9c7d8'},
 {id:'forest',label:'أخضر غابي',sw1:'#274941',sw2:'#90be9e'},
 {id:'rose',label:'وردي ناعم',sw1:'#f9e3ed',sw2:'#bf6596'},
 {id:'lilac',label:'لافندر',sw1:'#ebe0fa',sw2:'#9674ba'},
 {id:'mint',label:'نعناعي فاتح',sw1:'#e5f4e9',sw2:'#72aa98'}
]);
const appearanceDepths=['soft','bold','glass'];
const appearanceRoles=['auto','adult','shams','roua','nada'];
const familyLooks=Object.freeze({adult:{theme:'midnight',depth:'bold',name:''},shams:{theme:'onyx',depth:'bold',name:'شمس'},roua:{theme:'ocean',depth:'glass',name:'رؤى'},nada:{theme:'rose',depth:'soft',name:'ندى'}});
function appearanceRole(p){
 const explicit=p?.appearanceRole;if(appearanceRoles.includes(explicit)&&explicit!=='auto')return explicit;
 const name=String(p?.name||'').trim().normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/ـ/g,'').split(/[\s_-]+/)[0];
 if(['شمس','shams','chams','shamss','chamss'].includes(name))return 'shams';
 if(['روى','روي','روا','روءى','رواء','roua','rouaa','roaa','roa','rua','ruaa','ruwa'].includes(name))return 'roua';
 if(['ندى','ندي','nada','nadaa'].includes(name))return 'nada';
 return 'adult';
}
function appearancePrefs(p){
 const role=appearanceRole(p),fallback=familyLooks[role],saved=p?.appearance;
 if(role==='adult')return {role,theme:fallback.theme,depth:fallback.depth};
 return {role,theme:appearanceThemes.some(t=>t.id===saved?.theme)?saved.theme:fallback.theme,depth:appearanceDepths.includes(saved?.depth)?saved.depth:fallback.depth};
}
function cleanAppearance(p){
 const out={};if(appearanceRoles.includes(p?.appearanceRole)&&p.appearanceRole!=='auto')out.appearanceRole=p.appearanceRole;
 if(p?.appearance&&typeof p.appearance==='object'){
  const a={};if(appearanceThemes.some(t=>t.id===p.appearance.theme))a.theme=p.appearance.theme;if(appearanceDepths.includes(p.appearance.depth))a.depth=p.appearance.depth;
  if(Object.keys(a).length)out.appearance=a;
 }
 return out;
}

const fresh=(id,name)=>({id,name,position:builtins[0].id,goal:90,adaptive:false,speed:1,repeats:1,sound:true,autoListen:true,...advancePrefs(),history:{}});
function attemptsOf(value){
 if(!Array.isArray(value))return [];
 return value.filter(a=>a&&Number.isFinite(a.score)&&a.score>=0&&a.score<=100).map(a=>({
   score:Math.round(a.score), goal:Number.isFinite(a.goal)?clamp(Math.round(a.goal),50,100):null, date:str(a.date,40), completeness:Number.isFinite(a.completeness)?clamp(a.completeness,0,100):null,...(dd1294CleanDiagnostic(a.diagnostic)?{diagnostic:dd1294CleanDiagnostic(a.diagnostic)}:{}),
   words:Array.isArray(a.words)?a.words.slice(0,200).filter(w=>w&&typeof w.text==='string').map(w=>({text:str(w.text,100),score:Number.isFinite(w.score)?clamp(Math.round(w.score),0,100):null,omitted:!!w.omitted,...(dd1294CleanWord(w.detail)?{detail:dd1294CleanWord(w.detail)}:{}),phones:Array.isArray(w.phones)?w.phones.slice(0,100).filter(p=>p&&typeof p.ipa==='string').map(p=>({ipa:str(p.ipa,30),score:Number.isFinite(p.score)?clamp(Math.round(p.score),0,100):null})):[]})):[]
 }));
}
function cleanProfile(p){
 if(!p||!safeId(p.id)||!str(p.name,40))return null;
 const h={};if(p.history&&typeof p.history==='object')for(const [k,v] of Object.entries(p.history))if(safeId(k))h[k]=attemptsOf(v);
 return {...fresh(p.id,str(p.name,40)),position:safeId(p.position)?p.position:builtins[0].id,goal:clamp(Math.round(Number(p.goal)||90),50,100),adaptive:!!p.adaptive,speed:[.75,1,1.15].includes(Number(p.speed))?Number(p.speed):1,repeats:[1,2,3,5].includes(Number(p.repeats))?Number(p.repeats):1,sound:p.sound!==false,autoListen:p.autoListen!==false,...advancePrefs(p),...cleanAppearance(p),history:h};
}
function cleanItem(x){
 if(!x||!safeId(x.id)||!safeId(x.lesson)||!LEVELS.includes(x.level)||!str(x.title,100)||!str(x.text,500)||x.text.trim().length>500)return null;
 const item={id:x.id,lesson:x.lesson,level:x.level,title:str(x.title,100),text:str(x.text,500),ipa:str(x.ipa),ar:str(x.ar)};
 if(targetCompatible(x))item.target=x.target;
 else if(!hasTarget(x)&&Object.hasOwn(preparedListeningTargets,item.id)){
  const target=preparedListeningTargets[item.id];
  if(target.text===item.text)item.target=target;
 }
 return item;
}
function cleanState(x){
 if(!x||!Array.isArray(x.profiles)||!Array.isArray(x.extra))return null;
 const profiles=x.profiles.map(cleanProfile).filter(Boolean).filter((p,i,a)=>a.findIndex(q=>q.id===p.id)===i);
 if(!profiles.length)return null;
 const seen=new Set(builtins.map(x=>x.id));const extra=x.extra.map(cleanItem).filter(p=>{if(!p||seen.has(p.id))return false;seen.add(p.id);return true});
 return {version:13,profiles,extra,active:profiles.some(p=>p.id===x.active)?x.active:profiles[0].id};
}
// V1.11: keep the original version-1 state record intact. Upgrade all new
// stores and copy the data in ONE IndexedDB version-change transaction.
// The audio database, PIN storage, existing backup format and score engine
// are deliberately unchanged.
const STATE_DB='deutsch-drill-state';
const STATE_STORE='state';
const STATE_KEY='current';
const STATE_VERSION=2;
const DATA_STORE='data-v2';
const RESULT_STORE='attempts-v2';
const META_KEY='meta',CATALOG_KEY='catalog',PROFILES_KEY='profiles';
const invalidStorage=()=>Error('تعذر التحقق من البيانات المخزنة. لم تُستبدل بنسخة فارغة.');
function fromLegacy(){
 const raw=localStorage.getItem(KEY);
 if(raw!==null){
  const original=JSON.parse(raw), migrated=cleanState(original);
  if(!migrated||migrated.extra.length!==original.extra.length||migrated.profiles.length!==original.profiles.length)
   throw Error('تعذر التحقق من بيانات الإصدار السابق. لم تُحذف البيانات الأصلية.');
  return {state:migrated,migrated:true};
 }
 const p=fresh('ramadan','Ramadan'),old=read('drill-v1',{});
 for(let i=0;i<3;i++){const scores=old?.[i];if(Array.isArray(scores))p.history['legacy-'+i]=scores.filter(x=>Number.isFinite(x)&&x>=0&&x<=100).map(score=>({score:Math.round(score),date:'',completeness:null,words:[]}))}
 p.position=builtins[clamp(Number(localStorage.getItem('drill-position'))||0,0,2)]?.id||p.position;
 p.sound=localStorage.getItem('drill-sound')!=='off';
 return {state:{version:13,active:p.id,profiles:[p],extra:[]},migrated:false};
}
// Validate through the existing V1.10 checks, plus ensure no history keys or
// attempts would be silently dropped. The stored partition uses the original
// records, not the normalized copies, preserving every existing reference.
function checkedState(raw){
 const cleaned=cleanState(raw);
 if(!cleaned||raw.version!==13||cleaned.extra.length!==raw.extra.length||cleaned.profiles.length!==raw.profiles.length||cleaned.active!==raw.active)throw invalidStorage();
 for(let i=0;i<raw.profiles.length;i++){
  const p=raw.profiles[i],q=cleaned.profiles[i];
  if(p.id!==q.id||!p.history||typeof p.history!=='object'||Array.isArray(p.history))throw invalidStorage();
  const keys=Object.keys(p.history);if(keys.length!==Object.keys(q.history).length)throw invalidStorage();
  for(const k of keys)if(!safeId(k)||!Array.isArray(p.history[k])||!Array.isArray(q.history[k])||p.history[k].length!==q.history[k].length)throw invalidStorage();
 }
 return cleaned;
}
function profileSettings(profiles){
 return profiles.map(({history,...settings})=>settings);
}
function partitionState(raw,revision,migrated){
 checkedState(raw);
 if(!Number.isSafeInteger(revision)||revision<1)throw invalidStorage();
 const rows=[];let historyCount=0,attemptCount=0;
 for(const p of raw.profiles){
  let order=0;
  for(const [sid,history] of Object.entries(p.history)){
   rows.push({key:[p.id,sid,0],count:history.length,order:order++});historyCount++;
   for(let i=0;i<history.length;i++){rows.push({key:[p.id,sid,i+1],attempt:history[i]});attemptCount++}
  }
 }
 return {
  meta:{format:'deutsch-drill-split-v1',revision,migrated:!!migrated,active:raw.active,profileIds:raw.profiles.map(p=>p.id),catalogCount:raw.extra.length,historyCount,attemptCount},
  catalog:raw.extra,profiles:profileSettings(raw.profiles),rows
 };
}
// Reconstruct the public version-13 backup shape without creating or changing
// any score. Headers retain even empty history arrays and original key order.
function joinState(meta,catalog,profiles,rows){
 if(meta?.format!=='deutsch-drill-split-v1'||!Number.isSafeInteger(meta.revision)||meta.revision<1||!Array.isArray(catalog)||!Array.isArray(profiles)||!Array.isArray(rows)||!Array.isArray(meta.profileIds)||meta.profileIds.length!==profiles.length||catalog.length!==meta.catalogCount||!Number.isSafeInteger(meta.historyCount)||meta.historyCount<0||!Number.isSafeInteger(meta.attemptCount)||meta.attemptCount<0||rows.length!==meta.historyCount+meta.attemptCount)throw invalidStorage();
 const buckets=new Map();
 for(let i=0;i<profiles.length;i++){
  const p=profiles[i];if(!p||!safeId(p.id)||p.id!==meta.profileIds[i]||buckets.has(p.id))throw invalidStorage();
  buckets.set(p.id,new Map());
 }
 let historyCount=0,attemptCount=0;
 for(const row of rows){
  if(!row||!Array.isArray(row.key)||row.key.length!==3)throw invalidStorage();
  const [pid,sid,index]=row.key,bucket=buckets.get(pid);
  if(!bucket||!safeId(sid)||!Number.isSafeInteger(index)||index<0)throw invalidStorage();
  if(!bucket.has(sid))bucket.set(sid,{header:null,attempts:new Map()});
  const group=bucket.get(sid);
  if(index===0){
   if(group.header||!Number.isSafeInteger(row.count)||row.count<0||!Number.isSafeInteger(row.order)||row.order<0)throw invalidStorage();
   group.header=row;historyCount++;
  }else{
   if(group.attempts.has(index)||!row.attempt||typeof row.attempt!=='object')throw invalidStorage();
   group.attempts.set(index,row.attempt);attemptCount++;
  }
 }
 if(historyCount!==meta.historyCount||attemptCount!==meta.attemptCount)throw invalidStorage();
 const joined=profiles.map(p=>{
  const groups=[...buckets.get(p.id).entries()];
  if(groups.some(([,g])=>!g.header||g.attempts.size!==g.header.count))throw invalidStorage();
  groups.sort((a,b)=>a[1].header.order-b[1].header.order);
  const history={};
  for(let i=0;i<groups.length;i++){
   const [sid,g]=groups[i];if(g.header.order!==i)throw invalidStorage();
   const list=[];
   for(let j=1;j<=g.header.count;j++){if(!g.attempts.has(j))throw invalidStorage();list.push(g.attempts.get(j))}
   history[sid]=list;
  }
  return {...p,history};
 });
 return {version:13,active:meta.active,profiles:joined,extra:catalog};
}
function writePartition(data,results,parts,replace=false){
 if(replace)results.clear();
 data.put(parts.catalog,CATALOG_KEY);
 data.put(parts.profiles,PROFILES_KEY);
 for(const row of parts.rows)results.add(row);
 data.put(parts.meta,META_KEY);
}
function openStateDB(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(STATE_DB,STATE_VERSION);let blocked=false,failure;
  req.onupgradeneeded=()=>{
   const db=req.result,tx=req.transaction;
   if(blocked){tx.abort();return}
   $('boot-status').textContent='جارٍ تجهيز الحفظ السريع والتحقق من الدروس والنتائج القديمة. قد تستغرق المرة الأولى بعض الوقت؛ لا تغلق التطبيق.';
   try{
    if(!db.objectStoreNames.contains(STATE_STORE))db.createObjectStore(STATE_STORE);
    const data=db.createObjectStore(DATA_STORE),results=db.createObjectStore(RESULT_STORE,{keyPath:'key'});
    const legacy=tx.objectStore(STATE_STORE).get(STATE_KEY);
    legacy.onsuccess=()=>{
     try{
      const record=legacy.result===undefined?{...fromLegacy(),revision:1}:legacy.result;
      if(!record||!record.state)throw invalidStorage();
      const parts=partitionState(record.state,record.revision,record.migrated||legacy.result!==undefined);
      // Validate the new representation before writing. All changes below
      // either commit together, or the upgrade rolls back to schema version 1.
      checkedState(joinState(parts.meta,parts.catalog,parts.profiles,parts.rows));
      writePartition(data,results,parts);
      // Never delete/modify the original STATE_STORE record.
     }catch(e){failure=e;tx.abort()}
    };
   }catch(e){failure=e;tx.abort()}
  };
  req.onsuccess=()=>{if(blocked){req.result.close();return}resolve(req.result)};
  req.onerror=()=>reject(failure||req.error||Error('تعذر فتح قاعدة البيانات.'));
  req.onblocked=()=>{blocked=true;reject(Error('أغلق جميع نوافذ التطبيق الأخرى ثم أعد فتحه.'))};
 });
}
const db=await openStateDB();
db.onversionchange=()=>{db.close();storageError('أغلق التطبيق وأعد فتحه لتحديث قاعدة البيانات.')};
function initializeState(){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction([DATA_STORE,RESULT_STORE],'readonly'),data=tx.objectStore(DATA_STORE);
  const meta=data.get(META_KEY),catalog=data.get(CATALOG_KEY),profiles=data.get(PROFILES_KEY),rows=tx.objectStore(RESULT_STORE).getAll();
  tx.onabort=()=>reject(tx.error||invalidStorage());
  tx.oncomplete=()=>{
   try{
    const m=meta.result,raw=joinState(m,catalog.result,profiles.result,rows.result),cleaned=checkedState(raw);
    resolve({state:cleaned,revision:m.revision,migrated:m.migrated});
   }catch(e){reject(e)}
  };
 });
}
const initial=await initializeState();
let state=initial.state, revision=initial.revision;
let writeQueue=Promise.resolve();
function storageError(message){const el=$('storage-error');el.textContent=message;el.hidden=!message}
function storageStatus(){
 $('storage-status').textContent=(initial.migrated?'تم التحقق من نقل البيانات السابقة. ':'')+
 'الحفظ المحلي السريع جاهز · '+state.extra.length+' جملة مضافة · '+state.profiles.length+' متدرب. المقاطع البشرية محفوظة في مخزنها المحلي.';
}
// All writes share the revision check and are atomic. Normal practice never
// reads or writes the catalogue, and an attempt writes just one new result,
// its small per-sentence counter, and the revision metadata.
function writeState(kind,payload){
 return new Promise((resolve,reject)=>{
  const needsResults=kind==='attempt'||kind==='replace';
  const tx=db.transaction(needsResults?[DATA_STORE,RESULT_STORE]:[DATA_STORE],'readwrite'),data=tx.objectStore(DATA_STORE),results=needsResults?tx.objectStore(RESULT_STORE):null;
  let failure,nextRevision;
  const abort=e=>{failure=e;try{tx.abort()}catch{}};
  tx.oncomplete=()=>{revision=nextRevision;resolve()};
  tx.onabort=()=>reject(failure||tx.error||Error('تعذر حفظ البيانات.'));
  const req=data.get(META_KEY);
  req.onsuccess=()=>{
   try{
    const old=req.result;
    if(old?.format!=='deutsch-drill-split-v1'||old.revision!==revision)throw Error('تغيرت البيانات في نافذة أخرى. صدّر نسخة احتياطية عند الحاجة ثم أغلق النوافذ وأعد فتح التطبيق.');
    if(revision>=Number.MAX_SAFE_INTEGER)throw invalidStorage();
    nextRevision=revision+1;
    const meta={...old,revision:nextRevision};
    if(kind==='profiles'){
     const ids=payload.profiles.map(p=>p.id);
     if(!ids.includes(payload.active)||new Set(ids).size!==ids.length||old.profileIds.some(id=>!ids.includes(id)))throw invalidStorage();
     data.put(payload.profiles,PROFILES_KEY);meta.active=payload.active;meta.profileIds=ids;data.put(meta,META_KEY);
    }else if(kind==='catalog'){
     data.put(payload.catalog,CATALOG_KEY);meta.catalogCount=payload.catalog.length;data.put(meta,META_KEY);
    }else if(kind==='replace'){
     const parts={...payload,meta:{...payload.meta,revision:nextRevision,migrated:old.migrated}};
     writePartition(data,results,parts,true);
    }else if(kind==='attempt'){
     const {pid,sid,count,order,attempt}=payload;
     if(!old.profileIds.includes(pid)||!safeId(sid)||!Number.isSafeInteger(count)||count<0||!Number.isSafeInteger(order)||order<0)throw invalidStorage();
     const headerReq=results.get([pid,sid,0]);
     headerReq.onsuccess=()=>{
      try{
       const header=headerReq.result;
       if(header?header.count!==count:count!==0)throw invalidStorage();
       results.put({key:[pid,sid,0],count:count+1,order:header?header.order:order});
       results.add({key:[pid,sid,count+1],attempt});
       if(!header)meta.historyCount++;
       meta.attemptCount++;data.put(meta,META_KEY);
      }catch(e){abort(e)}
     };
    }else throw invalidStorage();
   }catch(e){abort(e)}
  };
 });
}
function enqueueWrite(kind,payload){
 const job=writeQueue.then(async()=>{
  try{await writeState(kind,payload);storageError('');return true}
  catch(e){storageError('تعذر الحفظ: '+String(e.message||e)+' احتفظ بنسخة احتياطية قبل إغلاق التطبيق.');return false}
 });
 writeQueue=job.then(()=>undefined,()=>undefined);
 return job;
}
function save(candidate=state,kind='profiles'){
 try{
  // Capture only the affected partition. Existing immutable cards are not
  // cloned or serialized for position changes, profile settings or results.
  if(kind==='profiles')return enqueueWrite(kind,{active:candidate.active,profiles:structuredClone(profileSettings(candidate.profiles))});
  if(kind==='catalog')return enqueueWrite(kind,{catalog:candidate.extra.slice()});
  if(kind==='replace')return enqueueWrite(kind,partitionState(structuredClone(candidate),revision,initial.migrated));
  throw invalidStorage();
 }catch(e){storageError('تعذر تجهيز البيانات للحفظ. صدّر نسخة احتياطية قبل إغلاق التطبيق.');return Promise.resolve(false)}
}
function saveAttempt(who,sid,attempt){
 const keys=Object.keys(who.history),order=keys.indexOf(sid);
 return enqueueWrite('attempt',{pid:who.id,sid,count:(who.history[sid]||[]).length,order:order<0?keys.length:order,attempt:structuredClone(attempt)});
}
const profile=()=>state.profiles.find(p=>p.id===state.active);
const all=()=>[...builtins,...state.extra];
// Catalog arrays are immutable snapshots: imports and restore replace the array.
 // Cache lesson groups until the catalog changes, not on every control refresh.
 let groupedCatalog=null,cachedGroups=[],cachedGroupMap=new Map();
 const groups=()=>{
  if(groupedCatalog!==state.extra){const map=new Map();for(const x of all()){const k=x.level+'|'+x.lesson;if(!map.has(k))map.set(k,{key:k,level:x.level,title:x.title,items:[]});map.get(k).items.push(x)}
   cachedGroupMap=map;cachedGroups=[...map.values()].sort((a,b)=>LEVELS.indexOf(a.level)-LEVELS.indexOf(b.level));groupedCatalog=state.extra}
  return cachedGroups;
 };

let spy=null;
let current=all().find(x=>x.id===profile().position)||builtins[0];
let libraryLevel=current.level,phase='idle',engine=null,rec=null,stream=null,timer=null,started=0,recordingURL=null,activeTab='practice',speechToken=0,fx=null,animation=0,showSummary=false;
// Presentation-only state: deliberately not included in the persistent data.
let speechPlaying=false,resultShown=false;
// V1.28: in-memory mic preparation only. Capture starts before the green cue.
const MIC_WARMUP_MS=1000,MIC_START_TIMEOUT_MS=12000;
let micAttempt=null;
function micPreparing(){return phase==='starting'||phase==='warming'}
let advancePending=null,advanceInterval=null;
// A countdown exists only for a newly scored, successfully saved attempt.
// It cannot be resumed by reloading, viewing old results, or switching trainees.
function paintAutoAdvance(){
 const row=$('dock-advance'),pending=advancePending;
 row.hidden=!pending||activeTab!=='practice';
 if(pending&&!row.hidden){
  const remaining=Math.max(0,Math.ceil((pending.deadline-performance.now())/1000));
  const msg=(pending.last?'عرض نتيجة الدرس':'الانتقال للبطاقة التالية')+' خلال '+remaining+' ث';
  if($('dock-advance-text').textContent!==msg)$('dock-advance-text').textContent=msg;
 }
 measureDock();
}
function cancelAutoAdvance(){
 if(advanceInterval!==null)clearInterval(advanceInterval);
 advanceInterval=null;
 if(!advancePending)return;
 advancePending=null;paintAutoAdvance();
}
function validAdvance(pending){
 const p=profile(),prefs=advancePrefs(p);
 return pending===advancePending&&phase==='idle'&&activeTab==='practice'&&!document.hidden&&!speechPlaying&&$('audio').paused&&
  current.id===pending.card&&p.id===pending.profile&&prefs.autoAdvance&&prefs.autoAdvanceScore===pending.threshold&&prefs.autoAdvanceSeconds===pending.seconds;
}
function startAutoAdvance(score,who,item){
 cancelAutoAdvance();
 const prefs=advancePrefs(who);
 if(!prefs.autoAdvance||!Number.isFinite(score)||score<prefs.autoAdvanceScore||!hasTarget(item)||who!==profile()||item!==current||phase!=='idle'||activeTab!=='practice'||document.hidden||speechPlaying||!$('audio').paused)return;
 const items=group().items;
 const pending={card:item.id,profile:who.id,threshold:prefs.autoAdvanceScore,seconds:prefs.autoAdvanceSeconds,deadline:performance.now()+prefs.autoAdvanceSeconds*1000,last:items.at(-1)?.id===item.id};
 advancePending=pending;paintAutoAdvance();
 advanceInterval=setInterval(()=>{
  if(advancePending!==pending)return;
  if(!validAdvance(pending)){cancelAutoAdvance();return}
  if(performance.now()>=pending.deadline){cancelAutoAdvance();forward();return}
  paintAutoAdvance();
 },100);
}
$('dock-stay').onclick=cancelAutoAdvance;
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelSpeech()});
window.addEventListener('pagehide',cancelAutoAdvance);
let engineLoading=false,engineProgress=null,engineText='',autoAttempted=false,autoTimer=null;
const displayTitle=g=>g.items.every(hasTarget)?g.title.replace(/استماع فقط/g,'استماع وتقييم'):g.title;
const group=()=>{groups();return cachedGroupMap.get(current.level+'|'+current.lesson)};
const hist=(x=current,p=profile())=>p.history[x.id]||[];
const best=(x=current,p=profile())=>{const h=hist(x,p);return h.length?Math.max(...h.map(a=>a.score)):null};
const attained=x=>(best(x)??-1)>=profile().goal;
function goalFor(x=current){const p=profile(),b=best(x);return p.adaptive&&b!==null?Math.min(p.goal,Math.max(Math.min(65,p.goal),b+5)):p.goal}
const point=(n,r)=>[150-r*Math.cos(n*Math.PI/100),145-r*Math.sin(n*Math.PI/100)];
for(let n=0;n<100;n+=2){const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',`M${point(n,120)} A120 120 0 0 1 ${point(n+2,120)}`);p.setAttribute('stroke',color(n));p.setAttribute('stroke-width',20);p.setAttribute('fill','none');$('arcs').append(p)}
function gauge(n){$('score').textContent=n==null?'—':n+'%';$('score').style.fill=scoreInk(n);const p=n==null?[150,145]:point(n,100);$('needle').setAttribute('x2',p[0]);$('needle').setAttribute('y2',p[1])}
function status(s){
 $('status').textContent=s;$('status').dataset.micState=micPreparing()?'wait':phase==='recording'?'ready':'';
 if(phase==='recording')updateDockTime();
 else renderDock();
}
function statusAt(where){const slot=$(where+'-status-slot');if($('status').parentNode!==slot)slot.append($('busy'),$('status'))}
function scrollPanel(id){$(id).scrollIntoView({behavior:'auto',block:'start',inline:'nearest'})}
function scoringView(){resultShown=true;statusAt('result');scrollPanel('result-panel')}
function settingsStatus(s){$('settings-status').textContent=s}
function silence(){if(fx){const old=fx;fx=null;old.close().catch(()=>{})}}
function unlockSound(){if(!profile().sound)return;try{fx??=new AudioContext();if(fx.state==='suspended')fx.resume().catch(()=>{})}catch{}}
function tone(freq,delay,duration,volume=.04){if(!profile().sound||!fx||fx.state!=='running')return;try{const o=fx.createOscillator(),g=fx.createGain(),t=fx.currentTime+delay;o.type='sine';o.frequency.value=freq;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(volume,t+.018);g.gain.exponentialRampToValueAtTime(.0001,t+duration);o.connect(g);g.connect(fx.destination);o.start(t);o.stop(t+duration+.01)}catch{}}
function animateScore(n,goal){const token=++animation,start=performance.now(),duration=250;for(let j=0;j<3;j++)tone(250+j*n*.65,j*.06,.055,.018);const notes=n>=goal?[523,659,784,1047]:n>=80?[523,659,784]:n>=70?[440,587]:[392,494];notes.forEach((f,j)=>tone(f,.19+j*.075,.11));return new Promise(resolve=>{function frame(now){if(token!==animation){resolve();return}const t=Math.min(1,(now-start)/duration);gauge(Math.round(n*(1-(1-t)**2)));if(t<1)requestAnimationFrame(frame);else resolve()}requestAnimationFrame(frame);setTimeout(()=>{if(token===animation)gauge(n);resolve()},350)})}
// Human reference audio is private, local, and stored separately from profile history.
let referenceDBPromise=null,reference=null,referenceLoading=false,referenceRequest=0,activeReference=null;
// V1.29.2: opt-in, local, non-destructive playback clarity for reference audio.
// No writes to clips, catalog, profiles, attempts, or parental monitoring.
const DD1292_CLARITY_KEY='dd1292-human-playback-clarity';
let dd1292Clarity=false;
try{dd1292Clarity=localStorage.getItem(DD1292_CLARITY_KEY)==='1'}catch{}
function dd1292RenderClarity(){
 const b=$('listen-clarity');if(!b)return;
 b.hidden=!reference;b.disabled=phase!=='idle';
 b.setAttribute('aria-pressed',String(dd1292Clarity));
 b.textContent='رفع وضوح الكلمات الخافتة: '+(dd1292Clarity?'مفعّل':'متوقف');
}
function dd1292SetClarity(){
 if(phase!=='idle'||speechPlaying||!reference)return;
 dd1292Clarity=!dd1292Clarity;
 try{localStorage.setItem(DD1292_CLARITY_KEY,dd1292Clarity?'1':'0')}catch{}
 dd1292RenderClarity();
}
function dd1292AttachClarity(player){
 const AudioCtx=window.AudioContext||window.webkitAudioContext;
 if(!AudioCtx)return null;
 let ctx=null;
 try{
  ctx=new AudioCtx();
  // Moderate compression and makeup gain; no pitch, speed, EQ, or file changes.
  const source=ctx.createMediaElementSource(player),comp=ctx.createDynamicsCompressor(),gain=ctx.createGain(),lim=ctx.createDynamicsCompressor();
  comp.threshold.value=-27;comp.knee.value=18;comp.ratio.value=3.5;comp.attack.value=.008;comp.release.value=.18;
  gain.gain.value=2.4;
  lim.threshold.value=-4;lim.knee.value=2;lim.ratio.value=15;lim.attack.value=.003;lim.release.value=.10;
  source.connect(comp);comp.connect(gain);gain.connect(lim);lim.connect(ctx.destination);
  return ctx;
 }catch{try{ctx?.close()?.catch(()=>{})}catch{}return null}
}
function referenceDB(){
 if(!referenceDBPromise)referenceDBPromise=new Promise((resolve,reject)=>{
  const req=indexedDB.open('deutsch-drill-reference-audio',1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('clips'))req.result.createObjectStore('clips',{keyPath:'id'})};
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();referenceDBPromise=null};resolve(db)};
  req.onerror=()=>reject(req.error||Error('تعذر فتح مخزن الصوت.'));
 }).catch(e=>{referenceDBPromise=null;throw e});
 return referenceDBPromise;
}
async function getReference(id){
 const db=await referenceDB();return new Promise((resolve,reject)=>{
  const req=db.transaction('clips','readonly').objectStore('clips').get(id);req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error);
 });
}
function decodeReference(x,item){
 const a=x.referenceAudio;if(a==null)return null;
 if(a.mime!=='audio/mpeg'||typeof a.base64!=='string'||!a.base64.length||a.base64.length>4*1024*1024||!/^([A-Za-z0-9+/]+={0,2})$/.test(a.base64))throw Error('مقطع صوتي غير صالح: '+item.text);
 let bytes;try{bytes=Uint8Array.from(atob(a.base64),c=>c.charCodeAt(0))}catch{throw Error('تعذر قراءة مقطع صوتي.')}
 if(bytes.length<30||!(bytes[0]===73&&bytes[1]===68&&bytes[2]===51)&&!(bytes[0]===255&&(bytes[1]&224)===224))throw Error('ملف الصوت ليس MP3 صالحًا.');
 return {id:item.id,text:item.text,source:str(a.source,160)||'تسجيل بشري محلي',blob:new Blob([bytes],{type:'audio/mpeg'})};
}
async function storeReferences(clips){
 if(!clips.length)return;
 const db=await referenceDB();await new Promise((resolve,reject)=>{
  const tx=db.transaction('clips','readwrite');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error('تعذر حفظ الصوت.'));tx.onabort=()=>reject(tx.error||Error('أُلغي حفظ الصوت.'));
  for(const clip of clips)tx.objectStore('clips').put(clip);
 });
}
function renderReference(){
 const ready=!!reference;const label=$('reference-source');
 label.textContent=referenceLoading?'جارٍ التحقق من الصوت الأصلي…':ready?'🎧 الصوت البشري الأصلي · '+reference.source:'الصوت الآلي';
 label.classList.toggle('good',ready);$('listen-tts').hidden=!ready;$('listen-tts').disabled=phase!=='idle';dd1292RenderClarity();
 $('listen').disabled=phase!=='idle'||referenceLoading;renderDock();
}
async function refreshReference(){
 const token=++referenceRequest,item=current;reference=null;referenceLoading=true;renderReference();
 try{const clip=await getReference(item.id);if(token!==referenceRequest)return;if(clip?.text===item.text&&clip.blob instanceof Blob&&clip.blob.size>0)reference=clip}
 catch{/* Existing pronunciation remains usable if local audio storage is unavailable. */}
 finally{if(token===referenceRequest){referenceLoading=false;renderReference()}}
}
function releaseReference(){
 if(!activeReference)return;
 const {player,url,clarityContext,clarityTimer}=activeReference;activeReference=null;clearTimeout(clarityTimer);player.onended=null;player.onerror=null;player.pause();player.removeAttribute('src');player.load();URL.revokeObjectURL(url);try{clarityContext?.close()?.catch(()=>{})}catch{}
}
// V1.29: protect the very first syllable of synthetic speech. No changes to
// the card, IPA, original MP3, scoring, or persisted learner state.
let dd129Lead=null,dd129Utterance=null,dd129Immediate=false,dd129SpeechTimer=null;
// V1.29.1: some German system voices ignore the token "Oh" completely.
// A standalone German "O" is homophonous (/oː/). Substitute only in the
// playback input, never in the card, target or stored history.
function dd129OhAlias(text){
 return text.replace(/(^|[^\p{L}\p{M}\p{N}_])([Oo])h(?=$|[^\p{L}\p{M}\p{N}_])/gu,'$1O');
}
function dd129ClearSpeechTimer(){if(dd129SpeechTimer!==null){clearTimeout(dd129SpeechTimer);dd129SpeechTimer=null}}
function dd129SpeechDeadline(text,rate){
 const words=(text.match(/[\p{L}\p{N}]+/gu)||[]).length;
 // A short word has 7 seconds, and longer sentences are allowed much more
 // time, including slow speed, pauses, and the engine's own startup.
 return Math.max(7000,Math.ceil(5000+(words*900+text.length*45)/Math.max(.5,Number(rate)||1)));
}
function dd129StopLead(){
 const lead=dd129Lead;dd129Lead=null;if(!lead)return;
 clearTimeout(lead.timer);
 try{lead.osc?.stop()}catch{}
 try{lead.ctx?.close()?.catch(()=>{})}catch{}
}
function dd129SpeechText(text){
 // A short standalone German interjection can be swallowed by a voice when
 // treated as part of the following clause. Give it its own prosodic boundary.
 // This is a playback-only string; all lexical content is unchanged.
 const phrased=text.replace(/^(\s*(?:[„“”«»"']\s*)?(?:oh|ach|ah|aha|na|hm|hmm|äh|ähm|tja|oje|ups|wow))\s*,(?=\s|$)/iu,'$1!');
 const spoken=dd129OhAlias(phrased);return /^[\s]*[Oo]h[\s]*$/u.test(text)?'O!':spoken;
}
function dd129LeadIn(token,run,automatic){
 // Wake the output path without saying a dummy word or changing the volume of
 // the real utterance. Keep the low-level, short signal separate from speech.
 // On older browsers use speech synthesis directly; no extra permission.
 const C=window.AudioContext||window.webkitAudioContext;
 if(!C||dd129Immediate){run();return}
 let ctx,osc;
 try{
  ctx=new C();const gain=ctx.createGain();osc=ctx.createOscillator();
  const t=ctx.currentTime;osc.frequency.value=220;
  gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(.00005,t+.02);
  gain.gain.setValueAtTime(.00005,t+.45);gain.gain.linearRampToValueAtTime(0,t+.5);
  osc.connect(gain);gain.connect(ctx.destination);osc.start(t);osc.stop(t+.5);
  const lead={ctx,osc,timer:null};dd129Lead=lead;
  // Do not wait on a possibly blocked resume() promise. Safari and other
  // implementations may refuse deferred speech; the manual retry bypasses it.
  const pending=ctx.state==='suspended'?ctx.resume():null;
  Promise.resolve(pending).catch(()=>{});
  lead.timer=setTimeout(()=>{if(dd129Lead===lead&&token===speechToken&&phase==='idle')run()},250);
 }catch{
  try{osc?.stop()}catch{}try{ctx?.close()?.catch(()=>{})}catch{}
  dd129Lead=null;run();
 }
}
function finishSpeech(token){if(token!==speechToken)return;dd129ClearSpeechTimer();dd129Utterance=null;dd129StopLead();speechPlaying=false;renderDock()}
function cancelSpeech(){cancelAutoAdvance();speechToken++;dd129ClearSpeechTimer();releaseReference();dd129StopLead();const running=dd129Utterance;dd129Utterance=null;try{const synth=window.speechSynthesis;if(synth&&(running||synth.speaking||synth.pending))synth.cancel()}catch{}speechPlaying=false;renderDock()}
function playReference(count,automatic=false,plainFallback=false){
 if(phase!=='idle'||!reference)return;
 silence();$('audio').pause();cancelSpeech();const token=speechToken;
 const who=profile();
 const url=URL.createObjectURL(reference.blob);
 let player=new Audio(url),clarityContext=null;
 if(dd1292Clarity&&!plainFallback){
  clarityContext=dd1292AttachClarity(player);
  // A failed MediaElementSource attach can disconnect the original element.
  // Always make a new ordinary element on failure rather than risk silence.
  if(!clarityContext){player.removeAttribute('src');player.load();player=new Audio(url)}
 }
 const handle={player,url,clarityContext,clarityTimer:null,remaining:count,fallback:null};activeReference=handle;speechPlaying=true;renderDock();
 if(clarityContext){
  let fallbackStarted=false;
  const fallback=()=>{
   if(fallbackStarted||activeReference!==handle||token!==speechToken)return;
   fallbackStarted=true;releaseReference();finishSpeech(token);
   status('لم يتوفر تحسين الوضوح؛ سيُشغّل التسجيل الأصلي دون تغيير.');
   playReference(handle.remaining,automatic,true);
  };
  handle.fallback=fallback;
  try{clarityContext.resume().catch(fallback);handle.clarityTimer=setTimeout(()=>{if(clarityContext.state!=='running')fallback()},800)}
  catch{fallback();return}
 }
 const failed=e=>{if(token!==speechToken)return;releaseReference();finishSpeech(token);status(automatic&&e?.name==='NotAllowedError'?'تعذر بدء الاستماع تلقائيًا. اضغط «استمع» على هذا الجهاز.':'تعذر تشغيل التسجيل الأصلي. يمكنك اختيار الصوت الآلي.')};
 function once(n){
  if(token!==speechToken||phase!=='idle'||n<1)return;
  handle.remaining=n;player.currentTime=0;player.playbackRate=profile().speed;player.preservesPitch=true;
  const listenStarted=performance.now();
  player.onended=()=>{if(token!==speechToken)return;if(clarityContext&&clarityContext.state!=='running'){handle.fallback?.();return}spy?.event('listen',who,(performance.now()-listenStarted)/1000);if(n>1)setTimeout(()=>once(n-1),300);else{releaseReference();finishSpeech(token)}};
  player.onerror=failed;player.play().catch(failed);
 }
 once(count);
}
function speak(text,count=1,automatic=false){
 if(phase!=='idle')return;
 cancelAutoAdvance();
 if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){status('النطق الآلي غير متاح في هذا المتصفح.');return}
 if(!str(text))return;
 silence();$('audio').pause();cancelSpeech();const token=speechToken;
 const who=profile(),spoken=dd129SpeechText(text),synth=window.speechSynthesis;
 speechPlaying=true;renderDock();
 function once(n){
  if(token!==speechToken||phase!=='idle'||n<=0)return;
  try{
   const u=new SpeechSynthesisUtterance(spoken);u.lang='de-DE';u.rate=profile().speed;const voices=synth.getVoices();const v=voices.find(v=>v.lang.toLowerCase()==='de-de')||voices.find(v=>v.lang.toLowerCase().startsWith('de'));if(v)u.voice=v;
   dd129Utterance=u;
   let listenStarted=performance.now();
   u.onstart=()=>{if(token===speechToken&&dd129Utterance===u)listenStarted=performance.now()};
   u.onend=()=>{if(token!==speechToken||dd129Utterance!==u)return;dd129ClearSpeechTimer();dd129Utterance=null;dd129StopLead();spy?.event('listen',who,(performance.now()-listenStarted)/1000);if(n>1)setTimeout(()=>once(n-1),300);else finishSpeech(token)};
   u.onerror=e=>{if(token!==speechToken||dd129Utterance!==u)return;const delayed=!!dd129Lead;finishSpeech(token);if(e.error==='not-allowed'&&delayed)dd129Immediate=true;if(e.error!=='interrupted'&&e.error!=='canceled')status(e.error==='not-allowed'?'تعذر بدء الاستماع. اضغط «استمع» مرة أخرى على هذا الجهاز.':'تعذر تشغيل الصوت الألماني. تحقق من أصوات الجهاز.')};
   // Upper bound even when a broken system voice emits neither end nor error.
   // Do not count this as an actual completed listen or run another repetition.
   dd129ClearSpeechTimer();
   dd129SpeechTimer=setTimeout(()=>{
    if(token!==speechToken||dd129Utterance!==u)return;
    finishSpeech(token);try{synth.cancel()}catch{}
    status('توقف الصوت الآلي دون إشارة انتهاء. اضغط «استمع» للمحاولة مجددًا.');
   },dd129SpeechDeadline(spoken,u.rate));
   synth.speak(u);
  }catch(e){if(token===speechToken){finishSpeech(token);status('تعذر تشغيل الصوت الألماني. تحقق من أصوات الجهاز.')}}
 }
 dd129LeadIn(token,()=>once(count),automatic);
}
// Trigger asynchronous voice discovery before the learner's first listen.
try{window.speechSynthesis?.getVoices()}catch{}
function clearAudio(){dd1294Reset();dd125ResetCompare();$('audio').pause();$('audio').removeAttribute('src');$('audio').load();$('audio').hidden=true;if(recordingURL)URL.revokeObjectURL(recordingURL);recordingURL=null}
// Only the active daughter's display preferences are editable without the PIN.
// This function never reads/writes audio, results, targets, thresholds or locks.
const themeGrid=$('theme-grid');
for(const t of appearanceThemes){
 const b=document.createElement('button');b.type='button';b.className='theme-choice';b.dataset.themeChoice=t.id;b.setAttribute('aria-pressed','false');
 const sw=document.createElement('span');sw.className='theme-swatch';sw.style.setProperty('--sw1',t.sw1);sw.style.setProperty('--sw2',t.sw2);sw.setAttribute('aria-hidden','true');
 const label=document.createElement('span');label.textContent=t.label;b.append(sw,label);b.onclick=()=>changeAppearance({theme:t.id});themeGrid.append(b);
}
function renderAppearance(){
 const p=profile(),look=appearancePrefs(p),child=look.role!=='adult';
 const root=document.documentElement;
 if(root.dataset.theme!==look.theme){root.dataset.theme=look.theme;const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=getComputedStyle(root).getPropertyValue('--bg').trim()||'#101b2c';}
 if(root.dataset.depth!==look.depth)root.dataset.depth=look.depth;
 $('active-name').textContent=p.name;$('appearance-panel').hidden=!child;$('appearance-name').textContent=child?familyLooks[look.role].name:'';
 $('appearance-depth').value=look.depth;$('appearance-role').value=appearanceRoles.includes(p.appearanceRole)?p.appearanceRole:'auto';
 for(const b of themeGrid.children){b.setAttribute('aria-pressed',String(b.dataset.themeChoice===look.theme));b.disabled=!child||phase!=='idle'}
 $('appearance-depth').disabled=!child||phase!=='idle';$('appearance-reset').disabled=!child||phase!=='idle';
 $('appearance-role').disabled=!managerAccess();
}
async function changeAppearance(change){
 const p=profile(),look=appearancePrefs(p);
 if(activeTab!=='settings'||phase!=='idle'||look.role==='adult')return;
 const previous=p.appearance;
 const next=change===null?undefined:{theme:appearanceThemes.some(t=>t.id===change?.theme)?change.theme:look.theme,depth:appearanceDepths.includes(change?.depth)?change.depth:look.depth};
 if(next)p.appearance=next;else delete p.appearance;
 renderAppearance();$('appearance-status').textContent='جارٍ حفظ المظهر…';const ok=await save();
 if(!ok&&p.appearance===next){if(previous===undefined)delete p.appearance;else p.appearance=previous;}
 if(profile()===p){renderAppearance();$('appearance-status').textContent=ok?'تم حفظ مظهرك.':'تعذّر حفظ المظهر. لم يتغير التدريب.'}
}
$('appearance-depth').onchange=()=>changeAppearance({depth:$('appearance-depth').value});
$('appearance-reset').onclick=()=>changeAppearance(null);
$('appearance-role').onchange=async()=>{
 const p=profile(),role=$('appearance-role').value;
 if(!requireManager()||!appearanceRoles.includes(role)){renderAppearance();return}
 const previous=p.appearanceRole;if(role==='auto')delete p.appearanceRole;else p.appearanceRole=role;
 renderAppearance();const ok=await save();if(!ok&&(p.appearanceRole===role||role==='auto'&&p.appearanceRole===undefined)){if(previous===undefined)delete p.appearanceRole;else p.appearanceRole=previous;}
 if(profile()===p){renderAppearance();$('appearance-role-status').textContent=ok?'تم حفظ هوية المظهر دون تعديل بيانات التدريب.':'تعذّر حفظ هوية المظهر.'}
};

function renderProfiles(){const el=$('profile');el.replaceChildren();for(const p of state.profiles){const o=document.createElement('option');o.value=p.id;o.textContent=p.name;el.append(o)}el.value=state.active}
function renderSettings(){renderAppearance();const p=profile(),prefs=advancePrefs(p);$('goal').value=p.goal;$('adaptive').checked=p.adaptive;$('sound').checked=p.sound;$('speed').value=p.speed;$('repeats').value=p.repeats;$('auto-listen').checked=p.autoListen!==false;$('auto-advance').checked=prefs.autoAdvance;$('auto-advance-score').value=prefs.autoAdvanceScore;$('auto-advance-seconds').value=prefs.autoAdvanceSeconds;renderFastEvaluation()}
function showTab(tab){if(phase!=='idle')return;if(activeTab==='settings'&&tab!=='settings')lockManager(true);cancelSpeech();activeTab=tab;for(const t of ['practice','library','settings']){$(t).hidden=t!==tab;$('tab-'+t).classList.toggle('active',t===tab)}if(tab==='library'){renderLibrary();scrollPanel('library')}if(tab==='settings'){renderSettings();renderManager();scrollPanel('settings')}controls();if(tab==='practice')scrollPanel('prompt-panel');scheduleAutoEngine()}
// Wait for the matching human recording (if any). Never play a stale card
// or interrupt a manual listen, recording, tab change, or profile change.
function listenOnArrival(ready,who,item){
 if(who.autoListen===false)return;
 const token=speechToken,request=referenceRequest;
 Promise.resolve(ready).then(()=>{
  if(token!==speechToken||request!==referenceRequest||who!==profile()||item!==current||who.autoListen===false||activeTab!=='practice'||phase!=='idle'||document.hidden||speechPlaying||!$('audio').paused)return;
  // V1.21: automatic arrival uses the active learner's repetition preference,
  // exactly as the manual Listen button does.
  const count=[1,2,3,5].includes(Number(who.repeats))?Number(who.repeats):1;
  if(reference)playReference(count,true);else speak(item.text,count,true);
 }).catch(()=>{});
}
function choose(x){
 if(phase!=='idle'||!x)return;
 const changed=current.id!==x.id||activeTab!=='practice';
 current=x;libraryLevel=x.level;const who=profile();who.position=x.id;showSummary=false;save();
 const referenceReady=render();showTab('practice');
 if(changed)listenOnArrival(referenceReady,who,x);
}
function controls(){
 const g=group(),idx=g.items.findIndex(x=>x.id===current.id),idle=phase==='idle',h=hist(),b=best(),threshold=goalFor();
 for(const id of ['profile','tab-practice','tab-library','tab-settings','speed','repeats','jump-number','jump-button'])$(id).disabled=!idle;
 $('record').disabled=!idle||engineLoading||(hasTarget(current)&&!engine);$('retry').disabled=$('record').disabled;
 $('stop').disabled=phase!=='recording';$('stop').textContent=hasTarget(current)?'إيقاف وتقييم':'إيقاف التسجيل';$('dock-stop').textContent=hasTarget(current)?'إيقاف وتقييم':'إيقاف التسجيل';$('load').disabled=!idle||!!engine||engineLoading||managerFileBusy||customBusy;
 $('load').textContent=engine?'✓ المحرك جاهز':engineLoading?'جارٍ تحميل المحرك…':'تحميل المحرك';
 $('custom-add').disabled=customBusy||engineLoading;
 renderEngineState();
 renderReference();$('listen-stop').disabled=!idle;$('busy').hidden=!['scoring','starting','warming'].includes(phase);
 $('prev').disabled=!idle||idx===0;
 // An achieved final goal or explicitly reached interim goal unlocks Weiter, including lesson end.
 const unlocked=attained(current)||lastReached||(profile().adaptive&&h.some(a=>a.goal!==null&&Number.isFinite(a.goal)&&a.score>=a.goal));
 $('next').disabled=!idle||!unlocked;
 $('next').textContent=idx===g.items.length-1?'Ergebnis · نتيجة الدرس':'Weiter · التالي';
 $('skip').disabled=!idle;$('skip').textContent=idx===g.items.length-1?'عرض نتيجة الدرس دون إتقان هذه الجملة':'تجاوز مؤقتًا · مراجعة لاحقًا';
 $('attempts').textContent=h.length;$('best').textContent=b===null?'—':b+'%';$('target-score').textContent=(lastReached?lastAttemptGoal:threshold)+'%';
 $('goal-label').textContent='الهدف النهائي '+profile().goal+'%';
 $('nav-note').textContent=unlocked?'يمكنك المتابعة أو إعادة المحاولة.':'حقّق الهدف الحالي للمتابعة، أو اختر التجاوز المؤقت.';
 const n=g.items.filter(attained).length;$('mastered').textContent=`${n}/${g.items.length} متقنة`;$('lesson-progress').style.width=(n/g.items.length*100)+'%';
 if(showSummary)renderSummary();dd125CompareControls();dd1294Controls();renderDock();scheduleAutoEngine();
}
let lastReached=false,lastAttemptGoal=90;
// Delegate every dock action to the original controls, keeping all existing
// validation, scoring, navigation, and storage paths unchanged.
function updateDockTime(){
 const seconds=phase==='recording'?Math.max(0,Math.floor((performance.now()-started)/1000)):0;
 $('dock-time').textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
}
function measureDock(){
 const dock=$('practice-dock');
 const space=(dock.hidden?0:dock.offsetHeight)+'px';
 document.body.style.setProperty('--dock-space',space);
 document.documentElement.style.scrollPaddingBottom=space;
}
function renderDock(){
 const dock=$('practice-dock'),visible=activeTab==='practice';
 dock.hidden=!visible;
 document.body.classList.toggle('practice-dock-visible',visible);
 if(!visible){measureDock();return}
 const readyRecord=!$('record').disabled;
 const canLoad=!$('load').disabled,needsLoad=engineLoading||(hasTarget(current)&&!engine);
 // Past results remain accessible via the original result panel. If the
 // learner already attained a goal, also offer Next from the quick toolbar.
 const after=resultShown||!$('next').disabled;
 const mode=phase==='recording'?'recording':micPreparing()?'mic-wait':phase!=='idle'?'wait':speechPlaying?'playing':after?'after':'idle';
 for(const name of ['idle','playing','recording','mic-wait','wait','after'])$('dock-'+name).hidden=name!==mode;
 $('dock-listen').disabled=$('listen').disabled;
 $('dock-listen-again').disabled=$('listen').disabled;
 $('dock-record').hidden=needsLoad;
 $('dock-record').disabled=!readyRecord;
 $('dock-load').hidden=!needsLoad;
 $('dock-load').textContent=engineLoading?'جارٍ التحميل…':'تحميل المحرك';
 $('dock-load').disabled=!canLoad;
 // After a reload, a completed sentence may have its history but no engine
 // yet. Keep the engine loader accessible without needing to scroll.
 $('dock-retry').textContent=engineLoading?'جارٍ التحميل…':needsLoad?'تحميل المحرك':'↻ إعادة المحاولة';
 $('dock-retry').disabled=needsLoad?!canLoad:$('retry').disabled;
 $('dock-next').disabled=$('next').disabled;
 $('dock-next').textContent=$('next').textContent.includes('Ergebnis')?'نتيجة الدرس':'التالي';
 $('dock-stop').disabled=$('stop').disabled;
 $('dock-stop-sound').disabled=$('listen-stop').disabled;
 const micLabel=phase==='warming'?'انتظر · تجهيز الميكروفون…':'جارٍ فتح الميكروفون…';
 if($('dock-mic-state').textContent!==micLabel)$('dock-mic-state').textContent=micLabel;
 $('dock-wait').textContent=phase==='loading'?'جارٍ تحميل المحرك…':'جارٍ تحليل النطق…';
 updateDockTime();
 paintAutoAdvance();
 const msg=$('status').textContent;
 const error=phase==='idle'&&/^(تعذر|لم يكتمل|التسجيل يحتاج|النطق الآلي غير متاح)/.test(msg);
 const engineNotice=engineLoading||(!engine&&autoAttempted&&engineText);
 $('dock-message').hidden=!error&&!engineNotice;
 $('dock-message').textContent=error?msg:engineNotice?engineText:'';
 measureDock();
}
if(typeof ResizeObserver==='function')new ResizeObserver(measureDock).observe($('practice-dock'));
window.addEventListener('resize',measureDock);
for(const [dock,original] of Object.entries({
 'dock-listen':'listen','dock-listen-again':'listen','dock-record':'record',
 'dock-load':'load','dock-stop-sound':'listen-stop','dock-stop':'stop','dock-next':'next'
}))$(dock).onclick=()=>$(original).click();
$('dock-retry').onclick=()=>!$('load').disabled?$('load').click():$('retry').click();
$('dock-cancel-mic').onclick=()=>cancelMicPreparation('أُلغي تجهيز الميكروفون. لم تُحسب محاولة.');

function renderWords(attempt){
 $('words').replaceChildren();$('focus-words').replaceChildren();$('focus').hidden=true;$('feedback').textContent='';
 dd1294Render(attempt);
 if(!attempt||!attempt.words.length)return;
 if(attempt.completeness!==null)$('feedback').textContent='اكتمال النطق بحسب المحرك: '+attempt.completeness+'%';
 const title=document.createElement('h3');title.textContent='تقييم الكلمات والأصوات';$('words').append(title);
 const bad=[];
 for(const w of attempt.words){
  const d=document.createElement('div');d.className='word';const row=document.createElement('div');row.className='between';row.dir='ltr';const b=document.createElement('button');b.textContent='🔊 '+w.text;b.lang='de';b.onclick=()=>speak(w.text);const score=document.createElement('strong');score.textContent=w.omitted?'لم تُنطق':w.score===null?'—':w.score+'%';score.style.color=scoreInk(w.score);row.append(b,score);d.append(row);
  const phones=document.createElement('div');phones.className='phones';for(const p of w.phones){const s=document.createElement('span');s.className='phone';s.textContent=p.ipa+' '+(p.score===null?'—':p.score+'%');s.style.color=scoreInk(p.score);phones.append(s)}d.append(phones);
  if(dd1293Disagreement({prob:w.score===null?null:w.score/100,omitted:w.omitted,phones:w.phones.map(p=>({prob:p.score===null?null:p.score/100}))})){
   const hint=document.createElement('p');hint.className='muted';hint.textContent='تفاوت ملحوظ بين درجة الكلمة والأصوات؛ راجع التشخيص أدناه. الدرجة وحدها لا تثبت وجود خطأ في المحرك.';d.append(hint);
  }
  dd1294WordView(d,w);
  $('words').append(d);
  if(w.omitted||w.score!==null&&w.score<profile().goal)bad.push(w);
 }
 const unique=[...new Map(bad.sort((a,b)=>(a.omitted?-1:a.score??100)-(b.omitted?-1:b.score??100)).map(w=>[w.text,w])).values()].slice(0,8);
 for(const w of unique){const b=document.createElement('button');b.textContent=w.text+' 🔊';b.dir='ltr';b.onclick=()=>speak(w.text,3);$('focus-words').append(b)}
 $('focus').hidden=!unique.length;
}
function renderIPAReference(){
 const panel=$('ipa-engine-details');panel.hidden=!hasTarget(current);
 if(panel.hidden||!panel.open)return;
 try{
  const t=germanScoringTarget(current.target);
  $('ipa-engine-value').textContent='['+t.words.map(dd124WordIPA).join(' ')+']';
  const lines=[];
  for(const w of t.words){
   const ps=w.syllables.flatMap(s=>s.phones),alts=ps.filter(p=>p.alts.length).map(p=>p.ipa+' → '+p.alts.map(a=>a[0]||'∅').join(' / '));
   if(alts.length)lines.push(w.text+': '+alts.join(' · '));
   if(Array.isArray(w.alternatives)&&w.alternatives.length)lines.push(w.text+' (بدائل الكلمة كاملة): '+w.alternatives.map(syllables=>dd124WordIPA({syllables})).join(' / '));
  }
  $('ipa-engine-alternatives').textContent=lines.join('\n')||'—';
  const std=dd125Standard(t);$('ipa-standard-review').hidden=!std.changes.length;
  $('ipa-standard-value').textContent='['+std.target.words.map(dd124WordIPA).join(' ')+']';
  $('ipa-standard-changes').textContent=std.changes.map(c=>c.word+': '+c.old+' → '+c.standard).join('\n');
 }catch{$('ipa-engine-value').textContent='تعذر عرض المرجع.';$('ipa-engine-alternatives').textContent='';$('ipa-standard-review').hidden=true}
}
$('ipa-engine-details').addEventListener('toggle',renderIPAReference);
$('ipa-standard-variants').checked=dd126VariantsOn;
$('ipa-standard-variants').onchange=()=>{
 if(!requireManager()||phase!=='idle'){$('ipa-standard-variants').checked=dd126VariantsOn;return}
 const requested=$('ipa-standard-variants').checked;
 try{localStorage.setItem(DD126_KEY,requested?'on':'off');dd126VariantsOn=requested}catch{$('ipa-standard-variants').checked=dd126VariantsOn;return}
 $('ipa-variants-status').textContent=dd126VariantsOn?'البدائل الموثوقة الجديدة مفعّلة لجميع المتدربين.':'عُطّلت إضافات V1.26 وV1.29.3 وV1.29.4؛ بقيت قواعد V1.25 والإعدادات السابقة.';
 renderIPAReference();dd125ResetCompare();dd125CompareControls();
};
$('ipa-target-corrections').checked=dd124TargetsOn;
$('ipa-target-corrections').onchange=()=>{
 if(!requireManager()||phase!=='idle'){$('ipa-target-corrections').checked=dd124TargetsOn;return}
 const requested=$('ipa-target-corrections').checked;
 try{localStorage.setItem(DD124_KEY,requested?'on':'off');dd124TargetsOn=requested}
 catch{$('ipa-target-corrections').checked=dd124TargetsOn;return}
 $('ipa-target-status').textContent=dd124TargetsOn?'التصحيحات الموثقة مفعّلة للمحاولات الجديدة.':'توقفت تصحيحات V1.24 فقط؛ تخضع إضافات V1.26 للخيار المستقل.';
 renderIPAReference();
};
function render(){
 resultShown=false;animation++;cancelSpeech();silence();clearAudio();statusAt('prompt');$('timing-details').hidden=true;
 const g=group(),idx=g.items.findIndex(x=>x.id===current.id);
 $('level').textContent=current.level;$('position').textContent=`الجملة ${idx+1} من ${g.items.length}`;$('lesson-name').textContent=displayTitle(g);
 $('jump-label').textContent='رقم الجملة (من '+g.items.length+')';
 $('jump-number').value=String(idx+1);clearJumpError();
 $('de').textContent=current.text;const learningIPA=dd124Display(current);$('ipa').textContent=learningIPA?'['+learningIPA+']':'';$('ar').textContent=current.ar;renderIPAReference();
 $('unprepared').hidden=hasTarget(current);$('reward').hidden=true;
 const h=hist();lastReached=false;lastAttemptGoal=goalFor();gauge(h.at(-1)?.score??null);renderWords(h.at(-1));
 status(!hasTarget(current)?'تدرب بالاستماع والتسجيل؛ لا توجد درجة قبل تجهيز الهدف الفونيمي.':'');
 renderProfiles();renderSettings();controls();return refreshReference();
}
function renderSummary(){
 const g=group(),done=g.items.filter(attained).length,next=groups()[groups().findIndex(s=>s.key===g.key)+1];$('reward').hidden=false;
 $('reward-title').textContent=done===g.items.length?'🎉 أحسنت! أتقنت الدرس.':'أنهيت جمل الدرس';
 $('reward-text').textContent=done===g.items.length?`حققت هدف ${profile().goal}% في جميع الجمل.`:`أتقنت ${done} من ${g.items.length}. يمكنك مراجعة الباقي لاحقًا.`;
 $('next-lesson').hidden=!next;$('review').textContent=done===g.items.length?'أعد الدرس':'راجع غير المتقن';
}
// Navigate only inside the current lesson and use the same path as Previous/Skip.
// Neither the pronunciation results nor the reference-audio store is changed.
function clearJumpError(){
 $('jump-error').textContent='';$('jump-number').removeAttribute('aria-invalid');
}
function jumpToSentence(event){
 event.preventDefault();
 if(phase!=='idle')return;
 const input=$('jump-number'),g=group();
 const digits=input.value.trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=0x6f0?0x6f0:0x660)));
 const n=/^[0-9]+$/.test(digits)?Number(digits):NaN;
 if(!Number.isSafeInteger(n)||n<1||n>g.items.length){
  input.setAttribute('aria-invalid','true');$('jump-error').textContent='أدخل رقمًا من 1 إلى '+g.items.length+'.';
  input.focus();input.select();return;
 }
 clearJumpError();input.blur();choose(g.items[n-1]);
}
$('jump-form').addEventListener('submit',jumpToSentence);
$('jump-number').addEventListener('input',clearJumpError);
$('jump-number').addEventListener('focus',()=>{cancelAutoAdvance();$('jump-number').select()});
function forward(){if(phase!=='idle')return;cancelAutoAdvance();const g=group(),idx=g.items.findIndex(x=>x.id===current.id);if(idx<g.items.length-1)choose(g.items[idx+1]);else{showSummary=true;renderSummary();$('reward').scrollIntoView({behavior:'smooth',block:'nearest'});if(g.items.every(attained)){unlockSound();[523,659,784,1047].forEach((f,i)=>tone(f,i*.13,.20))}}}
$('prev').onclick=()=>{const g=group();choose(g.items[g.items.findIndex(x=>x.id===current.id)-1])};
$('next').onclick=forward;$('skip').onclick=forward;$('reward-library').onclick=()=>showTab('library');
$('review').onclick=()=>{choose(group().items.find(x=>!attained(x))||group().items[0])};
$('next-lesson').onclick=()=>{const g=groups(),next=g[g.findIndex(x=>x.key===group().key)+1];if(next)choose(next.items.find(x=>!attained(x))||next.items[0])};
if($('listen-clarity'))$('listen-clarity').onclick=dd1292SetClarity;
$('listen').onclick=()=>{scrollPanel('prompt-panel');if(reference)playReference(profile().repeats);else speak(current.text,profile().repeats)};$('listen-tts').onclick=()=>{scrollPanel('prompt-panel');speak(current.text,profile().repeats)};$('listen-stop').onclick=cancelSpeech;
function workerScorer(onProgress){
 return new Promise((resolve,reject)=>{
  let w,settled=false,pending=null,dead=false;
  const fail=error=>{const e=error instanceof Error?error:Error(String(error||'Worker failed'));dead=true;clearTimeout(timeout);w?.terminate();if(!settled){settled=true;reject(e)}else if(pending){pending.reject(e);pending=null}};
  const timeout=setTimeout(()=>fail(Error('Worker initialization timed out')),180000);
  try{w=new Worker(new URL('./score-worker.js',import.meta.url),{type:'module'});
   w.onerror=e=>fail(Error(e.message||'تعذر تشغيل المحرك في الخلفية'));
   w.onmessageerror=()=>fail(Error('تعذر استلام نتيجة المحرك.'));
   w.onmessage=e=>{const m=e.data;if(m.type==='progress'){onProgress(m.progress);return}if(m.type==='error'){fail(Error(m.message));return}if(m.type==='ready'&&!settled){settled=true;clearTimeout(timeout);resolve({background:true,close:()=>w.terminate(),score:(samples,target)=>new Promise((res,rej)=>{if(dead){rej(Error('توقف محرك النطق. أعد تحميله.'));return}if(pending){rej(Error('المحرك مشغول'));return}pending={resolve:res,reject:rej};try{w.postMessage({type:'score',samples,target},[samples.buffer])}catch(e){fail(e)}})});return}if(m.type==='result'&&pending){const job=pending;pending=null;job.resolve(m.result)}};
   w.postMessage({type:'init'});
  }catch(e){fail(e)}
 });
}
async function createTrainingEngine(onProgress,automatic=false){
 if(typeof Worker==='function'){
  try{return await workerScorer(onProgress)}catch(e){
   if(automatic)throw e;
   console.warn('Background scorer unavailable; using direct scorer',e);
  }
 }else if(automatic)throw Error('Background worker unavailable');
 const direct=await createScorer({lang:'de',threads:1,onProgress});
 return {background:false,score:(samples,target)=>direct.score(samples,target),close:()=>{try{if(typeof direct.free==='function')direct.free();else direct.dispose?.()}catch{}}};
}
function renderEngineState(){
 const progress=$('engine-progress');
 progress.hidden=!engineLoading;
 if(engineLoading&&engineProgress!==null){progress.max=100;progress.value=engineProgress}else progress.removeAttribute('value');
 $('engine-status').textContent=engineLoading?engineText:engine?'✓ المحرك جاهز':engineText||'سيُجهّز محرك النطق تلقائيًا. يمكنك الاستماع الآن.';
 $('engine-import-wait').hidden=!engineLoading;
}
function canStartEngine(){
 return !engine&&!engineLoading&&phase==='idle'&&!managerFileBusy&&!customBusy&&activeTab!=='settings'&&!document.hidden;
}
function scheduleAutoEngine(){
 if(autoAttempted||autoTimer!==null||!canStartEngine())return;
 autoTimer=setTimeout(()=>{autoTimer=null;if(canStartEngine()&&!autoAttempted)void loadEngine(true)},650);
}
async function loadEngine(automatic=false){
 if(!canStartEngine())return;
 clearTimeout(autoTimer);autoTimer=null;autoAttempted=true;engineLoading=true;engineProgress=null;
 engineText='جارٍ تجهيز المحرك في الخلفية. يمكنك الاستماع أثناء التحميل.';
 controls();managerFileButtons();
 try{
  engine=await createTrainingEngine(({url,loaded,total}={})=>{
   const part=String(url).includes('model.onnx')?'النموذج':'ملف الألمانية';
   engineProgress=Number.isFinite(loaded)&&Number.isFinite(total)&&total>0?clamp(loaded/total*100,0,100):null;
   engineText=Number.isFinite(loaded)?'تحميل '+part+': '+(loaded/1048576).toFixed(1)+' MB'+(total>0?' / '+(total/1048576).toFixed(1)+' MB':'')+' · يمكنك الاستماع.':'جارٍ تجهيز محرك النطق…';
   renderEngineState();renderDock();
  },automatic===true);
  engineText='';engineProgress=null;
 }catch(e){
  console.warn('Scoring engine initialization failed',e);
  engineText='تعذر تحميل المحرك. تحقق من الإنترنت والذاكرة، ثم اضغط تحميل المحرك لإعادة المحاولة.';
 }finally{
  engineLoading=false;controls();managerFileButtons();
 }
}
function releaseEngineForFiles(){
 clearTimeout(autoTimer);autoTimer=null;
 engine?.close?.();engine=null;autoAttempted=false;engineProgress=null;engineText='';
 renderEngineState();
}
$('load').onclick=()=>loadEngine(false);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleAutoEngine()});
window.addEventListener('online',()=>{if(!engine&&!engineLoading){autoAttempted=false;scheduleAutoEngine()}});
// V1.28: an onstart event + a continuous one-second live/unmuted
// stabilization interval are required before the speaking cue. The raw
// MediaRecorder blob retains the entire capture, even the warm-up.
function clearMicPreparationTimers(a){
 if(a.warmTimer!==null)clearTimeout(a.warmTimer);
 if(a.startTimer!==null)clearTimeout(a.startTimer);
 a.warmTimer=a.startTimer=null;
}
function releaseMicTracks(s){try{s?.getTracks().forEach(t=>t.stop())}catch{}}
function cancelMicPreparation(message,a=micAttempt){
 if(!a||micAttempt!==a||a.ready||!micPreparing())return false;
 micAttempt=null;clearMicPreparationTimers(a);
 // Suppress a delayed start/stop/error event. No score or activity event.
 if(a.recorder){
  a.recorder.onstart=a.recorder.onstop=a.recorder.ondataavailable=a.recorder.onerror=null;
  try{if(a.recorder.state!=='inactive')a.recorder.stop()}catch{}
 }
 releaseMicTracks(a.stream);stream=null;rec=null;phase='idle';status(message);controls();return true;
}
function micRecorderStarted(a){
 if(micAttempt!==a||a.ready||phase!=='starting')return;
 phase='warming';status('انتظر حتى يصبح الضوء أخضر…');controls();
 let liveSince=null;
 const check=()=>{
  if(micAttempt!==a||a.ready||phase!=='warming')return;
  a.warmTimer=null;
  if(document.hidden){cancelMicPreparation('أُلغي تجهيز الميكروفون عند مغادرة الشاشة.',a);return}
  const tracks=a.stream.getAudioTracks();
  if(!tracks.length||tracks.every(t=>t.readyState!=='live')){cancelMicPreparation('تعذر تجهيز الميكروفون. تحقق من اتصاله وحاول ثانية.',a);return}
  const live=tracks.some(t=>t.readyState==='live'&&!t.muted&&t.enabled!==false);
  if(!live)liveSince=null;
  else if(liveSince===null)liveSince=performance.now();
  if(liveSince!==null&&performance.now()-liveSince>=MIC_WARMUP_MS&&a.recorder.state==='recording'){
   clearMicPreparationTimers(a);a.ready=true;phase='recording';started=performance.now();
   status('تحدث الآن · 0 ث');
   timer=setInterval(()=>{const sec=Math.floor((performance.now()-started)/1000);status('تحدث الآن · '+sec+' ث');if(sec>=90)stopRecord()},250);
   controls();return
  }
  a.warmTimer=setTimeout(check,100);
 };
 check();
}
async function record(){
 if(phase!=='idle'||engineLoading||(hasTarget(current)&&!engine))return;
 statusAt('prompt');scrollPanel('prompt-panel');$('timing-details').hidden=true;
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){status('التسجيل يحتاج HTTPS ومتصفحًا يدعم الميكروفون.');return}
 phase='starting';resultShown=false;animation++;lastReached=false;showSummary=false;$('reward').hidden=true;silence();cancelSpeech();clearAudio();renderWords(null);gauge(null);status('جارٍ فتح الميكروفون…');controls();
 const item=current,who=profile(),goal=goalFor(item),scored=hasTarget(item);lastAttemptGoal=goal;
 const a={ready:false,stream:null,recorder:null,warmTimer:null,startTimer:null};micAttempt=a;
 try{
  const localStream=await navigator.mediaDevices.getUserMedia({audio:true});
  // A cancelled or superseded permission request must never revive capture.
  if(micAttempt!==a||document.hidden){releaseMicTracks(localStream);if(micAttempt===a)cancelMicPreparation('أُلغي تجهيز الميكروفون عند مغادرة الشاشة.',a);return}
  a.stream=stream=localStream;a.recorder=rec=new MediaRecorder(localStream);const localRec=rec,chunks=[];
  localRec.onstart=()=>micRecorderStarted(a);
  localRec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
  localRec.onstop=async()=>{
   if(micAttempt!==a)return;
   if(!a.ready){cancelMicPreparation('تعذر تجهيز الميكروفون قبل توقف التسجيل. حاول مرة أخرى.',a);return}
   micAttempt=null;clearMicPreparationTimers(a);
   clearInterval(timer);localStream.getTracks().forEach(t=>t.stop());stream=null;phase='scoring';scoringView();status(scored?'جارٍ تحليل النطق…':'جارٍ تجهيز التسجيل…');controls();let ctx;const begin=performance.now();let decodeEnd=begin,scoreEnd=begin,saveEnd=begin;let scoringNow=false,advanceScore=null;const refreshTimer=setInterval(()=>{if(phase==='scoring'&&engine?.background)status('جارٍ تحليل النطق… '+Math.floor((performance.now()-begin)/1000)+' ث')},1000);
   try{
    const blob=new Blob(chunks,{type:localRec.mimeType});if(!blob.size)throw Error('لم يتم تسجيل صوت.');
    spy?.event('record',who,Math.min(90,(performance.now()-started)/1000));
    recordingURL=URL.createObjectURL(blob);$('audio').src=recordingURL;$('audio').hidden=false;
    if(!scored){status('تم التسجيل. استمع إلى نطقك وقارنه بالصوت المرجعي؛ لا توجد درجة لهذه الجملة بعد.');return}
    ctx=new AudioContext();const a=await ctx.decodeAudioData(await blob.arrayBuffer());const samples=await to16k(a);await ctx.close();ctx=null;if(samples.length<1600)throw Error('التسجيل قصير جدًا.');
    let peak=0;for(let j=0;j<samples.length;j++)peak=Math.max(peak,Math.abs(samples[j]));if(peak<.001)throw Error('لم يظهر صوت واضح في التسجيل.');
    const prepared=prepareEvaluationAudio(samples,fastEvaluation);
    const acoustic=dd1294QuietInfo(samples);
    const originalSeconds=prepared.original/16000,removedSeconds=prepared.removed/16000,analysisSeconds=originalSeconds-removedSeconds,fastWasEnabled=fastEvaluation;
    const scoringTarget=germanScoringTarget(item.target);
    decodeEnd=performance.now();scoringNow=true;
    const runScore=audio=>engine.score(audio.slice(),structuredClone(scoringTarget));
    let r=await runScore(prepared.samples),fullCheck=false,scoredAudio=prepared.samples;
    // Edge trimming may affect forced alignment. For a weak or incomplete
    // shortened evaluation, keep the full-recording evaluation instead.
    // The full sample buffer is still available: trimming creates a copy.
    if(prepared.removed>0&&(!Number.isFinite(r?.prob)||r.prob<.70||r.completeness!==1||!Array.isArray(r.words)||r.words.some(w=>w.omitted||dd1294NearZero(w)))){
     fullCheck=true;
     r=await runScore(samples);scoredAudio=samples;
    }
    let alternate;
    const baselineMs=performance.now()-decodeEnd,limits=dd1294AutoBudget(r,scoredAudio.length/16000,baselineMs);
    try{alternate=await dd1293Rescore(engine,scoredAudio,scoringTarget,r,n=>status('جارٍ التحقق من بدائل النطق المعتمدة… '+n),limits)}
    catch(e){console.warn('Optional pronunciation review failed',e);alternate={result:r,checks:0,accepted:0,failed:true}}
    r=alternate.result;
    if(alternate.failed){try{engine?.close?.()}catch{}engine=null;engineText='';engineProgress=null;autoAttempted=true;}
    scoringNow=false;scoreEnd=performance.now();clearInterval(refreshTimer);const n=pct(r.prob);if(n===null)throw Error('نتيجة غير صالحة');
    const lead=fullCheck?0:prepared.leading,trail=fullCheck?0:prepared.trailing;
    const words=(Array.isArray(r.words)?r.words:[]).map(w=>({text:str(w.text,100),score:pct(w.prob),omitted:!!w.omitted,detail:dd1294WordMetrics(w,lead/16000),phones:(Array.isArray(w.phones)?w.phones:[]).map(p=>({ipa:str(p.ipa,30),score:pct(p.prob)}))}));
    const diagnostic=dd1294CleanDiagnostic({...dd1294SentenceMetrics(r,acoustic,lead/16000,trail/16000,alternate),analysisMs:scoreEnd-decodeEnd,decodeMs:decodeEnd-begin,baselineMs,fullCheck});
    const attempt={score:n,goal,date:new Date().toISOString(),completeness:pct(r.completeness),words,diagnostic};
    dd1294ReviewState={url:recordingURL,card:item.id,attempt,result:r,target:alternate.target||scoringTarget,lead,trail,original:samples.length,acoustic};
    // Save before animation, so an interrupted animation cannot lose a completed result.
    const saved=await saveAttempt(who,item.id,attempt);if(saved){(who.history[item.id]??=[]).push(attempt);spy?.event('score',who)}saveEnd=performance.now();lastReached=saved&&n>=goal;lastAttemptGoal=goal;
    gauge(0);scoringView();renderWords(attempt);await animateScore(n,goal);const elapsed=((performance.now()-begin)/1000).toFixed(1);
    $('timing-details').hidden=false;$('timing-breakdown').textContent='تجهيز الصوت: '+((decodeEnd-begin)/1000).toFixed(1)+' ث · تحليل المحرك: '+((scoreEnd-decodeEnd)/1000).toFixed(1)+' ث · حفظ النتيجة: '+((saveEnd-scoreEnd)/1000).toFixed(1)+' ث · عرض النتيجة: '+((performance.now()-saveEnd)/1000).toFixed(1)+' ث'+' · مدة التسجيل: '+originalSeconds.toFixed(1)+' ث'+(fullCheck?' · تحليل أولي: '+analysisSeconds.toFixed(1)+' ث؛ ثم إعادة تقييم التسجيل الكامل احتياطيًا لنتيجة ضعيفة أو غير مكتملة.':' · مدة الصوت المحلّل: '+analysisSeconds.toFixed(1)+' ث'+(removedSeconds>0?' · صمت الأطراف المستبعد: '+removedSeconds.toFixed(1)+' ث':fastWasEnabled?' · لم يُستبعد صمت من الأطراف.':' · التقييم الكامل دون اختصار.'))+(alternate.checks?' · بدائل مفحوصة: '+alternate.checks+'؛ كلمات اعتُمد فيها بديل: '+alternate.accepted+'.':'')+(alternate.failed?' · تعذّر إكمال فحص البدائل؛ حُفظت آخر نتيجة صالحة.':'')+(alternate.deferred?' · فحص بدائل إضافية اختياري للحفاظ على السرعة.':'');
    status((n>=who.goal?'حققت الهدف النهائي!':n>=goal?'حققت الهدف المرحلي!':'أعد المحاولة بهدوء.')+' · '+elapsed+' ثانية'+(saved?'':' · تعذر حفظ النتيجة')+(alternate.failed?' · تعذّر إكمال الفحص الإضافي.':''));
    if(saved)advanceScore=n;
   }catch(e){const message=String(e.message||e);if(scoringNow){engine?.close?.();engine=null;engineText='';engineProgress=null;autoAttempted=true}status(/bad_alloc|out of memory|memory access/i.test(message)?'لم يكتمل التقييم بسبب ذاكرة المحرك، وليس مستوى نطقك. يمكنك سماع تسجيلك؛ أعد تحميل المحرك وحاول لاحقًا.':'لم يكتمل التقييم: '+message)}finally{clearInterval(refreshTimer);if(ctx)try{await ctx.close()}catch{}rec=null;phase='idle';controls();if(advanceScore!==null)startAutoAdvance(advanceScore,who,item)}
  };
  localRec.onerror=e=>{if(micAttempt!==a)return;if(!a.ready){cancelMicPreparation('تعذر تجهيز الميكروفون: '+(e.error?.message||''),a);return}status('حدث خطأ في التسجيل: '+(e.error?.message||''));if(localRec.state==='recording')localRec.stop()};
  a.startTimer=setTimeout(()=>cancelMicPreparation('تعذر تجهيز الميكروفون في الوقت المناسب. حاول مرة أخرى.',a),MIC_START_TIMEOUT_MS);
  localRec.start(); // onstart is asynchronous; do not show "speak" yet.
 }catch(e){if(micAttempt===a)cancelMicPreparation('تعذر التسجيل: '+String(e.message||e),a)}
}
function stopRecord(){if(phase==='recording'&&rec?.state==='recording'){clearInterval(timer);unlockSound();phase='scoring';scoringView();status(hasTarget(current)?'جارٍ تحليل النطق…':'جارٍ تجهيز التسجيل…');controls();rec.stop()}}

// A/B comparison is optional, reports two genuine engine outputs on the
// exact same entire recording. It NEVER calls saveAttempt or starts auto-advance.
function dd125ResetCompare(){if(!$('standard-compare-panel'))return;$('standard-compare-panel').hidden=true;$('standard-compare-panel').open=false;$('standard-compare-status').textContent='';$('standard-compare-result').replaceChildren();}
// Diagnostic is local, opt-in for additional engine work, and read-only with
// respect to all training attempts, progress, targets and parental reports.
var dd1294ReviewState=null,dd1294ShownAttempt=null,dd1294ExtraResult=null;
function dd1294Reset(){
 dd1294ReviewState=null;dd1294ExtraResult=null;dd1294ShownAttempt=null;
 if($('dd1294-panel')){$('dd1294-panel').hidden=true;$('dd1294-panel').open=false;$('dd1294-result').replaceChildren();$('dd1294-status').textContent='';}
}
const DD1294_WORD_LABELS={rating:'تقدير جودة نطق الكلمة',sounds:'مطابقة الأصوات (المحرك)',stress:'النبر',length:'طول الأصوات',presence:'وجود الكلمة',contrast:'تمييز الأصوات',tone:'النغمة'};
const DD1294_SENT_LABELS={accuracy:'دقة النطق',fluency:'الطلاقة والإيقاع',prosody:'النبر والتنغيم',rating:'تقدير الأداء الإجمالي'};
function dd1294Line(container,label,value){
 const row=document.createElement('div');row.className='between';
 const a=document.createElement('span'),b=document.createElement('strong');a.textContent=label;b.textContent=value;b.dir='auto';row.append(a,b);container.append(row);
}
function dd1294WordView(container,w){
 const d=dd1294CleanWord(w.detail);
 const probs=w.phones.map(p=>p.score);
 const mean=probs.length&&probs.every(Number.isFinite)?Math.round(probs.reduce((a,b)=>a+b,0)/probs.length):null;
 if(!d&&!(w.score!==null&&mean!==null&&mean-w.score>=20))return;
 const panel=document.createElement('details');const sum=document.createElement('summary');sum.className='muted';sum.textContent='تشخيص الكلمة';panel.append(sum);
 if(mean!==null)dd1294Line(panel,'متوسط الأصوات (ليس درجة الكلمة)',mean+'%');
 let count=0;if(d){for(const k of Object.keys(DD1294_WORD_LABELS))if(Number.isFinite(d[k])){dd1294Line(panel,DD1294_WORD_LABELS[k],d[k]+'%');count++;}
 if(Number.isFinite(d.start)&&Number.isFinite(d.end))dd1294Line(panel,'موضعها في التسجيل',d.start.toFixed(2)+'–'+d.end.toFixed(2)+' ث');}
 if(!count){const note=document.createElement('p');note.className='muted';note.textContent='القنوات التفصيلية غير متاحة لهذه المحاولة؛ أعد التسجيل بالإصدار الحالي.';panel.append(note)}
 container.append(panel);
}
function dd1294Render(attempt){
 const panel=$('dd1294-panel'),out=$('dd1294-metrics');if(!panel||!out)return;
 dd1294ShownAttempt=attempt||null;out.replaceChildren();panel.hidden=!attempt;
 if(!attempt){panel.open=false;dd1294Controls();return}
 const d=dd1294CleanDiagnostic(attempt.diagnostic);
 dd1294Line(out,'درجة الإتقان المعتمدة للانتقال',attempt.score+'%');
 const words=attempt.words||[],valid=words.filter(w=>Number.isFinite(w.score));
 if(valid.length)dd1294Line(out,'متوسط درجات الكلمات (للمقارنة فقط)',(valid.reduce((a,w)=>a+w.score,0)/valid.length).toFixed(1)+'%');
 if(attempt.completeness!==null&&Number.isFinite(attempt.completeness))dd1294Line(out,'اكتمال النطق',attempt.completeness+'%');
 if(d){
  let n=0;for(const k of Object.keys(DD1294_SENT_LABELS))if(Number.isFinite(d[k])){dd1294Line(out,DD1294_SENT_LABELS[k],d[k]+'%');n++}
  if(!n){const note=document.createElement('p');note.className='muted';note.textContent='لم يُرجع إصدار المحرك درجات منفصلة للطلاقة والنبر والدقة؛ لن تُقدّرها الواجهة من متوسط الأصوات.';out.append(note)}
  if(Number.isFinite(d.analysisMs))dd1294Line(out,'زمن تحليل المحرك',(d.analysisMs/1000).toFixed(1)+' ث');
  if(Number.isFinite(d.checks))dd1294Line(out,'إعادة فحص البدائل تلقائيًا',String(d.checks));
  if(d.fullCheck)dd1294Line(out,'التحقق الاحتياطي من التسجيل الكامل','تم');
  if(Number.isFinite(d.duration))dd1294Line(out,'مدة التسجيل',d.duration.toFixed(2)+' ث');
  if(Number.isFinite(d.leading))dd1294Line(out,'هدوء البداية التقريبي',d.leading.toFixed(2)+' ث');
  if(Number.isFinite(d.internalCount))dd1294Line(out,'فترات هدوء داخلي (تقديريًا)',d.internalCount+' · '+(d.internalSeconds??0).toFixed(2)+' ث');
  if(d.internalCount>0){const note=document.createElement('p');note.className='muted';note.textContent='الهدوء قد ينتج عن التوقف أو خفض الضوضاء. لا يثبت غياب الكلمات. جرّب ربط الكلمات في مجموعات قصيرة دون استعجال.';out.append(note)}
  if(d.deferred){const note=document.createElement('p');note.className='muted';note.textContent='تُركت بعض البدائل للفحص الاختياري حتى لا يتضاعف زمن التقييم.';out.append(note)}
 }else{const note=document.createElement('p');note.className='muted';note.textContent='هذه نتيجة محفوظة سابقًا؛ لم تكن قنوات التشخيص الجديدة محفوظة فيها.';out.append(note)}
 dd1294Controls();
}
function dd1294Controls(){
 if(!$('dd1294-panel'))return;
 const live=dd1294ReviewState&&recordingURL&&dd1294ReviewState.url===recordingURL&&dd1294ReviewState.card===current.id?dd1294ReviewState:null;
 const can=!!live&&phase==='idle'&&!!engine&&!engineLoading;
 const alt=$('dd1294-alt'),pause=$('dd1294-pause'),exp=$('dd1294-export');
 alt.hidden=!live||!dd126VariantsOn||!live.attempt.diagnostic?.deferred;
 pause.hidden=!live||!(live.acoustic?.pauseCount>0);
 alt.disabled=!can;pause.disabled=!can;exp.disabled=!dd1294ShownAttempt||phase!=='idle';
}
function dd1294Report(){
 if(!dd1294ShownAttempt)return;
 const a=dd1294ShownAttempt;
 // Only this card and its numeric diagnostic; no names, PIN, link tokens,
 // other children, audio, or browser data. Export is initiated by the user.
 download('Deutsch-Drill-Diagnostic-'+current.id+'.json',{format:'deutsch-drill-diagnostic-v1',appVersion:'V1.29.4',card:{id:current.id,level:current.level,text:current.text},attempt:a,comparison:dd1294ExtraResult});
}
async function dd1294Compare(mode){
 const live=dd1294ReviewState;
 if(!live||phase!=='idle'||!engine||!recordingURL||live.url!==recordingURL||live.card!==current.id)return;
 if(mode==='alt'&&!dd126VariantsOn)return;
 cancelAutoAdvance();cancelSpeech();$('audio').pause();phase='scoring';controls();
 const out=$('dd1294-result'),info=$('dd1294-status');out.replaceChildren();dd1294ExtraResult=null;
 let ctx,scoring=false;
 try{
  info.textContent='جارٍ تجهيز التسجيل نفسه للمقارنة التشخيصية…';
  ctx=new AudioContext();const a=await ctx.decodeAudioData(await (await fetch(live.url)).arrayBuffer());const audio=await to16k(a);await ctx.close();ctx=null;
  if(audio.length!==live.original)throw Error('تعذر مطابقة طول التسجيل الأصلي.');
  const samples=audio.slice(live.lead,audio.length-live.trail);
  let result,removed=0,checks=0,accepted=0,failed=false;
  scoring=true;
  if(mode==='alt'){
   const alt=await dd1293Rescore(engine,samples,live.target,live.result,n=>{info.textContent='جارٍ فحص البديل '+n+' (حتى أربعة)…'}, {maxChecks:4});
   result=alt.result;checks=alt.checks;accepted=alt.accepted;failed=!!alt.failed;
  }else{
   const prepared=dd1294ShortenSilence(samples);removed=prepared.removed;
   if(!removed){info.textContent='لم توجد فترات صمت طويلة بما يكفي للمقارنة الآمنة.';return}
   info.textContent='جارٍ تقييم نسخة مؤقتة مع تقليل الصمت الداخلي الشديد…';
   result=await engine.score(prepared.samples.slice(),structuredClone(live.target));checks=1;
  }
  scoring=false;
  if(failed){try{engine?.close?.()}catch{}engine=null;engineText='';engineProgress=null;autoAttempted=true;}
  if(!dd1293ValidResult(result,live.target))throw Error('تعذر مطابقة نتيجة المقارنة.');
  const pair=(a,b)=>(a===null?'—':a+'%')+' / '+(b===null?'—':b+'%');
  dd1294Line(out,'درجة المحاولة / المقارنة فقط',pair(pct(live.result.prob),pct(result.prob)));
  const old=live.attempt.diagnostic,newDiag=dd1294SentenceMetrics(result,{},0,0,{checks,accepted});
  for(const k of Object.keys(DD1294_SENT_LABELS))if(Number.isFinite(old?.[k])&&Number.isFinite(newDiag?.[k]))dd1294Line(out,DD1294_SENT_LABELS[k],pair(old[k],newDiag[k]));
  if(mode==='pause')dd1294Line(out,'صمت داخلي مختصر في نسخة المقارنة',removed.toFixed(2)+' ث');
  const changes=[];result.words.forEach((w,i)=>{const a=pct(live.result.words[i]?.prob),b=pct(w.prob);
   if(a!==null&&b!==null&&Math.abs(a-b)>=4)changes.push({index:i+1,text:w.text,original:a,comparison:b});});
  for(const c of changes.sort((a,b)=>Math.abs(b.comparison-b.original)-Math.abs(a.comparison-a.original)))dd1294Line(out,c.text,pair(c.original,c.comparison));
  dd1294ExtraResult={mode,score:pct(result.prob),completeness:pct(result.completeness),removed,checks,accepted,failed,metrics:newDiag,words:changes};
  info.textContent=(failed?'لم يكتمل فحص البدائل؛ عُرضت آخر نتيجة صالحة. ':'')+'المقارنة تشخيصية فقط: لم تتغير نتيجة التدريب أو التسجيل الأصلي أو عدد المحاولات.';
 }catch(e){if(scoring){try{engine?.close?.()}catch{}engine=null;engineText='';engineProgress=null;autoAttempted=true}info.textContent='تعذرت المقارنة: '+String(e.message||e)+' · النتيجة المحفوظة سليمة.'}
 finally{if(ctx)try{await ctx.close()}catch{}phase='idle';controls()}
}
$('dd1294-alt').onclick=()=>dd1294Compare('alt');
$('dd1294-pause').onclick=()=>dd1294Compare('pause');
$('dd1294-export').onclick=dd1294Report;

function dd125CompareControls(){
 const panel=$('standard-compare-panel'),button=$('standard-compare');if(!panel||!button)return;
 let eligible=false;try{eligible=!!recordingURL&&hasTarget(current)&&dd125Standard(germanScoringTarget(current.target)).changes.length>0}catch{}
 panel.hidden=!eligible;button.disabled=!eligible||phase!=='idle'||!engine||engineLoading;
}
async function dd125Compare(){
 if(phase!=='idle'||!engine||!recordingURL||!hasTarget(current))return;
 const base=germanScoringTarget(current.target),std=dd125Standard(base);if(!std.changes.length)return;
 const url=recordingURL;cancelAutoAdvance();cancelSpeech();$('audio').pause();phase='scoring';controls();
 const out=$('standard-compare-result'),info=$('standard-compare-status');out.replaceChildren();let ctx,scoring=false;
 try{
  info.textContent='جارٍ تجهيز التسجيل الكامل نفسه للمقارنة…';
  const blob=await (await fetch(url)).blob();ctx=new AudioContext();const a=await ctx.decodeAudioData(await blob.arrayBuffer());const samples=await to16k(a);await ctx.close();ctx=null;
  if(samples.length<1600)throw Error('التسجيل قصير جدًا.');
  const run=t=>engine.score(samples.slice(),structuredClone(t));scoring=true;
  info.textContent='جارٍ تقييم التسجيل بالمرجع المعتاد (1/2)…';const first=await run(base);
  info.textContent='جارٍ تقييم التسجيل بالمرجع المعياري التجريبي (2/2)…';const second=await run(std.target);scoring=false;
  if(pct(first?.prob)===null||pct(second?.prob)===null||first.words?.length!==base.words.length||second.words?.length!==base.words.length)throw Error('تعذر مطابقة نتائج المقارنة.');
  const add=(label,value)=>{const row=document.createElement('div');row.className='between';const k=document.createElement('span'),v=document.createElement('strong');k.textContent=label;v.textContent=value;v.dir='ltr';row.append(k,v);out.append(row)};
  add('الجملة · المعتاد / المعياري',`${pct(first.prob)}% / ${pct(second.prob)}%`);
  for(const c of std.changes){const score=w=>pct(w?.prob)===null?'—':pct(w.prob)+'%';add(c.word+' · '+c.old+' / '+c.standard,score(first.words[c.wi])+' / '+score(second.words[c.wi]));}
  info.textContent='هذه مقارنة تشخيصية غير محفوظة. قد تختلف الدرجات لأن معايرة المحرك مبنية على هدفه المعتاد؛ لا يُختار الأعلى ولا تتغير نتيجة التدريب.';
 }catch(e){if(scoring){engine?.close?.();engine=null;autoAttempted=true;engineText='';engineProgress=null}info.textContent='تعذرت المقارنة: '+String(e.message||e)+' · نتيجتك المحفوظة لم تتغير.';}
 finally{if(ctx)try{await ctx.close()}catch{}phase='idle';controls();}
}
$('standard-compare').onclick=dd125Compare;

$('record').onclick=record;$('retry').onclick=record;$('stop').onclick=stopRecord;$('audio').addEventListener('play',()=>{cancelSpeech();silence()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelMicPreparation('أُلغي تجهيز الميكروفون عند مغادرة الشاشة.');});
window.addEventListener('pagehide',()=>{cancelSpeech();cancelMicPreparation('أُلغي تجهيز الميكروفون.');clearInterval(timer);stream?.getTracks().forEach(t=>t.stop())});
// The lesson search is only a view filter. It never writes to the training
// state, reference-audio database, or card data.
function normalizeLessonSearch(value){
 return value.toLowerCase().replace(/ß/g,'ss').normalize('NFD')
  .replace(/\p{M}/gu,'').replace(/[أإآٱ]/g,'ا').replace(/[ى]/g,'ي')
  .replace(/ـ/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
function lessonTitleMatches(title,query){
 // Match prefixes at word boundaries, in either part of a bilingual title.
 // Also recognize normal German keyboard substitutions (Ue, Ae, Oe).
 const forms=[title,title.toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue')];
 return forms.some(form=>{
  const normalized=normalizeLessonSearch(form);
  return normalized.startsWith(query)||normalized.includes(' '+query);
 });
}
function renderLessonList(){
 const raw=$('lesson-search').value,query=normalizeLessonSearch(raw);
 const searching=!!query,across=searching&&$('lesson-search-all').checked;
 const matches=groups().filter(g=>(across||g.level===libraryLevel)&&(!searching||(lessonTitleMatches(g.title,query)||lessonTitleMatches(displayTitle(g),query))));
 $('lesson-search-clear').hidden=raw.length===0;
 $('library-title').textContent=searching?(across?'نتائج البحث في جميع المستويات':'نتائج البحث في '+libraryLevel):'دروس '+libraryLevel;
 $('lesson-search-results').textContent=searching?(matches.length?'عدد الدروس المطابقة: '+matches.length:'لا توجد دروس مطابقة. جرّب حروفًا أخرى.'):'';
 const list=$('lesson-list');list.replaceChildren();
 for(const g of matches){const b=document.createElement('button');b.className='lesson';const name=document.createElement('span');name.className='name';name.textContent=displayTitle(g);const sub=document.createElement('span');sub.className='sub';const count=g.items.filter(attained).length,ready=g.items.filter(hasTarget).length;sub.textContent=`${across?g.level+' · ':''}${g.items.length} جمل · ${count} متقنة · ${ready} جاهزة للتقييم`;b.append(name,sub);b.onclick=()=>choose(g.items.find(x=>!attained(x))||g.items[0]);list.append(b)}
}
function clearLessonSearch(){
 $('lesson-search').value='';renderLessonList();$('lesson-search').focus();
}
$('lesson-search-form').addEventListener('submit',event=>{event.preventDefault();renderLessonList()});
$('lesson-search').addEventListener('input',renderLessonList);
$('lesson-search').addEventListener('search',renderLessonList);
$('lesson-search').addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();clearLessonSearch()}});
$('lesson-search-clear').onclick=clearLessonSearch;
$('lesson-search-all').onchange=renderLessonList;
function renderLibrary(){
 const levels=$('levels');levels.replaceChildren();for(const l of LEVELS){const b=document.createElement('button');b.textContent=l;b.setAttribute('aria-pressed',String(l===libraryLevel));b.onclick=()=>{libraryLevel=l;if(normalizeLessonSearch($('lesson-search').value))$('lesson-search-all').checked=false;renderLibrary()};levels.append(b)}
 renderLessonList();
 const items=all(),attempted=items.filter(x=>hist(x).length),total=items.filter(attained).length;$('library-stats').textContent=`${profile().name}: ${total} متقنة من ${items.length} · ${attempted.length} جملة جُرّبت`;
 const rev=$('review-list');rev.replaceChildren();const pending=attempted.filter(x=>!attained(x)).sort((a,b)=>best(a)-best(b));
 if(!pending.length){rev.textContent='لا توجد جمل من محاولات سابقة تحتاج إلى مراجعة.';return}
 for(const x of pending.slice(0,30)){const b=document.createElement('button');b.className='lesson';const a=document.createElement('span');a.className='name';a.dir='ltr';a.textContent=x.text;const s=document.createElement('span');s.className='sub';s.textContent=x.level+' · أفضل نتيجة '+best(x)+'%';b.append(a,s);b.onclick=()=>choose(x);rev.append(b)}
}
// V1.9 administrator lock. This record is separate from lessons, reference
// audio, scores and their backup format. The unlock session is memory-only.
const MANAGER_KEY='deutsch-drill-manager-v1';
const MANAGER_ROUNDS=250000;
// V1.27 — a separate, optional PIN-encrypted parent credential vault.
const PARENT_VAULT_KEY='deutsch-drill-parental-remember-v1';
const PARENT_REMEMBER_MS=30*24*60*60*1000;
let managerSession=null,managerMode='closed',managerEpoch=0,managerBusy=false,managerFileBusy=false;
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const bytesFromHex=s=>Uint8Array.from(s.match(/../g)||[],v=>parseInt(v,16));
const randomHex=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const validDigest=x=>x&&typeof x.salt==='string'&&/^[a-f0-9]{32}$/.test(x.salt)&&typeof x.hash==='string'&&/^[a-f0-9]{64}$/.test(x.hash);
const validAttempts=x=>x&&Number.isInteger(x.fails)&&x.fails>=0&&x.fails<=4&&Number.isSafeInteger(x.until)&&x.until>=0;
function managerRead(){
 try{
  const raw=localStorage.getItem(MANAGER_KEY);
  if(raw===null)return {kind:'empty',raw};
  const value=JSON.parse(raw);
  if(value?.version!==1||!validDigest(value.pin)||!validDigest(value.recovery)||!validAttempts(value.pinAttempts)||!validAttempts(value.recoveryAttempts))return {kind:'blocked'};
  return {kind:'ready',raw,value};
 }catch{return {kind:'blocked'}}
}
function managerWrite(previous,value){
 const raw=JSON.stringify(value);
 if(localStorage.getItem(MANAGER_KEY)!==previous.raw)throw Error('تغيرت بيانات الإدارة في نافذة أخرى. أعد فتحها.');
 localStorage.setItem(MANAGER_KEY,raw);
 if(localStorage.getItem(MANAGER_KEY)!==raw)throw Error('تعذر حفظ رمز الإدارة.');
}
async function managerHash(secret,salt){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),'PBKDF2',false,['deriveBits']);
 const digest=await crypto.subtle.deriveBits({name:'PBKDF2',salt:bytesFromHex(salt),iterations:MANAGER_ROUNDS,hash:'SHA-256'},key,256);
 return hex(new Uint8Array(digest));
}
async function makeDigest(secret){const salt=randomHex(16);return {salt,hash:await managerHash(secret,salt)}}
function normalizePin(value){return value.trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=0x6f0?0x6f0:0x660)))}
const normalizeRecovery=s=>s.toLowerCase().replace(/[-\s]/g,'');
const emptyAttempts=()=>({fails:0,until:0});
function managerMessage(message){$('manager-message').textContent=message}
function managerAccess(){
 if(!managerSession||activeTab!=='settings'||phase!=='idle'||document.hidden)return false;
 const record=managerRead();
 return record.kind==='ready'&&record.value.pin.hash===managerSession.pin&&record.value.recovery.hash===managerSession.recovery;
}
function managerClearSecrets(){
 for(const id of ['manager-pin','manager-new-pin','manager-confirm-pin','manager-recovery'])$(id).value='';
 $('manager-recovery-output').textContent='';
}
function managerResetFiles(){
 for(const id of ['import-pack','restore'])$(id).value='';
}
function managerFileButtons(){
 const locked=!managerAccess()||managerFileBusy||engineLoading;
 for(const id of ['family-export','export-pack','export-pending','export-ipa-audit','ipa-export-level','backup','release-model-memory','clear-model-cache'])$(id).disabled=locked;
 if(customBusy||phase!=='idle')for(const id of ['release-model-memory','clear-model-cache'])$(id).disabled=true;
 for(const id of ['import-pack','restore'])$(id).disabled=locked;
 $('import-confirm').disabled=locked||!$('import-pack').files?.length;
 $('restore-confirm').disabled=locked||!$('restore').files?.length;
}
function renderManager(){
 const record=managerRead(),allowed=managerAccess(),available=record.kind!=='blocked'&&!!globalThis.crypto?.subtle&&!!globalThis.crypto?.getRandomValues;
 $('manager-state').textContent=allowed?'🔓 وضع المدير':'🔒 وضع الأطفال';
 $('manager-state').classList.toggle('good',allowed);
 $('manager-help').textContent=allowed?'الإدارة مفتوحة في هذه الجلسة. تُقفل تلقائيًا عند مغادرة الإعدادات.':record.kind==='empty'?'في أول استخدام، اختر رمز المدير قبل تسليم التطبيق للأطفال.':'الإجراءات الحساسة محمية. التدريب والمكتبة متاحان للجميع.';
 $('manager-tools').hidden=!allowed;$('manager-tools').inert=!allowed;
 $('manager-actions').hidden=!allowed;
 $('manager-open').hidden=allowed||managerMode!=='closed';
 $('manager-open').disabled=!available||managerBusy;
 $('manager-open').textContent=record.kind==='empty'?'تهيئة رمز المدير':'دخول المدير';
 $('manager-unlock-form').hidden=managerMode!=='unlock'||allowed;
 $('manager-new-form').hidden=!['setup','recover','change'].includes(managerMode);
 $('manager-recovery-label').hidden=managerMode!=='recover';
 $('manager-recovery').required=managerMode==='recover';
 $('manager-new-title').textContent=managerMode==='recover'?'استرداد الوصول وتغيير الرمز':managerMode==='change'?'تغيير رمز المدير':'اختيار رمز المدير';
 $('manager-recovery-panel').hidden=!allowed||managerMode!=='show-recovery';
 $('manager-change').disabled=managerBusy||managerMode!=='closed';
 $('manager-unlock').disabled=managerBusy;$('manager-save-pin').disabled=managerBusy;$('manager-recover').disabled=managerBusy;
 // Hide AND disable the privileged controls. Runtime action guards independently
 // verify the in-memory session, even if a DOM event is dispatched manually.
 for(const id of ['new-profile','add-profile','appearance-role','goal','adaptive','sound','auto-listen','auto-advance','auto-advance-score','auto-advance-seconds','fast-evaluation','ipa-target-corrections','ipa-standard-variants','export-pack','export-pending','export-ipa-audit','ipa-export-level','backup','family-export'])$(id).disabled=!allowed;
 managerFileButtons();
 spy?.render();
 if(!available&&!managerBusy)managerMessage('حماية الإدارة غير متاحة أو تعذر قراءة رمزها. بقي التدريب والبيانات كما هي؛ لا تمسح بيانات التطبيق.');
}
function lockManager(clearFiles=false){
 managerEpoch++;managerBusy=false;managerSession=null;managerMode='closed';
 managerClearSecrets();if(clearFiles&&!managerFileBusy)managerResetFiles();managerMessage('');
 renderManager();
}
function requireManager(){
 if(managerAccess())return true;
 lockManager(false);managerMessage('أدخل رمز المدير أولًا لإتمام هذا الإجراء.');
 return false;
}
function openManagerForm(mode){
 if(activeTab!=='settings'||phase!=='idle'||document.hidden||managerBusy)return;
 const record=managerRead();
 if(mode==='change'&&!managerAccess()||mode==='recover'&&record.kind!=='ready'||mode==='unlock'&&record.kind!=='ready'||mode==='setup'&&record.kind!=='empty')return;
 managerClearSecrets();managerMessage('');managerMode=mode;renderManager();
 $(mode==='unlock'?'manager-pin':mode==='recover'?'manager-recovery':'manager-new-pin').focus();
}
function sessionAlive(token){return token===managerEpoch&&activeTab==='settings'&&!document.hidden&&phase==='idle'}
function managerWait(attempts){
 const remaining=Math.ceil((attempts.until-Date.now())/1000);
 return remaining>0?'محاولات خاطئة متعددة. حاول بعد '+remaining+' ثانية.':'';
}
function failedAttempts(attempts){
 const fails=attempts.fails+1;
 return fails>=5?{fails:0,until:Date.now()+60000}:{fails,until:0};
}
async function verifyManagerSecret(record,kind,secret,token){
 const field=kind==='pin'?'pinAttempts':'recoveryAttempts',wait=managerWait(record.value[field]);
 if(wait)throw Error(wait);
 const digest=await managerHash(secret,record.value[kind].salt);
 if(!sessionAlive(token))return false;
 if(digest!==record.value[kind].hash){
  const next={...record.value,[field]:failedAttempts(record.value[field])};managerWrite(record,next);
  throw Error(managerWait(next[field])||(kind==='pin'?'رمز المدير غير صحيح.':'رمز الاسترداد غير صحيح.'));
 }
 return true;
}
async function managerEnter(value,pin,token){
 // Import the verified PIN as a non-extractable PBKDF2 base key, only in
 // memory. No plaintext PIN or derived encryption key is stored on disk.
 let followKey=null;
 try{followKey=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveKey'])}catch{}
 if(!sessionAlive(token))return false;
 const record=managerRead();
 if(record.kind!=='ready'||record.value.pin.hash!==value.pin.hash||record.value.recovery.hash!==value.recovery.hash)return false;
 managerSession={pin:value.pin.hash,recovery:value.recovery.hash,followKey};managerMode='closed';
 managerClearSecrets();managerMessage('');renderSettings();renderManager();return true;
}
function managerFollowContext(){
 return managerAccess()&&managerSession?.followKey?{session:managerSession,key:managerSession.followKey,aad:new TextEncoder().encode('DeutschDrill-parent-session-v1:'+managerSession.pin+':'+managerSession.recovery)}:null;
}
function eraseParentVault(){
 try{localStorage.removeItem(PARENT_VAULT_KEY);return localStorage.getItem(PARENT_VAULT_KEY)===null}catch{return false}
}
$('manager-open').onclick=()=>openManagerForm(managerRead().kind==='empty'?'setup':'unlock');
$('manager-lock').onclick=()=>lockManager(true);
$('manager-cancel-unlock').onclick=()=>lockManager(false);
$('manager-cancel-new').onclick=()=>{if(managerAccess()){managerEpoch++;managerBusy=false;managerMode='closed';managerClearSecrets();managerMessage('');renderManager()}else lockManager(false)};
$('manager-recover').onclick=()=>openManagerForm('recover');
$('manager-change').onclick=()=>openManagerForm('change');
$('manager-recovery-done').onclick=()=>{if(!managerAccess())return;managerClearSecrets();managerMode='closed';renderManager()};
$('manager-unlock-form').onsubmit=async event=>{
 event.preventDefault();if(managerBusy||managerMode!=='unlock'||activeTab!=='settings'||document.hidden)return;
 const pin=normalizePin($('manager-pin').value);$('manager-pin').value='';
 if(!/^\d{6}$/.test(pin)){managerMessage('أدخل ستة أرقام.');return}
 const record=managerRead();if(record.kind!=='ready'){lockManager(false);return}
 const token=managerEpoch;managerBusy=true;managerMessage('جارٍ التحقق…');renderManager();
 try{
  if(!await verifyManagerSecret(record,'pin',pin,token)||!sessionAlive(token))return;
  const next={...record.value,pinAttempts:emptyAttempts()};managerWrite(record,next);await managerEnter(next,pin,token);
 }catch(e){if(sessionAlive(token))managerMessage(String(e.message||e))}
 finally{if(token===managerEpoch){managerBusy=false;renderManager()}}
};
$('manager-new-form').onsubmit=async event=>{
 event.preventDefault();const mode=managerMode;
 if(managerBusy||!['setup','recover','change'].includes(mode)||activeTab!=='settings'||document.hidden)return;
 const pin=normalizePin($('manager-new-pin').value),confirmPin=normalizePin($('manager-confirm-pin').value),recovery=normalizeRecovery($('manager-recovery').value);
 if(!/^\d{6}$/.test(pin)||pin!==confirmPin){managerMessage('أدخل رمزًا من ستة أرقام متطابقة في الحقلين.');return}
 const record=managerRead();
 if(mode==='setup'&&record.kind!=='empty'||mode==='recover'&&record.kind!=='ready'||mode==='change'&&!managerAccess()){lockManager(false);return}
 if(mode==='recover'&&!/^[a-f0-9]{24}$/.test(recovery)){managerMessage('أدخل رمز الاسترداد كاملًا.');return}
 const token=managerEpoch;managerBusy=true;managerClearSecrets();managerMessage('جارٍ حفظ الحماية…');renderManager();
 try{
  if(mode==='recover'&&!await verifyManagerSecret(record,'recovery',recovery,token))return;
  if(!sessionAlive(token))return;
  const code=randomHex(12),[pinDigest,recoveryDigest]=await Promise.all([makeDigest(pin),makeDigest(code)]);
  if(!sessionAlive(token)||mode==='change'&&!managerAccess())return;
  const next={version:1,pin:pinDigest,recovery:recoveryDigest,pinAttempts:emptyAttempts(),recoveryAttempts:emptyAttempts()};
  managerWrite(record,next);
  // Changing/recovering the local administrator PIN invalidates the remembered
  // parent login only. Never touch the children's keys or cloud records.
  eraseParentVault();spy?.lock();
  if(!await managerEnter(next,pin,token)||!sessionAlive(token))return;
  managerMode='show-recovery';
  $('manager-recovery-output').textContent=code.toUpperCase().match(/.{4}/g).join('-');renderManager();
 }catch(e){if(sessionAlive(token))managerMessage(String(e.message||e))}
 finally{if(token===managerEpoch){managerBusy=false;renderManager()}}
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)lockManager(false)});
window.addEventListener('pagehide',()=>lockManager(false));
window.addEventListener('pageshow',event=>{if(event.persisted)lockManager(false)});
window.addEventListener('storage',event=>{if(event.key===MANAGER_KEY||event.key===null)lockManager(false)});
// V1.20 maintenance: manage only the loaded scorer and its two known
// cached downloads. Never delete IndexedDB, localStorage, app-shell caches,
// service workers or stored audio. Settings/admin guards are independent.
function memoryMaintenanceAllowed(){
 return requireManager()&&phase==='idle'&&!engineLoading&&!managerFileBusy&&!customBusy;
}
function releaseModelMemory(){
 if(!memoryMaintenanceAllowed())return;
 const loaded=!!engine;
 releaseEngineForFiles();controls();managerFileButtons();
 $('memory-status').textContent=loaded?'تم إغلاق المحرك وتحرير موارده. سيُجهّز مجددًا عند العودة إلى التدريب.':'المحرك غير محمّل الآن؛ لا يوجد محرك لتحريره. سيُجهّز عند العودة إلى التدريب.';
}
const MODEL_CACHE='pronunciada-1';
const KNOWN_MODEL_DOWNLOADS=new Set([
 'https://huggingface.co/spaces/kimitonatsu/pronunciada/resolve/main/models/model.onnx',
 'https://huggingface.co/spaces/kimitonatsu/pronunciada/resolve/main/models/pronunciada-de.bin'
]);
async function clearModelCache(){
 if(!memoryMaintenanceAllowed())return;
 if(typeof globalThis.caches==='undefined'){ $('memory-status').textContent='إدارة كاش التحميل غير متاحة في هذا المتصفح.';return }
 if(!confirm('حذف تنزيلات محرك النطق المحفوظة فقط؟ قد تحتاج إلى اتصال بالإنترنت وإعادة تنزيل نحو 60 ميغابايت أو أكثر. لن تُحذف البطاقات أو التسجيلات أو النتائج أو حسابات المتدربين.'))return;
 if(!memoryMaintenanceAllowed())return;
 if(navigator.onLine===false){$('memory-status').textContent='أنت دون اتصال بالإنترنت. أبقِ ملفات المحرك حتى يتاح تنزيلها مجددًا.';return}
 managerFileBusy=true;managerFileButtons();$('app-content').inert=true;
 let deleted=0;
 try{
  $('memory-status').textContent='جارٍ فحص كاش تحميل المحرك…';
  // Never create a cache merely to inspect it if the engine has not cached files.
  const names=await caches.keys();
  if(!requireManager())throw Error('أُقفلت الإدارة قبل التنظيف.');
  if(!names.includes(MODEL_CACHE)){$('memory-status').textContent='لم يُعثر على كاش التنزيل المعروف للمحرك. لم تُحذف أي بيانات.';return}
  const cache=await caches.open(MODEL_CACHE);
  const requests=(await cache.keys()).filter(req=>KNOWN_MODEL_DOWNLOADS.has(req.url));
  if(!requireManager())throw Error('أُقفلت الإدارة قبل التنظيف.');
  if(!requests.length){$('memory-status').textContent='لم تُعثر على ملفات النموذج والألمانية المعروفة في الكاش. لم تُحذف أي بيانات.';return}
  releaseEngineForFiles();
  for(const req of requests){
   if(!requireManager())throw Error('أُقفلت الإدارة أثناء التنظيف.');
   if(await cache.delete(req))deleted++;
  }
  $('memory-status').textContent='تم حذف '+deleted+' من ملفات تنزيل المحرك المعروفة. عند العودة إلى التدريب سيُجهّز المحرك مجددًا، وقد يلزم تنزيل الملفات المحذوفة. بيانات التدريب محفوظة.';
 }catch(e){$('memory-status').textContent='توقف تنظيف الكاش: '+String(e?.message||e)+' · ملفات المحرك المحذوفة: '+deleted+'. لم تُمس بيانات التدريب.'}
 finally{managerFileBusy=false;$('app-content').inert=false;controls();managerFileButtons();scheduleAutoEngine()}
}
$('release-model-memory').onclick=releaseModelMemory;
$('clear-model-cache').onclick=clearModelCache;

// File selection alone performs no import. A file chooser may temporarily
// background Android; the pending file is retained, but requires fresh PIN
// unlock and a separate explicit confirmation if management was relocked.
for(const id of ['import-pack','restore'])$(id).onchange=managerFileButtons;

for(const t of ['practice','library','settings'])$('tab-'+t).onclick=()=>showTab(t);
$('profile').onchange=()=>{if(phase!=='idle')return;state.active=$('profile').value;$('appearance-status').textContent='';$('appearance-role-status').textContent='';current=all().find(x=>x.id===profile().position)||builtins[0];libraryLevel=current.level;showSummary=false;save();render();showTab(activeTab);spy?.open()};
$('add-profile').onclick=async()=>{if(!requireManager())return;const name=str($('new-profile').value,40);if(!name){settingsStatus('اكتب الاسم أولًا.');return}if(state.profiles.some(p=>p.name.toLowerCase()===name.toLowerCase())){settingsStatus('هذا الاسم موجود.');return}const p=fresh(uuid(),name);state.profiles.push(p);state.active=p.id;current=builtins[0];libraryLevel=current.level;showSummary=false;$('new-profile').value='';const saving=save();render();const saved=await saving;storageStatus();settingsStatus(saved?'تمت إضافة المتدرب.':'أضيف في الجلسة الحالية فقط: تعذر الحفظ.')};
// Children may change playback preferences only; never read protected input
// values while saving speed/repetition or use those controls to change goals.
async function updateSettings(event){
 const id=event?.currentTarget?.id,p=profile();
 if(phase!=='idle'){renderSettings();return}
 if(['goal','adaptive','sound'].includes(id)){
  if(!requireManager()){renderSettings();return}
  p.goal=clamp(Math.round(Number($('goal').value)||90),50,100);p.adaptive=$('adaptive').checked;p.sound=$('sound').checked;
 }else if(id==='auto-listen'){
   if(!requireManager()){renderSettings();return}
   p.autoListen=$('auto-listen').checked;cancelSpeech();
  }else if(['auto-advance','auto-advance-score','auto-advance-seconds'].includes(id)){
  if(!requireManager()){renderSettings();return}
  cancelAutoAdvance();
  if(id==='auto-advance')p.autoAdvance=$('auto-advance').checked;
  if(id==='auto-advance-score')p.autoAdvanceScore=advanceInt($('auto-advance-score').value,90,50,100);
  if(id==='auto-advance-seconds')p.autoAdvanceSeconds=advanceInt($('auto-advance-seconds').value,5,1,60);
 }else if(id==='speed'){
  const speed=Number($('speed').value);if([.75,1,1.15].includes(speed))p.speed=speed;
 }else if(id==='repeats'){
  const repeats=Number($('repeats').value);if([1,2,3,5].includes(repeats))p.repeats=repeats;
 }else return;
 lastReached=false;lastAttemptGoal=goalFor();if(!p.sound)silence();
 const saving=save();renderSettings();controls();const saved=await saving;if(!saved)settingsStatus('تعذر حفظ الإعدادات.');
}
for(const id of ['goal','adaptive','sound','auto-listen','auto-advance','auto-advance-score','auto-advance-seconds','speed','repeats'])$(id).onchange=updateSettings;
$('fast-evaluation').onchange=()=>{
 if(!requireManager()||phase!=='idle'){renderFastEvaluation();return}
 const requested=$('fast-evaluation').checked;
 try{localStorage.setItem(FAST_EVAL_KEY,requested?'on':'off');fastEvaluation=requested;$('fast-evaluation-status').textContent=requested?'تم تفعيل التسريع المحافظ على هذا الجهاز.':'تمت العودة إلى تقييم التسجيل الكامل.'}
 catch(e){$('fast-evaluation-status').textContent='تعذر حفظ خيار التسريع؛ بقي الإعداد السابق.'}
 renderFastEvaluation();
};

// These word targets are prepared with the same Pronunciada German reference
// generator. Only ordinary words with fully known pronunciations are combined.
// Numbers, abbreviations, unsupported words and punctuation stay ungraded.
let schoolDictionaryPromise=null;
function assembleSchoolTarget(text,dictionary){
 if(dictionary?.format!=='deutsch-drill-school-targets-v1'||!dictionary.words||!Array.isArray(dictionary.references))return null;
 if(!/^[A-Za-zÄÖÜäöüß ,.!?]+$/.test(text)||/\b[A-ZÄÖÜ]{2,}\b/.test(text)||/[.!?]\s*[A-Za-zÄÖÜäöüß]/.test(text))return null;
 const matches=[...text.matchAll(/[A-Za-zÄÖÜäöüß]+/g)];if(!matches.length||matches.length>35)return null;
 const words=[];
 for(const m of matches){
  if(!Object.hasOwn(dictionary.words,m[0]))return null;
  const ref=dictionary.references[dictionary.words[m[0]]];
  if(!ref||ref.uncertain||ref.oov||!Array.isArray(ref.syllables)||!ref.syllables.length)return null;
  words.push({...structuredClone(ref),text:m[0],char_span:[m.index,m.index+m[0].length]});
 }
 // Pronunciada 1.4 German connected-speech rule: final t after a
 // consonant can be dropped before a following consonant.
 const abbreviations=new Set(['bzw','ca','dr','nr','km','kg','cm','mio','mrd','st','prof','hr','fr','evtl','ggf','usw']);
 if(matches.some(m=>abbreviations.has(m[0].toLowerCase())&&text[m.index+m[0].length]==='.'))return null;
 const streams=words.map(w=>w.syllables.flatMap(s=>s.phones));
 for(let i=0;i<streams.length-1;i++){
  const p=streams[i],next=streams[i+1],last=p.at(-1);
  if(last?.ipa==='t'&&p.length>1&&!p.at(-2).nucleus&&next[0]&&!next[0].nucleus){
   const alt=last.alts.find(a=>a[0]==='');const prior=Math.log(.25);
   if(!alt)last.alts.push(['',prior]);else if(alt[1]<prior)alt[1]=prior;
  }
 }
 const target={format:'pronunciada-target',version:1,lang:'de',text,warnings:[],words};
 return targetCompatible({text,target})?target:null;
}
async function prepareSchoolTarget(text){
 try{
  schoolDictionaryPromise??=import('./school-targets.json').then(m=>m.default).catch(e=>{schoolDictionaryPromise=null;throw e});
  return assembleSchoolTarget(text,await schoolDictionaryPromise);
 }catch(e){console.warn('School target dictionary unavailable',e);return null}
}
let customBusy=false;
$('custom-add').onclick=async()=>{
 if(phase!=='idle'||customBusy||managerFileBusy||engineLoading||activeTab!=='library')return;
 const text=str($('custom-text').value,500),level=$('custom-level').value,notice=$('custom-status');
 if(!text||!/[A-Za-zÄÖÜäöüß]/.test(text)){notice.textContent='اكتب جملة بالألمانية أولًا.';return}
 if(!LEVELS.includes(level)){notice.textContent='اختر المستوى.';return}
 const existing=all().find(x=>x.level===level&&x.text===text);
 if(existing&&(hasTarget(existing)||!existing.lesson.startsWith('custom-'))){choose(existing);return}
 const prepared=all().find(x=>x.text===text&&targetCompatible(x));
 const x=existing?{...existing}:{id:uuid(),level,lesson:'custom-'+level.replace('.',''),title:'جملي الخاصة – Meine Sätze',text,ipa:str($('custom-ipa').value)||prepared?.ipa||'',ar:str($('custom-ar').value)||prepared?.ar||''};
 customBusy=true;$('custom-add').disabled=true;$('app-content').inert=true;
 notice.textContent='جارٍ تجهيز الجملة وحفظها…';
 try{
  if(prepared)x.target=prepared.target;
  else {const target=await prepareSchoolTarget(text);if(target)x.target=target}
  const extra=existing?state.extra.map(old=>old.id===x.id?x:old):[...state.extra,x];if(!await save({...state,extra},'catalog')){notice.textContent='تعذر حفظ الجملة. حاول مرة أخرى.';return}
  state.extra=extra;storageStatus();
  for(const id of ['custom-text','custom-ipa','custom-ar'])$(id).value='';
  notice.textContent=hasTarget(x)?'حُفظت الجملة وجُهّز هدفها الفونيمي.':'حُفظت الجملة للتدريب والاستماع. يلزم تجهيز هدفها للحصول على درجة.';
  if(phase==='idle'&&activeTab==='library')choose(x);
 }finally{customBusy=false;$('custom-add').disabled=false;$('app-content').inert=false;scheduleAutoEngine()}
};
function download(name,data,compact=false){const blob=new Blob([JSON.stringify(data,null,compact?0:2)],{type:'application/json'}),url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
// V1.23: read-only streaming exports. Never serialize the whole catalogue
// into an enormous pretty-printed UTF-16 string. No scoring/storage changes.
// BEGIN DD_STREAM_EXPORT
async function makeLessonExport(items,{audit=false,compress=false,scope='all',allowed=()=>true,onProgress=()=>{}}={}){
 const encoder=new TextEncoder(),count=items.length;
 if(!count)throw Error('لا توجد بطاقات في النطاق المختار.');
 const header=audit?JSON.stringify({format:'deutsch-drill-ipa-audit-v1',scope,count,appVersion:'V1.29.4',targetMode:'effective',standardVariants:dd126VariantsOn,lexicalCorrections:dd124TargetsOn,exportedAt:new Date().toISOString()}).slice(0,-1)+',"lessons":[':'{"format":"deutsch-drill-pack-v1","lessons":[';
 let index=0,opened=false,closed=false;
 const stream=new ReadableStream({
  async pull(controller){
   if(!allowed())throw Error('أُقفلت الإدارة. لم يتم إنشاء ملف ناقص.');
   if(!opened){opened=true;controller.enqueue(encoder.encode(header));return}
   if(index<count){
    // Build small chunks; only the current card is stringified at a time.
    // Yield to the browser between chunks to keep the interface responsive.
    let bytes=0,parts=[];
    while(index<count&&parts.length<24&&bytes<96*1024){
     const x=items[index];
     // Audit uses the active runtime target; regular lesson exports still use the raw stored card.
     // It excludes translation, reference audio, profiles, attempts and settings.
     const value=audit?{id:x.id,level:x.level,lesson:x.lesson,title:x.title,text:x.text,ipa:dd124Display(x),storedIPA:x.ipa??'',target:x.target?germanScoringTarget(x.target):null}:x;
     const json=(index===0?'':',')+JSON.stringify(value);
     parts.push(json);bytes+=json.length;index++;
    }
    controller.enqueue(encoder.encode(parts.join('')));
    onProgress(index,count);
    await new Promise(resolve=>setTimeout(resolve,0));
    return;
   }
   if(!closed){closed=true;controller.enqueue(encoder.encode(']}'));controller.close()}
  }
 });
 const type=compress?'application/gzip':'application/json';
 if(compress&&typeof CompressionStream!=='function')throw Error('الضغط غير متاح على هذا المتصفح. اختر مستوى واحدًا للتصدير.');
 const output=compress?stream.pipeThrough(new CompressionStream('gzip')):stream;
 const blob=await new Response(output,{headers:{'Content-Type':type}}).blob();
 if(!allowed())throw Error('أُقفلت الإدارة قبل انتهاء التصدير.');
 return blob;
}
// END DD_STREAM_EXPORT
async function exportLessonsSafely(mode){
 if(!requireManager()||engineLoading||managerFileBusy||customBusy)return;
 const audit=mode==='audit',scope=audit?$('ipa-export-level').value:'all';
 if(!['all',...LEVELS].includes(scope))return;
 const items=all().filter(x=>(scope==='all'||x.level===scope)&&(mode!=='pending'||!hasTarget(x)));
 const notice=$(audit?'ipa-export-status':'settings-status');
 if(!items.length){notice.textContent='لا توجد بطاقات للتصدير.';return}
 // Prefer compressing the audit into a small single file. If older browsers
 // cannot gzip, a single-level plain JSON export is still available.
 const compress=audit&&typeof CompressionStream==='function';
 if(audit&&!compress&&scope==='all'){
  notice.textContent='الضغط غير متاح في هذا المتصفح. اختر مستوى واحدًا من القائمة وأعد المحاولة.';
  return;
 }
 const selected=audit?scope.replace('.','-'):'';
 const filename=audit?'Deutsch-Drill-IPA-Audit-'+selected+'.json'+(compress?'.gz':''):mode==='pending'?'Deutsch-Drill-Pending.json':'Deutsch-Drill-Lessons.json';
 managerFileBusy=true;const epoch=managerEpoch;
 releaseEngineForFiles();managerFileButtons();$('app-content').inert=true;
 notice.textContent='جارٍ تحرير ذاكرة المحرك وتجهيز '+items.length+' بطاقة…';
 const allowed=()=>managerAccess()&&managerEpoch===epoch;
 let wake=null,lastShown=-1;
 try{
  try{wake=await navigator.wakeLock?.request('screen')}catch{}
  // Allow the worker/engine resources to be released before allocating export buffers.
  await new Promise(resolve=>setTimeout(resolve,400));
  if(!allowed())throw Error('أُقفلت الإدارة. أعد فتحها ثم حاول مجددًا.');
  const blob=await makeLessonExport(items,{audit,compress,scope,allowed,onProgress:(done,total)=>{
   if(done===total||done-lastShown>=96){lastShown=done;notice.textContent='جارٍ تجهيز '+done+' / '+total+' بطاقة…'}
  }});
  if(!allowed())throw Error('أُقفلت الإدارة قبل تنزيل الملف.');
  downloadBlob(filename,blob);
  notice.textContent='تم تجهيز '+items.length+' بطاقة ('+(blob.size/1048576).toFixed(2)+' MB). '+(audit?'أرسل هذا الملف للمراجعة؛ ليس للاستيراد.':'تم طلب تنزيل الملف؛ تحقق من مجلد التنزيلات.')+' لم تتغير أي بيانات.';
 }catch(e){notice.textContent='تعذر التصدير: '+String(e?.message||e)+' — بقيت بيانات التدريب كما هي. '+(audit?'جرّب تصدير مستوى واحد.':'يمكن مراجعة IPA بملف مضغوط من الزر المخصص.')}
 finally{
  try{await wake?.release()}catch{}
  managerFileBusy=false;$('app-content').inert=false;managerFileButtons();scheduleAutoEngine();
 }
}
$('export-pack').onclick=()=>void exportLessonsSafely('all');
$('export-pending').onclick=()=>void exportLessonsSafely('pending');
$('export-ipa-audit').onclick=()=>void exportLessonsSafely('audit');

$('backup').onclick=()=>{if(!requireManager()||engineLoading||managerFileBusy)return;download('Deutsch-Drill-Backup.json',{format:'deutsch-drill-backup-v1',state},true)};
async function fileJSON(input,limitMB=20){const f=input.files?.[0];if(!f)throw Error('لم يتم اختيار ملف.');if(f.size>limitMB*1024*1024)throw Error('حجم الملف أكبر من '+limitMB+' ميغابايت.');return JSON.parse(await f.text())}
// Explicit, administrator-confirmed corrections. No new card, no change to
// IDs, lesson membership, profiles, attempts, or catalog order.
function prepareCardCorrections(pack,catalog){
 const raw=pack?.corrections;
 if(!Array.isArray(raw)||!raw.length||raw.length>30)throw Error('ملف تصحيح غير صالح (من 1 إلى 30 بطاقة).');
 const extra=catalog.slice(),clips=[],changes=[],ids=new Set();
 for(const entry of raw){
  const item=cleanItem(entry?.replacement),expected=entry?.expectedText;
  if(!item||!hasTarget(item)||!targetCompatible(item)||typeof expected!=='string'||!expected.trim()||expected.length>500||expected===item.text||ids.has(item.id))throw Error('بيانات تصحيح غير صالحة أو مكررة.');
  ids.add(item.id);
  const index=extra.findIndex(x=>x.id===item.id),prev=extra[index];
  if(!prev||prev.level!==item.level||prev.lesson!==item.lesson||(prev.text!==expected&&prev.text!==item.text))throw Error('لم تتطابق البطاقة الأصلية: '+item.id+'؛ لم يُغيّر شيء.');
  const clip=decodeReference(entry.replacement,item);
  if(!clip)throw Error('يلزم المقطع الصوتي المصحح لكل بطاقة.');
  extra[index]={...prev,text:item.text,ipa:item.ipa,ar:item.ar,target:item.target};
  clips.push(clip);changes.push({previous:expected,next:item.text});
 }
 return {extra,clips,changes};
}
async function applyCardCorrections(pack){
 const previous=state.extra,{extra,clips,changes}=prepareCardCorrections(pack,previous);
 if(!requireManager())throw Error('أعد فتح الإدارة قبل التصحيح.');
 const detail=changes.slice(0,6).map(c=>c.previous+' ← '+c.next).join('\n');
 if(!confirm('تصحيح '+changes.length+' بطاقة في مكانها؟\n'+detail+(changes.length>6?'\n… وبقية البطاقات المحددة.':'')+'\nستبقى أرقام البطاقات والمحاولات السابقة محفوظة. قد تعكس الدرجات القديمة النص السابق.')){settingsStatus('أُلغي التصحيح؛ لم تتغير البيانات.');return}
 if(!requireManager())throw Error('قُفلت الإدارة قبل بدء التصحيح.');
 // The catalog is committed first; an audio transaction is all-or-nothing.
 // On failure try to restore the earlier catalog, leaving its old audio intact.
 // Reimport of the same correction is safe if a device interrupted the update.
 if(!await save({...state,extra},'catalog'))throw Error('تعذر حفظ التصحيح؛ بقيت البطاقات كما هي.');
 state.extra=extra;
 try{
  await storeReferences(clips);
 }catch(e){
  const restored=await save({...state,extra:previous},'catalog');
  if(restored)state.extra=previous;
  throw Error(restored?'تعذر حفظ الصوت؛ استُعيد النص السابق.':'تعذر إكمال حفظ الصوت. أعد استيراد ملف التصحيح نفسه. لم تُحذف المحاولات.');
 }finally{
  current=all().find(x=>x.id===current.id)||current;storageStatus();render();
 }
 settingsStatus('تم تصحيح '+changes.length+' بطاقة في مكانها وحفظ '+clips.length+' تسجيلًا. بقيت الأرقام والمحاولات السابقة محفوظة.');
}
$('import-confirm').onclick=async()=>{const input=$('import-pack');if(!requireManager()||managerFileBusy||engineLoading||!input.files?.length)return;managerFileBusy=true;releaseEngineForFiles();managerFileButtons();$('app-content').inert=true;try{
 settingsStatus('جارٍ استيراد الدروس وحفظها…');
 if(String(input.files[0].name||'').toLowerCase().endsWith('.ddfamily')||await input.files[0].slice?.(0,8)?.text?.()===FAMILY_MAGIC){await importFamily(input.files[0]);return}
 const pack=await fileJSON(input);
 if(pack?.format==='deutsch-drill-correction-v1'){await applyCardCorrections(pack);return}
 const raw=Array.isArray(pack)?pack:pack?.format==='deutsch-drill-pack-v1'?pack.lessons:null;
 if(!Array.isArray(raw)||!raw.length||raw.length>5000)throw Error('ملف دروس غير صالح.');
 const entries=raw.map(cleanItem);if(entries.some(x=>!x))throw Error('يوجد درس غير صالح. لم يتم تغيير المكتبة.');
 const audios=raw.map((x,i)=>decodeReference(x,entries[i]));
 let added=0,updated=0,ignored=0;const clips=[],extra=state.extra.slice();
 for(let i=0;i<entries.length;i++){
  const x=entries[i],audio=audios[i],b=builtins.find(y=>y.id===x.id);
  if(b){if(audio&&b.text===x.text)clips.push(audio);else ignored++;continue}
  const index=extra.findIndex(y=>y.id===x.id);
  if(index>=0){const prev=extra[index];if(prev.text===x.text){if(hasTarget(x)){extra[index]={...prev,target:x.target,ipa:x.ipa||prev.ipa,ar:x.ar||prev.ar};updated++}else if(!audio)ignored++;if(audio)clips.push(audio)}else ignored++;continue}
  extra.push(x);if(audio)clips.push(audio);added++;
 }
 if(!requireManager())throw Error('قُفلت الإدارة قبل بدء الحفظ. أعد فتحها واستيراد الملف.');
 await storeReferences(clips);
 if(!await save({...state,extra},'catalog'))throw Error('تعذر حفظ الدروس؛ تحقق من المساحة المتاحة.');state.extra=extra;storageStatus();
 settingsStatus(`أضيفت ${added} جملة · جُهّزت ${updated} جملة · تم تجاهل ${ignored} مكررة أو متعارضة.`+(clips.length?` حُفظ ${clips.length} مقطع صوت بشري على الجهاز.`:''));if(current.id){current=all().find(x=>x.id===current.id)||current;render()}
 }catch(e){settingsStatus('تعذر الاستيراد: '+String(e.message||e))}finally{input.value='';managerFileBusy=false;$('app-content').inert=false;managerFileButtons()}};
$('restore-confirm').onclick=async()=>{const input=$('restore');if(!requireManager()||managerFileBusy||engineLoading||!input.files?.length)return;managerFileBusy=true;releaseEngineForFiles();managerFileButtons();$('app-content').inert=true;try{
 const pack=await fileJSON(input,100),restored=pack?.format==='deutsch-drill-backup-v1'?cleanState(pack.state):null;
 if(!restored||restored.extra.length!==pack.state.extra.length||restored.profiles.length!==pack.state.profiles.length)throw Error('نسخة احتياطية غير صالحة.');
 if(!requireManager())throw Error('قُفلت الإدارة قبل الاستعادة.');
 if(!confirm('ستستبدل هذه النسخة النتائج والدروس الخاصة الحالية. هل تريد المتابعة؟'))return;
 if(!requireManager())throw Error('قُفلت الإدارة قبل الاستعادة.');
 if(!await save(restored,'replace'))throw Error('تعذر حفظ النسخة المستعادة؛ بقيت البيانات الحالية كما هي.');
 state=restored;current=all().find(x=>x.id===profile().position)||builtins[0];libraryLevel=current.level;showSummary=false;render();storageStatus();settingsStatus('تمت استعادة النسخة الاحتياطية.');
 }catch(e){settingsStatus('تعذر الاستعادة: '+String(e.message||e))}finally{input.value='';managerFileBusy=false;$('app-content').inert=false;managerFileButtons()}};
const FAMILY_MAGIC='DDPACK1\n',FAMILY_CHUNK=8*1024*1024;
function frameBytes(n){const a=new Uint8Array(4);new DataView(a.buffer).setUint32(0,n,true);return a}
function downloadBlob(name,blob){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
async function importFamily(file){
 if(!requireManager())return;
 if(!confirm('هذه حزمة تأسيس للعائلة: تضيف الجمل والمقاطع الناقصة فقط إلى هذا الجهاز، دون استبدال نتائجه. هل تريد المتابعة؟'))return;
 const head=await file.slice(0,8).text();if(head!==FAMILY_MAGIC)throw Error('صيغة حزمة العائلة غير صالحة.');
 // Validate every frame before writing any data. Re-read bounded frames for import.
 async function* frames(){
  let offset=8,foundEnd=false;
  while(offset+4<=file.size){
   const len=new DataView(await file.slice(offset,offset+4).arrayBuffer()).getUint32(0,true);offset+=4;
   if(len===0){foundEnd=true;break}
   if(len>20*1024*1024||offset+len>file.size)throw Error('حزمة عائلة تالفة أو ناقصة.');
   const pack=JSON.parse(await file.slice(offset,offset+len).text());offset+=len;
   if(pack?.format!=='deutsch-drill-pack-v1'||!Array.isArray(pack.lessons)||!pack.lessons.length||pack.lessons.length>5000)throw Error('محتوى الحزمة غير صالح.');
   yield pack.lessons;
  }
  if(!foundEnd||offset!==file.size)throw Error('حزمة عائلة ناقصة.');
 }
 const ids=new Set();let count=0;
 for await(const raw of frames()){
  if(!requireManager())throw Error('قُفلت الإدارة. أعد فتحها.');
  for(const x of raw){const item=cleanItem(x);if(!item||ids.has(item.id)||x.target&&!hasTarget(item))throw Error('جملة غير صالحة أو مكررة في الحزمة.');ids.add(item.id);decodeReference(x,item);count++}
  settingsStatus('جارٍ فحص الحزمة: '+count+' جملة…');
 }
 if(!count)throw Error('الحزمة فارغة.');
 let added=0,audioCount=0;const known=new Map(all().map(x=>[x.id,x]));
 for await(const raw of frames()){
  if(!requireManager())throw Error('قُفلت الإدارة. أعد فتحها واستورد الحزمة ثانية لاستكمالها.');
  const extra=state.extra.slice(),clips=[];
  for(const rawItem of raw){
   const item=cleanItem(rawItem),existing=known.get(item.id);
   if(existing&&existing.text!==item.text)continue;
   if(!existing){extra.push(item);known.set(item.id,item);added++}
   if(rawItem.referenceAudio&&!await getReference(item.id))clips.push(decodeReference(rawItem,item));
  }
  if(!requireManager())throw Error('قُفلت الإدارة قبل الحفظ. أعد فتحها ثم تابع.');
  await storeReferences(clips);audioCount+=clips.length;
  if(extra.length!==state.extra.length){if(!await save({...state,extra},'catalog'))throw Error('تعذر حفظ الدروس. تحقق من المساحة المتاحة.');state.extra=extra}
  storageStatus();settingsStatus('استيراد العائلة: '+added+' جملة جديدة · '+audioCount+' مقطعًا محفوظًا…');
 }
 current=all().find(x=>x.id===profile().position)||builtins[0];render();
 settingsStatus('اكتمل الاستيراد: '+added+' جملة جديدة · '+audioCount+' مقطعًا صوتيًا. لم تستبدل النتائج أو الجمل الموجودة.');
}
$('family-export').onclick=async()=>{
 if(!requireManager()||managerFileBusy||engineLoading)return;
 const items=all();
 if(!items.length){$('family-status').textContent='لا توجد دروس للتصدير.';return}
 if(!confirm('إنشاء حزمة جميع الدروس ('+items.length+' جملة) من هذا الجهاز دون الأسماء أو النتائج أو رمز المدير؟ قد يستغرق ذلك بعض الوقت.'))return;
 managerFileBusy=true;releaseEngineForFiles();managerFileButtons();$('app-content').inert=true;
 let wake=null;try{wake=await navigator.wakeLock?.request('screen')}catch{}
 const encoder=new TextEncoder(),parts=[encoder.encode(FAMILY_MAGIC)];let batch=[],size=0,done=0,audioCount=0;
 function flush(){if(!batch.length)return;const bytes=encoder.encode('{"format":"deutsch-drill-pack-v1","lessons":['+batch.join(',')+']}');parts.push(new Blob([frameBytes(bytes.length),bytes]));batch=[];size=0}
 try{
  for(const item of items){
   if(!requireManager())throw Error('قُفلت الإدارة قبل انتهاء التصدير. أعد فتحها وحاول مجددًا.');
   const entry=cleanItem(item),clip=await getReference(item.id);if(!entry)throw Error('تعذر التحقق من إحدى الجمل في الحزمة.');
   if(clip?.text===item.text&&clip.blob instanceof Blob&&clip.blob.size>0){
    const bytes=new Uint8Array(await clip.blob.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
    entry.referenceAudio={mime:'audio/mpeg',source:clip.source,base64:btoa(binary)};audioCount++;
   }
   const json=JSON.stringify(entry),length=encoder.encode(json).length+1;
   if(batch.length&&(size+length>FAMILY_CHUNK||batch.length>=5000))flush();batch.push(json);size+=length;done++;
   if(done%20===0)$('family-status').textContent='تجهيز '+done+' / '+items.length+' · '+audioCount+' مقطع صوتي…';
  }
  if(!requireManager())throw Error('قُفلت الإدارة قبل انتهاء التصدير.');
  flush();parts.push(frameBytes(0));downloadBlob('Deutsch-Drill-Family.ddfamily',new Blob(parts,{type:'application/octet-stream'}));
  $('family-status').textContent='تم تجهيز '+done+' جملة و'+audioCount+' مقطع بشري. انقل الملف إلى جهاز العائلة المراد إعداده.';
 }catch(e){$('family-status').textContent='تعذر إنشاء الحزمة: '+String(e.message||e)}
 finally{try{await wake?.release()}catch{}managerFileBusy=false;$('app-content').inert=false;managerFileButtons()}
};

// V1.22 — isolated, opt-in parental learning summaries. No audio, words,
// card text, recording blobs, or raw attempts are sent over the network.
// BEGIN DD_PARENTAL
function createParentalSync(){
 const KEY='deutsch-drill-parental-v1',LINK_PREFIX='deutsch-drill-parental-link-v2:',CONFIG='deutsch-drill-parental-project-v1';
 const NAMES=Object.freeze({shams:'شمس',roua:'رؤى',nada:'ندى',hassan:'حسن',layan:'ليان',sham:'شام'}),LEGACY=['shams','roua','nada'],SLOTS=Object.keys(NAMES),ZONE='Europe/Luxembourg';
 const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit'});
 const day=t=>{const p=Object.fromEntries(dayFormat.formatToParts(new Date(t)).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
 const dayKeys=(now,n)=>{const d=new Date(day(now)+'T12:00:00Z');return Array.from({length:n},(_,i)=>new Date(d.getTime()-i*86400000).toISOString().slice(0,10))};
 const isSlot=s=>SLOTS.includes(s);
 const localId=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,100}$/.test(s);
 const nameOf=s=>typeof s==='string'?s.normalize('NFC').trim().replace(/\s+/g,' '):'';
 const sameName=(a,b)=>nameOf(a).toLocaleLowerCase('ar')===nameOf(b).toLocaleLowerCase('ar');
 const randomHex=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 const int=(n,max=1000000000)=>Number.isFinite(n)?Math.min(max,Math.max(0,Math.round(n))):0;
 const read=(k)=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}};
 const write=(k,v)=>{localStorage.setItem(k,JSON.stringify(v))};
 const blank=()=>({attempts:0,cards:0,scoreSum:0,listens:0,records:0,seconds:0});
 function config(apiKey,url){
  apiKey=String(apiKey||'').trim();const u=new URL(String(url||'').trim());
  if(!/^[A-Za-z0-9_-]{20,100}$/.test(apiKey)||u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash||u.pathname!=='/'||!(/^[a-z0-9-]+\.firebaseio\.com$/.test(u.hostname)||/^[a-z0-9-]+\.[a-z0-9-]+\.firebasedatabase\.app$/.test(u.hostname)))throw Error('تحقق من Web API Key ورابط Realtime Database.');
  return {apiKey,url:u.origin};
 }
 function validLink(v){
  try{const c=config(v.apiKey,v.url);
   if(!isSlot(v.slot)||!localId(v.profileId)||typeof v.uid!=='string'||!v.uid||v.uid.length>128||typeof v.refresh!=='string'||!v.refresh||v.refresh.length>12000||!Number.isFinite(v.pairedAt))return null;
   return {...v,...c,name:NAMES[v.slot]};
  }catch{return null}
 }
 // One record per local profile, each with a separate Firebase identity.
 // Migration is local and never changes links/reports in Firebase.
 const entries=new Map();
 let parent=null,epoch=0,refreshBusy=false,childBusy=false,adminBusy=false,syncTimer=null,syncDue=0,reportList=null,linksList=null,localLinkError='';
 const el=id=>$(id);
 function notice(value){el('spy-message').textContent=value}
 const entryFor=p=>{const e=entries.get(p?.id);return e&&(LEGACY.includes(e.l.slot)||sameName(p.name,e.l.name))?e:undefined},hasLinked=()=>entries.size>0;
 function entry(l,key){return {l,key,auth:null,dirty:true,version:0,lastSync:0,nextDue:0,error:''}}
 function currentRecord(e){try{const v=validLink(read(e.key));return v?.uid===e.l.uid&&v?.profileId===e.l.profileId&&v?.slot===e.l.slot}catch{return false}}
 function saveLink(e){
  try{
   if(entries.get(e.l.profileId)!==e||!currentRecord(e))throw Error();
   write(e.key,e.l);return true
  }catch{e.error='تعذر حفظ إعداد المتابعة محليًا.';return false}
 }
 function reconcile(){
  try{
   const legacy=validLink(read(KEY));
   if(legacy){
    const key=LINK_PREFIX+legacy.profileId;
    // Leave the original intact if saving the new record fails.
    if(localStorage.getItem(key)===null){try{write(key,legacy)}catch{}}
    const migrated=validLink(read(key));
    if(migrated?.uid===legacy.uid&&migrated.slot===legacy.slot){try{localStorage.removeItem(KEY)}catch{}}
   }
   const seen=new Map();
   for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);if(typeof k!=='string'||!k.startsWith(LINK_PREFIX))continue;
    const l=validLink(read(k));if(l&&k===LINK_PREFIX+l.profileId)seen.set(l.profileId,{l,key:k});
   }
   const fallback=validLink(read(KEY));if(fallback&&!seen.has(fallback.profileId))seen.set(fallback.profileId,{l:fallback,key:KEY});
   for(const [id,e] of entries)if(!seen.has(id))entries.delete(id);
   for(const [id,rec] of seen){
    const e=entries.get(id);
    if(!e||e.l.uid!==rec.l.uid||e.l.slot!==rec.l.slot||e.key!==rec.key){entries.set(id,entry(rec.l,rec.key));continue}
    // Reload any rotated child refresh token / counters written in another window.
    if(JSON.stringify(e.l)!==JSON.stringify(rec.l)){if(e.l.refresh!==rec.l.refresh)e.auth=null;e.l=rec.l;e.version++;e.dirty=true}
   }
   localLinkError='';
  }catch{localLinkError='تعذر قراءة إعدادات الربط المحلية. لن يتأثر التدريب.'}
 }
 function childNotice(){
  const p=profile(),e=entryFor(p),l=e?.l,stored=entries.get(p.id);
  el('spy-disclosure').hidden=!hasLinked();
  el('spy-disclosure').textContent=l?'المتابعة الأبوية مفعّلة لهذا المتدرب: '+l.name+' · تُرسل إحصاءات التدريب فقط. '+(e.error?'المزامنة مؤجلة؛ التدريب محفوظ محليًا.':e.lastSync?'آخر مزامنة: '+stamp(e.lastSync):'بانتظار المزامنة.'):hasLinked()?'المتابعة الأبوية مفعّلة لمتدربين آخرين على هذا الجهاز. لا يُرسل نشاط هذا الحساب.':'';
  el('spy-child-state').textContent=localLinkError||(l?'الملف النشط مرتبط بمتابعة '+l.name+' · '+(e.error||(e.lastSync?'آخر مزامنة: '+stamp(e.lastSync):'بانتظار المزامنة.')):'الملف النشط غير مرتبط. '+(hasLinked()?'عدد الملفات المرتبطة على الجهاز: '+entries.size:''));
  if(stored&&!e)el('spy-child-state').textContent='اسم الملف النشط لا يطابق الربط المحفوظ. أوقف الربط المحلي لهذا الملف ثم اربط الاسم الصحيح.';
  el('spy-pair').disabled=!!stored||adminBusy;
  el('spy-unpair').disabled=!stored||adminBusy;
 }
 function stamp(t){return Number.isFinite(t)&&t>0?new Date(t).toLocaleString('ar',{timeZone:ZONE,day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',year:'numeric'}):'غير معروف'}
 function touchOpen(){
  if(document.hidden)return;reconcile();
  const e=entryFor(profile());if(!e)return;
  e.l.lastOpen=Date.now();saveLink(e);e.dirty=true;e.version++;schedule();
 }
 function recordEvent(kind,p,seconds=0){
  // Never block practice or change results if telemetry fails.
  try{
   reconcile();const e=entryFor(p);if(!e)return;const l=e.l;
   const now=Date.now(),key=day(now),stats=l.stats??(l.stats={}),d=stats[key]??(stats[key]={listens:0,records:0,seconds:0});
   if(kind==='listen')d.listens=int(d.listens+1,100000);
   if(kind==='record')d.records=int(d.records+1,100000);
   if(kind==='listen'||kind==='record')d.seconds=int(d.seconds+int(seconds,180),86400);
   l.lastPractice=now;l.lastOpen=now;const keep=new Set(dayKeys(now,30));for(const k of Object.keys(stats))if(!keep.has(k))delete stats[k];
   saveLink(e);e.dirty=true;e.version++;schedule();
  }catch{}
 }
 function snapshot(p,l,now){
  const keys=dayKeys(now,30),days=Object.fromEntries(keys.map(k=>[k,blank()])),sets=Object.fromEntries(keys.map(k=>[k,new Set()]));
  let totalCards=0,mastered=0,lastPractice=int(l.lastPractice,9e15);
  for(const [sid,attempts] of Object.entries(p.history||{})){
   let valid=false,best=-1;
   for(const a of Array.isArray(attempts)?attempts:[]){
    if(!Number.isFinite(a.score)||a.score<0||a.score>100)continue;
    valid=true;best=Math.max(best,a.score);
    const t=Date.parse(a.date);if(!Number.isFinite(t)||t>now+86400000)continue;
    lastPractice=Math.max(lastPractice,t);if(t<now-31*86400000)continue;const k=day(t);
    if(!Object.hasOwn(days,k))continue;
    const d=days[k];d.attempts++;d.scoreSum+=Math.round(a.score);sets[k].add(sid);
   }
   if(valid){totalCards++;if(best>=p.goal)mastered++}
  }
  for(const k of keys){
   const d=days[k],s=l.stats?.[k];d.cards=sets[k].size;
   d.listens=int(s?.listens,100000);d.records=int(s?.records,100000);d.seconds=int(s?.seconds,86400);
  }
  return {schema:1,uid:l.uid,pairedAt:int(l.pairedAt,9e15),lastOpen:int(l.lastOpen,9e15),lastPractice,updatedAt:{'.sv':'timestamp'},totalCards,mastered,days};
 }
 function summarize(days,keys){
  const result=blank();let active=0;
  for(const k of keys){
   const d=days?.[k];if(!d)continue;
   for(const f of Object.keys(result))result[f]+=int(d[f]);
   if(int(d.attempts)||int(d.listens)||int(d.records))active++;
  }
  return {...result,active,average:result.attempts?Math.round(result.scoreSum/result.attempts):null};
 }
 async function request(url,opts={}){
  const ac=new AbortController(),timeout=setTimeout(()=>ac.abort(),12000);
  try{
   const r=await fetch(url,{...opts,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:ac.signal});
   let value=null;try{value=await r.json()}catch{}
   if(!r.ok){const e=Error('تعذر الاتصال بالخدمة ('+r.status+').');e.status=r.status;throw e}
   return value;
  }finally{clearTimeout(timeout)}
 }
 async function authCall(c,method,payload){
  const v=await request('https://identitytoolkit.googleapis.com/v1/accounts:'+method+'?key='+encodeURIComponent(c.apiKey),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,returnSecureToken:true})});
  if(!v?.localId||!v.idToken||!v.refreshToken)throw Error('تعذر التحقق من الحساب.');
  return {uid:v.localId,token:v.idToken,refresh:v.refreshToken,expires:Date.now()+Number(v.expiresIn)*1000};
 }
 async function refresh(c,auth){
  if(auth.token&&auth.expires>Date.now()+120000)return auth;
  const v=await request('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(c.apiKey),{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',refresh_token:auth.refresh})});
  if(v?.user_id!==auth.uid||!v.id_token||!v.refresh_token)throw Error('تعذر تجديد الربط.');
  return {uid:v.user_id,token:v.id_token,refresh:v.refresh_token,expires:Date.now()+Number(v.expires_in)*1000};
 }
 function db(c,path,token,method='GET',body){
  const url=c.url+'/deutschDrillV122/'+path+'.json'+(token?'?auth='+encodeURIComponent(token):'');
  return request(url,{method,...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 }
 async function requirePrivate(c){
  // Reject open/test databases; a network failure is not proof of denial.
  for(const path of ['reports','links']){
   let denied=false;try{await db(c,path,null)}catch(e){if(e.status===401||e.status===403)denied=true;else throw e}
   if(!denied)throw Error('قاعدة البيانات غير محمية. انشر قواعد الأمان الخاصة أولًا.');
  }
 }
 function schedule(delay=20000){
  if(![...entries.values()].some(e=>e.dirty))return;
  const due=Date.now()+delay;if(syncTimer!==null&&syncDue<=due)return;
  if(syncTimer!==null)clearTimeout(syncTimer);
  syncDue=due;syncTimer=setTimeout(()=>{syncTimer=null;void sync()},delay);
 }
 async function sync(){
  if(childBusy)return;reconcile();
  const pending=[...entries.values()].filter(e=>e.dirty);if(!pending.length)return;
  if(document.hidden||!navigator.onLine||phase!=='idle'||engineLoading||speechPlaying){schedule(30000);return}
  const now=Date.now(),e=pending.filter(e=>e.nextDue<=now).sort((a,b)=>a.nextDue-b.nextDue)[0];
  if(!e){schedule(Math.max(1000,Math.min(...pending.map(e=>e.nextDue))-now));return}
  const l=e.l,p=state.profiles.find(p=>p.id===l.profileId);
  if(!p||!LEGACY.includes(l.slot)&&!sameName(p.name,l.name)){e.error='ملف المتدرب المرتبط غير موجود أو غير مطابق.';e.nextDue=now+120000;childNotice();schedule(1000);return}
  const v=e.version;childBusy=true;
  const current=()=>entries.get(l.profileId)===e&&e.l===l&&currentRecord(e);
  try{
   const a=await refresh(l,e.auth&&e.auth.uid===l.uid?e.auth:{uid:l.uid,refresh:l.refresh});
   if(!current())return;e.auth=a;if(l.refresh!==a.refresh){l.refresh=a.refresh;if(!saveLink(e))throw Error('تعذر حفظ تجديد الربط.')}
   if(phase!=='idle'||engineLoading||speechPlaying||document.hidden)return;
   const report=snapshot(p,l,Date.now());
   await db(l,'reports/'+l.slot,a.token,'PUT',report);
   if(!current())return;
   if(e.version===v)e.dirty=false;e.lastSync=Date.now();e.error='';e.nextDue=Date.now()+60000;
  }catch(err){if(entries.get(l.profileId)===e){e.error=err.status===401||err.status===403?'الربط غير متاح أو ألغاه المدير.':'المزامنة مؤجلة؛ تحقق من الإنترنت.';e.nextDue=Date.now()+120000}}
  finally{childBusy=false;childNotice();if([...entries.values()].some(x=>x.dirty))schedule(1000)}
 }
 function encodeInvite(v){
  return 'DD122-'+btoa(JSON.stringify({apiKey:v.apiKey,url:v.url,slot:v.slot,code:v.code,expires:v.expires})).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 }
 function decodeInvite(s){
  if(!/^DD122-[A-Za-z0-9_-]{40,1200}$/.test(s))throw Error('رمز الربط غير صالح.');
  const v=JSON.parse(atob(s.slice(6).replace(/-/g,'+').replace(/_/g,'/'))),c=config(v.apiKey,v.url);
  if(!isSlot(v.slot)||!(/^[a-f0-9]{32}$/.test(v.code))||!Number.isSafeInteger(v.expires)||v.expires<=Date.now())throw Error('رمز الربط غير صالح أو انتهت صلاحيته.');
  return {...c,slot:v.slot,name:NAMES[v.slot],code:v.code,expires:v.expires};
 }
 async function parentData(p,token){
  const [r,l]=await Promise.all([db(p,'reports',token),db(p,'links',token)]);
  return {r,l};
 }
 function access(token=epoch){return token===epoch&&managerAccess()&&!el('spy-panel').hidden}
 // V1.27 — remember only the manager's refresh credential, encrypted with
 // AES-GCM using a fresh salt + IV and the verified local administrator PIN.
 // Existing report paths and the encrypted manager vault remain independent
 // of the multi-profile child credentials. No credentials enter exports.
 const vaultRaw=()=>{try{return localStorage.getItem(PARENT_VAULT_KEY)}catch{return null}};
 function followContext(token){
  const c=managerFollowContext();if(!access(token)||!c)throw Error('أعد فتح الإدارة برمزها لتذكّر الدخول.');return c
 }
 function validContext(token,c){return access(token)&&managerFollowContext()?.session===c.session}
 function rememberControls(){
  const raw=vaultRaw(),saved=raw!==null;
  el('spy-saved-actions').hidden=!saved;
  el('spy-resume').hidden=!!parent;el('spy-resume').disabled=adminBusy||hasLinked();
  el('spy-forget').disabled=adminBusy;
  el('spy-remember').disabled=hasLinked()||!managerFollowContext()||adminBusy;
  el('spy-log-in').disabled=adminBusy;
  el('spy-remember-state').textContent=saved?(parent?.remembered?'تذكّر الدخول مفعّل حتى '+stamp(parent.remembered.until)+'، على هذا الجهاز فقط.':'يوجد دخول محفوظ على هذا الجهاز. يمكنك استئنافه أو إلغاء تذكّره.'):'';
 }
 function forgetRaw(expected){
  if(vaultRaw()!==expected)return false;
  return eraseParentVault();
 }
 async function vaultKey(c,salt){
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},c.key,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 }
 async function storeRemembered(p,until,token,expected){
  if(hasLinked())throw Error('لا يُحفظ دخول المدير على جهاز مرتبط بمتدرب.');
  const c=followContext(token);
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await vaultKey(c,salt);
  if(!validContext(token,c)||parent!==p||vaultRaw()!==expected)throw Error('تغيرت جلسة الإدارة.');
  const payload=new TextEncoder().encode(JSON.stringify({version:1,apiKey:p.apiKey,url:p.url,uid:p.auth.uid,refresh:p.auth.refresh,until}));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:c.aad},key,payload);
  if(!validContext(token,c)||parent!==p||vaultRaw()!==expected)throw Error('تغيرت جلسة الإدارة.');
  const raw=JSON.stringify({version:1,salt:hex(salt),iv:hex(iv),ciphertext:hex(new Uint8Array(encrypted))});
  localStorage.setItem(PARENT_VAULT_KEY,raw);
  if(vaultRaw()!==raw)throw Error('تعذر حفظ جلسة المتابعة.');
  p.remembered={raw,until};
 }
 async function readRemembered(raw,token){
  const c=followContext(token);let v;
  try{v=JSON.parse(raw);
   if(v?.version!==1||!(/^[a-f0-9]{32}$/.test(v.salt))||!(/^[a-f0-9]{24}$/.test(v.iv))||typeof v.ciphertext!=='string'||v.ciphertext.length>32768||v.ciphertext.length<34||!(/^(?:[a-f0-9]{2})+$/.test(v.ciphertext)))throw Error();
   const key=await vaultKey(c,bytesFromHex(v.salt));
   if(!validContext(token,c)||vaultRaw()!==raw)return null;
   const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytesFromHex(v.iv),additionalData:c.aad},key,bytesFromHex(v.ciphertext));
   if(!validContext(token,c)||vaultRaw()!==raw)return null;
   v=JSON.parse(new TextDecoder().decode(data));const cfg=config(v.apiKey,v.url);
   if(v.version!==1||typeof v.uid!=='string'||!v.uid||v.uid.length>128||typeof v.refresh!=='string'||!v.refresh||v.refresh.length>12000||!Number.isSafeInteger(v.until)||v.until<=Date.now()||v.until>Date.now()+PARENT_REMEMBER_MS)throw Error();
   return {...cfg,uid:v.uid,refresh:v.refresh,until:v.until};
  }catch{
   if(validContext(token,c)&&vaultRaw()===raw)forgetRaw(raw);
   throw Error('انتهت صلاحية الدخول المحفوظ أو تغيّر رمز الإدارة. سجّل الدخول مرة أخرى.');
  }
 }
 function showParent(p,data){
  parent=p;reportList=data.r;linksList=data.l;
  el('spy-parent-login').hidden=true;el('spy-parent-logged').hidden=false;dashboard();rememberControls();
 }
 async function resumeRemembered(){
  if(!access()||adminBusy||parent||hasLinked())return;
  const raw=vaultRaw();if(raw===null)return;
  const token=epoch;adminBusy=true;rememberControls();notice('جارٍ استئناف دخول المتابعة المحفوظ…');
  try{
   const v=await readRemembered(raw,token);if(!v||!access(token)||vaultRaw()!==raw)return;
   await requirePrivate(v);if(!access(token)||vaultRaw()!==raw)return;
   let a;try{a=await refresh(v,{uid:v.uid,refresh:v.refresh})}
   catch(e){if(access(token)&&[400,401,403].includes(e.status)){forgetRaw(raw);throw Error('انتهت صلاحية حساب المتابعة. سجّل الدخول مجددًا.')}throw e}
   if(!access(token)||vaultRaw()!==raw)return;
   const data=await parentData(v,a.token);
   if(!access(token)||vaultRaw()!==raw)return;
   const p={apiKey:v.apiKey,url:v.url,auth:a,remembered:{raw,until:v.until}};
   showParent(p,data);
   // Firebase may rotate the refresh credential. Keep the original deadline.
   if(a.refresh!==v.refresh){
    try{await storeRemembered(p,v.until,token,raw)}catch{
     if(access(token)&&parent===p){forgetRaw(raw);p.remembered=null;notice('تم الدخول، لكن تعذر تذكّر الجلسة الجديدة.');return}
    }
   }
   if(access(token)&&parent===p)notice('تم استئناف الدخول المحفوظ بنجاح.');
  }catch(e){if(access(token)){notice(e.message||'تعذر استئناف الدخول؛ تحقق من الاتصال وحاول مجددًا.');if(vaultRaw()===null)el('spy-login-details').open=true}}
  finally{if(access(token)){adminBusy=false;rememberControls()}}
 }
 function locked(){
  epoch++;parent=null;adminBusy=false;refreshBusy=false;reportList=null;linksList=null;el('spy-panel').hidden=true;el('spy-parent-logged').hidden=true;el('spy-parent-login').hidden=false;
  el('spy-password').value='';el('spy-remember').checked=false;el('spy-saved-actions').hidden=true;el('spy-remember-state').textContent='';el('spy-invite').value='';el('spy-code').value='';el('spy-dashboard').replaceChildren();notice('');
 }
 function render(){
  if(!managerAccess()){if(!el('spy-panel').hidden||parent)locked();return}
  childNotice();
 }
 function element(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x}
 function dashboard(){
  const host=el('spy-dashboard');host.replaceChildren();
  const period=Number(el('spy-period').value)||1,keys=dayKeys(Date.now(),period),today=keys[0];
  for(const slot of SLOTS){
   const r=reportList?.[slot],l=linksList?.[slot],section=element('section',undefined,'spy-card'),h=element('h3',NAMES[slot]);section.append(h);
   const linked=!!l?.uid,waiting=!!l&&!l.uid&&l.expires>Date.now();
   section.append(element('p',linked?'مرتبط بجهاز':waiting?'بانتظار إتمام الربط':'غير مرتبط حاليًا','muted'));
   if(!r){section.append(element('p','لا توجد بيانات وصلت بعد؛ لا يمكن الحكم على استخدامها.','notice'));host.append(section);continue}
   const d=summarize(r.days,keys),fresh=linked&&l.uid===r.uid&&Number.isFinite(r.updatedAt)&&day(r.updatedAt)===today;
   const activeToday=summarize(r.days,[today]).active>0;
   section.append(element('p',activeToday?'وصل نشاط تدريب اليوم.':fresh?'لا يوجد نشاط تدريب اليوم حتى آخر مزامنة.':'لا يوجد تقرير حديث لليوم؛ الاستخدام غير مؤكد.',activeToday?'good':'muted'));
   if(l?.uid!==r.uid)section.append(element('p','هذا تقرير الجهاز السابق.','warn'));
   const m=element('div',undefined,'spy-grid');
   for(const [label,value] of [['محاولات مقيمة',d.attempts],['جمل مقيمة (مجموع الأيام)',d.cards],['متوسط النتائج',d.average===null?'—':d.average+'%'],['استماع مكتمل',d.listens],['تسجيلات',d.records],['وقت الصوت الفعلي تقريبًا',Math.round(d.seconds/60)+' د'],['أيام نشطة',d.active],['جمل متقنة إجمالًا',int(r.mastered)+' / '+int(r.totalCards)]]){
    const box=element('div',undefined,'spy-metric');box.append(element('span',label,'muted'),element('strong',String(value)));m.append(box)
   }
   section.append(m,element('p','آخر فتح: '+stamp(r.lastOpen)+' · آخر تدريب: '+stamp(r.lastPractice)+' · آخر مزامنة: '+stamp(r.updatedAt),'muted'),element('p','عدادات الاستماع والتسجيل والوقت متاحة منذ الربط فقط: '+stamp(r.pairedAt),'muted'));
   const graph=element('div',undefined,'spy-days');
   for(const k of dayKeys(Date.now(),7).reverse()){
    const s=summarize(r.days,[k]),b=element('span',k.slice(5)+' · '+s.attempts+' محاولة'+(s.average===null?'':' · '+s.average+'%'),s.active?'spy-day active':'spy-day');
    graph.append(b)
   }
   section.append(element('h4','آخر 7 أيام'),graph);host.append(section);
  }
 }
 async function getParent(token){
  if(!access(token)||!parent)throw Error('أعد تسجيل دخول المدير.');
  const p=parent;
  // Share an overlapping parent refresh between dashboard and admin actions.
  if(!p.refreshing)p.refreshing=(async()=>{
   try{
    const previous=p.auth,a=await refresh(p,previous);
    if(!access(token)||parent!==p)throw Error('أُغلق قسم الإدارة.');
    p.auth=a;
    if(p.remembered){
     const saved=p.remembered;
     if(vaultRaw()!==saved.raw){p.remembered=null}
     else if(saved.until<=Date.now()){forgetRaw(saved.raw);p.remembered=null}
     else if(a.refresh!==previous.refresh){
      try{await storeRemembered(p,saved.until,token,saved.raw)}
      catch{if(access(token)&&parent===p){forgetRaw(saved.raw);p.remembered=null}}
     }
     if(access(token))rememberControls();
    }
    return p;
   }catch(e){
    if(access(token)&&parent===p&&[400,401,403].includes(e.status)){
     if(p.remembered)forgetRaw(p.remembered.raw);
     locked();el('spy-panel').hidden=false;el('spy-login-details').open=true;rememberControls();notice('انتهت صلاحية حساب المتابعة. سجّل الدخول مرة أخرى.');
    }
    throw e;
   }
  })();
  const pending=p.refreshing;try{
   const result=await pending;if(!access(token)||parent!==p)throw Error('أُغلق قسم الإدارة.');return result;
  }finally{if(p.refreshing===pending)p.refreshing=null}
 }
 async function loadDashboard(token=epoch){
  if(!access(token)||!parent||refreshBusy)return;
  refreshBusy=true;
  try{
   const p=await getParent(token);
   const data=await parentData(p,p.auth.token);
   if(!access(token)||parent!==p)return;
   reportList=data.r;linksList=data.l;dashboard();notice('تم تحديث التقارير: '+stamp(Date.now()));
  }catch(e){if(access(token))notice('لم يتم تحديث التقارير. تحقق من الإنترنت والصلاحيات. البيانات المعروضة قديمة.')}
  finally{if(access(token))refreshBusy=false}
 }
 el('spy-open').onclick=()=>{
  if(!requireManager())return;
  el('spy-panel').hidden=!el('spy-panel').hidden;if(el('spy-panel').hidden){locked();return}
  const c=read(CONFIG);if(c){el('spy-api').value=c.apiKey||'';el('spy-url').value=c.url||''}childNotice();
  el('spy-remember').checked=false;rememberControls();if(vaultRaw()!==null)return resumeRemembered();
 };
 el('spy-close').onclick=()=>locked();
 el('spy-resume').onclick=()=>resumeRemembered();
 el('spy-forget').onclick=()=>{
  if(!access()||adminBusy)return;const raw=vaultRaw();
  if(raw!==null&&!forgetRaw(raw)){notice('تعذر حذف الدخول المحفوظ؛ حاول مرة أخرى.');return}
  // Does not revoke child links or change cloud permissions.
  locked();el('spy-panel').hidden=false;el('spy-login-details').open=true;rememberControls();
  notice('أُلغي تذكّر الدخول على هذا الجهاز فقط. سجّل الدخول مجددًا عند الحاجة.');
 };
 el('spy-login').onsubmit=async e=>{
  e.preventDefault();if(!access()||adminBusy||parent)return;const token=epoch,wantsRemember=!hasLinked()&&el('spy-remember').checked,previousVault=vaultRaw();adminBusy=true;
  const password=el('spy-password').value;el('spy-password').value='';rememberControls();notice('جارٍ التحقق من الاتصال…');
  try{
   const c=config(el('spy-api').value,el('spy-url').value);await requirePrivate(c);
   if(!access(token))return;
   const a=await authCall(c,'signInWithPassword',{email:el('spy-email').value.trim(),password});
   if(!access(token))return;
   const data=await parentData(c,a.token);
   if(!access(token))return;
   write(CONFIG,c);const p={...c,auth:a};showParent(p,data);
   // A successful explicit sign-in replaces any older remembered account.
   let expected=previousVault;
   if(expected!==null){if(!forgetRaw(expected)){notice('تم الدخول، لكن تعذر حذف الدخول المحفوظ السابق.');return}expected=null}
   if(wantsRemember){
    try{await storeRemembered(p,Date.now()+PARENT_REMEMBER_MS,token,expected)}
    catch{if(access(token)&&parent===p)notice('تم الدخول، لكن تعذر حفظ الجلسة. يمكنك الدخول يدويًا.');return}
   }
   if(access(token)&&parent===p)notice(wantsRemember?'تم تسجيل الدخول وتذكّره لمدة 30 يومًا.':'تم تسجيل دخول حساب المتابعة.');
  }catch(e){if(access(token))notice(e.message||'تعذر تسجيل الدخول.')}
  finally{if(access(token)){adminBusy=false;rememberControls()}}
 };
 el('spy-refresh').onclick=()=>{if(!adminBusy)void loadDashboard()};
 el('spy-period').onchange=()=>{if(access()&&parent)dashboard()};
 el('spy-slot').onchange=()=>{el('spy-code').value=''};
 el('spy-generate').onclick=async()=>{
  if(!access()||!parent||adminBusy)return;const token=epoch,slot=el('spy-slot').value,name=NAMES[slot];
  if(!name||!isSlot(slot)||!confirm('إنشاء رمز جديد لـ'+name+'؟ سيُلغى ربط الجهاز السابق لهذا الاسم، دون حذف أي نتائج محلية.'))return;
  adminBusy=true;el('spy-code').value='';
  try{
   const p=await getParent(token),code=randomHex(),expires=Date.now()+30*60000;
   await db(p,'links/'+slot,p.auth.token,'PUT',{uid:'',code,expires});
   if(!access(token))return;
   el('spy-code').value=encodeInvite({apiKey:p.apiKey,url:p.url,slot,name,code,expires});
   notice('رمز خاص صالح لمدة 30 دقيقة ولمرة واحدة. انسخه إلى الملف النشط باسم '+name+'.');void loadDashboard(token);
  }catch(e){if(access(token))notice(LEGACY.includes(slot)?'تعذر إنشاء رمز. تحقق من الإنترنت والقواعد.':'تعذر إنشاء رمز لهذا الاسم. تأكد من نشر قواعد Firebase V1.29 مرة واحدة ثم أعد المحاولة.')}
  finally{if(access(token))adminBusy=false}
 };
 el('spy-copy').onclick=async()=>{if(!access()||!parent||!el('spy-code').value)return;try{await navigator.clipboard.writeText(el('spy-code').value);if(access())notice('نُسخ رمز الربط.')}catch{el('spy-code').select();notice('انسخ النص يدويًا.')}};
 el('spy-revoke').onclick=async()=>{
  if(!access()||!parent||adminBusy)return;const slot=el('spy-slot').value,token=epoch;
  if(!NAMES[slot]||!isSlot(slot)||!confirm('إيقاف الربط عن '+NAMES[slot]+'؟ ستبقى البيانات المحلية والتقرير الأخير.'))return;
  adminBusy=true;el('spy-code').value='';
  try{const p=await getParent(token);await db(p,'links/'+slot,p.auth.token,'DELETE');if(access(token))void loadDashboard(token)}
  catch(e){if(access(token))notice('تعذر إيقاف الربط.')}
  finally{if(access(token))adminBusy=false}
 };
 el('spy-delete-report').onclick=async()=>{
  if(!access()||!parent||adminBusy)return;const slot=el('spy-slot').value,token=epoch;
  if(!NAMES[slot]||!isSlot(slot)||!confirm('إيقاف الربط ومسح تقرير '+NAMES[slot]+' من السحابة فقط؟ لن تُمس البطاقات أو النتائج المحلية.'))return;
  adminBusy=true;
  try{const p=await getParent(token);await db(p,'links/'+slot,p.auth.token,'DELETE');if(!access(token))return;await db(p,'reports/'+slot,p.auth.token,'DELETE');if(access(token))void loadDashboard(token)}
  catch(e){if(access(token))notice('تعذر إكمال الحذف السحابي. تحقق من حالة الربط.')}
  finally{if(access(token))adminBusy=false}
 };
 el('spy-pair').onclick=async()=>{
  if(!access()||adminBusy||parent)return;reconcile();
  if(entries.has(profile().id)){notice('هذا الملف مرتبط بالفعل.');return}
  const token=epoch;adminBusy=true;let claimed=false;childNotice();
  try{
   const inv=decodeInvite(el('spy-invite').value.trim()),who=profile();
   if([...entries.values()].some(e=>e.l.slot===inv.slot))throw Error('هذا الاسم مربوط بملف آخر على الجهاز؛ اختر الملف الصحيح.');
   const knownName=SLOTS.find(slot=>sameName(who.name,NAMES[slot]));
   if(knownName&&knownName!==inv.slot||(LEGACY.includes(inv.slot)?appearanceRole(who)!==inv.slot:!sameName(who.name,inv.name)))throw Error('اختر الملف النشط باسم '+inv.name+' المطابق لرمز الربط أولًا.');
   if(!confirm('ربط ملف '+who.name+' مع متابعة الأب؟ سيتم إرسال إحصاءات النتائج المحفوظة ونشاط التدريب فقط، دون أي أصوات أو نصوص.'))return;
   if(vaultRaw()!==null){if(!confirm('سيُلغى تذكّر دخول المدير على هذا الجهاز المشترك، دون إلغاء ربط أي متدرب. هل تتابع؟'))return;if(!eraseParentVault())throw Error('تعذر إزالة الدخول المحفوظ بأمان.')}
   const key=LINK_PREFIX+who.id;
   if(localStorage.getItem(key)!==null)throw Error('يوجد ربط محلي لهذا الملف. حدّث الصفحة أو أوقف الربط منه أولًا.');
   // Detect storage failure before consuming an invitation.
   const probe=LINK_PREFIX+'probe_'+randomHex();write(probe,{probe:true});localStorage.removeItem(probe);
   el('spy-invite').value='';await requirePrivate(inv);if(!access(token)||profile()!==who)return;
   const a=await authCall(inv,'signUp',{});if(!access(token)||profile()!==who)return;
   for(const path of ['reports','links','reports/'+inv.slot,'links/'+inv.slot]){
    let denied=false;try{await db(inv,path,a.token)}catch(e){if(e.status===401||e.status===403)denied=true;else throw e}
    if(!denied)throw Error('صلاحيات جهاز المتدرب غير آمنة. تحقق من القواعد.');
   }
   if(!access(token)||profile()!==who||localStorage.getItem(key)!==null)return;
   const created={apiKey:inv.apiKey,url:inv.url,slot:inv.slot,name:inv.name,profileId:who.id,uid:a.uid,refresh:a.refresh,pairedAt:Date.now(),lastOpen:Date.now(),lastPractice:0,stats:{}};
   await db(inv,'links/'+inv.slot,a.token,'PUT',{uid:a.uid,code:inv.code,expires:inv.expires});claimed=true;
   // Pairing was explicitly authorized; retain completed link even if panel closed.
   if(localStorage.getItem(key)!==null)throw Error('تغير الربط أثناء العملية.');
   write(key,created);const e=entry(created,key);e.auth=a;entries.set(who.id,e);childNotice();schedule(1000);
   if(access(token))notice('تم ربط '+who.name+'. يمكنك اختيار متدرب آخر وربطه دون إلغاء الربط الحالي.');
  }catch(err){if(access(token))notice(claimed?'تم استهلاك الرمز لكن تعذر حفظه محليًا. ألغ الربط لهذا الاسم من لوحة المدير ثم أنشئ رمزًا جديدًا.':err.message||'تعذر الربط.')}
  finally{if(access(token)){adminBusy=false;childNotice();rememberControls()}}
 };
 el('spy-unpair').onclick=()=>{
  if(!access()||adminBusy)return;reconcile();const e=entries.get(profile().id);if(!e||!confirm('إيقاف الإرسال لهذا الملف فقط ('+e.l.name+')؟ ستبقى النتائج محفوظة. ألغ الربط أيضًا من هاتف المدير لتعطيل الحساب السحابي.'))return;
  try{
   // Prevent a retained legacy credential from reappearing after deletion.
   const old=validLink(read(KEY));if(old?.profileId===e.l.profileId)localStorage.removeItem(KEY);
   localStorage.removeItem(e.key);entries.delete(e.l.profileId);childNotice();rememberControls();notice('أُوقف الإرسال لهذا المتدرب فقط. بقية الروابط محفوظة.');
  }catch{notice('تعذر إيقاف الربط محليًا.')}
 };
 // A report only leaves when the app is open and network available. No background
 // service worker, notification, mic access, location access or remote control.
 window.addEventListener('online',()=>{reconcile();for(const e of entries.values()){e.dirty=true;e.version++}schedule(1000)});
 window.addEventListener('storage',e=>{
  if(e.key===PARENT_VAULT_KEY&&(!el('spy-panel').hidden||parent))locked();
  if(e.key===null||e.key===KEY||e.key?.startsWith(LINK_PREFIX)){reconcile();childNotice();if(hasLinked()&&parent)locked();schedule(1000)}
 });
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){touchOpen();childNotice()}});
 setInterval(()=>{if(parent&&access()&&!adminBusy)void loadDashboard();reconcile();if([...entries.values()].some(e=>e.dirty))schedule()},60000);
 reconcile();touchOpen();childNotice();schedule(1000);
 return {event:recordEvent,open:()=>{touchOpen();childNotice()},render,lock:locked};
}
// END DD_PARENTAL

try{spy=createParentalSync()}catch(err){console.warn('Parental follow-up unavailable');$('spy-open').disabled=true;$('spy-open').textContent='المتابعة غير متاحة على هذا الجهاز';}
render();storageStatus();renderManager();
$('app-content').hidden=false;$('boot-status').hidden=true;renderDock();

// Installation and app-shell caching are separate from recording/scoring and local data.
let installPrompt=null;
const standalone=()=>window.matchMedia?.('(display-mode: standalone)').matches===true||navigator.standalone===true;
function updateInstall(){
 const installed=standalone();
 $('install-app').disabled=installed;
 $('install-app').textContent=installed?'✓ التطبيق في وضع مستقل':'تثبيت التطبيق على الهاتف';
 $('install-status').textContent=installed?'أنت تفتح التطبيق من أيقونته.':installPrompt?'التثبيت جاهز. اضغط الزر.':'إذا لم يظهر طلب التثبيت، افتح قائمة Chrome (⋮) واختر Installer l’application أو Ajouter à l’écran d’accueil.';
}
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;updateInstall()});
window.addEventListener('appinstalled',()=>{installPrompt=null;$('install-app').disabled=true;$('install-app').textContent='✓ تم التثبيت';$('install-status').textContent='افتح Deutsch Drill من أيقونته على الشاشة الرئيسية.'});
$('install-app').onclick=async()=>{
 if(!requireManager())return;
 if(standalone())return;
 if(!installPrompt){updateInstall();return}
 const prompt=installPrompt;installPrompt=null;
 try{await prompt.prompt();const choice=await prompt.userChoice;if(choice.outcome==='accepted'){$('install-status').textContent='تم قبول التثبيت. ابحث عن الأيقونة على الشاشة الرئيسية.';$('install-app').disabled=true}else updateInstall()}
 catch{updateInstall()}
};
updateInstall();
if(typeof location!=='undefined'){
 const icon=$('install-icon');icon.src=new URL('./icon-192.png',location.href).href;icon.onload=()=>icon.hidden=false;
}
if('serviceWorker' in navigator&&typeof location!=='undefined'){
 navigator.serviceWorker.register('./sw.js',{scope:'./'}).then(()=>navigator.serviceWorker.ready).then(()=>{
  $('offline-status').textContent='أصبحت واجهة التطبيق محفوظة على الجهاز. التقييم دون اتصال يتطلب أن تكون ملفات النموذج الألماني محفوظة أيضًا، والتسجيلات البشرية المستوردة تعمل محليًا؛ الصوت الآلي يعتمد على توافر الصوت الألماني على هاتفك.';
 }).catch(()=>{$('offline-status').textContent='لم يتم حفظ الواجهة للعمل دون اتصال. يمكنك الاستمرار باستخدام التطبيق مع الإنترنت.'});
}

}
boot().catch(error=>{
 const notice=$('boot-status');
 notice.hidden=false;
 notice.textContent='تعذر فتح بيانات التطبيق: '+String(error?.message||error)+' أغلق التطبيق وافتحه مجددًا. لا تمسح بيانات المتصفح ولا تعِد تثبيت التطبيق.';
 $('app-content').hidden=true;
 console.error(error);
});
