import { tokenize, type CodeLanguage, type CodeToken } from "@/components/code-tokens";
import { CopyButton } from "@/components/copy-button";

const colors: Record<CodeToken["kind"], string> = {
  name: "text-link",
  punctuation: "text-subtle-foreground",
  value: "text-foreground",
};

interface CodeBlockProps {
  code: string;
  language: CodeLanguage;
  /** What the code is, for example `Response body`. */
  label: string;
}

export function CodeBlock({ code, language, label }: CodeBlockProps) {
  return (
    <figure className="overflow-hidden rounded-control border bg-field">
      <figcaption className="flex items-center justify-between gap-4 py-2.5 pr-3.5 pl-4.5 text-small text-muted-foreground touch:min-h-touch">
        {label}
        <CopyButton value={code} label={`Copy ${label.toLowerCase()}`} />
      </figcaption>
      {/* Identifiers are long. The focus lets keyboards scroll to their end. */}
      <pre
        role="region"
        aria-label={label}
        tabIndex={0}
        className="overflow-x-auto border-t px-4.5 py-4 font-mono text-code -outline-offset-2"
      >
        <code>
          {tokenize(code, language).map(({ kind, text }, index) => (
            <span key={index} className={colors[kind]}>
              {text}
            </span>
          ))}
        </code>
      </pre>
    </figure>
  );
}
