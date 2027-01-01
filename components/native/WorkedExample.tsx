"use client";

import { generateMinutes, minutesOutputText } from "@/lib/minutes";

export const EXAMPLE_NOTES = `WEBVTT

00:00:01.000 --> 00:00:04.000
Maya Chen: Decision: move kickoff to Monday.

00:00:04.000 --> 00:00:08.000
Sam Patel: Maya will send the revised draft by Friday.

00:00:08.000 --> 00:00:11.000
Leah: Is the design budget approved yet?`;

export function WorkedExample() {
  const sample = generateMinutes(EXAMPLE_NOTES);
  const outputText = minutesOutputText(sample);

  const loadIntoTool = () => {
    window.dispatchEvent(new Event("mmg:load-sample"));
  };

  return (
    <div className="worked-example" data-shipsite-sample="">
      <div className="worked-example-head">
        <h3>Try this exact sample meeting</h3>
        <button type="button" className="btn-secondary" onClick={loadIntoTool}>
          Load this sample into the editor
        </button>
      </div>
      <div className="worked-example-grid">
        <figure className="worked-pane">
          <figcaption>Original input (sample WebVTT captions)</figcaption>
          <pre>{EXAMPLE_NOTES}</pre>
        </figure>
        <figure className="worked-pane">
          <figcaption>Real output from the generator above — edit any line after loading it</figcaption>
          <pre>{outputText}</pre>
        </figure>
      </div>
      <p className="worked-note">
        Load the captions above, then draft and edit the minutes. Choose Undo sample in the editor to restore your previous meeting.
      </p>
    </div>
  );
}
