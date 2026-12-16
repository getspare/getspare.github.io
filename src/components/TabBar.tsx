import { Icon, type IconName } from './Icon'
import { tap } from './Keypad'

export type Tab = 'today' | 'activity' | 'guide' | 'insights' | 'plan'

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'today', label: 'Today', icon: 'today' },
  { id: 'activity', label: 'Activity', icon: 'list' },
  { id: 'guide', label: 'Guide', icon: 'sparkles' },
  { id: 'insights', label: 'Insights', icon: 'chart' },
  { id: 'plan', label: 'Plan', icon: 'plan' },
]

/** Liquid Glass tab bar with the main action in its own glass circle, as in iOS 26+. */
export function TabBar({ tab, onTab, onAdd }: { tab: Tab; onTab: (t: Tab) => void; onAdd: () => void }) {
  const idx = TABS.findIndex((t) => t.id === tab)
  return (
    <nav className="tabbar-wrap" aria-label="Main">
      <div className="tabbar glass" style={{ ['--i' as string]: idx, ['--n' as string]: TABS.length }}>
        <span className="tabbar-pill" />
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`tab ${t.id === tab ? 'is-active' : ''}`}
            aria-current={t.id === tab ? 'page' : undefined}
            onClick={() => {
              tap()
              onTab(t.id)
            }}
          >
            <Icon name={t.icon} size={24} strokeWidth={t.id === tab ? 2.1 : 1.75} />
            <span>{t.label}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="fab glass"
        aria-label="Add a spend"
        onClick={() => {
          tap()
          onAdd()
        }}
      >
        <Icon name="plus" size={26} />
      </button>
    </nav>
  )
}
