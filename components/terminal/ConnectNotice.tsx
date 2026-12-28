import { BrandPanel } from "@/components/brand/BrandPanel";
import { EntryLinks, MainLink } from "@/components/brand/EntryLinks";
import { displayFont } from "@/components/brand/font";
import { ThemeToggle } from "@/components/ThemeToggle";

/**
 * Shown instead of the POS on a device that belongs to no restaurant yet, so
 * it is the first screen that a new restaurant sees.
 */
export function ConnectNotice() {
  return (
    <div className="h-dvh w-full overflow-y-auto bg-page text-ink flex flex-col lg:flex-row">
      <BrandPanel className="h-[36%] min-h-60 lg:h-auto lg:min-h-full lg:w-[46%]" />
      <main className="relative flex-1 flex flex-col justify-center px-8 py-10 lg:px-16">
        <div className="w-full max-w-md mx-auto">
          <h1
            className={`${displayFont.className} text-4xl leading-[1.05] tracking-tight text-balance`}
          >
            Connect this terminal to your restaurant
          </h1>
          <p className="mt-4 text-base text-zinc-400 text-pretty">
            You do this once. A manager signs in, or gives you a code.
          </p>
          <MainLink href="/terminal">Connect terminal</MainLink>
          <EntryLinks show={["manager", "activate"]} />
        </div>
      </main>
      <ThemeToggle className="absolute! top-4 right-4" />
    </div>
  );
}
