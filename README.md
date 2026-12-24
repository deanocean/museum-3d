# 光廊美術館 · 3D 沈浸式美術館

在瀏覽器裡走進的美術館：一個圓形大廳連到多間主題陳列室，每間房的建築、光線、聲音都呼應展出的畫作。所有畫作皆為公有領域作品。

## 開發

```bash
npm install
npm run dev          # 本機開發
npm run build        # 型別檢查 + 建置到 dist/，並壓縮模型與光照貼圖（scripts/pack-dist.mjs；public/ 保持原檔）
npm run shots        # 建置後，用無頭 Chrome 拍審查截圖（需要 Playwright）
```

操作：W A S D 走動、滑鼠環顧、Shift 加快、E 或點擊細看畫作（滾輪放大、拖曳移動）、Esc 暫停或返回、M 聲音。

## 架構

資料與畫面分開：策展相關的內容都是純資料，畫面程式只讀資料。

| 位置 | 負責 |
| --- | --- |
| `src/content/paintings.ts` | 每幅畫的資料：標題、畫家、尺寸、典藏、授權、圖檔來源、介紹 |
| `src/content/rooms/*.ts` | 每間房：平面輪廓、牆高、門、畫掛在哪面牆、不可進入的區域（水池、長椅）、主題 |
| `src/world/layout.ts` | 房間在世界中的位置，以及哪兩扇門由走道相連 |
| `src/world/world.ts` | 由上面的資料算出世界座標、畫作位置與碰撞牆 |
| `src/scene/` | 3D 畫面：通用牆面 `RoomShell`、畫作 `Painting`、走道 `Passage` |
| `src/scene/themes/` | 每種房間風格一個元件（地板、天花、裝飾、燈光），在 `themes/index.ts` 註冊 |
| `src/player/` | 第一人稱行走、碰撞、細看畫作的鏡頭 |
| `src/audio/ambience.ts` | 以 Web Audio 合成的環境音與腳步聲 |
| `src/ui/` | 開始畫面、暫停、提示與作品介紹卡 |

### 新增一間陳列室

1. 在 `src/content/paintings.ts` 加入畫作（附 Wikimedia Commons 檔名或大都會博物館 objectId）。
2. 在 `src/content/rooms/` 新增房間檔，並在 `rooms/index.ts` 註冊。
3. 在 `src/world/layout.ts` 放置房間並用走道連到大廳（把大廳對應的 `futureDoors` 改成 `doorways`）。`PASSAGES` 的 `from` 是大廳、`to` 是新展室，走道會用展室的配色與簡介。
4. 若是新風格：在 `src/scene/themes/` 新增主題元件並在 `themes/index.ts` 註冊；`src/content/types.ts` 的 `ThemeId` 要加上新主題；若要新的環境音，在 `src/audio/ambience.ts` 加入 `AmbienceBed` 與對應的聲音床。
5. 用 `npm run dev` 開啟頁面：載入時會檢查房間是否互相重疊、畫作是否超出牆面或擋到門，錯誤訊息會指出要改哪裡。
6. 材質：要用的掃描材質加進 `src/content/assets.json`（Poly Haven id，可在 `scripts/catalog/` 查），主題裡用 `scannedMaterial(id, { uvTile, ... })` 建材質。
7. 推送後 GitHub Actions 會自動下載畫作圖檔與材質並提交（`fetch-paintings.yml`、`fetch-assets.yml`）。
8. 房間幾何定案後烘焙光照：`npm run build && node scripts/export-bake.mjs`，推送 `bake/input/` 後 `bake-lighting.yml` 會在 Blender 烘焙並提交光照貼圖（見下方「烘焙光照」）。
9. 進門才讀取：在 `themes/index.ts` 設 `onDemand: true`，展室就不在開頁時建立，改在訪客走近時建立並分批預備（`scene/OnDemandGallery.tsx`、`scene/warm.ts`）。走道要負責：走近時設 `store.approachOf`；`store.galleries[id]` 變成 `ready` 之後才設 `atDoorOf` 讓展室上畫面。展室自己的燈放在 `Standing`（一直在場景裡，只調亮度），燈數一變所有材質都會重新編譯。檔案可用 `prefetch` 提早在背景下載（訪客還在大廳時）；載入有空檔時用 `lib/loads.ts` 的 `holdLoads()` 撐住，否則會在兩個檔案之間誤判讀完。範例：`delft/Gang.tsx`（走廊到門前）、`harbour/Ferry.tsx`（船在霧裡等花園讀好才換場；`scripts/walk-harbour.mjs` 會來回完整走一趟）。

### 畫作圖檔

圖檔不手動放入，由 `scripts/fetch-paintings.mjs` 從原始來源下載、產生長邊 2048 px 的展廳用圖與 4096 px 的近看用圖（`@full.jpg`，只在近看時載入），並寫入 `src/content/generated/image-manifest.json`（含來源網址與授權）。尚未下載的畫會先顯示以畫作色調繪成的暫代畫面。

### 材質

掃描材質（CC0）列在 `src/content/assets.json`，由 `scripts/fetch-assets.mjs` 在 GitHub Actions 下載到 `public/textures/<id>/`（顏色圖、法線、粗糙度、AO；表面圖存成一半解析度）。`sizeM` 是一次貼圖重複所涵蓋的實際尺寸；`scannedMaterial` 的 `uvTile` 是該網格的 UV 一個單位等於幾公尺，兩者決定貼圖重複次數。`useColorMap: false` 只取表面質感、顏色用 `color`，適合把材質染成主題色。尚未下載時會用程式產生的備用材質。

### 烘焙光照

間接光、柔和陰影與發光面（星空拱頂、天窗、燈槽）的光，由 Blender 預先算好；畫作投射燈的直射光仍即時計算。

1. `npm run build && node scripts/export-bake.mjs`：以無頭 Chrome（需要 Playwright）開啟 `?debug&nobake`，把每個烘焙群組（房間＋通往它的走道）的網格與燈光寫到 `bake/input/<id>.glb`、`<id>.lights.json`。
2. 推送後 `.github/workflows/bake-lighting.yml` 執行 `scripts/blender/bake_room.py`：展開光照貼圖 UV、用 Cycles 烘焙、去噪，輸出 `public/bake/<id>.glb`（含第二組 UV）與 `<id>.hdr`，再由 `scripts/bake-to-web.mjs` 轉成網頁可用的 `<id>.gltf.json` 與 `<id>.lightmap.png`（8 位元 sRGB，亮度範圍記在 scale），並記錄到 `src/content/generated/bake-manifest.json`。
3. 網頁載入時用 `bakeKey`（世界座標、UV、法線的雜湊）把網格對上烘焙結果。**改過幾何就要重新匯出**；對不上的網格會保持即時光照，主控台會出現 `[bake]` 警告。

網格參與烘焙的方式由 `bakeRole` 決定：不透明的標準材質是「接收者」（拿到光照貼圖）；`MeshBasicMaterial` 與 `userData.bakeEmit = { color, strength }` 的網格是「發光體」；`userData.bake = 'occluder'` 只擋光不烘焙（畫作、畫框、標籤）；`'skip'` 完全排除。主題的 `bakeGain` 可在不重新烘焙下調整烘焙光的亮度。網址加 `?nobake` 可只看即時光照。

### 神話聖殿（Blender）

建築在 Blender 裡建模並烘焙，尺寸與網頁共用同一份規格：

1. `node --experimental-strip-types scripts/temple-spec.ts` 寫出 `bake/input/temple.json`。
2. `python scripts/blender/temple.py -- 4096 40`（需要 `bpy`，四核心約 25 分鐘；試看用 `1024 24`，`TEMPLE_DRY=1` 只建模）輸出 `public/models/temple/`。
3. `python scripts/temple_stone.py` 由掃描石材與天頂壁畫（`bake/input/decor/`，由 `scripts/fetch-decor.mjs` 下載）產生石材、地板與壁畫貼圖；`scripts/temple_roses.py` 產生維納斯的玫瑰，`scripts/cut-temple.py` 剪聲音。
4. `npm run build && node scripts/shots-temple.mjs` 拍各視角截圖。

## 素材來源

- 神話聖殿的兩尊雕像（托瓦爾森《跳舞的少女》、《瑪麗亞．巴里亞京斯卡婭》，藏於哥本哈根托瓦爾森博物館）：[Geoffrey Marchal](https://sketchfab.com/geoffreymarchal) 掃描，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，取自 Keijiro Takahashi 整理的 [DanishStatues](https://github.com/keijiro/DanishStatues)，再經減面、烘成法線貼圖並重新上材質。
- 神話聖殿中殿天頂的兩幅壁畫（拉斐爾工作室《眾神會議》、《丘比特與賽姬的婚宴》，羅馬法內西納別墅）：[NateBergin 攝影](https://commons.wikimedia.org/wiki/File:01_Loggia_di_Psyche_Villa_Farnesina_Complete.jpg)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，經裁切與調色。圓頂四角的圓形壁畫（簽字廳天頂）為公有領域，來源列在 `bake/input/decor/decor-manifest.json`。
- 錄音：皆為 CC0 或公有領域，逐筆列在 `src/content/sounds.json`。
- 掃描材質：Poly Haven（CC0），列在 `src/content/assets.json`。
- 畫作圖檔：來源與授權記在 `src/content/generated/image-manifest.json`。
