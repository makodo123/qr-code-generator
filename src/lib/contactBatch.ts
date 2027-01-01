import { MAX_BATCH, checkOnce, type BatchItem, type BatchResult } from './batch.ts';
import { checkContact, type Contact } from './contact.ts';
import { batchFileName } from './fileName.ts';
import { EMPTY_CONTACT } from './parseCode.ts';
import { trimInvisible } from './qr.ts';
import { DEFAULT_STYLE, MAX_CAPTION } from './style.ts';

// Headings people use for the columns, without blanks and in lower case.
const HEADINGS: Record<keyof Contact, string[]> = {
  name: ['姓名', '名字', '中文姓名', '員工姓名', 'name', 'fullname'],
  mobile: ['手機', '手機號碼', '行動電話', 'mobile', 'mobilephone', 'cell', 'cellphone'],
  email: ['email', 'e-mail', '電子郵件', '電子信箱', '信箱', 'mail'],
  company: ['公司', '公司名稱', '單位', 'company', 'organization'],
  title: ['職稱', '職位', 'title', 'jobtitle'],
  workPhone: ['公司電話', '辦公室電話', '市話', 'workphone', 'officephone'],
  website: ['網站', '網址', '公司網站', 'website', 'url'],
  address: ['地址', '公司地址', 'address'],
};
const FIELDS = Object.keys(HEADINGS) as (keyof Contact)[];

/** The order of columns without headings */
export const COLUMNS = '姓名、手機、Email、公司、職稱、公司電話、網站、地址';

// The mobile number, or the one of the office if there is another column for mobile numbers.
const ANY_PHONE = ['電話', '聯絡電話', '電話號碼', 'phone', 'tel'];

function findFields(headings: string[]): (keyof Contact | null)[] {
  const names = headings.map((heading) => heading.normalize('NFKC').replace(/\s/g, '').toLowerCase());
  const phone = names.some((name) => HEADINGS.mobile.includes(name)) ? 'workPhone' : 'mobile';
  return names.map((name) =>
    ANY_PHONE.includes(name) ? phone : (FIELDS.find((field) => HEADINGS[field].includes(name)) ?? null),
  );
}

/** Splits a line at tabs, as copied from a spreadsheet, or at commas if it was typed. */
const splitLine = (line: string, hasTabs: boolean) => line.split(hasTabs ? '\t' : /[,，]/).map(trimInvisible);

/** Whether the first line has headings of a list of people. */
export function hasContactHeadings(text: string): boolean {
  const line = text.trimStart().slice(0, 500).split('\n', 1)[0];
  const fields = findFields(splitLine(line, line.includes('\t')));
  return fields.includes('name') && fields.filter(Boolean).length > 1;
}

const list = (numbers: number[]) =>
  `第 ${numbers.slice(0, 3).join('、')} 行${numbers.length > 3 ? `等 ${numbers.length} 行` : ''}`;

/** Reads a list of people, one per line. Any problem stops the whole list, like for other batches. */
export function checkContactBatch(text: string, style = DEFAULT_STYLE, withNames = true): BatchResult {
  const hasTabs = text.includes('\t');
  let rows = text
    .split('\n')
    .map((line, i) => ({ number: i + 1, line }))
    .filter(({ line }) => trimInvisible(line));
  if (!rows.length) return { hint: '每行一個人，可以直接從 Excel 貼上' };

  let fields: (keyof Contact | null)[] = FIELDS;
  const warnings: string[] = [];
  const skippedHeader = hasContactHeadings(rows[0].line);
  if (skippedHeader) {
    const headings = splitLine(rows[0].line, hasTabs);
    fields = findFields(headings);
    const twice = headings.find((_, i) => fields[i] && fields.indexOf(fields[i]) < i);
    if (twice) return { error: `「${twice}」和另一欄是同一種資料，請只留一欄。` };
    const unused = headings.filter((heading, i) => heading && !fields[i]);
    if (unused.length) warnings.push(`「${unused.slice(0, 3).join('」「')}」欄不會放進名片。`);
    rows = rows.slice(1);
    if (!rows.length) return { hint: '請把資料也一起貼上，每行一個人' };
  }
  if (rows.length > MAX_BATCH) return { error: `一次最多 ${MAX_BATCH} 個（目前 ${rows.length} 個），請分批產生。` };

  const problems: string[] = [];
  const completed: number[] = [];
  const found: (Omit<BatchItem, 'fileName'> & { name: string })[] = [];
  let hasDense = false;
  for (const { number, line } of rows) {
    const cells = splitLine(line, hasTabs);
    if (cells.length > fields.length && cells.slice(fields.length).some(Boolean)) {
      problems.push(`第 ${number} 行：欄位太多，順序應為${COLUMNS}。`);
      continue;
    }
    const contact = { ...EMPTY_CONTACT };
    fields.forEach((field, i) => {
      if (field) contact[field] = cells[i] ?? '';
    });
    // Spreadsheets take phone numbers for numbers and drop the first zero.
    for (const key of ['mobile', 'workPhone'] as const) {
      if (!/^[2-9]\d{8}$/.test(contact[key])) continue;
      contact[key] = `0${contact[key]}`;
      if (completed.at(-1) !== number) completed.push(number);
    }
    const card = checkContact(contact);
    if (!('content' in card)) {
      const isUnseparated = cells.length === 1 && /\S\s+\S*[\d@]/.test(cells[0]);
      const problem = isUnseparated ? '姓名、電話等資料之間請用逗號隔開' : card.hint;
      problems.push(`第 ${number} 行：${problem}。`);
      continue;
    }
    const result = checkOnce(card.content, style);
    if ('error' in result) {
      problems.push(`第 ${number} 行：${result.error}`);
      continue;
    }
    hasDense ||= result.isDense;
    const details = [contact.mobile, contact.email, contact.workPhone, contact.title].filter(Boolean);
    found.push({
      name: contact.name,
      caption: withNames ? Array.from(contact.name).slice(0, MAX_CAPTION).join('') : '',
      content: card.content,
      summary: [contact.name, ...details].join(' · '),
    });
  }
  if (problems.length) {
    return { error: problems[0] + (problems.length > 1 ? `（另有 ${problems.length - 1} 行也有問題）` : '') };
  }
  if (completed.length) warnings.push(`${list(completed)}的電話少了開頭的 0，已自動補上。`);
  const firstLine = new Map<string, number>();
  const duplicates = found.flatMap(({ content }, i) => {
    if (firstLine.has(content)) return [rows[i].number];
    firstLine.set(content, i);
    return [];
  });
  if (duplicates.length) warnings.push(`${list(duplicates)}和前面的人資料相同。`);

  const digits = String(found.length).length;
  const items = found.map(({ name, ...item }, i) => ({
    ...item,
    fileName: batchFileName(String(i + 1).padStart(digits, '0'), name, ''),
  }));
  return { content: items[0].content, items, skippedHeader, hasDense, warnings };
}
