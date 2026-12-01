// Lab print fit (v1.5 Task 11, spec §9.2): a lab loaded into the app
// can print a very wide tree. The screen drawing is allowed to be wider
// than A4; in print the tree must refit instead of relying on the CSS
// max-width scale-down, which scales its text below the 12 px floor.

import { test, expect } from "@playwright/test";

import { stepToEnd, waitForApp } from "./helpers";

/** The A4 printable width in CSS px at the shared 15 mm @page margins
 * (210 − 2·15 = 180 mm at 96 dpi), matching TreeView's PRINT_PANEL_PX. */
const PRINTABLE_W = Math.round(((210 - 2 * 15) * 96) / 25.4); // 680
/** The printable height used for print-emulation layout checks
 * (255 mm at 96 dpi). */
const PRINTABLE_H = Math.round((255 * 96) / 25.4); // 964

test("the widest lab tree prints unclipped with every tree text element at least 12 px", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "print emulation is Chromium-only");
  test.setTimeout(180_000);

  // mega-bootstrap-100 is the shipped lab with the widest tree figure by
  // leaf count (27 leaves; mega-interpreting-support uses the same 27-taxon
  // alignment). The very wide viewport is what exposes the print bug: the
  // screen figure is wider than the A4 printable box, so the print CSS would
  // scale it down unless TreeView refits the figure for print.
  await page.setViewportSize({ width: 2560, height: 1080 });
  await page.goto("/?lab=mega-bootstrap-100");
  await expect(
    page.getByRole("heading", {
      name: "MEGA: 100 bootstrap replicates on 16S rRNA",
    }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Load this lab" }).click();
  await waitForApp(page);
  await stepToEnd(page);

  // The support labels are the tree's smallest text (12 px before any
  // print scaling), so the seeded bootstrap run is part of the figure
  // being checked.
  const controls = page.locator(".col-controls");
  await controls.getByRole("button", { name: /Run bootstrap/ }).click();
  await expect(controls.getByText(/Run complete: /)).toBeVisible({
    timeout: 120_000,
  });

  const svg = page.locator('svg[aria-label="Inferred tree"]');
  await expect(svg).toBeVisible();
  await page.emulateMedia({ media: "print" });
  // Use the printed page's box for the emulated layout: the very wide
  // screen viewport is what exposed the original width bug, but clipping
  // and overlay hit-testing need the same box the print refit targets.
  await page.setViewportSize({ width: PRINTABLE_W, height: PRINTABLE_H });
  // printFit reconciles the emulated print query on a light interval;
  // give that interval, the ResizeObserver and the React render time to
  // land before measuring.
  await page.waitForTimeout(600);

  const leafLayout = await svg.evaluate((el) => {
    const leaves = [...el.querySelectorAll("text")].filter((t) =>
      (t.textContent ?? "").includes("_"),
    );
    return leaves.map((t) => {
      const rect = t.getBoundingClientRect();
      const clippedBy: string[] = [];
      for (
        let ancestor: Element | null = t.parentElement;
        ancestor !== null;
        ancestor = ancestor.parentElement
      ) {
        const style = getComputedStyle(ancestor);
        const overflowY =
          style.overflowY !== "visible" ? style.overflowY : style.overflow;
        if (overflowY === "visible") continue;
        const ancestorRect = ancestor.getBoundingClientRect();
        const bottom = rect.bottom - ancestorRect.top;
        if (bottom > ancestor.clientHeight) {
          const cls =
            typeof ancestor.className === "string" && ancestor.className !== ""
              ? `.${ancestor.className.split(/\s+/).join(".")}`
              : "";
          clippedBy.push(
            `${ancestor.tagName.toLowerCase()}${cls} ` +
              `overflow-y=${overflowY} clientHeight=${ancestor.clientHeight.toFixed(2)} ` +
              `textBottom=${bottom.toFixed(2)}`,
          );
        }
        if (ancestor === document.body) break;
      }
      return { label: t.textContent ?? "", clippedBy };
    });
  });
  expect(
    leafLayout.length,
    "the inferred tree draws the lab's 27 leaf-name text elements",
  ).toBe(27);

  const leafProblems: string[] = [];
  for (const leaf of leafLayout) {
    for (const clipped of leaf.clippedBy) {
      leafProblems.push(`${leaf.label} is clipped by ${clipped}`);
    }
  }

  for (let i = 0; i < leafLayout.length; i++) {
    const hit = await svg.evaluate((el, leafIndex) => {
      const leaves = [...el.querySelectorAll("text")].filter((t) =>
        (t.textContent ?? "").includes("_"),
      );
      const t = leaves[leafIndex];
      t.scrollIntoView({ block: "center", inline: "center" });
      const rect = t.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const hitEl = document.elementFromPoint(x, y);
      const describe = (node: Element | null) => {
        if (node === null) return "nothing";
        const cls =
          typeof node.className === "string" && node.className !== ""
            ? `.${node.className.split(/\s+/).join(".")}`
            : "";
        return `${node.tagName.toLowerCase()}${cls}`;
      };
      return {
        label: t.textContent ?? "",
        x,
        y,
        hit: describe(hitEl),
        insideTree: hitEl !== null && (hitEl === el || el.contains(hitEl)),
      };
    }, i);
    if (!hit.insideTree) {
      leafProblems.push(
        `${hit.label} hit-test at (${hit.x.toFixed(1)}, ${hit.y.toFixed(1)}) ` +
          `reaches ${hit.hit}, outside the inferred tree svg`,
      );
    }
  }
  expect(
    leafProblems,
    leafProblems.length === 0
      ? "no leaf is clipped or overlaid in print"
      : `printed leaf layout problems:\n${leafProblems.join("\n")}`,
  ).toEqual([]);

  const report = await svg.evaluate((el, printableW) => {
    const width = parseFloat(el.getAttribute("width") ?? "0");
    const rect = el.getBoundingClientRect();
    const viewW = (el as SVGSVGElement).viewBox.baseVal.width;
    const screenScale = viewW > 0 ? rect.width / viewW : 1;
    // The explicit printable-box resize normally renders the refit svg at
    // scale 1. Keep the scale calculation as a guard: if the refit fails
    // and the svg stays wider than printableW, the print stylesheet's
    // max-width rule scales it by printableW / width, and this measures
    // the size text would render at in that print layout.
    const printScale = Math.min(1, printableW / width) * screenScale;
    return {
      width,
      screenScale,
      printScale,
      texts: [...el.querySelectorAll("text")].map((t) => ({
        text: t.textContent ?? "",
        fontSize: parseFloat(getComputedStyle(t).fontSize),
        rendered:
          parseFloat(getComputedStyle(t).fontSize) * printScale,
      })),
    };
  }, PRINTABLE_W);

  expect(report.texts.length, "the lab tree draws text").toBeGreaterThan(0);
  const rendered = report.texts.map((t) => t.rendered);
  const min = Math.min(...rendered);
  const smallest = report.texts[rendered.indexOf(min)];
  // SVG geometry lands on fractional device pixels (a 12 px font measures
  // about 11.9998 at scale 1), so compare at centi-pixel precision rather
  // than demanding exact floating-point equality.
  const minRounded = Math.round(min * 100) / 100;
  expect(
    minRounded,
    `smallest printed tree text is "${smallest.text}" at ${min.toFixed(4)} px ` +
      `(svg width ${report.width.toFixed(2)} px, print scale ${report.printScale.toFixed(4)})`,
  ).toBeGreaterThanOrEqual(12);
  expect(
    report.width,
    "the print-fit tree refits inside the A4 printable width",
  ).toBeLessThanOrEqual(PRINTABLE_W + 1);

  await page.setViewportSize({ width: 2560, height: 1080 });
  await page.waitForTimeout(600);
  const pdf = await page.pdf({
    format: "A4",
    margin: { top: "15mm", right: "15mm", bottom: "15mm", left: "15mm" },
  });
  const pageCount =
    pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g)?.length ?? 0;
  expect(
    pageCount,
    "the printed lab ends at its last visible content",
  ).toBe(2);
});
