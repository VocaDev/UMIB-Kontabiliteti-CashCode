# Design direction: a calm finance tool (#224)

Kontix looks like a bank app or a Stripe dashboard: white space, a few strong numbers, quiet colour, serious and trustworthy. The prototype in `design/index.html` is still the reference for layout and logic; this file records the polish rules on top of it.

## Rules

- **Numbers are the strong thing.** A page has one strip of figures (profit or the main figure first), 24 px (21 px on a phone), semibold, tabular. Everything else is quiet.
- **One filled primary button per page.** The other actions are outlined buttons (`soft`) or links. A chosen tab or filter is not an action: it is outlined with a `--sel` background, never filled. A disabled button is plain grey, never dashed, and the reason sits next to it.
- **No coloured blocks.** A note is an outlined line with a small dot (warm for a warning); never loose text between notes. A status is a dot and a word (`StatusTag`); colour sits in the dot, the word stays in ink. Red text is only for a real error.
- **Lists are hairline rows,** not stacked cards. A strip of figures is one bordered block cut by hairlines, not separate tiles.
- **Space:** 28 px between page blocks (`--gap-section`), 20 px under the page header, 8 px between a heading and its content (`--gap-head`).
- **Rows are tight:** a list row with one line is 48 px, a table row 36 px (`--row`; 44 px on a phone, where it is touched). Blocks have a `--rule-2` border, the lines inside them `--rule`.
- **Type:** IBM Plex Sans. Page title 24 px / 600, section heading 15 px / 600, body 14 px, labels and hints 13 px in `--ink-3`. Figures 24 px (`--fs-figure`).
- **Radii** 8 px (controls) and 12 px (blocks). No shadows on content; elevation only for menus and popovers.
- **Phone:** controls and the links people touch are 40 px tall (36 px on a desktop), figures in two columns, no horizontal scroll. The top bar has two rows: the buttons, then the company and the month as outlined chips. An earlier month that is still open is a red dot on the month.
- **Long lists are a `ListTable`:** one heading line and one line per record; on a phone each record becomes a small block, so no column is ever outside the screen.
- **Accessibility:** text keeps 4.5:1, focus is a visible 2 px ring, status never depends on colour alone.
- **Tokens** live in `src/app/globals.css`; the shared blocks are `src/components/ui/` and `src/components/business/parts.tsx`. Change them there and every page follows.

# The website theme: signed in blue

The public website (`src/app/(site)/`) has its own look, louder than the app. Chosen by Genti on 16 Dec 2026. The sign-in and sign-up pages should move to it later; until then they follow the app rules above. All values live in `src/app/(site)/site.css`, in the `.kontix-site` block.

## Colours

One colour, and only a light look: no dark mode, no second accent.

| Use | Token | Value |
|---|---|---|
| Links, key numbers, sliders | `--action`, `--link` | pen blue `#2344c4` |
| Text, opening, last call, buttons, the dark section | `--ink`, `--site-lead`, `--site-navy` | navy `#13254a` |
| Quieter text | `--ink-2`, `--ink-3` | `#43506b`, `#5a6680` |
| Panels, light to strong | `--site-tint-1` to `-3` | `#eaf0fd`, `#d9e4fc`, `#c5d6fb` |
| Accent on navy | `--site-light` | `#a9c2ff` |
| Double rule under a final total, nothing else | `--site-gold` | `#b8891c` |

Red appears only for a real problem. `--ink-3` is too weak on `--site-tint-3`; use `--ink-2` there.

## Type, shape, space

- **Schibsted Grotesk** for everything (its I has bars, so "AI" never reads as "Al"). IBM Plex Mono only for hashes.
- Headings are bold and tight (letter spacing about -0.035em, line height 1 to 1.06). Body text is 18 px.
- Buttons: 56 px tall, 12 px corners. On blue the main one is white and the second is a white outline. Panels: 28 px corners. Shadows only under paper, devices and floating cards.
- Wide space between sections (`--site-pad`, 88 to 168 px). One idea per section: a headline, one or two short sentences, one big visual. Details open on a click.

## Pictures

- Real Kontix screens inside a drawn phone or computer (`devices.tsx`).
- Realistic Kosovo papers with made-up companies (`paper.tsx`, `public/site/img/paper-*.webp`, `photo-pile.webp`).
- At most one photo of a person on a page, never scenery. Sources are in `public/site/CREDITS.md`.

## Motion

Each piece plays once, to show what the product does (a bill is read, a payment finds its invoice). With reduced motion only the fades stay.

## For the sign-in and sign-up pages

- Left panel: pen blue with white text and one visual (the phone, or the stamped invoice) in place of the grey panel in `src/app/(auth)/layout.tsx`. Right side: white, with the form.
- Use the same font, blue and button shape. Fields keep a visible label, a clear border and the blue focus ring.
- The tokens sit under `.kontix-site`, so move them to a place both can load instead of copying the values.
- These pages have a dark mode today and the website does not: decide that first.
