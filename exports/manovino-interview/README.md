# Mano Vino: practice talks for the sommelier

A private page where the store's staff teach the sommelier how they sell. The page plays a hard customer; the seller
records an answer, sees its transcript, gets the customer's reply and records again. When the sale ends the sommelier
asks two questions about it and says back the rules it learned; the seller approves or corrects them. The rules are the
source for the sommelier's instructions (`tenants/manovino/concierge.mjs` in dashboard-server).

- `scenes.mjs`: the four customers and all model instructions. Never rename a scene's id: talks point to it.
- `page.html`: the staff's page. A line stays on the phone (IndexedDB) until the server has it.
- `admin.html`: our page: rules, full talks, sound. `talks.md` next to it is all of it as text.
- `worker.mjs`: Cloudflare Worker `manovino-interview`. Sound in KV, the rest in D1. Workers AI: Whisper large v3 turbo
  for transcripts, Gemma 4 26B without thinking for the other side (Llama 4 Scout when it fails), chosen 30.12.2026.
  The account is on the free plan: 10,000 neurons a day for everything.

Links are `/r/<LINK_TOKEN>/` and `/admin/<ADMIN_TOKEN>/`. The tokens are Worker secrets, with a copy in `.tokens.json`
(not in git: this repository is public). Changing LINK_TOKEN closes the old link.

Run here: `.dev.vars` with the two tokens, `npx wrangler d1 execute DB --local --file schema.sql`, `npx wrangler dev --port 4419`.
Deploy: `npx wrangler deploy`. The table `answers` in D1 is from the first version (a list of questions) and is not shown.
