import content from "@/content/home.json";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import MinutesGenerator from "@/components/native/MinutesGenerator";
import { PageFaq, SectionBody } from "@/components/native/inline";
import { WorkedExample } from "@/components/native/WorkedExample";
import { uiStringsFor } from "@/lib/ui-strings";

export function HomePage() {
  const ui = uiStringsFor("en");
  const sections = content.sections || [];
  return (
    <>
      <a className="ss-skip" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main">
        <section className="home-hero" id="tool" aria-labelledby="home-h1">
          <div className="home-hero-head">
            <h1 id="home-h1">{content.h1}</h1>
          </div>
          <MinutesGenerator ui={ui} />
        </section>

        <div className="home-body">
          {sections.map((section) => (
            <section key={section.id} id={section.id} className="content-section" aria-labelledby={`${section.id}-h`}>
              <div className="content-section-inner">
                <h2 id={`${section.id}-h`} className="section-h2">
                  {section.title}
                </h2>
                <SectionBody section={section} />
                {section.id === "worked-example" ? <WorkedExample /> : null}
              </div>
            </section>
          ))}
          <PageFaq content={content} />
          <section className="closing-section" aria-label="Back to the generator">
            <h2 className="section-h2">Draft minutes from your own notes</h2>
            <p className="section-p">
              Paste a meeting transcript, drop a .vtt or .txt file, and keep every line and export on your device.
            </p>
            <p className="section-p closing-guide-link">
              <a href="/guide/">Read the full guide</a> — file formats, a transcript walkthrough and fixes when a result looks wrong.
            </p>
            <a href="#tool" className="btn-primary">
              {ui.primaryReady}
            </a>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

export default HomePage;
