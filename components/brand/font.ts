import { Bricolage_Grotesque } from "next/font/google";

/** The letters of the customer menu and of shared links, for large text. */
export const displayFont = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: "800",
  // Most screens of the POS do not use it.
  preload: false,
});
