/**
 * 021 (FR-007; constitution IX): a winner's mark: a cup the screen reader skips, beside words that
 * carry the meaning. Never colour alone.
 */
export function Cup() {
  return (
    <svg className="cup" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path d="M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V17h3v2H8v-2h3v-2.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3V3Zm0 4H6v1a2 2 0 0 0 1 1.7V7Zm10 0v2.7A2 2 0 0 0 18 8V7h-1ZM6 20h12v2H6v-2Z" />
    </svg>
  );
}

export function Winner({ label = 'Overall winner' }: { label?: string }) {
  return (
    <span className="winner">
      <Cup />
      <span>{label}</span>
    </span>
  );
}
