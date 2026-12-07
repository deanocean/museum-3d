# 光廊美術館 · 3D 沈浸式美術館

在瀏覽器裡走進的美術館：一個圓形大廳連到多間主題陳列室，每間房的建築、光線、聲音都呼應展出的畫作。所有畫作皆為公有領域作品。

## 開發

```bash
npm install
npm run dev          # 本機開發
npm run build        # 型別檢查 + 建置到 dist/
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
6. 推送後 GitHub Actions 會自動下載畫作圖檔並提交（`.github/workflows/fetch-paintings.yml`）。

### 畫作圖檔

圖檔不手動放入，由 `scripts/fetch-paintings.mjs` 從原始來源下載、產生長邊 2048 px 的展廳用圖與 4096 px 的近看用圖（`@full.jpg`，只在近看時載入），並寫入 `src/content/generated/image-manifest.json`（含來源網址與授權）。尚未下載的畫會先顯示以畫作色調繪成的暫代畫面。
