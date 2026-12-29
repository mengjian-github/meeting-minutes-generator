import content from "@/content/about.json";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { inlineMarkup, PageFaq, SectionBody } from "@/components/native/inline";

export function AboutPage() {
  const sections = content.sections || [];
  const ctas = content.ctas || [];
  return (
    <>
      <a className="ss-skip" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main">
        <article>
        <header className="page-hero">
          <div className="page-wrap">
            <h1>{content.h1}</h1>
            <p className="page-lede">{inlineMarkup(content.heroText)}</p>
            <div className="cta-row">
              {ctas.map((cta) =>
                cta.primary ? (
                  <a key={cta.href} className="btn-primary" href={cta.href}>
                    {cta.label}
                  </a>
                ) : (
                  <a key={cta.href} className="btn-secondary" href={cta.href}>
                    {cta.label}
                  </a>
                )
              )}
            </div>
          </div>
        </header>
        <div className="page-wrap doc-layout">
          <aside className="doc-aside">
            <nav aria-label="On this page" className="doc-toc">
              <h2 className="aside-h">On this page</h2>
              <ul>
                {sections.map((s) => (
                  <li key={s.id}>
                    <a href={`#${s.id}`}>{s.title}</a>
                  </li>
                ))}
              </ul>
            </nav>
            <a href="/#tool" className="btn-secondary doc-back">
              Back to the generator
            </a>
          </aside>
          <div className="doc-body">
            {sections.map((s) => (
              <section key={s.id} id={s.id} className="doc-section" aria-labelledby={`${s.id}-h`}>
                <h2 id={`${s.id}-h`} className="section-h2">
                  {s.title}
                </h2>
                <SectionBody section={s} />
              </section>
            ))}
            <PageFaq content={content} />
          </div>
        </div>
      </article>
      </main>
      <SiteFooter />
    </>
  );
}

export default AboutPage;
