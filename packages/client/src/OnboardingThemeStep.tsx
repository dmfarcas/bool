import { useAppearance } from './theme.js'
import type { ThemeId } from './theme-catalog.js'
import { THEME_CATALOG } from './theme-catalog.js'

interface Vibe {
  id: ThemeId
  title: string
  blurb: string
}

const VIBES: Vibe[] = [
  { id: 'c', title: 'Friendly', blurb: 'Aurora · warm & welcoming' },
  { id: 'a', title: 'Terminal', blurb: 'for the IRC natives' },
  { id: 'b', title: 'Editorial', blurb: 'calm & readable' },
]

export function OnboardingThemeStep({ onDone }: { onDone: () => void }) {
  const theme = useAppearance((s) => s.theme)
  const setTheme = useAppearance((s) => s.setTheme)

  return (
    <section aria-label="Pick your vibe" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <p style={{ margin: 0, fontFamily: 'var(--sans)', fontSize: 13, color: 'var(--ink-2)' }}>
        Pick your vibe — you can change this anytime.
      </p>
      <div role="radiogroup" aria-label="Theme" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {VIBES.map((v) => {
          const selected = theme === v.id
          const swatch = THEME_CATALOG.find((t) => t.id === v.id)?.swatch ?? []
          return (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${v.title} — ${v.blurb}`}
              onClick={() => setTheme(v.id)}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left',
                padding: 10, minHeight: 44, cursor: 'pointer',
                background: 'var(--bg-2)', color: 'var(--ink-0)',
                border: `1px solid ${selected ? 'var(--green)' : 'var(--line-2)'}`,
                borderRadius: 'var(--radius)',
                boxShadow: selected ? '0 0 0 1px var(--green)' : 'none',
              }}
            >
              <span aria-hidden style={{ display: 'flex', gap: 3 }}>
                {swatch.slice(0, 4).map((c, i) => (
                  <span key={i} style={{ width: 14, height: 26, borderRadius: 3, background: c }} />
                ))}
              </span>
              <span>
                <span style={{ display: 'block', fontWeight: 600, fontSize: 14 }}>{v.title}</span>
                <span style={{ display: 'block', fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-2)' }}>
                  {v.blurb}
                </span>
              </span>
            </button>
          )
        })}
      </div>
      <button
        type="button"
        onClick={onDone}
        style={{
          marginTop: 4, fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 600,
          padding: '10px 16px', minHeight: 44, borderRadius: 'var(--radius-sm)',
          border: '1px solid var(--green)', background: 'var(--green)',
          color: 'var(--on-accent)', cursor: 'pointer',
        }}
      >
        Enter bool
      </button>
    </section>
  )
}
