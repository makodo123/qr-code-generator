import { useRef, type ReactNode, type RefObject } from 'react';
import { X } from 'lucide-react';

interface ClearableFieldProps {
  id: string;
  label: string;
  /** Only read out by screen readers. */
  labelHidden?: boolean;
  icon: ReactNode;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** Lines of a multi-line field. Without, the field has a single line. */
  rows?: number;
  autoComplete?: string;
  /** Which keyboard phones show. */
  inputMode?: 'tel' | 'email' | 'url' | 'numeric';
  maxLength?: number;
  invalid: boolean;
}

export default function ClearableField({
  id,
  label,
  labelHidden = false,
  icon,
  value,
  onChange,
  placeholder,
  rows,
  autoComplete = 'off',
  inputMode,
  maxLength,
  invalid,
}: ClearableFieldProps) {
  const field = useRef<HTMLInputElement | HTMLTextAreaElement>(null);

  const props = {
    id,
    value,
    placeholder,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
    autoCapitalize: 'off',
    autoCorrect: 'off',
    autoComplete,
    inputMode,
    maxLength,
    spellCheck: false,
    'aria-describedby': 'qr-status',
    'aria-invalid': invalid,
    // iOS Safari zooms the page when focusing a field with text under 16px.
    className: `block w-full pl-11 ${value ? 'pr-12' : 'pr-4'} py-3.5 bg-white border border-[#8c8c8c] rounded-[16px] text-base pointer-fine:text-sm leading-5 focus:outline-hidden focus:ring-2 focus:ring-[#1a1a1a] focus:border-transparent transition-shadow placeholder:text-[#737373]`,
  };

  return (
    <div>
      <label htmlFor={id} className={labelHidden ? 'sr-only' : 'block mb-1.5 text-sm font-medium'}>
        {label}
      </label>
      <div className="relative">
        <div className="absolute top-3.5 left-0 pl-4 flex items-center pointer-events-none text-[#9e9e9e]">
          {icon}
        </div>
        {rows ? (
          <textarea
            {...props}
            ref={field as RefObject<HTMLTextAreaElement>}
            rows={rows}
            className={`${props.className} resize-y`}
          />
        ) : (
          <input {...props} ref={field as RefObject<HTMLInputElement>} type="text" />
        )}
        {value && (
          // Far enough from the edge to leave a scrollbar usable.
          <button
            type="button"
            onClick={() => {
              onChange('');
              field.current?.focus();
            }}
            aria-label={`清除${label}`}
            className="absolute top-2 right-4 p-2 pointer-coarse:top-[3px] pointer-coarse:right-[11px] pointer-coarse:p-[13px] rounded-full text-[#6b6b6b] hover:bg-[#f5f5f5] hover:text-[#1a1a1a] transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#1a1a1a]"
          >
            <X className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
