import content from "@/content/terms.json";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { inlineMarkup, PageFaq, SectionBody } from "@/components/native/inline";

export function TermsPage() {
  const sections = content.sections || [];
  return (
    <>
      <a className="ss-skip" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main">
        <article>
        <header className="page-hero page-hero--tint">
          <div className="page-wrap">
            <h1>{content.h1}</h1>
            <p className="page-lede">{inlineMarkup(content.heroText)}</p>
          </div>
        </header>
        <div className="page-wrap terms-layout">
          {sections.map((s) => (
            <section key={s.id} id={s.id} className="terms-card" aria-labelledby={`${s.id}-h`}>
              <h2 id={`${s.id}-h`} className="section-h2">
                {s.title}
              </h2>
              <SectionBody section={s} />
            </section>
          ))}
          <PageFaq content={content} />
          <section className="closing-section closing-section--left" aria-label="Return to the tool">
            <h2 className="section-h2">Ready to draft your minutes?</h2>
            <a href="/#tool" className="btn-primary">
              Draft meeting minutes
            </a>
          </section>
        </div>
      </article>
      </main>
      <SiteFooter />
    </>
  );
}

export default TermsPage;
