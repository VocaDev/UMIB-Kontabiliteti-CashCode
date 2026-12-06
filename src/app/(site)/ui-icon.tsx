const paths = {
  play: "M9 5l11 7-11 7z",
  pause: "M9 5v14M15 5v14",
  previous: "m15 6-6 6 6 6",
  next: "m9 6 6 6-6 6",
  close: "m6 6 12 12M18 6 6 18",
  broken: "M12 8v5m0 3h.01M10.4 4.9 3.1 18a1 1 0 0 0 .9 1.5h16a1 1 0 0 0 .9-1.5L13.6 4.9a1.8 1.8 0 0 0-3.2 0Z",
} as const;

export function SiteIcon({ name }: { name: keyof typeof paths }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>;
}
