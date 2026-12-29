import Link from "next/link";
import content from "@/content/cookies.json";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { inlineMarkup, SectionBody } from "@/components/native/inline";

export function CookiesPage() {
  const sections = content.sections || [];
  return (
    <>
      <a className="ss-skip" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main">
        <article>
        <header className="page-hero page-hero--cookies">
          <div className="page-wrap">
            <h1>{content.h1}</h1>
            <p className="page-lede">{inlineMarkup(content.heroText)}</p>
          </div>
        </header>
        <div className="page-wrap cookies-layout">
          <p className="cookies-summary">
            Short version: there is no consent banner here because no non-essential cookies are set. Everything in the
            editor runs locally. See our <Link href="/privacy/">Privacy Policy</Link> for how the site handles data
            overall.
          </p>
          {sections.map((s) => (
            <section key={s.id} id={s.id} className="content-section" aria-labelledby={`${s.id}-h`}>
              <h2 id={`${s.id}-h`} className="section-h2">
                {s.title}
              </h2>
              <SectionBody section={s} />
            </section>
          ))}
          <div className="cookies-links">
            <Link href="/contact/" className="btn-secondary">
              Contact us with a question
            </Link>
            <Link href="/#tool" className="btn-primary">
              Back to the generator
            </Link>
          </div>
        </div>
      </article>
      </main>
      <SiteFooter />
    </>
  );
}

export default CookiesPage;
