import { useEffect, useRef, useState } from 'react';
import { readImageFile } from './scan.ts';

const firstImage = (data: DataTransfer | null) =>
  Array.from(data?.files ?? []).find((file) => file.type.startsWith('image/'));

/**
 * Reads the codes in an image that is chosen, pasted or dropped onto the page. `found` holds the
 * contents, or the message that explains what went wrong.
 */
export function useCodeReader(isEnabled: boolean) {
  const [isReading, setIsReading] = useState(false);
  const [found, setFound] = useState<{ contents: string[] } | { error: string } | null>(null);
  // Ignore the result if another image was chosen in the meantime.
  const latest = useRef(0);

  const readFile = async (file: File) => {
    const current = ++latest.current;
    setIsReading(true);
    setFound(null);
    let result;
    try {
      result = { contents: await readImageFile(file) };
    } catch (e) {
      result = { error: (e as Error).message };
    }
    if (current !== latest.current) return;
    setIsReading(false);
    setFound(result);
  };

  const reset = () => {
    latest.current++;
    setIsReading(false);
    setFound(null);
  };

  useEffect(() => {
    if (!isEnabled) return;
    const onPaste = (e: ClipboardEvent) => {
      const file = firstImage(e.clipboardData);
      // Spreadsheets and Word add a picture of the text that is being copied.
      if (!file || e.clipboardData!.types.includes('text/plain')) return;
      e.preventDefault();
      readFile(file);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [isEnabled]);

  // Always, because without this the browser leaves the page to show a dropped file, and everything
  // that was entered is gone.
  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      if (!isEnabled) {
        setFound({ error: '這裡不能拖進檔案。請在 Excel 選取儲存格並複製，再貼到輸入框。' });
        return;
      }
      const file = firstImage(e.dataTransfer) ?? e.dataTransfer.files[0];
      if (file) readFile(file);
    };
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('drop', onDrop);
    };
  }, [isEnabled]);

  return { isReading, found, readFile, reset };
}
