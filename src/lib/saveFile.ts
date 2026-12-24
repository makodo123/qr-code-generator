export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Some browsers start the download asynchronously; keep the URL alive for a while.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
