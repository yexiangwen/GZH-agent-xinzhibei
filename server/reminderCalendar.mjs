import lunar from 'lunar-javascript';

const fixedFestivals = new Map([
  ['01-01', ['new-year', '元旦', '新年开篇、年度计划或团队寄语']],
  ['03-08', ['women-day', '妇女节', '女性人物故事或团队活动']],
  ['05-01', ['labor-day', '劳动节', '劳动者故事或假期服务安排']],
  ['05-04', ['youth-day', '青年节', '青年志愿者与校园活动']],
  ['06-01', ['children-day', '儿童节', '儿童关怀或亲子活动']],
  ['09-10', ['teachers-day', '教师节', '师生故事或感谢寄语']],
  ['10-01', ['national-day', '国庆节', '国庆主题活动或服务回顾']],
]);
const lunarFestivals = new Map([
  ['春节', ['spring-festival', '新春祝福或春节活动']],
  ['元宵节', ['lantern-festival', '元宵活动或节日祝福']],
  ['端午节', ['dragon-boat', '端午文化或社区活动']],
  ['中秋节', ['mid-autumn', '中秋团圆或节日服务']],
]);

export function chinaDate(date = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function upcomingEvents(now = new Date(), days = 7) {
  const start = chinaDate(now);
  const [year, month, day] = start.split('-').map(Number);
  const results = [];
  const lastDay = new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
  // Look ahead a little further so a nearby second festival can share one theme.
  for (let offset = 0; offset <= days + 7; offset++) {
    const next = new Date(Date.UTC(year, month - 1, day + offset));
    const y = next.getUTCFullYear(), m = next.getUTCMonth() + 1, d = next.getUTCDate();
    const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const solar = lunar.Solar.fromYmd(y, m, d), lunarDay = solar.getLunar();
    const fixed = fixedFestivals.get(date.slice(5));
    if (fixed) results.push({ id: fixed[0], name: fixed[1], date, category: 'festival', angle: fixed[2] });
    for (const name of lunarDay.getFestivals()) {
      const entry = lunarFestivals.get(name);
      if (entry) results.push({ id: entry[0], name, date, category: 'festival', angle: entry[1] });
    }
    const term = lunarDay.getJieQi();
    if (term) results.push({ id: `solar-${term}`, name: term, date, category: 'solarTerm', angle: `${term}时节的生活观察、活动或品牌内容` });
  }
  const festivals = results.filter(event => event.category === 'festival');
  const paired = new Set();
  const merged = [];
  for (let i = 0; i < festivals.length; i++) {
    if (paired.has(i)) continue;
    const first = festivals[i];
    const nextIndex = festivals.findIndex((other, j) => j > i && !paired.has(j) &&
      (Date.parse(`${other.date}T00:00:00Z`) - Date.parse(`${first.date}T00:00:00Z`)) <= 7 * 86400000);
    if (nextIndex < 0) continue;
    const second = festivals[nextIndex];
    paired.add(i); paired.add(nextIndex);
    merged.push({ id: `${first.id}+${second.id}`, name: `${first.name} × ${second.name}`,
      date: first.date, category: 'festival', angle: `结合${first.name}的「${first.angle}」与${second.name}的「${second.angle}」，围绕真实素材形成一个主题。` });
  }
  return [...results.filter(event => event.category !== 'festival'),
    ...festivals.filter((event, i) => !paired.has(i)), ...merged]
    .filter(event => event.date <= lastDay)
    .sort((a, b) => a.date.localeCompare(b.date));
}
