/** A ring left open where a price line breaks out of it: the Q of Quantora. */
export function Logo({ small }: { small?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg width="24" height="24" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="square" className="shrink-0 text-brand" aria-hidden><path d="M22.2 22.4A10.6 10.6 0 1 1 25.4 13" /><path d="M14.5 17.5 20 22l8-14" /></svg>
      {!small && <span className="text-[17px] font-semibold tracking-[-0.025em] text-ink">Quantora</span>}
    </span>
  )
}
