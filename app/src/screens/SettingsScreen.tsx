import type { AppSettings } from '../settings/settings'

interface Props {
  settings: AppSettings
  onChange: (key: keyof AppSettings, value: boolean) => void
}

function ToggleRow({
  label,
  description,
  value,
  onToggle,
}: {
  label: string
  description: string
  value: boolean
  onToggle: () => void
}) {
  return (
    <div className="settings-row">
      <div className="settings-text">
        <div>{label}</div>
        <div className="muted small">{description}</div>
      </div>
      <button
        role="switch"
        aria-checked={value}
        aria-label={label}
        className={`switch${value ? ' on' : ''}`}
        onClick={onToggle}
      >
        <span className="knob" />
      </button>
    </div>
  )
}

export function SettingsScreen({ settings, onChange }: Props) {
  return (
    <div className="settings-screen">
      <h1 className="screen-title">Settings</h1>
      <section className="card">
        <ToggleRow
          label="Auto-advance"
          description="Move to the next question automatically after a correct answer"
          value={settings.autoAdvance}
          onToggle={() => onChange('autoAdvance', !settings.autoAdvance)}
        />
        <ToggleRow
          label="Furigana"
          description="Show reading above kanji in words"
          value={settings.furigana}
          onToggle={() => onChange('furigana', !settings.furigana)}
        />
        <ToggleRow
          label="Audio autoplay"
          description="Speak each item aloud when it appears (Listen button always available)"
          value={settings.audioAutoplay}
          onToggle={() => onChange('audioAutoplay', !settings.audioAutoplay)}
        />
      </section>
    </div>
  )
}
