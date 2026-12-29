import Link from "next/link";
import type { ReactNode } from "react";

export function inlineMarkup(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) out.push(text.slice(last, match.index));
    if (match[1] && match[2]) {
      const href = match[2];
      out.push(
        href.startsWith("/") ? (
          <Link key={key++} href={href}>
            {match[1]}
          </Link>
        ) : (
          <a key={key++} href={href} rel="noopener noreferrer">
            {match[1]}
          </a>
        ),
      );
    } else if (match[3]) {
      out.push(<strong key={key++}>{match[3]}</strong>);
    }
    last = pattern.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export type CopyItem = { title?: string; body?: string };
export type CopySection = {
  id: string;
  title: string;
  body: string;
  items?: CopyItem[];
  steps?: { title?: string; body?: string }[];
  table?: {
    headers?: string[];
    columns?: string[];
    caption?: string;
    lastCheckedAt?: string;
    rows: Array<
      string[] | { cells: string[]; status?: string; recordKey?: string; observedAt?: string }
    >;
  };
};
export type CopyFaq = { question: string; answer: string };

export function PageFaq({ content }: { content: unknown }) {
  const faq = (content as { faq?: CopyFaq[] }).faq;
  return <FaqList faq={faq} />;
}

function tableRows(
  table: NonNullable<CopySection["table"]>
): { cells: string[]; note?: string }[] {
  return (table.rows || []).map((row) => {
    if (Array.isArray(row)) return { cells: row };
    const bits: string[] = [];
    if (row.status) bits.push(row.status);
    if (row.observedAt) bits.push(row.observedAt);
    return { cells: row.cells, note: bits.length > 0 ? bits.join(" · ") : undefined };
  });
}

export function SectionBody({ section }: { section: CopySection }) {
  const paragraphs = (section.body || "").split(/\n{2,}/).filter(Boolean);
  const table = section.table as CopySection["table"] | undefined;
  const cols = table ? table.headers || table.columns || [] : [];
  const rows = table ? tableRows(table) : [];
  return (
    <>
      {paragraphs.map((p, i) => (
        <p key={i} className="section-p">
          {inlineMarkup(p)}
        </p>
      ))}
      {section.steps && section.steps.length > 0 ? (
        <ol className="section-steps">
          {section.steps.map((st, i) => (
            <li key={i}>
              <strong>{st.title || `Step ${i + 1}`}</strong>
              {st.body ? <p>{inlineMarkup(st.body)}</p> : null}
            </li>
          ))}
        </ol>
      ) : null}
      {section.items && section.items.length > 0 ? (
        <ul className="section-points">
          {section.items.map((it, i) => (
            <li key={i}>
              {it.title ? <strong>{it.title}</strong> : null}
              {it.body ? <p>{inlineMarkup(it.body)}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {table && cols.length > 0 ? (
        <div className="ss-scroll table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                {cols.map((h, i) => (
                  <th key={i} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {row.cells.map((cell, ci) => (
                    <td key={ci}>{inlineMarkup(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {table?.caption ? <p className="table-caption">{inlineMarkup(table.caption)}</p> : null}
      {table?.lastCheckedAt ? (
        <p className="table-checked">
          Checked <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>
        </p>
      ) : null}
    </>
  );
}

export function FaqList({ faq }: { faq?: CopyFaq[] }) {
  if (!faq || faq.length === 0) return null;
  return (
    <section className="faq-section" aria-labelledby="faq-heading">
      <h2 id="faq-heading" className="section-h2">
        Questions people ask
      </h2>
      <div className="faq-list">
        {faq.map((f, i) => (
          <details key={i} className="faq-item">
            <summary>{f.question}</summary>
            <p>{inlineMarkup(f.answer)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
