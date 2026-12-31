import {
  clearHistory,
  deleteHistory,
  drawReading,
  listHistory,
  loadCardImages,
  SPREADS,
  type HistoryEntry,
  type SpreadType,
} from "./api";
import { setCardImages } from "./card-image";
import { armConfirm, formatDate, renderHistory } from "./history";
import { renderReading, revealAll } from "./render";

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

function show(el: HTMLElement, text: string | null) {
  el.textContent = text ?? "";
  el.hidden = !text;
}

// カードのドット絵 (アプリのデータフォルダの cards/) を起動時に 1 回だけ読み込む。
// 読めなくても SVG の簡易版で動くので、失敗は無視する。
loadCardImages()
  .then(setCardImages)
  .catch(() => setCardImages([]));

window.addEventListener("DOMContentLoaded", () => {
  const form = $<HTMLFormElement>("#draw-form");
  const drawBtn = $<HTMLButtonElement>("#draw-form button[type=submit]");
  const select = $<HTMLSelectElement>("#spread-select");
  const readingEl = $("#reading");
  const errorEl = $("#error");
  const warningEl = $("#warning");
  const captionEl = $("#reading-caption");
  const revealAllBtn = $<HTMLButtonElement>("#reveal-all");
  const historyList = $("#history-list");
  const historyCount = $("#history-count");
  const historyError = $("#history-error");
  const historyClear = $<HTMLButtonElement>("#history-clear");

  for (const { type, label } of SPREADS) {
    select.add(new Option(label, type));
  }

  /** 履歴を読み直す。直前の操作が失敗していれば、そのメッセージ (actionError) を残す。 */
  async function refreshHistory(actionError: string | null = null) {
    try {
      const entries = await listHistory();
      show(historyError, actionError);
      historyCount.textContent = `(${entries.length})`;
      historyClear.hidden = entries.length === 0;
      renderHistory(historyList, entries, { onOpen: openEntry, onDelete: removeEntry });
    } catch (err) {
      show(historyError, `履歴を読み込めませんでした: ${err}`);
      historyClear.hidden = false; // 壊れた履歴は「すべて削除」で新しく始められる
    }
  }

  function openEntry(entry: HistoryEntry) {
    renderReading(readingEl, entry.reading);
    revealAll(readingEl);
    revealAllBtn.hidden = true;
    // 直前の占いについてのメッセージは、開いた履歴とは関係ない
    show(errorEl, null);
    show(warningEl, null);
    show(captionEl, `${formatDate(entry.created_at)} の結果`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function removeEntry(entry: HistoryEntry) {
    return changeHistory(() => deleteHistory(entry.id));
  }

  async function changeHistory(change: () => Promise<unknown>) {
    let error: string | null = null;
    try {
      await change();
    } catch (err) {
      error = `削除に失敗しました: ${err}`;
    }
    await refreshHistory(error);
  }

  revealAllBtn.addEventListener("click", () => revealAll(readingEl));

  armConfirm(historyClear, "本当に削除しますか？", () => changeHistory(clearHistory));

  // 占いはすぐ終わるので、ダブルクリックの 2 回目は「処理中」では防げない。クリックの時点で止める
  drawBtn.addEventListener("click", (e) => {
    if (e.detail > 1) e.preventDefault();
  });

  let drawing = false;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (drawing) return;
    drawing = true;
    show(errorEl, null);
    try {
      const { reading, history_error } = await drawReading(select.value as SpreadType);
      renderReading(readingEl, reading);
      revealAllBtn.hidden = false;
      show(captionEl, null);
      show(warningEl, history_error && `履歴に保存できませんでした: ${history_error}`);
    } catch (err) {
      show(errorEl, `占いに失敗しました: ${err}`);
    } finally {
      drawing = false;
    }
    await refreshHistory();
  });

  refreshHistory();
});
