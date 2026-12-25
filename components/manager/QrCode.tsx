import { qrPath } from "@/lib/manager/qr-code";

/** Always black on white: many phones cannot read it the other way round. */
export function QrCode({ text, className }: { text: string; className: string }) {
  const { path, size } = qrPath(text);
  return (
    <svg
      role="img"
      aria-label={`QR code for ${text}`}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
