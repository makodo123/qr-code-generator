import { useRef, useState } from 'react';
import { ChevronDown, Hash, Link as LinkIcon, Type } from 'lucide-react';
import { PLACEHOLDER, serialList, type Serial } from '../lib/serialList.ts';
import ClearableField from './ClearableField.tsx';

/** Makes a list of addresses that only differ in their number, without a spreadsheet. */
export default function SerialFields({ onAdd }: { onAdd: (lines: string) => void }) {
  const [serial, setSerial] = useState<Serial>({ content: '', caption: '', from: '1', to: '' });
  const [error, setError] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const summary = useRef<HTMLElement>(null);

  const field = (key: keyof Serial) => ({
    id: `serial-${key}`,
    value: serial[key],
    onChange: (value: string) => {
      setError('');
      setSerial({ ...serial, [key]: value });
    },
    invalid: false,
  });

  const add = () => {
    const result = serialList(serial);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    onAdd(result.lines);
    // Makes room for the list and the code, which are below. The pressed button disappears, so give
    // the focus a sensible place.
    setIsOpen(false);
    summary.current?.focus();
  };

  return (
    <details className="group mt-3 text-sm" open={isOpen} onToggle={(e) => setIsOpen(e.currentTarget.open)}>
      <summary
        ref={summary}
        className="flex items-center gap-1 py-1 pointer-coarse:min-h-11 w-fit font-medium cursor-pointer list-none [&::-webkit-details-marker]:hidden rounded-[4px] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#1a1a1a]"
      >
        <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" aria-hidden="true" />
        自動產生連號
      </summary>
      <div className="mt-2 space-y-3 rounded-[12px] bg-[#f5f5f5] p-3 text-[#333333]">
        <p>
          編號會放在 {PLACEHOLDER} 的位置，網址沒有寫時就加在最後面。
        </p>
        <ClearableField
          {...field('content')}
          label="網址或文字的格式"
          icon={<LinkIcon className="h-5 w-5" aria-hidden="true" />}
          placeholder={`https://example.com/${PLACEHOLDER}`}
        />
        <ClearableField
          {...field('caption')}
          label="下方文字的格式（可不填）"
          icon={<Type className="h-5 w-5" aria-hidden="true" />}
          placeholder={`第 ${PLACEHOLDER} 桌`}
        />
        <div className="grid grid-cols-2 gap-3">
          <ClearableField
            {...field('from')}
            label="從"
            inputMode="numeric"
            icon={<Hash className="h-5 w-5" aria-hidden="true" />}
            placeholder="1"
          />
          <ClearableField
            {...field('to')}
            label="到"
            inputMode="numeric"
            icon={<Hash className="h-5 w-5" aria-hidden="true" />}
            placeholder="50"
          />
        </div>
        <button
          type="button"
          onClick={add}
          className="w-full px-3 py-2.5 pointer-coarse:min-h-11 rounded-[8px] border border-[#8c8c8c] bg-white font-medium hover:bg-[#fafafa] focus-visible:outline-2 focus-visible:outline-[#1a1a1a]"
        >
          加入清單
        </button>
        {error && (
          <p role="alert" className="text-red-700">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
