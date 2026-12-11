import {
  REVIEW_LIMIT_MAX,
  REVIEW_LIMIT_MIN,
  REVIEW_LIMIT_STEP,
  clampReviewLimit,
  type AppSettings,
} from '../settings/settings'

interface Props {
  settings: AppSettings
  onChange: (key: keyof AppSettings, value: boolean | number) => void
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
        <div className="settings-row">
          <div className="settings-text">
            <div>Review session limit</div>
            <div className="muted small">Max cards per review session (newly due cards are wrapped in until this cap)</div>
          </div>
          <div className="stepper">
            <button
              className="stepper-btn secondary"
              aria-label="Decrease review limit"
              disabled={settings.reviewLimit <= REVIEW_LIMIT_MIN}
              onClick={() => onChange('reviewLimit', clampReviewLimit(settings.reviewLimit - REVIEW_LIMIT_STEP))}
            >
              −
            </button>
            <span className="stepper-value" data-testid="review-limit-value">
              {settings.reviewLimit}
            </span>
            <button
              className="stepper-btn secondary"
              aria-label="Increase review limit"
              disabled={settings.reviewLimit >= REVIEW_LIMIT_MAX}
              onClick={() => onChange('reviewLimit', clampReviewLimit(settings.reviewLimit + REVIEW_LIMIT_STEP))}
            >
              +
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
