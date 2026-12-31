# Step 8: A Real Design System (shadcn/ui-inspired)

## Goal
The UI had grown organically — buttons, inputs, and the horizontal scrollbar
all used whatever the browser's default styling happened to look like, with
one-off CSS classes added per page. It looked inconsistent and amateur.
This step replaces that with a small, consistent design system based on
[shadcn/ui](https://ui.shadcn.com)'s actual default tokens and component
conventions — translated into plain CSS, since this project doesn't use
Tailwind.

## Why copy shadcn's tokens specifically
shadcn/ui is one of the most widely used design systems in the React
ecosystem precisely because its defaults are deliberately boring in the
right way: neutral grays for structure, one accent color for actions, a
single consistent border-radius, and real contrast ratios. Rather than
inventing a palette from scratch, `client/src/index.css` now defines the
same *kind* of token set shadcn uses:

```css
:root {
  --background: #ffffff;
  --foreground: #09090b;
  --card: #ffffff;
  --primary: #7c3aed;       /* violet-600 — this app's accent */
  --primary-foreground: #fafafa;
  --secondary: #f4f4f5;
  --muted-foreground: #71717a;
  --border: #e4e4e7;
  --ring: #7c3aed;
  --radius: 0.625rem;
}
```
Every dark-mode override lives in one `@media (prefers-color-scheme: dark)`
block with the same variable names, different values — so no component
ever hardcodes a color; it only ever says "use the card background" or "use
the muted text color," and both themes follow automatically.

## Component primitives, not one-off classes
Instead of styling each button/input individually per page, there's now a
small set of reusable classes that every page shares:

| Class              | Looks like                                           |
|----------------------|---------------------------------------------------------|
| `button` (bare)      | The default button: bordered, neutral — used for secondary actions. |
| `.btn-primary`       | Filled with the accent color — the one clear call-to-action per screen (Log in, Register, Create board, Invite). |
| `.btn-ghost`         | No border, transparent until hovered — for low-emphasis actions (Log out, Cancel). |
| `.btn-outline-dashed`| Dashed border, muted text — signals "click to add something" (+ Add column). |
| `.btn-icon`          | Small square button for a single icon (the "×" delete buttons), turns red on hover. |
| `.card`              | The one visual container: white/dark surface, border, subtle shadow — used for the auth form, board columns, sidebar sections, and board-list cards. |
| `.badge` / `.badge-primary` | Small pill labels — used for the owner/editor/viewer role indicator. |
| `.avatar`            | A circle with a person's first initial — used next to names in the header and member list. |
| `.switch`            | A proper toggle switch (styled checkbox) instead of a plain `<input type="checkbox">` — used for the "Visible to members" activity setting. |

This is the same "base style + variant modifier" pattern shadcn's own
`Button` component uses (a default look, plus `variant="outline"` /
`variant="ghost"` etc.) — just expressed as plain CSS classes instead of a
component library.

## What actually changed on each page
- **Login / Register**: the form is now a `.card` (border + shadow, not a
  floating set of inputs), with a full-width `.btn-primary` submit button.
- **Boards list**: boards render as a responsive grid of `.board-card`s
  (hover-elevates, shows the role badge and creation date) instead of a
  plain `<ul>`. The header got an avatar + name next to a ghost "Log out"
  button, and a one-sentence subtitle for context.
- **Board view**: columns are visually distinct `.board-column` surfaces
  (slightly different shade than cards, so columns read as "containers"
  and cards inside them read as "items" — a deliberate layering cue).
  "+ Add a card" is now the same progressive-disclosure ghost-button
  pattern as "+ Add column" from Step 7, for consistency.
- **Sidebar**: Members and Activity are each wrapped in a `.card`, members
  get an avatar circle, and the activity visibility checkbox from Step 7
  is now a proper sliding `.switch` instead of a default checkbox.
- **Scrollbars**: both the horizontal column strip and the activity list's
  vertical scroll now use a slim, theme-colored scrollbar
  (`scrollbar-width: thin` + `::-webkit-scrollbar` styling) instead of the
  browser's default thick gray one.

## Font
Inter (the same typeface shadcn/ui recommends) is loaded from Google
Fonts in `index.html`, with `font-weight` 400/500/600/700 — matching the
weights actually used across buttons, labels, and headings.

## Manually verified
Rendered every page in both light and dark mode (via a headless browser
with `colorScheme` forced each way) and reviewed screenshots of:
register/login, the empty and populated boards list, and a populated board
view with two columns, two cards, an in-progress invite, and the activity
feed. Confirmed the design holds up in both themes with no leftover
references to the old class names (`role-badge`, `card-delete`,
`column-delete`, `board-list`) anywhere in the codebase.

## What's next
Deployment (Render for the API, a managed Postgres) remains the one item
left from the original plan.
