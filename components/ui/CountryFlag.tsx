import { cn } from "@/lib/utils";

/**
 * Small inline-SVG flag + short tag (UK / US / CA …) for a study-abroad destination.
 * Inline SVG instead of flag emoji because Windows doesn't render flag emoji.
 * Accepts the country name ("UK", "Canada") or ISO code ("GB", "CA").
 */

type Code = "GB" | "US" | "CA" | "AU" | "NZ" | "KR" | "JP" | "DE" | "FI" | "DK";

const BY_NAME: Record<string, Code> = {
  uk: "GB", gb: "GB", "united kingdom": "GB", england: "GB", britain: "GB", "great britain": "GB",
  usa: "US", us: "US", "united states": "US", "united states of america": "US", america: "US",
  canada: "CA", ca: "CA",
  australia: "AU", au: "AU",
  "new zealand": "NZ", nz: "NZ",
  "south korea": "KR", korea: "KR", kr: "KR",
  japan: "JP", jp: "JP",
  germany: "DE", de: "DE",
  finland: "FI", fi: "FI",
  denmark: "DK", dk: "DK",
};

/** Tag text shown next to the flag. */
const TAG: Record<Code, string> = { GB: "UK", US: "USA", CA: "CA", AU: "AU", NZ: "NZ", KR: "KR", JP: "JP", DE: "DE", FI: "FI", DK: "DK" };

export function countryCode(country?: string | null): Code | null {
  if (!country) return null;
  return BY_NAME[country.trim().toLowerCase()] ?? null;
}

function Union({ x = 0, y = 0, w = 60, h = 30 }: { x?: number; y?: number; w?: number; h?: number }) {
  return (
    <svg x={x} y={y} width={w} height={h} viewBox="0 0 60 30" preserveAspectRatio="none">
      <rect width="60" height="30" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#C8102E" strokeWidth="2" />
      <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
      <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
    </svg>
  );
}

/** Explicit size on every root svg so it can never stretch. */
const S = { width: 16, height: 11, style: { display: "block" } } as const;

function Flag({ code }: { code: Code }) {
  switch (code) {
    case "GB":
      return <svg viewBox="0 0 60 30" preserveAspectRatio="none" {...S}><Union /></svg>;
    case "US":
      return (
        <svg viewBox="0 0 38 20" preserveAspectRatio="none" {...S}>
          <rect width="38" height="20" fill="#fff" />
          {Array.from({ length: 7 }).map((_, i) => (
            <rect key={i} y={(i * 2 * 20) / 13} width="38" height={20 / 13} fill="#B22234" />
          ))}
          <rect width="15.2" height={(7 * 20) / 13} fill="#3C3B6E" />
          {[2.5, 6.3, 10.1, 13].map((cx) =>
            [2.2, 5.4, 8.6].map((cy) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="0.8" fill="#fff" />),
          )}
        </svg>
      );
    case "CA":
      return (
        <svg viewBox="0 0 40 20" preserveAspectRatio="none" {...S}>
          <rect width="40" height="20" fill="#fff" />
          <rect width="10" height="20" fill="#D52B1E" />
          <rect x="30" width="10" height="20" fill="#D52B1E" />
          <polygon
            fill="#D52B1E"
            points="20,4 21,6 22.2,5.4 21.8,8 23.4,6.6 23.8,7.6 25.4,7.3 24.9,8.9 25.7,9.3 23.1,11.3 23.4,12.2 20.3,11.8 20.3,14.5 19.7,14.5 19.7,11.8 16.6,12.2 16.9,11.3 14.3,9.3 15.1,8.9 14.6,7.3 16.2,7.6 16.6,6.6 18.2,8 17.8,5.4 19,6"
          />
        </svg>
      );
    case "AU":
    case "NZ": {
      const star = code === "AU" ? "#fff" : "#C8102E";
      return (
        <svg viewBox="0 0 60 30" preserveAspectRatio="none" {...S}>
          <rect width="60" height="30" fill="#012169" />
          <Union w={30} h={15} />
          {code === "AU" && <circle cx="15" cy="23" r="2.6" fill="#fff" />}
          {[[45, 7], [39, 14], [51, 13], [45, 25]].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.8" fill={star} stroke={code === "NZ" ? "#fff" : "none"} strokeWidth="0.6" />
          ))}
        </svg>
      );
    }
    case "KR":
      return (
        <svg viewBox="0 0 30 20" preserveAspectRatio="none" {...S}>
          <rect width="30" height="20" fill="#fff" />
          <circle cx="15" cy="10" r="5" fill="#0047A0" />
          <path d="M10,10 a5,5 0 0 1 10,0 a2.5,2.5 0 0 1 -5,0 a2.5,2.5 0 0 0 -5,0" fill="#CD2E3A" />
          {[[5.5, 4.5], [24.5, 4.5], [5.5, 15.5], [24.5, 15.5]].map(([x, y]) => (
            <rect key={`${x}-${y}`} x={x - 1.6} y={y - 1.2} width="3.2" height="2.4" fill="#000" />
          ))}
        </svg>
      );
    case "JP":
      return (
        <svg viewBox="0 0 30 20" preserveAspectRatio="none" {...S}>
          <rect width="30" height="20" fill="#fff" />
          <circle cx="15" cy="10" r="6" fill="#BC002D" />
        </svg>
      );
    case "DE":
      return (
        <svg viewBox="0 0 5 3" preserveAspectRatio="none" {...S}>
          <rect width="5" height="1" fill="#000" />
          <rect y="1" width="5" height="1" fill="#DD0000" />
          <rect y="2" width="5" height="1" fill="#FFCE00" />
        </svg>
      );
    case "FI":
      return (
        <svg viewBox="0 0 18 11" preserveAspectRatio="none" {...S}>
          <rect width="18" height="11" fill="#fff" />
          <rect x="5" width="3" height="11" fill="#002F6C" />
          <rect y="4" width="18" height="3" fill="#002F6C" />
        </svg>
      );
    case "DK":
      return (
        <svg viewBox="0 0 37 28" preserveAspectRatio="none" {...S}>
          <rect width="37" height="28" fill="#C8102E" />
          <rect x="12" width="4" height="28" fill="#fff" />
          <rect y="12" width="37" height="4" fill="#fff" />
        </svg>
      );
  }
}

export default function CountryFlag({
  country,
  tag = true,
  className,
}: {
  country?: string | null;
  /** Show the short "UK" / "USA" text next to the flag. */
  tag?: boolean;
  className?: string;
}) {
  if (!country) return null;
  const code = countryCode(country);
  if (!code) {
    // Unknown / "Other": plain text tag so it still reads clearly.
    if (!tag) return null;
    return (
      <span title={country} className={cn("inline-flex items-center px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 text-[10px] font-semibold uppercase leading-none", className)}>
        {country.length > 4 ? country.slice(0, 3) : country}
      </span>
    );
  }
  return (
    <span title={country} className={cn("inline-flex items-center gap-1 align-middle flex-shrink-0 text-[10px] font-semibold text-gray-500 leading-none", className)}>
      <span className="inline-block rounded-[2px] overflow-hidden ring-1 ring-black/10" style={{ width: 16, height: 11 }}>
        <Flag code={code} />
      </span>
      {tag && TAG[code]}
    </span>
  );
}
