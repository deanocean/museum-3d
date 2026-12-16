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
  {
    id: 'bridge-water-lilies',
    impasto: 0.55,
    title: { zh: '睡蓮池上的橋', en: 'Bridge over a Pond of Water Lilies' },
    artist: { zh: '克勞德・莫內', en: 'Claude Monet' },
    year: '1899',
    medium: '油彩、畫布',
    sizeCm: { w: 73.7, h: 92.7 },
    collection: { zh: '紐約大都會藝術博物館', en: 'The Metropolitan Museum of Art, New York', url: 'https://www.metmuseum.org/art/collection/search/437127' },
    license: 'PD-Art',
    source: {
      kind: 'commons',
      file: 'The_Water-Lily_Pond_1899_Claude_Monet_Metropolitan.jpg',
      search: 'Claude Monet Bridge over a Pond of Water Lilies 1899 Metropolitan',
    },
    description:
      '莫內在吉維尼的家旁挖了一座池塘，種上睡蓮，架起一座日本式的木拱橋。這幅畫幾乎沒有天空，整片畫面被柳葉、水面與浮葉填滿，橋像一道綠色的弧線輕輕擱在上面。',
    palette: ['#4f6b3a', '#8fa35a', '#c9b87a', '#2f4a3a'],
  },
  {
    id: 'water-lilies-1906',
    impasto: 0.45,
    title: { zh: '睡蓮', en: 'Water Lilies' },
    artist: { zh: '克勞德・莫內', en: 'Claude Monet' },
    year: '1906',
    medium: '油彩、畫布',
    sizeCm: { w: 94.1, h: 89.9 },
    collection: { zh: '芝加哥藝術博物館', en: 'The Art Institute of Chicago', url: 'https://www.artic.edu/artworks/16568/water-lilies' },
    license: 'CC0',
    source: { kind: 'commons', file: 'Claude_Monet_-_Water_Lilies_-_1906,_Ryerson.jpg', search: 'Claude Monet Water Lilies 1906 Art Institute of Chicago' },
    description:
      '畫面裡已經沒有岸，也沒有橋，只剩水面、浮葉和倒映在水裡的天空與雲。莫內晚年幾乎只畫這座池塘，想抓住的是水面上一瞬間的光。',
    palette: ['#6e86a8', '#c7b9c9', '#4f6e58', '#e3c7b4'],
  },
  {
    id: 'woman-with-parasol',
    impasto: 0.5,
    title: { zh: '撐陽傘的女人', en: 'Woman with a Parasol – Madame Monet and Her Son' },
    artist: { zh: '克勞德・莫內', en: 'Claude Monet' },
    year: '1875',
    medium: '油彩、畫布',
    sizeCm: { w: 81, h: 100 },
    collection: { zh: '美國國家藝廊', en: 'National Gallery of Art, Washington', url: 'https://www.nga.gov/artworks/61379-woman-parasol-madame-monet-and-her-son' },
    license: 'PD-Art',
    source: {
      kind: 'commons',
      file: 'Claude_Monet_-_Woman_with_a_Parasol_-_Madame_Monet_and_Her_Son_-_Google_Art_Project.jpg',
      search: 'Claude Monet Woman with a Parasol Madame Monet and Her Son',
    },
    description:
      '莫內的妻子卡蜜兒站在微風吹過的山坡上，兒子站在稍遠的草裡。畫家從坡下往上看，雲、裙襬與草都被風吹動，像是一次匆匆的回眸。',
    palette: ['#9fb8d2', '#e8e2cf', '#6f8f4a', '#c9c27d'],
  },
  {
    id: 'oarsmen-chatou',
    impasto: 0.45,
    title: { zh: '夏圖的划船人', en: 'Oarsmen at Chatou' },
    artist: { zh: '皮耶－奧古斯特・雷諾瓦', en: 'Pierre-Auguste Renoir' },
    year: '1879',
    medium: '油彩、畫布',
    sizeCm: { w: 100.4, h: 81.3 },
    collection: { zh: '美國國家藝廊', en: 'National Gallery of Art, Washington', url: 'https://www.nga.gov/artworks/39759-oarsmen-chatou' },
    license: 'PD-Art',
    source: { kind: 'commons', file: 'Pierre-Auguste_Renoir_-_Oarsmen_at_Chatou_-_Google_Art_Project.jpg', search: 'Renoir Oarsmen at Chatou' },
    description:
      '巴黎近郊的夏圖是週末划船的去處。雷諾瓦畫下塞納河岸邊準備上船的人，水面、衣裳和陽光都用輕快的短筆觸點出來，整幅畫像是夏天午後的一陣笑聲。',
    palette: ['#5d86b0', '#e3d9b5', '#d0603a', '#55743f'],
  },
  {
    id: 'luncheon-boating-party',
    impasto: 0.45,
    title: { zh: '船上的午宴', en: 'Luncheon of the Boating Party' },
    artist: { zh: '皮耶－奧古斯特・雷諾瓦', en: 'Pierre-Auguste Renoir' },
    year: '1880–81',
    medium: '油彩、畫布',
    sizeCm: { w: 172.7, h: 129.9 },
    collection: { zh: '華盛頓菲利普斯收藏館', en: 'The Phillips Collection, Washington' },
    license: 'PD-Art',
    source: {
      kind: 'commons',
      file: 'Pierre-Auguste_Renoir_-_Luncheon_of_the_Boating_Party_-_Google_Art_Project.jpg',
      search: 'Renoir Luncheon of the Boating Party',
    },
    description:
      '塞納河畔富爾奈茲餐廳的陽台上，一群朋友在條紋遮陽篷下吃完午餐，酒杯、葡萄和笑聲還留在桌上。雷諾瓦把畫家朋友、演員和未來的妻子都畫了進去。',
    palette: ['#d9c9a3', '#6b8d5a', '#2f3a4f', '#c9744a'],
  },
  // ---- Gallery II, the floating world: a journey through four woodblock prints ----
  {
    id: 'red-fuji',
    impasto: 0,
    title: { zh: '凱風快晴（赤富士）', en: 'South Wind, Clear Sky (Red Fuji)' },
    artist: { zh: '葛飾北齋', en: 'Katsushika Hokusai' },
    year: '約 1830–32',
    medium: '木版畫、紙本',
    sizeCm: { w: 35.6, h: 24.4 },
    collection: {
      zh: '紐約大都會藝術博物館',
      en: 'The Metropolitan Museum of Art, New York',
      url: 'https://www.metmuseum.org/art/collection/search/36490',
    },
    license: 'CC0',
    source: { kind: 'met', objectId: 36490 },
    description:
      '《富嶽三十六景》之一。夏末初秋的清晨，南風吹散了雲，朝陽把富士山染成赭紅，天上排著一列列魚鱗雲。北齋只用三四種顏色，就把整座山畫成一個簡單又莊嚴的形狀。',
    palette: ['#2b4f7e', '#a5452c', '#e6dcc2', '#3a5a3a'],
  },
  {
    id: 'great-wave',
    impasto: 0,
    title: { zh: '神奈川沖浪裏', en: 'Under the Wave off Kanagawa' },
    artist: { zh: '葛飾北齋', en: 'Katsushika Hokusai' },
    year: '約 1830–32',
    medium: '木版畫、紙本',
    sizeCm: { w: 37.9, h: 25.7 },
    collection: {
      zh: '紐約大都會藝術博物館',
      en: 'The Metropolitan Museum of Art, New York',
      url: 'https://www.metmuseum.org/art/collection/search/45434',
    },
    license: 'CC0',
    source: { kind: 'met', objectId: 45434 },
    description:
      '《富嶽三十六景》中最有名的一幅。巨浪像張開的爪子撲向三艘押送船，遠方的富士山小得像浪花的一部分。畫中大量使用剛從歐洲傳入的普魯士藍，讓這片海格外深邃。',
    palette: ['#1f3d6b', '#e9e1c9', '#6f8fae', '#c9b48a'],
  },
  {
    id: 'plum-kameido',
    impasto: 0,
    title: { zh: '龜戶梅屋舖', en: 'Plum Park in Kameido' },
    artist: { zh: '歌川廣重', en: 'Utagawa Hiroshige' },
    year: '1857',
    medium: '木版畫、紙本',
    sizeCm: { w: 23.5, h: 36 },
    collection: { zh: '布魯克林博物館', en: 'Brooklyn Museum, New York' },
    license: 'PD-Art',
    source: {
      kind: 'commons',
      file: 'Hiroshige,_Plum_Park_in_Kameido.jpg',
      search: 'Hiroshige Plum Park Kameido Brooklyn Museum',
    },
    description:
      '《名所江戶百景》之一。龜戶的梅園裡有一株名叫「臥龍梅」的老梅，枝幹像龍一樣貼地蜿蜒。廣重把它的枝幹拉到畫面最前方，透過枝間看見遠處賞梅的人；梵谷曾經臨摹過這幅畫。',
    palette: ['#b83a2a', '#f1ead6', '#3d5a3a', '#2a1e18'],
  },
  {
    id: 'sudden-shower',
    impasto: 0,
    title: { zh: '大橋安宅驟雨', en: 'Sudden Shower over Shin-Ōhashi Bridge and Atake' },
    artist: { zh: '歌川廣重', en: 'Utagawa Hiroshige' },
    year: '1857',
    medium: '木版畫、紙本',
    sizeCm: { w: 24.1, h: 34 },
    collection: {
      zh: '紐約大都會藝術博物館',
      en: 'The Metropolitan Museum of Art, New York',
      url: 'https://www.metmuseum.org/art/collection/search/36461',
    },
    license: 'CC0',
    source: { kind: 'met', objectId: 36461 },
    description:
      '《名所江戶百景》之一。夏日午後的驟雨突然落下，橋上的行人撐傘、披蓑奔走，對岸的安宅在雨幕裡只剩淡淡的影子。廣重用兩組不同角度的細線刻出雨絲，梵谷也臨摹過這幅畫。',
    palette: ['#2e3a3f', '#c9c3a6', '#4f6b7a', '#7a6a4a'],
  },
] as const satisfies readonly Painting[];

export type PaintingId = (typeof PAINTINGS)[number]['id'];

const byId = new Map<string, Painting>(PAINTINGS.map((p) => [p.id, p]));

export function getPainting(id: string): Painting {
  const painting = byId.get(id);
  if (!painting) throw new Error(`Unknown painting "${id}". Add it to src/content/paintings.ts.`);
  return painting;
}
