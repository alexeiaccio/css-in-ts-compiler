import { reset } from "@cssints/reset" with { type: "cssints" };
import {
  borderBottom,
  cn,
  display,
  gap,
  gridTemplateColumns,
  maxWidth,
  p,
} from "cssints" with { type: "cssints" };
import { middleTruncate } from "@cssints/middle-truncate" with { type: "cssints" };

reset();

// middleTruncate() on the outer of three elements: the name stays one piece of text, and when it is wider than the row
// the line shows its start, an ellipsis and its end. The row is 20rem wide, so the long names are cut and the short one
// is not.
const list = cn(maxWidth("20rem"), display("grid"), gap("0.5rem"));
const row = cn(
  display("grid"),
  gridTemplateColumns("minmax(0,1fr) auto"),
  gap("0.75rem"),
  p("0.375rem 0"),
  borderBottom("1px solid rgba(128,128,128,0.35)"),
);
const name = middleTruncate();

const files: ReadonlyArray<readonly [string, string]> = [
  ["Kemi-and-Tolu-wedding-budget-v4-after-venue-call.xlsx", "Nov 10"],
  ["Mums-old-phone-backup-2026-12-09.tar.gz", "Dec 9"],
  ["cv.pdf", "Nov 14"],
  ["Grandma's jollof rice recipe the real one.docx", "Nov 18"],
];

export default function App() {
  return (
    <div className={list}>
      {files.map(([file, date]) => (
        <div className={row}>
          <span className={name} data-name={file}>
            <span>
              <span dir="auto" data-name={file}>
                {file}
              </span>
            </span>
          </span>
          <span>{date}</span>
        </div>
      ))}
    </div>
  );
}
