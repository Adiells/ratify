export function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-fade-up" aria-busy="true" aria-label="Carregando painel">
      {/* ClubPassHero skeleton */}
      <div className="club-pass-surface rounded-3xl border border-white/10 p-5 sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <div className="h-4 w-44 rounded-full bg-white/12 skeleton-shimmer" />
          <div className="h-6 w-24 rounded-full bg-white/12 skeleton-shimmer" />
        </div>
        <div className="mt-7 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div className="space-y-3">
            <div className="h-3 w-28 rounded-full bg-white/10 skeleton-shimmer" />
            <div className="h-11 w-52 rounded-2xl bg-white/14 skeleton-shimmer" />
            <div className="h-4 w-64 rounded-full bg-white/10 skeleton-shimmer" />
          </div>
          <div className="h-12 w-full rounded-2xl bg-cobalt/40 sm:w-48 skeleton-shimmer" />
        </div>
        <div className="mt-7 rounded-2xl border border-white/10 bg-[#0D1A33]/75 p-4">
          <div className="mb-3 h-3 w-40 rounded-full bg-white/10 skeleton-shimmer" />
          <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
            {Array.from({ length: 12 }).map((_, idx) => (
              <div
                key={idx}
                className="h-16 rounded-xl border border-white/8 bg-white/[0.04] skeleton-shimmer"
              />
            ))}
          </div>
        </div>
      </div>

      {/* Content columns skeleton */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-3xl border border-line bg-surface p-5">
            <div className="mb-4 h-5 w-44 rounded-lg skeleton-shimmer" />
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-16 rounded-2xl border border-line/70 skeleton-shimmer"
                />
              ))}
            </div>
          </div>
        </div>
        <div className="space-y-6 lg:col-span-5">
          <div className="h-44 rounded-3xl border border-line bg-surface p-5 skeleton-shimmer" />
          <div className="h-60 rounded-3xl border border-line bg-surface p-5 skeleton-shimmer" />
        </div>
      </div>
    </div>
  );
}
