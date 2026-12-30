# Mano Vino: recording page for the sommelier

A private page where the store's staff record answers to focused questions about how they sell. The answers are the
source for the sommelier's instructions (`tenants/manovino/concierge.mjs` in dashboard-server).

- `questions.mjs`: the questions, in topics. `core` marks the ten-minute round. Never rename an id: answers point to it.
- `page.html`: the staff's page. An answer stays on the phone (IndexedDB) until the server has it.
- `admin.html`: our page: listen, read transcripts, transcribe again. `answers.md` next to it is all answers as text.
- `worker.mjs`: Cloudflare Worker `manovino-interview`. Sound in KV, the rest in D1, transcripts by Whisper (Workers AI).

Links are `/r/<LINK_TOKEN>/` and `/admin/<ADMIN_TOKEN>/`. The tokens are Worker secrets, with a copy in `.tokens.json`
(not in git: this repository is public). Changing LINK_TOKEN closes the old link.

Run here: `.dev.vars` with the two tokens, `npx wrangler d1 execute DB --local --file schema.sql`, `npx wrangler dev --port 4419`.
Deploy: `npx wrangler deploy`.
