import {createScorer} from 'pronunciada';
let engine=null, busy=false;
self.onmessage=async({data:m})=>{
 try{
  if(m.type==='init'){
   engine=await createScorer({lang:'de',threads:1,onProgress:({url,loaded,total})=>self.postMessage({type:'progress',progress:{url,loaded,total}})});
   self.postMessage({type:'ready'});return;
  }
  if(m.type!=='score'||!engine||busy)throw Error('المحرك غير جاهز.');
  busy=true;
  const r=await engine.score(m.samples,m.target);
  const words=(Array.isArray(r.words)?r.words:[]).map(w=>({text:w.text,prob:w.prob,omitted:w.omitted,phones:(Array.isArray(w.phones)?w.phones:[]).map(p=>({ipa:p.ipa,prob:p.prob}))}));
  self.postMessage({type:'result',result:{prob:r.prob,completeness:r.completeness,words}});
 }catch(e){self.postMessage({type:'error',message:String(e.message||e)})}
 finally{busy=false}
};
