import { getPainting } from '../content/paintings';
import { infoCardInset } from '../player/focusPose';
import { imageEntry } from '../scene/paintingTexture';
import { useMuseum } from '../state/store';
import { useViewport } from './useViewport';

const LICENCE_TEXT = {
  CC0: '公有領域（CC0，博物館開放資料）',
  'PD-Art': '公有領域（PD-Art 忠實翻拍）',
} as const;

/** Dims the room around a work in close view, leaving the painting (in the part of the screen the card leaves free) bright. */
export function FocusDim() {
  const card = infoCardInset(useViewport());
  return <div className="focus-dim" style={{ right: card.right, bottom: card.bottom }} />;
}

/**
 * Card shown while a painting is viewed up close: a column on the right, or a
 * sheet along the bottom on a phone held upright (see infoCardInset).
 */
export function InfoCard({ paintingId }: { paintingId: string }) {
  const p = getPainting(paintingId);
  const unfocus = useMuseum((s) => s.unfocus);
  const touch = useMuseum((s) => s.lookMode === 'touch');
  const card = infoCardInset(useViewport());
  const sheet = card.bottom > 0;
  const image = imageEntry(p.id);
  const sourceName = p.source.kind === 'met' ? '大都會藝術博物館開放資料' : 'Wikimedia Commons';
  return (
    <aside
      className={`info-card ${sheet ? 'sheet' : ''} ${card.right < 400 && !sheet ? 'compact' : ''}`}
      style={sheet ? { height: card.bottom } : { width: card.right }}
      aria-label={`${p.title.zh} 作品介紹`}>
      <div className="info-scroll">
        <h2>{p.title.zh}</h2>
        <p className="en">{p.title.en}</p>
        <p className="artist">
          {p.artist.zh}
          <span>{p.artist.en}</span>
        </p>
        <dl className="facts">
          <div>
            <dt>年代</dt>
            <dd>{p.year}</dd>
          </div>
          <div>
            <dt>媒材</dt>
            <dd>{p.medium}</dd>
          </div>
          <div>
            <dt>尺寸</dt>
            <dd>
              {p.sizeCm.h} × {p.sizeCm.w} 公分
            </dd>
          </div>
          <div>
            <dt>典藏</dt>
            <dd>
              {p.collection.url ? (
                <a href={p.collection.url} target="_blank" rel="noreferrer">
                  {p.collection.zh}
                </a>
              ) : (
                p.collection.zh
              )}
            </dd>
          </div>
        </dl>
        <p className="description">{p.description}</p>
        <p className="licence">
          {LICENCE_TEXT[p.license]}・圖像來源：
          {image?.sourceUrl ? (
            <a href={image.sourceUrl} target="_blank" rel="noreferrer">
              {sourceName}
            </a>
          ) : (
            sourceName
          )}
        </p>
      </div>
      <footer>
        <span>{touch ? '雙指縮放・拖曳移動' : '滾輪放大・拖曳移動'}</span>
        <button
          onClick={() => {
            unfocus();
            // A click is a user gesture: take the pointer lock back so the walk continues.
            window.dispatchEvent(new Event('museum:request-look'));
          }}
        >
          {touch ? '返回' : '返回（E）'}
        </button>
      </footer>
    </aside>
  );
}
