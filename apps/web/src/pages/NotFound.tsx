import { Link } from '@sdarc/radio-kit/web';

export function NotFound() {
  return (
    <>
      <h1 tabIndex={-1}>Page not found</h1>
      <p>There's no page at this address. It may have moved, or the link may be mistyped.</p>
      <p>
        <Link to="/">Go to the contests</Link>
      </p>
    </>
  );
}
