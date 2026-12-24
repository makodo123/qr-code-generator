import { isInstalled, isIos } from './device.ts';

/**
 * Installed on an iPhone, downloads do nothing or leave the app stuck on a page without a way
 * back (WebKit bugs 275288 and 290847). The share menu can save files instead.
 */
export const savesByShareMenu = isIos && isInstalled && typeof navigator.share === 'function';

function download(blob: Blob, name: string) {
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

/** Opens the share menu. Throws an error if that is not possible. */
export async function shareFile(file: File): Promise<void> {
  try {
    await navigator.share({ files: [file] });
  } catch (e) {
    // Closing the share menu is not an error, and neither is a second tap while it is still
    // opening (InvalidStateError).
    if (e instanceof DOMException && ['AbortError', 'InvalidStateError'].includes(e.name)) return;
    throw e;
  }
}

/**
 * Returns the file if the user has to tap once more: the share menu only opens right after a tap,
 * and preparing the file can take longer than that.
 */
export async function saveFile(blob: Blob, name: string): Promise<File | null> {
  if (!savesByShareMenu) {
    download(blob, name);
    return null;
  }
  const file = new File([blob], name, { type: blob.type });
  try {
    await shareFile(file);
    return null;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'NotAllowedError') return file;
    throw e;
  }
}
