import { ThemeToggle } from "@/components/ThemeToggle";
import { BrandPanel } from "./BrandPanel";
import { EntryLinks, MainLink } from "./EntryLinks";
import { displayFont } from "./font";

/** Shown on phones instead of the POS; globals.css decides when. */
export function LargerScreenNotice() {
  return (
    <section
      className="desktop-only-notice relative min-h-svh flex-col bg-page text-ink"
      aria-labelledby="desktop-only-title"
    >
      <BrandPanel className="h-[38svh] min-h-52" />
      <div className="flex-1 flex flex-col justify-center px-6 py-8">
        <div className="w-full max-w-md mx-auto">
          <h1
            id="desktop-only-title"
            className={`${displayFont.className} text-3xl leading-[1.05] tracking-tight text-balance`}
          >
            Larger screen required
          </h1>
          <p className="mt-3 text-base text-zinc-400 text-pretty">
            Take orders on a tablet or computer. Managers can still work from
            here.
          </p>
          <MainLink href="/manager">Open the Manager page</MainLink>
          <EntryLinks show={["activate"]} />
        </div>
      </div>
      <ThemeToggle className="absolute! top-4 right-4" />
    </section>
  );
}
