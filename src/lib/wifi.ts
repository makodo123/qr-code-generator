import { trimInvisible } from './qr.ts';

export interface WifiNetwork {
  name: string;
  password: string;
  /** The network has no password. */
  open: boolean;
  hidden: boolean;
}

export type WifiResult =
  | { content: string }
  /** Something still has to be filled in. */
  | { hint: string }
  | { error: string; field: 'name' | 'password' };

// Limits from the Wi-Fi standard: phones cannot join a network that breaks them.
const MAX_NAME_BYTES = 32;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 63;

// These characters separate the parts of the code, so inside a value they need a backslash.
const escapeValue = (value: string) => value.replace(/[\\;,":]/g, '\\$&');

/** Builds the text that phone cameras recognise as "join this Wi-Fi network". */
export function checkWifi(network: WifiNetwork): WifiResult {
  // Phone keyboards like to add a blank after a word, so trim here as well.
  const name = trimInvisible(network.name);
  const password = network.open ? '' : trimInvisible(network.password);

  const nameBytes = new TextEncoder().encode(name).length;
  if (nameBytes > MAX_NAME_BYTES) {
    return {
      field: 'name',
      error: `網路名稱太長（目前 ${nameBytes} 位元組，上限 ${MAX_NAME_BYTES} 位元組）。中文字每字佔 3 位元組，最多約 ${Math.floor(MAX_NAME_BYTES / 3)} 個中文字。`,
    };
  }
  if (/[^\x20-\x7E]/.test(password)) {
    return {
      field: 'password',
      error: 'Wi-Fi 密碼只能用英文、數字和半形符號，請檢查是否有中文或全形字。',
    };
  }
  // Exactly 64 hexadecimal digits is a raw key instead of a password.
  if (password.length > MAX_PASSWORD && !/^[0-9a-f]{64}$/i.test(password)) {
    return {
      field: 'password',
      error: `Wi-Fi 密碼太長（目前 ${password.length} 個字元，上限 ${MAX_PASSWORD}）。`,
    };
  }

  if (!name) return { hint: '請輸入網路名稱' };
  if (!network.open && !password) return { hint: '請輸入密碼' };
  if (!network.open && password.length < MIN_PASSWORD) {
    return { hint: `密碼至少要 ${MIN_PASSWORD} 個字元` };
  }

  // "WPA" covers WPA, WPA2 and WPA3.
  const security = network.open ? 'T:nopass;' : 'T:WPA;';
  const secret = network.open ? '' : `P:${escapeValue(password)};`;
  const hidden = network.hidden ? 'H:true;' : '';
  return { content: `WIFI:${security}S:${escapeValue(name)};${secret}${hidden};` };
}
