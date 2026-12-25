/**
 * Where customers open menus. This is the address the manager is using, unless
 * the site was built with a separate one, such as a domain only for menus.
 */
export const menuOrigin = () =>
  process.env.NEXT_PUBLIC_MENU_ORIGIN?.replace(/\/+$/, "") ||
  window.location.origin;

/** A table's code carries its ID, so it stays right when it is renamed. */
export const menuLink = (slug: string, tableId?: string) =>
  `${menuOrigin()}/m/${slug}${tableId ? `?t=${tableId}` : ""}`;

/** Only this computer can open such an address. */
export const isLocalLink = (link: string) =>
  /^(localhost|127\.|\[::1\])/.test(new URL(link).hostname);
