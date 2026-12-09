import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { useMuseum } from '../state/store';

/**
 * P saves what is on screen as a PNG, without leaving walking mode (the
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
    gl.domElement.toBlob((blob) => {
      if (!blob) return;
      const d = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `museum-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      useMuseum.setState({ shotAt: Date.now() });
    }, 'image/png');
  }, 2);
  return null;
}
