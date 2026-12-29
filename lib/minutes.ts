// Meeting Minutes Generator — the engine.
// Pure, dependency-free: takes a raw transcript (plain speaker turns, or WebVTT / SRT
// caption files) and returns a structured draft: attendees, decisions, action items
// with owner and deadline, unresolved questions, motions and votes, rejected
// proposals, each tied back to the speaker, timestamp and source line.

export type Segment = {
  speaker: string;
  time: string;
  text: string;
  line: number;
};

export type ItemKind = "decision" | "action" | "question" | "motion" | "rejected";
export type Item = {
  id: string;
  kind: ItemKind;
  text: string;
  speaker: string;
  time: string;
  line: number;
  owner?: string;
  deadline?: string;
  vote?: string;
};

export type Minutes = {
  title: string;
  segments: Segment[];
  attendees: string[];
  decisions: Item[];
  actions: Item[];
  questions: Item[];
  motions: Item[];
  rejected: Item[];
  durationLabel: string;
  stats: { words: number; turns: number; duplicatesRemoved: number };
};

const TIMESTAMP = String.raw`\d{1,2}:\d{2}(?::\d{2})?`;
const SPEAKER_LINE = new RegExp(
  String.raw`^\s*(?:\[?(${TIMESTAMP})\]?\s*)?([A-Z][A-Za-z.'’-]*(?:\s+[A-Z][A-Za-z.'’-]*){0,3})\s*(?:\((${TIMESTAMP})\))?\s*:\s*(.+)$`,
);
const BARE_TIME_SPEAKER = new RegExp(
  String.raw`^\s*(?:\[?(${TIMESTAMP})\]?\s+)?([A-Z][A-Za-z.'’-]*(?:\s+[A-Z][A-Za-z.'’-]*){0,3})\s*[—–-]\s*(.+)$`,
);
const CUE_TIMING = new RegExp(String.raw`^(?:(${TIMESTAMP})[.,]?\d*\s*-->\s*(${TIMESTAMP}))`);
const FILLER = /^(?:\(?(?:laughter|applause|crosstalk|inaudible|music|silence)\)?[.!]?|\[[^\]]{0,40}\])$/i;

const ABBREVIATIONS = /(?:^|[\s(])(?:mr|mrs|ms|dr|prof|sr|jr|vs|etc|e\.g|i\.e|no|fig|st|ave|inc|ltd|co|approx|dept|est|p\.s)\.$/i;

function words(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function dedupeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Sentence split tolerant of common abbreviations ("Dr. Chen", "e.g. ...", "U.S."). */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  const re = /[.!?]+["')\]]?\s+/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const end = match.index + match[0].length;
    const head = text.slice(start, end);
    if (ABBREVIATIONS.test(head.trim()) || /\b[A-Z]\.$/.test(head.trim())) continue;
    const piece = text.slice(start, end).trim();
    if (piece) out.push(piece);
    start = end;
  }
  const tail = text.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

function splitCaptionSentences(text: string): string[] {
  // Captions rarely carry punctuation: they arrive as one line per caption cue. Treat each
  // cue line as its own sentence so a decision and a deadline land in separate items.
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => splitSentences(line));
}

function looksLikeSpeaker(name: string): boolean {
  if (name.length > 60) return false;
  if (name.split(/\s+/).length > 5) return false;
  if (/^(?:note|notes|agenda|topic|subject|title|date|time|attendees|present|absent|action|action items|decision|decisions|minutes)\b/i.test(name)) return false;
  return true;
}

function parseCueFile(lines: string[]): Segment[] {
  const segments: Segment[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const timing = CUE_TIMING.exec(line.trim());
    if (timing) {
      const time = timing[1];
      const startLine = i + 1;
      i += 1;
      const buffer: string[] = [];
      while (i < lines.length && lines[i].trim() !== "" && !CUE_TIMING.test(lines[i].trim()) && !/^\d+$/.test(lines[i].trim())) {
        buffer.push(lines[i].trim());
        i += 1;
      }
      let text = dedupeText(buffer.join(" "));
      if (!text) continue;
      let speaker = "";
      const voice = /^<v\s+([^>]+)>([\s\S]*?)(?:<\/v>)?$/i.exec(text);
      if (voice) {
        speaker = dedupeText(voice[1]);
        text = dedupeText(voice[2]);
      } else {
        const named = /^([A-Z][A-Za-z.'’-]*(?:\s+[A-Z][A-Za-z.'’-]*){0,3})\s*:\s*(.+)$/.exec(text);
        if (named && looksLikeSpeaker(named[1])) {
          speaker = named[1];
          text = dedupeText(named[2]);
        }
      }
      if (!text || FILLER.test(text)) continue;
      segments.push({ speaker: speaker || "Speaker", time, text, line: startLine });
      continue;
    }
    i += 1;
  }
  return segments;
}

function parsePlainTranscript(lines: string[]): Segment[] {
  const segments: Segment[] = [];
  let openSpeakerBlock = false;
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index];
    const text = raw.trim();
    if (!text) continue;
    if (/^(?:[A-Z][A-Z\s]{2,}:?)$/.test(text) && text.length <= 40) continue; // ALL CAPS heading
    const match = SPEAKER_LINE.exec(raw) ?? BARE_TIME_SPEAKER.exec(raw);
    if (match && looksLikeSpeaker(match[2])) {
      const time = match[1] ?? match[3] ?? "";
      let body = dedupeText(match[4]);
      let speaker = match[2];
      // Some exports wrap "Sarah Chen: 10:14 — text"; pull the time back out of the body.
      if (!time) {
        const embedded = new RegExp(String.raw`^\(?(${TIMESTAMP})\)?\s*[—–:-]?\s*(.*)$`).exec(body);
        if (embedded && embedded[2].length > 0) {
          body = dedupeText(embedded[2]);
          segments.push({ speaker, time: embedded[1], text: body, line: index + 1 });
          openSpeakerBlock = true;
          continue;
        }
      }
      if (body && !FILLER.test(body)) {
        segments.push({ speaker, time, text: body, line: index + 1 });
        openSpeakerBlock = true;
      }
      continue;
    }
    // Continuation of a speaker-labelled turn; unprefixed lines stand alone.
    if (openSpeakerBlock && segments.length && !FILLER.test(text)) {
      const last = segments[segments.length - 1];
      last.text = dedupeText(`${last.text} ${text}`);
    } else if (!FILLER.test(text)) {
      segments.push({ speaker: "", time: "", text, line: index + 1 });
    }
  }
  return segments;
}

/** Remove caption-stream repeats: the same cue re-emitted while it scrolls, or a stutter. */
function dedupeSegments(segments: Segment[]): { kept: Segment[]; removed: number } {
  const kept: Segment[] = [];
  let removed = 0;
  for (const segment of segments) {
    const normalized = segment.text.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
    if (!normalized) continue;
    // Collapse a phrase repeated three times inside one cue ("we need to we need to we need to").
    const wordsArr = normalized.split(" ");
    let collapsed = normalized;
    for (let size = 1; size <= Math.min(8, Math.floor(wordsArr.length / 2)); size += 1) {
      const chunk = wordsArr.slice(0, size).join(" ");
      const triple = `${chunk} ${chunk} ${chunk}`;
      if (normalized.startsWith(triple) && wordsArr.length <= size * 3 + 2) {
        collapsed = wordsArr.slice(0, size).join(" ");
        break;
      }
    }
    const previous = kept[kept.length - 1];
    const previousText = previous
      ? previous.text.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim()
      : "";
    if (previous && (previousText === collapsed || previousText.endsWith(collapsed) || collapsed.endsWith(previousText))) {
      removed += 1;
      continue;
    }
    const text = collapsed !== normalized && wordsArr.length <= 26 ? collapsed.replace(/\b([a-z])/g, (m) => m) : segment.text;
    kept.push({ ...segment, text: dedupeText(text) });
  }
  return { kept, removed };
}

const DECISION_RE =
  /(?:\bwe(?:'ve| have)?\s+(?:decided|agreed|settled|confirmed|approved)\b|\bdecided\s+to\b|\bdecision\s+is\b|\bdecision\s*:|\bagreed\s+(?:to|that|on)\b|\bwe(?:'re| are)\s+going\s+with\b|\bgoing\s+with\b|\bfinali[sz]e[ds]?\b|\bsign(?:ed)?\s+off\s+on\b|\bapproved\s+(?:the|this|that|a|our)\b|\bwe\s+will\s+(?:use|go\s+with|ship|launch|move)\b|let's\s+finali[sz]e|let's\s+go\s+with\b|\blocked\s+in\b|\bwe(?:'ll| will)\s+ship\b)/i;
const REJECTED_RE = /\b(?:rejected|turned\s+down|voted\s+down|declined|did\s+not\s+approve|not\s+approved|voted\s+against|killed|dropped\s+the|won't\s+be\s+doing|decided\s+against)\b/i;
const MOTION_RE = /\b(?:motion\s+to|moved\s+to|made\s+a\s+motion|vote\s+on|voted\s+on|call(?:ed)?\s+the\s+question|seconded)\b/i;
const VOTE_RE = /\b(?:(\d+)\s*(?:-|–|to|in\s+favou?r[, ]+)\s*(\d+)(?:\s*(?:-|–|,|with)\s*(\d+))?|unanimous(?:ly)?|all\s+in\s+favou?r|(\d+)\s+for[, ]+\s*(\d+)\s+against)\b/i;
const QUESTION_START_RE =
  /^(?:open\s+question|unresolved|tbd|to\s+be\s+decided|still\s+open|need\s+to\s+(?:decide|confirm|check|clarify|agree|find\s+out)|we\s+(?:still\s+)?need\s+to\s+(?:decide|confirm|check|clarify|know)|not\s+sure\s+(?:yet|whether|if))\b/i;
const ACTION_CUE_RE =
  /\b(?:I(?:'ll| will)|we(?:'ll| will)\s+(?:need\s+to|have\s+to)?|action\s+item|action:|to-?do|follow\s+up|take\s+(?:care\s+of|ownership|this|that)|own(?:s|ing)\s+this|send\s+(?:out\s+)?the|share\s+the|draft\s+the|prepare\s+the|book\s+the|schedule\s+the|circulate|send\s+(?:it\s+)?to|update\s+the|check\s+(?:with|on)|chase|finali[sz]e\s+the|put\s+together)\b/i;
const ACTION_NAMED_RE = /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:will|is\s+going\s+to|to)\s+(?:send|share|draft|prepare|book|schedule|chase|update|check|finali[sz]e|circulate|put|take|own|follow|review|write|confirm)\b/;
const OWNER_LABEL_RE = /\b(?:owner|assigned\s+to|assignee)\s*[:—-]\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i;
const DEADLINE_RE =
  /\b(?:by|before|due|no\s+later\s+than|on)\s+((?:next\s+)?(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?|tomorrow|tonight|today|(?:the\s+)?end\s+of\s+(?:the\s+)?(?:day|week|month|quarter)|EOD|EOW|EOQ|next\s+week|this\s+week|next\s+month|month[-\s]end|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{4}-\d{2}-\d{2}|\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)/i;

function cleanSentence(value: string): string {
  return dedupeText(value).replace(/^[-–—•*]\s*/, "").replace(/^["'“‘]\s*/, "").replace(/\s*["'”’]$/, "");
}

function extractDeadline(sentence: string): string | undefined {
  const match = DEADLINE_RE.exec(sentence);
  if (!match) return undefined;
  return dedupeText(match[0]).replace(/^(?:by|before|due|no later than|on)\s+/i, "");
}

function extractOwner(sentence: string, speaker: string): string | undefined {
  const labeled = OWNER_LABEL_RE.exec(sentence);
  if (labeled) return labeled[1];
  const named = ACTION_NAMED_RE.exec(sentence);
  if (named) return named[1];
  if (/\bI(?:'ll| will| am going to)\b/.test(sentence)) return speaker;
  if (/\bwe(?:'ll| will)\b/i.test(sentence)) return "Team";
  return speaker || undefined;
}

function extractVote(sentence: string): string | undefined {
  const match = VOTE_RE.exec(sentence);
  if (!match) return undefined;
  if (match[1] && match[2]) {
    const yes = match[1];
    const no = match[2];
    const abstain = match[3];
    return abstain ? `${yes} for, ${no} against, ${abstain} abstaining` : `${yes} for, ${no} against`;
  }
  if (match[4] && match[5]) return `${match[4]} for, ${match[5]} against`;
  if (match[0]) return "carried unanimously";
  return undefined;
}

export function parseSegments(input: string): { segments: Segment[]; duplicatesRemoved: number; isCueFile: boolean } {
  const text = input.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
  const lines = text.split("\n");
  const isCueFile = /^\s*WEBVTT\b/i.test(text) || lines.some((line) => CUE_TIMING.test(line.trim()));
  const parsed = isCueFile ? parseCueFile(lines) : parsePlainTranscript(lines);
  const { kept, removed } = dedupeSegments(parsed);
  return { segments: kept, duplicatesRemoved: removed, isCueFile };
}

function toSeconds(time: string): number {
  const parts = time.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return NaN;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return NaN;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function generateMinutes(input: string): Minutes {
  const { segments, duplicatesRemoved } = parseSegments(input);
  const attendees: string[] = [];
  const seen = new Set<string>();
  for (const segment of segments) {
    if (!segment.speaker || segment.speaker === "Speaker") continue;
    const key = segment.speaker.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      attendees.push(segment.speaker);
    }
  }

  const items: Item[] = [];
  let counter = 0;
  const seenText = new Set<string>();
  const push = (kind: ItemKind, sentence: string, segment: Segment, extra: Partial<Item> = {}) => {
    const text = cleanSentence(sentence);
    if (text.length < 8) return;
    const key = `${kind}:${text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`;
    if (seenText.has(key)) return;
    seenText.add(key);
    counter += 1;
    items.push({
      id: `${kind}-${counter}`,
      kind,
      text,
      speaker: segment.speaker,
      time: segment.time,
      line: segment.line,
      ...extra,
    });
  };

  for (const segment of segments) {
    const sentences = splitSentences(segment.text);
    for (let index = 0; index < sentences.length; index += 1) {
      const raw = sentences[index].trim();
      if (!raw) continue;
      // A sentence that is only a question mark carried over from the previous sentence joins it.
      const sentence = raw;
      const isQuestion = /\?["')\]]?$/.test(sentence) || QUESTION_START_RE.test(sentence);
      const isMotion = MOTION_RE.test(sentence);
      const isRejected = REJECTED_RE.test(sentence);
      const isDecision = DECISION_RE.test(sentence) && !isQuestion;
      const isAction = ACTION_CUE_RE.test(sentence) || ACTION_NAMED_RE.test(sentence);

      if (isMotion) {
        const vote = extractVote(sentence + " " + (sentences[index + 1] ?? ""));
        push(isRejected ? "rejected" : "motion", sentence, segment, vote ? { vote } : {});
        continue;
      }
      if (isRejected && (isDecision || /\b(?:proposal|plan|budget|option|idea|campaign)\b/i.test(sentence))) {
        push("rejected", sentence, segment);
        continue;
      }
      if (isQuestion) {
        if (!QUESTION_START_RE.test(sentence) && sentence.length < 4) continue;
        push("question", sentence, segment);
        continue;
      }
      if (isAction && isDecision) {
        push("decision", sentence, segment);
        push("action", sentence, segment, {
          owner: extractOwner(sentence, segment.speaker),
          deadline: extractDeadline(sentence),
        });
        continue;
      }
      if (isAction) {
        push("action", sentence, segment, {
          owner: extractOwner(sentence, segment.speaker),
          deadline: extractDeadline(sentence),
        });
        continue;
      }
      if (isDecision) {
        push("decision", sentence, segment);
        continue;
      }
    }
  }

  // Caption cues split sentences awkwardly; when a cue has no terminal punctuation the
  // analysis above still ran per cue. Nothing further to merge.
  const pick = (kind: ItemKind) => items.filter((item) => item.kind === kind);
  const withTimes = segments.map((segment) => toSeconds(segment.time)).filter((n) => Number.isFinite(n));
  const durationLabel = withTimes.length >= 2 ? formatDuration(Math.max(...withTimes) - Math.min(...withTimes)) : "";

  // Title: an explicit "# Title" / "Title: ..." line at the top, else a steady default.
  let title = "Meeting minutes";
  const explicit = /^\s*(?:#\s+|title\s*:\s*)(.+)$/im.exec(input);
  if (explicit && explicit[1].trim().length > 2 && explicit[1].trim().length < 90) title = explicit[1].trim();

  const totalWords = segments.reduce((sum, segment) => sum + words(segment.text), 0);
  return {
    title,
    segments,
    attendees,
    decisions: pick("decision"),
    actions: pick("action"),
    questions: pick("question"),
    motions: pick("motion"),
    rejected: pick("rejected"),
    durationLabel,
    stats: { words: totalWords, turns: segments.length, duplicatesRemoved },
  };
}

export function minutesToMarkdown(minutes: Minutes, includeRejected = true): string {
  const out: string[] = [];
  out.push(`# ${minutes.title}`);
  out.push("");
  const meta: string[] = [];
  if (minutes.attendees.length) meta.push(`**Attendees:** ${minutes.attendees.join(", ")}`);
  if (minutes.durationLabel) meta.push(`**Duration:** ${minutes.durationLabel}`);
  if (meta.length) {
    out.push(meta.join("  \n"));
    out.push("");
  }
  if (minutes.decisions.length) {
    out.push("## Decisions");
    out.push("");
    for (const item of minutes.decisions) out.push(`- ${item.text}${sourceNote(item)}`);
    out.push("");
  }
  if (minutes.motions.length) {
    out.push("## Motions and votes");
    out.push("");
    for (const item of minutes.motions) out.push(`- ${item.text}${item.vote ? ` — ${item.vote}` : ""}${sourceNote(item)}`);
    out.push("");
  }
  if (includeRejected && minutes.rejected.length) {
    out.push("## Proposals not carried");
    out.push("");
    for (const item of minutes.rejected) out.push(`- ${item.text}${sourceNote(item)}`);
    out.push("");
  }
  if (minutes.actions.length) {
    out.push("## Action items");
    out.push("");
    for (const item of minutes.actions) {
      const owner = item.owner ? `**${item.owner}**` : "**Unassigned**";
      const due = item.deadline ? ` — due ${item.deadline}` : "";
      out.push(`- ${owner}: ${item.text}${due}${sourceNote(item)}`);
    }
    out.push("");
  }
  if (minutes.questions.length) {
    out.push("## Open questions");
    out.push("");
    for (const item of minutes.questions) out.push(`- ${item.text}${sourceNote(item)}`);
    out.push("");
  }
  return out.join("\n");
}

function sourceNote(item: Item): string {
  const bits: string[] = [];
  if (item.speaker) bits.push(item.speaker);
  if (item.time) bits.push(item.time);
  return bits.length ? ` (${bits.join(", ")})` : "";
}

export function minutesToCSV(minutes: Minutes): string {
  const rows: string[][] = [["type", "owner", "deadline", "vote", "text", "speaker", "time", "source_line"]];
  const add = (type: string, item: Item) =>
    rows.push([
      type,
      item.owner ?? "",
      item.deadline ?? "",
      item.vote ?? "",
      item.text,
      item.speaker,
      item.time,
      String(item.line),
    ]);
  minutes.decisions.forEach((item) => add("decision", item));
  minutes.motions.forEach((item) => add("motion", item));
  minutes.rejected.forEach((item) => add("rejected", item));
  minutes.actions.forEach((item) => add("action", item));
  minutes.questions.forEach((item) => add("question", item));
  return rows.map((cells) => cells.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

function csvCell(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function minutesToText(minutes: Minutes): string {
  const md = minutesToMarkdown(minutes);
  return md
    .replace(/^# /gm, "")
    .replace(/^## /gm, "")
    .replace(/\*\*/g, "")
    .replace(/\\$/, "")
    .trim();
}

/** The plain-text rendering of the structured items, for the tool's output element. */
export function minutesOutputText(minutes: Minutes): string {
  return minutesToText(minutes);
}

/** One-line summary of what the minutes contain, shown beside the tool's stats. */
export function minutesSummaryLine(minutes: Minutes): string {
  const counts: string[] = [];
  if (minutes.attendees.length) counts.push(`${minutes.attendees.length} attendees`);
  counts.push(`${minutes.decisions.length} decisions`);
  counts.push(`${minutes.actions.length} action items`);
  counts.push(`${minutes.questions.length} open questions`);
  if (minutes.motions.length) counts.push(`${minutes.motions.length} motions`);
  if (minutes.rejected.length) counts.push(`${minutes.rejected.length} not carried`);
  return `${minutes.title} — ${counts.join(", ")}`;
}
