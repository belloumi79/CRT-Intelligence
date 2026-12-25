// Assistant documentaire (RAG) : réponse générée à partir des documents de la veille, toujours sourcée.
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'
import { PageHeader } from '../components/EmptyState'

interface Source { n: number; id: string; title: string; url: string | null; year: string | null; similarity: number; excerpt: string }
interface Result { answer: string | null; cited: number[]; sources: Source[]; error?: string }

/** Rendu minimal et sûr : paragraphes, puces « * » ou « - », gras **x**, citations [n] cliquables. */
function Rich({ text }: { text: string }) {
  const inline = (s: string, k: string): ReactNode[] => s.split(/(\*\*[^*]+\*\*|\[\d{1,2}\])/g).map((p, i) =>
    /^\*\*[^*]+\*\*$/.test(p) ? <strong key={k + i}>{p.slice(2, -2)}</strong>
      : /^\[\d{1,2}\]$/.test(p) ? <a key={k + i} href={`#src-${p.slice(1, -1)}`} className="text-thread-dark underline">{p}</a> : p)
  return <div className="space-y-2 text-sm leading-relaxed">{text.split(/\n+/).map((line, i) => {
    const m = line.match(/^\s*[*-]\s+(.*)$/)
    return m ? <p key={i} className="ps-4">• {inline(m[1], `${i}-`)}</p> : <p key={i}>{inline(line, `${i}-`)}</p>
  })}</div>
}

export default function Assistant() {
  const { t } = useTranslation()
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<Result | null>(null)
  const [err, setErr] = useState<string | null>(null)
  async function ask(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null); setRes(null)
    const { data, error } = await supabase.functions.invoke('ask', { body: { question: q } })
    setBusy(false)
    if (error) { const ctx = (error as { context?: Response }).context; const body = ctx ? await ctx.json().catch(() => null) : null; setErr(body?.error ?? error.message); return }
    setRes(data as Result)
  }
  return (
    <>
      <PageHeader title={t('ask.title')} subtitle={t('ask.subtitle')} />
      <div className="mx-auto max-w-4xl space-y-5 px-4 py-8">
        <form onSubmit={ask} className="card flex flex-col gap-3 sm:flex-row">
          <input className="input flex-1" required minLength={3} maxLength={500} placeholder={t('ask.placeholder')} value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn-primary" type="submit" disabled={busy}>{busy ? t('ask.searching') : t('ask.ask')}</button>
        </form>
        {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
        {res && (
          <>
            <section className="card space-y-2">
              <h2 className="font-semibold">{t('ask.answer')}</h2>
              {res.answer ? <><Rich text={res.answer} /><p className="text-xs text-ink-soft">{t('ask.disclaimer')}</p></>
                : <p className="text-sm text-ink-soft">{res.sources.length ? t('ask.noAnswer') : t('ask.noSources')}</p>}
            </section>
            {res.sources.length > 0 && (
              <section className="space-y-2">
                <h2 className="font-semibold">{t('ask.sources')}</h2>
                <ol className="space-y-2">{res.sources.map((s) => (
                  <li key={s.id} id={`src-${s.n}`} className={`card ${res.cited.includes(s.n) ? 'border-thread' : ''}`}>
                    <p className="text-sm font-medium">[{s.n}] {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">{s.title}</a> : s.title}{s.year && <span className="text-ink-soft"> · {s.year}</span>}</p>
                    <p className="text-xs text-ink-soft">{t('ask.relevance')} {Math.round(s.similarity * 100)} %{res.cited.includes(s.n) ? ` · ${t('ask.cited')}` : ''}</p>
                    {s.excerpt && <p className="mt-1 text-sm">{s.excerpt}…</p>}
                  </li>
                ))}</ol>
              </section>
            )}
          </>
        )}
      </div>
    </>
  )
}
