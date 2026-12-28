# Squiddy — AI & Frontend Developer Design Guide

> **Read this entire file first** if you are a UI/UX designer, frontend engineer, or AI coding agent (Claude Code, Cursor, Codex, etc.) working on redesigning Squiddy's frontend.

---

## 1. What Is Squiddy? (Product Context)

**Squiddy** (by **SC Tweaks**, `sctweaks.com`) is a professional multi-account iOS isolation & fleet-management platform built for social media agencies, creators, growth teams, and virtual assistants (VAs) running multiple real iPhones (Instagram, Threads, TikTok, X, Facebook, Reddit, Telegram, and an Isolated Browser).

Users interact with Squiddy across **five connected UI surfaces**:
1. **Marketing & Conversion Funnel** (`/`, `/buy`, `/renew`, `/download`, `/jb`, `/transfer`) — explains what Squiddy does, guides jailbreak compatibility (Palera1n for iPhone 8/X & Dopamine 2 for iPhone XS–14), and handles Base + Pro license checkout & renewal.
2. **Repo & Sileo Installation Tutorials** (`/repo/`, `/repo/first-install.html`, `/repo/squiddy/`, `/repo-dopamine/`, `/repo-dopamine/squiddy/`) — opened directly on a jailbroken iPhone in Safari or inside Sileo/Zebra package managers to add the repo and install the iOS package.
3. **Web Studio Dashboard** (`/dashboard`) — the core daily workspace where Owners and VAs control live iPhone screens, switch isolated containers, assign proxies, push media from Content Drive, transfer containers via Cloud Vault, invite VAs, manage Routines & AI/MCP, buy proxies in the Proxy Shop, and manage Billing & Renew.
4. **Squiddy Desktop Shell** (`/desktop-shell/`) — a cross-platform Electron wrapper (macOS, Windows, Linux) that provides a persistent left navigation rail, an **AI Split-Screen** right pane (hosting the user's own Grok or Claude web account at `$0` API cost next to Live Studio), a **1-Click Jailbreak Wizard**, **USB iPhones** (0ms Direct USB control), and embeds the Web Studio inside its main pane.
5. **Companion / Mobile Surfaces** (`/mini`, `/tg`, `/dashboard?share=...`) — compact live phone widget, Telegram Mini App, and expiring Guest Share links.

---

## 2. Architecture & Tech Stack (Zero-Build Vanilla Stack)

- **No React, no Vite, no Webpack, no Tailwind build step.** Every page is clean, self-contained **HTML + CSS + vanilla ES/IIFE JS**.
- **Shared Design Tokens (`web/tokens.css`)**: Single source of truth for palette, spacing (`4px` grid), radii, control heights, typography (system font stack — zero external web font loads), shadows, and motion curves.
- **No external CDNs or third-party scripts/fonts.** Everything loads strictly from `'self'` for instant load speed, privacy, and strict Content-Security-Policy compliance.

---

## 3. NON-NEGOTIABLE PRODUCTION CONTRACTS (DO NOT BREAK)

Any UI redesign **must** preserve these rules so your updated HTML/CSS/JS can be merged cleanly back into production with zero regressions:

### Contract A — Strict Content Security Policy (CSP)
Production serves a strict CSP header (enforced locally by `preview-server.mjs`):
```text
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; object-src 'none';
```
**NEVER add:**
- Inline `<script>...</script>` blocks in HTML
- Inline `style="..."` attributes in HTML (put all styling in `.css` files!)
- Inline HTML event handlers (`onclick="..."`, `onchange="..."`, `onsubmit="..."`, etc.)
- `element.innerHTML = ...`, `element.outerHTML = ...`, `insertAdjacentHTML(...)`, or `document.write(...)` in JS (always build DOM safely via `document.createElement`, `textContent`, `replaceChildren`, `appendChild`, etc.)
- External Google Fonts `<link>`, CDN scripts, or external CSS URLs.

*(Exception: `desktop-shell/index.html` allows `style-src 'self' 'unsafe-inline'` in Electron, but still prefer clean classes in `desktop-shell/styles.css`.)*

### Contract B — Preserve JS-Bound `#id`, `data-*`, and State Classes
`dashboard.js`, `proxy-shop.js`, `buy.js`, `renew.js`, `download.js`, `jb.js`, `transfer.js`, `mini.js`, `tg.js`, and `desktop-shell/renderer.js` bind heavily to specific DOM `#id`s, `data-*` attributes, and state toggle classes (`hidden`, `.is-active`, `.is-selected`, `.is-online`, `.mode-simple`, `.is-desktop-app`, `.is-classic-16x9`, `.adv-only`, `.simple-only`).

- **You CAN freely redesign:** typography, layout grid, spacing, surfaces, cards, color system (`tokens.css`), borders, shadows, button treatments, visual hierarchy, animations, responsive polish, copy clarity, and iconography (inline SVGs with no inline event handlers are 100% CSP-safe).
- **You MUST keep intact:** every existing element `id="..."`, `name="..."`, `data-*` attribute, `<form>` / `<input>` / `<select>` / `<button>` / `<dialog>` hook referenced by the corresponding `.js` file — OR update the matching `.js` selector cleanly and verify zero console errors in `npm run preview`.

### Contract C — Simple Mode vs Advanced Mode (`body.mode-simple`)
The Dashboard has two deliberate complexity tiers toggled in the topbar (`#ui-mode-switch`):
- **Simple Mode (`body.mode-simple`)**: Designed for beginners & fast daily operation.
  - Shows `.simple-only` controls (compact device dropdown inside stage header, `+ New container` button, `⋯` hardware overflow menu, streamlined MCP wizard).
  - Hides `.adv-only` power controls (Command Palette `⌘K`, Multi-Wall / Fleet filters, Bulk toolbars, Advanced MCP tabs, Team tab, Focus button).
  - **Essential features that MUST stay visible & effortless in BOTH Simple and Advanced modes:** Live Phone Screen, Container list + Switch + Create + `⋯` actions, Proxy assignment & Proxy Shop, Social App quick-launch buttons, and basic Media push.
- **Advanced Mode (default for multi-phone agencies)**: Exposes the full fleet layout, left device sidebar, Bulk actions, Multi-Wall + Sync Control, Accounts Directory, Content Drive folder tree, VA Team permissions, Routines guardrails, and MCP v3 Activity/Audit tabs.

### Contract D — `$0 API` AI Policy (Do Not Invent Paid AI Credit Top-Ups)
Squiddy's AI automation runs via **the user's own Grok or Claude account** (through MCP v3 + Squiddy Desktop's side-by-side **AI Split View**). Do **not** design or promote paid AI token/credit reselling or OpenRouter billing UI on the landing page or inside the dashboard.

### Contract E — Dynamic iPhone Aspect Ratios (Face ID vs 16:9 Classic Bezel)
In Live Studio, Multi-Wall, and Guest Share, `dashboard.js` dynamically toggles `.is-classic-16x9` on the phone screen frame whenever a classic 16:9 iPhone (such as iPhone 8 / iPhone 8 Plus) is streaming — removing the Face ID notch/Dynamic Island pill and framing the full 16:9 screen edge-to-edge without cropping the bottom iOS Dock. Keep `.is-classic-16x9` working in your redesigned phone bezel CSS!

### Contract F — Electron Embedded Mode (`body.is-desktop-app`)
When `/dashboard` is loaded inside Squiddy Desktop, `body.is-desktop-app` is applied (hiding redundant web chrome where the Desktop left sidebar takes over). Preserve responsive behavior across:
- Wide desktop (`> 1080px`) + Desktop Split-Screen narrow width (`600px–960px` when Grok/Claude split pane is open at 40–50%!)
- Tablet (`<= 1080px`)
- Mobile (`<= 640px`)

---

## 4. Complete Screen-by-Screen & File Map

### A. Global Design Tokens
| File | Role |
|---|---|
| `web/tokens.css` | Master CSS variables (`--sq-bg`, `--sq-surface-1..3`, `--sq-line`, `--sq-text`, `--sq-accent: #d4ff33`, `--sq-ok`, `--sq-warn`, `--sq-danger`, spacing, radii, shadows, motion). Editing this updates visual consistency across surfaces. |

### B. Marketing, Checkout & Setup Funnel (`web/`)
| Route | Files | Purpose & Key Elements |
|---|---|---|
| `/` | `index.html`, `marketing.css`, `tokens.css`, `landing.js` | Main public landing page: hero, live demo visual, container isolation story, proxy & fleet features, pricing tiers (Base Standard + Squiddy Pro volume tiers), Desktop app download section, FAQ. |
| `/buy` | `buy.html`, `buy.css`, `tokens.css`, `buy.js` | Interactive checkout configurator: pick plan (`1 Month`, `3 Months`, `Lifetime`), phone count (with volume discounts), optional Pro add-on, promo code input (test `DEMO20` locally), Card / Apple Pay & Crypto checkout buttons. |
| `/renew` | `renew.html`, `style.css`, `tokens.css`, `renew.js` | Existing customer portal: inspect license key (test `SBX-DEMO-1111-2222-3333`), switch between Base renewal (`#tab-base`) & Squiddy Pro Fleet upgrade (`#tab-pro`), add multiple fleet keys, open billing portal. |
| `/download` | `download.html`, `marketing.css`, `download.js` | Desktop app downloads (Mac Apple Silicon, Mac Intel, Windows, Linux) + iOS Sileo repo quick-install links. |
| `/jb` | `jb.html`, `jb.css`, `jb.js` | Jailbreak compatibility & setup guide (Palera1n rootless for iPhone 8/8 Plus/X vs Dopamine 2 for iPhone XS–14, video tutorial poster cards, Sileo 1-tap links). |
| `/transfer` | `transfer.html`, `style.css`, `transfer.js` | Standalone Cloud Container Transfer page: look up encrypted transfer code (`SQ-CLOUD-8842`), view container snapshot metadata, delete snapshots. |

### C. Repo & Sileo Setup Tutorials (`web/repo/` & `web/repo-dopamine/`)
| Route | Files | Purpose |
|---|---|---|
| `/repo/` | `repo/index.html`, `repo/setup.css`, `download.js` | Primary iPhone-first Sileo/Zebra 1-tap installer with Palera1n / Dopamine switcher (`#jb-palerain`, `#jb-dopamine`), `#sileo-link`, `#zebra-link`, `#repo-url` copy box, 4-step setup cards. |
| `/repo/first-install.html` | `repo/first-install.html`, `repo/setup.css`, `download.js` | Detailed manual Sileo/Zebra source setup & requirements walkthrough. |
| `/repo/squiddy/` | `repo/squiddy/index.html`, `repo/squiddy/product.css`, `repo/squiddy/depiction.json` | Package showcase & Sileo native depiction JSON for Palera1n edition. |
| `/repo-dopamine/` | `repo-dopamine/index.html`, `repo/setup.css`, `download.js` | Dopamine-default variant (`body[data-default-jb="dopamine"]`) of the 1-tap installer. |
| `/repo-dopamine/squiddy/` | `repo-dopamine/squiddy/index.html`, `repo/squiddy/product.css`, `depiction.json` | Package showcase & Sileo depiction JSON for Dopamine edition. |

### D. Web Studio Dashboard (`web/dashboard.html`, `dashboard.css`, `dashboard.js`)
The single-page Studio app is organized into top-level states and workspaces:

1. **Auth Gate (`#auth-view`)** — Preview at `/dashboard?auth=1`
   - License Key sign-in, Owner email/password login, VA invite code login, and password reset flow.
2. **Main App Shell (`#app-view`)**
   - **Top Bar**: Brand, workspace nav (`#nav-studio-btn`, `#nav-accounts-btn`, `#nav-routines-btn`, `#nav-mcp-btn`, Buy Proxies button `#proxy-open-shop-btn`), Command Palette (`#cmdk-open-btn`, `.adv-only`), Simple/Advanced switch (`#ui-mode-switch`), AI Split trigger, What's New (`#whats-new-modal`), Account menu (`#nav-account-btn`).
   - **Left Device Sidebar (`#device-sidebar`)**: List of linked iPhones with online dot, active container subtitle, `+ Pair` button (`#open-add-phone-btn`).
   - **Workspace 1 — Live Studio (`#phone-workspace`)**:
     - *Left column (Phone Stage)*: Device title/picker, live quality/fps/latency badges, interactive iPhone screen canvas/frame (supports Face ID & `.is-classic-16x9` bezel), Share / Pop-out / Focus controls, hardware dock (`Back`, `Home`, `Apps`, `Lock`, `Shot`, `Paste text`, `Open URL`, `Wake`, `Vol-`, `Vol+`, quick app launch row: IG, Threads, TikTok, X, FB, Reddit, TG, Isolated Browser).
     - *Right column (Inspector `#studio-inspector-tabs`)*:
       - `#panel-containers`: Container cards (name, `#cid`, Active pill, Isolation Shield pill `Green` / `Amber` / `Red`, spoofed iPhone model & iOS, `@handle` pills, quick app icons, proxy badge, `Switch` CTA, `⋯` floating action menu), search/filter bar, Grid/List switch, `+ New` menu, bulk action bar.
       - `#panel-gallery`: Content Drive folders, upload dropzone, thumbnail grid, push-to-iPhone gallery controls.
       - `#panel-proxies`: Assigned proxies on the phone, latency, exit IP, rotation mode, bulk assign toolbar.
       - `#panel-ai`: Legacy/inline assistant & quick actions drawer.
   - **Workspace 2 — Fleet (`#fleet-workspace`)** — Preview at `/dashboard#wall` & `/dashboard#accounts`:
     - *Multi-Wall (`#fleet-pane-wall`)*: Side-by-side live iPhone grid (`Auto / 2x / 3x / 4x`), `#wall-sync-bar` (Master → Followers Sync Control with jitter selector + Broadcast controls).
     - *Accounts Directory (`#fleet-pane-directory`)*: Cross-phone searchable table of all containers, handles, proxies, shields, with bulk create (`#acct-bulk-create-drawer`) & bulk proxy (`#acct-bulk-proxy-drawer`) modals.
   - **Workspace 3 — Routines (`#routines-workspace`)** — Preview at `/dashboard#routines`:
     - Starter recipes gallery, saved playbooks list, step-by-step editor, Grok/Claude 1-line start command card, Run History, and Operator Inbox.
   - **Workspace 4 — AI / MCP (`#mcp-workspace`)** — Preview at `/dashboard#mcp`:
     - Simple Mode setup wizard (`#mcp-simple-wizard`) vs Advanced setup (`#mcp-adv-shell`), MCP v3 endpoint + token generator, Claude/Grok setup guides, and Live Tool Audit Log (`#mcp-pane-activity`).
   - **Workspace 5 — Account, Billing & Team (`#account-workspace`)** — Preview at `/dashboard#billing` & `/dashboard#vas`:
     - Left nav (`#settings-nav`): Overview, Security / Owner Account, Telegram Alerts, Billing & Renew (fleet licenses table, Base & Pro status, Lifetime upgrade, Reveal Key `#reveal-key-modal`, Self-Unbind `#unbind-device-modal`, Billing Checkout `#billing-checkout-modal`), VA Team (`#acct-pane-team` — invite VAs, per-phone checkboxes, permissions), Preferences.
3. **Proxy Shop Dialog (`<dialog id="proxy-shop">`, `proxy-shop.css`, `proxy-shop.js`)** — Preview at `/dashboard#proxies`
   - 3 tabs:
     - **Clean ISP** (`#ps-tab-buy`): 6 countries with SVG flags (`US`, `UK`, `DE`, `NL`, `FR`, `ES`), duration selector (`1 day Trial`, `30 days Popular`, `60 days`, `90 days`), quantity presets (`1, 2, 5, 10, 25`) + custom input, protocol (`SOCKS5` / `HTTP`), Fresh IP toggle, target iPhone sync dropdown, Auto-renew toggle, Card / Apple Pay / Crypto / Crypto Balance checkout bar (`#ps-bar`).
     - **USA Mobile** (`#ps-tab-mobile`): Florida 4G/5G SIM card offer (unlimited accounts, 24h provisioning).
     - **My Proxies** (`#ps-tab-mine`): Crypto Balance top-up drawer (`#ps-cbal-bar`), search box, active proxy cards with live fraud score pill, credentials copy, push-to-phone, auto-renew switch, replace/renew actions.
4. **Guest Share View (`#share-guest-view`)** — Preview at `/dashboard?share=demo-share-token`
   - Standalone stripped-down remote iPhone screen for temporary guest access with expiry pill & optional container switcher.
5. **Key Modals in `dashboard.html`** (keep all IDs intact!):
   - `#share-modal`, `#proxy-assign-modal`, `#cloud-transfer-modal`, `#cmdk-modal`, `#help-guide-modal`, `#account-setup-gate-modal`, `#billing-checkout-modal`, `#reveal-key-modal`, `#desktop-app-modal`, `#unbind-device-modal`, `#pair-phone-modal`, `#rename-container-modal`, `#advanced-guard-modal`, `#teach-modal`, `#whats-new-modal`, `#pwa-ios-modal`.

### E. Squiddy Desktop Shell (`desktop-shell/`) — Preview at `/desktop-shell/`
| File | Purpose |
|---|---|
| `desktop-shell/index.html` | Full Electron shell: Auth Gate (`#auth-gate`), Left Navigation Sidebar (Studio & Fleet links + Desktop Tools links + Standard Pro upsell card `#sidebar-pro-card` + Account box), Topbar (USB status pill, webview controls, **AI Split View** toggle + Grok/Claude segmented switcher + 40%/50% width button, USB Turbo pill), Update Banner (`#update-banner`, exact `44px` height!), 1-Click Jailbreak Wizard (`#page-jailbreak` with animated DFU phone diagram, Windows Boot USB creator, Dopamine + TrollStore sideloader, QR Sileo installer), Connected USB iPhones (`#page-devices`), Pro Upgrade Paywall (`#page-upgrade`), and USB Token modal (`#token-modal`). |
| `desktop-shell/styles.css` | Desktop shell styling (note: `#update-banner` height `44px` and sidebar width align with Electron `WebContentsView` bounds in production — document any sidebar/topbar dimension changes clearly in your PR!). |
| `desktop-shell/renderer.js` | UI controller talking to `window.squiddyDesktop`. |
| `desktop-shell/mock-preload.js` | **Preview-only mock** — do not ship to Electron production; lets you test every desktop tab, AI Split toggle, auth gate, and USB list in a normal browser. |

### F. Companion Views (`web/`)
- `/mini` (`mini.html`, `mini.css`, `mini.js`): Compact live phone remote & AI action audit companion.
- `/tg` (`tg.html`, `tg.css`, `tg.js`): Mobile-first Telegram WebApp view.

---

## 5. Redesign Goals & Quality Bar

When elevating the design across Landing, Dashboard (Simple & Advanced), Proxy Shop, Billing, Repo Tutorials, and Desktop Shell:
1. **Unify visual language** across all surfaces via `web/tokens.css` (currently older pages like `renew.html`, `transfer.html`, `repo/setup.css`, and `desktop-shell/styles.css` drift visually from the crisp graphite + lime Studio aesthetic).
2. **Keep high information density scannable**: Agencies manage 5–50 iPhones and dozens of containers. Isolation Shields (`Green / Amber / Red`), online/offline dots, active containers, and proxy health must remain readable at a glance.
3. **Make Simple Mode feel effortless** — spacious, approachable, zero clutter — while keeping **Advanced Mode** fast and power-user friendly.
4. **Design for narrow Split-Screen widths too** — many Pro users run Squiddy Studio at `55%–60%` window width next to Grok or Claude inside Squiddy Desktop.
5. **Respect accessibility & motion**: Maintain WCAG AA contrast on dark surfaces, visible `:focus-visible` rings, keyboard navigation (`⌘K`, `Esc` to close modals), and `prefers-reduced-motion`.

---

## 6. Verification Checklist Before Handing Back Changes

Before submitting your redesign PR or zip:
1. Run `npm run preview` and open `/preview`.
2. Visit **every** surface: `/`, `/dashboard` (both `Simple` and `Advanced`), `/dashboard#proxies`, `/dashboard#billing`, `/dashboard#wall`, `/dashboard#accounts`, `/dashboard#media`, `/dashboard#routines`, `/dashboard#mcp`, `/dashboard?auth=1`, `/dashboard?plan=standard`, `/dashboard?share=demo-share-token`, `/buy`, `/renew`, `/jb`, `/repo/`, `/repo/first-install.html`, `/repo/squiddy/`, `/desktop-shell/`, `/mini`, `/tg`.
3. Open Browser DevTools Console on each page and confirm:
   - **0 Content-Security-Policy (CSP) errors**
   - **0 JavaScript runtime errors**
   - **0 missing assets (404s)**
4. Test responsive widths: `1440px` desktop, `820px` AI Split-Screen width, and `390px` mobile.
5. Verify **zero** `innerHTML`, `outerHTML`, inline `<script>`, inline `style="..."`, or `onclick="..."` were added to `web/`.
6. Note any sidebar/topbar height or width changes in `desktop-shell/styles.css` in your PR summary (so Electron `WebContentsView` bounds can be updated to match).
