/** Saves `text` as a file in the browser (no server involved). */
export function downloadText(filename: string, text: string, mime = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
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
