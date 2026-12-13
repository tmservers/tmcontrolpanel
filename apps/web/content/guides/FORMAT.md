# Guide format

Guides are Markdown files at `apps/web/content/guides/<category>/<slug>.md`, served at `/guides/<category>/<slug>`.
Categories: `getting-started`, `managing`, `plugins`, `self-hosting`, `events`, `integrations`. Slugs are unique across all categories.

## Frontmatter

```yaml
---
title: How to set up a Trackmania dedicated server # the question people search for, plain words
description: One or two sentences, 120-160 characters, used as the meta description.
category: getting-started
order: 1 # position inside the category
updated: 2026-12-13
keywords: [trackmania dedicated server, trackmania server setup] # optional
related: [dedicated-server-login, create-a-server] # optional, slugs of 2-3 other guides
experimental: true # optional, shows an "Experimental" badge
---
```

## Body

- No `# H1`: the page renders the title. Start with a short intro: what the reader has at the end, and what they need first.
- Sections are `##`, subsections `###`. Steps are numbered lists. UI labels in **bold**, exactly as the panel shows them.
- State the role or permission the steps need.
- Callouts, GitHub style, one paragraph each:
  `> [!NOTE]`, `> [!TIP]`, `> [!WARNING]`
- Link other guides as `/guides/<category>/<slug>`. Link reference docs on GitHub as `https://github.com/tmservers/tmcontrolpanel/blob/master/docs/<file>.md`.
- Code blocks get a language (`bash`, `yaml`, `env`, `json`, `ts`).
- No "Next steps" section: the page builds it from `related`.
- No images yet; screenshots are added later.
