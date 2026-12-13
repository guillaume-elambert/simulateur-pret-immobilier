import { useEffect, useState } from 'react';
import { qrMatrix, qrPath } from '../exports/qr';

/** Quiet zone around the code, in modules (the QR standard asks for 4). */
const QUIET = 4;

/** A QR code drawn as an SVG path, black on white in every theme (scanners need the contrast). */
export function QrCode({ text, label }: { text: string; label: string }) {
  const [matrix, setMatrix] = useState<boolean[][] | null>(null);
  useEffect(() => {
    let live = true;
    setMatrix(null);
    void qrMatrix(text).then((m) => live && setMatrix(m));
    return () => {
      live = false;
    };
  }, [text]);
  if (!matrix) return null;
  const size = matrix.length + 2 * QUIET;
  return (
    <svg
      viewBox={`${-QUIET} ${-QUIET} ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect x={-QUIET} y={-QUIET} width={size} height={size} fill="#fff" />
      <path d={qrPath(matrix)} fill="#000" />
    </svg>
  );
}
