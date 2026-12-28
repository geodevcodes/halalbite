import { bittenStarSvg } from "@/components/opengraph-image/star";
import { displayFont } from "./font";

/** The bitten star as a picture. */
export const STAR = `data:image/svg+xml,${encodeURIComponent(bittenStarSvg(null))}`;

/** The name and the bitten star, in the same brown in dark and light. */
export function BrandPanel({ className = "" }: { className?: string }) {
  return (
    <div className={`relative shrink-0 overflow-hidden bg-[#26150d] text-white ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- drawn, not a photo */}
      <img
        src={STAR}
        alt=""
        className="animate-star-settle absolute max-w-none w-80 right-4 top-16 min-[600px]:w-104 min-[600px]:right-6 min-[600px]:top-14 lg:w-[128%] lg:right-auto lg:left-[-36%] lg:top-[17%]"
      />
      <p
        className={`${displayFont.className} absolute left-6 top-6 min-[600px]:left-8 min-[600px]:top-7 lg:left-12 lg:top-10 text-3xl lg:text-4xl tracking-tight`}
      >
        HalalBite
      </p>
    </div>
  );
}
