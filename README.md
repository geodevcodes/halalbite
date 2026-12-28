This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/(pos)/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Offline app shell

The POS can be installed and opens without internet after one successful visit online.

- `pwa/service-worker.js` is the worker template. `npm run build` fills in the list of pages and files and writes `public/sw.js` (generated, not committed). Always build with `npm run build`; `next build` alone does not update the worker.
- Every page that Next.js renders fully at build time is stored automatically. Pages rendered per request, and all API calls, always use the network. The only thing stored later is product photos (see below).
- Each build has its own cache. A new version downloads in the background and waits until the cashier chooses **Update now**, or until every POS window is closed.
- The worker never touches IndexedDB, so updates cannot delete local data.
- Browsers only allow service workers on `https://` addresses and on `localhost`.
- `npm run dev` does not use the offline worker, and removes one left over from a production run on the same port.

**Sales are saved on the terminal first and sent to the server when it can be reached.** Until a sale is sent, this browser holds the only copy: do not clear its data while anything is "not sent yet".

### Try it

1. `npm run build && npm run start`, then open http://localhost:3000 in Chrome.
2. Wait for "HalalBite can now open without internet."
3. Stop the server with Ctrl+C and refresh. Every screen still opens.

## Menu and tables on the terminal

The menu comes only from the restaurant's database; the POS has no menu of its own. Until a browser is connected to a restaurant, Quick Sales asks to connect it. A manager connects it once under **Terminal** on the home screen, by signing in or with a code from the Manager page. After that, Quick Sales and Rooms read the menu and tables from the browser's own database (IndexedDB, through Dexie) and never wait for the network.

- `lib/db/pos-db.ts` is the database schema. Add a new version to change it; never edit a released one.
- `lib/catalog/sync.ts` asks the server only for changes since the last one it has: at start, when the connection returns, when the window becomes visible, and every 30 seconds. The same answer brings the current stock and the other terminals' open tables.
- `lib/catalog/store.ts` saves each answer completely or not at all, and ignores answers older than what is stored.
- Managers change the menu under **Menu Items** and **Category** on the home screen (`components/manager/MenuItems.tsx` and `Categories.tsx`). This needs a connection, and reaches every terminal with its next check.
- `lib/manager/photo.ts` makes a chosen photo smaller in the browser. The server stores it in Cloudinary, which has to be set up there, and the product keeps its address.
- Photos are kept in their own cache by `lib/catalog/images.ts`. The image host must allow cross-origin requests; otherwise the photo is only shown online.
- The terminal's credential is an HttpOnly cookie. Passwords and tokens are never stored where page scripts can read them.

The browser calls `/api/v1` on this site, and Next.js forwards it to the backend. Set `API_ORIGIN` (for example `https://api.example.com`, without a path) **when building**. The default is `http://localhost:8081`.

To run everything locally, start `npm run dev:local` in `halalbite-server` and `npm run dev` here. The local owner account is in the server's `.env.example`.

## Orders, payments and cashiers

A connected terminal asks for a cashier PIN, and saves every order in its own database, online or offline.

- `lib/orders/store.ts` is the only place that writes sales. An order, its items, its payment and the operations for the server are stored in one transaction: all of it or none. The confirmation appears only after that.
- `lib/orders/totals.ts` calculates every total in whole kobo: discount first, then tax. A saved order keeps its prices and tax rate when the menu or settings change.
- Order numbers are the terminal's number and its own count, such as `2-15`, so two terminals never share one.
- `syncQueue` lists what the server still has to be told. Each operation has its own ID and a full copy of what was saved.
- Cash is confirmed immediately. Nothing connects the POS to a payment provider yet, so for card, POS terminal and transfer payments the cashier checks the card machine or bank account and presses **Confirm Payment**. That counts as paid at once, with their name on record. **Not received yet** saves the order as **not confirmed**, which blocks a second payment until the cashier or a manager records how it ended.
- `lib/session` handles sign-in. A session ends after 30 minutes without use or 12 hours; five wrong PINs lock sign-in for a minute, then longer. Locking keeps the open ticket.
- PINs are stored only as slow hashes, but a short PIN can still be guessed by someone who copies the browser's data. A PIN identifies a cashier on a terminal and gives no access to the server, except to change that person's own details.
- The signed-in cashier can change their own name and PIN under **Terminal**, with the PIN they use now (`lib/session/own-details.ts`). This needs a connection, because the server makes sure that no two people share a PIN. Someone who forgot their PIN gets a new one from a manager, under **Cashiers**.

### Sending sales

`lib/sync/engine.ts` sends the queue in order, and `components/sync/SalesSync.tsx` starts it: when the POS opens, after every sale, when the connection returns, when a tab is shown again, and every 30 seconds. After a failure it waits 2 seconds, then longer, up to 30 seconds.

- An operation counts as sent only when the server's answer names it. If the answer gets lost, the same operation is sent again and the server returns its first answer, so nothing is stored twice.
- One window sends at a time (Web Locks). Operations left in `PROCESSING` by a crash are sent again.
- A refused operation becomes `FAILED` and holds back later changes to the same order, but no other sales. **Terminal** shows the reason and a retry button. Unsent sales can never be deleted there.
- `REQUIRES_RECONCILIATION` means the server stored the sale and flagged something, such as a wrong price, for a manager.
- A terminal that was disconnected keeps its sales and sends them after a manager reconnects it.

### Stock

Only products that a manager has counted are tracked; the others show no stock. The server keeps the real stock, and a terminal shows an estimate:

- `lib/inventory/stock.ts` takes the server's last figure and subtracts what was sold here and not yet accepted (`inventoryMovements`). The server's figure itself is never edited on a terminal, and an older figure never replaces a newer one.
- Movements are saved in the same transaction as the order. They are not sent: the server works out its own from the order.
- Terminals that are offline cannot see each other's sales, so together they can sell more than there is. The server accepts those sales, because they already happened, and flags them.
- The setting `negativeStockPolicy` decides what a terminal does when its own estimate runs out: `ALLOW` says nothing, `WARN` shows a warning, `BLOCK` refuses to save.

### Tables on several terminals

Rooms shows tables taken on other terminals, as last reported. An order can only be changed on the terminal that made it. When two terminals gave the same table to different guests, both orders are kept, the table turns blue with "2 orders", and either order can be moved to a free table there.

### Receipts

Receipts, unpaid bills and kitchen orders are built from the order stored on the terminal (`lib/receipts`), so printing needs no internet. Printing goes through the browser and works with any printer installed on the computer. Choose the receipt printer and 80 mm paper once in Chrome's print dialog.

- Paper says **PAID** only for a confirmed payment. Otherwise it is a bill that says **NOT PAID** or **NOT CONFIRMED**.
- `printJobs` records each attempt, separately from the order and its payment. A failed print changes neither. A browser cannot tell whether paper came out, so the POS asks; what did not print is listed in Order Summary.
- Later prints are marked **COPY 2**, **COPY 3** and so on.
- To print without the dialog, start Chrome with `--kiosk-printing`. Direct ESC/POS printing is not built.

### Connection

The indicator in every POS header shows **Online**, **Offline**, **Syncing** or **Sync problem**, and opens a summary with a **Sync now** button. `lib/connection/status.ts` asks the server's `/health/ready` every 15 seconds instead of trusting `navigator.onLine`. It also warns when disk space runs low.

### Manager page

**Manager** (`/manager`) needs a connection and a manager's email and password. It opens on any device, also a phone, and does not make that device a terminal: it only talks to the server, so its tabs must not read the terminal's own database. On a connected terminal it accepts only that restaurant's managers. The sign-in is kept in memory only and ends when the page is left or after 10 minutes without use. `components/manager/ManagerNav.tsx` lists its parts: a side menu on tablets and computers, a list that opens one part at a time on phones. The browser's back button moves between parts. There a manager can:

- look at flagged sales and mark them as checked;
- settle card and transfer payments that cashiers saved as not received yet. Confirming needs the transaction number from the slip or bank record. Nothing is charged there;
- see double-booked tables, count stock, read its history, and see what each terminal sent;
- set the text on receipts and what happens when stock runs out;
- add, rename and delete cashiers and change their PIN, under **Cashiers**;
- add, rename and delete terminals, under **Terminals**.

No screen can delete a sale that was not sent.

**Managers** is only shown to the owner. It adds managers by name and email and shows a code that works once, for 24 hours, with a button to send the invitation. The new manager opens `/activate`, which also works on a phone, and chooses a password, and a PIN for the PIN screen of the terminals. The owner, and managers from before there were PINs, choose theirs under **My PIN**. The PIN opens the POS; the Manager pages always ask for the password. The restaurant's name is changed under **Settings**. Removing a manager ends their access at once, but not that of the terminals they connected. The owner's own account is made on the server; see its README.

**Adding a terminal** shows a code that works once, for one hour. On the new device, open **Terminal**, choose **Connection code** and type it, so nobody has to enter a manager's password there. A manager can also sign in on the new device instead.

**Deleting a terminal** cuts it off. Its past sales stay in the reports. Sales it had not sent stay on it, and are sent once the same browser is connected again.

### Kitchen

**Kitchen** shows the orders of every terminal: all unpaid ones and those of the last 24 hours, oldest first. Open it on a tablet of its own after connecting that tablet under **Terminal**. It asks for no PIN, so that it can stay on all day, and therefore shows no prices or phone numbers.

- `lib/kitchen/store.ts` saves each step (start, done, recall, a plated item) on the device first. Steps never change the order or its payment.
- `lib/kitchen/run.ts` exchanges steps and orders with the server every 10 seconds while the screen is open. Offline, the screen keeps the orders it had and this terminal's own new ones; it cannot see what other terminals sell until the server is back.
- When two screens disagree, the server keeps whichever is further along. Only a recall from an up-to-date screen moves an order back.
- A dish added to a finished order brings it back with only what is still to be made.

### Customer menu

`/m/<address>` is what customers open with a link or a QR code. It shares no code with the POS except the project: `app/(menu)` has its own layout and style sheet, and loads no database, sync or service worker. It follows the phone's light or dark mode.

- The page is made by the site's own server from `GET /menus/:slug`, so `API_ORIGIN` must also be set while the site runs, not only when it is built. A change shows within about half a minute.
- **Manager, Customer menu** publishes or hides it, sets its address, and makes the link, the QR code, a poster and a card for each table. A table's code ends in `?t=` and the table's ID.
- Codes contain the address the manager's browser is using. To use another one, such as a domain only for menus, set `NEXT_PUBLIC_MENU_ORIGIN` (for example `https://menu.example.com`) and build again. Printed codes work as long as their old address still leads to this site.

### Dashboard

After the cashier PIN, **Dashboard** shows the sales of this terminal, also offline. **All terminals** needs a connection and a manager's sign-in. A sale counts once it is paid, on the day the order was made. `lib/reports/sales-report.ts` must stay equal to `src/reports/sales-report.ts` in the server.

### Transactions and Sales Report

Both show this terminal's own records after the cashier PIN, also offline. **All terminals** needs a connection and a manager's sign-in. One look covers at most 31 days.

- **Transactions** lists payments by when they were made. Only confirmed ones are **Paid**; the rest are **Not confirmed** or **Failed**. A receipt can be printed again on the terminal that made the order. `lib/transactions/transactions.ts` filters and searches the same way as `payments.service.ts` in the server.
- **Sales Report** uses the same figures as the Dashboard, so an order counts on the day it was made. **Print** puts it on the receipt printer.

### Cash drawers, X Report and Z Report

Every cashier answers for their own cash drawer on the terminal they use.

- **Start:** the cashier enters the cash in the drawer, under **X Report**. Forgetting it never stops a sale: the first payment opens the drawer, and the start is asked for at the latest when it is counted.
- **X Report** shows the cashier's own sales and cash so far. Looking at it changes nothing. **Whole restaurant** needs a connection and a manager's sign-in.
- **Count and close my drawer** compares the counted cash with the start and the cash sales. It works offline. A count can never be changed. Someone who signs in with a manager's PIN can also count the other drawers on that terminal.
- **Z Report** closes the day and needs a connection and a manager's sign-in. It adds up the counted drawers of all terminals, gets the next number and is kept for good. Drawers that are still open wait for the next one. **Count it here** is for a drawer whose terminal is broken or lost.
- A sale is in exactly one Z Report. One that arrives late goes into the next, and is named there.

`lib/drawers/store.ts` saves a drawer and its message to the server together. Payments carry the drawer's ID. `lib/reports/day-report.ts` must stay equal to `src/drawers/day-report.ts` in the server.

## Tests

The tests use the real backend with an empty local database, from `../halalbite-server` (or `HALALBITE_SERVER_DIR`). Run `npm run build` in both projects, then `npm run test:e2e` here. They run in your installed Chrome and take the server away for real instead of simulating it.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Screen sizes

The POS works from 600 px wide: tablets held either way, touch terminals and
desktops. Below 1024 px, Quick Sales shows the categories as a strip above the
menu. Phones see a notice instead.

## Light and dark mode

The sun or moon button in every header switches the mode. Each device remembers
its own choice, also offline; a new device starts dark.

Colours that differ between the modes are named in `app/(pos)/globals.css` (`bg-card`,
`text-ink`, `border-line` and so on). Use those names in components instead of
fixed colours. `tests/e2e/theme.spec.ts` checks that light mode text is readable.

## Search engines and shared links

`lib/seo.ts` has the name, description and public address of the site. Until there is a domain, that is `halalbite-pos.vercel.app`. Vercel supplies the domain (`VERCEL_PROJECT_PRODUCTION_URL`), so after a new one is connected and the site is deployed again, links, `robots.txt` and `sitemap.xml` use it. `NEXT_PUBLIC_SITE_URL` overrides it.

- Only the start page and the customer menus may appear in search results. All other pages are for staff and say `noindex`, which new POS pages do by themselves. A page's title gets `| HalalBite POS` added.
- Every menu has its own title, picture and dishes for search engines. The addresses in the codes on tables all count as the same menu.
- `components/opengraph-image/` draws the picture that comes with a shared link: a star with a bite taken out, filled with the first photo on a restaurant's menu. The menu's picture is kept for an hour. WhatsApp and Facebook keep their own copy for longer.
- The fonts in `assets/fonts` are for these pictures only.

## Deploy on Vercel

The site is the Vercel project `halalbite`, at https://halalbite-pos.vercel.app.
A push to `main` deploys it.

`API_ORIGIN` must be set to the server's address. The browser only ever calls
the POS's own address, which passes `/api/v1` on to the server. The value is
read during the build, so redeploy after changing it.

On Vercel, `pwa/vercel-adapter.mjs` writes `public/sw.js` before the site's
files are collected.
