import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { Check, Copy, Download, ImageUp, QrCode, Link as LinkIcon, Share2, Info } from 'lucide-react';
import { suggestAddress } from '../lib/address.ts';
import { checkBatch } from '../lib/batch.ts';
import { checkContact } from '../lib/contact.ts';
import { useIsWide } from '../lib/device.ts';
import { checkContactBatch, hasContactHeadings } from '../lib/contactBatch.ts';
import { contactFileName, textFileName, wifiFileName } from '../lib/fileName.ts';
import { EMPTY_CONTACT, EMPTY_NETWORK, parseCode } from '../lib/parseCode.ts';
import { checkContent, detectInAppBrowser, hasHiddenCharacters, trimInvisible } from '../lib/qr.ts';
import { DOWNLOAD_SIZE, canReadCanvas, canvasToPng, renderCode, renderPng, renderSvg } from '../lib/render.ts';
import { saveFile, savesByShareMenu, shareFile } from '../lib/saveFile.ts';
import { scanCode, type ScanResult } from '../lib/scan.ts';
import { colorWarning, type CodeStyle } from '../lib/style.ts';
import { findTracking } from '../lib/tracking.ts';
import { useCodeReader } from '../lib/useCodeReader.ts';
import { useStoredStyle } from '../lib/useStoredStyle.ts';
import { checkWifi } from '../lib/wifi.ts';
import BatchActions from './BatchActions.tsx';
import BatchFields, { type BatchKind } from './BatchFields.tsx';
import ClearableField from './ClearableField.tsx';
import ContactFields from './ContactFields.tsx';
import InstallHint from './InstallHint.tsx';
import PrintSheet, { PRINT_SIZE, type PerPage, type PrintJob } from './PrintSheet.tsx';
import ReadNotice from './ReadNotice.tsx';
import SuggestionNotice, { TEXT_BUTTON } from './SuggestionNotice.tsx';
import StyleFields from './StyleFields.tsx';
import WifiFields from './WifiFields.tsx';

// Rendered at 3x the on-screen size so it stays sharp on high-DPI screens.
const PREVIEW_SIZE = 600;

const MODES = [
  { value: 'text', label: '網址或文字', captionExample: '例如 掃我看菜單' },
  { value: 'wifi', label: 'Wi-Fi', captionExample: '例如 免費 Wi-Fi' },
  { value: 'contact', label: '電子名片', captionExample: '例如 掃描加入聯絡人' },
  { value: 'batch', label: '批次', captionExample: '用於沒有填文字的行' },
] as const;
type Mode = (typeof MODES)[number]['value'];

const SECONDARY_BUTTON =
  'flex-1 flex items-center justify-center space-x-2 border border-[#e5e5e5] bg-white hover:bg-[#f5f5f5] text-[#1a1a1a] py-3.5 px-3 rounded-[16px] transition-colors font-medium text-sm whitespace-nowrap focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#1a1a1a]';

// LINE opens a page in the phone's default browser when this parameter is set.
function externalBrowserUrl(): string {
  const url = new URL(window.location.href);
  url.searchParams.set('openExternalBrowser', '1');
  return url.toString();
}

function canShareFiles(): boolean {
  try {
    const probe = new File([''], 'qrcode.png', { type: 'image/png' });
    return typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [probe] });
  } catch {
    return false;
  }
}

// Not on phones: they copy through the share menu, and few of their apps accept a pasted image.
function canCopyImages(): boolean {
  return (
    typeof ClipboardItem !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function' &&
    !window.matchMedia('(pointer: coarse)').matches
  );
}

const shorten = (address: string) => (address.length > 60 ? `${address.slice(0, 60)}…` : address);

export default function QRCodeGenerator() {
  const [mode, setMode] = useState<Mode>('text');
  const [text, setText] = useState('');
  // The text before a suggested change was made, until it is edited again.
  const [lastTextChange, setTextChange] = useState<{ before: string; message: string } | null>(null);
  const [network, setNetwork] = useState(EMPTY_NETWORK);
  const [contact, setContact] = useState(EMPTY_CONTACT);
  const [batchText, setBatchText] = useState('');
  const [batchKind, setBatchKind] = useState<BatchKind>('text');
  // Whether the names of a list of people go below their codes.
  const [batchHasNames, setBatchHasNames] = useState(true);
  const [signHasPassword, setSignHasPassword] = useState(true);
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [error, setError] = useState('');
  // A failed download/copy/share. Tied to the content it happened for, because it can still arrive
  // after the user has started typing something else.
  const [actionError, setActionError] = useState<{ content: string; message: string } | null>(null);
  const [isDense, setIsDense] = useState(false);
  const [inAppBrowser] = useState(() => detectInAppBrowser(navigator.userAgent));
  const [shareSupported] = useState(canShareFiles);
  const [copySupported] = useState(canCopyImages);
  const [copied, setCopied] = useState(false);
  const { style: baseStyle, setStyle, remember, setRemember, rememberFailed } = useStoredStyle();
  const isWide = useIsWide();
  const [styleIsOpen, setStyleIsOpen] = useState(false);
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);
  // Took too long to prepare, so the user has to tap once more to save it.
  const [readyFile, setReadyFile] = useState<File | null>(null);
  const [png, setPng] = useState<{ content: string; style: CodeStyle; blob: Blob } | null>(null);
  const [scan, setScan] = useState<{ content: string; style: CodeStyle; result: ScanResult } | null>(null);
  const reader = useCodeReader(mode !== 'batch');
  // The fields as they were before a code was read into them, until something is edited again.
  const [beforeReading, setBeforeReading] = useState<{ canUndo: boolean; restore: () => void } | null>(null);

  // What the fields of the chosen type add up to: content, or what is missing or wrong.
  const batch = useMemo(
    () => {
      if (mode !== 'batch') return null;
      return batchKind === 'contact'
        ? checkContactBatch(batchText, baseStyle, batchHasNames)
        : checkBatch(batchText, baseStyle);
    },
    // Of the style, only the logo changes how much fits into a code.
    [mode, batchKind, batchText, batchHasNames, baseStyle.logo],
  );
  const list = batch && 'items' in batch ? batch : null;
  const batchItems = list?.items ?? null;
  const wifi = mode === 'wifi' ? checkWifi(network) : null;
  const card = mode === 'contact' ? checkContact(contact) : null;
  // Leading/trailing blanks are almost always accidental (e.g. from copy & paste)
  // and stop scanners from recognising a URL.
  const entered = batch ?? wifi ?? card ?? { content: trimInvisible(text) };
  const content = 'content' in entered ? entered.content : '';
  // The preview shows the first code of a list, with its own text.
  const firstCaption = batchItems?.[0].caption;
  const style = useMemo(
    () => (firstCaption ? { ...baseStyle, caption: firstCaption } : baseStyle),
    [baseStyle, firstCaption],
  );
  const tracking = mode === 'text' ? findTracking(content) : null;
  const suggestion = mode === 'text' ? suggestAddress(content) : null;
  const textChange = mode === 'text' ? lastTextChange : null;
  const changeText = (value: string, message: string) => {
    setTextChange({ before: text, message });
    setText(value);
  };
  const colorProblem = qrImageUrl ? colorWarning(style) : null;
  const inputError = 'error' in entered ? entered.error : error;
  const fileName = () => {
    if (mode === 'wifi') return wifiFileName(network.name);
    if (mode === 'contact') return contactFileName(contact.name);
    return textFileName(content);
  };

  // Messages about the previous content must not come back when it is typed again.
  useEffect(() => {
    setActionError(null);
    setCopied(false);
    setPrintJob(null);
    setReadyFile(null);
  }, [content, style, batchItems, signHasPassword]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    if (!content) {
      setQrImageUrl('');
      setIsDense(false);
      setError('');
      return;
    }

    const result = checkContent(content, style);
    if ('error' in result) {
      setQrImageUrl('');
      setIsDense(false);
      setError(result.error);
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
    renderCode(content, style, PREVIEW_SIZE)
      .then((canvas) => {
        if (cancelled) return;
        setQrImageUrl(canvas.toDataURL());
        setIsDense(result.isDense);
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
  }, [content, style]);

  // Render the PNG ahead of time: Safari only allows navigator.share() right after a tap,
  // so there must be no waiting between the tap and the share/copy/download.
  useEffect(() => {
    if (!qrImageUrl) {
      setPng(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const canvas = await renderCode(content, style, DOWNLOAD_SIZE);
        const blob = await canvasToPng(canvas);
        if (cancelled) return;
        setPng({ content, style, blob });
        const result = await scanCode(canvas, content, style.logo?.source);
        if (!cancelled) setScan({ content, style, result });
      } catch {
        // Rendered again on demand when the user taps a button.
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [qrImageUrl, content, style]);

  const readyPng = png?.content === content && png.style === style ? png.blob : null;
  const scanResult = qrImageUrl && scan?.content === content && scan.style === style ? scan.result : null;

  const fillIn = (value: string) => {
    const parsed = parseCode(value);
    reader.reset();
    setBeforeReading({
      canUndo:
        (parsed.mode === 'text' && !!text) ||
        (parsed.mode === 'wifi' && network !== EMPTY_NETWORK) ||
        (parsed.mode === 'contact' && contact !== EMPTY_CONTACT),
      restore: () => {
        setMode(mode);
        setText(text);
        setTextChange(lastTextChange);
        setNetwork(network);
        setContact(contact);
        setBeforeReading(null);
      },
    });
    setMode(parsed.mode);
    setTextChange(null);
    if (parsed.mode === 'wifi') setNetwork(parsed.network);
    else if (parsed.mode === 'contact') setContact(parsed.contact);
    else setText(parsed.text);
  };

  // With a single code in the image there is nothing to choose.
  const foundContents = reader.found && 'contents' in reader.found ? reader.found.contents : null;
  useEffect(() => {
    if (foundContents?.length === 1) fillIn(foundContents[0]);
  }, [foundContents]);
  const readError = reader.found && 'error' in reader.found ? reader.found.error : null;

  /** For changes by the user, after which messages about a read image are out of date. */
  const edit =
    <T,>(change: (value: T) => void) =>
    (value: T) => {
      reader.reset();
      setBeforeReading(null);
      change(value);
    };

  const handleDownload = async () => {
    if (!content || !qrImageUrl) return;
    setActionError(null);
    try {
      setReadyFile(await saveFile(readyPng ?? (await renderPng(content, style)), `${fileName()}.png`));
    } catch {
      setActionError({ content, message: '圖片檔產生失敗，請再試一次。' });
    }
  };

  const handleDownloadSvg = async () => {
    if (!content || !qrImageUrl) return;
    setActionError(null);
    try {
      setReadyFile(await saveFile(await renderSvg(content, style), `${fileName()}.svg`));
    } catch {
      setActionError({ content, message: 'SVG 檔產生失敗，請改用「下載 QR Code」。' });
    }
  };

  const print = async (job: PrintJob) => {
    // The sheet stays in place afterwards: phones return from print() before they print.
    flushSync(() => setPrintJob(job));
    const images = document.querySelectorAll<HTMLImageElement>('#print-sheet img');
    // Not decode(), which would unpack all pictures of a long list at the same time.
    await Promise.all(
      Array.from(
        images,
        (image) =>
          image.complete ||
          new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = reject;
          }),
      ),
    );
    window.print();
  };

  const handlePrint = async (perPage: PerPage) => {
    if (!content || !qrImageUrl) return;
    setActionError(null);
    try {
      const imageUrl = (await renderCode(content, style, PRINT_SIZE[perPage])).toDataURL();
      await print({ imageUrls: Array(perPage).fill(imageUrl), perPage });
    } catch {
      setActionError({ content, message: '無法列印，請先「下載 QR Code」再列印圖片。' });
    }
  };

  const signTitle = trimInvisible(baseStyle.caption) || '免費 Wi-Fi';

  const handlePrintSign = async (perPage: 1 | 2) => {
    if (!content || !qrImageUrl) return;
    setActionError(null);
    try {
      const canvas = await renderCode(content, { ...style, caption: '' }, PRINT_SIZE[perPage]);
      const password = network.open ? null : signHasPassword ? trimInvisible(network.password) : undefined;
      const sign = { title: signTitle, name: trimInvisible(network.name), password };
      await print({ sign, imageUrl: canvas.toDataURL(), perPage });
    } catch {
      setActionError({ content, message: '無法列印，請先「下載 QR Code」再列印圖片。' });
    }
  };

  const handleCopy = async () => {
    if (!content || !qrImageUrl) return;
    setActionError(null);
    try {
      // Safari needs write() to be called right away, so pass on a promise instead of waiting.
      const image = readyPng ?? renderPng(content, style);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]);
      setCopied(true);
    } catch {
      setActionError({ content, message: '無法複製圖片，請改用「下載 QR Code」。' });
    }
  };

  const share = async (file: File) => {
    try {
      await shareFile(file);
      setReadyFile(null);
    } catch {
      setActionError({
        content,
        message: savesByShareMenu
          ? '無法開啟分享選單，請改用 Safari 開啟本網站下載。'
          : '無法開啟分享選單，請改用「下載 QR Code」，或長按圖片儲存。',
      });
    }
  };

  const handleShare = async () => {
    if (!content || !qrImageUrl) return;
    setActionError(null);
    try {
      const blob = readyPng ?? (await renderPng(content, style));
      await share(new File([blob], `${fileName()}.png`, { type: 'image/png' }));
    } catch {
      setActionError({ content, message: '圖片檔產生失敗，請再試一次。' });
    }
  };

  const printButton = (onClick: () => void, text: string) => (
    <button type="button" onClick={onClick} aria-label={`列印，${text}`} className={TEXT_BUTTON}>
      {text}
    </button>
  );
  const dot = (
    <span className="mx-2" aria-hidden="true">
      ·
    </span>
  );

  const styleFields = (
    <StyleFields
      style={baseStyle}
      onChange={setStyle}
      captionExample={MODES.find(({ value }) => value === mode)!.captionExample}
      remember={remember}
      onRememberChange={setRemember}
      rememberFailed={rememberFailed}
      isOpen={styleIsOpen}
      onToggle={setStyleIsOpen}
    />
  );

  return (
    <>
      {printJob && <PrintSheet {...printJob} />}
      <main
        className={`min-h-screen bg-[#f5f5f5] flex items-start justify-center p-4 sm:py-10 font-sans text-[#1a1a1a] ${printJob ? 'print:hidden' : ''}`}
      >
        <div className="bg-white rounded-[24px] shadow-[0_2px_8px_rgba(0,0,0,0.04)] w-full max-w-md lg:max-w-4xl p-[min(2rem,8vw)] pt-6 lg:p-10 lg:pt-8">
          <div className="mb-5 lg:mb-8 text-center">
            <div className="flex items-center justify-center gap-3">
              <div className="bg-[#f5f5f5] p-2 rounded-full">
                <QrCode className="w-6 h-6 text-[#1a1a1a]" aria-hidden="true" />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight">QR Code 產生器</h1>
            </div>
            <p className="text-[#6b6b6b] text-sm mt-2">網址、文字、Wi-Fi、名片，也能批次產生。</p>
          </div>

          <div className="grid gap-4 lg:grid-cols-2 lg:gap-10">
            <div className="min-w-0">
              <fieldset className="flex gap-1 mb-4 p-1 rounded-[16px] bg-[#f5f5f5]">
                <legend className="sr-only">QR Code 類型</legend>
                {MODES.map(({ value, label }) => (
                  <label key={value} className="relative flex-auto cursor-pointer">
                    <input
                      type="radio"
                      name="mode"
                      value={value}
                      checked={mode === value}
                      onChange={() => edit(setMode)(value)}
                      className="peer sr-only"
                    />
                    <span className="block py-2 rounded-[12px] text-sm text-center font-medium text-[#6b6b6b] transition-colors hover:text-[#1a1a1a] peer-checked:bg-white peer-checked:text-[#1a1a1a] peer-checked:shadow-sm forced-colors:peer-checked:underline peer-focus-visible:outline-2 peer-focus-visible:outline-[#1a1a1a] pointer-coarse:py-2.5">
                      {label}
                    </span>
                  </label>
                ))}
              </fieldset>

              {mode === 'text' ? (
                <ClearableField
                  id="qr-input"
                  label="網址或文字"
                  labelHidden
                  rows={3}
                  icon={<LinkIcon className="h-5 w-5" aria-hidden="true" />}
                  value={text}
                  onChange={edit((value) => {
                    setText(value);
                    setTextChange(null);
                  })}
                  placeholder="輸入網址或文字，例如 https://example.com"
                  invalid={!!inputError}
                />
              ) : mode === 'wifi' ? (
                <WifiFields
                  network={network}
                  onChange={edit(setNetwork)}
                  invalidField={wifi && 'field' in wifi ? wifi.field : null}
                />
              ) : mode === 'contact' ? (
                <ContactFields contact={contact} onChange={edit(setContact)} />
              ) : (
                <BatchFields
                  text={batchText}
                  onChange={(value) => {
                    // Only once, so that the choice can still be changed.
                    if (!hasContactHeadings(batchText) && hasContactHeadings(value)) setBatchKind('contact');
                    setBatchText(value);
                    reader.reset();
                  }}
                  kind={batchKind}
                  onKindChange={setBatchKind}
                  hasNames={batchHasNames}
                  onHasNamesChange={setBatchHasNames}
                  invalid={!!inputError}
                  items={batchItems}
                  skippedHeader={!!list?.skippedHeader}
                />
              )}
              <div id="qr-status" role="status" aria-live="polite">
                {qrImageUrl && <p className="sr-only">已產生 QR Code。</p>}
                {copied && <p className="sr-only">已複製圖片。</p>}
                {textChange && <p className="sr-only">{textChange.message}</p>}
                {inputError && <p className="mt-3 text-red-600 text-sm text-center">{inputError}</p>}
                {reader.isReading && <p className="mt-3 text-[#6b6b6b] text-sm text-center">讀取圖片中…</p>}
                {(scanResult === 'unreadable' || scanResult === 'codeInLogo') && (
                  <p className="mt-3 text-red-600 text-sm text-center">
                    {scanResult === 'codeInLogo'
                      ? 'Logo 裡有另一個 QR Code，手機可能會讀到那一個。請換一張 Logo。'
                      : `已自動試掃，但讀不出內容。${colorProblem ? '' : '使用前請先用手機掃描確認。'}`}
                  </p>
                )}
                {colorProblem && (
                  <p className="mt-3 text-amber-700 text-sm text-center">{colorProblem}</p>
                )}
                {mode === 'text' && hasHiddenCharacters(content) && (
                  <p className="mt-3 text-amber-700 text-sm text-center">
                    內容含有看不見的特殊字元，畫面上看到的可能和實際不同。如果是網址，請先確認來源再使用。
                  </p>
                )}
                {list?.warnings.map((warning) => (
                  <p key={warning} className="mt-3 text-amber-700 text-sm text-center">
                    {warning}
                  </p>
                ))}
                {(isDense || list?.hasDense) && (
                  <p className="mt-3 text-amber-700 text-sm text-center">
                    內容較長，QR Code 會很密集、比較難掃描。建議縮短內容（例如改用短網址），列印時也請印大一點。
                  </p>
                )}
              </div>
              {(readError || (foundContents?.length ?? 0) > 1 || beforeReading) && (
                <ReadNotice
                  error={readError}
                  choices={foundContents}
                  onChoose={fillIn}
                  onUndo={beforeReading?.canUndo ? beforeReading.restore : null}
                />
              )}
              {/* One after the other, because each changes the same text. */}
              {suggestion ? (
                <SuggestionNotice
                  action={`改成 ${shorten(suggestion.address)}`}
                  onAction={() => changeText(suggestion.address, '已修正網址。')}
                >
                  {suggestion.problem === 'missing'
                    ? '網址少了開頭的 https://，有些手機掃描後不會直接開啟。'
                    : '網址的開頭寫錯了，掃描後可能打不開。'}
                </SuggestionNotice>
              ) : tracking ? (
                <SuggestionNotice action="去除追蹤碼" onAction={() => changeText(tracking.cleaned, '已去除追蹤碼。')}>
                  網址帶有追蹤碼（{tracking.names.slice(0, 3).join('、')}
                  {tracking.names.length > 3 && ` 等 ${tracking.names.length} 個`}
                  ），去除後更好掃，開啟的網頁不變。
                  {/* Shops add these on purpose to count how many people scanned a poster. */}
                  {tracking.names.some((name) => name.startsWith('utm_')) && '若是自己加來統計成效的，請保留。'}
                </SuggestionNotice>
              ) : (
                textChange && (
                  <SuggestionNotice
                    action="復原"
                    onAction={() => {
                      setText(textChange.before);
                      setTextChange(null);
                    }}
                  >
                    {textChange.message}
                  </SuggestionNotice>
                )
              )}
              {isWide && <div className="mt-4">{styleFields}</div>}
            </div>

            {/* Stays in view next to long forms. */}
            <div className="min-w-0 flex flex-col items-center gap-4 lg:gap-5 lg:sticky lg:top-6 lg:self-start">
              {qrImageUrl ? (
                <div className="p-2 border border-[#e5e5e5] rounded-[16px] bg-white">
                  {/* No rounded corners: they cut into the corner marks of dense codes. */}
                  <img src={qrImageUrl} alt="產生的 QR Code" className="w-[200px] lg:w-[240px] h-auto" />
                  {/* Always the same height, so that nothing moves when the result arrives. */}
                  <p className="h-4 flex items-center justify-center gap-1 text-xs text-green-800">
                    {scanResult === 'readable' && !colorProblem && !isDense && !suggestion && (
                      <>
                        <Check className="w-3 h-3" aria-hidden="true" />
                        已試掃，可以讀取
                      </>
                    )}
                  </p>
                </div>
              ) : (
                <div
                  className={`w-full flex-col items-center justify-center space-y-4 py-8 lg:py-24 border-2 border-dashed border-[#e5e5e5] rounded-[16px] bg-[#fafafa] ${inputError ? 'hidden lg:flex' : 'flex'}`}
                >
                  <div className="text-[#9e9e9e]">
                    <QrCode className="w-12 h-12 opacity-20" aria-hidden="true" />
                  </div>
                  <p aria-live="polite" className="px-4 text-[#6b6b6b] text-sm text-center font-medium">
                    {'hint' in entered ? entered.hint : 'QR Code 會顯示在這裡'}
                  </p>
                  {mode !== 'batch' && (
                    <div className="px-4 text-center">
                      <label className="relative inline-block cursor-pointer">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            // Allow choosing the same file again.
                            e.target.value = '';
                            if (file) reader.readFile(file);
                          }}
                          className="peer sr-only"
                        />
                        <span className="flex items-center gap-2 px-3 py-2 pointer-coarse:min-h-11 rounded-[8px] border border-[#8c8c8c] bg-white text-sm font-medium hover:bg-[#f5f5f5] peer-focus-visible:outline-2 peer-focus-visible:outline-[#1a1a1a]">
                          <ImageUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                          讀取 QR Code 圖片
                        </span>
                      </label>
                      <p className="mt-2 text-[#6b6b6b] text-xs">
                        讀出內容後重新製作
                        <span className="hidden pointer-fine:inline">，也可以貼上或拖進圖片</span>
                      </p>
                    </div>
                  )}
                </div>
              )}

              {qrImageUrl && (
                <>
                  {mode === 'wifi' && (
                    <p className="text-[#6b6b6b] text-sm text-center">
                      用手機相機掃描就能連上 Wi-Fi。
                      {!network.open && (
                        <>
                          <br />
                          拿到這張圖的人也看得到密碼。
                        </>
                      )}
                    </p>
                  )}

                  {mode === 'contact' && (
                    <p className="text-[#6b6b6b] text-sm text-center">用手機相機掃描就能加入聯絡人。</p>
                  )}

                  {batchItems && batchItems.length > 1 && (
                    <p className="text-[#6b6b6b] text-sm text-center">這是第 1 個的預覽，其他的樣式相同。</p>
                  )}

                  {inAppBrowser && (
                    <div className="w-full flex gap-2 rounded-[12px] bg-[#f5f5f5] p-3 text-sm text-[#333333]">
                      <Info className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                      <p>
                        {batchItems ? (
                          `在 ${inAppBrowser} 的內建瀏覽器中無法下載整批檔案，請改用 Safari、Chrome 開啟本頁。`
                        ) : (
                          <>
                            在 {inAppBrowser} 的內建瀏覽器中，下載按鈕可能沒有反應。請
                            <strong className="font-semibold">長按上方的 QR Code 圖片</strong>
                            來儲存，或改用 Safari、Chrome 開啟本頁。
                          </>
                        )}
                        {inAppBrowser === 'LINE' && (
                          <>
                            {' '}
                            <a href={externalBrowserUrl()} className={TEXT_BUTTON}>
                              用預設瀏覽器開啟
                            </a>
                            （需重新輸入內容）
                          </>
                        )}
                      </p>
                    </div>
                  )}
                </>
              )}

              {/* Right below the code, so that changes can be seen on small screens. */}
              {!isWide && <div className="w-full">{styleFields}</div>}

              {qrImageUrl && (
                <div className="w-full space-y-3">
                  {batchItems ? (
                    !inAppBrowser && (
                      <BatchActions
                        items={batchItems}
                        style={baseStyle}
                        onPrint={print}
                        onFileReady={setReadyFile}
                        onError={(message) => setActionError(message ? { content, message } : null)}
                      />
                    )
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={handleDownload}
                        aria-label={`${savesByShareMenu ? '儲存或分享圖片' : '下載 QR Code'}（PNG 圖檔）`}
                        className="w-full flex items-center justify-center space-x-2 bg-[#1a1a1a] hover:bg-[#333333] text-white py-3.5 rounded-[16px] transition-colors font-medium text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#1a1a1a]"
                      >
                        <Download className="w-4 h-4" aria-hidden="true" />
                        <span>{savesByShareMenu ? '儲存或分享圖片' : '下載 QR Code'}</span>
                      </button>
                      <div className="flex flex-wrap gap-3 empty:hidden">
                        {copySupported && (
                          <button type="button" onClick={handleCopy} className={SECONDARY_BUTTON}>
                            {copied ? (
                              <Check className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <Copy className="w-4 h-4" aria-hidden="true" />
                            )}
                            <span>{copied ? '已複製' : '複製圖片'}</span>
                          </button>
                        )}
                        {shareSupported && !savesByShareMenu && (
                          <button type="button" onClick={handleShare} className={SECONDARY_BUTTON}>
                            <Share2 className="w-4 h-4" aria-hidden="true" />
                            <span>分享或儲存圖片</span>
                          </button>
                        )}
                      </div>
                      <div className="space-y-2 pointer-coarse:space-y-0">
                        {!inAppBrowser && (
                          // The browsers inside other apps cannot print.
                          <>
                            <p className="text-[#6b6b6b] text-sm text-center">
                              直接列印 A4：
                              {printButton(() => handlePrint(1), '整頁一個')}
                              {dot}
                              {printButton(() => handlePrint(4), '一頁四個')}
                            </p>
                            <p className="text-[#6b6b6b] text-sm text-center">
                              小標籤：
                              {printButton(() => handlePrint(12), '一頁 12 個')}
                              {dot}
                              {printButton(() => handlePrint(24), '一頁 24 個')}
                            </p>
                            {mode === 'wifi' && (
                              <div className="text-[#6b6b6b] text-sm text-center">
                                <p>
                                  Wi-Fi 告示牌：
                                  {printButton(() => handlePrintSign(1), '整頁一張')}
                                  {dot}
                                  {printButton(() => handlePrintSign(2), '一頁兩張')}
                                </p>
                                {!network.open && (
                                  <label className="inline-flex items-center gap-2 py-1 pointer-coarse:min-h-11 text-[#333333] cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={signHasPassword}
                                      onChange={(e) => setSignHasPassword(e.target.checked)}
                                      className="w-4 h-4 shrink-0 accent-[#1a1a1a]"
                                    />
                                    告示牌上印出密碼
                                  </label>
                                )}
                                <p className="text-xs">
                                  標題是「{signTitle}」，可在「QR Code 下方的文字」修改。
                                </p>
                              </div>
                            )}
                          </>
                        )}
                        <p className="text-[#6b6b6b] text-sm text-center">
                          要印海報或招牌？{' '}
                          <button type="button" onClick={handleDownloadSvg} className={TEXT_BUTTON}>
                            下載 SVG 向量檔
                          </button>
                        </p>
                      </div>
                    </>
                  )}
                  {readyFile && (
                    <button type="button" onClick={() => share(readyFile)} className={`w-full ${SECONDARY_BUTTON}`}>
                      <Share2 className="w-4 h-4" aria-hidden="true" />
                      <span>檔案準備好了，按這裡儲存</span>
                    </button>
                  )}
                  {actionError?.content === content && (
                    <p role="alert" className="text-red-600 text-sm text-center">
                      {actionError.message}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 space-y-4">
            <InstallHint inAppBrowser={!!inAppBrowser} />

            <p className="text-[#6b6b6b] text-xs text-center">
              QR Code 在你的瀏覽器中產生，內容不會上傳。
            </p>
          </div>
        </div>
      </main>
    </>
  );
}
