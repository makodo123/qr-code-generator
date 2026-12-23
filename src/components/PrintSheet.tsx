export interface PrintJob {
  imageUrl: string;
  copies: 1 | 4;
}

/** What comes out of the printer instead of the page. Sized for A4, see "@page" in index.css. */
export default function PrintSheet({ imageUrl, copies }: PrintJob) {
  if (copies === 1) {
    return (
      <div id="print-sheet" className="hidden print:block pt-[30mm]">
        <img src={imageUrl} alt="" className="w-[160mm] mx-auto" />
      </div>
    );
  }
  return (
    <div id="print-sheet" className="hidden print:grid grid-cols-2">
      {Array.from({ length: copies }, (_, i) => (
        // The dashed lines show where to cut.
        <div key={i} className="h-[125mm] flex items-center justify-center border border-dashed border-[#999999]">
          <img src={imageUrl} alt="" className="w-[80mm]" />
        </div>
      ))}
    </div>
  );
}
