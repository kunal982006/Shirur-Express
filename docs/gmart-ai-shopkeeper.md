# G-Mart AI voice shopkeeper (Phase 1)

Customers on `/grocery` tap **🎤 Bola, kay hava?** and speak, type or photograph a list in
Marathi, Hindi or English. The shopkeeper finds G-Mart products and the customer adds them to
the cart. Checkout, payments, coins and order logic are unchanged.

## How it works

- `POST /api/gmart-ai/transcribe`: WAV (16 kHz mono, at most 30 s) to text with Google Speech-to-Text.
- `POST /api/gmart-ai/chat`: Gemini searches the G-Mart catalogue with function calls and returns
  only a structured outcome (product ids, quantities, items not found). The server reloads those
  products from the database (G-Mart, in stock, customer prices) and writes the reply from fixed
  templates. The model's own wording is never shown or spoken.
- `POST /api/gmart-ai/speak`: MP3 of the server-written reply (from a sealed, 30-minute token
  returned in the chat response) or of the fixed greeting. Client text is refused.
- `POST /api/gmart-ai/validate-cart`: fresh check of products, stock and prices before they are added.
- `GET /api/gmart-ai/status`: which parts are on.

Limits: 1,000 characters per message, the last 10 turns, 30 s of audio, 5 MB photos, quantities 1 to 20,
30 requests per 10 minutes per endpoint and IP. No audio, photo or conversation is stored or logged.

## Setup (environment variable names only; set the values in Render)

| Variable | Needed for |
| --- | --- |
| `GEMINI_API_KEY` | Chat. A key restricted to the Agent Platform API (falls back to `GOOGLE_CLOUD_API_KEY`) |
| `GMART_AI_BACKEND` | Optional; `gemini-api` uses the AI Studio Gemini API instead of Agent Platform (needs a Gemini API key and prepaid balance) |
| `GOOGLE_CLOUD_API_KEY` | Voice input (Speech-to-Text) and voice replies (Text-to-Speech) |
| `SESSION_SECRET` | Voice replies in production; at least 32 characters |
| `GMART_PROVIDER_ID` | Recommended: the G-Mart provider id, so the shop is never guessed |
| `GMART_AI_ENABLED` | Set to `false` to turn the feature off |
| `GMART_AI_MODEL` | Optional; default `gemini-3.5-flash-lite` |
| `GMART_TTS_VOICE`, `GMART_TTS_VOICE_HI`, `GMART_TTS_VOICE_EN` | Optional voice names |

Restrict `GEMINI_API_KEY` to the Agent Platform API and `GOOGLE_CLOUD_API_KEY` to the
Speech-to-Text and Text-to-Speech APIs, and set a budget alert in Google Cloud billing.

## Known limits

- The rate limit is per server process: with N instances the effective limit is N times higher.
- Clients are identified by `req.ip` behind one trusted proxy; customers behind the same NAT share a limit.
- The native apps need new builds for the microphone permission (Android `RECORD_AUDIO`, iOS
  `NSMicrophoneUsageDescription`).

## Tests

`npx tsx --test server/gmart-ai/tests/*.test.ts` (no keys or database needed).
`npx tsx scripts/test-gmart-ai.ts` runs the spec's live scenarios against real Gemini and the
database; it needs the keys and `DATABASE_URL`, and it spends Gemini quota.
