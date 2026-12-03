---
name: project-design
description: The visual and structural rules for this app's pages, so they look like a finished product rather than a prototype. Use whenever creating or changing HTML markup or CSS, before writing any of it.
---

# Project design

The interface must look like a finished product, not a prototype. Users are
teachers on their own computer, often on a phone in class. Apply every rule
below; they are not suggestions.

## Structure

- Use semantic HTML: a `header` with the application name in an `h1`, a `main`,
  one `section` with its own `h2` for each block, and a `footer`.
- The `html` element carries `lang="ca"`.
- The `head` contains `meta charset`, `meta viewport` and a descriptive `title`.

## Styles

- All styles live in `webs/styles.css`. No `style` attribute in the HTML and no
  styles applied from JavaScript (`element.style`, `setProperty`, injected
  `style` tags).
- Colours, spacings and corner radii are defined once as CSS custom properties
  in `:root` and reused. No scattered magic values.
- One font family only: the system font stack. Base font size 16px or more.
- Content is centred with a maximum width of 1280px.
- Each block is a card: white background, soft border, rounded corners, on a
  light grey page background.

## Tables

- Header cells are `th` with `scope="col"`; each row is identified by a `th`
  with `scope="row"`.
- Rows are separated by a thin line, with enough padding inside the cells.
- On narrow screens the table scrolls horizontally **inside its own
  container**. The page itself must never scroll horizontally.

## States

- Show a state as a badge: the text plus a soft background colour — green for
  `Lliurat`, amber for `Tard`, grey for `Pendent`.
- Colour is never the only cue: the text is always present.

## Density

- The main table is the centrepiece of the page and must be compact.
- Every row holds one line of content and is at most 56px tall. Inside a cell,
  the state and the date sit side by side, never stacked, and the date is small
  text.
- Actions (`Edita`, `Esborra`) are small text-only buttons, with no background
  and no border. On a student row they sit next to the name, on the same line.
- A practice header is narrow: the column has `max-width: 200px`, the title may
  wrap to two lines (`white-space: normal`) and, underneath, one line of small
  text carries the date, the days left and the actions.
- The student name column is at most 280px wide.
- The result: with three practices plus the summary columns the whole table
  fits without horizontal scrolling in a 1280px-wide window.
- The first column stays fixed (`position: sticky`) while the table scrolls
  horizontally.

## Page order

The table comes first; the forms for adding elements come at the end.

## Controls

- Everything clickable is a `button` element with visible text.
- Every form field has its own `label`.
- Delete buttons are visually distinct from the other buttons.
- Every action gives visible feedback: the table updates, and if the request
  fails a message appears.

## Accessibility

- Text contrast meets AA.
- Focus is visible on every interactive element.
- Nothing depends on the mouse alone: everything is reachable and operable with
  the keyboard.

## Responsive

The page must look good from 360px wide up to desktop.

## Messages

Show a clear message in Catalan while data is loading, when data cannot be
loaded or saved, and when a list is empty.

## Applying these rules

When a rule conflicts with a shortcut, the rule wins. If markup in the diff
breaks one of them, say so explicitly and point to the smallest fix.
