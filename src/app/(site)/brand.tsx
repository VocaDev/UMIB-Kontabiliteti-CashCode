import Link from "next/link";

export function SiteBrand({ label, place }: { label: string; place: "header" | "footer" }) {
  const mask = `kontix-site-logo-${place}`;

  return (
    <Link className="site-brand" href="/">
      <svg viewBox="0 0 64 64" aria-hidden="true" width="29" height="29">
        <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <rect width="64" height="64" fill="white" />
          <rect x="2" y="24.5" width="42" height="4" stroke="black" strokeWidth="4" />
          <rect x="2" y="35.5" width="42" height="4" stroke="black" strokeWidth="4" />
        </mask>
        <path mask={`url(#${mask})`} d="M55 17 A25 25 0 1 0 55 47 L43 47 A17 17 0 1 1 43 17 Z" fill="currentColor" />
        <g fill="#B8891C">
          {[24.5, 35.5].map((y) => (
            <g key={y}>
              <rect x="2" y={y} width="3" height="4" rx=".5" opacity=".45" />
              <rect x="8" y={y} width="6" height="4" rx=".5" opacity=".7" />
              <rect x="17" y={y} width="27" height="4" rx=".5" />
            </g>
          ))}
        </g>
      </svg>
      {label}
    </Link>
  );
}
