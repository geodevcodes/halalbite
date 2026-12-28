/** The size of the drawing's own units. */
const BOX = 500;

/** One square of the star, turned so that two of them make eight points. */
const square = (size: number, isTurned: boolean, attributes = "") => {
  const start = (BOX - size) / 2;
  const turn = isTurned ? ` transform="rotate(45 ${BOX / 2} ${BOX / 2})"` : "";
  return `<rect x="${start}" y="${start}" width="${size}" height="${size}"${turn} ${attributes}/>`;
};

const star = (size: number, attributes = "") =>
  square(size, false, attributes) + square(size, true, attributes);

/** Tooth marks along the edge of the bite at the top right. */
const BITE = [
  [330, 38, 50],
  [350, 112, 50],
  [412, 160, 50],
  [470, 185, 44],
  [440, 60, 100],
]
  .map(([x, y, radius]) => `<circle cx="${x}" cy="${y}" r="${radius}"/>`)
  .join("");

/**
 * The eight-pointed star of Islamic tile work with a bite taken out: Halal,
 * Bite. A photo of a dish fills it when there is one.
 */
export function bittenStarSvg(photo: string | null): string {
  const inside = photo
    ? // The rim keeps the shape clear around dark photos.
      `<rect width="${BOX}" height="${BOX}" fill="url(#glow)"/>` +
      `<image href="${photo}" width="${BOX}" height="${BOX}" preserveAspectRatio="xMidYMid slice" clip-path="url(#plate)"/>`
    : `<rect width="${BOX}" height="${BOX}" fill="url(#glow)"/>` +
      star(236, 'fill="none" stroke="#26150d" stroke-width="5"') +
      '<circle cx="250" cy="250" r="66" fill="#26150d"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BOX} ${BOX}" width="${BOX}" height="${BOX}">
    <defs>
      <linearGradient id="glow" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#ffa45c"/><stop offset="1" stop-color="#f0620c"/>
      </linearGradient>
      <clipPath id="plate">${star(328)}</clipPath>
      <mask id="bitten"><g fill="#fff">${star(350)}</g><g fill="#000">${BITE}</g></mask>
    </defs>
    <g mask="url(#bitten)">${inside}</g>
    <g fill="#ffa45c">
      <circle cx="402" cy="106" r="11"/><circle cx="436" cy="70" r="7"/><circle cx="447" cy="122" r="5"/>
    </g>
  </svg>`;
}

/** The star as a data URL, for the server-side pictures. */
export function bittenStar(photo: string | null): string {
  const svg = bittenStarSvg(photo);
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
