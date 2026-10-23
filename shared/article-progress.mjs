// Tolerant prefix reader for display only. The final article still goes through
// the strict schema and factual/editorial checks before it can be saved.
export function articleProgress(input){
 const text=String(input).slice(0,262144);let at=Math.max(0,text.indexOf('{')),steps=0;
 const space=()=>{while(/\s/.test(text[at]||'x'))at++;};
 function string(){
  at++;let value='',closed=false;
  while(at<text.length){const c=text[at++];if(c==='"'){closed=true;break;}if(c!=='\\'){value+=c;continue;}
   const next=text[at++];if(next==='u'){const hex=text.slice(at,at+4);if(!/^[0-9a-f]{4}$/i.test(hex))break;value+=String.fromCharCode(parseInt(hex,16));at+=4;}
   else if(next&&'"\\/bfnrt'.includes(next))value+=({'"':'"','\\':'\\','/':'/','b':'\b','f':'\f','n':'\n','r':'\r','t':'\t'})[next];else break;
  }return {value:value.replace(/[\uD800-\uDBFF]$/,''),closed};
 }
 function value(depth=0){
  space();if(depth>12||++steps>2000)return null;
  if(text[at]==='"')return string().value;
  if(text[at]==='{'){at++;const object=Object.create(null);while(at<text.length){space();if(text[at]==='}'){at++;break;}if(text[at]!== '"')break;const key=string();if(!key.closed)break;space();if(text[at++]!==':')break;object[key.value]=value(depth+1);space();if(text[at]===','){at++;continue;}if(text[at]==='}')at++;break;}return object;}
  if(text[at]==='['){at++;const array=[];while(at<text.length){space();if(text[at]===']'){at++;break;}const before=at;array.push(value(depth+1));space();if(text[at]===','){at++;continue;}if(text[at]===']')at++;if(at===before||text[at-1]!==',')break;}return array;}
  const primitive=text.slice(at).match(/^(?:null|true|false|-?\d+(?:\.\d+)?)/);if(primitive)at+=primitive[0].length;return null;
 }
 const parsed=value()||{},safe=v=>typeof v==='string'?v:'';
 return {title:safe(parsed.title),digest:safe(parsed.digest),sections:Array.isArray(parsed.sections)?parsed.sections.slice(0,20).filter(s=>s&&typeof s==='object').map(s=>({heading:safe(s.heading),text:safe(s.text)})):[]};
}
