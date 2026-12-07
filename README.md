# Jarvis Web

A small browser client for the Jarvis voice assistant. Sign in to your [Jarvis Cloud](#how-it-talks-to-jarvis-cloud) account, keep your settings in its end-to-end encrypted vault, and talk to Jarvis from any modern browser.

- **Voice conversation** with OpenAI Realtime over WebRTC, using your own OpenAI API key.
- **Tools on your T3 Code machines** through Jarvis Cloud's tool gateway: find threads, read their status, send them instructions, and reach any other tool the machines offer.
- **Confirmation on screen.** Anything that changes something waits for you to press **Run** on a card that shows the server's exact description of the action. The voice model cannot confirm anything.
- **Encrypted settings.** Your OpenAI key and machine tokens are encrypted in the browser before they reach the server. The vault is the same one the Jarvis mobile app uses, so an account works in both.
- Live transcript, a status indicator (connecting, listening, speaking, working), hang up, and automatic hang-up after 65 seconds without activity.
- English and Ukrainian, light and dark themes, works on phones.
- Vite and TypeScript, no UI framework and no runtime dependencies.

## Quick start

You need Node.js 22.12 or later and a Jarvis Cloud server.

```sh
npm install
npm run dev
```

Open <http://localhost:5173>. The dev server forwards `/v1` to `JARVIS_DEV_SERVER` (default `http://127.0.0.1:8080`), so the page and the API share an origin and the server needs no CORS settings during development.

To run Jarvis Cloud locally with open registration, from its source directory:

```sh
JARVIS_REGISTRATION=open JARVIS_DB=/tmp/jarvis.sqlite3 cargo run
```

Then, in the page:

1. Keep the server address (`http://localhost:5173`), choose **Create account**, and enter an email and a password of at least 12 characters.
2. Open **Settings**, paste your OpenAI API key, pick a Realtime model and press **Save**.
3. Optionally connect a T3 Code machine: run the Jarvis connection command on it (see the Jarvis Cloud guide) and paste the `jarvis-t3 …` line it prints. The server must allow the machine's address through `JARVIS_T3_ORIGINS` or its administrator.
4. Go back and press **Talk**. Say "Jarvis, end the conversation" or press **Hang up** to finish.

Checks:

```sh
npm run typecheck
npm test
npm run build      # writes dist/
```

## Configuration

| Setting | Where | Default | Meaning |
| --- | --- | --- | --- |
| `VITE_JARVIS_SERVER` | build time | the page's own origin | The Jarvis Cloud address the sign-in page offers first |
| `JARVIS_DEV_SERVER` | `npm run dev` and `npm run preview` | `http://127.0.0.1:8080` | Where the dev server forwards `/v1` and `/healthz` |

The server address can be changed on the sign-in page. It must be an HTTPS origin without a path; plain HTTP is accepted only for `localhost`, `127.0.0.1` and `[::1]`. The page remembers the last server and the language you chose in `localStorage`; nothing else is stored in the browser.

The UI language follows the browser (Ukrainian for `uk`, English otherwise) and can be switched in the header.

## How it talks to Jarvis Cloud

Jarvis Web uses the same API and formats as the mobile app:

| Request | Purpose |
| --- | --- |
| `GET /v1/connection` | Checks that the address is a Jarvis Cloud server, reads its registration mode (`open`, `invite`, `closed`) and the origin login proofs are bound to |
| `POST /v1/auth/register`, `POST /v1/auth/login` | Creates an account or signs in with an email and a login proof derived from the password |
| `GET /v1/vault`, `PUT /v1/vault` | Reads and writes the encrypted settings with optimistic revisions. On `409` the page merges your edit into the newer revision and saves again |
| `POST /v1/tools` | The tool gateway. Each request carries the machines' tokens it needs |
| `POST /v1/auth/logout` | Ends the session |

### Serving the page from another origin

When the page and the API are on different origins, the browser needs CORS permission from the server. Set `JARVIS_WEB_ORIGINS` on Jarvis Cloud to the origin where you serve Jarvis Web, for example:

```sh
JARVIS_WEB_ORIGINS=https://jarvis-web.example.com
```

See the Jarvis Cloud README for the exact format, such as listing several origins. The page sends `GET`, `POST` and `PUT` requests with the `Authorization` and `Content-Type` headers and no cookies. If you serve the page and the API under one origin (a reverse proxy that sends `/v1/` to Jarvis Cloud), no CORS setting is needed.

### Accounts and the server address

The login proof is bound to the server's origin, or to `JARVIS_CREDENTIAL_ORIGIN` when the server reports one (after a domain change). Enter the same server address you use in the mobile app, such as `https://jarvis.example.com`, and the same account works in both. An account created through the dev proxy is bound to `http://localhost:5173/` and does not work under another address.

## How it talks to OpenAI

When you press **Talk**, the page:

1. asks for the microphone;
2. sends `POST https://api.openai.com/v1/realtime/client_secrets` with your API key, choosing the model and a client secret that expires after 60 seconds;
3. sends its WebRTC offer to `POST https://api.openai.com/v1/realtime/calls` with that secret and connects;
4. configures the session over the `oai-events` data channel: the same instructions, voice, turn detection, transcription, tools and context as the mobile app, adapted to confirmation on screen.

Audio flows directly between your browser and OpenAI. It does not pass through Jarvis Cloud.

## Security notes

This section describes what the code in this repository does.

- **Password.** It never leaves the page. The page derives a root key with PBKDF2-HMAC-SHA256 (600 000 iterations, salted with your email). From it, an HMAC gives the login proof sent to the server, and another HMAC gives the vault key, which is never sent. Jarvis Cloud stores an Argon2 hash of the proof.
- **Vault.** Settings are encrypted in the browser with AES-256-GCM before upload, bound to your account id. The server stores only the ciphertext and a revision number.
- **Memory only.** The session token, the vault key (a non-extractable WebCrypto key) and the decrypted settings live in page memory. Reloading the page signs you out locally. `localStorage` holds only the server address and the language.
- **Your OpenAI key** is decrypted in the page and sent:
  - to `api.openai.com`, in the `Authorization` header, to mint a client secret for each conversation;
  - to Jarvis Cloud, inside `find_tool` requests to `POST /v1/tools`, because the server's tool search calls OpenAI with your key. Jarvis Cloud documents that it keeps none of the credentials it receives.
- **What Jarvis Cloud sees:** your email, the login proof when you sign in, the encrypted vault, your session token, and for tool calls the names, addresses and tokens of your T3 machines, your OpenAI key (for `find_tool` only), a random conversation id and the content of the tool calls the voice model makes (for example the request it copies from your words or a message to send to a thread). It does not receive your audio or the transcript.
- **Confirmations.** Tool results that ask for confirmation show a card with the server's description. Only the **Run** button sends the one-time approval id back; the voice model's tools do not include a way to confirm, and a confirmation the model attempts anyway is refused. A card that is not answered within 90 seconds is cancelled.
- **Webhook plugins** saved by the mobile app are kept unchanged in the vault. If the model uses one, the page calls the webhook directly with its bearer token after you press **Run**. The webhook must allow CORS from the page's origin for that to work.
- **Exposure in the browser.** While you are signed in, the decrypted secrets are in page memory, readable by any script running in the page. Serve Jarvis Web from an origin you trust, over HTTPS, with a Content Security Policy like the one in [`deploy/Caddyfile`](deploy/Caddyfile). The page loads no third-party scripts and sets no cookies.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Deployment

Jarvis Web is a static site. Build it and serve `dist/` from any web server over HTTPS (browsers allow the microphone only in secure contexts):

```sh
VITE_JARVIS_SERVER=https://jarvis.example.com npm run build
```

Then set `JARVIS_WEB_ORIGINS` on Jarvis Cloud to the page's origin.

### Docker with Caddy

The included [`Dockerfile`](Dockerfile) builds the page and serves it with Caddy on port 8080, with security headers and long-lived caching for hashed assets ([`deploy/Caddyfile`](deploy/Caddyfile)):

```sh
docker build --build-arg VITE_JARVIS_SERVER=https://jarvis.example.com -t jarvis-web .
docker run --rm -p 8080:8080 jarvis-web
```

Put it behind your TLS proxy, or change `:8080` in the Caddyfile to your domain so that Caddy obtains a certificate itself.

If you use another server, such as nginx, serve `index.html` with `Cache-Control: no-cache` and `/assets/` as immutable, and send a similar Content Security Policy: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob: mediastream:; connect-src 'self' https:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.

## Differences from the mobile app

Jarvis Web covers sign-in, the OpenAI and T3 machine settings, and voice conversations. It leaves out the wake word, Bluetooth audio, conversation journals, server administration, Google sign-in, and adding webhook plugins. Actions are confirmed only on screen, never by voice.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Licensed under either of

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE) or <https://www.apache.org/licenses/LICENSE-2.0>)
- MIT license ([LICENSE-MIT](LICENSE-MIT) or <https://opensource.org/licenses/MIT>)

at your option.

Unless you explicitly state otherwise, any contribution intentionally submitted for inclusion in the work by you, as defined in the Apache-2.0 license, shall be dual licensed as above, without any additional terms or conditions.
