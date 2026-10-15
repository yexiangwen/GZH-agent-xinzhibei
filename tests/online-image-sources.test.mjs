import test from 'node:test';
import assert from 'node:assert/strict';
import { searchOnlineImages,readCommonsCandidate } from '../server/onlineImageSources.mjs';
const page=(id,extra={})=>({pageid:id,title:`File:Moon ${id}.jpg`,imageinfo:[{url:`https://upload.wikimedia.org/wikipedia/commons/a/ab/Moon_${id}.jpg`,descriptionurl:`https://commons.wikimedia.org/wiki/File:Moon_${id}.jpg`,mime:'image/jpeg',width:1000,height:800,extmetadata:{LicenseShortName:{value:'CC0'},LicenseUrl:{value:'https://creativecommons.org/publicdomain/zero/1.0/'},Copyrighted:{value:'False'},Artist:{value:'<b>Photographer</b>'},ImageDescription:{value:'<p>Full moon</p>'},...extra}}]});
const transport=pages=>async()=>({buffer:Buffer.from(JSON.stringify({query:{pages}}))});
test('Commons supplies at most six static candidates across two bounded generic queries',async()=>{
 let calls=0;const result=await searchOnlineImages({queries:['moon','mooncake','private ignored'],transport:async url=>{calls++;assert.equal(new URL(url).hostname,'commons.wikimedia.org');return transport(Array.from({length:8},(_,i)=>page(i+1)))();}});
 assert.equal(calls,2);assert.equal(result.length,6);assert.equal(result[0].creator,'Photographer');assert.equal(result[0].description,'Full moon');
});
test('unknown, conflicting, restricted and attribution licenses are not importable',async()=>{
 for(const extra of [{LicenseShortName:{value:'CC BY-SA 4.0'}},{LicenseUrl:{value:'https://example.org/free'}},{Copyrighted:{value:'True'}},{Restrictions:{value:'trademark'}},{Permission:{value:'special permission required'}}]){
  assert.deepEqual(await searchOnlineImages({queries:['moon'],transport:transport([page(1,extra)])}),[]);
 }
 const p=page(1);p.imageinfo[0].url='http://127.0.0.1/private.jpg';
 assert.deepEqual(await searchOnlineImages({queries:['moon'],transport:transport([p])}),[]);
});
test('recheck uses canonical Commons page ID and rejects withdrawn license',async()=>{
 const candidate=await readCommonsCandidate('1',{transport:transport([page(1)])});assert.equal(candidate.sourceId,'1');
 await assert.rejects(()=>readCommonsCandidate('1',{transport:transport([page(1,{LicenseShortName:{value:'CC BY 4.0'}})])}),/来源|授权/);
 await assert.rejects(()=>readCommonsCandidate('https://attacker.test/image',{transport:transport([])}));
});
test('contradictory license, attribution and usage terms cannot override a CC0 headline',async()=>{
 for(const extra of [{AttributionRequired:{value:'True'}},{License:{value:'cc-by-sa-4.0'}},{UsageTerms:{value:'Creative Commons Attribution-ShareAlike 4.0'}}]){
  assert.deepEqual(await searchOnlineImages({queries:['moon'],transport:transport([page(1,extra)])}),[]);
  await assert.rejects(()=>readCommonsCandidate('1',{transport:transport([page(1,extra)])}),/来源|授权/);
 }
});
