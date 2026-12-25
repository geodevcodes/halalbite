/** The outline of the menu while it is on its way. */
export function MenuLoading() {
  return (
    <div role="status" aria-label="Loading the menu">
      <div className="h-56 bg-cocoa" />
      <div className="mx-auto max-w-5xl px-4 py-6 space-y-4 animate-pulse">
        <div className="h-12 rounded-full bg-sunken" />
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="h-32 rounded-2xl bg-sunken" />
        ))}
      </div>
    </div>
  );
}
