import React from "react";
import "./linkified-text.css";

const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>]+/gi;
const TRAILING_PUNCTUATION = /[.,!?;:]+$/;

function getLinkParts(value) {
  const parts = [];
  let lastIndex = 0;
  let match;

  URL_PATTERN.lastIndex = 0;
  while ((match = URL_PATTERN.exec(value)) !== null) {
    let urlText = match[0];
    while (TRAILING_PUNCTUATION.test(urlText) || urlText.endsWith(")")) {
      if (urlText.endsWith(")")) {
        const openingParentheses = (urlText.match(/\(/g) || []).length;
        const closingParentheses = (urlText.match(/\)/g) || []).length;
        if (closingParentheses <= openingParentheses) break;
      } else {
        urlText = urlText.replace(TRAILING_PUNCTUATION, "");
        continue;
      }
      urlText = urlText.slice(0, -1);
    }

    const href = /^www\./i.test(urlText) ? `https://${urlText}` : urlText;
    let isSafeLink = false;
    try {
      const parsedUrl = new URL(href);
      isSafeLink = ["http:", "https:"].includes(parsedUrl.protocol) && Boolean(parsedUrl.hostname);
    } catch {
      isSafeLink = false;
    }

    if (!isSafeLink || !urlText) continue;

    if (match.index > lastIndex) {
      parts.push(value.slice(lastIndex, match.index));
    }
    parts.push(
      <a
        className="linkified-text-link"
        href={href}
        key={`${match.index}-${urlText}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        {urlText}
      </a>,
    );
    lastIndex = match.index + urlText.length;
    URL_PATTERN.lastIndex = lastIndex;
  }

  if (lastIndex < value.length) {
    parts.push(value.slice(lastIndex));
  }

  return parts.length ? parts : [value];
}

export default function LinkifiedText({ children }) {
  const value = typeof children === "string" ? children : String(children || "");
  return <>{getLinkParts(value)}</>;
}
