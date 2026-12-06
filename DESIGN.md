# Design direction: a calm finance tool (#224)

Kontix looks like a bank app or a Stripe dashboard: white space, a few strong numbers, quiet colour, serious and trustworthy. The prototype in `design/index.html` is still the reference for layout and logic; this file records the polish rules on top of it.

## Rules

- **Numbers are the strong thing.** A page has one strip of figures (profit or the main figure first), 26 px, semibold, tabular. Everything else is quiet.
- **One filled primary button per page.** The other actions are outlined buttons (`soft`) or links. A disabled button is plain grey, never dashed, and the reason sits next to it.
- **No coloured blocks.** A note is an outlined line with a small dot (warm for a warning). A status is a dot and a word (`StatusTag`); colour sits in the dot, the word stays in ink. Red text is only for a real error.
- **Lists are hairline rows,** not stacked cards. A strip of figures is one bordered block cut by hairlines, not separate tiles.
- **Space:** 40 px between page blocks (`--gap-section`), 8 px under the page header, 12 px between a heading and its content.
- **Type:** IBM Plex Sans. Page title 24 px / 600, section heading 15 px / 600, body 14 px, labels and hints 13 px in `--ink-3`. Figures 26 px (`--fs-figure`).
- **Radii** 8 px (controls) and 12 px (blocks). No shadows on content; elevation only for menus and popovers.
- **Phone:** controls are 40 px tall (36 px on a desktop), figures in two columns, no horizontal scroll.
- **Accessibility:** text keeps 4.5:1, focus is a visible 2 px ring, status never depends on colour alone.
- **Tokens** live in `src/app/globals.css`; the shared blocks are `src/components/ui/` and `src/components/business/parts.tsx`. Change them there and every page follows.
