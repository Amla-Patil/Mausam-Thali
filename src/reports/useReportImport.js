import { useState, useRef, useEffect } from "react";
import { sample } from "../data";
import { cloudAvailable, cloudClient } from "./cloud";
import { readDocument } from "./local";
import { readPanel } from "./panel.js";
import { blank } from "../biomarkers.js";
export function useReportImport(draft, setOptions, access) {
  const active = useRef(null),
    retryFile = useRef(null);
  const [stage, setStage] = useState("");
  const [review, setReview] = useState(null);
  const [issue, setIssue] = useState("");
  const [ticket, setTicket] = useState(null);
  const [retryable, setRetryable] = useState(false);
  const client = cloudClient(undefined, access?.reportToken);
  useEffect(
    () => () => {
      active.current?.abort();
      retryFile.current = null;
    },
    [],
  );
  function stop() {
    active.current?.abort();
    active.current = null;
    setStage("");
  }
  function reset() {
    stop();
    retryFile.current = null;
    setRetryable(false);
    setIssue("");
    setReview(null);
    setOptions((o) => ({ ...o, ranges: [] }));
  }
  function cancel() {
    stop();
    setIssue("Cancelled. You can retry or enter values manually.");
  }
  async function remove() {
    if (!ticket) return;
    try {
      await client.remove(ticket);
      setTicket(null);
    } catch {
      setIssue(
        "Cloud deletion was not confirmed. Sign in again and retry deletion.",
      );
    }
  }
  function clear() {
    reset();
    draft(blank());
    void remove();
  }
  function demo(values = sample) {
    reset();
    draft([...values], true, "Fictional example. Review before confirming.");
  }
  async function load(file, mode = "text", consent = false) {
    if (active.current || !file) return;
    reset();
    draft(blank(), false, "import");
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    const update = (s) => {
      if (active.current === controller) setStage(s);
    };
    update("Reading document");
    if (file.size > 0 && file.size <= 8 * 1024 * 1024) {
      retryFile.current = file;
      setRetryable(true);
    }
    const timer = setTimeout(() => {
      if (active.current === controller) {
        stop();
        setIssue("Processing timed out. Retry or enter your values manually.");
      }
    }, 240000);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    try {
      const cloud = (file, kind) => {
        if (!cloudAvailable(access) || ticket || consent !== true)
          throw Error();
        return client.run(file, kind, {
          signal,
          stage: update,
          consent,
          onTicket: setTicket,
        });
      };
      const data = await readDocument(file, {
        mode,
        signal,
        stage: update,
        cloud,
      });
      signal.throwIfAborted();
      update("Identifying biomarkers");
      if (data.lines) await new Promise((r) => setTimeout(r, 30));
      signal.throwIfAborted();
      const { fields, unknown } = data.fields ? data : readPanel(data.lines);
      update("Validating measurements");
      if (data.lines) await new Promise((r) => setTimeout(r, 30));
      signal.throwIfAborted();
      setReview({
        fields,
        unknown,
        documentName: file.name,
        source: data.source,
      });
      draft(
        fields.map((f) => f.value),
        false,
        data.source === "CSV"
          ? fields.filter((f) => f.value != null).length === 6
            ? "Six values imported locally. Verify them below."
            : "CSV imported locally. Verify each result."
          : "",
      );
      if (fields.every((f) => f.value === null))
        setIssue(
          "No reliable results found. Try local OCR or enter measurements manually.",
        );
      if (
        fields.some((f) => f.value != null) &&
        fields.every((f) => !f.rows.length || f.value != null)
      ) {
        retryFile.current = null;
        setRetryable(false);
      }
    } catch {
      if (!signal.aborted)
        setIssue(
          mode === "text" && /\.(jpe?g|png)$/i.test(file.name)
            ? "Photos need local OCR. Select it above and retry."
            : mode === "cloud"
              ? "Cloud processing failed. Retry locally or enter values manually."
              : "Unable to read this file. Check the format, page limit and file size. Try local OCR for scans, or enter values manually.",
        );
    } finally {
      clearTimeout(timer);
      if (active.current === controller) {
        active.current = null;
        setStage("");
      }
    }
  }
  return {
    cloudEnabled: cloudAvailable(access),
    load,
    stage,
    review,
    issue,
    clear,
    reset,
    demo,
    cancel,
    ticket,
    remove,
    retryable,
    retry: (...args) => load(retryFile.current, ...args),
    release: () => {
      retryFile.current = null;
      setRetryable(false);
      setIssue("");
    },
  };
}
