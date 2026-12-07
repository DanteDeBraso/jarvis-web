# Contributing

Thanks for helping with Jarvis Web.

## Development

```sh
npm install
npm run dev        # http://localhost:5173, forwarding /v1 to JARVIS_DEV_SERVER
npm run typecheck
npm test
npm run build
```

The README explains how to run a local Jarvis Cloud server to test against.

## Guidelines

- Keep it small: plain TypeScript and DOM, no UI framework, no runtime dependencies.
- The vault format, key derivation and API requests are shared with the Jarvis mobile app and
  Jarvis Cloud. Changes there must stay compatible; tests in `test/` pin the formats, including
  vectors produced by the mobile app's own code.
- Anything that changes something must stay confirmable only with the on-screen **Run** button.
- Never log or persist secrets. Only the server address and language go to `localStorage`.
- Add both English and Ukrainian text for any new UI string in `src/i18n.ts`.
- Make sure `npm run typecheck`, `npm test` and `npm run build` pass before opening a pull request.

Report security issues privately as described in [SECURITY.md](SECURITY.md).

## License

Unless you explicitly state otherwise, any contribution intentionally submitted for inclusion in
the work by you, as defined in the Apache-2.0 license, shall be dual licensed under the MIT license
and the Apache License, Version 2.0, without any additional terms or conditions.
