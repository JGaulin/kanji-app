export function LevelBadge({ level }: { level: string }) {
  return <span className={`lvl-badge lvl-${level}`}>{level.toUpperCase()}</span>
}
