// An assistant reading a page for someone: ChatGPT, Claude or Perplexity
// fetching it because a person asked a question. The answer is written from
// the page and a visit rarely follows, so the fetch is the only trace a
// citation leaves. Each one is an `ai fetch` event in Mixpanel, with the
// assistant's name and the page.
//
// Only a fetch made for a person counts. An assistant's crawlers (GPTBot,
// ClaudeBot, PerplexityBot, the search indexers) read every page on their own
// schedule and say nothing about readers, so they report nothing.
//
// The same file sits beside every drewhoover.com share worker and the
// puttingupnumbers.com one; change them together.

/** The user agents an assistant fetches with when a person's question sent it, and the name each reports under. */
export const AI_FETCHERS: [RegExp, string][] = [
  [/ChatGPT-User/i, 'chatgpt'],
  [/Claude-User/i, 'claude'],
  [/Perplexity-User/i, 'perplexity'],
  [/MistralAI-User/i, 'mistral'],
  [/meta-externalfetcher/i, 'meta'],
  [/DuckAssistBot/i, 'duckduckgo'],
  [/Gemini-Deep-Research|Google-NotebookLM/i, 'gemini'],
];

export const assistantOf = (ua: string | null): string | null =>
  AI_FETCHERS.find(([re]) => re.test(ua ?? ''))?.[1] ?? null;

export interface AiFetchSite {
  /** The `site` every event of this worker carries. */
  site: string;
  /** The site's path prefix, taken off `path`; a site at its domain's root has none. */
  base?: string;
  token: string;
  /** A local run reports nothing. */
  off?: boolean;
  /** Anything else the worker's events carry (Putting Up Numbers' `sport`). */
  props?: Record<string, unknown>;
}

/** The event for this request, or null: a GET by an assistant that was answered with a page (HTML, or llms.txt). */
export function aiFetchEvent(request: Request, res: Response, at: AiFetchSite): { event: string; properties: Record<string, unknown> } | null {
  if (at.off || request.method !== 'GET') return null;
  const ua = request.headers.get('user-agent');
  const assistant = assistantOf(ua);
  if (!assistant) return null;
  const url = new URL(request.url);
  const page = (res.headers.get('content-type') ?? '').includes('text/html') || url.pathname.endsWith('/llms.txt');
  if (!page) return null;
  const path = at.base && url.pathname.startsWith(at.base) ? url.pathname.slice(at.base.length) || '/' : url.pathname;
  return {
    event: 'ai fetch',
    properties: {
      token: at.token,
      distinct_id: `ai:${assistant}`,
      $insert_id: crypto.randomUUID(),
      time: Math.floor(Date.now() / 1000),
      site: at.site,
      assistant,
      crawler: (ua ?? '').slice(0, 200),
      url: url.href,
      $current_url: url.href,
      path,
      status: res.status,
      ...at.props,
    },
  };
}

/** Sends the event, if the request is one. Reporting never breaks or delays the response. */
export function reportAiFetch(ctx: { waitUntil(p: Promise<unknown>): void }, request: Request, res: Response, at: AiFetchSite): void {
  try {
    const event = aiFetchEvent(request, res, at);
    if (!event) return;
    // ip=0: the request comes from the assistant's servers, and Mixpanel must not geolocate it
    ctx.waitUntil(fetch('https://api.mixpanel.com/track?ip=0', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/plain' },
      body: JSON.stringify([event]),
    }).then((r) => r.body?.cancel()).catch(() => {}));
  } catch {}
}
