/** Compact flash after a correct pick — keeps the board visible underneath. */
export default function RoundSuccessIndicator({ message = 'Correct!' }: { message?: string }) {
  return (
    <div className="flex justify-center py-1">
      <p
        className="inline-flex items-center gap-1.5 rounded-full border border-line-emerald-strong bg-tint-green px-3 py-1 text-sm font-semibold text-success-strong shadow-sm"
        role="status"
      >
        <span className="text-base leading-none" aria-hidden>✓</span>
        {message}
      </p>
    </div>
  )
}
