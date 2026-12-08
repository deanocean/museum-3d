import type { Painting } from './types';

/**
 * Every painting in the museum. Add a work here, then place it in a room
 * under src/content/rooms. Run `npm run fetch-paintings` to download its image.
 *
 * Only public-domain works. Prefer museum open-access (CC0) sources; fall back
 * to Wikimedia Commons PD-Art scans.
 */
export const PAINTINGS = [
  {
    id: 'starry-night',
    impasto: 1,
    title: { zh: '星夜', en: 'The Starry Night' },
    artist: { zh: '文森・梵谷', en: 'Vincent van Gogh' },
    year: '1889',
    medium: '油彩、畫布',
    sizeCm: { w: 92.1, h: 73.7 },
    collection: { zh: '紐約現代藝術博物館', en: 'Museum of Modern Art, New York' },
    license: 'PD-Art',
    source: { kind: 'commons', file: 'Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg' },
    description:
      '1889 年 6 月，梵谷在聖雷米的療養院裡，憑著窗外黎明前的景色與記憶畫下這幅作品。翻騰的星雲漩渦、像火焰般竄起的柏樹，與山腳下安睡的村莊形成強烈對比。',
    palette: ['#1b2a5c', '#2f4f9a', '#e8c547', '#0f1a33'],
  },
  {
    id: 'starry-night-rhone',
    impasto: 0.9,
    title: { zh: '隆河上的星夜', en: 'Starry Night Over the Rhône' },
    artist: { zh: '文森・梵谷', en: 'Vincent van Gogh' },
    year: '1888',
    medium: '油彩、畫布',
    sizeCm: { w: 92, h: 72.5 },
    collection: { zh: '巴黎奧賽美術館', en: "Musée d'Orsay, Paris" },
    license: 'PD-Art',
    source: { kind: 'commons', file: 'Starry_Night_Over_the_Rhone.jpg' },
    description:
      '1888 年 9 月畫於法國南部的亞爾。梵谷在夜裡到隆河岸邊寫生：北斗七星懸在天上，岸邊煤氣燈的倒影在河面拉出一道道金色光帶，一對情侶在前景漫步。',
    palette: ['#14305e', '#2b5a8c', '#f0c75a', '#0c1f3d'],
  },
  {
    id: 'cafe-terrace',
    impasto: 0.9,
    title: { zh: '夜間露天咖啡座', en: 'Café Terrace at Night' },
    artist: { zh: '文森・梵谷', en: 'Vincent van Gogh' },
    year: '1888',
    medium: '油彩、畫布',
    sizeCm: { w: 65.3, h: 80.7 },
    collection: { zh: '庫勒慕勒美術館', en: 'Kröller-Müller Museum, Otterlo' },
    license: 'PD-Art',
    source: {
      kind: 'commons',
      file: 'Vincent_Willem_van_Gogh_-_Cafe_Terrace_at_Night_(Yorck).jpg',
    },
    description:
      '同樣畫於 1888 年 9 月的亞爾，是梵谷第一幅以星空為背景的作品。他在信中寫到，自己畫了一個沒有用上黑色的夜晚：只有深藍、紫色與燈下的暖黃。',
    palette: ['#1d3a6e', '#e3a83a', '#f2d27a', '#3a2a5a'],
  },
  {
    id: 'falling-rocket',
    impasto: 0.15,
    title: { zh: '黑與金的夜曲：墜落的煙火', en: 'Nocturne in Black and Gold – The Falling Rocket' },
    artist: { zh: '詹姆斯・惠斯勒', en: 'James McNeill Whistler' },
    year: '約 1875',
    medium: '油彩、畫板',
    sizeCm: { w: 46.7, h: 60.3 },
    collection: { zh: '底特律美術館', en: 'Detroit Institute of Arts' },
    license: 'PD-Art',
    source: { kind: 'commons', file: 'Whistler-Nocturne_in_black_and_gold.jpg' },
    description:
      '描繪倫敦克雷蒙花園夜空中的煙火。評論家羅斯金批評這幅畫像「把一罐顏料潑在觀眾臉上」，惠斯勒因此提告，雖然勝訴，卻只獲賠一法新（四分之一便士）。',
    palette: ['#0d0f12', '#2a2e26', '#c9a04a', '#4a4430'],
  },
  {
    id: 'two-men-moon',
    impasto: 0.1,
    title: { zh: '兩人望月', en: 'Two Men Contemplating the Moon' },
    artist: { zh: '卡斯帕・大衛・弗里德里希', en: 'Caspar David Friedrich' },
    year: '約 1825–30',
    medium: '油彩、畫布',
    sizeCm: { w: 43.8, h: 34.9 },
    collection: {
      zh: '紐約大都會藝術博物館',
      en: 'The Metropolitan Museum of Art, New York',
      url: 'https://www.metmuseum.org/art/collection/search/438417',
    },
    license: 'CC0',
    source: { kind: 'met', objectId: 438417, trimBorder: true },
    description:
      '弗里德里希以這個構圖畫過數個版本。兩個背影站在枯樹與岩石旁，凝望一彎新月與一旁的金星；畫家讓觀眾也站在他們身後，一起安靜地看著夜空。',
    palette: ['#3a3326', '#7a6a48', '#c8b98a', '#1e1a14'],
  },
] as const satisfies readonly Painting[];

export type PaintingId = (typeof PAINTINGS)[number]['id'];

const byId = new Map<string, Painting>(PAINTINGS.map((p) => [p.id, p]));

export function getPainting(id: string): Painting {
  const painting = byId.get(id);
  if (!painting) throw new Error(`Unknown painting "${id}". Add it to src/content/paintings.ts.`);
  return painting;
}
