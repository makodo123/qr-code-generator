import { useRef, useState } from 'react';
import { ChevronDown, Type } from 'lucide-react';
import { LOGO_TYPES, loadLogo } from '../lib/loadLogo.ts';
import { DEFAULT_STYLE, MAX_CAPTION, type CodeStyle } from '../lib/style.ts';
import ClearableField from './ClearableField.tsx';
import { TEXT_BUTTON } from './SuggestionNotice.tsx';

interface StyleFieldsProps {
  style: CodeStyle;
  onChange: (update: (style: CodeStyle) => CodeStyle) => void;
  captionExample: string;
  remember: boolean;
  onRememberChange: (remember: boolean) => void;
  rememberFailed: boolean;
  isOpen: boolean;
  onToggle: (isOpen: boolean) => void;
}

export default function StyleFields({
  style,
  onChange,
  captionExample,
  remember,
  onRememberChange,
  rememberFailed,
  isOpen,
  onToggle,
}: StyleFieldsProps) {
  const [logoError, setLogoError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  // Loading takes a moment; ignore the result if another choice was made in the meantime.
  const latestChoice = useRef(0);

  const chooseLogo = async (file: File) => {
    const choice = ++latestChoice.current;
    setLogoError('');
    try {
      const logo = await loadLogo(file);
      if (choice === latestChoice.current) onChange((current) => ({ ...current, logo }));
    } catch (e) {
      if (choice === latestChoice.current) setLogoError((e as Error).message);
    }
  };

  const reset = (values: Partial<CodeStyle>) => {
    latestChoice.current++;
    setLogoError('');
    onChange((current) => ({ ...current, ...values }));
    // The pressed button disappears, so give the focus a sensible place.
    fileInput.current?.focus();
  };

  const colorField = (label: string, key: 'dark' | 'light') => (
    <label className="flex items-center gap-2 py-1 pointer-coarse:min-h-11 cursor-pointer">
      <input
        type="color"
        value={style[key]}
        onChange={(e) => {
          const color = e.target.value;
          onChange((current) => ({ ...current, [key]: color }));
        }}
        className="w-10 h-8 p-0.5 border border-[#8c8c8c] rounded-[8px] bg-white cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#1a1a1a]"
      />
      {label}
    </label>
  );

  return (
    <details className="group text-sm" open={isOpen} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary className="flex items-center gap-1 py-1 pointer-coarse:min-h-11 w-fit font-medium cursor-pointer list-none [&::-webkit-details-marker]:hidden rounded-[4px] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#1a1a1a]">
        <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" aria-hidden="true" />
        自訂顏色、Logo 和文字
      </summary>
      <div className="mt-2 space-y-3 rounded-[12px] bg-[#f5f5f5] p-3 text-[#333333]">
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          {colorField('圖案顏色', 'dark')}
          {colorField('背景顏色', 'light')}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <label className="relative cursor-pointer">
            <input
              ref={fileInput}
              type="file"
              accept={LOGO_TYPES}
              onChange={(e) => {
                const file = e.target.files?.[0];
                // Allow choosing the same file again after removing it.
                e.target.value = '';
                if (file) chooseLogo(file);
              }}
              className="peer sr-only"
            />
            <span className="flex items-center gap-2 px-3 py-2 pointer-coarse:min-h-11 rounded-[8px] border border-[#8c8c8c] bg-white font-medium hover:bg-[#fafafa] peer-focus-visible:outline-2 peer-focus-visible:outline-[#1a1a1a]">
              {style.logo && (
                <img src={style.logo.dataUrl} alt="目前的 Logo" className="w-6 h-6 object-contain" />
              )}
              {style.logo ? '更換 Logo' : '選擇 Logo 圖片'}
            </span>
          </label>
          {style.logo && (
            <button type="button" onClick={() => reset({ logo: null })} className={TEXT_BUTTON}>
              移除 Logo
            </button>
          )}
          {(style.dark !== DEFAULT_STYLE.dark || style.light !== DEFAULT_STYLE.light) && (
            <button
              type="button"
              onClick={() => reset({ dark: DEFAULT_STYLE.dark, light: DEFAULT_STYLE.light })}
              className={TEXT_BUTTON}
            >
              恢復預設顏色
            </button>
          )}
        </div>
        {logoError && (
          <p role="alert" className="text-red-700">
            {logoError}
          </p>
        )}
        <ClearableField
          id="caption"
          label="QR Code 下方的文字"
          icon={<Type className="h-5 w-5" aria-hidden="true" />}
          value={style.caption}
          onChange={(caption) => onChange((current) => ({ ...current, caption }))}
          placeholder={captionExample}
          maxLength={MAX_CAPTION}
          invalid={false}
        />
        <label className="flex items-center gap-2 py-1 pointer-coarse:min-h-11 cursor-pointer">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => onRememberChange(e.target.checked)}
            className="w-4 h-4 shrink-0 accent-[#1a1a1a]"
          />
          在這台裝置記住顏色和 Logo
        </label>
        {rememberFailed && (
          <p role="alert" className="text-red-700">
            無法記住。可能是瀏覽器不允許儲存資料，或 Logo 太大。
          </p>
        )}
        <p className="text-[#6b6b6b]">圖片只在你的瀏覽器中處理，不會上傳。</p>
      </div>
    </details>
  );
}
