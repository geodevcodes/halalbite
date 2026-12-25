import { encode } from "uqr";

/** Readers need this much white around a code, counted in squares. */
const BORDER = 4;

/** Still readable when a tenth of it is stained or scratched. */
const makeCode = (text: string) => encode(text, { ecc: "M", border: BORDER });

/** The black squares as one SVG path, and how many squares a side has. */
export function qrPath(text: string): { path: string; size: number } {
  const { data, size } = makeCode(text);
  let path = "";
  data.forEach((row, y) =>
    row.forEach((isBlack, x) => {
      if (isBlack) path += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return { path, size };
}

const MIN_IMAGE_SIDE = 1200;

/** Large enough for a poster. */
export async function qrImage(text: string): Promise<Blob> {
  const { data, size } = makeCode(text);
  const scale = Math.ceil(MIN_IMAGE_SIDE / size);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size * scale;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The picture could not be made");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000000";
  data.forEach((row, y) =>
    row.forEach((isBlack, x) => {
      if (isBlack) context.fillRect(x * scale, y * scale, scale, scale);
    }),
  );
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made"))),
      "image/png",
    ),
  );
}
