# Squiddy — Pure Frontend UI Kit & Local Preview

This repository contains the **100% frontend UI codebase** for **Squiddy** (Landing Page, Marketing & Checkout Funnel, Web/Desktop Studio Dashboard — Simple & Advanced modes, Proxy Shop, Billing & Renew, Repo/Sileo Setup Guides, Telegram Companion, and the Squiddy Desktop Shell) along with a **zero-dependency local mock server** so designers, frontend developers, and AI coding assistants can run, inspect, and redesign every single screen locally.

> **Security & Scope Notice:** This is a **UI-only export**. It contains **zero** backend logic, database code, authentication secrets, payment keys, admin consoles, `.deb` binaries, or iOS tweak code. All `/api/*` endpoints are served locally by `preview-server.mjs` using static in-memory mock data.

---

## Quick Start (1 Command)

Requires **Node.js 18+** (zero `npm install` needed — zero external dependencies):

```bash
git clone https://github.com/sctweaksofm/squiddy-ui.git
cd squiddy-ui
npm run preview
```

Then open **`http://127.0.0.1:4173/preview`** in your browser to browse every single page, dashboard view, modal, and state with 1 click.

You can change the port via `PORT=3000 npm run preview`.

---

## What's Inside

```text
squiddy-ui/
├── preview-server.mjs          # Zero-dependency local HTTP + mock API server (enforces production CSP)
├── package.json                # `npm run preview` launcher
├── AI-DESIGN-GUIDE.md          # Complete architecture, page map, design rules & DO-NOT-BREAK contracts for AI/devs
├── README.md                   # This file
│
├── web/                        # All browser surfaces (vanilla HTML / CSS / JS, zero build step)
│   ├── tokens.css              # Global design tokens (colors, spacing, radii, typography, motion)
│   ├── marketing.css           # Landing / marketing stylesheet
│   ├── style.css               # Shared checkout / renew / transfer base stylesheet
│   ├── index.html + landing.js # Marketing Landing Page
│   ├── buy.html / buy.css / buy.js           # Public Checkout Configurator
│   ├── renew.html + renew.js                 # License Renewal & Pro Fleet Upgrade
│   ├── download.html + download.js           # Download & Sileo Repo Overview
│   ├── jb.html / jb.css / jb.js              # Jailbreak Compatibility & Setup Guide
│   ├── transfer.html + transfer.js           # Standalone Cloud Container Transfer Page
│   ├── dashboard.html / dashboard.css / dashboard.js  # Full Web & Desktop Studio (Simple + Advanced)
│   ├── proxy-shop.css + proxy-shop.js        # Clean ISP & USA Florida Mobile Proxy Shop (<dialog id="proxy-shop">)
│   ├── sqv1-player.js                        # Canvas frame/stream renderer helper
│   ├── mini.html / mini.css / mini.js        # Compact Live Mini Viewer widget
│   ├── tg.html / tg.css / tg.js              # Mobile-first Telegram WebApp Companion
│   ├── flags/*.svg                           # Country flag icons for Proxy Shop
│   ├── media/*.jpg                           # Demo & tutorial video poster frames
│   ├── repo/                                 # Palera1n Sileo/Zebra repo tutorial & product depiction UI
│   │   ├── index.html
│   │   ├── first-install.html
│   │   ├── setup.css
│   │   └── squiddy/ (index.html, product.css, depiction.json)
│   └── repo-dopamine/                        # Dopamine 2 Sileo/Zebra repo tutorial & product depiction UI
│       ├── index.html
│       └── squiddy/ (index.html, depiction.json)
│
└── desktop-shell/              # Electron Desktop App Renderer UI (HTML/CSS/JS only)
    ├── index.html              # Sidebar, AI Split-Screen topbar, 1-Click Jailbreak Wizard, USB iPhones, Pro Upgrade
    ├── styles.css              # Desktop shell styles
    ├── renderer.js             # Desktop renderer UI interactions
    └── mock-preload.js         # Local browser mock for Electron's `window.squiddyDesktop` bridge (preview only)
```

---

## All Local Preview URLs

Once `npm run preview` is running on `http://127.0.0.1:4173`:

| Surface | URL | What to Inspect |
|---|---|---|
| **Preview Hub** | `/preview` | 1-click launcher to every page, tab, modal & auth/tier state |
| **Landing Page** | `/` | Hero, interactive previews, feature showcase, pricing, FAQ |
| **Web Studio (Advanced · Pro)** | `/dashboard` | 3 demo iPhones (`iPhone X`, `iPhone 8 Plus` 16:9 bezel, `iPhone 13` offline), containers, shields, live screen |
| **Web Studio (Simple Mode)** | `/dashboard?mode=simple` | Clean beginner view (also toggleable live via topbar `Simple / Advanced`) |
| **Proxy Shop Modal** | `/dashboard#proxies` | Clean ISP (6 countries, 1d/30d/60d/90d), USA Florida 5G Mobile, My Proxies & Crypto Balance |
| **Billing & Renew** | `/dashboard#billing` | Fleet licenses, Pro volume pricing, Auto-Renew controls, Reveal Key modal |
| **Multi-Wall** | `/dashboard#wall` | Multi-phone live wall + Sync Control & broadcast controls |
| **Accounts Directory** | `/dashboard#accounts` | Cross-phone container/account table + bulk create/proxy drawers |
| **Content Drive** | `/dashboard#media` | Folder sidebar, thumbnails, push-to-iPhone gallery |
| **Cloud Vault** | `/dashboard#vault` | Encrypted phone-to-phone container snapshots |
| **VA Team** | `/dashboard#vas` | VA invites, per-phone access checkboxes & permission switches |
| **Routines (Beta)** | `/dashboard#routines` | Starter recipes, playbook steps, runs history & inbox |
| **AI / MCP** | `/dashboard#mcp` | MCP v3 setup cards (Grok / Claude), token panel & live audit |
| **Dashboard Sign-In Gate** | `/dashboard?auth=1` | License key, Owner email/password, VA invite login UI |
| **Standard (Non-Pro) Paywall** | `/dashboard?plan=standard` | Frosted Pro upgrade overlay & Standard tier upsells |
| **VA Role View** | `/dashboard?role=va` | Scoped VA layout hiding Owner-only navigation |
| **Guest Share View** | `/dashboard?share=demo-share-token` | Expiring guest remote-view screen |
| **Onboarding Setup Modal** | `/dashboard?setup=1` | First-time account email & Telegram setup modal |
| **Buy / Checkout** | `/buy` | Plan & device configurator (test promo code `DEMO20`) |
| **Renew / Upgrade** | `/renew` | Key inspector (test key `SBX-DEMO-1111-2222-3333`) + Base/Pro renewal |
| **Download Page** | `/download` | Desktop downloads & Sileo repo quick-start |
| **Jailbreak Guide** | `/jb` | Interactive Palera1n vs Dopamine setup guide |
| **Cloud Transfer** | `/transfer` | Standalone encrypted container transfer portal |
| **Repo & Sileo Tutorials** | `/repo/`, `/repo/first-install.html`, `/repo/squiddy/`, `/repo-dopamine/` | 1-tap Sileo/Zebra repo installers & package depiction pages |
| **Desktop App Shell** | `/desktop-shell/` | Sidebar, AI Split-Screen topbar, 1-Click Jailbreak Wizard, USB iPhones, Pro Paywall |
| **Live Mini Viewer** | `/mini` | Compact remote widget & AI audit drawer |
| **Telegram Companion** | `/tg` | Mobile-first Telegram WebApp UI |

---

## Read Before Designing or Prompting an AI

Please read **[`AI-DESIGN-GUIDE.md`](./AI-DESIGN-GUIDE.md)** in full before making edits. It documents:

1. **Product context** (what Squiddy does and who uses each screen)
2. **Simple vs Advanced Mode architecture** (what stays minimal vs power-user)
3. **Strict Production CSP rules** (zero inline `<script>`, zero inline `style="..."`, zero `onclick="..."`, zero `innerHTML`/`outerHTML`) — enforced live by `preview-server.mjs`
4. **Critical DOM `#id`, `data-*`, and class contracts** that production JavaScript hooks into, so redesigned HTML/CSS drops straight back into production cleanly without breaking interactivity.
