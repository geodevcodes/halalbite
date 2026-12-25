import { QrCode } from "./QrCode";

export interface QrCard {
  link: string;
  /** Left out on the poster, which belongs to no table. */
  tableName?: string;
}


/** One large code, for the door, the counter or a window. */
export function QrPoster({
  restaurantName,
  link,
}: {
  restaurantName: string;
  link: string;
}) {
  return (
    <div
      data-testid="qr-sheet"
      className="mx-auto w-[170mm] bg-white py-[12mm] text-center font-sans text-black space-y-[7mm]"
    >
      <p className="text-[15mm] font-bold leading-tight tracking-tight break-words">
        {restaurantName}
      </p>
      <QrCode text={link} className="mx-auto size-[125mm]" />
      <p className="text-[9mm] font-bold leading-tight">Scan to see our menu</p>
      <p className="text-[4.5mm] break-all">{link.replace(/^https?:\/\//, "")}</p>
    </div>
  );
}

/** Six cards on a page, with lines to cut along. */
export function QrTableCards({
  restaurantName,
  cards,
}: {
  restaurantName: string;
  cards: QrCard[];
}) {
  return (
    <div
      data-testid="qr-sheet"
      className="mx-auto grid w-[180mm] grid-cols-2 bg-white font-sans text-black"
    >
      {cards.map(({ link, tableName }) => (
        <div
          key={link}
          className="flex h-[84mm] break-inside-avoid flex-col items-center justify-between overflow-hidden border border-dashed border-neutral-400 p-[4mm] text-center"
        >
          <p className="line-clamp-1 w-full text-[4.5mm] font-bold">{restaurantName}</p>
          <QrCode text={link} className="size-[52mm]" />
          <p className="text-[3.6mm]">Scan to see our menu</p>
          <p className="line-clamp-1 w-full text-[6mm] font-bold leading-tight">{tableName}</p>
        </div>
      ))}
    </div>
  );
}
