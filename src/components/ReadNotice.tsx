import { useEffect, useRef } from 'react';
import { TEXT_BUTTON } from './SuggestionNotice.tsx';

interface ReadNoticeProps {
  /** Something went wrong. */
  error: string | null;
  /** The image has several codes, one has to be chosen. */
  choices: string[] | null;
  onChoose: (content: string) => void;
  /** Brings back what was in the fields before, if there was anything. */
  onUndo: (() => void) | null;
}

/** Tells what came out of reading an image. */
export default function ReadNotice({ error, choices, onChoose, onUndo }: ReadNoticeProps) {
  const box = useRef<HTMLDivElement>(null);

  // The button for choosing an image may be gone by now, so give the focus a sensible place.
  // That also scrolls here and makes screen readers read this. Not the field, because on phones
  // the keyboard would cover the new code.
  useEffect(() => {
    if (!error) box.current?.focus();
  }, [error, choices]);

  return (
    <div
      ref={box}
      tabIndex={-1}
      role={error ? 'alert' : 'group'}
      aria-label={error ? undefined : '讀取結果'}
      className={`mt-3 text-sm outline-hidden ${error ? 'text-red-600 text-center' : 'rounded-[12px] bg-[#f5f5f5] p-3 text-[#333333]'}`}
    >
      {error ??
        (choices ? (
          <>
            <p className="font-medium">圖片裡有 {choices.length} 個 QR Code，要用哪一個？</p>
            <ul className="mt-2 space-y-2">
              {choices.map((content) => (
                <li key={content}>
                  <button
                    type="button"
                    onClick={() => onChoose(content)}
                    className="w-full px-3 py-2 pointer-coarse:min-h-11 rounded-[8px] border border-[#8c8c8c] bg-white hover:bg-[#fafafa] text-left focus-visible:outline-2 focus-visible:outline-[#1a1a1a]"
                  >
                    <span className="line-clamp-2 wrap-anywhere">{content}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>
            已填入圖片中的內容，可以直接修改。
            {onUndo && (
              <button type="button" onClick={onUndo} className={TEXT_BUTTON}>
                復原
              </button>
            )}
          </p>
        ))}
    </div>
  );
}
