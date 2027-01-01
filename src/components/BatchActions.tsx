import { useEffect, useRef, useState } from 'react';
import { zipSync } from 'fflate';
import { Download } from 'lucide-react';
import type { BatchItem } from '../lib/batch.ts';
import { DOWNLOAD_SIZE, canvasToPng, renderCode, renderSvg } from '../lib/render.ts';
import { saveFile, savesByShareMenu } from '../lib/saveFile.ts';
import { scanCode } from '../lib/scan.ts';
import type { CodeStyle } from '../lib/style.ts';
import { PRINT_SIZE, type PerPage, type PrintJob } from './PrintSheet.tsx';
import { TEXT_BUTTON } from './SuggestionNotice.tsx';

interface BatchActionsProps {
  items: BatchItem[];
  style: CodeStyle;
  onPrint: (job: PrintJob) => Promise<void>;
  onError: (message: string | null) => void;
  /** The user has to tap once more to save this file. */
  onFileReady: (file: File | null) => void;
}

/** Names the codes that could not be read, or says that all are fine. */
function describeScan(failed: number[], total: number): string {
  if (!failed.length) return `已試掃全部 ${total} 個，都可以讀取。`;
  if (failed.length === total) return '試掃時全部讀不出來，使用前請先用手機確認。';
  const shown = failed.slice(0, 5).join('、') + (failed.length > 5 ? ` 等 ${failed.length}` : '');
  return `第 ${shown} 個試掃時讀不出來，使用前請先用手機確認。`;
}

/** Lets the browser update the page. Unlike setTimeout, not slowed down in background tabs. */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

export default function BatchActions({ items, style, onPrint, onError, onFileReady }: BatchActionsProps) {
  const [progress, setProgress] = useState<number | null>(null);
  // The numbers of the codes that could not be read, once all have been checked.
  const [failedScans, setFailedScans] = useState<number[] | null>(null);
  const currentJob = useRef(0);
  const isBusy = progress !== null;

  // Editing anything stops the work, because its result would be out of date.
  useEffect(() => {
    setProgress(null);
    setFailedScans(null);
    return () => {
      currentJob.current++;
    };
  }, [items, style]);

  const run = async <T,>(
    size: number,
    convert: (canvas: HTMLCanvasElement, content: string, style: CodeStyle) => T | Promise<T>,
    finish: (results: T[]) => void | Promise<void>,
    errorMessage: string,
  ) => {
    if (isBusy) return;
    const job = ++currentJob.current;
    onError(null);
    onFileReady(null);
    setFailedScans(null);
    try {
      const results: T[] = [];
      const failed: number[] = [];
      let allChecked = true;
      for (const { caption, content } of items) {
        setProgress(results.length);
        await nextTask();
        const itemStyle = { ...style, caption: caption || style.caption };
        const canvas = await renderCode(content, itemStyle, size);
        results.push(await convert(canvas, content, itemStyle));
        const scan = await scanCode(canvas, content, style.logo?.source);
        if (job !== currentJob.current) return;
        if (scan === null) allChecked = false;
        else if (scan !== 'readable') failed.push(results.length);
      }
      if (allChecked) setFailedScans(failed);
      await finish(results);
    } catch {
      if (job === currentJob.current) onError(errorMessage);
    } finally {
      if (job === currentJob.current) setProgress(null);
    }
  };

  const downloadZip = (extension: 'png' | 'svg') =>
    run(
      DOWNLOAD_SIZE,
      (canvas, content, itemStyle) =>
        extension === 'png' ? canvasToPng(canvas) : renderSvg(content, itemStyle),
      async (blobs) => {
        const files: Record<string, Uint8Array> = {};
        for (const [i, blob] of blobs.entries()) {
          files[`${items[i].fileName}.${extension}`] = new Uint8Array(await blob.arrayBuffer());
        }
        // Without compression, which would block the page for seconds. It would not save much, since
        // most of the data are pictures that are compressed already.
        const zip = zipSync(files, { level: 0 });
        const name = `qrcode-批次-${items.length}個.zip`;
        onFileReady(await saveFile(new Blob([zip], { type: 'application/zip' }), name));
      },
      '檔案產生失敗，請減少數量後再試一次。',
    );

  const print = (perPage: PerPage) =>
    run(
      PRINT_SIZE[perPage],
      (canvas) => canvas.toDataURL(),
      (imageUrls) => onPrint({ imageUrls, perPage }),
      '無法列印，請先下載全部，再列印圖片。',
    );

  const printButton = (perPage: PerPage, text: string) => (
    <button
      type="button"
      onClick={() => print(perPage)}
      aria-disabled={isBusy}
      aria-label={`列印全部，${text}`}
      className={TEXT_BUTTON}
    >
      {text}
    </button>
  );
  const dot = (
    <span className="mx-2" aria-hidden="true">
      ·
    </span>
  );

  return (
    <div className="w-full space-y-3">
      <button
        type="button"
        onClick={() => downloadZip('png')}
        // Not "disabled", which would drop the keyboard focus.
        aria-disabled={isBusy}
        className="w-full flex items-center justify-center space-x-2 bg-[#1a1a1a] hover:bg-[#333333] aria-disabled:bg-[#6b6b6b] aria-disabled:cursor-default text-white py-3.5 rounded-[16px] transition-colors font-medium text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#1a1a1a]"
      >
        <Download className="w-4 h-4" aria-hidden="true" />
        <span className="tabular-nums">
          {isBusy ? `產生中… ${progress + 1}／${items.length}` : `${savesByShareMenu ? '儲存' : '下載'}全部（${items.length} 個，ZIP）`}
        </span>
      </button>
      <div aria-live="polite" className="empty:mb-0">
        {failedScans && (
          <p className={`text-sm text-center ${failedScans.length ? 'text-red-600' : 'text-green-800'}`}>
            {describeScan(failedScans, items.length)}
          </p>
        )}
      </div>
      <div className="space-y-2 pointer-coarse:space-y-0">
        <p className="text-[#6b6b6b] text-sm text-center">
          直接列印 A4：
          {printButton(1, '每頁一個')}
          {dot}
          {printButton(4, '一頁四個')}
        </p>
        <p className="text-[#6b6b6b] text-sm text-center">
          小標籤：
          {printButton(12, '一頁 12 個')}
          {dot}
          {printButton(24, '一頁 24 個')}
        </p>
        <p className="text-[#6b6b6b] text-sm text-center">
          要印海報或招牌？{' '}
          <button type="button" onClick={() => downloadZip('svg')} aria-disabled={isBusy} className={TEXT_BUTTON}>
            下載全部 SVG
          </button>
        </p>
      </div>
    </div>
  );
}
