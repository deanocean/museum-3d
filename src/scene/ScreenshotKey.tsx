import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { useMuseum } from '../state/store';

/**
 * P copies what is on screen to the clipboard as a PNG, without leaving walking mode (the
 * pointer stays locked, so the system's own screenshot is awkward). The
 * canvas is read straight after the frame is drawn, while its buffer still
 * holds the image.
 */
export function ScreenshotKey() {
  const gl = useThree((s) => s.gl);
  const want = useRef(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyP' && !e.repeat && !e.metaKey && !e.ctrlKey && useMuseum.getState().started) want.current = true;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // After the effect composer (priority 1) has drawn the frame.
  useFrame(() => {
    if (!want.current) return;
    want.current = false;
    const blob = new Promise<Blob>((resolve, reject) => gl.domElement.toBlob((b) => (b ? resolve(b) : reject(new Error('empty'))), 'image/png'));
    // To the clipboard (the page may not download files where it is hosted); a pending blob keeps the key press's
    // permission to write it.
    const write = navigator.clipboard?.write
      ? navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      : Promise.reject(new Error('no clipboard'));
    write.then(
      () => useMuseum.setState({ shotAt: Date.now(), shotOk: true }),
      () => useMuseum.setState({ shotAt: Date.now(), shotOk: false }),
    );
  }, 2);
  return null;
}
