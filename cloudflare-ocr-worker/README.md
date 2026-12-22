# Applicant OCR Worker (Cloudflare Workers AI)

Zero-cost OCR and structured JSON extraction endpoint powered by `@cf/meta/llama-3.2-11b-vision-instruct`.

## Setup & Deployment

1. Install dependencies:
   ```bash
   npm install
   ```
2. Authenticate with Cloudflare:
   ```bash
   npx wrangler login
   ```
3. Accept Meta's Llama 3.2 Vision license (one-time per Cloudflare account — Wrangler v4 has no `wrangler ai run` subcommand, so either submit `"agree"` in the [Workers AI Playground](https://playground.ai.cloudflare.com/?model=@cf/meta/llama-3.2-11b-vision-instruct) while signed in, or call the REST API with a Workers AI API token):
   ```sh
   curl https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/ai/run/@cf/meta/llama-3.2-11b-vision-instruct \
     -X POST -H "Authorization: Bearer $CLOUDFLARE_AUTH_TOKEN" \
     -d '{"prompt":"agree"}'
   ```
4. Set optional API key protection (`X-API-Key`):
   ```bash
   npx wrangler secret put API_SECRET
   ```
5. Deploy to Cloudflare Workers:
   ```bash
   npx wrangler deploy
   ```

## Local Check & Tests

```bash
npm run typecheck
npm test
```
