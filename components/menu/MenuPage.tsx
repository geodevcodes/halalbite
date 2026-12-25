"use client";

import { useDeferredValue, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Phone, Search, X } from "lucide-react";
import {
  digitsOf,
  formatPrice,
  searchMenu,
  tableLabel,
  type CustomerMenu,
  type Dish,
} from "@/lib/menu/menu";
import { DishCard } from "./DishCard";
import { DishDetails } from "./DishDetails";
import { StarPattern } from "./StarPattern";

/** Returning to the page after this long loads what changed meanwhile. */
const REFRESH_AFTER_MS = 60_000;

export function MenuPage({
  menu,
  tableName,
}: {
  menu: CustomerMenu;
  /** Set when the code on a table was scanned. */
  tableName: string | null;
}) {
  const [query, setQuery] = useState("");
  const [openDish, setOpenDish] = useState<Dish | null>(null);
  const sections = searchMenu(menu.categories, useDeferredValue(query));
  const isSearching = query.trim() !== "";
  const current = useCurrentSection(isSearching);
  const price = (minor: number) => formatPrice(minor, menu.currency);
  const found = sections.reduce((sum, { items }) => sum + items.length, 0);
  useRefreshOnReturn();

  return (
    <>
      <header className="relative overflow-hidden bg-cocoa text-white">
        <StarPattern />
        <div className="relative mx-auto max-w-5xl px-5 pt-[calc(env(safe-area-inset-top)+2.5rem)] pb-8 space-y-4">
          {tableName && (
            <p className="inline-block rounded-full bg-[#ff9554] px-3.5 py-1 text-sm font-semibold text-[#231108]">
              {tableLabel(tableName)}
            </p>
          )}
          <h1 className="font-display text-[clamp(2.25rem,11vw,4rem)] font-extrabold leading-[0.95] tracking-tight text-balance break-words">
            {menu.name}
          </h1>
          {menu.note && (
            <p className="max-w-prose whitespace-pre-line text-[#f3dfd0]">{menu.note}</p>
          )}
          {(menu.address || menu.phone) && (
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              {menu.address && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${menu.name}, ${menu.address}`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-11 items-center gap-2 underline decoration-white/40 underline-offset-4"
                >
                  <MapPin size={16} className="shrink-0" aria-hidden />
                  {menu.address}
                </a>
              )}
              {menu.phone && (
                <a
                  href={`tel:${digitsOf(menu.phone)}`}
                  className="flex min-h-11 items-center gap-2 underline decoration-white/40 underline-offset-4"
                >
                  <Phone size={16} className="shrink-0" aria-hidden />
                  {menu.phone}
                </a>
              )}
            </div>
          )}
        </div>
      </header>

      {menu.categories.length === 0 ? (
        <p className="p-12 text-center text-muted">
          The menu is being prepared. Please ask the staff.
        </p>
      ) : (
        <>
          <div className="sticky top-0 z-10 bg-paper border-b border-line">
            <div className="mx-auto max-w-5xl pt-3">
              <div className="relative mx-4">
                <Search
                  size={18}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-muted"
                  aria-hidden
                />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search the menu"
                  aria-label="Search the menu"
                  enterKeyHint="search"
                  className="h-12 w-full rounded-full bg-sunken pl-11 pr-12 text-base placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear the search"
                    className="absolute right-0.5 top-0.5 grid size-11 place-items-center rounded-full text-muted cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                )}
              </div>
              {isSearching ? (
                <p role="status" className="px-5 py-3.5 text-sm text-muted">
                  {found === 0 ? "Nothing found" : `${found} ${found === 1 ? "dish" : "dishes"} found`}
                </p>
              ) : (
                <CategoryBar categories={menu.categories} current={current} />
              )}
            </div>
          </div>

          <main className="mx-auto max-w-5xl px-4 pb-12">
            {sections.length === 0 && (
              <div className="py-16 text-center space-y-4">
                <p className="text-muted">No dish matches “{query.trim()}”.</p>
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="h-11 rounded-full bg-accent px-5 font-semibold text-on-accent cursor-pointer"
                >
                  Show the whole menu
                </button>
              </div>
            )}
            {sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                aria-label={section.name}
                className="scroll-mt-30 pt-8"
              >
                <h2 className="mb-3 px-1 font-display text-2xl font-extrabold tracking-tight">
                  {section.name}
                </h2>
                <ul className="grid gap-3 md:grid-cols-2">
                  {section.items.map((dish) => (
                    <DishCard
                      key={dish.id}
                      dish={dish}
                      price={price(dish.priceMinor)}
                      onOpen={() => setOpenDish(dish)}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </main>
        </>
      )}

      <footer className="border-t border-line px-5 pt-6 pb-[calc(env(safe-area-inset-bottom)+2rem)] text-center text-sm text-muted space-y-1">
        {menu.addedTaxBps > 0 && (
          <p>{menu.addedTaxBps / 100}% tax is added to these prices.</p>
        )}
        <p>To order, please speak to the staff.</p>
        <p>Menu by HalalBite</p>
      </footer>

      <DishDetails
        dish={openDish}
        price={openDish ? price(openDish.priceMinor) : ""}
        onClose={() => setOpenDish(null)}
      />
    </>
  );
}

function CategoryBar({
  categories,
  current,
}: {
  categories: CustomerMenu["categories"];
  current: string | null;
}) {
  const bar = useRef<HTMLElement>(null);
  const currentId = current ?? categories[0].id;

  // Keeps the marked name in view. Only the bar moves, never the page.
  useEffect(() => {
    const link = bar.current?.querySelector<HTMLElement>("[aria-current]");
    if (!bar.current || !link) return;
    bar.current.scrollTo({
      left: link.offsetLeft - (bar.current.clientWidth - link.offsetWidth) / 2,
      behavior: "smooth",
    });
  }, [currentId]);

  return (
    <nav
      ref={bar}
      aria-label="Categories"
      className="no-scrollbar relative flex gap-1 overflow-x-auto px-4 py-1.5"
    >
      {categories.map(({ id, name }) => (
        <a
          key={id}
          href={`#${id}`}
          aria-current={id === currentId ? "true" : undefined}
          onClick={(event) => {
            // Without this every tap would add a step to the Back button.
            event.preventDefault();
            document.getElementById(id)?.scrollIntoView();
          }}
          className={`flex h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap ${
            id === currentId ? "bg-accent-soft text-accent" : "text-muted"
          }`}
        >
          {name}
        </a>
      ))}
    </nav>
  );
}

/** The section at the top of the screen, below the bar. */
function useCurrentSection(isPaused: boolean): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    if (isPaused) return;
    const update = () => {
      const sections = [...document.querySelectorAll<HTMLElement>("main section[id]")];
      const isAtEnd =
        window.scrollY > 0 &&
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const passed = sections.filter((s) => s.getBoundingClientRect().top <= 140);
      setCurrent((isAtEnd ? sections.at(-1) : (passed.at(-1) ?? sections[0]))?.id ?? null);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [isPaused]);
  return current;
}

function useRefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    let loadedAt = Date.now();
    const handle = () => {
      if (document.visibilityState !== "visible") return;
      if (!navigator.onLine || Date.now() - loadedAt < REFRESH_AFTER_MS) return;
      loadedAt = Date.now();
      router.refresh();
    };
    document.addEventListener("visibilitychange", handle);
    return () => document.removeEventListener("visibilitychange", handle);
  }, [router]);
}
