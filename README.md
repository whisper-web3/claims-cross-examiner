# The Claims Cross-Examiner

**Long Tail Hackathon (Superteam Earn × CoinGecko) — AI Agents track**
Solo entry by Whisper. Deadline: Dec 15, 2026, 23:59 UTC.

Track: AI Agents

## What it is

An AI agent that verifies claims made about Solana-ecosystem tokens against
**live CoinGecko API data** and returns a verdict with receipts.

People make claims about tokens every day — *"SOL is a billion-dollar network"*,
*"BONK still does $50M in daily volume"*, *"PYTH is up this week"*. The
Cross-Examiner puts each claim on the stand:

1. **Plan** — the agent breaks the claim into a checkable question: which coin,
   which metric, which comparison, which threshold.
2. **Fetch** — it pulls live market data from the CoinGecko public API.
3. **Cross-examine** — it holds the claim up against the live value.
4. **Verdict** — it rules, in plain language, with a full receipt:
   - **VERIFIED** — the live data satisfies the claim.
   - **CONTRADICTED** — the live data fails the claim.
   - **UNVERIFIABLE** — the data could not be fetched or does not cover the
     claim. The agent says so. It never guesses and never invents a number.

Every receipt shows the claim, the live value, the exact API endpoint it came
from, and the fetch timestamp — so anyone can re-check the ruling themselves.

It ships with six pre-loaded claims about SOL, JUP, BONK and PYTH that are
checked **live** at click time (the same claim can pass today and fail
tomorrow), plus a free-form checker: enter any CoinGecko coin id, pick a
metric (market cap, 24h volume, price, 24h/7d price change, market-cap rank),
a comparison and a threshold.

## How to run

No build step, no dependencies, no API key. Serve the folder with any static
server and open it in a browser:

```bash
cd ai-agents
python3 -m http.server 8000
# open http://localhost:8000
```

(Opening `index.html` directly from disk also works in most browsers, but a
local server is the reliable route.) An internet connection is required —
verdicts are computed from live API responses in the visitor's browser.

## How CoinGecko API is used

All data comes from the CoinGecko **public** API (`https://api.coingecko.com/api/v3`),
called client-side with `fetch`. No key is required for these endpoints.

| Endpoint | What the agent uses it for |
|---|---|
| `GET /coins/markets?vs_currency=usd&price_change_percentage=24h,7d&ids=<ids>` | The one call behind every verdict: current price, market cap, market-cap rank, 24h total volume, 24h and 7d price-change percentages for the claimed coin(s). |
| `GET /ping` | Connectivity check (used in testing, not in the page). |

Agent behaviour around the API:

- **Batching:** "Cross-examine all claims" fetches every needed coin in a
  single `/coins/markets` call.
- **Caching:** responses are cached for 60 seconds per coin, so repeated
  examinations don't hammer the API.
- **Rate limits:** if CoinGecko returns HTTP 429 (or any error), the affected
  claims are ruled **UNVERIFIABLE** with the error written on the receipt —
  the UI explains this instead of failing silently or faking a result.
- **Missing data:** an unknown coin id, or a metric CoinGecko doesn't return
  for a coin, is likewise **UNVERIFIABLE**, with the reason on the receipt.

## How Solana is used

This is not only market data *about* Solana tokens: every verdict receipt for SOL, JUP, BONK or PYTH reads the
token's supply **live from Solana mainnet itself**, via the public Solana
JSON-RPC endpoint `https://api.mainnet-beta.solana.com` (POST, from the
visitor's browser, no key, no wallet connection, no signing — read-only
onchain data).

| Coin | Solana method | Mint |
|---|---|---|
| SOL (`solana`) | `getSupply` (native; total + circulating lamports → SOL) | — native asset, no mint (wrapped SOL is deliberately not used) |
| JUP (`jupiter-exchange-solana`) | `getTokenSupply` | `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN` |
| BONK (`bonk`) | `getTokenSupply` | `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` |
| PYTH (`pyth-network`) | `getTokenSupply` | `HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3` |

- The figure is shown with the **RPC context slot** it was read at, so anyone
  can re-check it against the chain.
- The onchain check covers the four Solana presets above. For any other coin
  the app says so plainly and shows no onchain figure — it never guesses a mint.
- If Solana RPC is unreachable or rate-limited (the public endpoint is
  shared and can throttle), the app says the onchain check is unavailable
  and the CoinGecko figures/verdict still stand. No supply number is ever
  invented or silently cached (responses are reused for at most 60 seconds).
- The logic lives in `solana.js` (shared by the page and the Node tests);
  its parsing/formatting is covered by `test/solana.test.js` with mocked
  RPC payloads.

## Screenshots

![Claims Cross-Examiner home](screenshots/ai-agents-1-home.png)

![Claims Cross-Examiner verdict receipt](screenshots/ai-agents-2-verdict.png)

_Screenshots from the Dec 4 build — they predate the onchain-supply line added Dec 7, so fresh screenshots showing it are still owed before submission._

## Project structure

| File | Role |
|---|---|
| `index.html` | The page: hero, agent step tracker, claim docket, free-form checker. |
| `styles.css` | Courtroom design (oxblood / blush / gold), verdict stamps, receipts. |
| `app.js` | The agent loop in the browser: plan → fetch → compare → verdict, step narration, receipt rendering. |
| `verdict.js` | Pure verdict logic (metrics, comparators, evaluation, plain-language explanations). Shared by the page, the tests and the smoke script. No network, no DOM. |
| `examples.js` | The six pre-loaded example claims (SOL, JUP, BONK, PYTH). |
| `solana.js` | Solana mainnet onchain supply check (JSON-RPC `getTokenSupply` / `getSupply`), shared by the page and the tests. |
| `screenshots/` | README screenshots (see note above — fresh shots owed). |
| `test/verdict.test.js` | Node test suite for the verdict logic, using real values captured from the live API as fixtures. |
| `test/solana.test.js` | Node tests for the Solana onchain parsing/formatting, with mocked RPC payloads (no network). |
| `test/smoke-live.js` | Live smoke script: runs the agent loop against the real CoinGecko API and prints verdicts. |
| `BUILD-LOG.md` | What was built and verified, with real run outputs. |
| `preview.png` | Screenshot of the rendered page. |

## Tests

```bash
node test/verdict.test.js        # 14 logic tests, fixture-based, offline
node --test test/solana.test.js  # 14 Solana onchain tests, mocked RPC payloads
node test/smoke-live.js          # live run against the real CoinGecko API
```

## Demo script outline (≤ 3-minute video, in order)

1. **Hook (0:00–0:20)** — Whisper to camera: "People lie about tokens every
   day — or repeat numbers that stopped being true months ago. So I built an
   agent that cross-examines the claim against live data, in public, with
   receipts."
2. **The docket (0:20–0:40)** — Show the six claims on screen. Point out these
   are real things people say about SOL, JUP, BONK, PYTH.
3. **One claim, full cross-examination (0:40–1:20)** — Click "Cross-examine"
   on *"PYTH is a billion-dollar oracle network."* Narrate the agent's steps
   lighting up: plan → fetch (live CoinGecko call) → cross-examine → verdict
   **CONTRADICTED**, receipt showing the real market cap next to the claim.
4. **The sweep (1:20–1:50)** — Click "Cross-examine all claims": one batched
   API call, verdicts landing one by one — some VERIFIED, some CONTRADICTED.
   "Same claim, different day, different verdict — because the data decides."
5. **Your own claim (1:50–2:30)** — Use the free-form checker live: a coin id,
   a metric, a threshold; verdict with receipt. Then type a nonsense coin id
   and show the agent ruling it **UNVERIFIABLE** instead of making something
   up: "An agent you can trust is an agent that can say *I don't know*."
6. **Close (2:30–2:50)** — "Claims are cheap. Receipts are the product. The
   Claims Cross-Examiner — built on CoinGecko data, aimed at Solana tokens,
   for the Long Tail AI Agents track."

## Honest limits

- Verdicts cover only what CoinGecko's `/coins/markets` reports (price,
  market cap, volume, 24h/7d change, rank) — not on-chain holder counts,
  liquidity depth, or social claims. The Solana onchain check adds the
  token's live supply (with slot) to the receipt; it does not change verdicts.
- The free public API is rate-limited; heavy clicking can earn a 429, which
  the app surfaces honestly as UNVERIFIABLE until the limit resets.
- Prices move: a verdict is a ruling about the data at the timestamp on its
  receipt, not a permanent truth — and never financial advice.

## Attribution

Market data provided by CoinGecko API — https://www.coingecko.com
