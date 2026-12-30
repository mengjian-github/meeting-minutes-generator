"use client";

import { useState } from "react";
import { generateMinutes, minutesOutputText } from "@/lib/minutes";

const EXAMPLE_NOTES = `WEBVTT

00:00:01.000 --> 00:00:04.000
Maya Chen: Decision: move kickoff to Monday.

00:00:04.000 --> 00:00:08.000
Sam Patel: Maya will send the revised draft by Friday.

00:00:08.000 --> 00:00:11.000
Leah: Is the design budget approved yet?`;

export function WorkedExample() {
  const [requested, setRequested] = useState(false);
  const sample = generateMinutes(EXAMPLE_NOTES);
  const outputText = minutesOutputText(sample);

  const loadIntoTool = () => {
    setRequested(true);
    window.dispatchEvent(new CustomEvent("mmg:load-sample", { detail: { notes: EXAMPLE_NOTES } }));
    document.getElementById("tool")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="worked-example" data-shipsite-sample="">
      <div className="worked-example-head">
        <h3>Try this exact sample meeting</h3>
        <button type="button" className="btn-secondary" onClick={loadIntoTool}>
          {requested ? "Loaded in the tool above" : "Load this sample into the editor"}
        </button>
      </div>
      <div className="worked-example-grid">
        <figure className="worked-pane">
          <figcaption>Original input (sample WebVTT captions)</figcaption>
          <pre>{EXAMPLE_NOTES}</pre>
        </figure>
        <figure className="worked-pane">
          <figcaption>Real output from the generator below — edit any line after loading it</figcaption>
          <pre>{outputText}</pre>
        </figure>
      </div>
      <p className="worked-note">
        {requested
          ? "The sample is now in the notes field above. Run the generator, edit the wording and export it, or press Clear to start over."
          : "Nothing here is precomputed by a server: this draft comes from the same function your browser runs. Loading it leaves your own exports on your device."}
      </p>
    </div>
  );
}
