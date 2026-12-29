"use client";

import { useState } from "react";
import content from "@/content/contact.json";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { inlineMarkup, PageFaq, SectionBody } from "@/components/native/inline";
import { uiStringsFor } from "@/lib/ui-strings";

export function ContactPage() {
  const ui = uiStringsFor("en");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState("");

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setStatus(ui.contactSending);
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, message, path: "/contact/" }),
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean } | null;
      if (res.ok && body?.ok) {
        setStatus(ui.contactSent);
        setMessage("");
      } else {
        setStatus(ui.contactFailed);
      }
    } catch {
      setStatus(ui.contactFailed);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <a className="ss-skip" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main">
        <article>
        <header className="page-hero page-hero--contact">
          <div className="page-wrap">
            <h1>{content.h1}</h1>
            <p className="page-lede">{inlineMarkup(content.heroText)}</p>
          </div>
        </header>

        <div className="page-wrap contact-layout">
          <section className="contact-form-card" aria-labelledby="contact-form-h">
            <h2 id="contact-form-h" className="section-h2">
              Send a message
            </h2>
            <form data-shipsite-contact="" onSubmit={submit} className="contact-form">
              <div className="field-row">
                <label htmlFor="contact-name">{ui.contactName}</label>
                <input
                  id="contact-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="field-row">
                <label htmlFor="contact-email">{ui.contactEmail}</label>
                <input
                  id="contact-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="field-row">
                <label htmlFor="contact-message">{ui.contactMessage}</label>
                <textarea
                  id="contact-message"
                  name="message"
                  rows={7}
                  required
                  minLength={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={ui.contactPlaceholder}
                />
              </div>
              <button type="submit" className="btn-primary" disabled={sending} aria-busy={sending || undefined}>
                {sending ? ui.contactSending : ui.contactSend}
              </button>
              <p className="form-status" data-shipsite-status="" role="status" aria-live="polite">
                {status}
              </p>
            </form>
          </section>

          <aside className="contact-aside" aria-label="Before you write">
            <h2 className="aside-h">What helps us answer</h2>
            <ul className="aside-list">
              <li>Paste only a short snippet that reproduces the bug — never confidential board or client notes.</li>
              <li>Tell us your browser name and whether the input was plain text, .txt, .vtt or .srt.</li>
              <li>For export problems, name the format (Word .docx, CSV, Markdown, copy or print).</li>
            </ul>
            <h2 className="aside-h">What never reaches us</h2>
            <p className="aside-p">
              Meeting notes processed in the editor stay in your browser tab. We receive only what you type into this form.
            </p>
          </aside>
        </div>

        <div className="page-wrap sections-stack">
          {(content.sections || []).map((s) => (
            <section key={s.id} id={s.id} className="content-section" aria-labelledby={`${s.id}-h`}>
              <h2 id={`${s.id}-h`} className="section-h2">
                {s.title}
              </h2>
              <SectionBody section={s} />
            </section>
          ))}
          <PageFaq content={content} />
        </div>
      </article>
      </main>
      <SiteFooter />
    </>
  );
}

export default ContactPage;
