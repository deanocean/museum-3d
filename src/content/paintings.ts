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
  // ---- Gallery VI, the hall of forms: one summer day in Delft, about 1660 ----
  {
    id: 'view-of-delft',
    impasto: 0.35,
    title: { zh: '台夫特一景', en: 'View of Delft' },
    artist: { zh: '約翰尼斯・維梅爾', en: 'Johannes Vermeer' },
    year: '約 1660–61',
    medium: '油彩、畫布',
    sizeCm: { w: 117.5, h: 96.5 },
    collection: { zh: '海牙莫瑞泰斯皇家美術館', en: 'Mauritshuis, The Hague', url: 'https://www.mauritshuis.nl/en/our-collection/artworks/92-view-of-delft' },
    license: 'PD-Art',
    source: { kind: 'commons', file: 'Vermeer-view-of-delft.jpg', search: 'Vermeer View of Delft Mauritshuis' },
    description:
      '維梅爾從斯希運河南岸望向自己的城市：清晨的雲影掠過城牆與城門，遠處新教堂的塔正被陽光照亮。前景沙岸上的砂粒般的光點，是他用顏料顆粒堆出來的。',
    palette: ['#8da2b5', '#c9b48a', '#4b4a3f', '#2e3a44'],
  },
  {
    id: 'little-street',
    impasto: 0.3,
    title: { zh: '小街', en: 'The Little Street' },
    artist: { zh: '約翰尼斯・維梅爾', en: 'Johannes Vermeer' },
    year: '約 1658',
    medium: '油彩、畫布',
    sizeCm: { w: 44, h: 54.3 },
    collection: { zh: '阿姆斯特丹國家博物館', en: 'Rijksmuseum, Amsterdam', url: 'https://www.rijksmuseum.nl/en/collection/SK-A-2860' },
    license: 'PD-Art',
    source: {
      kind: 'commons',
      file: "Johannes_Vermeer_-_Gezicht_op_huizen_in_Delft,_bekend_als_'Het_straatje'_-_Google_Art_Project.jpg",
      search: 'Vermeer Het straatje Google Art Project',
    },
    description:
      '台夫特一條尋常的街：婦人坐在門口做針線，兩個孩子跪在石板上玩，窄巷裡女僕彎腰在水桶邊。維梅爾把磚牆上的每一道裂痕與白灰都畫成了光。',
    palette: ['#7d3a2a', '#d8d2c2', '#4c5a3c', '#a8b2b8'],
  },
  {
    id: 'milkmaid',
    impasto: 0.45,
    title: { zh: '倒牛奶的女僕', en: 'The Milkmaid' },
    artist: { zh: '約翰尼斯・維梅爾', en: 'Johannes Vermeer' },
    year: '約 1660',
    medium: '油彩、畫布',
    sizeCm: { w: 41, h: 45.5 },
    collection: { zh: '阿姆斯特丹國家博物館', en: 'Rijksmuseum, Amsterdam', url: 'https://www.rijksmuseum.nl/en/collection/SK-A-2344' },
    license: 'PD-Art',
    source: { kind: 'commons', file: 'Johannes_Vermeer_-_Het_melkmeisje_-_Google_Art_Project.jpg', search: 'Vermeer Het melkmeisje Google Art Project' },
    description:
      '正午的光從左邊的窗照進廚房，女僕專注地把牛奶倒進陶鍋。麵包上的光點、牆上的釘孔、地上的腳爐，都安靜得像時間停了下來。',
    palette: ['#d8cfb5', '#e2b33c', '#2e4f86', '#6b5a3f'],
  },
  {
    id: 'delft-courtyard',
    impasto: 0.3,
    title: { zh: '台夫特一戶人家的庭院', en: 'The Courtyard of a House in Delft' },
    artist: { zh: '彼得・德・霍赫', en: 'Pieter de Hooch' },
    year: '1658',
    medium: '油彩、畫布',
    sizeCm: { w: 60, h: 73.5 },
    collection: { zh: '倫敦國家美術館', en: 'The National Gallery, London', url: 'https://www.nationalgallery.org.uk/paintings/NG835' },
    license: 'PD-Art',
    source: { kind: 'commons', file: 'Pieter_de_Hooch_-_The_Courtyard_of_a_House_in_Delft.jpg', search: 'Pieter de Hooch Courtyard of a House in Delft' },
    description:
      '午後的磚砌庭院：女僕牽著小女孩走下台階，拱門後的通道裡，一位婦人背對我們望向街上。拱門上方的石板刻著 1614 年的字句，原是台夫特一座修道院的門楣。',
    palette: ['#b4503a', '#d9c9a2', '#6b6a4a', '#8fa6bd'],
  },
  {
    id: 'windmill-wijk',
    impasto: 0.3,
    title: { zh: '韋克的風車', en: 'The Windmill at Wijk bij Duurstede' },
    artist: { zh: '雅各・范・雷斯達爾', en: 'Jacob van Ruisdael' },
    year: '約 1668–70',
    medium: '油彩、畫布',
    sizeCm: { w: 101, h: 83 },
    collection: { zh: '阿姆斯特丹國家博物館', en: 'Rijksmuseum, Amsterdam', url: 'https://www.rijksmuseum.nl/en/collection/SK-C-211' },
    license: 'PD-Art',
    source: { kind: 'commons', file: 'Jacob_Isaaksz._van_Ruisdael_014.jpg', search: 'Ruisdael Windmill Wijk bij Duurstede' },
    description:
      '雷斯達爾從河岸低處仰望一座石砌風車，讓它高過遠處的教堂塔，頂著厚重的雲。河上帆船停泊，岸邊三個女人走過，一天就要結束。',
    palette: ['#4f5560', '#b9b2a0', '#2c2a24', '#7d8a96'],
  },
  // ---- Gallery VII, the sublime: a summit above the sea of fog ----
  {
    id: 'fighting-temeraire',
    impasto: 0.45,
    title: { zh: '戰艦無畏號', en: 'The Fighting Temeraire' },
    artist: { zh: '約瑟夫・瑪羅德・威廉・透納', en: 'J. M. W. Turner' },
    year: '1839',
    medium: '油彩、畫布',
    sizeCm: { w: 121.6, h: 90.7 },
    collection: { zh: '倫敦國家美術館', en: 'The National Gallery, London', url: 'https://www.nationalgallery.org.uk/paintings/joseph-mallord-william-turner-the-fighting-temeraire' },
    license: 'PD-Art',
    source: { kind: 'commons', file: 'The_Fighting_Temeraire,_JMW_Turner,_National_Gallery.jpg', search: 'Fighting Temeraire Turner National Gallery' },
    description:
      '曾在特拉法加海戰立功的老戰艦，被一艘冒著黑煙的小蒸汽拖船拖往船塢拆解。透納把它畫得像幽靈一樣蒼白，讓整片落日燒紅了天空與河面：一個時代正在沉下去。',
    palette: ['#d9a441', '#c8562c', '#8fa3b0', '#e8dcc0'],
  },
  {
    id: 'raft-of-medusa',
    impasto: 0.3,
    title: { zh: '梅杜莎之筏', en: 'The Raft of the Medusa' },
    artist: { zh: '泰奧多爾・傑利柯', en: 'Théodore Géricault' },
    year: '1818–19',
    medium: '油彩、畫布',
    sizeCm: { w: 716, h: 491 },
    collection: { zh: '巴黎羅浮宮', en: 'Musée du Louvre, Paris', url: 'https://collections.louvre.fr/en/ark:/53355/cl010059199' },
    license: 'PD-Art',
    source: { kind: 'commons', file: 'JEAN_LOUIS_THÉODORE_GÉRICAULT_-_La_Balsa_de_la_Medusa_(Museo_del_Louvre,_1818-19).jpg', search: 'Géricault Raft of the Medusa Louvre' },
    description:
      '1816 年法國軍艦梅杜莎號擱淺，一百五十人擠上木筏，在海上漂了十三天，只有十五人生還。傑利柯訪問倖存者、做了木筏模型，把他們望見遠方船影、拚命揮手的那一刻，畫成比真人還大的畫面。',
    palette: ['#3b3324', '#7a6440', '#c2a46a', '#1d1a14'],
  },
  {
    id: 'wanderer-fog',
    impasto: 0.15,
    title: { zh: '霧海上的旅人', en: 'Wanderer above the Sea of Fog' },
    artist: { zh: '卡斯帕・大衛・弗里德里希', en: 'Caspar David Friedrich' },
    year: '約 1818',
    medium: '油彩、畫布',
    sizeCm: { w: 74.8, h: 94.8 },
    collection: { zh: '漢堡美術館', en: 'Hamburger Kunsthalle', url: 'https://online-sammlung.hamburger-kunsthalle.de/en/objekt/HK-5161' },
    license: 'PD-Art',
    source: { kind: 'commons', file: 'Caspar_David_Friedrich_-_Wanderer_above_the_sea_of_fog.jpeg', search: 'Caspar David Friedrich Wanderer above the sea of fog' },
    description:
      '一個人背對我們站在岩頂，腳下是一整片翻湧的雲霧，遠處的山脊從霧裡浮出。我們看不到他的臉，只能站在他身後，和他一起面對那片看不到盡頭的風景。',
    palette: ['#8c98a4', '#c9ced2', '#3a3630', '#6d7a86'],
  },
] as const satisfies readonly Painting[];

export type PaintingId = (typeof PAINTINGS)[number]['id'];

const byId = new Map<string, Painting>(PAINTINGS.map((p) => [p.id, p]));

export function getPainting(id: string): Painting {
  const painting = byId.get(id);
  if (!painting) throw new Error(`Unknown painting "${id}". Add it to src/content/paintings.ts.`);
  return painting;
}
