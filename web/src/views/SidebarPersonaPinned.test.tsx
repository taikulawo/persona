// @vitest-environment jsdom
// The sidebar's Persona row: the main conversation's row, with its shortcut (Mod+Alt+P by default, "Open Persona") shown
// on it and following a rebinding. This fork moved the Persona chats block to the bottom of the sidebar and, after that,
// took the main conversation's row out of it: the row now sits on its own, right above the Agents block, so it is neither
// pinned at the top (#5581 is the upstream arrangement) nor the last block's first row.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// jsdom has no matchMedia (the sidebar's modules read it when they load) and no ResizeObserver (its highlight)
vi.hoisted(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false })) as typeof window.matchMedia;
});
import { setSidebarCollapsed } from "../lib/layout";
import { reset } from "../lib/store";
import { clearBinding, resetAllBindings, setBinding, setShortcutEnabled } from "../lib/shortcuts";
import { useShortcuts } from "../lib/use-shortcuts";
import { Sidebar, SidebarRail } from "./Sidebar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const flush = async () => {
  for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); });
};
const row = () => host.querySelector<HTMLAnchorElement>('a[aria-description="Persona 的主对话"]')!;
const hint = () => row().querySelector("[data-persona-chord]")?.textContent ?? null;

beforeEach(() => {
  localStorage.clear();
  setSidebarCollapsed(false);
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { headers: { "Content-Type": "application/json" } }))));
  history.replaceState(null, "", "/overview");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  reset();
  resetAllBindings();
  vi.unstubAllGlobals();
});

describe("the Persona row", () => {
  it("sits on its own above the Agents block, below the pages and outside the Persona chats block", async () => {
    act(() => root.render(<Sidebar route={{ name: "home" }} onSearch={() => {}} onNewAgent={() => {}} />));
    await flush();
    const list = host.querySelector<HTMLElement>("[data-sidebar-rows]")!;
    // no box pins it at the top any more
    expect(list.querySelector(":scope > [data-sidebar-sticky]")).toBeNull();
    expect(row().textContent).toContain("主对话");
    // it is in its own box, a direct child of the list, right before the Agents block
    const box = row().closest<HTMLElement>("[data-persona-main]")!;
    expect(box.parentElement).toBe(list);
    const groups = [...list.querySelectorAll<HTMLElement>(":scope > [data-sidebar-group]")];
    const pages = groups.find((g) => g.textContent?.includes("页面"))!;
    const chats = groups.at(-1)!;
    const agents = list.querySelector<HTMLElement>("[data-sidebar-agents]")!;
    // after the pages …
    expect(pages.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // … and before the Agents block, which follows it
    expect(box.compareDocumentPosition(agents) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // the Persona chats block is still last, but the main row is no longer in it
    expect(chats.textContent).toContain("Persona 对话");
    expect(chats.contains(row())).toBe(false);
  });

  it("keeps its selected state and its own hover fill (the gliding highlight passes under the pinned box)", async () => {
    act(() => root.render(<Sidebar route={{ name: "persona" }} onSearch={() => {}} onNewAgent={() => {}} />));
    await flush();
    expect(row().getAttribute("aria-current")).toBe("page");
    expect(row().className).toContain("bg-hover-2");
    act(() => root.render(<Sidebar route={{ name: "home" }} onSearch={() => {}} onNewAgent={() => {}} />));
    await flush();
    expect(row().getAttribute("aria-current")).toBeNull();
    expect(row().className).toContain("hover:bg-hover");
  });
});

describe("the Persona shortcut on the row", () => {
  it("shows the default chord, and follows a rebinding, clearing and turning it off", async () => {
    act(() => root.render(<Sidebar route={{ name: "home" }} onSearch={() => {}} onNewAgent={() => {}} />));
    await flush();
    // jsdom is not a Mac: Ctrl
    expect(hint()).toBe("Ctrl+Alt+P");
    expect(row().getAttribute("aria-keyshortcuts")).toBe("Control+Alt+P");
    act(() => setBinding("persona", "Mod+Shift+Y"));
    expect(hint()).toBe("Ctrl+Shift+Y");
    expect(row().getAttribute("aria-keyshortcuts")).toBe("Control+Shift+Y");
    act(() => setShortcutEnabled("persona", false));
    expect(hint()).toBeNull();
    expect(row().hasAttribute("aria-keyshortcuts")).toBe(false);
    act(() => setShortcutEnabled("persona", true));
    expect(hint()).toBe("Ctrl+Shift+Y");
    act(() => clearBinding("persona"));
    expect(hint()).toBeNull();
    act(() => resetAllBindings());
    expect(hint()).toBe("Ctrl+Alt+P");
  });

  it("is in the folded rail's tooltip too", async () => {
    act(() => root.render(<SidebarRail route={{ name: "home" }} onSearch={() => {}} onNewAgent={() => {}} />));
    await flush();
    const persona = host.querySelector<HTMLAnchorElement>('nav a[aria-label="Persona"]')!;
    expect(persona.title).toBe("Persona 的主对话 (Ctrl+Alt+P)");
    act(() => setBinding("persona", "Mod+Shift+Y"));
    expect(persona.title).toBe("Persona 的主对话 (Ctrl+Shift+Y)");
  });

  it("Ctrl+Alt+P opens the main conversation, as a click on the row does", async () => {
    function Shell() {
      useShortcuts({ route: { name: "home" }, narrow: false, toggleDrawer: () => {} });
      return null;
    }
    act(() => root.render(<Shell />));
    expect(location.pathname).toBe("/overview");
    act(() => void dispatchEvent(new KeyboardEvent("keydown", { key: "p", code: "KeyP", ctrlKey: true, altKey: true, bubbles: true, cancelable: true })));
    expect(location.pathname).toBe("/");
  });

  it("in the narrow drawer it closes the drawer too, also when Persona is already open", async () => {
    const close = vi.fn();
    function Shell() {
      useShortcuts({ route: { name: "persona" }, narrow: true, toggleDrawer: () => {}, closeDrawer: close });
      return null;
    }
    act(() => root.render(<Shell />));
    act(() => void dispatchEvent(new KeyboardEvent("keydown", { key: "p", code: "KeyP", ctrlKey: true, altKey: true, bubbles: true, cancelable: true })));
    expect(location.pathname).toBe("/");
    expect(close).toHaveBeenCalledTimes(1);
  });
});
