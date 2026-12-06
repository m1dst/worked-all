/**
 * A green tick: a filled circle with a white check, beside words that say the same thing
 * ("linked", "valid"), so colour and shape only reinforce the text. Decorative; drawn in the
 * theme's tokens (CSS), so it needs no image.
 */
export function Tick() {
  return (
    <svg className="tick" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
      <circle className="tick__disc" cx="10" cy="10" r="10" />
      <path className="tick__mark" d="M5.5 10.4l3 3 6-6.4" />
    </svg>
  );
}
