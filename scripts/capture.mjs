import { connect } from './cdp.mjs';
const page=await connect();
await page.send('Emulation.setDeviceMetricsOverride',{width:1488,height:1058,deviceScaleFactor:1,mobile:false});
await page.send('Page.navigate',{url:'http://127.0.0.1:4173/'});
await page.until("document.querySelector('.article-cover')?.complete && document.querySelector('.article-cover')?.naturalWidth > 0");
await page.evaluate('document.fonts.ready');
await page.screenshot('artifacts/desktop-initial.png');
console.log(JSON.stringify(await page.evaluate(`({title:document.title,width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth,headings:[...document.querySelectorAll('h1')].map(x=>x.textContent),cover:document.querySelector('.article-cover').getBoundingClientRect().toJSON(),errors:document.querySelector('vite-error-overlay')?.innerText||null})`),null,2));
console.log('Runtime exceptions:',page.events.filter(x=>x.method==='Runtime.exceptionThrown').length);page.close();
