export interface PrintJob {
  /** One picture per code to print. */
  imageUrls: string[];
  perPage: 1 | 4;
}

/** Width of the pictures in pixels, about 325 dpi on paper for each number per page. */
export const PRINT_SIZE = { 1: 2048, 4: 1024 } as const;

/** What comes out of the printer instead of the page. Sized for A4, see "@page" in index.css. */
export default function PrintSheet({ imageUrls, perPage }: PrintJob) {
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
          <div key={number} className="grid grid-cols-2 not-last:break-after-page">
            {page.map((imageUrl, i) => (
              // The dashed lines show where to cut.
              <div
                key={i}
                className="h-[125mm] flex items-center justify-center border border-dashed border-[#999999]"
              >
                <img src={imageUrl} alt="" className="w-[80mm]" />
              </div>
            ))}
          </div>
        ),
      )}
    </div>
  );
}
