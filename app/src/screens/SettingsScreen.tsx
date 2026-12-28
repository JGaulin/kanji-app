import { LEVELS, type Level } from '../content/types'
import {
  LEECH_THRESHOLD_MAX,
  LEECH_THRESHOLD_MIN,
  REVIEW_LIMIT_MAX,
  REVIEW_LIMIT_MIN,
  LEARN_AHEAD_MAX,
  LEARN_AHEAD_MIN,
  LEARN_AHEAD_STEP,
  REVIEW_LIMIT_STEP,
  clampAutoBackupHours,
  clampLearnAhead,
  clampLeechThreshold,
  clampReviewLimit,
  type AppSettings,
} from '../settings/settings'

export type ManageScreenName = 'suspended' | 'leeches' | 'pairs'

interface Props {
  settings: AppSettings
  counts: { suspended: number; leeches: number; pairs: number }
  onChange: (key: keyof AppSettings, value: boolean | number) => void
  onOpenManage: (screen: ManageScreenName) => void
  onResetProgress: () => void
  onMarkLevelKnown: (level: Level) => void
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

function StepperRow({
  label,
  description,
  value,
  min,
  max,
  step,
  testId,
  onChange,
}: {
  label: string
  description: string
  value: number
  min: number
  max: number
  step: number
  testId?: string
  onChange: (v: number) => void
}) {
  return (
    <div className="settings-row">
      <div className="settings-text">
        <div>{label}</div>
        <div className="muted small">{description}</div>
      </div>
      <div className="stepper">
        <button
          className="stepper-btn secondary"
          aria-label={`Decrease ${label}`}
          disabled={value <= min}
          onClick={() => onChange(value - step)}
        >
          −
        </button>
        <span className="stepper-value" {...(testId ? { 'data-testid': testId } : {})}>
          {value}
        </span>
        <button
          className="stepper-btn secondary"
          aria-label={`Increase ${label}`}
          disabled={value >= max}
          onClick={() => onChange(value + step)}
        >
          +
        </button>
      </div>
    </div>
  )
}

export function SettingsScreen({ settings, counts, onChange, onOpenManage, onResetProgress, onMarkLevelKnown }: Props) {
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
        <StepperRow
          label="Review session limit"
          description="Max cards per review session (newly due cards are wrapped in until this cap)"
          value={settings.reviewLimit}
          min={REVIEW_LIMIT_MIN}
          max={REVIEW_LIMIT_MAX}
          step={REVIEW_LIMIT_STEP}
          testId="review-limit-value"
          onChange={(v) => onChange('reviewLimit', clampReviewLimit(v))}
        />
        <StepperRow
          label="Learn ahead (minutes)"
          description="Show cards due within this many minutes early in reviews (0 = off)"
          value={settings.learnAheadMinutes}
          min={LEARN_AHEAD_MIN}
          max={LEARN_AHEAD_MAX}
          step={LEARN_AHEAD_STEP}
          testId="learn-ahead-value"
          onChange={(v) => onChange('learnAheadMinutes', clampLearnAhead(v))}
        />
        <StepperRow
          label="Leech threshold"
          description="Lapses (Again ratings) before a card is flagged a leech"
          value={settings.leechThreshold}
          min={LEECH_THRESHOLD_MIN}
          max={LEECH_THRESHOLD_MAX}
          step={1}
          testId="leech-threshold-value"
          onChange={(v) => onChange('leechThreshold', clampLeechThreshold(v))}
        />
        <ToggleRow
          label="Auto-suspend leeches"
          description="Suspend a card automatically when it becomes a leech"
          value={settings.leechAutoSuspend}
          onToggle={() => onChange('leechAutoSuspend', !settings.leechAutoSuspend)}
        />
        <ToggleRow
          label="Auto-backup"
          description="When a lesson is completed and the interval has elapsed, present the backup download to save (iOS intercepts it — tap through to save/overwrite in iCloud Drive)"
          value={settings.autoBackup}
          onToggle={() => onChange('autoBackup', !settings.autoBackup)}
        />
        <div className="settings-row">
          <div className="settings-text">
            <div>Auto-backup interval</div>
            <div className="muted small">
              {settings.autoBackupHours === 0
                ? 'Never'
                : settings.autoBackupHours < 24
                  ? `${settings.autoBackupHours}h`
                  : `${settings.autoBackupHours / 24} days`}
              {settings.autoBackupHours > 0 ? ' between auto-backup prompts' : ''}
            </div>
          </div>
          <input
            type="range"
            className="backup-slider"
            min={0}
            max={7}
            step={0.5}
            value={settings.autoBackupHours / 24}
            data-testid="auto-backup-days-slider"
            aria-label="Auto-backup interval in days"
            onChange={(e) =>
              onChange('autoBackupHours', clampAutoBackupHours(Math.round(parseFloat(e.target.value) * 24)))
            }
          />
        </div>
      </section>

      <section className="card">
        <button className="settings-entry" onClick={() => onOpenManage('suspended')}>
          <span>Suspended items</span>
          <span className="muted">{counts.suspended}</span>
        </button>
        <button className="settings-entry" onClick={() => onOpenManage('leeches')}>
          <span>Leeches</span>
          <span className="muted">{counts.leeches}</span>
        </button>
        <button className="settings-entry" onClick={() => onOpenManage('pairs')}>
          <span>Excluded pairs</span>
          <span className="muted">{counts.pairs}</span>
        </button>
      </section>

      <section className="card">
        <h2>Data</h2>
        <p className="muted small">
          Dictionary data: OpenJLPT, JMdict and KANJIDIC2 (EDRDG), licensed CC BY-SA.
          Your definition edits, progress and excluded pairs are stored only on this
          device — export a backup from Home to keep a copy.
        </p>
        <div>
          <div>Mark a level as known</div>
          <p className="muted small">
            Seeds every unintroduced item in the level at a 30-day interval, due dates spread ≤20/day.
          </p>
          <div className="chip-row">
            {LEVELS.map((lv) => (
              <button key={lv} className="secondary suspend-btn" onClick={() => onMarkLevelKnown(lv)}>
                Mark {lv.toUpperCase()} known
              </button>
            ))}
          </div>
        </div>
        <button className="danger" onClick={onResetProgress} style={{ marginTop: 12 }}>
          Reset all progress
        </button>
      </section>
    </div>
  )
}
