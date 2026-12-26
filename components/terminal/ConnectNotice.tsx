import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";

/** Shown instead of the POS on a device that belongs to no restaurant yet. */
export function ConnectNotice() {
  return (
    <div className="h-dvh w-full bg-page flex flex-col items-center justify-center gap-4 p-6 text-center text-xs text-zinc-400">
      <ThemeToggle className="absolute! top-3 right-3" />
      <h1 className="text-lg font-bold text-ink">
        Connect this terminal to your restaurant
      </h1>
      <p className="max-w-sm">
        The owner or a manager signs in on this device once, or gives you a
        connection code. After that you open the POS with your PIN.
      </p>
      <Link
        href="/terminal"
        className="px-5 py-2.5 rounded-lg bg-[#0daa2b] hover:bg-[#0c9827] text-black font-bold"
      >
        Connect terminal
      </Link>
      <p>
        Owner or manager, and not selling here?{" "}
        <Link href="/manager" className="text-orange-400 font-semibold">
          Open the Manager page
        </Link>
      </p>
      <p>
        New manager?{" "}
        <Link href="/activate" className="text-orange-400 font-semibold">
          Set up your account
        </Link>
      </p>
    </div>
  );
}
