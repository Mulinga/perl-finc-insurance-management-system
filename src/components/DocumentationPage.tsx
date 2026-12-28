import { useEffect, useMemo } from 'react';
import { Marked } from 'marked';
import source from '../../docs/SYSTEM.md?raw';
import './DocumentationPage.css';

const REPO_DOCS = 'https://github.com/Mulinga/perl-finc-insurance-management-system/blob/main/docs/';

const plain = (html: string) => html.replace(/<[^>]*>/g, '');
const slug = (html: string) =>
  plain(html).replace(/&[^;]+;/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

type Heading = { id: string; html: string };

// docs/SYSTEM.md is the only source: edit that file and redeploy to change this page.
// It is our own reviewed file, bundled at build time, so its HTML is trusted.
function render(markdown: string): { html: string; headings: Heading[] } {
  const headings: Heading[] = [];
  const parser = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        const id = slug(html);
        if (depth === 2) headings.push({ id, html: plain(html) });
        return `<h${depth} id="${id}">${html}</h${depth}>`;
      },
      link({ href, tokens }) {
        const url = /^(https?:|#)/.test(href) ? href : REPO_DOCS + href;
        const external = url.startsWith('#') ? '' : ' target="_blank" rel="noreferrer"';
        return `<a href="${url}"${external}>${this.parser.parseInline(tokens)}</a>`;
      },
    },
  });
  const html = (parser.parse(markdown, { async: false }) as string)
    .replaceAll('<table>', '<div class="doc-table"><table>')
    .replaceAll('</table>', '</table></div>');
  return { html, headings };
}

export default function DocumentationPage() {
  const { html, headings } = useMemo(() => render(source), []);

  useEffect(() => {
    const previous = document.title;
    document.title = 'Documentation | Perl Finc Insurance Management';
    // The page loads after sign-in, so follow a #section link once it is on screen.
    if (window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    return () => { document.title = previous; };
  }, []);

  return (
    <div className="doc-shell">
      <header className="doc-top">
        <img src="/assets/images/perl-finc-logo.png" alt="Perl Finc" />
        <strong>Documentation</strong>
        <a className="btn outline small" href="/">Back to workspace</a>
      </header>
      <div className="doc-body">
        <nav className="doc-toc" aria-label="Contents">
          {headings.map((h) => <a key={h.id} href={'#' + h.id} dangerouslySetInnerHTML={{ __html: h.html }} />)}
        </nav>
        <article className="doc-content" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  );
}
