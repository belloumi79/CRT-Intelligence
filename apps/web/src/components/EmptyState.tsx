export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="card flex flex-col items-center gap-2 py-12 text-center">
      <svg aria-hidden viewBox="0 0 48 48" className="h-10 w-10 text-warp"><path d="M6 14h36M6 24h36M6 34h36" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/></svg>
      <p className="font-semibold text-ink">{title}</p>
      {hint && <p className="max-w-md text-sm text-ink-soft">{hint}</p>}
    </div>
  )
}

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="border-b border-warp bg-white">
      <div className="mx-auto max-w-7xl px-4 py-8">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-2 max-w-3xl text-ink-soft">{subtitle}</p>}
      </div>
    </div>
  )
}
