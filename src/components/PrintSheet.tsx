export type PerPage = 1 | 4 | 12 | 24;

export interface WifiSign {
  title: string;
  name: string;
  /** Null if the network has none, undefined if it should not be printed. */
  password: string | null | undefined;
}

export type PrintJob =
  | {
      /** One picture per code to print. */
      imageUrls: string[];
      perPage: PerPage;
    }
  | { sign: WifiSign; imageUrl: string; perPage: 1 | 2 };

/** Width of the pictures in pixels, at least 325 dpi on paper for each number per page. */
export const PRINT_SIZE = { 1: 2048, 2: 1024, 4: 1024, 12: 800, 24: 640 } as const;

// Sized for a height of 250 mm, which leaves some space on A4.
const LAYOUTS = {
  4: { grid: 'grid-cols-2', cell: 'h-[125mm]', image: 'w-[80mm]' },
  12: { grid: 'grid-cols-3', cell: 'h-[62mm]', image: 'w-[48mm]' },
  24: { grid: 'grid-cols-4', cell: 'h-[41mm]', image: 'w-[32mm]' },
};

// The dashed lines show where to cut.
const CUT_LINES = 'border border-dashed border-[#999999]';

/** Font size in mm that keeps the text on one line, unless that would be too small to read. */
function fitText(text: string, lineWidth: number, maxSize: number): string {
  const width = Array.from(text).reduce((sum, char) => sum + (/[\x20-\x7E]/.test(char) ? 0.62 : 1.05), 0);
  return `${Math.max(4.4, Math.min(maxSize, lineWidth / width)).toFixed(2)}mm`;
}

/** For the counter of a shop. In two languages, because foreign guests need it most. */
function Sign({ sign, imageUrl, perPage }: Extract<PrintJob, { sign: WifiSign }>) {
  const isFull = perPage === 1;
  const lineWidth = isFull ? 176 : 90;
  const detail = (label: string, value: string) => (
    <div>
      <p className={isFull ? 'text-[5mm]' : 'text-[3.5mm]'}>{label}</p>
      <p
        // This kind of font has clear differences between 0 and O, or 1 and l.
        className="font-mono font-semibold leading-tight whitespace-pre-wrap break-all"
        style={{ fontSize: fitText(value, lineWidth, isFull ? 11 : 7) }}
      >
        {value}
      </p>
    </div>
  );
  return (
    <div
      className={
        isFull
          ? 'h-[250mm] flex flex-col items-center justify-center gap-[9mm] text-center'
          : `h-[125mm] flex items-center justify-center gap-[6mm] ${CUT_LINES}`
      }
    >
      {isFull && <SignTitle title={sign.title} lineWidth={lineWidth} maxSize={22} />}
      <img src={imageUrl} alt="" className={isFull ? 'w-[120mm]' : 'w-[80mm] shrink-0'} />
      <div className={isFull ? 'space-y-[6mm]' : 'w-[90mm] space-y-[5mm]'}>
        {!isFull && <SignTitle title={sign.title} lineWidth={lineWidth} maxSize={13} />}
        <p className={isFull ? 'text-[6mm]' : 'text-[4mm]'}>用手機相機掃描就能連線 Scan to connect</p>
        {detail('網路名稱 Network', sign.name)}
        {sign.password === null ? (
          <p className={isFull ? 'text-[6mm]' : 'text-[4mm]'}>不需要密碼 No password</p>
        ) : (
          sign.password !== undefined && detail('密碼 Password', sign.password)
        )}
      </div>
    </div>
  );
}

function SignTitle({ title, lineWidth, maxSize }: { title: string; lineWidth: number; maxSize: number }) {
  return (
    <p className="font-semibold leading-tight wrap-anywhere" style={{ fontSize: fitText(title, lineWidth, maxSize) }}>
      {title}
    </p>
  );
}

/** What comes out of the printer instead of the page. Sized for A4, see "@page" in index.css. */
export default function PrintSheet(job: PrintJob) {
  if ('sign' in job) {
    return (
      <div id="print-sheet" className="hidden print:block font-sans text-black">
        {Array.from({ length: job.perPage }, (_, i) => (
          <Sign key={i} {...job} />
        ))}
      </div>
    );
  }

  const { imageUrls, perPage } = job;
  const pages: string[][] = [];
  for (let i = 0; i < imageUrls.length; i += perPage) pages.push(imageUrls.slice(i, i + perPage));

  return (
    <div id="print-sheet" className="hidden print:block">
      {pages.map((page, number) =>
        perPage === 1 ? (
          <div key={number} className="pt-[30mm] not-last:break-after-page">
            <img src={page[0]} alt="" className="w-[160mm] mx-auto" />
          </div>
        ) : (
          <div key={number} className={`grid ${LAYOUTS[perPage].grid} not-last:break-after-page`}>
            {page.map((imageUrl, i) => (
              <div key={i} className={`${LAYOUTS[perPage].cell} flex items-center justify-center ${CUT_LINES}`}>
                <img src={imageUrl} alt="" className={LAYOUTS[perPage].image} />
              </div>
            ))}
          </div>
        ),
      )}
    </div>
  );
}
