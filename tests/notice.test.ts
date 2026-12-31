import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import Home from "@/app/Home";

const notice = (provider: string) => renderToStaticMarkup(createElement(Home, { provider })).match(/The message is sent[^.]*\./)?.[0];

// These are the three answers whoReads() can give.
it.each([
  ["Adaption", "hosted by Adaption, to be read"],
  ["Adaption, or by Groq if Adaption is unavailable,", "hosted by Adaption, or by Groq if Adaption is unavailable, to be read"],
  ["Adaption and Groq", "hosted by Adaption and Groq, to be read"],
])("names who reads the message without a doubled comma: %s", (provider, words) => {
  expect(notice(provider)).toContain(words);
  expect(notice(provider)).not.toContain(",,");
});
