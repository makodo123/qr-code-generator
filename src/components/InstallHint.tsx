import { ChevronDown, Smartphone } from 'lucide-react';
import { isInstalled, isIos, useInstall } from '../lib/device.ts';
import { TEXT_BUTTON } from './SuggestionNotice.tsx';

/** How to put the site on the home screen. Shows nothing where that is not possible. */
export default function InstallHint({ inAppBrowser }: { inAppBrowser: boolean }) {
  const install = useInstall();
  if (isInstalled || inAppBrowser) return null;

  if (install) {
    return (
      <p className="text-[#6b6b6b] text-sm text-center">
        常用的話，可以{' '}
        <button type="button" onClick={install} className={TEXT_BUTTON}>
          安裝成 App
        </button>
        ，沒有網路也能使用。
      </p>
    );
  }

  // iPhones have no such button, only a menu entry that has to be explained.
  if (!isIos) return null;
  return (
    <details className="group text-sm text-[#6b6b6b]">
      <summary className="flex items-center justify-center gap-1 py-1 pointer-coarse:min-h-11 w-fit mx-auto font-medium text-[#1a1a1a] cursor-pointer list-none [&::-webkit-details-marker]:hidden rounded-[4px] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#1a1a1a]">
        <Smartphone className="w-4 h-4" aria-hidden="true" />
        安裝成 App
        <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ol className="mt-2 space-y-1 rounded-[12px] bg-[#f5f5f5] p-3 pl-8 list-decimal text-[#333333]">
        <li>按瀏覽器的「分享」按鈕（方框加向上箭頭）。找不到的話，先按「⋯」。</li>
        <li>往下找到「加入主畫面」，再按「加入」。</li>
        <li>從主畫面開啟一次（要有網路），之後沒有網路也能使用。</li>
      </ol>
    </details>
  );
}
