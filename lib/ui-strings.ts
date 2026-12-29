// Every word the site's own code writes for a visitor lives here, by key.
// Pages pass `uiStringsFor(language)` to client components as props; a client
// component never imports lib/site-config.
export const en = {
  // Tool: labels and fields
  notesLabel: "Meeting notes or transcript",
  notesPlaceholder: "Paste rough notes, or a Teams transcript, or VTT/SRT captions…",
  dateLabel: "Meeting date (optional)",
  fileLabel: "Import a transcript file",
  fileHint: "TXT, VTT or SRT, up to a few MB",
  chooseFile: "Choose file",
  advancedLabel: "Optional: meeting date",
  moreFormats: "More formats",
  sampleButton: "Try a sample meeting",
  sampleLoaded: "Sample meeting loaded. Press “Draft meeting minutes” to see the result.",
  clearButton: "Clear notes",
  // Primary action states
  primaryReady: "Draft meeting minutes",
  primaryNotReady: "Paste notes to start",
  primaryWorking: "Reading your notes…",
  // Errors
  errorEmpty: "Paste your meeting notes or import a transcript first — empty input cannot produce minutes.",
  errorFile: "That file could not be read. Use a UTF-8 TXT, VTT or SRT file.",
  errorTooBig: "That file is too large to read here. Import a smaller transcript or paste the text.",
  // Result
  resultTitle: "Draft minutes",
  resultReady: "Draft ready. Check each item against its source, edit anything, then export.",
  resultEmptyHint: "Your minutes appear here once you press the button.",
  attendees: "Attendees",
  attendeesEmpty: "No speakers could be read from the notes — add names before sending.",
  topics: "Topics",
  decisions: "Decisions",
  actions: "Action items",
  questions: "Unresolved questions",
  motions: "Motions and votes",
  rejected: "Rejected or not agreed",
  noItems: "None found in the text.",
  ownerLabel: "Owner",
  deadlineLabel: "Deadline",
  voteLabel: "Vote",
  sourceLine: "Source: line",
  sourceTime: "at",
  statsLine: "Read {turns} speaker turns · {words} words",
  duplicatesLine: "{n} duplicate caption lines collapsed",
  // Editing and export
  editHint: "Click any line in the draft to edit it; edits carry through to every export.",
  exportDocx: "Download Word (.docx)",
  exportCsv: "Download actions CSV",
  exportMarkdown: "Download Markdown",
  copyText: "Copy plain text",
  copyDone: "Copied to clipboard.",
  copyFailed: "Copy failed in this browser. Select the text and copy it instead.",
  printButton: "Plain text (.txt)",
  startOver: "Start over",
  exportError: "The export could not be created. Try again; your draft is still here.",
  // Contact form
  contactName: "Your name",
  contactEmail: "Email address for the reply",
  contactMessage: "Message",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactPlaceholder: "Tell us what happened — we read every message.",
  contactSent: "Message sent. Thank you — we read every message.",
  contactInvalid: "Please add your email address and a message before sending.",
  contactFailed: "The message could not be sent. Please try again in a moment.",
  contactStatusIdle: "",
  // Chrome
  menuLabel: "Menu",
  skipToContent: "Skip to content",
  footerNote: "Meeting Minutes Generator runs entirely in your browser. Nothing you paste or import is uploaded.",
} as const;

export type UiStrings = Record<keyof typeof en, string>;

export function uiStringsFor(_language = "en"): UiStrings {
  return en as unknown as UiStrings;
}

export function formatUi(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_m, key: string) => String(values[key] ?? ""));
}
