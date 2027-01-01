"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EXAMPLE_NOTES } from "./WorkedExample";
import {
  generateMinutes,
  minutesToCSV,
  minutesToMarkdown,
  minutesOutputText,
  type Item,
  type ItemKind,
  type Minutes,
} from "@/lib/minutes";
import { downloadBlob, minutesToDocx } from "@/lib/minutes-export";
import { mayReport, track } from "@/lib/shipsite-events";

type Props = { ui: Record<string, string> };

type State = "idle" | "working" | "success" | "error";

const ACCEPT = ".txt,.vtt,.srt,text/plain,text/vtt,application/x-subrip";
const MAX_FILE = 4 * 1024 * 1024;

const SAMPLE_NOTES = `Maya will send the draft by Friday.
Budget not approved.
Decision: move kickoff to Monday.`;

function fmt(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_m, key: string) => String(values[key] ?? ""));
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "meeting"
  );
}

function ItemList({
  kind,
  items,
  ui,
  onEdit,
}: {
  kind: ItemKind;
  items: Item[];
  ui: Record<string, string>;
  onEdit: (kind: ItemKind, id: string, text: string) => void;
}) {
  if (items.length === 0) return null;
  const kindLabels: Record<string, string> = {
    decision: ui.decisions,
    action: ui.actions,
    question: ui.questions,
    motion: ui.motions,
    rejected: ui.rejected,
  };
  return (
    <ul className="mins-list">
      {items.map((it) => (
        <li key={it.id} className="mins-item" data-kind={it.kind}>
          <div
            className="mins-text"
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-label={`${ui.resultTitle}: ${kindLabels[kind]}`}
            onBlur={(e) => {
              const next = (e.currentTarget.textContent ?? "").replace(/\s+/g, " ").trim();
              if (!next) e.currentTarget.textContent = it.text;
              else if (next !== it.text) onEdit(kind, it.id, next);
            }}
          >
            {it.text}
          </div>
          <div className="mins-meta">
            {it.owner ? (
              <span className="mins-tag">
                {ui.ownerLabel}: <strong>{it.owner}</strong>
              </span>
            ) : null}
            {it.deadline ? (
              <span className="mins-tag">
                {ui.deadlineLabel}: <strong>{it.deadline}</strong>
              </span>
            ) : null}
            {it.vote ? (
              <span className="mins-tag">
                {ui.voteLabel}: <strong>{it.vote}</strong>
              </span>
            ) : null}
            <span className="mins-source">
              {it.speaker ? `${it.speaker} · ` : ""}
              {it.time ? `${ui.sourceTime} ${it.time} · ` : ""}
              {ui.sourceLine} {it.line}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function MinutesGenerator({ ui }: Props) {
  const [notes, setNotes] = useState<string>("");
  const [meetingDate, setMeetingDate] = useState<string>("");
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState<string>("");
  const [status, setStatus] = useState<string>("");
  const [minutes, setMinutes] = useState<Minutes | null>(null);
  const [attendeesText, setAttendeesText] = useState<string>("");
  const [fileName, setFileName] = useState<string>("");
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const outputRef = useRef<HTMLDivElement | null>(null);
  const notesRef = useRef<HTMLTextAreaElement | null>(null);

  const [previous, setPrevious] = useState<{
    notes: string;
    meetingDate: string;
    minutes: Minutes | null;
    attendeesText: string;
    fileName: string;
  } | null>(null);
  // Invalidate older asynchronous file reads and draft timers when switching meetings.
  const revision = useRef(0);

  const hasNotes = notes.trim().length > 0;

  const setNotesFrom = (value: string) => {
    revision.current++;
    setBusy(false);
    setNotes(value);
    setMinutes(null);
    setAttendeesText("");
    setState("idle");
    setError("");
    setStatus("");
  };

  const fillSample = useCallback((sample: string) => {
    revision.current++;
    setBusy(false);
    const sameExample = notes === EXAMPLE_NOTES || notes === SAMPLE_NOTES;
    setPrevious((saved) => saved && sameExample ? saved : { notes, meetingDate, minutes, attendeesText, fileName });
    setNotes(sample);
    setMeetingDate("");
    setMinutes(null);
    setAttendeesText("");
    setState("idle");
    setError("");
    setStatus(ui.sampleLoaded);
    setFileName("");
    notesRef.current?.focus();
  }, [notes, meetingDate, minutes, attendeesText, fileName, ui.sampleLoaded]);

  useEffect(() => {
    const onSample = () => {
      fillSample(EXAMPLE_NOTES);
      document.getElementById("tool")?.scrollIntoView({ block: "start" });
    };
    window.addEventListener("mmg:load-sample", onSample);
    return () => window.removeEventListener("mmg:load-sample", onSample);
  }, [fillSample]);

  const undoSample = () => {
    if (!previous) return;
    revision.current++;
    setBusy(false);
    setNotes(previous.notes);
    setMeetingDate(previous.meetingDate);
    setMinutes(previous.minutes);
    setAttendeesText(previous.attendeesText);
    setFileName(previous.fileName);
    setState(previous.minutes ? "success" : "idle");
    setError("");
    setStatus("");
    setPrevious(null);
    notesRef.current?.focus();
  };

  const readFile = useCallback(
    async (file: File) => {
      const reading = ++revision.current;
      setBusy(false);
      setError("");
      if (file.size > MAX_FILE) {
        setState("error");
        setError(ui.errorTooBig);
        return;
      }
      try {
        const text = await file.text();
        if (reading !== revision.current) return;
        if (!text.trim()) {
          setState("error");
          setError(ui.errorEmpty);
          return;
        }
        setPrevious(null);
        setNotes(text);
        setMinutes(null);
        setAttendeesText("");
        setState("idle");
        setStatus("");
        setFileName(file.name);
      } catch {
        if (reading !== revision.current) return;
        setState("error");
        setError(ui.errorFile);
      }
    },
    [ui.errorEmpty, ui.errorFile, ui.errorTooBig],
  );

  const run = useCallback(() => {
    if (busy) return;
    const drafting = ++revision.current;
    const source = notes.trim();
    if (!source) {
      setState("error");
      setError(ui.errorEmpty);
      notesRef.current?.focus();
      return;
    }
    setError("");
    setBusy(true);
    setState("working");
    setStatus(ui.primaryWorking);
    // This tool reports its own task steps: the root carries
    // data-shipsite-manual-tasks, so the SiteEvents watcher skips its
    // transition path and the run path reports here instead.
    if (mayReport()) track("task_start");
    // Yield a frame so the working state paints before the synchronous parse.
    window.setTimeout(() => {
      try {
        if (drafting !== revision.current) return;
        const result = generateMinutes(source);
        if (meetingDate) {
          result.title = `${result.title} — ${meetingDate}`;
        }
        setMinutes(result);
        setAttendeesText(result.attendees.join(", "));
        setState("success");
        setStatus(ui.resultReady);
        setBusy(false);
        if (mayReport()) track("task_complete");
        window.setTimeout(() => {
          if (drafting !== revision.current) return;
          outputRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }, 30);
      } catch {
        setState("error");
        setError(ui.errorEmpty);
        setStatus("");
        setBusy(false);
        if (mayReport()) track("task_error");
      }
    }, 30);
  }, [busy, meetingDate, notes, ui]);

  const current = useMemo<Minutes | null>(() => {
    if (!minutes) return null;
    const names = attendeesText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return { ...minutes, attendees: names };
  }, [attendeesText, minutes]);

  const editItem = (kind: ItemKind, id: string, text: string) => {
    setMinutes((m) => {
      if (!m) return m;
      const patch = (list: Item[]) => list.map((it) => (it.id === id ? { ...it, text } : it));
      switch (kind) {
        case "decision":
          return { ...m, decisions: patch(m.decisions) };
        case "action":
          return { ...m, actions: patch(m.actions) };
        case "question":
          return { ...m, questions: patch(m.questions) };
        case "motion":
          return { ...m, motions: patch(m.motions) };
        default:
          return { ...m, rejected: patch(m.rejected) };
      }
    });
  };

  const baseName = () => slug(minutes?.title ?? "meeting-minutes") + (meetingDate ? "" : `-${todayISO()}`);

  const exportDocx = async () => {
    if (!current) return;
    try {
      const bytes = minutesToDocx(current);
      await downloadBlob(
        `${baseName()}.docx`,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        bytes.slice().buffer as ArrayBuffer
      );
    } catch {
      setError(ui.exportError);
    }
  };

  const exportCsv = () => {
    if (!current) return;
    try {
      downloadBlob(`${baseName()}-actions.csv`, "text/csv;charset=utf-8", minutesToCSV(current));
    } catch {
      setError(ui.exportError);
    }
  };

  const exportMarkdown = () => {
    if (!current) return;
    try {
      downloadBlob(`${baseName()}.md`, "text/markdown;charset=utf-8", minutesToMarkdown(current));
    } catch {
      setError(ui.exportError);
    }
  };

  const exportPlain = () => {
    if (!current) return;
    try {
      downloadBlob(`${baseName()}.txt`, "text/plain;charset=utf-8", minutesOutputText(current));
    } catch {
      setError(ui.exportError);
    }
  };

  const copyText = async () => {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(minutesOutputText(current));
      setStatus(ui.copyDone);
    } catch {
      setStatus(ui.copyFailed);
    }
  };

  const startOver = () => {
    revision.current++;
    setBusy(false);
    setPrevious(null);
    setNotes("");
    setMeetingDate("");
    setMinutes(null);
    setAttendeesText("");
    setState("idle");
    setError("");
    setStatus("");
    setFileName("");
    notesRef.current?.focus();
  };

  return (
    <div
      className="mins-tool"
      data-capability="minutes-generator"
      data-operation="tool-spec"
      data-shipsite-manual-tasks=""
      data-state={state}
      data-tool-input-error={state === "error" ? "true" : undefined}
    >
      <div className="mins-panes">
        <div className="mins-pane mins-source-pane">
          <div className="mins-field-head">
            <label htmlFor="mins-notes" className="mins-label">
              {ui.notesLabel}
            </label>
            <button type="button" className="mins-quiet" onClick={() => fillSample(SAMPLE_NOTES)} data-shipsite-sample data-shipsite-example="">
              {ui.sampleButton}
            </button>
          </div>
          <textarea
            id="mins-notes"
            ref={notesRef}
            className="mins-notes"
            data-tool-input="notes"
            value={notes}
            spellCheck
            placeholder={ui.notesPlaceholder}
            onChange={(e) => setNotesFrom(e.target.value)}
            rows={10}
          />
          <div className="mins-input-row">
            <div
              className={"mins-file" + (dragOver ? " is-drag" : "")}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void readFile(f);
              }}
            >
              <label className="mins-file-btn" htmlFor="mins-file">
                {ui.chooseFile}
              </label>
              <input
                id="mins-file"
                ref={fileRef}
                type="file"
                accept={ACCEPT}
                className="mins-file-input"
                data-tool-input="file"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void readFile(f);
                  e.target.value = "";
                }}
              />
              <span className="mins-file-name">{fileName || ui.fileHint}</span>
            </div>
            <details className="mins-advanced">
              <summary className="mins-advanced-summary">{ui.advancedLabel}</summary>
              <div className="mins-date">
                <label htmlFor="mins-date" className="mins-label mins-label-sm">
                  {ui.dateLabel}
                </label>
                <input
                  id="mins-date"
                  type="date"
                  className="mins-date-input"
                  data-tool-input="meeting-date"
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                />
              </div>
            </details>
          </div>
          {previous ? (
            <div>
              {status === ui.sampleLoaded ? <p role="status" className="mins-status">{status}</p> : null}
              <button type="button" className="mins-quiet" onClick={undoSample}>Undo sample</button>
            </div>
          ) : null}
          <div className="mins-action-row">
            <button
              type="button"
              className={"mins-primary" + (hasNotes ? "" : " is-not-ready")}
              data-jtbd-action="generate"
              onClick={run}
            >
              {busy ? ui.primaryWorking : hasNotes ? ui.primaryReady : ui.primaryNotReady}
            </button>
            {notes.trim() !== "" || minutes || fileName ? (
              <button type="button" className="mins-quiet mins-clear" onClick={startOver}>
                {ui.clearButton}
              </button>
            ) : null}
          </div>
          {error ? (
            <p className="mins-error" role="alert" data-tool-error="">
              {error}
            </p>
          ) : null}
          {state === "working" ? (
            <div className="mins-working" role="status" aria-live="polite">
              <progress className="mins-progress" aria-label={ui.primaryWorking} />
              <span>{ui.primaryWorking}</span>
            </div>
          ) : null}
        </div>

        <div className="mins-pane mins-result-pane">
          {current && state === "success" ? (
            <div className="mins-result" data-tool-output="" ref={outputRef}>
              <div className="mins-result-head">
                <h2 className="mins-result-title">{ui.resultTitle}</h2>
                {meetingDate ? <span className="mins-result-date">{meetingDate}</span> : null}
              </div>
              <p className="mins-stats">
                {fmt(ui.statsLine, { turns: current.stats.turns, words: current.stats.words })}
                {current.stats.duplicatesRemoved > 0
                  ? " · " + fmt(ui.duplicatesLine, { n: current.stats.duplicatesRemoved })
                  : ""}
                {current.durationLabel ? ` · ${current.durationLabel}` : ""}
              </p>

              <section className="mins-block">
                <h3 className="mins-h">{ui.attendees}</h3>
                {minutes && minutes.attendees.length > 0 ? (
                  <input
                    className="mins-attendees"
                    aria-label={ui.attendees}
                    value={attendeesText}
                    onChange={(e) => setAttendeesText(e.target.value)}
                  />
                ) : (
                  <p className="mins-empty">{ui.attendeesEmpty}</p>
                )}
              </section>

              {current.decisions.length > 0 ? (
                <section className="mins-block">
                  <h3 className="mins-h">{ui.decisions}</h3>
                  <ItemList kind="decision" items={current.decisions} ui={ui} onEdit={editItem} />
                </section>
              ) : null}

              {current.actions.length > 0 ? (
                <section className="mins-block">
                  <h3 className="mins-h">{ui.actions}</h3>
                  <ItemList kind="action" items={current.actions} ui={ui} onEdit={editItem} />
                </section>
              ) : null}

              {current.questions.length > 0 ? (
                <section className="mins-block">
                  <h3 className="mins-h">{ui.questions}</h3>
                  <ItemList kind="question" items={current.questions} ui={ui} onEdit={editItem} />
                </section>
              ) : null}

              {current.motions.length > 0 ? (
                <section className="mins-block">
                  <h3 className="mins-h">{ui.motions}</h3>
                  <ItemList kind="motion" items={current.motions} ui={ui} onEdit={editItem} />
                </section>
              ) : null}

              {current.rejected.length > 0 ? (
                <section className="mins-block">
                  <h3 className="mins-h">{ui.rejected}</h3>
                  <ItemList kind="rejected" items={current.rejected} ui={ui} onEdit={editItem} />
                </section>
              ) : null}

              {current.decisions.length +
                current.actions.length +
                current.questions.length +
                current.motions.length +
                current.rejected.length ===
              0 ? (
                <p className="mins-empty">{ui.noItems}</p>
              ) : null}

              <p className="mins-edit-hint">{ui.editHint}</p>

              <div className="mins-exports">
                <button type="button" className="mins-export" data-export="docx" onClick={() => void exportDocx()}>
                  {ui.exportDocx}
                </button>
                <details className="mins-more-exports">
                  <summary className="mins-advanced-summary">{ui.moreFormats}</summary>
                  <div className="mins-exports-row">
                    <button type="button" className="mins-export" data-export="csv" onClick={exportCsv}>
                      {ui.exportCsv}
                    </button>
                    <button type="button" className="mins-export" data-export="md" onClick={exportMarkdown}>
                      {ui.exportMarkdown}
                    </button>
                    <button type="button" className="mins-export" data-export="copy" onClick={() => void copyText()}>
                      {ui.copyText}
                    </button>
                    <button type="button" className="mins-export" data-export="txt" onClick={exportPlain}>
                      {ui.printButton}
                    </button>
                  </div>
                </details>
              </div>
              {status ? (
                <p className="mins-status" role="status" aria-live="polite">
                  {status}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="mins-placeholder" aria-hidden={state !== "error"}>
              <p className="mins-placeholder-hint">{ui.resultEmptyHint}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
