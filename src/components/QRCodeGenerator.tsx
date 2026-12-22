import { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { Download, QrCode, Link as LinkIcon, Share2, Info } from 'lucide-react';

// Rendered at 3x the on-screen size so it stays sharp on high-DPI screens.
const PREVIEW_SIZE = 600;
// Large enough for dense codes to stay scannable and for printing.
const DOWNLOAD_SIZE = 1024;
const FILE_NAME = 'qrcode.png';
// Byte-mode capacity of the largest QR code (version 40) at error correction level M.
const MAX_BYTES = 2331;
// Digits are packed tighter than bytes, so this is the most characters any content can have.
// Longer input is rejected without encoding it, which would freeze the page for seconds.
const MAX_CHARS = 5596;
// From this version on (about 600+ bytes), simulated phone-camera scans of the on-screen
// preview start to fail, so warn the user before they rely on it.
const DENSE_VERSION = 20;

const QR_OPTIONS = {
  errorCorrectionLevel: 'M',
  margin: 2,
  color: {
    dark: '#1a1a1a',
    light: '#ffffff',
  },
} as const;

// Whitespace plus invisible characters (zero-width space, text-direction marks, ...) that come
// along when copying from web pages, chats or contact lists.
const INVISIBLE = /[\s\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/;

function trimInvisible(value: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && INVISIBLE.test(value[start])) start++;
  while (end > start && INVISIBLE.test(value[end - 1])) end--;
  return value.slice(start, end);
}

const byteLength = (value: string) => new TextEncoder().encode(value).length;
const formatNumber = (value: number) => value.toLocaleString('zh-TW');

// In-app browsers (LINE, Facebook, ...) often ignore download links.
const IN_APP_BROWSERS: [RegExp, string][] = [
  [/\bLine\//, 'LINE'],
  [/FBAN|FBAV|FB_IAB/, 'Facebook'],
  [/Instagram/, 'Instagram'],
  [/MicroMessenger/, '微信'],
];

function detectInAppBrowser(): string | null {
  const ua = navigator.userAgent;
  return IN_APP_BROWSERS.find(([pattern]) => pattern.test(ua))?.[1] ?? null;
}

// LINE opens a page in the phone's default browser when this parameter is set.
function externalBrowserUrl(): string {
  const url = new URL(window.location.href);
  url.searchParams.set('openExternalBrowser', '1');
  return url.toString();
}

function canShareFiles(): boolean {
  try {
    const probe = new File([''], FILE_NAME, { type: 'image/png' });
    return typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [probe] });
  } catch {
    return false;
  }
}

// Browsers with fingerprinting protection (e.g. Tor Browser) return random or blank pixels when
// a page reads a canvas, which would silently produce an unscannable image. Draw a black and a
// white half and check that they come back; slight noise is harmless.
let canvasVerified = false;

function canReadCanvas(): boolean {
  if (canvasVerified) return true;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 16, 8);
    const { data } = ctx.getImageData(0, 0, 16, 16);
    // The first half of the data is the black part. Every 4th value is alpha.
    canvasVerified = data.every((v, i) => i % 4 === 3 || v > 127 === i >= data.length / 2);
    return canvasVerified;
  } catch {
    return false;
  }
}

async function renderPng(content: string): Promise<Blob> {
  const canvas = document.createElement('canvas');
  await QRCode.toCanvas(canvas, content, { ...QR_OPTIONS, width: DOWNLOAD_SIZE });
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('toBlob failed'))), 'image/png'),
  );
}

export default function QRCodeGenerator() {
  const [text, setText] = useState('');
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [error, setError] = useState('');
  // A failed download/share. Tied to the content it happened for, so it disappears on edit.
  const [actionError, setActionError] = useState<{ content: string; message: string } | null>(null);
  const [isDense, setIsDense] = useState(false);
  const [inAppBrowser] = useState(detectInAppBrowser);
  const [shareSupported] = useState(canShareFiles);
  const [png, setPng] = useState<{ content: string; blob: Blob } | null>(null);

  // Leading/trailing blanks are almost always accidental (e.g. from copy & paste)
  // and stop scanners from recognising a URL.
  const content = trimInvisible(text);

  useEffect(() => {
    if (!content) {
      setQrImageUrl('');
      setIsDense(false);
      setError('');
      return;
    }

    let version: number;
    try {
      if (content.length > MAX_CHARS) throw new Error('content too long');
      version = QRCode.create(content, QR_OPTIONS).version;
    } catch {
      const bytes = byteLength(content);
      setQrImageUrl('');
      setIsDense(false);
      setError(
        bytes > MAX_BYTES
          ? `內容太長，無法產生 QR Code（目前 ${formatNumber(bytes)} 位元組，上限 ${formatNumber(MAX_BYTES)} 位元組）。英數字每字佔 1 位元組，中文字每字佔 3 位元組，最多約 ${formatNumber(Math.floor(MAX_BYTES / 3))} 個中文字。`
          : '這段內容無法轉成 QR Code。',
      );
      return;
    }

    if (!canReadCanvas()) {
      setQrImageUrl('');
      setIsDense(false);
      setError(
        '瀏覽器的隱私保護功能會讓產生的圖片變成雜訊，無法掃描。請允許本網站使用 canvas 圖片資料後重新整理頁面，或改用其他瀏覽器。',
      );
      return;
    }

    // Ignore results that arrive after the input has changed again.
    let cancelled = false;
    QRCode.toDataURL(content, { ...QR_OPTIONS, width: PREVIEW_SIZE })
      .then((url) => {
        if (cancelled) return;
        setQrImageUrl(url);
        setIsDense(version >= DENSE_VERSION);
        setError('');
      })
      .catch(() => {
        if (cancelled) return;
        setQrImageUrl('');
        setIsDense(false);
        setError('QR Code 產生失敗，請重新整理頁面後再試一次。');
      });
    return () => {
      cancelled = true;
    };
  }, [content]);

  // Render the PNG ahead of time: Safari only allows navigator.share() right after a tap,
  // so there must be no waiting between the tap and the share/download.
  useEffect(() => {
    if (!qrImageUrl) {
      setPng(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      renderPng(content)
        .then((blob) => {
          if (!cancelled) setPng({ content, blob });
        })
        .catch(() => {
          // Rendered again on demand when the user taps a button.
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [qrImageUrl, content]);

  const readyPng = png?.content === content ? png.blob : null;

  const handleDownload = async () => {
    if (!content || !qrImageUrl) return;
    setActionError(null);
    try {
      const url = URL.createObjectURL(readyPng ?? (await renderPng(content)));
      const a = document.createElement('a');
      a.href = url;
      a.download = FILE_NAME;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      // Some browsers start the download asynchronously; keep the URL alive for a while.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setActionError({ content, message: '圖片檔產生失敗，請再試一次。' });
    }
  };

  const handleShare = async () => {
    if (!content || !qrImageUrl) return;
    setActionError(null);
    try {
      const blob = readyPng ?? (await renderPng(content));
      const file = new File([blob], FILE_NAME, { type: 'image/png' });
      await navigator.share({ files: [file] });
    } catch (e) {
      // Closing the share sheet is not an error, and neither is a second tap while it is
      // still opening (InvalidStateError).
      if (e instanceof DOMException && ['AbortError', 'InvalidStateError'].includes(e.name)) return;
      setActionError({
        content,
        message: '無法開啟分享選單，請改用「下載 QR Code」，或長按圖片儲存。',
      });
    }
  };

  return (
    <main className="min-h-screen bg-[#f5f5f5] flex items-center justify-center p-4 font-sans text-[#1a1a1a]">
      <div className="bg-white rounded-[24px] shadow-[0_2px_8px_rgba(0,0,0,0.04)] w-full max-w-md p-8 pt-10">
        <div className="flex flex-col items-center mb-8">
          <div className="bg-[#f5f5f5] p-3 rounded-full mb-4">
            <QrCode className="w-8 h-8 text-[#1a1a1a]" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">QR Code 產生器</h1>
          <p className="text-[#6b6b6b] text-sm mt-2 text-center">
            輸入網址或文字，立即產生 QR Code。
          </p>
        </div>

        <div className="space-y-6">
          <div>
            <label htmlFor="qr-input" className="sr-only">
              網址或文字
            </label>
            <div className="relative">
              <div className="absolute top-3.5 left-0 pl-4 flex items-center pointer-events-none">
                <LinkIcon className="h-5 w-5 text-[#9e9e9e]" aria-hidden="true" />
              </div>
              {/* iOS Safari zooms the page when focusing a field with text under 16px. */}
              <textarea
                id="qr-input"
                rows={3}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="輸入網址或文字，例如 https://example.com"
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                aria-describedby="qr-status"
                aria-invalid={!!error}
                className="block w-full resize-y pl-11 pr-4 py-3.5 border border-[#8c8c8c] rounded-[16px] text-base pointer-fine:text-sm leading-5 focus:outline-hidden focus:ring-2 focus:ring-[#1a1a1a] focus:border-transparent transition-all placeholder:text-[#737373]"
              />
            </div>
            <div id="qr-status" role="status" aria-live="polite">
              {error && <p className="mt-3 text-red-600 text-sm text-center">{error}</p>}
              {isDense && (
                <p className="mt-3 text-amber-700 text-sm text-center">
                  內容較長，QR Code 會很密集、比較難掃描。建議縮短內容（例如改用短網址），列印時也請印大一點。
                </p>
              )}
            </div>
          </div>

          {qrImageUrl ? (
            <div className="flex flex-col items-center space-y-6">
              <div className="p-2 border border-[#e5e5e5] rounded-[16px] bg-white">
                <img src={qrImageUrl} alt="產生的 QR Code" className="w-[200px] h-[200px] rounded-[8px]" />
              </div>

              {inAppBrowser && (
                <div className="w-full flex gap-2 rounded-[12px] bg-[#f5f5f5] p-3 text-sm text-[#333333]">
                  <Info className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <p>
                    在 {inAppBrowser} 的內建瀏覽器中，下載按鈕可能沒有反應。請
                    <strong className="font-semibold">長按上方的 QR Code 圖片</strong>
                    來儲存，或改用 Safari、Chrome 開啟本頁。
                    {inAppBrowser === 'LINE' && (
                      <>
                        {' '}
                        <a href={externalBrowserUrl()} className="underline font-medium">
                          用預設瀏覽器開啟
                        </a>
                        （需重新輸入內容）
                      </>
                    )}
                  </p>
                </div>
              )}

              <div className="w-full space-y-3">
                <button
                  type="button"
                  onClick={handleDownload}
                  aria-label="下載 QR Code（PNG 圖檔）"
                  className="w-full flex items-center justify-center space-x-2 bg-[#1a1a1a] hover:bg-[#333333] text-white py-3.5 rounded-[16px] transition-colors font-medium text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#1a1a1a]"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>下載 QR Code</span>
                </button>
                {shareSupported && (
                  <button
                    type="button"
                    onClick={handleShare}
                    className="w-full flex items-center justify-center space-x-2 border border-[#e5e5e5] bg-white hover:bg-[#f5f5f5] text-[#1a1a1a] py-3.5 rounded-[16px] transition-colors font-medium text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#1a1a1a]"
                  >
                    <Share2 className="w-4 h-4" aria-hidden="true" />
                    <span>分享或儲存圖片</span>
                  </button>
                )}
                {actionError?.content === content && (
                  <p role="alert" className="text-red-600 text-sm text-center">
                    {actionError.message}
                  </p>
                )}
              </div>
            </div>
          ) : (
            !error && (
              <div className="flex flex-col items-center justify-center space-y-4 py-8 border-2 border-dashed border-[#e5e5e5] rounded-[16px] bg-[#fafafa]">
                <div className="text-[#9e9e9e]">
                  <QrCode className="w-12 h-12 opacity-20" aria-hidden="true" />
                </div>
                <p className="text-[#6b6b6b] text-sm font-medium">QR Code 會顯示在這裡</p>
              </div>
            )
          )}

          <p className="text-[#6b6b6b] text-xs text-center">
            QR Code 在你的瀏覽器中產生，內容不會上傳。
          </p>
        </div>
      </div>
    </main>
  );
}
