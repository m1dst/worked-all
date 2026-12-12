/**
 * 028 (research R6): a small flag beside a country name or an entrant's callsign. Decoration only:
 * `alt=""` so screen readers read the name or callsign once, a fixed size so nothing moves while it
 * loads. The picture is served by the site (/flags/<code>.png, from radio-kit); the page gets only
 * the code from the API, so the flag table never enters the page's own code.
 */
const CODE = /^[a-z]{2}(-[a-z]{2,3})?$/;

export function Flag({ code }: { code: string }) {
  if (!CODE.test(code)) return null;
  return <img src={`/flags/${code}.png`} alt="" width="16" height="12" className="flag" loading="lazy" decoding="async" />;
}

/** 028: a country's name with its flag before it (the flag is decorative). */
export function CountryName({ name, flag }: { name: string; flag: string }) {
  return (
    <>
      <Flag code={flag} />
      {name}
    </>
  );
}
