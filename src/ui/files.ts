/** Saves `text` as a file in the browser (no server involved). */
export function downloadText(filename: string, text: string, mime = 'application/json'): void {
  save(filename, new Blob([text], { type: `${mime};charset=utf-8` }));
}

/** Saves bytes (a spreadsheet, a PDF) as a file in the browser. */
export function downloadBytes(filename: string, bytes: Uint8Array, mime: string): void {
  save(filename, new Blob([bytes.slice()], { type: mime }));
}

/** Saves a `Blob` (an image) as a file in the browser. */
export function downloadBlob(filename: string, blob: Blob): void {
  save(filename, blob);
}

function save(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** `2026-12-13` from an ISO timestamp, for file names. */
export const dayStamp = (iso: string): string => iso.slice(0, 10);
