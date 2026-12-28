import Link from "next/link";
import { Bricolage_Grotesque } from "next/font/google";
import { ArrowRight, ChevronRight, LayoutDashboard, UserPlus } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { bittenStarSvg } from "@/components/opengraph-image/star";

/** The letters of the customer menu and of shared links. */
const display = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: "800",
  // Only a device that is not connected yet needs it.
  preload: false,
});

const STAR = `data:image/svg+xml,${encodeURIComponent(bittenStarSvg(null))}`;

const OTHER_WAYS = [
  {
    href: "/manager",
    icon: LayoutDashboard,
    title: "Open the Manager page",
    text: "For owners and managers",
  },
  {
    href: "/activate",
    icon: UserPlus,
    title: "Set up your account",
    text: "For new managers with a code",
  },
];

/**
 * Shown instead of the POS on a device that belongs to no restaurant yet, so
 * it is the first screen that a new restaurant sees.
 */
export function ConnectNotice() {
  return (
    <div className="h-dvh w-full overflow-y-auto bg-page text-ink flex flex-col lg:flex-row">
      {/* The same brown in dark and light, as on shared links. */}
      <div className="relative shrink-0 h-[36%] min-h-60 lg:h-auto lg:min-h-full lg:w-[46%] overflow-hidden bg-[#26150d] text-white">
        {/* eslint-disable-next-line @next/next/no-img-element -- drawn, not a photo */}
        <img
          src={STAR}
          alt=""
          className="animate-star-settle absolute max-w-none w-104 right-6 top-14 lg:w-[128%] lg:right-auto lg:left-[-36%] lg:top-[17%]"
        />
        <p
          className={`${display.className} absolute left-8 top-7 lg:left-12 lg:top-10 text-3xl lg:text-4xl tracking-tight`}
        >
          HalalBite
        </p>
      </div>

      <main className="relative flex-1 flex flex-col justify-center px-8 py-10 lg:px-16">
        <div className="w-full max-w-md mx-auto">
          <h1
            className={`${display.className} text-4xl leading-[1.05] tracking-tight text-balance`}
          >
            Connect this terminal to your restaurant
          </h1>
          <p className="mt-4 text-base text-zinc-400 text-pretty">
            You do this once. A manager signs in, or gives you a code.
          </p>
          <Link
            href="/terminal"
            className="mt-8 h-14 w-full rounded-xl bg-[#0daa2b] hover:bg-[#0c9827] text-black text-base font-bold flex items-center justify-center gap-2 transition-colors"
          >
            Connect terminal
            <ArrowRight size={18} aria-hidden />
          </Link>

          <ul className="mt-10 border-t border-line-strong divide-y divide-line-strong">
            {OTHER_WAYS.map(({ href, icon: Icon, title, text }) => (
              <li key={href}>
                <Link href={href} className="group flex items-center gap-4 py-4">
                  <Icon size={20} className="shrink-0 text-orange-400" aria-hidden />
                  <span className="flex-1">
                    <span className="block text-sm font-semibold">{title}</span>
                    <span className="block text-xs text-zinc-400">{text}</span>
                  </span>
                  <ChevronRight
                    size={18}
                    className="shrink-0 text-zinc-500 group-hover:text-ink transition-colors"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </main>
      <ThemeToggle className="absolute! top-4 right-4" />
    </div>
  );
}
