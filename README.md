# ouracli.com

Marketing site for [**ouracli**](https://github.com/ouracli/oura), an agent-first
CLI and MCP server for the Oura Ring API v2.

A static page (`public/index.html`) with hand-written CSS and JavaScript, no
build step and no client-side dependencies, served by a Cloudflare Worker named
`ourcli`. A thin Worker (`src/index.js`) runs in front of the
[static assets](https://developers.cloudflare.com/workers/static-assets/) via
`run_worker_first` and serves them through the `ASSETS` binding. It lets
[DataFast](https://datafa.st) track AI/bot crawlers server-side
(`@datafast/ai-crawl`), negotiates Markdown for agents, and adds discovery
`Link` headers (see below). Human pageviews and custom goals are tracked by the
`datafa.st/js/script.js` tag in the page `<head>`.

## Develop

```sh
npm install
npm run dev      # local preview at http://localhost:8787
```

## Deploy

Manually:

```sh
npm run deploy   # wrangler deploy
```

### Preview URLs

Every push to a branch other than `main` uploads a version without deploying it.
`"preview_urls": true` in `wrangler.jsonc` gives that version a `workers.dev`
URL, which Cloudflare posts on the pull request. The same setting has to be on
for the Worker itself (Settings → Domains & Routes → Version URLs); deploys from
`main` keep it on.

### Continuous deployment

This repo is designed to auto-deploy via Cloudflare's native Git integration
(**Workers → Builds → Connect to Git**), which installs the Cloudflare GitHub
App on this repo and deploys every push to `main`. No API tokens or secrets are
stored in the repo.

## Structure

```
public/
  index.html     # the site (+ DataFast tracking, JSON-LD, llms link tags)
  404.html       # not-found page
  site.css       # all styles
  site.js        # terminal demos, tabs, copy buttons, scroll effects
  ring.js        # the WebGL2 ring and its JSON-glyph particles
  demo.json      # recorded `oura <type> --sandbox --pretty` output
  fonts/         # self-hosted Funnel Display, Funnel Sans, Martian Mono (OFL)
  ring-still.webp, og.jpg  # fallback when WebGL is missing; social card
  llms.txt       # AI discovery: markdown index of the site (llmstxt.org)
  llms-full.txt  # AI discovery: full plain-text content for LLMs
  robots.txt     # welcomes AI crawlers + Content-Signal usage grants
  sitemap.xml    # sitemap incl. the llms files
  .well-known/
    api-catalog  # RFC 9727 linkset (served as application/linkset+json)
src/
  index.js       # thin Worker: bot tracking, Markdown negotiation, Link headers
wrangler.jsonc   # Worker config (name: ourcli, main + assets binding)
```

## Demo data

Every drawing in the command tour is computed from the JSON shown next to it.
`public/demo.json` holds `{ "recorded": date, "output": { type: text } }`, where
each text is the verbatim stdout of `oura <type> --sandbox --pretty`. Only ever
record with `--sandbox`; real health data does not belong here. If you record it
again, update the date shown in the tour's terminal and the static `oura sleep`
output in `index.html`.

The page needs neither JavaScript nor WebGL to be read, and
`prefers-reduced-motion` gets still drawings instead of loops.

## AI / agent discoverability

The site is built to be easy for LLMs and agents to find, index, and use,
following the [llms.txt](https://llmstxt.org) convention:

- **`/llms.txt`**: a concise Markdown index (site name, summary, key links).
- **`/llms-full.txt`**: the complete site content as clean plain text, so an
  agent can load full context in one request.
- **`/robots.txt`**: explicitly allows AI crawlers and sets
  [Content Signals](https://developers.cloudflare.com/ai-crawl-control/)
  (`search`, `ai-input`, `ai-train`) to `yes`.
- **`/sitemap.xml`**: lists the page and the llms files.
- **Markdown for Agents**: `GET /` with `Accept: text/markdown` returns the
  `llms-full.txt` content as `Content-Type: text/markdown` with an
  `x-markdown-tokens` estimate (unknown paths get a Markdown 404). Browsers
  still get HTML. HTML and Markdown responses send `Vary: Accept`, and because
  the Worker runs before any asset lookup, the edge cannot serve the wrong
  representation from cache. Try it:
  `curl -H 'Accept: text/markdown' https://ouracli.com/`
- **`Link` headers** ([RFC 8288](https://www.rfc-editor.org/rfc/rfc8288)) on the
  homepage point at `/.well-known/api-catalog` (`api-catalog`, per
  [RFC 9727](https://www.rfc-editor.org/rfc/rfc9727#section-3)), the GitHub
  README (`service-doc`), the llms files (`describedby`), the Markdown version
  (`alternate`), and the sitemap. Check with `curl -I https://ouracli.com/`.
- **JSON-LD** (`SoftwareApplication`) and `<link rel="alternate">` tags in the
  page `<head>` point machines at the llms files.

Note on Cloudflare: **AI Crawl Control** (dashboard → your zone → AI Crawl
Control) is aimed at *restricting* crawlers, and its managed `robots.txt` tells
AI to stay away, which is the opposite of what we want here, so it is left off.
The "Agent Readiness" card there is still useful for confirming this site
signals AI-friendly usage.

## Analytics (DataFast)

- **Pageviews**: `datafa.st/js/script.js` tag in `public/index.html`.
- **Custom goals**: `visit-github` and `visit-akeemjenkins` fire via
  `window.datafast(...)` on the outbound links.
- **Bot/AI-crawler tracking**: `src/index.js` wraps the fetch handler with
  `@datafast/ai-crawl`'s `withAICrawlerTracking`.
