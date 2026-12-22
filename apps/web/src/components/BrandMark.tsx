interface BrandMarkProps {
  inverted?: boolean;
  subtitle?: string;
}

export function BrandMark({ inverted = false, subtitle }: BrandMarkProps) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`relative flex h-9 w-9 items-center justify-center rounded-xl border ${
          inverted
            ? 'border-white/20 bg-white/10 text-white'
            : 'border-pass/15 bg-pass text-white'
        }`}
        aria-hidden="true"
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect
            x="2.5"
            y="5"
            width="19"
            height="14"
            rx="2.5"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <circle cx="8.5" cy="12" r="2.3" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="15.5" cy="12" r="2.3" stroke="currentColor" strokeWidth="1.8" />
          <path
            d="M8.5 14.3H15.5"
            stroke="#1D5BFF"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <div className="leading-tight">
        <span
          className={`block font-display text-lg font-extrabold tracking-tight ${
            inverted ? 'text-white' : 'text-ink'
          }`}
        >
          Ratify
        </span>
        {subtitle ? (
          <span
            className={`block text-[11px] font-medium ${
              inverted ? 'text-white/65' : 'text-ink-muted'
            }`}
          >
            {subtitle}
          </span>
        ) : null}
      </div>
    </div>
  );
}
