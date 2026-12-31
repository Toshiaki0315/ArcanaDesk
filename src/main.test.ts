/// <reference types="vite/client" />
import { beforeEach, describe, expect, it, vi } from "vitest";
import indexHtml from "../index.html?raw";
import type { HistoryEntry, Reading } from "./api";
import * as api from "./api";

vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  loadCardImages: vi.fn(async () => []),
  listHistory: vi.fn(),
  deleteHistory: vi.fn(),
  clearHistory: vi.fn(),
  drawReading: vi.fn(),
}));

const reading: Reading = {
  spread: "one_oracle",
  cards: [
    {
      position: 0,
      position_name: "メッセージ",
      card: { id: 0, name: "The Fool", suit: "MajorArcana", is_reversed: false },
    },
  ],
};
const entry: HistoryEntry = { id: 1, created_at: 1_700_000_000_000, reading };

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const text = (selector: string) => $(selector).textContent;
const settle = () => new Promise((resolve) => setTimeout(resolve));
/** 実際のマウス操作と同じく、連打の回数 (detail) を付けてクリックする。 */
const click = (selector: string, detail = 1) =>
  $(selector).dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true, detail }),
  );

// main.ts は読み込み時に 1 回だけ DOMContentLoaded を待つので、その処理を取り出して毎回呼ぶ
const addListener = vi.spyOn(window, "addEventListener");
await import("./main");
const start = addListener.mock.calls.find(([type]) => type === "DOMContentLoaded")![1] as () => void;
addListener.mockRestore();

beforeEach(async () => {
  vi.mocked(api.listHistory).mockReset().mockResolvedValue([entry]);
  vi.mocked(api.deleteHistory).mockReset().mockResolvedValue(true);
  vi.mocked(api.clearHistory).mockReset().mockResolvedValue(undefined);
  vi.mocked(api.drawReading).mockReset().mockResolvedValue({ reading, history_error: null });
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  document.body.innerHTML = indexHtml.match(/<main[\s\S]*<\/main>/)![0];
  start();
  await settle();
});

describe("history messages", () => {
  it("keeps the error visible when deleting an entry fails", async () => {
    vi.mocked(api.deleteHistory).mockRejectedValue("disk full");
    click(".history-delete");
    await settle();
    expect(text("#history-error")).toBe("削除に失敗しました: disk full");
    expect($("#history-error").hidden).toBe(false);
  });

  it("keeps the error visible when clearing the history fails", async () => {
    vi.mocked(api.clearHistory).mockRejectedValue("disk full");
    click("#history-clear");
    click("#history-clear");
    await settle();
    expect(text("#history-error")).toBe("削除に失敗しました: disk full");
  });

  it("removes the error once a later delete succeeds", async () => {
    vi.mocked(api.deleteHistory).mockRejectedValueOnce("disk full");
    click(".history-delete");
    await settle();
    click(".history-delete");
    await settle();
    expect($("#history-error").hidden).toBe(true);
  });

  it("offers the clear button when the history cannot be read", async () => {
    vi.mocked(api.listHistory).mockResolvedValueOnce([]);
    click(".history-delete");
    await settle();
    expect($("#history-clear").hidden).toBe(true);

    vi.mocked(api.listHistory).mockRejectedValue("broken");
    $("form").dispatchEvent(new Event("submit", { cancelable: true }));
    await settle();
    expect(text("#history-error")).toBe("履歴を読み込めませんでした: broken");
    expect($("#history-clear").hidden).toBe(false);
  });

  it("removes the messages about the last draw when a past reading is opened", async () => {
    vi.mocked(api.drawReading).mockResolvedValue({ reading, history_error: "disk full" });
    click("button[type=submit]");
    await settle();
    expect(text("#warning")).toBe("履歴に保存できませんでした: disk full");
    click(".history-open");
    expect($("#warning").hidden).toBe(true);

    vi.mocked(api.drawReading).mockRejectedValue("boom");
    click("button[type=submit]");
    await settle();
    expect(text("#error")).toBe("占いに失敗しました: boom");
    click(".history-open");
    expect($("#error").hidden).toBe(true);
  });
});

describe("drawing", () => {
  it("draws once per click", async () => {
    click("button[type=submit]");
    await settle();
    click("button[type=submit]");
    await settle();
    expect(api.drawReading).toHaveBeenCalledTimes(2);
  });

  it("draws only once on a double click, even if the first draw has finished", async () => {
    click("button[type=submit]", 1);
    await settle();
    click("button[type=submit]", 2);
    await settle();
    expect(api.drawReading).toHaveBeenCalledTimes(1);
  });

  it("ignores another submit while a draw is in progress, then accepts the next one", async () => {
    const submit = () => $("form").dispatchEvent(new Event("submit", { cancelable: true }));
    submit();
    submit();
    await settle();
    expect(api.drawReading).toHaveBeenCalledTimes(1);

    vi.mocked(api.drawReading).mockRejectedValueOnce("boom");
    submit();
    await settle();
    submit();
    await settle();
    expect(api.drawReading).toHaveBeenCalledTimes(3);
  });
});
