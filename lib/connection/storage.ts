const LOW_SPACE_BYTES = 100_000_000;
const HIGH_USE = 0.8;

export const isStorageLow = ({ usage = 0, quota }: StorageEstimate): boolean =>
  !!quota && (quota - usage < LOW_SPACE_BYTES || usage / quota > HIGH_USE);

export async function checkStorage(): Promise<boolean> {
  try {
    return isStorageLow((await navigator.storage?.estimate?.()) ?? {});
  } catch {
    return false; // not supported here
  }
}
