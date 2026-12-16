/**
 * `@cssints/middle-truncate`: cut a long name in its middle with CSS only. The whole name stays one piece of text (copy,
 * find in page and a screen reader get it); a hidden copy turned on its side measures its width in a size container,
 * and when the name is wider than its row the visible line becomes a right-to-left paragraph of the whole name, an
 * ellipsis and the real text, indented so the row shows its start, `…` and its end. Nothing runs in JavaScript.
 *
 * The markup has three elements and `data-name` on the outer and the inner one (Safari 18 reads `attr()` from the
 * element that uses it):
 *
 * ```tsx
 * <span class={middleTruncate()} data-name={name}>
 *   <span>
 *     <span dir="auto" data-name={name}>{name}</span>
 *   </span>
 * </span>
 * ```
 */
import { scope } from "cssints/plugin";

const CORE =
  "&{display:grid;min-width:0;height:1lh;overflow:clip;white-space:pre-wrap;line-break:anywhere}" +
  "&::before,&::after,&>*{grid-area:1/1}" +
  '&::before,&::after{content:attr(data-name) / "";visibility:hidden}' +
  "&::before{height:0}" +
  "&::after{writing-mode:vertical-lr;text-orientation:sideways;white-space:pre;margin-bottom:-.02px}" +
  "&>*{container:mt/size}" +
  "&>*>*{container-type:size;height:calc(var(--_end,12ch) + 2.5em)}" +
  "@container mt (orientation:portrait){" +
  "&>*>*{display:block;direction:rtl;text-align:end;line-height:calc(1lh + 2em);margin-top:calc(-1lh - 1em);" +
  "text-indent:calc(100cqi - 100cqb + max(1px,min(var(--_end,12ch),100cqi - 2.5em)))}" +
  '&>*>*::before{content:"\\2068" attr(data-name) "\\2069\\2026\\2068" / ""}}' +
  "@container mt (orientation:portrait){&>*>:dir(rtl){direction:ltr}}" +
  '@container (orientation:portrait){&>*>*::before{content:"\\2068" attr(data-name) "\\2069\\2026\\A" / ""}}';

/**
 * Middle truncation for one name: `middleTruncate()` on the outer element of the three-element markup above. The class
 * carries the whole mechanism (the measuring copy, the size container, the portrait rule and the end-only case for a
 * row too narrow for both ends); its methods set the kept end and give tight line-heights room.
 *
 * It sets the element's `display`, `height`, `overflow`, `white-space`, `line-break` and its pseudo-elements, and the
 * children's `grid-area` and `container`, so a condition wraps a method rather than the bare member.
 */
export const { middleTruncate } = scope("middle-truncate", {
  "#core": {
    css: CORE,
    requires: [
      "css.properties.container-type.size",
      "css.properties.content.alt_text",
      "css.properties.line-break.anywhere",
      "css.properties.text-orientation.sideways",
      "css.properties.writing-mode.vertical-lr",
      "css.types.length.lh",
    ],
  },
  middleTruncate: {
    uses: ["core"],
    chain: {
      end: { args: "<length [0,∞]>", emit: (v) => [["--_end", v]] },
      roomy: {
        args: "",
        emit: () => [
          ["box-sizing", "content-box"],
          ["padding-block", "0.25em"],
          ["margin-block", "-0.25em"],
        ],
      },
    },
  },
}).export();
