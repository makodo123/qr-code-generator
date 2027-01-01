import type { ReactNode } from 'react';

// At least 44 x 44 pixels on touch screens, so that fingers do not miss it.
export const TEXT_BUTTON =
  'inline-flex items-center py-1 pointer-coarse:min-h-11 pointer-coarse:min-w-11 font-medium text-[#1a1a1a] underline underline-offset-2 hover:no-underline rounded-[4px] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#1a1a1a]';

interface SuggestionNoticeProps {
  children: ReactNode;
  /** What the button says. */
  action: string;
  onAction: () => void;
}

/**
 * Offers to improve the text. Use the same place for the offer and for undoing it, so that the
 * keyboard focus stays on the button after pressing it.
 */
export default function SuggestionNotice({ children, action, onAction }: SuggestionNoticeProps) {
  return (
    <div className="mt-3 rounded-[12px] bg-[#f5f5f5] p-3 text-sm text-[#333333]">
      <p className="wrap-anywhere">{children}</p>
      <button type="button" onClick={onAction} className={`${TEXT_BUTTON} text-left wrap-anywhere`}>
        {action}
      </button>
    </div>
  );
}
