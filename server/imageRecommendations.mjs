import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { articleImageCandidates } from '../src/articleMaterials.js';
import { imageQuantity,selectDiverseImages } from '../src/imageSelection.js';
import { isArticleBrandLogoAsset } from '../src/brandLogo.js';

const bitsToHex=bits=>BigInt('0b'+bits.join('')).toString(16).padStart(16,'0');
export async function fingerprintImage(bytes){
 const pixels=await sharp(bytes,{limitInputPixels:40000000}).rotate().flatten({background:'#fff'}).resize(9,8,{fit:'fill'}).greyscale().raw().toBuffer();
 const dhash=[],values=[];
 for(let y=0;y<8;y++)for(let x=0;x<8;x++){dhash.push(Number(pixels[y*9+x]>pixels[y*9+x+1]));values.push(pixels[y*9+x]);}
 const mean=values.reduce((sum,x)=>sum+x,0)/64;
 return {sha256:createHash('sha256').update(bytes).digest('hex'),dhash:bitsToHex(dhash),ahash:bitsToHex(values.map(x=>Number(x>mean))),contrast:Math.sqrt(values.reduce((sum,x)=>sum+(x-mean)**2,0)/64)};
}
export async function enrichStoredImages(assets,storage,cache=new Map()){
 const result=[];
 for(const asset of assets){
  if(asset.kind!=='image'){result.push(asset);continue;}
  let fingerprint=asset.visualFingerprint;
  const key=`${asset.id}:${asset.contentHash||asset.filename}`;
  if(!fingerprint&&asset.filename){
   fingerprint=cache.get(key);
   if(!fingerprint){try{fingerprint=await fingerprintImage(await storage.read(asset.filename));cache.set(key,fingerprint);if(cache.size>256)cache.delete(cache.keys().next().value);}catch{/* Keep unavailable legacy assets as references; do not fabricate metadata. */}}
  }
  result.push(fingerprint?{...asset,visualFingerprint:fingerprint}:asset);
 }
 return result;
}
export async function recommendStoredImages(prompt,materials,storage,cache=new Map()){
 const {candidates,scope,topicPath}=articleImageCandidates(prompt,materials.filter(asset=>!isArticleBrandLogoAsset(asset))),targetCount=imageQuantity(prompt).count;
 // Include diverse metadata candidates beyond the first page. Old files are
 // read through the storage adapter; their classification and DB stay intact.
 const pool=[...new Map([...candidates.slice(0,160),...selectDiverseImages(candidates,targetCount,{history:scope==='history'})].map(a=>[a.id,a])).values()];
 const enriched=[],visited=new Set();
 async function enrich(asset){
  visited.add(asset.id);
  enriched.push(...await enrichStoredImages([asset],storage,cache));
 }
 for(const asset of pool)await enrich(asset);
 let assets=selectDiverseImages(enriched,targetCount,{history:scope==='history'});
 // A page full of near-duplicates is not evidence that the library lacks
 // usable images. Replenish incrementally until the quota or library ends.
 if(assets.length<targetCount){
  for(const asset of candidates){
   if(visited.has(asset.id))continue;
   await enrich(asset);
   assets=selectDiverseImages(enriched,targetCount,{history:scope==='history'});
   if(assets.length>=targetCount)break;
  }
 }
 return {assets,scope,topicPath,targetCount};
}
