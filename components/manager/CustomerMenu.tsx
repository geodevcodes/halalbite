"use client";

import React, { useState } from "react";
import { Check, Copy, Download, ExternalLink, Printer } from "lucide-react";
import type { DiningTable, MenuPage } from "@/lib/manager/api";
import { qrImage } from "@/lib/manager/qr-code";
import { isLocalLink, menuLink, menuOrigin } from "@/lib/menu/link";
import { tableLabel } from "@/lib/menu/menu";
import { printPaper } from "@/lib/receipts/print";
import { QrCode } from "./QrCode";
import { QrPoster, QrTableCards } from "./QrSheets";
import {
  buttonClass,
  fieldClass,
  primaryClass,
  Section,
  useServerData,
  type SectionProps,
} from "./shared";

/** The menu customers open on their own phones, and the codes that lead there. */
export function CustomerMenu({ api, onExpired }: SectionProps) {
  const page = useServerData(api.menuPage, onExpired);
  const tables = useServerData(api.tables, onExpired);
  // Posters carry the newest name, also after it was changed just now.
  const settings = useServerData(api.settings, onExpired);
  const { data, error, isBusy, change, reload } = page;
  const [isSaved, setIsSaved] = useState<boolean>(false);

  return (
    <Section
      title="Customer menu"
      hint="Customers see your menu on their phones, without an app or an account. It always shows the items, photos and prices from Menu items, and what is sold out."
      error={error}
      isLoading={!data}
      onRetry={data ? undefined : reload}
    >
      {data && (
        <>
          <PageForm
            key={JSON.stringify(data)}
            page={data}
            isBusy={isBusy}
            isSaved={isSaved}
            onSave={async (next) => {
              setIsSaved(false);
              setIsSaved(await change(() => api.saveMenuPage(next)));
            }}
          />
          {data.isPublished && (
            <Codes
              restaurantName={settings.data?.restaurantName ?? api.restaurantName}
              slug={data.slug}
              tables={tables.data}
              tablesError={tables.error}
            />
          )}
        </>
      )}
    </Section>
  );
}

const panelClass =
  "rounded-lg bg-raised border border-line-strong p-4 space-y-4 text-xs";

function PageForm({
  page,
  isBusy,
  isSaved,
  onSave,
}: {
  page: MenuPage;
  isBusy: boolean;
  isSaved: boolean;
  onSave: (page: MenuPage) => Promise<void>;
}) {
  const [slug, setSlug] = useState<string>(page.slug);
  const [note, setNote] = useState<string>(page.note);
  const { isPublished } = page;
  const hasChanges = slug !== page.slug || note !== page.note;

  return (
    <form
      aria-label="Customer menu"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave({ slug, note, isPublished: true });
      }}
      className={panelClass}
    >
      <p className="flex items-center gap-2 font-semibold">
        <span
          aria-hidden
          className={`size-2.5 rounded-full ${isPublished ? "bg-emerald-500" : "bg-zinc-500"}`}
        />
        {isPublished
          ? "Online: anyone with the link can see your menu"
          : "Hidden: customers cannot see your menu yet"}
      </p>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>Address of your menu</span>
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs">
            {menuOrigin().replace(/^https?:\/\//, "")}/m/
          </span>
          <input
            value={slug}
            onChange={(event) =>
              setSlug(event.target.value.toLowerCase().replace(/\s+/g, "-"))
            }
            required
            minLength={3}
            maxLength={40}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            title="Small letters and digits, with single hyphens between words"
            autoCapitalize="none"
            spellCheck={false}
            aria-label="Address of your menu"
            className={`${fieldClass} flex-1 min-w-40`}
          />
        </span>
        {isPublished && slug !== page.slug && (
          <span className="block text-zinc-300">
            Codes you already printed will keep working.
          </span>
        )}
      </label>
      <label className="block space-y-1 text-[11px] text-zinc-400">
        <span>Message at the top, such as your opening hours (optional)</span>
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={2}
          maxLength={200}
          className={`${fieldClass} w-full h-auto py-2`}
        />
      </label>
      <p className="text-[11px] text-zinc-400">
        The restaurant&apos;s name, address and phone number come from Settings.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {(!isPublished || hasChanges) && (
          <button type="submit" disabled={isBusy} className={primaryClass}>
            {isPublished ? "Save changes" : "Put the menu online"}
          </button>
        )}
        {isPublished && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void onSave({ ...page, isPublished: false })}
            className={buttonClass}
          >
            Hide the menu
          </button>
        )}
        {isSaved && !hasChanges && (
          <p role="status" className="text-emerald-400">
            Saved. Customers see it within a minute.
          </p>
        )}
      </div>
    </form>
  );
}

function Codes({
  restaurantName,
  slug,
  tables,
  tablesError,
}: {
  restaurantName: string;
  slug: string;
  tables: DiningTable[] | null;
  tablesError: string | null;
}) {
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** Tables left out of the print. New tables are in it by themselves. */
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const link = menuLink(slug);
  const chosen = (tables ?? []).filter(({ id }) => !skipped.has(id));

  const handleCopy = async () => {
    setProblem(null);
    try {
      await navigator.clipboard.writeText(link);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2_000);
    } catch {
      setProblem("The link could not be copied. Select it and copy it yourself.");
    }
  };

  const handleDownload = async () => {
    setProblem(null);
    try {
      const url = URL.createObjectURL(await qrImage(link));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `menu-qr-${slug}.png`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setProblem("The picture could not be made. Print the code instead.");
    }
  };

  const toggle = (id: string) =>
    setSkipped((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const withIcon = "flex items-center gap-1.5";
  return (
    <>
      {isLocalLink(link) && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-300">
          This is the test version on this computer. Codes made here do not work
          on phones. Print them from the online POS.
        </p>
      )}
      <section aria-label="Link and QR code" className={panelClass}>
        <h3 className="text-sm font-bold">Link and QR code</h3>
        <div className="flex flex-wrap items-center gap-5">
          <QrCode text={link} className="size-40 shrink-0 rounded-lg" />
          <div className="flex-1 min-w-52 space-y-3">
            <p data-testid="menu-link" className="font-semibold break-all select-text">
              {link}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className={`${buttonClass} ${withIcon}`}
              >
                {isCopied ? <Check size={14} /> : <Copy size={14} />}
                {isCopied ? "Copied" : "Copy link"}
              </button>
              <a
                href={link}
                target="_blank"
                rel="noreferrer"
                className={`${buttonClass} ${withIcon}`}
              >
                <ExternalLink size={14} /> Open menu
              </a>
              <button
                type="button"
                onClick={() => void handleDownload()}
                className={`${buttonClass} ${withIcon}`}
              >
                <Download size={14} /> Download QR code
              </button>
              <button
                type="button"
                onClick={() =>
                  printPaper(<QrPoster restaurantName={restaurantName} link={link} />)
                }
                className={`${buttonClass} ${withIcon}`}
              >
                <Printer size={14} /> Print poster
              </button>
            </div>
          </div>
        </div>
        {problem && (
          <p role="alert" className="text-red-400">
            {problem}
          </p>
        )}
        <p className="text-zinc-400">
          Share the link on WhatsApp, Instagram or Google. Put the poster at the
          door or the counter.
        </p>
      </section>

      <section aria-label="Table cards" className={panelClass}>
        <div className="space-y-1">
          <h3 className="text-sm font-bold">Table cards</h3>
          <p className="text-zinc-400">
            Each table gets its own code, and its name shows on the customer&apos;s
            phone. Six cards fit on one A4 page. Choose an A4 printer, not the
            receipt printer.
          </p>
        </div>
        {!tables && (
          <p className={tablesError ? "text-red-400" : "text-zinc-500"}>
            {tablesError ?? "Loading..."}
          </p>
        )}
        {tables?.length === 0 && (
          <p className="text-zinc-400">Add your tables under Tables first.</p>
        )}
        {tables && tables.length > 0 && (
          <>
            <div className="flex flex-wrap gap-2 max-h-52 overflow-y-auto">
              {tables.map(({ id, name }) => (
                <label
                  key={id}
                  className="flex items-center gap-2 rounded-lg border border-line-strong bg-control px-3 py-2 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={!skipped.has(id)}
                    onChange={() => toggle(id)}
                    className="accent-orange-600"
                  />
                  {name}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={chosen.length === 0}
                onClick={() =>
                  printPaper(
                    <QrTableCards
                      restaurantName={restaurantName}
                      cards={chosen.map(({ id, name }) => ({
                        link: menuLink(slug, id),
                        tableName: tableLabel(name),
                      }))}
                    />,
                  )
                }
                className={`${primaryClass} ${withIcon}`}
              >
                <Printer size={14} />
                {chosen.length === 1 ? "Print 1 card" : `Print ${chosen.length} cards`}
              </button>
              <button
                type="button"
                onClick={() =>
                  setSkipped(
                    chosen.length > 0 ? new Set(tables.map(({ id }) => id)) : new Set(),
                  )
                }
                className={buttonClass}
              >
                {chosen.length > 0 ? "Choose none" : "Choose all"}
              </button>
            </div>
          </>
        )}
      </section>
    </>
  );
}
