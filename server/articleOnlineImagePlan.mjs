import { imageQuantity } from '../src/imageSelection.js';
// Provider queries are curated generic terms: private prompts and document
// contents can never become outbound search strings.
export const visualThemes={
 'mid-autumn':{match:/中秋|赏月|月饼/u,queries:['full moon','mooncake']},
 'spring-festival':{match:/春节|新春|过年/u,queries:['Chinese new year lantern','Chinese new year illustration']},
 'dragon-boat':{match:/端午|粽子/u,queries:['zongzi','dragon boat festival']},
 'lantern':{match:/元宵|花灯/u,queries:['Chinese lantern','lantern festival']},
 'christmas':{match:/圣诞/u,queries:['Christmas illustration','Christmas tree']},
 'celebration':{match:/庆祝|喜庆|表情|开心|趣味/u,queries:['smiley illustration','confetti illustration']},
};
export function normalizeVisualNeeds(value){
 return Array.isArray(value)?value.filter(n=>n&&Number.isInteger(n.sectionIndex)&&n.sectionIndex>=0&&n.sectionIndex<20&&Object.hasOwn(visualThemes,n.theme)).slice(0,2).map(n=>({sectionIndex:n.sectionIndex,theme:n.theme})):[];
}
export function planOnlineNeeds(_config,{prompt,article,enabled}){
 if(!enabled||imageQuantity(prompt).count===0||!/元素|配图|图片|插画|表情|点缀|装饰|氛围|趣味/u.test(prompt||''))return [];
 return normalizeVisualNeeds(article.visualNeeds).filter(n=>visualThemes[n.theme].match.test(prompt)&&article.sections[n.sectionIndex]&&!article.sections[n.sectionIndex].imageId).map(n=>({...n,queries:visualThemes[n.theme].queries}));
}
