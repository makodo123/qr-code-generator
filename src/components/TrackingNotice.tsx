// At least 44 x 44 pixels on touch screens, so that fingers do not miss it.
export const TEXT_BUTTON =
  'inline-flex items-center py-1 pointer-coarse:min-h-11 pointer-coarse:min-w-11 font-medium text-[#1a1a1a] underline underline-offset-2 hover:no-underline rounded-[4px] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#1a1a1a]';

interface TrackingNoticeProps {
  /** The tracking parameters in the address, or null once they have been removed. */
  names: string[] | null;
  onRemove: () => void;
  onUndo: () => void;
}

export default function TrackingNotice({ names, onRemove, onUndo }: TrackingNoticeProps) {
  const shown = names && names.slice(0, 3).join('、') + (names.length > 3 ? ` 等 ${names.length} 個` : '');
  return (
    <div className="mt-3 rounded-[12px] bg-[#f5f5f5] p-3 text-sm text-[#333333]">
      <p className="wrap-anywhere">
        {names ? (
          <>
            網址帶有追蹤碼（{shown}），去除後更好掃，開啟的網頁不變。
            {/* Shops add these on purpose to count how many people scanned a poster. */}
            {names.some((name) => name.startsWith('utm_')) && '若是自己加來統計成效的，請保留。'}
          </>
        ) : (
          '已去除追蹤碼。'
        )}
      </p>
      {/* One button for both, so that keyboard focus stays on it after pressing. */}
      <button type="button" onClick={names ? onRemove : onUndo} className={TEXT_BUTTON}>
        {names ? '去除追蹤碼' : '復原'}
      </button>
    </div>
  );
}
