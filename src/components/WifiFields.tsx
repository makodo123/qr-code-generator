import { Lock, Wifi } from 'lucide-react';
import type { WifiNetwork } from '../lib/wifi.ts';
import ClearableField from './ClearableField.tsx';

interface WifiFieldsProps {
  network: WifiNetwork;
  onChange: (network: WifiNetwork) => void;
  invalidField: 'name' | 'password' | null;
}

export default function WifiFields({ network, onChange, invalidField }: WifiFieldsProps) {
  const checkbox = (label: string, key: 'open' | 'hidden') => (
    <label className="flex items-center gap-2 py-1.5 pointer-coarse:min-h-11 text-sm cursor-pointer">
      <input
        type="checkbox"
        checked={network[key]}
        onChange={(e) => onChange({ ...network, [key]: e.target.checked })}
        className="w-4 h-4 shrink-0 accent-[#1a1a1a]"
      />
      {label}
    </label>
  );

  return (
    <div className="space-y-4">
      <ClearableField
        id="wifi-name"
        label="網路名稱"
        icon={<Wifi className="h-5 w-5" aria-hidden="true" />}
        value={network.name}
        onChange={(name) => onChange({ ...network, name })}
        placeholder="和手機上看到的完全一樣"
        invalid={invalidField === 'name'}
      />
      {!network.open && (
        // Shown as plain text: a typo here would only be noticed when nobody can connect,
        // and anyone who sees the finished code can read the password anyway.
        <ClearableField
          id="wifi-password"
          label="密碼"
          icon={<Lock className="h-5 w-5" aria-hidden="true" />}
          value={network.password}
          onChange={(password) => onChange({ ...network, password })}
          placeholder="至少 8 個字元，注意大小寫"
          invalid={invalidField === 'password'}
        />
      )}
      <div>
        {checkbox('這個網路沒有密碼', 'open')}
        {checkbox('這是隱藏的網路', 'hidden')}
      </div>
    </div>
  );
}
