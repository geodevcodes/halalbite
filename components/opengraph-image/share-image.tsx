import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { bittenStar } from "./star";

/** What WhatsApp, Facebook, X and others show in full. */
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const font = (file: string) =>
  readFile(join(process.cwd(), "assets/fonts", `bricolage-grotesque-${file}-normal.woff`));

/** The same letters as on the menu page, with those of Yoruba and Hausa names. */
const [semibold, latin, latinExt, vietnamese] = await Promise.all([
  font("latin-600"),
  font("latin-800"),
  font("latin-ext-800"),
  font("vietnamese-800"),
]);
const fonts = [
  { name: "Text", data: semibold, weight: 600 as const },
  { name: "Display", data: latin, weight: 800 as const },
  { name: "Display Ext", data: latinExt, weight: 800 as const },
  { name: "Display Dots", data: vietnamese, weight: 800 as const },
];

/** Leaves out the few accents that these fonts cannot draw, as in Ṣ. */
const drawable = (text: string) =>
  text
    .normalize("NFC")
    .replace(/[Ṣṣ]/g, (letter) => (letter === "Ṣ" ? "S" : "s"))
    .replace(/[\u0300-\u036f]/g, "");

const titleSize = (title: string) => {
  const longestWord = Math.max(...title.split(/\s+/).map((word) => word.length));
  const byLength = title.length <= 20 ? 132 : title.length <= 34 ? 96 : 72;
  // The longest word fits on one line.
  return Math.max(48, Math.min(byLength, Math.floor(1000 / longestWord)));
};

/** The picture that comes with a shared link. */
export async function shareImage({
  title,
  text,
  photo = null,
  headers,
}: {
  title: string;
  text: string;
  /** A data URL. */
  photo?: string | null;
  headers?: Record<string, string>;
}) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 60px 0 80px",
          background: "#26150d",
          color: "white",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", width: 580 }}>
          <div
            style={{
              fontFamily: "Display, 'Display Ext', 'Display Dots'",
              fontSize: titleSize(title),
              fontWeight: 800,
              lineHeight: 1,
              letterSpacing: "-0.03em",
              wordBreak: "break-word",
              lineClamp: 4,
            }}
          >
            {drawable(title)}
          </div>
          <div
            style={{
              fontFamily: "Text",
              marginTop: 28,
              fontSize: 42,
              fontWeight: 600,
              lineHeight: 1.25,
              color: "#ffb585",
            }}
          >
            {text}
          </div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- drawn, not a page */}
        <img src={bittenStar(photo)} width={470} height={470} alt="" />
      </div>
    ),
    { ...size, fonts, headers },
  );
}
