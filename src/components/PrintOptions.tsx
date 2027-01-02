import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export interface PrintButton {
  text: string;
  /** For screen readers, which read a button without its surroundings. Contains the text. */
  label: string;
  onClick: () => void;
}

/** Buttons side by side, two in a row. */
export function PrintButtons({ buttons, isBusy = false }: { buttons: PrintButton[]; isBusy?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {buttons.map(({ text, label, onClick }) => (
        <button
          key={text}
          type="button"
          onClick={onClick}
          // Not "disabled", which would drop the keyboard focus.
          aria-disabled={isBusy}
          aria-label={label}
          className="px-3 py-2 pointer-coarse:min-h-11 rounded-[8px] border border-[#8c8c8c] bg-white font-medium hover:bg-[#fafafa] aria-disabled:text-[#6b6b6b] aria-disabled:cursor-default focus-visible:outline-2 focus-visible:outline-[#1a1a1a]"
        >
          {text}
        </button>
      ))}
    </div>
  );
}

interface PrintOptionsProps {
  isOpen: boolean;
  onToggle: (isOpen: boolean) => void;
  children: ReactNode;
}

/** All the ways to print, out of the way until they are needed: most people only download. */
export default function PrintOptions({ isOpen, onToggle, children }: PrintOptionsProps) {
  return (
    <details className="group text-sm" open={isOpen} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary className="flex items-center gap-1 py-1 pointer-coarse:min-h-11 pointer-coarse:min-w-11 w-fit font-medium cursor-pointer list-none [&::-webkit-details-marker]:hidden rounded-[4px] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#1a1a1a]">
        <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" aria-hidden="true" />
        列印
      </summary>
      <div className="mt-2 space-y-3 rounded-[12px] bg-[#f5f5f5] p-3 text-[#333333]">
        {children}
        <p className="text-[#6b6b6b]">請用 A4 紙，列印比例選 100%。虛線是裁切線。</p>
      </div>
    </details>
  );
}
