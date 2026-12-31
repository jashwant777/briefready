"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { briefText, checklist, checklistText, decisionDebt, GATE_NAMES, lineFor, NAMES, nothingAsked, numbersFor, openName, questionsText, STATUS_NAMES, toAsk, type Question } from "@/lib/brief";
import { BAKERY_MESSAGE, BAKERY_OPTIONS, BAKERY_PROPOSALS, BAKERY_REPLIES } from "@/lib/example";
import { DRAFT_KEY as KEY, readDraft, type Draft } from "@/lib/draft";
import { addByHand, alsoAnswers, approve, buildPoints, changedBy, mark, proposeAnswer } from "@/lib/label";
import { blockers, earned, gate, isField, readiness, statusesOf, WEIGHTS, type Statuses } from "@/lib/score";
import { pieces } from "@/lib/highlight";
import { switchTemplate, TEMPLATE_KEYS, TEMPLATES } from "@/lib/templates";
import { askAI, commonChoices, gaveTime, letterChoice, pick, pricedChoices } from "@/lib/options";
import { splitReply } from "@/lib/replies";
import { hasWords } from "@/lib/rules";
import { FIELDS, type Choice, type Decoded, type Point, type Template } from "@/lib/types";

const EXAMPLE = buildPoints(BAKERY_MESSAGE, BAKERY_PROPOSALS, "website", new Date(0)).points;
const MAX = 8000;

function loadDraft(): { text: string; draft: Draft | null } | null {
  try { return readDraft(localStorage.getItem(KEY)); } catch { return null; /* storage is blocked */ }
}

export default function Home({ provider }: { provider: string }) {
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [slow, setSlow] = useState(false);
  const waiting = useRef<AbortController | null>(null);
  const [loaded, setLoaded] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const saved = loadDraft();
    // The page can be read before it is ready, so words may already be in the box.
    const typed = box.current?.value;
    if (saved?.text || saved?.draft) { setText(saved.text); setDraft(saved.draft); }
    else if (typed) setText(typed);
    setLoaded(true);
  }, []);
  // The script in page.tsx hides the start page while saved work loads. This shows the page again before anything is drawn.
  useLayoutEffect(() => { if (loaded) delete document.documentElement.dataset.draft; }, [loaded]);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(KEY, JSON.stringify({ text, draft })); } catch { /* storage is full or blocked: the app still works */ }
  }, [text, draft, loaded]);

  async function decode(message: string, template?: Template) {
    setBusy(true); setSlow(false); setError("");
    const stop = new AbortController();
    waiting.current = stop;
    const slowTimer = setTimeout(() => setSlow(true), 6_000);
    const giveUp = setTimeout(() => stop.abort(), 60_000);
    try {
      const res = await fetch("/api/decode", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message, template }), signal: stop.signal });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.points) throw new Error(data?.error ?? "The server had a problem. Your text is safe. Please try again.");
      setDraft({ ...(data as Decoded), message, title: "", ticked: [] });
    } catch (e) {
      if (stop.signal.aborted) setError("Stopped. Your text is still here.");
      else setError(e instanceof Error && e.message && !(e instanceof TypeError) ? e.message : "Could not reach the server. Your text is safe. Please try again.");
    } finally { clearTimeout(slowTimer); clearTimeout(giveUp); setBusy(false); }
  }

  function example(answered: boolean) {
    const now = new Date();
    const built = buildPoints(BAKERY_MESSAGE, BAKERY_PROPOSALS, "website", now);
    const points = !answered ? built.points : built.points.map((p) =>
      p.kind in BAKERY_REPLIES ? proposeAnswer(p, BAKERY_REPLIES[p.kind as keyof typeof BAKERY_REPLIES], now) ?? p : p);
    setText(BAKERY_MESSAGE); setError("");
    setDraft({ mode: "example", notice: "This is a saved example that we wrote. The AI was not called. The same quote checks, labels and score rules were applied.",
      template: "website", points, rejected: built.rejected, message: BAKERY_MESSAGE, title: "Bakery website", ticked: [],
      options: { basis: basisOf(points, "website"), failed: false, choices: BAKERY_OPTIONS } });
  }

  // The start page is always in the first HTML, so it can be read without JavaScript.
  return (
    <main className="wrap">
      <header className="top">
        <h1>BriefReady</h1>
        {draft && <StartOver clear={() => { setDraft(null); setText(""); }} />}
      </header>
      {draft
        ? <Workspace draft={draft} setDraft={setDraft} update={(change) => setDraft((d) => d && change(d))} />
        : (
          <section className="paste">
            <h2>What did the client ask for?</h2>
            <p>Paste their message. You will see what is confirmed, what is unclear, and what to ask next.</p>
            <noscript><p className="notice">Reading a message needs JavaScript. You can still read about BriefReady on this page.</p></noscript>
            <form onSubmit={(e) => { e.preventDefault(); if (hasWords(text)) void decode(text.trim()); else setError("There are no words to read. Paste the client’s message."); }}>
              <label htmlFor="message">Client’s message</label>
              <textarea id="message" ref={box} rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Copy it from chat or email. English works best" aria-describedby="privacy message-limit" />
              <TooLong id="message-limit" text={text} max={MAX} />
              <p id="privacy" className="small">The message is sent to an AI model hosted by {provider.replace(/,$/, "")}, to be read and to suggest answers. Remove phone numbers, addresses and other private details first. Your draft is kept only in this browser.</p>
              <div className="row">
                <button className="primary" disabled={busy || !text.trim() || isTooLong(text, MAX)}>{busy ? "Reading the message…" : "Check this message"}</button>
                {busy && <button type="button" onClick={() => waiting.current?.abort()}>Cancel</button>}
                <span role="status" className="small">{busy ? (slow ? "Still reading. If the AI does not answer, the word rules take over." : "Reading usually takes a few seconds.") : ""}</span>
              </div>
            </form>
            <div className="row examples">
              <div className="sample">
                <h3>What you get</h3>
                <Marked message={BAKERY_MESSAGE} points={EXAMPLE} />
                <Legend />
                <p className="small">This is an example we wrote. No budget amount, date or content owner is stated, so BriefReady gives you the questions to ask.</p>
              </div>
              <button onClick={() => example(false)} disabled={busy || !loaded}>Try the bakery example</button>
              <button onClick={() => example(true)} disabled={busy || !loaded}>See it answered</button>
            </div>
            <div className="ideas">
              <h3>How it keeps you safe</h3>
              <dl>
                <dt>Evidence Chain</dt><dd>Every Confirmed or Unclear point from the message shows the client’s own words. If the words are not there, the point is rejected.</dd>
                <dt>Decision Debt and Brief Readiness score</dt><dd>Open decisions are ranked by how much they matter. Fixed rules set the score, not the AI.</dd>
                <dt>Client Room</dt><dd>Paste the client’s reply, compare before and after, then approve or reject it. A page where the client answers directly is not built yet.</dd>
              </dl>
            </div>
            <p role="alert" className="error">{error}</p>
          </section>
        )}
    </main>
  );
}

/** Asks on the page itself. Some browsers, and most automated ones, close a pop-up without showing it. */
function StartOver({ clear }: { clear: () => void }) {
  const [asking, setAsking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const keep = () => { setAsking(false); requestAnimationFrame(() => button.current?.focus()); };
  if (!asking) return <button ref={button} onClick={() => setAsking(true)}>Start over</button>;
  return (
    <div className="row" role="group" aria-labelledby="start-over" onKeyDown={(e) => { if (e.key === "Escape") keep(); }}>
      <span id="start-over">Clear this brief from this browser?</span>
      <button onClick={clear}>Yes, clear it</button>
      <button autoFocus onClick={keep}>Keep it</button>
    </div>
  );
}

function Breakdown({ statuses }: { statuses: Statuses }) {
  return (
    <details>
      <summary>How this score is made</summary>
      <table>
        <thead><tr><th scope="col">Decision</th><th scope="col">Label</th><th scope="col">Score</th></tr></thead>
        <tbody>{FIELDS.map((f) => <tr key={f}><th scope="row">{NAMES[f]}</th><td>{STATUS_NAMES[statuses[f]]}</td><td>{earned(f, statuses[f])} of {WEIGHTS[f]}</td></tr>)}</tbody>
      </table>
      <p className="small">Confirmed or flexible earns all of it, “I don’t know” half, Unclear a quarter and Missing nothing. Fixed rules in code set this score, not the AI.</p>
    </details>
  );
}

/** Options are made for one deliverable and project type. If either changes, they no longer fit. */
function basisOf(points: Point[], template: Template): string {
  const p = points.find((x) => x.kind === "deliverable");
  return `${template}|${p?.status === "confirmed" ? p.added ?? p.evidence?.text ?? "" : ""}`;
}
const wordsIn = (p: Point) => (p.added ?? p.evidence?.text ?? "").slice(0, 300);

/** Asks for options in the background. The questions work without them, so nothing waits for this. */
function useOptions(draft: Draft, update: (change: (d: Draft) => Draft) => void, active: boolean) {
  const { points, template, message, mode, options } = draft;
  const basis = basisOf(points, template);
  const wanted = active && mode === "ai" && options?.basis !== basis && !nothingAsked(points);
  useEffect(() => {
    if (!wanted) return;
    const asks = toAsk(points, template).map((q) => q.point);
    const open = asks.filter((p) => askAI(p.kind));
    // Budget options are worked out from the time options, so the time is needed for both.
    const deadline = points.find((p) => p.kind === "deadline");
    if (deadline && !open.includes(deadline) && asks.some((p) => p.kind === "budget")) open.push(deadline);
    const done = (choices: Record<string, Choice[]>, failed: boolean) => update((d) => ({ ...d, options: { basis, failed, choices } }));
    const stop = new AbortController();
    const giveUp = setTimeout(() => stop.abort("slow"), 45_000);
    // The short wait means two quick changes make one request.
    const start = setTimeout(async () => {
      if (!open.length) return done({}, false);
      try {
        const settled = points.filter((p) => (p.status === "confirmed" || p.status === "flexible") && p.kind !== "exclusion");
        const res = await fetch("/api/suggest", { method: "POST", headers: { "content-type": "application/json" }, signal: stop.signal, body: JSON.stringify({
          message, template, open: open.slice(0, 12).map((p) => ({ id: p.id, kind: p.kind, words: wordsIn(p) })),
          settled: settled.slice(0, 40).map((p) => ({ kind: p.kind, text: wordsIn(p) || p.reading.slice(0, 300) })),
          refused: points.filter((p) => p.kind === "exclusion").slice(0, 20).map(wordsIn) }) });
        const data = await res.json();
        done(res.ok && data?.choices ? data.choices : {}, !res.ok);
      } catch { if (!stop.signal.aborted || stop.signal.reason === "slow") done({}, true); }
    }, 300);
    return () => { clearTimeout(start); clearTimeout(giveUp); stop.abort("changed"); };
    // Only a new basis asks again. Settling other questions must not spend more AI credit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, basis]);
  return wanted;
}

type Tab = "points" | "questions" | "brief" | "checklist";

function Workspace({ draft, setDraft: save, update }: { draft: Draft; setDraft: (d: Draft) => void; update: (change: (d: Draft) => Draft) => void }) {
  const [history, setHistory] = useState<Draft[]>([]);
  // Changes to points can be undone. Typing a title and ticking boxes cannot, and do not need to be.
  function setDraft(next: Draft) {
    if (next.points !== draft.points) setHistory([...history.slice(-19), draft]);
    save(next);
  }
  function undo() {
    const last = history.at(-1);
    if (!last) return;
    setHistory(history.slice(0, -1));
    save({ ...draft, points: last.points, template: last.template });
  }
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("points");
  // The first set is fetched while the points are being read, so it is usually ready when the questions open.
  // Later sets wait for the Questions view, so editing points does not spend AI credit each time.
  const finding = useOptions(draft, update, tab === "questions" || !draft.options);
  const heading = useRef<HTMLHeadingElement>(null);
  // A new screen, or a jump to another view, starts at its heading, so keyboard and screen-reader users are not sent back to the top.
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  function goTo(next: Tab) {
    setTab(next);
    requestAnimationFrame(() => { heading.current?.focus({ preventScroll: true }); heading.current?.scrollIntoView({ block: "start" }); });
  }
  const { points, message } = draft;
  const statuses = statusesOf(points);
  const score = readiness(statuses);
  const label = gate(statuses);
  const open = blockers(statuses);
  const asks = toAsk(points, draft.template);

  const replace = (...next: Point[]) => setDraft({ ...draft, points: points.map((p) => next.find((n) => n.id === p.id) ?? p) });
  const remove = (id: string) => setDraft({ ...draft, points: points.filter((p) => p.id !== id) });
  const changeTemplate = (template: Template) => setDraft({ ...draft, template, points: switchTemplate(points, template) });
  function addFeature() {
    const id = `feature-added-${crypto.randomUUID()}`;
    setDraft({ ...draft, points: [...points, { id, kind: "feature", status: "missing", reading: "", evidence: null, added: null, why: "Added by you. Describe it below.", approvable: false }] });
    setSelected(id);
  }

  const tabs: [Tab, string][] = [["points", "Points"], ["questions", `Questions (${asks.length})`], ["brief", "Brief"], ["checklist", "Checklist"]];
  return (
    <>
      <section className="status" aria-label="Readiness">
        <input className="title" aria-label="Brief title" placeholder="Name this brief" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <div className="meter" role="img" aria-label={`Brief Readiness ${score}%`}><span style={{ width: `${score}%` }} /></div>
        <p aria-live="polite">Brief Readiness <strong>{score}%</strong> <span className={`gate ${label}`}>{GATE_NAMES[label]}</span></p>
        <p className="small wide">{label === "ready" ? "Enough is settled to quote." : label === "advice" ? "The client wants advice. Not enough is settled to quote." : `Still to settle: ${open.map((f) => NAMES[f].toLowerCase()).join(", ")}.`}</p>
        <Breakdown statuses={statuses} />
        <div className="row actions">
          <button onClick={undo} disabled={history.length === 0}>Undo last change</button>
          {open.length > 0
            ? tab !== "questions" && <button className="primary" onClick={() => goTo("questions")}>Next: settle {open.length} key {open.length === 1 ? "decision" : "decisions"}</button>
            : tab !== "brief" && <button className="primary" onClick={() => goTo("brief")}>Next: review the brief</button>}
        </div>
      </section>

      {draft.mode === "ai" && nothingAsked(points) && <p className="notice">No request found yet. This message does not say what the client wants, so nothing is suggested. Send them the questions, or start over with their next message.</p>}
      {draft.notice && <p className="notice">{draft.notice}</p>}
      {draft.rejected > 0 && <p className="notice">{draft.rejected} AI {draft.rejected === 1 ? "suggestion was" : "suggestions were"} rejected because the quoted words are not in the message.</p>}

      <div className="columns">
        <section className="original" aria-label="Original message">
          <h2>Original message</h2>
          <Original message={message} points={points} selected={selected} select={(id) => { setSelected(id); setTab("points"); }} />
          <label className="template">Project type{" "}
            <select value={draft.template} onChange={(e) => changeTemplate(e.target.value as Template)}>
              {TEMPLATE_KEYS.map((t) => <option key={t} value={t}>{TEMPLATES[t].name}</option>)}
            </select>
          </label>
          {draft.template === "general" && <p className="small">Only the five key decisions are checked for this type. Gaps specific to this type of project may be missed.</p>}
        </section>

        <section className="work">
          <h2 ref={heading} tabIndex={-1} className="hidden">{tabs.find(([id]) => id === tab)![1]}</h2>
          <nav className="tabs" aria-label="Views">
            {tabs.map(([id, name]) => <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{name}</button>)}
          </nav>
          {tab === "points" && (
            <>
              <p className="small lead"><b>Evidence Chain:</b> select a point to see the client’s words behind it.</p>
              <ul className="points">
                {points.map((p) => <PointRow key={p.id} point={p} open={selected === p.id} toggle={() => setSelected(selected === p.id ? null : p.id)} replace={replace} remove={() => { remove(p.id); setSelected(null); }} />)}
              </ul>
              <button onClick={addFeature}>Add a feature</button>
            </>
          )}
          {tab === "questions" && <Questions draft={draft} update={update} finding={finding} replace={replace} />}
          {tab === "brief" && <BriefView text={briefText(draft.title, points)} edited={draft.edited} setEdited={(edited) => setDraft({ ...draft, edited })} />}
          {tab === "checklist" && <Checklist title={draft.title} points={points} ticked={draft.ticked} setTicked={(ticked) => setDraft({ ...draft, ticked })} />}
        </section>
      </div>
    </>
  );
}

function Marked({ message, points, selected, select }: { message: string; points: Point[]; selected?: string | null; select?: (id: string) => void }) {
  const ref = useRef<HTMLElement>(null);
  // Braces matter: newer browsers return a promise here, which React would treat as a clean-up function.
  useEffect(() => { ref.current?.scrollIntoView({ block: "nearest" }); }, [selected]);
  // Clicking words is a shortcut. The list of points does the same by keyboard.
  return (
    <blockquote>{pieces(message, points, selected).map(({ text, point }, i) => !point ? text : (
      <mark key={i} ref={point.id === selected ? ref : undefined} className={`${point.status}${point.id === selected ? " on" : ""}`} title={`${NAMES[point.kind]}: ${STATUS_NAMES[point.status]}`} onClick={select && (() => select(point.id))}>{text}</mark>
    ))}</blockquote>
  );
}
const Legend = () => <p className="small"><mark className="confirmed">Solid line</mark> is confirmed. <mark className="unclear">Dashed line</mark> is unclear.</p>;

function Original({ message, points, selected, select }: { message: string; points: Point[]; selected: string | null; select: (id: string) => void }) {
  const point = points.find((p) => p.id === selected);
  const e = point?.evidence;
  const replies = points.filter((p) => p.evidence?.source === "reply");
  return (
    <>
      <Marked message={message} points={points} selected={selected} select={select} />
      <Legend />
      <p className="small" aria-live="polite">
        {!point ? "Select marked words, or a point, to connect the two."
          : e?.source === "message" ? `Highlighted: “${e.text}”`
          : e?.source === "reply" ? <>From the client’s reply: <mark className={`${point.status} on`}>{e.text}</mark></>
          : point.picked ? "The client chose this from options you suggested. It is not in their own words." : point.added ? "You added this. It is not in the client’s words." : "Nothing in the message covers this."}
      </p>
      {replies.length > 0 && (
        <div className="replies">
          <h3>Replies you approved</h3>
          <ul>{replies.map((p) => <li key={p.id}><b>{NAMES[p.kind]}:</b> “{p.evidence!.text}”</li>)}</ul>
        </div>
      )}
    </>
  );
}

const Badge = ({ point }: { point: Point }) => <span className={`badge ${point.status}`}>{STATUS_NAMES[point.status]}</span>;

function PointRow({ point, open, toggle, replace, remove }: { point: Point; open: boolean; toggle: () => void; replace: (p: Point) => void; remove: () => void }) {
  const [typed, setTyped] = useState(point.added ?? "");
  // The line with the words already says who added them.
  const why = point.added && !point.picked ? point.why.replace(/^Added by you\.\s*/, "") : point.why;
  return (
    <li className={open ? "open" : ""}>
      <button className="point" aria-expanded={open} onClick={toggle}>
        <Badge point={point} />
        <span className="name">{NAMES[point.kind]}</span>
        <span className="words">{point.evidence ? `“${point.evidence.text}”` : point.added ?? (point.status === "missing" ? "To be confirmed" : point.reading)}</span>
      </button>
      {open && (
        <div className="detail">
          {why && <p>{why}</p>}
          {point.evidence && point.reading && <p><b>Our reading:</b> {point.reading}</p>}
          {point.added && <p><b>{point.picked ? "The client chose our option:" : "Added by you:"}</b> {point.added}</p>}
          <form className="row" onSubmit={(e) => { e.preventDefault(); replace(addByHand(point, typed, new Date())); }}>
            <label htmlFor={`edit-${point.id}`}>Write it yourself</label>
            <input id={`edit-${point.id}`} value={typed} onChange={(e) => setTyped(e.target.value)} />
            <button>Save</button>
          </form>
          <div className="row">
            {point.approvable && point.status === "unclear" && <button className="primary" onClick={() => replace(approve(point))}>The words support this</button>}
            {point.status !== "dontknow" && point.kind !== "deliverable" && <button onClick={() => replace(mark(point, "dontknow"))}>I don’t know</button>}
            {(point.kind === "deadline" || point.kind === "budget") && point.status !== "flexible" &&
              <button onClick={() => replace(mark(point, "flexible"))}>{point.kind === "deadline" ? "Deadline is flexible" : "Open to quotes"}</button>}
            {!isField(point.kind) && <button onClick={remove}>Remove</button>}
          </div>
        </div>
      )}
    </li>
  );
}

interface Shown { list: Choice[]; from: "ai" | "common" | "rate" | "example" | "worked" }

function Questions({ draft, update, finding, replace }: { draft: Draft; update: (change: (d: Draft) => Draft) => void; finding: boolean; replace: (...p: Point[]) => void }) {
  const { points, template, options } = draft;
  const [include, setInclude] = useState(true);
  const optionsFor = (p: Point): Shown => {
    const stays = (list: Choice[]) => list.filter((c) => !draft.removed?.includes(`${p.id}|${c.text}`));
    if (draft.mode === "ai" && nothingAsked(points)) return { list: [], from: "common" };
    // When the client's own words disagree, new options would only add a third answer.
    if (p.other) return { list: [], from: "common" };
    if (p.workedOut) return { list: stays([{ text: p.workedOut, because: null }]), from: "worked" };
    if (p.kind === "budget") return { list: stays(pricedChoices((options?.choices.deadline ?? []).filter((c) => !draft.removed?.includes(`deadline|${c.text}`)), draft.rate ?? "")), from: "rate" };
    const made = options?.choices[p.id];
    if (made?.length) return { list: stays(made), from: draft.mode === "example" ? "example" : "ai" };
    return { list: (finding && askAI(p.kind)) || gaveTime(p, new Date()) ? [] : stays(commonChoices(p.kind, template)), from: "common" };
  };
  const texts = Object.fromEntries(points.map((p) => [p.id, include ? optionsFor(p).list.map((c) => c.text) : []]));
  const numbers = numbersFor(points, template, draft.asked);
  const copied = (key: boolean) => {
    const ids = asks.filter((q) => (q.weight > 0) === key).map((q) => q.point.id);
    update((d) => ({ ...d, sent: { ...d.sent, ...Object.fromEntries(ids.map((id) => [id, texts[id]!])) }, asked: { ...d.asked, ...Object.fromEntries(ids.map((id) => [id, numbers[id]!])) } }));
  };
  // A whole reply is only sorted into questions here. Each answer still waits for its own approval.
  const [whole, setWhole] = useState("");
  const [given, setGiven] = useState<{ batch: number; answers: Record<string, string> }>({ batch: 0, answers: {} });
  const [result, setResult] = useState("");
  function sortReply() {
    const all = { ...draft.asked, ...numbers };
    const idOf = (n: number) => Object.keys(all).find((id) => all[id] === n);
    const { answers, unmatched } = splitReply(whole, Math.max(...Object.values(all)));
    if (!answers.length) return setResult("No numbered answers were found, such as “1b” or “2. Next Friday”. Paste each answer under its question instead.");
    const open = answers.filter((a) => debt.some((q) => q.point.id === idOf(a.number)));
    const closed = answers.filter((a) => !open.includes(a)).map((a) => a.number);
    setGiven({ batch: given.batch + 1, answers: Object.fromEntries(open.map((a) => [idOf(a.number)!, a.text])) });
    setResult([`${open.length} ${open.length === 1 ? "answer was" : "answers were"} found.`, open.length > 0 && "Check and approve each one below.",
      closed.length > 0 && `No longer open, so not used: ${closed.join(", ")}.`, unmatched && `Not matched to a question: “${unmatched}”`].filter(Boolean).join(" "));
    if (open.length) requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(".diff .primary")?.focus());
  }
  const debt = decisionDebt(points, template);
  const asks = debt.filter((q) => q.point.status !== "dontknow");
  const left = debt.filter((q) => q.point.status === "dontknow");
  const key = asks.filter((q) => q.weight > 0).length;
  const rest = asks.length - key;
  // After an approval that question disappears, so move to the one that takes its place.
  const box = useRef<HTMLDivElement>(null);
  const approveAt = (i: number) => (...next: Point[]) => {
    replace(...next);
    requestAnimationFrame(() => {
      const rows = box.current?.querySelectorAll<HTMLElement>("ol.questions > li") ?? [];
      (rows[Math.min(i, rows.length - 1)]?.querySelector<HTMLElement>(".diff .primary, input") ?? box.current)?.focus();
    });
  };
  if (!debt.length) return <div ref={box} tabIndex={-1}><p>Nothing is left to ask.</p></div>;
  return (
    <div ref={box} tabIndex={-1} className="stack">
      <p><b>Decision Debt:</b> open decisions, most important first. Send the questions, then paste or pick each answer here.</p>
      <label className="check"><input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} /> Include the options when I copy, so the client can reply with a letter</label>
      <p role="status" className="small">{finding ? "Finding options that fit this project…" : ""}</p>
      {options?.failed && !finding && <p className="notice row"><span>AI options are unavailable, so you see common ones.</span><button onClick={() => update((d) => ({ ...d, options: undefined }))}>Try again</button></p>}
      {key > 0 && <Copy text={questionsText(points, "key", template, texts, numbers)} onCopy={() => copied(true)} name={`Copy ${key} key ${key === 1 ? "question" : "questions"}`} />}
      {rest > 0 && <Copy text={questionsText(points, "rest", template, texts, numbers)} onCopy={() => copied(false)} name={`Copy ${rest} smaller ${rest === 1 ? "question" : "questions"}`} plain={key > 0} />}
      <details className="whole">
        <summary>Client Room: paste the client’s whole reply</summary>
        <form onSubmit={(e) => { e.preventDefault(); sortReply(); }}>
          <label htmlFor="whole">Reply with question numbers, such as “1b, 2a, 3. We will send photos”</label>
          <textarea id="whole" rows={4} value={whole} onChange={(e) => setWhole(e.target.value)} aria-describedby="whole-limit" />
          <TooLong id="whole-limit" text={whole} max={4000} />
          <div className="row"><button disabled={!whole.trim() || isTooLong(whole, 4000)}>Sort into questions</button></div>
        </form>
        <p role="status" className="small">{result}</p>
      </details>
      <ol className="questions">{asks.map((q, i) => <Ask key={given.answers[q.point.id] ? `${q.point.id}#${given.batch}` : q.point.id} q={q} number={numbers[q.point.id]} draft={draft} update={update} shown={optionsFor(q.point)} given={given.answers[q.point.id]} replace={approveAt(i)} />)}</ol>
      {left.length > 0 && <><h3>Left open: the client does not know yet</h3><ol className="questions">{left.map((q, i) => <Ask key={given.answers[q.point.id] ? `${q.point.id}#${given.batch}` : q.point.id} q={q} number={numbers[q.point.id]} draft={draft} update={update} shown={optionsFor(q.point)} given={given.answers[q.point.id]} replace={approveAt(asks.length + i)} />)}</ol></>}
    </div>
  );
}

function quickAnswers(kind: Point["kind"]): [string, (p: Point) => Point][] {
  const unknown: [string, (p: Point) => Point] = ["Client doesn’t know", (p) => mark(p, "dontknow")];
  switch (kind) {
    case "deliverable": return [];
    case "deadline": return [["Deadline is flexible", (p) => mark(p, "flexible")], unknown];
    case "budget": return [["Open to quotes", (p) => mark(p, "flexible")], unknown];
    default: return [unknown];
  }
}

const FROM = { ai: "Suggested by AI for this project. Not the client’s words.", common: "Common options for this type of project.", example: "Options we wrote for this example.", worked: "Worked out by BriefReady from the dates the client gave.",
  rate: "Your day rate × the working days in each time option, for one person working full time." } as const;

function Ask({ q, number, draft, update, shown, given, replace }: { q: Question; number?: number; /** This question's part of a whole pasted reply. */ given?: string; draft: Draft; update: (change: (d: Draft) => Draft) => void; shown: Shown; replace: (...p: Point[]) => void }) {
  const { points } = draft;
  const timed = (draft.options?.choices.deadline ?? []).length > 0;
  const settles = [q.point, ...q.also];
  const answer = (text: string) => {
    const chosen = letterChoice(text, draft.sent?.[q.point.id]);
    return settles.flatMap((p) => (chosen ? pick(p, chosen, new Date(), text) : proposeAnswer(p, text, new Date())) ?? []);
  };
  const [reply, setReply] = useState(given ?? "");
  const [next, setNext] = useState<Point[] | null>(() => (given ? answer(given) : null));
  const others = next?.[0]?.evidence?.source === "reply" ? alsoAnswers(q.point, reply, points, new Date()) : [];
  const changed = next?.[0]?.evidence?.source === "reply" ? changedBy(q.point, reply, points, new Date()) : [];
  const id = `reply-${q.point.id}`;
  return (
    <li value={number}>
      <p className="ask"><b>{NAMES[q.point.kind]}</b>{q.weight > 0 && <span className="small"> worth {q.weight}%</span>}<br />{q.ask}</p>
      <p className="small">If you guess: {q.risk}</p>
      {!next ? (<>
        <form className="row" onSubmit={(e) => { e.preventDefault(); setNext(answer(reply)); }}>
          <label htmlFor={id}>Client’s answer</label>
          <input id={id} value={reply} onChange={(e) => setReply(e.target.value)} aria-describedby={`${id}-limit`} />
          <button disabled={!reply.trim() || isTooLong(reply, 1000)}>Review answer</button>
        </form>
        <TooLong id={`${id}-limit`} text={reply} max={1000} />
        {q.point.kind === "budget" && timed && (
          <div className="row rate"><label htmlFor="rate">Your day rate</label>
            <input id="rate" value={draft.rate ?? ""} maxLength={30} placeholder="such as ₹2,000" onChange={(e) => { const rate = e.target.value; update((d) => ({ ...d, rate })); }} />
            {shown.list.length === 0 && <span className="small">Add it to see budget options. It stays in this browser, but clients can work it out from the totals.</span>}</div>
        )}
        {shown.list.length > 0 && (
          <div className="choices" role="group" aria-label={`Options for ${NAMES[q.point.kind].toLowerCase()}`}>
            <p className="small">{FROM[shown.from]}{q.point.kind === "deadline" && shown.from !== "common" && shown.from !== "worked" ? " Rough estimates: remove any you could not meet." : ""}</p>
            <ul>{shown.list.map((c, i) => (
              <li key={c.text}>
                <button onClick={() => setNext(settles.map((p) => pick(p, c.text, new Date())))}>{c.text}{i === 0 && shown.list.length > 1 && shown.from === "ai" && <span className="best">Best fit</span>}
                  {c.because && <span className="small because">They wrote “{c.because}”</span>}</button>
                <button className="remove" aria-label={`Remove option: ${c.text}`} onClick={() => { const gone = `${q.point.id}|${c.text}`; update((d) => ({ ...d, removed: [...(d.removed ?? []), gone] })); document.getElementById(id)?.focus(); }}>×</button>
              </li>))}</ul>
          </div>
        )}
        <div className="row quick" role="group" aria-label={`Quick answers for ${NAMES[q.point.kind].toLowerCase()}`}>
          {quickAnswers(q.point.kind).filter(([, make]) => make(q.point).status !== q.point.status).map(([name, make]) => <button key={name} onClick={() => setNext(settles.map(make))}>{name}</button>)}
        </div>
      </>) : (
        <div className="diff" role="group" aria-label="Review this answer">
          {settles.map((p) => <p key={p.id}><b>Before</b> <Badge point={p} /> <del>{lineFor(p)}</del></p>)}
          <p><b>After</b> <Badge point={next[0]!} /> <ins>{lineFor(next[0]!)}</ins></p>
          <p className="small">{next[0]!.why} The brief changes only if you approve.</p>
          {changed.map((c) => <p key={c.point.id} className="notice"><b>This may change something already agreed.</b> {NAMES[c.point.kind]} is recorded as {lineFor(c.point)}, but this reply says “{c.words}”. Approving here does not change it. Ask the client which is right.</p>)}
          {others.length > 0 && <p className="notice">This reply also seems to answer: {others.map((k) => NAMES[k].toLowerCase()).join(" and ")}. Approving here does not record that. Paste the reply there too.</p>}
          <div className="row">
            <button className="primary" autoFocus={!given} onClick={() => replace(...next)}>Approve</button>
            <button onClick={() => { setNext(null); requestAnimationFrame(() => document.getElementById(id)?.focus()); }}>Reject</button>
          </div>
        </div>
      )}
    </li>
  );
}

function BriefView({ text, edited, setEdited }: { text: string; edited: Draft["edited"]; setEdited: (e: Draft["edited"]) => void }) {
  // Edits belong to the text they were made on. If a point changes, the new text shows and the old edits can be brought back.
  const current = edited?.base === text;
  const value = current ? edited.text : text;
  return (
    <>
      {edited && !current && (
        <div className="notice row"><span>A point changed, so this text was rebuilt without your edits.</span>
          <button onClick={() => setEdited({ base: text, text: edited.text })}>Bring back my wording</button></div>
      )}
      <label htmlFor="brief">Edit the wording before you copy it. Changing a point rebuilds this text.</label>
      <textarea id="brief" rows={20} value={value} onChange={(e) => setEdited({ base: text, text: e.target.value })} />
      <Copy text={value} name="Copy brief" />
    </>
  );
}

function Checklist({ title, points, ticked, setTicked }: { title: string; points: Point[]; ticked: string[]; setTicked: (t: string[]) => void }) {
  const { deliver, terms, open } = checklist(points);
  return (
    <>
      <Copy text={checklistText(title, points, ticked)} name="Copy checklist" />
      <h3>To deliver</h3>
      {deliver.length === 0 && <p>Nothing is confirmed yet.</p>}
      <ul className="checks">{deliver.map((p) => (
        <li key={p.id}><label><input type="checkbox" checked={ticked.includes(p.id)} onChange={(e) => setTicked(e.target.checked ? [...ticked, p.id] : ticked.filter((t) => t !== p.id))} /> <span><b>{NAMES[p.kind]}:</b> {lineFor(p)}</span></label></li>
      ))}</ul>
      {terms.length > 0 && <><h3>Agreed terms</h3><ul>{terms.map((p) => <li key={p.id}><b>{NAMES[p.kind]}:</b> {lineFor(p)}</li>)}</ul></>}
      {open.length > 0 && <><h3>To be confirmed first</h3><ul>{open.map((p) => <li key={p.id}><b>{openName(p)}</b> ({STATUS_NAMES[p.status]})</li>)}</ul></>}
    </>
  );
}

const isTooLong = (text: string, max: number) => text.trim().length > max;
/** A box that stops at its limit cuts a long paste without saying so, and the lost part may hold the budget. */
function TooLong({ id, text, max }: { id: string; text: string; max: number }) {
  const over = text.trim().length - max;
  return <p id={id} role="status" className="error">{over > 0 ? `This is ${over.toLocaleString("en-IN")} characters too long. Nothing was cut. Remove the parts that are not about the work, down to ${max.toLocaleString("en-IN")}.` : ""}</p>;
}

function Copy({ text, name, plain = false, onCopy }: { text: string; name: string; plain?: boolean; onCopy?: () => void }) {
  const [state, setState] = useState("");
  return (
    <div className="row">
      <button className={plain ? undefined : "primary"} onClick={() => navigator.clipboard.writeText(text).then(() => { setState("Copied."); onCopy?.(); }, () => setState("Copying was blocked. Select the text and copy it by hand."))}>{name}</button>
      <span role="status">{state}</span>
    </div>
  );
}
