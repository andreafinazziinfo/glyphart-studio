/** Browser download helpers (object URL + temporary anchor). */

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerDownload(content: string, filename: string, mime: string): void {
  triggerBlobDownload(new Blob([content], { type: mime }), filename);
}
