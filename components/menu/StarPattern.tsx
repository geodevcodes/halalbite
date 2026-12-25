/** Eight-pointed stars, as in Islamic tile work. Only decoration. */
export function StarPattern() {
  return (
    <svg
      aria-hidden
      className="absolute inset-0 size-full text-[#f2813a] opacity-25 [mask-image:linear-gradient(100deg,transparent_25%,black)]"
    >
      <defs>
        <pattern id="stars" width="64" height="64" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1">
            <rect x="17" y="17" width="30" height="30" />
            <rect x="17" y="17" width="30" height="30" transform="rotate(45 32 32)" />
            <circle cx="32" cy="32" r="8" />
            <path d="M32 0v10.8M32 53.2V64M0 32h10.8M53.2 32H64" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#stars)" />
    </svg>
  );
}
