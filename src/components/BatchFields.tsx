import { ListPlus } from 'lucide-react';
import type { BatchItem } from '../lib/batch.ts';
import ClearableField from './ClearableField.tsx';
import SerialFields from './SerialFields.tsx';

interface BatchFieldsProps {
  text: string;
  onChange: (text: string) => void;
  invalid: boolean;
  items: BatchItem[] | null;
  skippedHeader: boolean;
}

export default function BatchFields({ text, onChange, invalid, items, skippedHeader }: BatchFieldsProps) {
  return (
    <div>
      <ClearableField
        id="batch-input"
        label="每行一個 QR Code"
        rows={6}
        icon={<ListPlus className="h-5 w-5" aria-hidden="true" />}
        value={text}
        onChange={onChange}
        placeholder={'第 1 桌 https://example.com/1\n第 2 桌 https://example.com/2'}
        invalid={invalid}
      />
      <p className="mt-2 text-[#6b6b6b] text-sm">
        可以直接從 Excel 貼上「文字」和「網址」兩欄，文字會印在 QR Code 下方。
      </p>
      <SerialFields onAdd={(lines) => onChange(text.trim() ? `${text.trimEnd()}\n${lines}` : lines)} />
      {items && (
        // Shows how the lines were understood, before anything gets printed.
        <div className="mt-3 rounded-[12px] bg-[#f5f5f5] text-sm text-[#333333]">
          <p className="px-3 pt-3 font-medium">
            共 {items.length} 個{skippedHeader && '（第一行是標題，已略過）'}
          </p>
          <ol
            tabIndex={0}
            aria-label="批次清單"
            className="max-h-40 overflow-y-auto px-3 pb-3 pt-1 rounded-[12px] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#1a1a1a]"
          >
            {items.map(({ caption, content }, i) => (
              <li key={i} className="flex gap-2 py-0.5">
                <span className="shrink-0 text-[#6b6b6b] tabular-nums">{i + 1}.</span>
                {caption && <span className="shrink-0 max-w-[45%] truncate font-medium">{caption}</span>}
                <span className="truncate">{content}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
