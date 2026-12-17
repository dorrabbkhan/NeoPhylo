// NVDA/Guidepup action helpers for the walk harness.

import type { WindowsKeyCodeCommand } from "@guidepup/guidepup";
import type { NVDAPlaywright } from "@guidepup/playwright";
import type { Locator, Page } from "@playwright/test";

export type Nvda = NVDAPlaywright;

/** A scripted action. `anchor` is metadata, not part of the action: when the
 * step's speech does not match, the harness focuses that element through
 * Playwright and synchronises NVDA back to it before continuing. */
export interface WalkAction {
  (): Promise<void>;
  anchor?: Locator;
}

/** True when this exact element owns DOM focus, including inside a frame. */
async function isFocused(target: Locator): Promise<boolean> {
  return target
    .evaluate((el) => el.ownerDocument.activeElement === el)
    .catch(() => false);
}

/** Press one focus-mode key through NVDA, `count` times. */
export function pressAction(
  nvda: Nvda,
  key: string,
  count = 1,
): WalkAction {
  return async () => {
    for (let i = 0; i < count; i += 1) {
      await nvda.press(key, { capture: true });
    }
  };
}

/** Type text through Guidepup's NVDA keyboard path. */
export function typeAction(nvda: Nvda, text: string): WalkAction {
  return async () => {
    await nvda.type(text, { capture: true });
  };
}

/** Perform one NVDA command (usually a browse-mode quick-nav command). */
export function performAction(
  nvda: Nvda,
  command: WindowsKeyCodeCommand,
  count = 1,
): WalkAction {
  return async () => {
    for (let i = 0; i < count; i += 1) {
      await nvda.perform(command, { capture: true });
    }
  };
}

/** Move the NVDA browse cursor down `count` lines/items. */
export function browseNextAction(nvda: Nvda, count = 1): WalkAction {
  return async () => {
    for (let i = 0; i < count; i += 1) {
      await nvda.next({ capture: true });
    }
  };
}

/** Combine small actions into the single action one scripted step records. */
export function sequenceActions(...actions: readonly WalkAction[]): WalkAction {
  return async () => {
    for (const action of actions) await action();
  };
}

interface FocusSnapshot {
  documentHasFocus: boolean;
  visibilityState: string;
  identity: number;
  tag: string;
  id: string | null;
  role: string | null;
  implicitRole: string;
  tabindex: string | null;
  label: string;
}

async function readFocusSnapshot(page: Page): Promise<FocusSnapshot> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (el === null) {
      return {
        documentHasFocus: document.hasFocus(),
        visibilityState: document.visibilityState,
        identity: 0,
        tag: "no active element",
        id: null,
        role: null,
        implicitRole: "(none)",
        tabindex: null,
        label: "",
      };
    }
    const registryWindow = window as unknown as {
      nvdaFocusRegistry?: { next: number; ids: WeakMap<Element, number> };
    };
    const registry = (registryWindow.nvdaFocusRegistry ??= {
      next: 1,
      ids: new WeakMap<Element, number>(),
    });
    let identity = registry.ids.get(el);
    if (identity === undefined) {
      identity = registry.next;
      registry.next += 1;
      registry.ids.set(el, identity);
    }
    const tag = el.tagName.toLowerCase();
    const implicitRole = (() => {
      if (tag === "a" || tag === "area") {
        return el.hasAttribute("href") ? "link" : "generic";
      }
      if (tag === "button") return "button";
      if (tag === "select") return "combobox";
      if (tag === "textarea") return "textbox";
      if (tag === "li") return "listitem";
      if (tag === "ul" || tag === "ol") return "list";
      if (tag === "nav") return "navigation";
      if (tag === "main") return "main";
      if (tag === "aside") return "complementary";
      if (tag === "header") return "banner";
      if (tag === "footer") return "contentinfo";
      if (tag === "table") return "table";
      if (tag === "tr") return "row";
      if (tag === "th") return "columnheader";
      if (tag === "td") return "cell";
      if (/^h[1-6]$/.test(tag)) return "heading";
      if (tag === "input" && el instanceof HTMLInputElement) {
        const type = el.type.toLowerCase();
        if (type === "button" || type === "submit" || type === "reset") {
          return "button";
        }
        if (type === "checkbox") return "checkbox";
        if (type === "radio") return "radio";
        if (type === "range") return "slider";
        if (type === "search") return "searchbox";
        return "textbox";
      }
      return "generic";
    })();
    const ariaLabel = el.getAttribute("aria-label") ?? "";
    const labelledBy = el.getAttribute("aria-labelledby") ?? "";
    const text = (ariaLabel || el.textContent || "")
      .replaceAll(/\s+/g, " ")
      .trim()
      .slice(0, 160);
    return {
      documentHasFocus: document.hasFocus(),
      visibilityState: document.visibilityState,
      identity,
      tag: el.tagName,
      id: el.id || null,
      role: el.getAttribute("role"),
      implicitRole,
      tabindex: el.getAttribute("tabindex"),
      label: labelledBy === "" ? text : `${text} [aria-labelledby=${labelledBy}]`,
    };
  });
}

function snapshotFingerprint(snapshot: FocusSnapshot): string {
  return [
    String(snapshot.identity),
    snapshot.tag,
    snapshot.id ?? "",
    snapshot.role ?? "",
    snapshot.implicitRole,
    snapshot.tabindex ?? "",
    snapshot.label,
  ].join("\u001f");
}

function formatFocusSnapshot(snapshot: FocusSnapshot): string {
  const parts = [
    snapshot.tag,
    ...(snapshot.id === null ? [] : [`#${snapshot.id}`]),
    `role=${snapshot.role ?? "(none)"}`,
    `implicit-role=${snapshot.implicitRole}`,
    `tabindex=${snapshot.tabindex ?? "(none)"}`,
    `document.hasFocus=${String(snapshot.documentHasFocus)}`,
    `visibility=${snapshot.visibilityState}`,
  ];
  if (snapshot.label !== "") parts.push(`label/text="${snapshot.label}"`);
  return parts.join(" ");
}

function formatFocusSequence(snapshots: readonly string[]): string {
  return snapshots.map((entry, index) => `${index}: ${entry}`).join("\n");
}

/** Tab with NVDA until `target` owns focus. The browser focus is used only
 * as navigation feedback; every Tab keypress itself goes through NVDA. Focus
 * that leaves the document (OS shell or browser chrome) cannot be walked back
 * by sending more Tabs, so the search stops there and reports the whole DOM
 * focus sequence. When document.hasFocus is false, document.activeElement is
 * only the last DOM-focused node, not proof of live OS focus. */
export function tabToAction(
  page: Page,
  nvda: Nvda,
  target: Locator,
  maxTabs = 60,
): WalkAction {
  const action: WalkAction = async () => {
    await target.waitFor({ state: "visible", timeout: 15_000 });
    const snapshots: string[] = [];
    const seen = new Set<string>();
    const recordSnapshot = async (prefix: string): Promise<FocusSnapshot> => {
      const snapshot = await readFocusSnapshot(page);
      snapshots.push(`${prefix}: ${formatFocusSnapshot(snapshot)}`);
      return snapshot;
    };

    const initial = await recordSnapshot("before Tab");
    seen.add(snapshotFingerprint(initial));
    for (let i = 0; i < maxTabs; i += 1) {
      if (await isFocused(target)) return;
      await nvda.press("Tab", { capture: true });
      if (await isFocused(target)) return;
      const snapshot = await recordSnapshot(`after Tab ${i + 1}`);
      if (!snapshot.documentHasFocus) {
        throw new Error(
          `NVDA Tab stopped after ${i + 1} presses because focus left the document (OS shell or browser chrome). Final DOM focus snapshot: ${formatFocusSnapshot(snapshot)}. Focus sequence:\n${formatFocusSequence(snapshots)}`,
        );
      }
      const fingerprint = snapshotFingerprint(snapshot);
      if (seen.has(fingerprint)) {
        throw new Error(
          `NVDA Tab stopped after ${i + 1} presses because sequential focus wrapped or stopped moving. Final DOM focus snapshot: ${formatFocusSnapshot(snapshot)}. Focus sequence:\n${formatFocusSequence(snapshots)}`,
        );
      }
      seen.add(fingerprint);
    }
    const finalSnapshot = await readFocusSnapshot(page);
    throw new Error(
      `NVDA Tab did not reach the expected element within ${maxTabs} presses. Final DOM focus snapshot: ${formatFocusSnapshot(finalSnapshot)}. Focus sequence:\n${formatFocusSequence(snapshots)}`,
    );
  };
  action.anchor = target;
  return action;
}

/** Move down in browse mode until the speech log mentions `needle`. This is
 * for script steps written as "Down through/to" rather than a fixed count. */
export function browseUntilAction(
  nvda: Nvda,
  needle: RegExp,
  maxMoves = 20,
): WalkAction {
  return async () => {
    const startLength = (await nvda.spokenPhraseLog()).length;
    for (let i = 0; i < maxMoves; i += 1) {
      const spoken = await nvda.spokenPhraseLog();
      if (needle.test(spoken.slice(startLength).join("\n"))) return;
      await nvda.next({ capture: true });
    }
  };
}

/** Capture NVDA speech caused by a non-keyboard Playwright action (the file
 * picker is the only scripted case). The action is still external; Guidepup
 * owns the speech capture. */
export function captureExternalAction(
  nvda: Nvda,
  action: WalkAction,
): WalkAction {
  return async () => {
    await nvda.capture(action, { capture: true });
  };
}
