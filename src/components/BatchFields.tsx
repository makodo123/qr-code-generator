import { ListPlus } from 'lucide-react';
import type { BatchItem } from '../lib/batch.ts';
import { COLUMNS } from '../lib/contactBatch.ts';
import ClearableField from './ClearableField.tsx';
import SerialFields from './SerialFields.tsx';

export type BatchKind = 'text' | 'contact';

const KINDS = [
  { value: 'text', label: '網址或文字' },
  { value: 'contact', label: '電子名片' },
] as const;

interface BatchFieldsProps {
  text: string;
  onChange: (text: string) => void;
  kind: BatchKind;
  onKindChange: (kind: BatchKind) => void;
  hasNames: boolean;
  onHasNamesChange: (hasNames: boolean) => void;
  invalid: boolean;
  items: BatchItem[] | null;
  skippedHeader: boolean;
}

export default function BatchFields({
  text,
  onChange,
  kind,
  onKindChange,
  hasNames,
  onHasNamesChange,
  invalid,
  items,
  skippedHeader,
}: BatchFieldsProps) {
  const isContact = kind === 'contact';
  return (
    <div>
      <fieldset className="mb-2 flex flex-wrap gap-x-5 text-sm">
        <legend className="sr-only">批次的內容</legend>
        {KINDS.map(({ value, label }) => (
          <label key={value} className="flex items-center gap-2 py-1 pointer-coarse:min-h-11 cursor-pointer">
            <input
              type="radio"
              name="batch-kind"
              checked={kind === value}
              onChange={() => onKindChange(value)}
              className="w-4 h-4 shrink-0 accent-[#1a1a1a]"
            />
            {/* The buttons above have the same names. */}
            <span className="sr-only">批次製作</span>
            {label}
          </label>
        ))}
      </fieldset>
      <ClearableField
        id="batch-input"
        label="每行一個 QR Code"
        rows={6}
        icon={<ListPlus className="h-5 w-5" aria-hidden="true" />}
        value={text}
        onChange={onChange}
        placeholder={
          isContact
            ? '王小明，0912345678，ming@example.com\n陳小華，0987654321，hua@example.com'
            : '第 1 桌 https://example.com/1\n第 2 桌 https://example.com/2'
        }
        invalid={invalid}
      />
      <p className="mt-2 text-[#6b6b6b] text-sm">
        {isContact
          ? `可以直接從 Excel 貼上，連標題列一起貼時欄位順序不拘。沒有標題列時，順序是${COLUMNS}。`
          : '可以直接從 Excel 貼上「文字」和「網址」兩欄，文字會印在 QR Code 下方。'}
      </p>
      {isContact ? (
        <label className="mt-1 flex items-center gap-2 py-1 pointer-coarse:min-h-11 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={hasNames}
            onChange={(e) => onHasNamesChange(e.target.checked)}
            className="w-4 h-4 shrink-0 accent-[#1a1a1a]"
          />
          在 QR Code 下方印出姓名
        </label>
      ) : (
        <SerialFields onAdd={(lines) => onChange(text.trim() ? `${text.trimEnd()}\n${lines}` : lines)} />
      )}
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
            {items.map(({ caption, content, summary }, i) => (
              <li key={i} className="flex gap-2 py-0.5">
                <span className="shrink-0 text-[#6b6b6b] tabular-nums">{i + 1}.</span>
                {caption && !summary && (
                  <span className="shrink-0 max-w-[45%] truncate font-medium">{caption}</span>
                )}
                <span className="truncate">{summary ?? content}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
