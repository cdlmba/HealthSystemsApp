type LogoProps = { className?: string };

// Safe Diner mark: a shield with a fork, matching public/icon.svg.
export default function Logo({ className }: LogoProps) {
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden="true">
      <rect width="512" height="512" rx="112" fill="#c2410c" />
      <path
        d="M256 88 400 140v108c0 92-60 156-144 176-84-20-144-84-144-176V140z"
        fill="#fff7ed"
      />
      <path
        d="M216 160v84c0 18 12 30 28 34v94h24v-94c16-4 28-16 28-34v-84h-18v76h-14v-76h-16v76h-14v-76z"
        fill="#c2410c"
      />
    </svg>
  );
}
