import Link from "next/link";
import { ArrowRight, ChevronRight, LayoutDashboard, UserPlus } from "lucide-react";

/** The one thing most people come to the screen for. */
export function MainLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="mt-8 h-14 w-full rounded-xl bg-[#0daa2b] hover:bg-[#0c9827] text-black text-base font-bold flex items-center justify-center gap-2 transition-colors"
    >
      {children}
      <ArrowRight size={18} aria-hidden />
    </Link>
  );
}

const ENTRIES = {
  manager: {
    href: "/manager",
    icon: LayoutDashboard,
    title: "Open the Manager page",
    text: "For owners and managers",
  },
  activate: {
    href: "/activate",
    icon: UserPlus,
    title: "Set up your account",
    text: "For new managers with a code",
  },
};

/** The other ways in, as quiet rows under the main button. */
export function EntryLinks({ show }: { show: (keyof typeof ENTRIES)[] }) {
  return (
    <ul className="mt-10 border-t border-line-strong divide-y divide-line-strong">
      {show.map((name) => {
        const { href, icon: Icon, title, text } = ENTRIES[name];
        return (
          <li key={name}>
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
        );
      })}
    </ul>
  );
}
