// Emits the shadcn registry items for the starters: `r/<name>.json`, one per component, with the
// component, its sheet, its fixture, the driver it walks with, the test and the config, plus
// `r/registry.json`, the index a registry CLI and the docs site read.
//
// A copy lands flat in `src/components/ui/`, so every file keeps its relative imports and the test
// runs with the same `vitest.browser.config.ts` the theme arrives with.
//
//   node scripts/registry-json.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const read = (path: string): string => readFileSync(join(root, path), "utf8");
const templateRoot = join(root, "..", "..", "templates", "solid-vite");
const readTemplate = (path: string): string => readFileSync(join(templateRoot, path), "utf8");

const target = (name: string): string => `src/components/ui/${name}`;

interface ItemFile {
  readonly path: string;
  readonly target: string;
  readonly type: "registry:ui" | "registry:file";
  readonly content: string;
}

const content = (targetPath: string, type: ItemFile["type"], text: string): ItemFile => ({
  path: targetPath.replace("src/components/ui/", ""),
  target: targetPath,
  type,
  content: text,
});

// A copy lands flat in `src/components/ui/`, while a component is authored one directory deeper
// (`src/registry/<name>/`): an import of a kit file loses its `../` (and the directory it names,
// if any) and keeps the file name it has in the copy (`../theme.ts` is `./theme.ts` there,
// `../input/input.tsx` and `../button/button.tsx` are `./input.tsx` and `./button.tsx`). A kit
// file is the only thing a registry source imports with `../`, so the rewrite is the whole rule.
const flatten = (text: string): string =>
  text.replaceAll(/"\.\.\/(?:[\w-]+\/)?([\w.-]+\.tsx?)"/g, '"./$1"');

const file = (targetPath: string, type: ItemFile["type"], source: string): ItemFile =>
  content(targetPath, type, flatten(read(source)));

interface Starter {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  /** The item also ships its conformance test: the fixture, the driver it walks with and the browser config. */
  readonly tested?: boolean;
  /** Files of the kit a copy of this component needs beside it (relative to `src/registry`). */
  readonly with?: ReadonlyArray<string>;
  /** Packages this item needs beyond the kit's own (`@cssints/headless`, `@cssints/mise-en-mode`, `cssints`). */
  readonly deps?: ReadonlyArray<string>;
  /** Other items this one is composed with (their files arrive here too, `with`). */
  readonly also?: ReadonlyArray<string>;
}

const STARTERS: ReadonlyArray<Starter> = [
  {
    tested: true,
    name: "card",
    title: "Card",
    description: "A surface and a frame with parts: `Card.Header`, `Card.Body`, `Card.Footer`",
    with: ["render.tsx", "theme.ts", "tokens.ts"],
  },
  {
    name: "field",
    tested: true,
    with: ["input/input.tsx", "render.tsx", "theme.ts", "tokens.ts"],
    title: "Field",
    description:
      "A label, a control, a hint and an error: the ids and the ARIA are `createField`'s",
    also: ["@cssints/input"],
  },
  {
    name: "dialog",
    tested: true,
    with: ["input/input.tsx", "overlay-motion.ts", "render.tsx", "theme.ts", "tokens.ts"],
    deps: ["@cssints/machine"],
    title: "Dialog",
    description:
      "APG modal dialog: a scrim, a panel on the surface, focus in and back, Escape or the backdrop to close, and an `animated` panel that reverses from where it is when it is interrupted",
    also: ["@cssints/button"],
  },
  {
    name: "drawer",
    tested: true,
    with: ["overlay-motion.ts", "render.tsx", "theme.ts", "tokens.ts"],
    deps: ["@cssints/machine"],
    title: "Drawer",
    description:
      "An edge-anchored panel on Dialog (Modal): a side rail or a bottom sheet, with the focus trap, Escape, the backdrop, the scroll lock and the focus return — and an `animated` slide that leaves the page only when it has finished",
    also: ["@cssints/button", "@cssints/input"],
  },
  {
    name: "panzoom",
    tested: true,
    // no APG pattern and no Quint spec: the fixture and the browser test are the whole oracle
    with: ["panzoom/panzoom-glide.ts", "theme.ts", "tokens.ts", "render.tsx"],
    deps: ["@cssints/machine"],
    title: "Pan and zoom",
    description:
      "One image in a frame: drag or flick to pan, pinch or Ctrl/⌘ + wheel to zoom, a double click or Reset to go back, and the keys and the live value that stand in for every gesture",
    also: ["@cssints/button"],
  },
  {
    name: "scrollspy",
    tested: true,
    // no APG pattern and no Quint spec: the fixture and the browser test are the whole oracle
    with: ["theme.ts", "tokens.ts"],
    title: "Scrollspy",
    description:
      "A table of contents whose current entry is the last heading to pass the top of its scroll container, indented by level and marked `aria-current=location`",
  },
  {
    name: "progress",
    tested: true,
    // no APG pattern and no Quint spec: the fixture and the browser test are the whole oracle
    with: ["theme.ts", "tokens.ts"],
    deps: ["@cssints/reveal"],
    title: "Progress",
    description:
      "A reading-progress bar on one element: a scroll timeline scrubs the fill where the browser has one, and `createScrollProgress` keeps the `progressbar` value and drives the same fill where it has not",
  },
  {
    name: "diagram",
    tested: true,
    // no APG pattern and no Quint spec: the fixture and the browser test are the whole oracle
    with: ["route.ts", "diagram/starter.tsx", "diagram/layout.ts", "theme.ts", "tokens.ts"],
    deps: ["@cssints/graph-layout"],
    title: "Diagram",
    description:
      "A graph of nodes and edges drawn in SVG: one roving tab stop over the nodes, arrows that follow the layout, Enter for the outgoing edges of a node, and a live region that says where the user is",
  },
  {
    name: "machine-inspector",
    with: [
      "button/button.tsx",
      "diagram/diagram.tsx",
      "route.ts",
      "render.tsx",
      "theme.ts",
      "tokens.ts",
    ],
    deps: ["@cssints/graph-layout", "@cssints/machine", "@cssints/machine-inspector"],
    title: "Machine inspector",
    description:
      "A `@cssints/machine` definition as a diagram: the state the machine is in ringed, the events that state accepts as buttons that send them, and the log of every step",
    also: ["@cssints/button", "@cssints/diagram"],
  },
  {
    name: "picker",
    tested: true,
    // a native <select>: the browser is the behaviour, so there is no primitive to walk and no spec to replay
    with: ["theme.ts", "tokens.ts"],
    title: "Picker",
    description:
      "A native `select` whose options carry a name, the fact the choice turns on and a note, in aligned columns — `appearance: base-select` where the browser has it (and a precise pointer), the ordinary control and the option text everywhere else",
  },
  {
    name: "canvas",
    tested: true,
    // no APG pattern and no Quint spec: the fixture and the browser test are the whole oracle
    with: ["theme.ts", "tokens.ts"],
    title: "Canvas",
    description:
      "A canvas of cards on @cssints/headless's createCanvas: drag, marquee, arrow keys, zoom, and the primitive's own live region — plus the two things a skin adds, a minimap that is also a camera and a drag that pulls the camera when it reaches the frame's edge",
  },
  {
    name: "shortcuts",
    tested: true,
    // no APG pattern and no Quint spec: the fixture and the browser test are the whole oracle
    with: ["dialog/dialog.tsx", "overlay-motion.ts", "render.tsx", "theme.ts", "tokens.ts"],
    deps: ["@cssints/machine"],
    title: "Shortcuts",
    description:
      "A keyboard-shortcuts sheet opened by `?`: the kit's dialog with a group per area and a key cap per chord, and the registry the page binds its own chords to",
    also: ["@cssints/button", "@cssints/input"],
  },
  {
    name: "carousel",
    tested: true,
    with: ["theme.ts", "tokens.ts"],
    deps: ["@cssints/machine"],
    title: "Carousel",
    description:
      "APG carousel: auto-rotating slides that pause on hover and focus, previous and next, dots and a count as the indicator, arrow keys on a focused slide, and a touch swipe",
  },
  {
    name: "input",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Input",
    description: "A text field on the neutral theme, and the control `Field` puts in by default",
  },
  {
    name: "toolbar",
    title: "Toolbar",
    description:
      "A toolbar: `role=toolbar`, a name, and a size the controls inside read as their context",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    also: ["@cssints/button"],
  },
  {
    name: "button-group",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Button group",
    description:
      "Buttons in one line: the corners two neighbours share and the border between them are the group's, not a prop's",
    also: ["@cssints/button"],
  },
  {
    name: "switch",
    tested: true,
    with: ["theme.ts", "tokens.ts"],
    title: "Switch",
    description: "APG switch on @cssints/headless, on the neutral theme, with its scenario test",
  },
  {
    name: "native-switch",
    tested: true,
    with: ["native-switch/forms.ts", "native-switch/native-controls.tsx", "theme.ts", "tokens.ts"],
    deps: ["@cssints/forms"],
    title: "Native switch",
    description:
      "The platform's own switch: an input type=checkbox with the switch attribute, the label, the form value and the keyboard from the browser, kept and tinted where the engine draws it and drawn as a rail from the theme where it does not",
  },
  {
    name: "disclosure",
    tested: true,
    with: ["theme.ts", "tokens.ts"],
    title: "Disclosure",
    description:
      "APG disclosure on @cssints/headless, on the neutral theme, with its scenario test",
  },
  {
    tested: true,
    // the animation spec (specs/patterns/animation.qnt) walks the machine; this item is its DOM implementation
    name: "disclosure-animated",
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    deps: ["@cssints/machine"],
    title: "Animated disclosure",
    description:
      "A disclosure whose panel animates on `@cssints/machine`: an interrupted animation reverses from where the box is, a cancelled one's completion is ignored, a hover burst is debounced, and reduced motion skips the transition",
  },
  {
    name: "button",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Button",
    description:
      "APG button and toggle button: `tone` and `size` variants, and `render` for a link",
  },
  {
    name: "checkbox",
    tested: true,
    with: ["theme.ts", "tokens.ts"],
    title: "Checkbox",
    description: "APG checkbox, including the mixed tri-state, on @cssints/headless",
  },
  {
    name: "radio",
    tested: true,
    with: ["theme.ts", "tokens.ts"],
    title: "Radio group",
    description: "APG radio group with roving tabindex or aria-activedescendant focus",
  },
  {
    name: "tabs",
    tested: true,
    with: ["theme.ts", "tokens.ts"],
    also: ["@cssints/accordion"],
    title: "Tabs",
    description:
      "APG tabs: the platform's single tab stop, automatic or manual activation, wrapped arrows",
  },
  {
    name: "accordion",
    tested: true,
    with: ["theme.ts", "tokens.ts"],
    title: "Accordion",
    description: "APG accordion: multiple or single expansion, headed triggers, collapsible",
  },
  {
    name: "separator",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Separator",
    description:
      "A rule between two groups: `role=separator` with its orientation, or a decorative `role=none`",
  },
  {
    name: "badge",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Badge",
    description:
      "A small label in three tones, a pill at 999px because the theme's steps stop at 16px",
  },
  {
    name: "skeleton",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Skeleton",
    description: "A placeholder box that pulses only when the reader has not asked for less motion",
  },
  {
    name: "alert",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Alert",
    description: "APG alert: a title and a body in a live region, with an `invalid` tone",
  },
  {
    name: "dropzone",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Drop zone",
    description:
      "A file drop target: a dashed zone, a browse button over the primitive's hidden input, and a live region for the last batch",
    also: ["@cssints/button"],
  },
  {
    name: "columns",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Columns",
    description:
      "A column chart as a list: one bar per category, its height the value, and the number in text above it",
  },
  {
    name: "bars",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Bars",
    description:
      "A multi-series bar chart as a table: each bar a background sized by its value, and the header row a legend of checkboxes that hide a series",
  },
  {
    name: "donut",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Donut",
    description:
      "A donut chart as a list: each slice the item's clipped `conic-gradient()` ring, with its name and share in the row",
  },
  {
    tested: true,
    name: "spotlight",
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Spotlight",
    description:
      "A card whose light follows the pointer: the position as `--spot-x` / `--spot-y`, the gradient under the content, and the light on hover or on focus inside",
  },
  {
    name: "stat",
    tested: true,
    // the tile draws its samples with `Sparkline`, so the line is one component and not a copy of it
    with: ["sparkline/sparkline.tsx", "render.tsx", "theme.ts", "tokens.ts"],
    title: "Stat",
    description:
      "A stat tile: the metric's name, the value as `<data>`, the change in words on a chip and its samples as a sparkline",
  },
  {
    name: "heatmap",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Heatmap",
    description:
      "A heatmap as a table: every cell a square coloured by `color-mix()` from its share of the scale",
  },
  {
    name: "board",
    tested: true,
    // the edge geometry is shared with the diagram, and the two previews are the kit's own button and badge
    with: [
      "badge/badge.tsx",
      "button/button.tsx",
      "render.tsx",
      "route.ts",
      "theme.ts",
      "tokens.ts",
    ],
    // `route.ts` draws the curved edge with perfect-arrows (MIT); the diagram's straight line needs nothing
    deps: ["perfect-arrows"],
    title: "Board",
    description:
      "A design system on a DOM plane: token cards with their value and their rule, the components that use them, a line per use, a token's value you type into and watch the whole map follow, and an outline that reads the plane in order",
  },
  {
    name: "kanban",
    tested: true,
    // no APG pattern and no Quint spec: the fixture and the browser test are the whole oracle
    with: [
      "badge/badge.tsx",
      "button/button.tsx",
      "card/card.tsx",
      "render.tsx",
      "theme.ts",
      "tokens.ts",
    ],
    title: "Kanban",
    description:
      "A card board whose drops are declared states: three columns of kit cards, a pointer drag that reads the measured boxes once per gesture, the same reachable states on the keyboard, and the target and refused columns as attributes",
  },
  {
    name: "scale",
    tested: true,
    // the registration is a sheet, not a class: `@property` is global and per name, so a copy brings `scale.css` too
    with: ["scale/scale.css", "theme.ts", "tokens.ts"],
    title: "Scale",
    description:
      "A bar list whose scale is its own largest value, read out of layout: one `auto` grid column measures the widest mark, `round(100cqw / 1px)` in a registered `@property` carries it back as a number, and a counter prints it — no script computes the scale, and the numbers are text where container units are missing",
  },
  {
    name: "meter",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Meter",
    description: "APG meter: a track and the fill of the value, on `createMeter`",
  },
  {
    name: "sparkline",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Sparkline",
    description:
      "A sparkline as a list of samples: the line is CSS (`hypot` and `atan2`), with no SVG and no canvas",
  },
  {
    name: "breadcrumb",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Breadcrumb",
    description:
      "APG breadcrumb: a trail whose current page is marked `aria-current=page` and painted from it",
  },
  {
    name: "treeview",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Tree view",
    description: "APG tree view: roving focus, expanded rows and levels on `createTreeview`",
  },
  {
    name: "treegrid",
    tested: true,
    with: ["theme.ts", "tokens.ts"],
    title: "Tree grid",
    description:
      "APG treegrid: a file tree with columns, the expander in the name cell, roving focus across rows and cells, and the selected row painted from `aria-selected`",
  },
  {
    name: "feed",
    tested: true,
    with: ["theme.ts", "tokens.ts"],
    title: "Feed",
    description:
      "APG feed: articles that load as the end of the list scrolls into view, with the primitive's position and size, a loading sentinel and the status line a screen reader hears",
  },
  {
    name: "player",
    tested: true,
    with: ["theme.ts", "tokens.ts"],
    title: "Player",
    description:
      "A media player on an injected `PlaybackAdapter`: a video frame or an audio bar, play and pause named from the stage, the m:ss time, a seek slider with the APG keys, and a mute toggle",
  },
  {
    name: "resizable-panels",
    tested: true,
    with: ["theme.ts", "tokens.ts"],
    title: "Resizable panels",
    description:
      "A group of panes with a separator between each pair: drag or use the arrows, Home and End jump a pair to its bounds, Enter collapses and restores, and the primitive keeps the layout summing to 100%",
  },
  {
    name: "menu",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Menu",
    description:
      "APG menu button: one trigger, a list with a roving tab stop, arrows, Home and End, Escape and a click outside to close; a variant gives the rows checkbox and radio items",
    also: ["@cssints/button"],
  },
  {
    name: "menubar",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Menubar",
    description:
      "APG menu and menubar: a roving bar whose menus float under their items, rows with one tab stop, and nested submenus that open beside the parent row",
  },
  {
    name: "tooltip",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Tooltip",
    description:
      "APG tooltip: a text bubble on hover and on focus, wired to its trigger by `aria-describedby`",
    also: ["@cssints/button"],
  },
  {
    name: "popover",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Popover",
    description:
      "A non-modal panel anchored to a trigger: a dialog surface that flips at the viewport edge, closes on an outside press or Escape, and returns the focus",
    also: ["@cssints/button"],
  },
  {
    name: "date-picker",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Date picker",
    description:
      "A calendar in a popover: a 6x7 month grid with arrows, Home and End, PageUp and PageDown, min and max, and the chosen day on the trigger",
    also: ["@cssints/button"],
  },
  {
    name: "select",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Select",
    description:
      "APG select-only combobox: the button that shows the chosen label is the combobox, a floating listbox follows it with `aria-activedescendant`, and Enter, Tab or a click commits",
    also: ["@cssints/button"],
  },
  {
    name: "command-palette",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Command palette",
    description:
      "A modal dialog with a search field: the primitive filters the commands, `aria-activedescendant` marks the active row, and arrows, Enter, Escape and a hotkey are its keys",
    also: ["@cssints/button"],
  },
  {
    name: "textarea",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Textarea",
    description:
      "A multi-line field styled like `Input`, and the control `Field` puts in with `render`",
  },
  {
    name: "slider",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Slider",
    description:
      "APG slider: the rail, the fill and the thumb, with the fill's share of the rail from `aria-valuenow`",
  },
  {
    name: "slider-multithumb",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Range slider",
    description:
      "APG multi-thumb slider: two thumbs whose bounds follow each other, and the interval between them as the fill",
  },
  {
    name: "spinbutton",
    tested: true,
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Spinbutton",
    description:
      "APG spinbutton: a number field with steppers it disables at the bounds, and the id a `Field` names it by",
  },
  {
    name: "checkbox-group",
    tested: true,
    with: ["checkbox/checkbox.tsx", "render.tsx", "theme.ts", "tokens.ts"],
    title: "Checkbox group",
    description:
      "APG tri-state checkbox group: three of the kit's `Checkbox`, and the all/none/mixed parent derived from them",
    also: ["@cssints/checkbox"],
  },
  {
    name: "toast",
    tested: true,
    // no APG pattern and no Quint spec: the fixture and the browser test are the whole oracle
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    deps: ["@cssints/machine"],
    title: "Toast",
    description:
      "A queue of toasts in a portalled fixed stack: info, success and error tones, a close button, and a countdown that pauses while the pointer or the focus is on the toast",
  },
  {
    tested: true,
    name: "table",
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Table",
    description:
      "A data table on a native `<table>`: sortable headers whose arrow is `aria-sort`, row selection with a select-all that covers the rendered rows, a numeric column right-aligned from the column's hint, and an optional window over 10 000 rows that keeps `aria-rowcount` and every `aria-rowindex`",
  },
  {
    tested: true,
    name: "modifiers",
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Modifiers",
    description:
      "A table you reshape in place: every transformation is a unit on a rail — a tint, a bar, an order — with its span, its input column and its place in the stack in the unit's own panel, and the values still cells of text",
  },
  {
    tested: true,
    name: "virtual-list",
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Virtual list",
    description:
      "A scrolling list on `createVirtualizer`: only the declared rows are built (10 000 rows cost a screenful), two spacers stand in for the rest, and every row announces its place in the whole set",
  },
  {
    tested: true,
    name: "pagination",
    with: ["theme.ts", "tokens.ts", "render.tsx"],
    title: "Pagination",
    description:
      "A page list in a nav: the current page is `aria-current=page` and painted from it, the elided runs are text, the ends stay in place, and one live status announces the count",
  },
  {
    tested: true,
    // no APG pattern (and no ARIA role for a dial): the fixture and the browser test are the whole oracle
    name: "knob",
    with: ["theme.ts", "tokens.ts"],
    title: "Knob",
    description:
      "A dial on `createKnob`: a three-quarter arc, a pointer and the value in the middle, turned by a drag, the wheel or the arrows, Page Up and Page Down, Home and End",
  },
  {
    tested: true,
    // no APG pattern: a trace waterfall is a list of spans, and the rows mode's fixture and browser test are the oracle
    name: "timeline",
    with: ["theme.ts", "tokens.ts"],
    title: "Timeline",
    description:
      "A trace waterfall on `createTimeline`: a name column indented by depth, each span a bar at its share of the whole trace, a ruler of nice ticks, the cursor and selection keys, and the selected span's status line",
  },
  {
    tested: true,
    // the APG rearrangeable listbox's Quint spec walks the primitive; this starter renders one of its two lists
    name: "reorder",
    with: ["flip.ts", "theme.ts", "tokens.ts"],
    title: "Reorderable list",
    description:
      "A list whose order the reader changes: a drag handle, Alt+↑ / Alt+↓ on the focused row, each row's position, and a status line that says where it moved",
  },
  {
    tested: true,
    // the APG combobox specs walk the primitive; this starter is the autocomplete variant with a listbox popup
    name: "combobox",
    with: ["theme.ts", "tokens.ts"],
    title: "Combobox",
    description:
      "A searchable picker: the field filters a listbox as the reader types, `aria-activedescendant` marks the active option, and Enter, Space or a click chooses it",
  },
  {
    tested: true,
    // the APG listbox specs walk the primitive; this starter is the plain list those specs describe
    name: "listbox",
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Listbox",
    description:
      "A plain listbox on `createListbox`: one roving tab stop, arrows, Home and End, type-ahead, and single or multiple selection with a check mark",
  },
  {
    tested: true,
    // the APG link spec walks the primitive; this starter is the native and the custom skin of it
    name: "link",
    with: ["render.tsx", "theme.ts", "tokens.ts"],
    title: "Link",
    description:
      "A link on `createLink`: a native `<a href>` or a custom `role=link` with its own tab stop and Enter, a muted tone, and the current page marked `aria-current=page`",
  },
  {
    tested: true,
    // a skin, not a starter: plain CSS scoped to [data-skin="01"], over primitives the other items already use. The parts
    // and the sheet are `with` files, so a copy lands flat beside the entry and their `./` imports already point at it.
    name: "hardware",
    with: [
      "hardware/faceplate.tsx",
      "hardware/key.tsx",
      "hardware/rocker.tsx",
      "hardware/slide-switch.tsx",
      "hardware/fader.tsx",
      "hardware/dial.tsx",
      "hardware/lcd.tsx",
      "hardware/led.tsx",
      "hardware/bar-graph.tsx",
      "hardware/device.tsx",
      "hardware/skin.css",
      "hardware/tokens-01.css",
    ],
    title: "Hardware (skin 01)",
    description:
      'A second look after SPEC-01: a moulded faceplate, keys standing in their holes, a rocker, a slide switch, a fader with a printed scale, a dial with a tick arc, an LCD, a lamp and a bar graph — one OKLCH key colour turned into every role, in a plain sheet scoped to `[data-skin="01"]`',
  },
];

// A component is one `.tsx` that styles itself with cssints, so a copy needs the plugin in the project's build; the kit files
// it imports arrive beside it. `tested` adds the conformance test a copy can run: the fixture, the DOM driver and the config.
const kitFiles = (item: Starter) => [
  file(target(`${item.name}.tsx`), "registry:ui", `src/registry/${item.name}/${item.name}.tsx`),
  ...(item.with ?? []).map((path) =>
    file(target(path.split("/").at(-1) ?? path), "registry:file", `src/registry/${path}`),
  ),
  ...(item.tested
    ? [
        // What a copy needs beside the component is what the item's own directory holds: a fixture its test mounts, and
        // the driver that walks a scenario. A widget with no spec ships neither (its test mounts the component itself),
        // so the two are read off the files rather than declared a second time. The driver is the item's own name: the
        // generic one is byte-identical across patterns, but a nested one (the menubar's maps a submenu's rows) is not,
        // and a copy that two items write into one file keeps only the last.
        ...[`${item.name}.fixture.tsx`, `${item.name}-driver.ts`]
          .filter((name) => existsSync(join(root, "src/registry", item.name, name)))
          .map((name) => file(target(name), "registry:file", `src/registry/${item.name}/${name}`)),
        file(
          target(`${item.name}.browser.test.tsx`),
          "registry:file",
          `src/registry/${item.name}/${item.name}.browser.test.tsx`,
        ),
        // The copy's own config and the sheet its test loads: the template's, so a project that
        // does not start from the template gets the same setup `npm test` runs.
        content(
          "src/vitest.browser.config.ts",
          "registry:file",
          readTemplate("vitest.browser.config.ts"),
        ),
        content("src/sheet.ts", "registry:file", readTemplate("src/sheet.ts")),
      ]
    : []),
];

const starter = (item: Starter) => ({
  $schema: "https://ui.shadcn.com/schema/registry-item.json",
  name: item.name,
  type: "registry:ui",
  title: item.title,
  description: item.description,
  dependencies: ["@cssints/headless", "@cssints/mise-en-mode", "cssints", ...(item.deps ?? [])],
  // Only what the copied test imports. The runner itself (Vite+ with its browser provider, and
  // the Solid 2 plugin) is the project's: its versions have to agree with the project's
  // `solid-js` rc, which this item cannot know. A scenario walk needs the spec packages; a plain
  // browser test does not.
  devDependencies:
    item.tested && existsSync(join(root, "src/registry", item.name, `${item.name}-driver.ts`))
      ? ["@cssints/apg-specs@^0.28.0", "@quint-machine/core@0.2.0"]
      : [],
  registryDependencies: ["@cssints/theme", ...(item.also ?? [])],
  files: kitFiles(item),
});

const theme = {
  $schema: "https://ui.shadcn.com/schema/registry-item.json",
  name: "theme",
  type: "registry:file",
  title: "Neutral theme",
  description:
    "The neutral theme as plain custom properties, derived from React Aria's starter (Apache-2.0)",
  files: [file(target("theme.css"), "registry:file", "src/registry/theme.css")],
};

const items = [theme, ...STARTERS.map(starter)];

const out = join(root, "public", "r");
mkdirSync(out, { recursive: true });
for (const [name, item] of items.map((item) => [item.name, item] as const)) {
  writeFileSync(join(out, `${name}.json`), `${JSON.stringify(item, null, 2)}\n`);
}

writeFileSync(
  join(out, "registry.json"),
  `${JSON.stringify(
    {
      $schema: "https://ui.shadcn.com/schema/registry.json",
      name: "cssints",
      homepage: "https://ui.cssints.dev",
      items: items.map(({ files, ...rest }) => ({
        ...rest,
        files: files.map(({ content: _content, ...file }) => file),
      })),
    },
    null,
    2,
  )}\n`,
);

// The machine-readable index: what an agent reads before it knows which page to open.
const lines = [
  "# cssints ui",
  "",
  "Styled APG starters over `@cssints/headless` (Solid 2), on one neutral theme.",
  "Behaviour is the npm dependency; a starter adds the component, its sheet and its test.",
  "",
  "Install into a Solid 2 + Vite project (see https://ui.cssints.dev for the template):",
  "",
  "```sh",
  "npx shadcn@latest add @cssints/<name>",
  "```",
  "",
  `Registry: https://ui.cssints.dev/r/{name}.json (index: /r/registry.json)`,
  "",
  "## The catalog",
  "",
  "The items are a closed catalog: an agent composes a screen only from what is listed here, and only with the args each",
  "story declares. `/catalog.json` is that catalog as data — every starter, its story ids, the args each story uses and",
  "the args each one takes (`node apps/ui/scripts/catalog.ts` writes it) — and a screen is",
  '`{"title":"…","blocks":[{"starter":"bars","story":"bars--by-region","args":{"label":"…"}}]}` in a `#screen=` hash of',
  "https://ui.cssints.dev: any starter, story or arg the catalog does not name is refused with the reason, not ignored.",
  "A component is not configured by a schema of its props: it is configured by its CSF story, and its props are typed in",
  "TypeScript — read the item's `tsx` beside the story, or `compile` it through cssints's MCP server.",
  "",
  "## Items",
  "",
  ...STARTERS.map((item) => `- ${item.name}: ${item.description}. \`add @cssints/${item.name}\``),
  "- theme: the neutral theme as plain custom properties; arrives with any starter",
  "",
  "## How a component is written",
  "",
  "A component is one `.tsx`: styles are `cn()`/`cv()` with the theme's tokens, states are the ARIA",
  "attributes the widget announces (`attr()`, `within()`), and `render` replaces a part with another",
  "component or tag. A copy needs `cssints` in the project's Vite config; `theme.ts` and `tokens.ts`",
  "arrive with it, and `theme.css` is the same theme for a project without the plugin. The",
  "combinations are checked in `src/registry/combos.browser.test.tsx`.",
  "",
];
mkdirSync(join(root, "public"), { recursive: true });
writeFileSync(join(root, "public", "llms.txt"), lines.join("\n"));

process.stdout.write(`${items.length} items in ${out}\n`);
