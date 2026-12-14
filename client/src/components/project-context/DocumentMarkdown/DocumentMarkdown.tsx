/* DocumentMarkdown — the formatted text of a repository document (untrusted).
   react-markdown + remark-gfm directly: the kit's Markdown makes relative links clickable, here only
   absolute http(s) and mailto links are links; relative links, `#anchors` and `//host` are plain text.
   Images are text (nothing is fetched); raw HTML is not rendered; wide tables scroll inside. */
"use client";

import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const LINKABLE = /^(https?:|mailto:)/i;

export function DocumentMarkdown({ text }: { text: string }) {
  return (
    <div className="project-doc">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ children, href }) =>
            href && LINKABLE.test(href) ? (
              <a href={href} target="_blank" rel="noopener noreferrer nofollow">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          img: ({ alt }) => <span className="mono">[image{alt ? `: ${alt}` : ""}]</span>,
          table: ({ children }) => (
            <div className="project-doc-scroll">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
