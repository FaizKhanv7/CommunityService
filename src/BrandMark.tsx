/** Geometric First Five Feet emblem: house gable + 5-foot perimeter zone line. */
export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg viewBox="0 0 36 36" width={size} height={size} fill="none" aria-hidden="true">
      <rect x="1" y="1" width="34" height="34" rx="9" fill="#0d0f13" stroke="rgba(244,241,234,0.18)" strokeWidth="1.4" />
      <path d="M8.5 18.5 18 9.8l9.5 8.7v7.5h-4v-5.2a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1V26h-4v-7.5Z" stroke="#f4f1ea" strokeWidth="2.1" strokeLinejoin="round" />
      <path d="M6.5 29h23" stroke="#ff4f98" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M11.5 29v-2.2M24.5 29v-2.2" stroke="#ff4f98" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
      <circle cx="27.5" cy="9.5" r="2.2" fill="#ff4f98" />
    </svg>
  )
}

export function Brand({ onClick }: { onClick: () => void }) {
  return (
    <button className="brand" onClick={onClick} aria-label="First Five Feet home">
      <LogoMark size={28} />
      <span className="brand-word">
        First <span>Five</span> Feet
      </span>
    </button>
  )
}
