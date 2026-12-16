const paths = {
  menu: "M4 7h16M4 12h16M4 17h16",
  next: "m9 6 6 6-6 6",
  broken: "M12 8v5m0 3h.01M10.4 4.9 3.1 18a1 1 0 0 0 .9 1.5h16a1 1 0 0 0 .9-1.5L13.6 4.9a1.8 1.8 0 0 0-3.2 0Z",
} as const;

export function SiteIcon({ name }: { name: keyof typeof paths }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>;
}
