# Security checklist mapping (from the three security videos)

This app is offline, has no accounts, no server and no network code. Most web attacks therefore have nothing to hit today.
Status words: **Tested** = automated test exists and passes. **Later** = applies once the feature exists. **N/A** = no such surface in this app.

## Video: "20 ways a stranger hacks your vibe-coded app"
| # | Attack | Applies? | How it is handled |
|---|---|---|---|
| 1 | HTTP/2 Rapid Reset | N/A | No server. |
| 2 | 52-character username overflow | Tested (as import field limits) | Name/note/id length limits in `parseRosterConfig`; `tests/security-roster-import.test.ts`. |
| 3 | SAML bypass | N/A | No SSO. |
| 4 | nOAuth email spoofing | N/A | No accounts. |
| 5 | GraphQL alias abuse | N/A | No API. |
| 6 | 2FA code replay | N/A / Later | No accounts. If an app lock PIN is added: attempt limit and lockout (see playbook). |
| 7 | ReDoS regex | Tested | No user-controlled regex; timing test with pathological input. |
| 8 | JWT algorithm confusion | N/A | No tokens. |
| 9 | Request smuggling | N/A | No HTTP. |
| 10 | Cache poisoning | N/A | No cache/CDN. |
| 11 | Spoofed IP header | N/A | No server. |
| 12 | Database views bypass row security | N/A | Single-user local DB. |
| 13 | `Math.random` for tokens | Tested | Static scan bans `Math.random` in `src/`. Later: CSPRNG for salts/keys. |
| 14 | Timing attack | Later | Constant-time compare for any PIN/MAC check. |
| 15 | Padding oracle | Later | Encrypted backups must use authenticated encryption (AEAD), never CBC without MAC. |
| 16 | Prototype pollution | Tested | `__proto__`/`constructor`/`prototype` keys rejected; objects rebuilt from whitelist. |
| 17 | Template injection | Tested | Injection strings (`{{7*7}}`, `${...}`) stored as inert text; `eval`/`new Function` banned. |
| 18 | XXE file read | Tested (analogue) | No XML parser. Import is JSON only; non-JSON rejected. |
| 19 | WebSocket hijack | N/A | No sockets. |
| 20 | Unicode tricks (account takeover) | Tested | Control, zero-width, bidi characters and non-NFC text rejected. |

## Video: "Secure your vibe-coded site" (18 items) and the vibecodingiseasy video
| Item | Applies? | How it is handled |
|---|---|---|
| Hide API keys / keys out of code / scan Git for secrets | Tested | `tests/security-static.test.ts` scans tracked files and full git history; `.env`, key files in `.gitignore`; CI uses `fetch-depth: 0`. |
| Check env vars | Tested | `.env` not tracked, `.env.example` allowed. |
| Secure admin routes / add auth / own data only (two-account test) | N/A | No admin, no accounts, single local user. |
| Sanitize forms / XSS | Tested | Import parser whitelist; `innerHTML`, `dangerouslySetInnerHTML`, `document.write` banned. |
| Rate limiting / limit login tries | Later | Needed only for an app-lock PIN: 5 attempts then increasing delay. |
| CORS / security headers / disable debug | N/A | No web server. Release builds must have debuggable off (release checklist). |
| Update dependencies | Tested | `npm audit` in CI (0 vulnerabilities now); no wildcard/latest versions; lockfile committed. |
| Remove extras / exposed files | Tested | Static scan for unsafe APIs; secrets and key file patterns ignored. |
| Secure database | Later | Encrypted local DB (SQLCipher planned). |
| Hash passwords | N/A | No passwords. |
| Full security audit | Partly | Independent pen-test agent attacked the importer (see tracker); full audit before release. |

## Not testable here
Real-device storage inspection, network capture of a built app, manifest/permission review and keystore handling need a built app and device.
