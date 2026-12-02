/**
 * A progress map drawn by the site (006 research R7): no tiles, fonts or requests elsewhere.
 * Countries are dots at their centres on an equirectangular frame with a graticule; Maidenhead
 * fields, squares and subsquares are rectangles where they are. The SVG has a title and a text
 * summary; the grid beside it is the full text alternative.
 */
export interface MapData {
  kind: 'country' | 'grid2' | 'grid4' | 'grid6';
  points: { id: string; label: string; lat?: number; lon?: number; worked: boolean }[];
}

/** A Maidenhead locator's south-west corner and size, in degrees. */
export function locatorBox(loc: string): { lon: number; lat: number; w: number; h: number } | null {
  const l = loc.toUpperCase();
  if (!/^[A-R]{2}(\d\d([A-X]{2})?)?$/.test(l)) return null;
  let lon = (l.charCodeAt(0) - 65) * 20 - 180;
  let lat = (l.charCodeAt(1) - 65) * 10 - 90;
  let w = 20;
  let h = 10;
  if (l.length >= 4) {
    lon += Number(l[2]) * 2;
    lat += Number(l[3]);
    w = 2;
    h = 1;
  }
  if (l.length === 6) {
    lon += (l.charCodeAt(4) - 65) * (5 / 60);
    lat += (l.charCodeAt(5) - 65) * (2.5 / 60);
    w = 5 / 60;
    h = 2.5 / 60;
  }
  return { lon, lat, w, h };
}

export function ProgressMap({ data, title }: { data: MapData; title: string }) {
  const worked = data.points.filter((p) => p.worked).length;
  const summary = data.kind === 'country' ? `${worked} of ${data.points.length} worked` : `${worked} worked`;
  // Countries: the whole world. Squares: the area around what's worked, with a margin.
  let view = { x: -180, y: -90, w: 360, h: 180 };
  const boxes = data.kind === 'country' ? [] : data.points.map((p) => ({ p, b: locatorBox(p.id) })).filter((x) => x.b);
  if (boxes.length) {
    const minLon = Math.min(...boxes.map((x) => x.b!.lon));
    const maxLon = Math.max(...boxes.map((x) => x.b!.lon + x.b!.w));
    const minLat = Math.min(...boxes.map((x) => x.b!.lat));
    const maxLat = Math.max(...boxes.map((x) => x.b!.lat + x.b!.h));
    const m = Math.max(maxLon - minLon, maxLat - minLat) * 0.1 + 1;
    view = { x: minLon - m, y: -(maxLat + m), w: maxLon - minLon + 2 * m, h: maxLat - minLat + 2 * m };
  }
  const grat: number[] = data.kind === 'country' ? [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150] : [];
  const r = data.kind === 'country' ? 2.2 : 0;
  return (
    <figure className="map">
      <svg viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} role="img" aria-labelledby="map-title map-desc" preserveAspectRatio="xMidYMid meet">
        <title id="map-title">{title}</title>
        <desc id="map-desc">{summary}</desc>
        <rect x={view.x} y={view.y} width={view.w} height={view.h} className="map__sea" />
        {grat.map((lon) => (
          <line key={`m${lon}`} x1={lon} x2={lon} y1={-90} y2={90} className="map__grid" />
        ))}
        {data.kind === 'country' && [-60, -30, 0, 30, 60].map((lat) => <line key={`p${lat}`} x1={-180} x2={180} y1={-lat} y2={-lat} className="map__grid" />)}
        {data.kind === 'country'
          ? data.points.map((p) =>
              p.lat === undefined || p.lon === undefined ? null : (
                <circle key={p.id} cx={p.lon} cy={-p.lat} r={r} className={p.worked ? 'map__worked' : 'map__needed'} />
              ),
            )
          : boxes.map(({ p, b }) => (
              <rect key={p.id} x={b!.lon} y={-(b!.lat + b!.h)} width={b!.w} height={b!.h} className={p.worked ? 'map__worked' : 'map__needed'} />
            ))}
      </svg>
      <figcaption>{summary}</figcaption>
    </figure>
  );
}
