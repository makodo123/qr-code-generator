import { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { Download, QrCode, Link as LinkIcon } from 'lucide-react';

// Rendered at 3x the on-screen size so it stays sharp on high-DPI screens.
const PREVIEW_SIZE = 600;
// Large enough for dense codes to stay scannable and for printing.
const DOWNLOAD_SIZE = 1024;
// Byte-mode capacity of the largest QR code (version 40) at error correction level M.
const MAX_BYTES = 2331;
// From this version on, modules get small enough that scanning becomes unreliable.
const DENSE_VERSION = 15;

const QR_OPTIONS = {
  errorCorrectionLevel: 'M',
  margin: 2,
  color: {
    dark: '#1a1a1a',
    light: '#ffffff',
  },
} as const;

const byteLength = (value: string) => new TextEncoder().encode(value).length;

export default function QRCodeGenerator() {
  const [text, setText] = useState('');
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [error, setError] = useState('');
  const [isDense, setIsDense] = useState(false);

  // Leading/trailing whitespace is almost always accidental (e.g. from copy & paste)
  // and stops scanners from recognising a URL.
  const content = text.trim();

  useEffect(() => {
    if (!content) {
      setQrImageUrl('');
      setIsDense(false);
      setError('');
      return;
    }

    let version: number;
    try {
      version = QRCode.create(content, QR_OPTIONS).version;
    } catch {
      const bytes = byteLength(content);
      setQrImageUrl('');
      setIsDense(false);
      setError(
        bytes > MAX_BYTES
          ? `Content is too long for a QR code (${bytes.toLocaleString('en-US')} of max ${MAX_BYTES.toLocaleString('en-US')} bytes). Each Chinese character uses 3 bytes.`
          : 'This content cannot be turned into a QR code.',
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
        setError('Failed to generate the QR code.');
      });
    return () => {
      cancelled = true;
    };
  }, [content]);

  const handleDownload = async () => {
    if (!content || !qrImageUrl) return;
    try {
      const url = await QRCode.toDataURL(content, { ...QR_OPTIONS, width: DOWNLOAD_SIZE });
      const a = document.createElement('a');
      a.href = url;
      a.download = 'qrcode.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      setError('Failed to create the PNG file.');
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f5f5] flex items-center justify-center p-4 font-sans text-[#1a1a1a]">
      <div className="bg-white rounded-[24px] shadow-[0_2px_8px_rgba(0,0,0,0.04)] w-full max-w-md p-8 pt-10">
        <div className="flex flex-col items-center mb-8">
          <div className="bg-[#f5f5f5] p-3 rounded-full mb-4">
            <QrCode className="w-8 h-8 text-[#1a1a1a]" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">QR Code Generator</h1>
          <p className="text-[#6b6b6b] text-sm mt-2 text-center">
            Enter a URL or text to instantly generate a QR code.
          </p>
        </div>

        <div className="space-y-6">
          <div>
            <label htmlFor="qr-input" className="sr-only">
              URL or text
            </label>
            <div className="relative">
              <div className="absolute top-3.5 left-0 pl-4 flex items-center pointer-events-none">
                <LinkIcon className="h-5 w-5 text-[#9e9e9e]" aria-hidden="true" />
              </div>
              <textarea
                id="qr-input"
                rows={3}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="https://example.com"
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                aria-describedby="qr-status"
                className="block w-full resize-y pl-11 pr-4 py-3.5 border border-[#e5e5e5] rounded-[16px] text-sm leading-5 focus:outline-none focus:ring-2 focus:ring-[#1a1a1a] focus:border-transparent transition-all placeholder:text-[#737373]"
              />
            </div>
            <div id="qr-status" role="status" aria-live="polite">
              {error && <p className="mt-3 text-red-600 text-sm text-center">{error}</p>}
              {isDense && (
                <p className="mt-3 text-amber-700 text-sm text-center">
                  Long content makes a dense code that is harder to scan. Shorten it if you can,
                  and print it large.
                </p>
              )}
            </div>
          </div>

          {qrImageUrl ? (
            <div className="flex flex-col items-center space-y-6">
              <div className="p-2 border border-[#e5e5e5] rounded-[16px] bg-white">
                <img src={qrImageUrl} alt="Generated QR code" className="w-[200px] h-[200px] rounded-[8px]" />
              </div>
              <button
                type="button"
                onClick={handleDownload}
                aria-label="Download QR code as PNG"
                className="w-full flex items-center justify-center space-x-2 bg-[#1a1a1a] hover:bg-[#333333] text-white py-3.5 rounded-[16px] transition-colors font-medium text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#1a1a1a]"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Download QR Code</span>
              </button>
            </div>
          ) : (
            !error && (
              <div className="flex flex-col items-center justify-center space-y-4 py-8 border-2 border-dashed border-[#e5e5e5] rounded-[16px] bg-[#fafafa]">
                <div className="text-[#9e9e9e]">
                  <QrCode className="w-12 h-12 opacity-20" aria-hidden="true" />
                </div>
                <p className="text-[#6b6b6b] text-sm font-medium">Your QR code will appear here</p>
              </div>
            )
          )}

          <p className="text-[#6b6b6b] text-xs text-center">
            Generated in your browser — what you type is never uploaded.
          </p>
        </div>
      </div>
    </div>
  );
}
