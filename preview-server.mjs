#!/usr/bin/env node
/**
 * Squiddy UI — Zero-Dependency Local Mock Preview Server
 *
 * Serves every customer-facing frontend page (Landing, Web Studio Dashboard,
 * Proxy Shop, Billing, Buy, Renew, Download, Transfer, Jailbreak Guide,
 * Repo / Sileo Guides, Mini Viewer, Telegram WebApp, and Desktop Shell)
 * backed by realistic in-memory mock data — zero backend or credentials required.
 *
 * Usage:
 *   npm run preview
 *   PORT=4173 node preview-server.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_DIR = path.join(__dirname, 'web');
const DESKTOP_DIR = path.join(__dirname, 'desktop-shell');
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

// Matches production strict CSP so any inline script/style violation shows up immediately in DevTools.
const WEB_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
].join('; ');

const DESKTOP_SHELL_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "frame-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
].join('; ');

/* ============================================================================
   Realistic In-Memory Mock State (Interactive in Local Preview)
   ============================================================================ */

const nowSec = () => Math.floor(Date.now() / 1000);
const DAY = 86400;

function buildInitialMockState() {
  const now = nowSec();

  const phones = [
    {
      licenseId: 'demo-phone-1',
      isPrimary: true,
      maskedKey: 'SBX-DEMO-1111-••••-3333',
      plan: 'lifetime',
      lifetime: true,
      activated: true,
      bound: true,
      selfUnbind: { available: true, remaining: 2, maxPerMonth: 2 },
      createdAt: now - DAY * 120,
      expiresAt: null,
      daysLeft: null,
      inGrace: false,
      expired: false,
      licenseActive: true,
      baseAutoRenew: false,
      stripeSubStatus: '',
      hasStripeCustomer: true,
      lifetimeUpgradeOffer: null,
      proActive: true,
      proPaidActive: true,
      proTrial: false,
      proState: 'active',
      proInGrace: false,
      proDaysRemaining: 24,
      proExpiresAt: now + DAY * 24,
      proAutoRenew: true,
      proStripeSubStatus: 'active',
      proStripeMode: 'subscription',
      online: true,
      lastSeen: now - 2,
      deviceLabel: 'iPhone X · US Studio #1',
      model: 'iPhone X',
      hwMachine: 'iPhone10,6',
      jbPlatform: 'palerain',
      iosVersion: '16.7.10',
      squiddyVersion: '4.6.0-24',
      pairingCode: 'SQ-4821-9034',
      quality: 'balanced',
      hidReady: true,
      capReady: true,
      nativeBatch: true,
      nativeWarmup: true,
      humanType: true,
      silentShield: true,
      telegramIsolationEnabled: true,
      telegramInstalled: true,
      lanURL: 'http://192.0.2.10:8787',
      activeContainer: 'c1',
      containers: [
        {
          cid: 'c1',
          name: 'US Fashion Main',
          active: true,
          spoofModel: 'iPhone14,4',
          spoofIOS: '17.5.1',
          spoofLocale: 'en-US',
          proxyId: 'px-us-1',
          proxyLabel: 'US ISP · Miami #1',
          proxyOnline: true,
          exitIP: '198.51.100.14',
          shield: 'green',
          shieldReason: 'Dedicated US ISP · Clean score 0/100',
          galleryMode: 'isolated',
          galleryAlbum: 'US Fashion Reels',
          tag: 'Main',
          handle: '@aria.editorial',
          note: 'Daily 1 Reel + Stories · 18:00 EST',
          accounts: { ig: '@aria.editorial', threads: '@aria.editorial', tt: '@ariaedits' },
        },
        {
          cid: 'c2',
          name: 'US Streetwear #2',
          active: false,
          spoofModel: 'iPhone14,7',
          spoofIOS: '16.6.1',
          spoofLocale: 'en-US',
          proxyId: 'px-us-2',
          proxyLabel: 'US ISP · New York #2',
          proxyOnline: true,
          exitIP: '198.51.100.28',
          shield: 'green',
          shieldReason: 'Dedicated US ISP · Clean score 0/100',
          galleryMode: 'isolated',
          galleryAlbum: 'Streetwear Clips',
          tag: 'Growth',
          handle: '@metro.fitcheck',
          note: 'Warm-up day 6',
          accounts: { ig: '@metro.fitcheck', x: '@metrofitcheck' },
        },
        {
          cid: 'c3',
          name: 'Florida 5G Promo',
          active: false,
          spoofModel: 'iPhone15,2',
          spoofIOS: '17.4.1',
          spoofLocale: 'en-US',
          proxyId: 'px-mob-1',
          proxyLabel: 'USA Florida 5G Mobile',
          proxyOnline: true,
          exitIP: '203.0.113.45',
          shield: 'amber',
          shieldReason: 'Shared Mobile Proxy (rotates on container switch)',
          galleryMode: 'isolated',
          galleryAlbum: '',
          tag: 'Warmup',
          handle: '@miami.vibes.daily',
          note: 'Auto-rotate on switch',
          accounts: { ig: '@miami.vibes.daily', fb: 'Miami Vibes' },
        },
        {
          cid: 'c4',
          name: 'Test Backup (No Proxy)',
          active: false,
          spoofModel: 'iPhone13,3',
          spoofIOS: '16.5.1',
          spoofLocale: 'en-US',
          proxyId: '',
          proxyLabel: '',
          proxyOnline: false,
          exitIP: '',
          shield: 'red',
          shieldReason: 'No proxy assigned — assign a Clean ISP or Mobile proxy before logging in',
          galleryMode: 'shared',
          galleryAlbum: '',
          tag: 'Draft',
          handle: '',
          note: 'Pending proxy assignment',
          accounts: {},
        },
      ],
      proxies: [
        {
          id: 'px-us-1',
          name: 'US ISP · Miami #1',
          host: '198.51.100.14',
          port: 12324,
          proto: 'socks5',
          type: 'isp',
          country: 'US',
          online: true,
          exitIP: '198.51.100.14',
          latencyMS: 42,
          assignedCount: 1,
          hasRotationURL: false,
          rotationMode: 'manual',
        },
        {
          id: 'px-us-2',
          name: 'US ISP · New York #2',
          host: '198.51.100.28',
          port: 12324,
          proto: 'socks5',
          type: 'isp',
          country: 'US',
          online: true,
          exitIP: '198.51.100.28',
          latencyMS: 51,
          assignedCount: 1,
          hasRotationURL: false,
          rotationMode: 'manual',
        },
        {
          id: 'px-mob-1',
          name: 'USA Florida 5G Mobile',
          host: '203.0.113.45',
          port: 8800,
          proto: 'http',
          type: 'mobile',
          country: 'US',
          online: true,
          exitIP: '203.0.113.45',
          latencyMS: 118,
          assignedCount: 1,
          hasRotationURL: true,
          rotationMode: 'on_switch',
          rotationIntervalMin: 30,
          effectiveRotationMode: 'on_switch',
          effectiveRotationSource: 'device',
        },
      ],
    },
    {
      licenseId: 'demo-phone-2',
      isPrimary: false,
      maskedKey: 'SBX-DEMO-4444-••••-6666',
      plan: 'monthly',
      lifetime: false,
      activated: true,
      bound: true,
      selfUnbind: { available: true, remaining: 2, maxPerMonth: 2 },
      createdAt: now - DAY * 45,
      expiresAt: now + DAY * 18,
      daysLeft: 18,
      inGrace: false,
      expired: false,
      licenseActive: true,
      baseAutoRenew: true,
      stripeSubStatus: 'active',
      hasStripeCustomer: true,
      lifetimeUpgradeOffer: { price: 199 },
      proActive: true,
      proPaidActive: true,
      proTrial: false,
      proState: 'active',
      proInGrace: false,
      proDaysRemaining: 18,
      proExpiresAt: now + DAY * 18,
      proAutoRenew: true,
      proStripeSubStatus: 'active',
      proStripeMode: 'subscription',
      online: true,
      lastSeen: now - 4,
      deviceLabel: 'iPhone 8 Plus · UK Growth #2',
      model: 'iPhone 8 Plus',
      hwMachine: 'iPhone10,5',
      jbPlatform: 'palerain',
      iosVersion: '16.7.8',
      squiddyVersion: '4.6.0-24',
      pairingCode: 'SQ-7712-3190',
      quality: 'balanced',
      hidReady: true,
      capReady: true,
      nativeBatch: true,
      nativeWarmup: true,
      humanType: true,
      silentShield: true,
      telegramIsolationEnabled: false,
      lanURL: 'http://192.0.2.11:8787',
      activeContainer: 'c1',
      containers: [
        {
          cid: 'c1',
          name: 'UK Creator #1',
          active: true,
          spoofModel: 'iPhone14,2',
          spoofIOS: '17.4.1',
          spoofLocale: 'en-GB',
          proxyId: 'px-uk-1',
          proxyLabel: 'UK ISP · London #1',
          proxyOnline: true,
          exitIP: '198.51.100.77',
          shield: 'green',
          shieldReason: 'Dedicated UK ISP · Clean score 0/100',
          galleryMode: 'isolated',
          galleryAlbum: 'UK Clips',
          tag: 'UK',
          handle: '@london.studio.hq',
          note: 'Classic 16:9 bezel showcase',
          accounts: { ig: '@london.studio.hq', x: '@londonstudiohq' },
        },
        {
          cid: 'c2',
          name: 'DE Lifestyle #2',
          active: false,
          spoofModel: 'iPhone13,4',
          spoofIOS: '16.6.1',
          spoofLocale: 'de-DE',
          proxyId: 'px-de-1',
          proxyLabel: 'DE ISP · Frankfurt #1',
          proxyOnline: true,
          exitIP: '198.51.100.89',
          shield: 'green',
          shieldReason: 'Dedicated DE ISP · Clean score 0/100',
          galleryMode: 'isolated',
          galleryAlbum: '',
          tag: 'DE',
          handle: '@berlin.daily.fit',
          note: '',
          accounts: { ig: '@berlin.daily.fit', tt: '@berlindaily' },
        },
      ],
      proxies: [
        {
          id: 'px-uk-1',
          name: 'UK ISP · London #1',
          host: '198.51.100.77',
          port: 12324,
          proto: 'socks5',
          type: 'isp',
          country: 'GB',
          online: true,
          exitIP: '198.51.100.77',
          latencyMS: 38,
          assignedCount: 1,
          hasRotationURL: false,
          rotationMode: 'manual',
        },
        {
          id: 'px-de-1',
          name: 'DE ISP · Frankfurt #1',
          host: '198.51.100.89',
          port: 12324,
          proto: 'socks5',
          type: 'isp',
          country: 'DE',
          online: true,
          exitIP: '198.51.100.89',
          latencyMS: 31,
          assignedCount: 1,
          hasRotationURL: false,
          rotationMode: 'manual',
        },
      ],
    },
    {
      licenseId: 'demo-phone-3',
      isPrimary: false,
      maskedKey: 'SBX-DEMO-7777-••••-9999',
      plan: 'monthly',
      lifetime: false,
      activated: true,
      bound: true,
      selfUnbind: { available: true, remaining: 2, maxPerMonth: 2 },
      createdAt: now - DAY * 12,
      expiresAt: now + DAY * 4,
      daysLeft: 4,
      inGrace: false,
      expired: false,
      licenseActive: true,
      baseAutoRenew: false,
      stripeSubStatus: '',
      hasStripeCustomer: false,
      lifetimeUpgradeOffer: { price: 199 },
      proActive: false,
      proPaidActive: false,
      proTrial: false,
      proState: 'none',
      proInGrace: false,
      proDaysRemaining: 0,
      proExpiresAt: null,
      proAutoRenew: false,
      proStripeSubStatus: '',
      proStripeMode: '',
      online: false,
      lastSeen: now - 3600 * 3,
      deviceLabel: 'iPhone 13 · Dopamine #3',
      model: 'iPhone 13',
      hwMachine: 'iPhone14,5',
      jbPlatform: 'dopamine',
      iosVersion: '16.5.1',
      squiddyVersion: '4.6.0-24+dopamine1',
      pairingCode: 'SQ-9920-1145',
      quality: 'balanced',
      hidReady: true,
      capReady: true,
      nativeBatch: true,
      nativeWarmup: true,
      humanType: true,
      silentShield: true,
      telegramIsolationEnabled: false,
      lanURL: '',
      activeContainer: 'c1',
      containers: [
        {
          cid: 'c1',
          name: 'Dopamine Client A',
          active: true,
          spoofModel: 'iPhone14,5',
          spoofIOS: '16.5.1',
          spoofLocale: 'en-US',
          proxyId: '',
          proxyLabel: '',
          proxyOnline: false,
          exitIP: '',
          shield: 'amber',
          shieldReason: 'Phone currently offline',
          galleryMode: 'isolated',
          galleryAlbum: '',
          tag: 'Dopamine',
          handle: '@creator.alpha',
          note: 'Offline demo state',
          accounts: { ig: '@creator.alpha' },
        },
      ],
      proxies: [],
    },
  ];

  const proxyShopOrders = [
    {
      id: 'pso-demo-1',
      productType: 'isp',
      country: 'US',
      name: 'US ISP · Miami #1',
      host: '198.51.100.14',
      port: 12324,
      proto: 'socks5',
      username: 'sq_demo_us1',
      password: 'demo-pass-01',
      isp: 'AT&T Residential ISP',
      fraudScore: 0,
      phoneId: 'demo-phone-1',
      pushedToPhone: true,
      expiresAt: now + DAY * 26,
      durationDays: 30,
      autoRenew: true,
      retailPriceCents: 695,
      renewPriceCents: 695,
      paymentProvider: 'stripe',
      status: 'active',
    },
    {
      id: 'pso-demo-2',
      productType: 'isp',
      country: 'GB',
      name: 'UK ISP · London #1',
      host: '198.51.100.77',
      port: 12324,
      proto: 'socks5',
      username: 'sq_demo_uk1',
      password: 'demo-pass-02',
      isp: 'BT Consumer ISP',
      fraudScore: 2,
      phoneId: 'demo-phone-2',
      pushedToPhone: true,
      expiresAt: now + DAY * 21,
      durationDays: 30,
      autoRenew: true,
      retailPriceCents: 695,
      renewPriceCents: 695,
      paymentProvider: 'stripe',
      status: 'active',
    },
    {
      id: 'pso-demo-3',
      productType: 'isp',
      country: 'DE',
      name: 'DE ISP · Frankfurt #1',
      host: '198.51.100.89',
      port: 12324,
      proto: 'socks5',
      username: 'sq_demo_de1',
      password: 'demo-pass-03',
      isp: 'Deutsche Telekom ISP',
      fraudScore: 0,
      phoneId: 'demo-phone-2',
      pushedToPhone: true,
      expiresAt: now + DAY * 5,
      durationDays: 30,
      autoRenew: false,
      retailPriceCents: 695,
      renewPriceCents: 695,
      paymentProvider: 'balance',
      status: 'active',
    },
    {
      id: 'pso-demo-4',
      productType: 'mobile',
      country: 'US',
      name: 'USA Florida 5G Mobile',
      host: '203.0.113.45',
      port: 8800,
      proto: 'http',
      username: 'sq_demo_fl5g',
      password: 'demo-pass-04',
      isp: 'T-Mobile US Florida 5G',
      fraudScore: 0,
      phoneId: 'demo-phone-1',
      pushedToPhone: true,
      expiresAt: now + DAY * 29,
      durationDays: 30,
      autoRenew: true,
      retailPriceCents: 14000,
      renewPriceCents: 14000,
      paymentProvider: 'stripe',
      status: 'active',
    },
  ];

  const routines = [
    {
      id: 'rt-demo-1',
      number: 1,
      name: 'Daily IG Warm-Up (US Fleet)',
      app: 'instagram',
      enabled: true,
      description: 'Scroll Reels 90s, like 3 niche posts, watch 2 stories per active container with human pacing.',
      schedule: 'Daily · 09:00 EST',
      phoneIds: ['demo-phone-1', 'demo-phone-2'],
      version: 2,
      calibrated: true,
      lastRunAt: now - 3600 * 2,
      lastRunStatus: 'ok',
      steps: [
        { id: 's1', stage: 'SETUP', title: 'Verify Green Shield & active US ISP proxy' },
        { id: 's2', stage: 'WARMUP', title: 'Open Instagram Reels and watch 6–8 clips naturally (8–14s each)' },
        { id: 's3', stage: 'ENGAGE', title: 'Like 2–3 relevant clips and browse Home feed for 45s' },
        { id: 's4', stage: 'DONE', title: 'Close app cleanly and log summary' },
      ],
    },
    {
      id: 'rt-demo-2',
      number: 2,
      name: 'Daily Reel Publisher (Content Drive)',
      app: 'instagram',
      enabled: true,
      description: 'Pick next unused clip from US Fashion Reels folder, push to isolated Photos, post Reel with caption.',
      schedule: 'Daily · 18:00 EST',
      phoneIds: ['demo-phone-1'],
      version: 1,
      calibrated: false,
      lastRunAt: now - DAY,
      lastRunStatus: 'ok',
      steps: [
        { id: 's1', stage: 'MEDIA', title: 'Push next video from Content Drive folder "US Fashion Reels"' },
        { id: 's2', stage: 'PUBLISH', title: 'Open Instagram → New Reel → Select latest clip → Apply caption' },
        { id: 's3', stage: 'AUDIT', title: 'Confirm upload finished and mark file as posted' },
      ],
    },
    {
      id: 'rt-demo-3',
      number: 3,
      name: 'X Profile & Bio Setup Check',
      app: 'x',
      enabled: false,
      description: 'Audit bio link, profile photo, and pinned post across all X containers.',
      schedule: 'Manual',
      phoneIds: ['demo-phone-1', 'demo-phone-2'],
      version: 1,
      calibrated: false,
      lastRunAt: 0,
      lastRunStatus: '',
      steps: [
        { id: 's1', stage: 'AUDIT', title: 'Open X profile tab and verify avatar, display name & bio URL' },
        { id: 's2', stage: 'REPORT', title: 'Report missing bios or unverified emails to Inbox' },
      ],
    },
  ];

  const routineRecipes = [
    {
      id: 'recipe-ig-warmup',
      name: 'Instagram Human Warm-Up',
      app: 'instagram',
      badge: 'Popular',
      summary: 'Natural Reels browsing, stories, and light engagement to build healthy account trust.',
      prompt: 'Warm up each selected Instagram container with 90s Reels browsing and 2–3 organic likes.',
    },
    {
      id: 'recipe-daily-reel',
      name: 'Daily Reel Publisher',
      app: 'instagram',
      badge: 'Content Drive',
      summary: 'Automatically push the next video from a Content Drive folder and publish as a Reel.',
      prompt: 'Take the next unused clip from Content Drive, push it to the container Photos, and publish a Reel.',
    },
    {
      id: 'recipe-tt-warmup',
      name: 'TikTok FYP Warm-Up',
      app: 'tiktok',
      badge: 'Starter',
      summary: 'Scroll For You feed with niche pauses, likes, and occasional profile visits.',
      prompt: 'Open TikTok, scroll FYP for 2 minutes with varied watch times and like 3 niche videos.',
    },
    {
      id: 'recipe-x-audit',
      name: 'X / Threads Account Audit',
      app: 'x',
      badge: 'Fleet Check',
      summary: 'Verify login health, bio links, and latest post impressions across containers.',
      prompt: 'Check each selected container on X and report login status plus last 3 post view counts.',
    },
  ];

  const routineRuns = [
    {
      id: 'run-demo-101',
      routineId: 'rt-demo-1',
      routineName: 'Daily IG Warm-Up (US Fleet)',
      status: 'completed',
      startedAt: now - 3600 * 2,
      finishedAt: now - 3600 * 2 + 114,
      containersDone: 2,
      containersTotal: 2,
      summary: 'Completed 2/2 containers cleanly · 0 errors · Avg 57s/container',
    },
    {
      id: 'run-demo-100',
      routineId: 'rt-demo-2',
      routineName: 'Daily Reel Publisher (Content Drive)',
      status: 'completed',
      startedAt: now - DAY,
      finishedAt: now - DAY + 78,
      containersDone: 1,
      containersTotal: 1,
      summary: 'Published "editorial_look_04.mp4" to @aria.editorial',
    },
  ];

  const routineInbox = [
    {
      id: 'inb-demo-1',
      routineId: 'rt-demo-2',
      routineName: 'Daily Reel Publisher',
      phoneLabel: 'iPhone X · US Studio #1',
      containerName: 'US Fashion Main',
      kind: 'approval',
      message: 'Caption ready for @aria.editorial — approve before posting or edit in Routines.',
      createdAt: now - 1400,
    },
  ];

  const mediaFolders = [
    { id: 'fld-1', name: 'US Fashion Reels', count: 3, createdAt: now - DAY * 14 },
    { id: 'fld-2', name: 'Streetwear Clips', count: 2, createdAt: now - DAY * 7 },
    { id: 'fld-3', name: 'Profile Avatars & Banners', count: 2, createdAt: now - DAY * 3 },
  ];

  const mediaFiles = [
    { id: 'mf-1', folderId: 'fld-1', name: 'editorial_look_01.jpg', mime: 'image/jpeg', size: 199585, url: '/media/squiddy-demo-poster.jpg', thumbUrl: '/media/squiddy-demo-poster.jpg', createdAt: now - DAY * 5, pushedCount: 2 },
    { id: 'mf-2', folderId: 'fld-1', name: 'studio_bts_02.jpg', mime: 'image/jpeg', size: 101386, url: '/media/tutorials/tut_palera1n_poster.jpg', thumbUrl: '/media/tutorials/tut_palera1n_poster.jpg', createdAt: now - DAY * 3, pushedCount: 1 },
    { id: 'mf-3', folderId: 'fld-1', name: 'app_showcase_03.png', mime: 'image/png', size: 245000, url: '/squiddy-app-screen.png', thumbUrl: '/squiddy-app-screen.png', createdAt: now - DAY * 1, pushedCount: 0 },
    { id: 'mf-4', folderId: 'fld-2', name: 'streetwear_fit_01.jpg', mime: 'image/jpeg', size: 90829, url: '/media/tutorials/tut_dopamine_poster.jpg', thumbUrl: '/media/tutorials/tut_dopamine_poster.jpg', createdAt: now - DAY * 4, pushedCount: 1 },
    { id: 'mf-5', folderId: 'fld-2', name: 'streetwear_fit_02.jpg', mime: 'image/jpeg', size: 199585, url: '/media/squiddy-demo-poster.jpg', thumbUrl: '/media/squiddy-demo-poster.jpg', createdAt: now - DAY * 2, pushedCount: 0 },
    { id: 'mf-6', folderId: 'fld-3', name: 'brand_avatar_light.png', mime: 'image/png', size: 42000, url: '/squiddy-icon-512.png', thumbUrl: '/squiddy-icon-512.png', createdAt: now - DAY * 2, pushedCount: 3 },
    { id: 'mf-7', folderId: 'fld-3', name: 'og_banner.png', mime: 'image/png', size: 120000, url: '/og-preview.png', thumbUrl: '/og-preview.png', createdAt: now - DAY * 1, pushedCount: 0 },
  ];

  const vas = [
    {
      id: 'va-demo-1',
      email: 'alex.va@agency.demo',
      name: 'Alex (Morning Shift)',
      licenseIds: ['demo-phone-1'],
      permissions: { control: true, switchContainer: true, rotateProxy: false, pushMedia: true },
      hasPassword: true,
      createdAt: now - DAY * 9,
      lastActiveAt: now - 420,
    },
    {
      id: 'va-demo-2',
      email: 'sofia.va@agency.demo',
      name: 'Sofia (UK Growth)',
      licenseIds: ['demo-phone-2'],
      permissions: { control: true, switchContainer: true, rotateProxy: true, pushMedia: true },
      hasPassword: false,
      createdAt: now - DAY * 2,
      lastActiveAt: 0,
    },
  ];

  const shareLinks = [
    {
      id: 'shr-demo-1',
      token: 'demo-share-token',
      licenseId: 'demo-phone-1',
      deviceLabel: 'iPhone X · US Studio #1',
      label: 'Client Review Session',
      allowControl: true,
      allowSwitch: false,
      expiresAt: now + 3600 * 12,
      createdAt: now - 1800,
    },
  ];

  const cloudSnapshots = [
    {
      code: 'SQ-CLOUD-8842',
      containerName: 'US Fashion Main',
      sourceDevice: 'iPhone X · US Studio #1',
      sizeBytes: 148 * 1024 * 1024,
      apps: ['Instagram', 'Threads', 'TikTok'],
      encrypted: true,
      createdAt: now - 3600 * 6,
      expiresAt: now + DAY * 6,
    },
    {
      code: 'SQ-CLOUD-5190',
      containerName: 'UK Creator #1',
      sourceDevice: 'iPhone 8 Plus · UK Growth #2',
      sizeBytes: 96 * 1024 * 1024,
      apps: ['Instagram', 'X'],
      encrypted: true,
      createdAt: now - DAY * 2,
      expiresAt: now + DAY * 5,
    },
  ];

  const mcpAudit = [
    { ts: now - 42, ok: true, tool: 'session', op: 'launch', bundleId: 'com.burbn.instagram', ms: 640, summary: 'Opened Instagram (34 visible elements)' },
    { ts: now - 35, ok: true, tool: 'act', op: 'tap', bundleId: 'com.burbn.instagram', ms: 210, summary: 'Tapped Reels tab (id=reels-tab)' },
    { ts: now - 22, ok: true, tool: 'run', op: 'batch(4)', bundleId: 'com.burbn.instagram', ms: 1840, summary: 'Scrolled 3 reels + liked clip #2' },
    { ts: now - 9, ok: true, tool: 'observe', op: 'tree', bundleId: 'com.burbn.instagram', ms: 185, summary: 'Verified home feed idle state' },
  ];

  return {
    phones,
    proxyShopOrders,
    walletBalanceCents: 4500,
    routines,
    routineRecipes,
    routineRuns,
    routineInbox,
    mediaFolders,
    mediaFiles,
    vas,
    shareLinks,
    cloudSnapshots,
    mcpAudit,
    mcpToken: 'sqmcp_demo_preview_token_not_real_0000',
    mcpEnabled: true,
    mcpScope: 'admin',
    telegramAlerts: { connected: true, username: '@agency_ops_demo', notifyOffline: true, notifyProxyFail: true, notifyRoutineAsk: true },
    ownerAccount: { configured: true, username: 'Agency Demo', email: 'owner@agency.demo', emailVerified: true },
    forcedLoggedOut: false,
  };
}

let DB = buildInitialMockState();

/* ============================================================================
   Helpers
   ============================================================================ */

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { resolve({ _raw: raw }); }
    });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function sendFile(res, filePath, { csp = WEB_CSP, transformHtml = null } = {}) {
  fs.readFile(filePath, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': mime,
      'Cache-Control': 'no-store',
    };
    if (ext === '.html' && csp) {
      headers['Content-Security-Policy'] = csp;
    }
    let body = buf;
    if (ext === '.html' && typeof transformHtml === 'function') {
      body = Buffer.from(transformHtml(buf.toString('utf8')), 'utf8');
    }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(body);
  });
}

function getRefererFlags(req) {
  const ref = String(req.headers.referer || '');
  try {
    const u = new URL(ref);
    return {
      authGate: u.searchParams.get('auth') === '1',
      planStandard: u.searchParams.get('plan') === 'standard',
      roleVa: u.searchParams.get('role') === 'va',
      modeSimple: u.searchParams.get('mode') === 'simple',
      setupGate: u.searchParams.get('setup') === '1',
    };
  } catch {
    return { authGate: false, planStandard: false, roleVa: false, modeSimple: false, setupGate: false };
  }
}

function buildAuthPayload(flags) {
  if (flags.authGate || DB.forcedLoggedOut) {
    return {
      ok: true,
      authenticated: false,
      emailConfigured: true,
      accountSetupRequired: false,
    };
  }
  let phones = DB.phones.map((p) => ({
    ...p,
    proActive: flags.planStandard ? false : p.proActive,
    proPaidActive: flags.planStandard ? false : p.proPaidActive,
    proState: flags.planStandard ? 'none' : p.proState,
    proDaysRemaining: flags.planStandard ? 0 : p.proDaysRemaining,
  }));
  if (flags.roleVa) {
    phones = phones.slice(0, 1);
  } else if (flags.modeSimple) {
    phones = [{
      ...phones[0],
      containers: phones[0].containers.slice(0, 2),
    }];
  }

  return {
    ok: true,
    authenticated: true,
    workspaceId: 'demo-workspace-1',
    role: flags.roleVa ? 'va' : 'owner',
    name: flags.roleVa ? 'Alex (Morning Shift)' : DB.ownerAccount.username,
    email: flags.roleVa ? 'alex.va@agency.demo' : DB.ownerAccount.email,
    userLabel: flags.roleVa ? 'Alex (VA)' : DB.ownerAccount.username,
    csrf: 'demo-csrf-token',
    permissions: flags.roleVa
      ? { control: true, switchContainer: true, rotateProxy: false, pushMedia: true }
      : { control: true, switchContainer: true, rotateProxy: true, pushMedia: true },
    isMaster: false,
    adminPreview: false,
    previewMode: '',
    workspaceHasPro: !flags.planStandard && phones.some((p) => p.proActive),
    proPricePerPhone: 10,
    proTiers: { single: 15, starter: 10, fleet: 8, enterprise: 6 },
    accountSetupRequired: Boolean(flags.setupGate),
    emailConfigured: true,
    hasAnyActiveLicense: true,
    hasStripeCustomer: true,
    aiAgentEnabled: true,
    aiAgentAdmin: false,
    proxyShopEnabled: true,
    proxyShopAdmin: false,
    proxyShopPublicLive: true,
    routinesEnabled: true,
    routinesAdmin: false,
    routinesPublicLive: true,
    routinesRequirePro: true,
    ownerAccount: flags.setupGate
      ? { configured: false, username: '', email: '', emailVerified: false }
      : DB.ownerAccount,
    galleryPresets: ['US Fashion Reels', 'Streetwear Clips', 'Stories Archive'],
    phones,
  };
}

function buildProxyShopSnapshot() {
  return {
    ok: true,
    closed: false,
    isAdmin: false,
    settings: {
      enabled: true,
      mobileEnabled: true,
      premiumSurchargePct: 10,
      countries: [
        { code: 'US', name: 'United States', outOfStock: false },
        { code: 'GB', name: 'United Kingdom', outOfStock: false },
        { code: 'DE', name: 'Germany', outOfStock: false },
        { code: 'NL', name: 'Netherlands', outOfStock: false },
        { code: 'FR', name: 'France', outOfStock: false },
        { code: 'ES', name: 'Spain', outOfStock: false },
      ],
    },
    priceMatrix: {
      1:  { standard: { 1: 355, 2: 355, 10: 350 }, fresh_renewal: { 1: 355, 2: 355, 10: 350 } },
      30: { standard: { 1: 715, 2: 535, 10: 525 }, fresh_renewal: { 1: 785, 2: 590, 10: 575 } },
      60: { standard: { 1: 1360, 2: 1020, 10: 1000 }, fresh_renewal: { 1: 1495, 2: 1120, 10: 1100 } },
      90: { standard: { 1: 1930, 2: 1445, 10: 1420 }, fresh_renewal: { 1: 2125, 2: 1590, 10: 1560 } },
    },
    checkout: { stripeEnabled: true, cryptoEnabled: true },
    wallet: { balanceCents: DB.walletBalanceCents },
    billing: { hasSavedCard: true, cardLast4: '4242' },
    mobileOffer: {
      enabled: true,
      unitCents: 14000,
      durationDays: 30,
      location: 'Florida, USA',
      carrier: 'T-Mobile / AT&T 4G/5G SIM',
    },
    orders: DB.proxyShopOrders,
  };
}

function buildPreviewHubHtml() {
  const card = (href, title, desc, tag = '', accent = false) => `
    <a class="hub-card" href="${href}">
      <div class="hub-card-top">
        <strong>${title}</strong>
        ${tag ? `<span class="hub-tag${accent ? ' hub-tag--accent' : ''}">${tag}</span>` : ''}
      </div>
      <span>${desc}</span>
      <code>${href}</code>
    </a>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Squiddy UI Preview Hub</title>
  <link rel="icon" href="/squiddy-icon.png" />
  <link rel="stylesheet" href="/tokens.css" />
  <link rel="stylesheet" href="/preview-hub.css" />
</head>
<body>
  <main class="hub">
    <header class="hub-head">
      <div class="hub-brand">
        <img src="/squiddy-icon.png" alt="Squiddy" />
        <div>
          <h1>Squiddy UI Preview Hub</h1>
          <p>100% Pure Frontend Copy · Interactive Local Mock Data · Strict CSP Enforced</p>
        </div>
      </div>
      <span class="hub-badge">Local Mock Server · Port ${PORT}</span>
    </header>

    <section class="hub-section">
      <h2>1. Web Studio &amp; Dashboard Views (All Modes &amp; States)</h2>
      <div class="hub-grid">
        ${card('/dashboard', 'Live Studio (Advanced · Pro)', '3 demo iPhones (Face ID + 16:9 bezel + offline), containers, shields, live screen, inspector.', 'Primary', true)}
        ${card('/dashboard?mode=simple', 'Live Studio (Simple Mode)', 'Clean beginner view: single phone, essential containers, proxy assign & app launch.', 'Simple')}
        ${card('/dashboard#proxies', 'Proxy Shop Modal', 'Clean ISP 6-country matrix, USA Florida 5G Mobile offer, My Proxies & Crypto Balance.', 'Modal', true)}
        ${card('/dashboard#billing', 'Billing & Renew Workspace', 'Fleet subscriptions, Base + Pro tiers, Lifetime upgrade, Key reveal & Auto-renew.', 'Owner')}
        ${card('/dashboard#wall', 'Multi-Wall Fleet View', 'Side-by-side iPhone wall with Sync Control bar & broadcast toolbar.', 'Advanced')}
        ${card('/dashboard#accounts', 'Accounts Directory', 'Searchable cross-phone container & social handle table with bulk drawers.', 'Advanced')}
        ${card('/dashboard#media', 'Content Drive', 'Media folders, thumbnails & push-to-iPhone gallery controls.', 'Pro')}
        ${card('/dashboard#vault', 'Cloud Vault', 'Encrypted container backup & phone-to-phone transfer portal.', 'Pro')}
        ${card('/dashboard#vas', 'VA Team Permissions', 'Virtual assistant invites, per-phone scopes & permission toggles.', 'Owner')}
        ${card('/dashboard#routines', 'Routines (Beta)', 'Starter recipes, playbook editor, run history & operator inbox.', 'BETA')}
        ${card('/dashboard#mcp', 'AI / MCP Setup & Audit', 'MCP v3 endpoint config, Claude/Grok setup cards & live tool audit.', 'AI / MCP')}
        ${card('/dashboard?auth=1', 'Dashboard Sign-In Gate', 'License key, Owner email/password & VA invite sign-in screens.', 'Auth State')}
        ${card('/dashboard?plan=standard', 'Standard Tier (Pro Upsell)', 'Frosted non-Pro paywall & upgrade callouts inside Dashboard.', 'Paywall')}
        ${card('/dashboard?role=va', 'VA Role View', 'Restricted VA workspace hiding Owner-only tabs & billing.', 'VA Role')}
        ${card('/dashboard?share=demo-share-token', 'Guest Share Link View', 'Expiring guest remote screen view without logging in.', 'Guest')}
        ${card('/dashboard?setup=1', 'Onboarding Setup Modal', 'First-time owner email & Telegram setup gate modal.', 'Modal')}
      </div>
    </section>

    <section class="hub-section">
      <h2>2. Marketing, Checkout &amp; Onboarding Funnel</h2>
      <div class="hub-grid">
        ${card('/', 'Landing Page', 'Full marketing homepage: hero, interactive demos, features, pricing & FAQ.', 'Public', true)}
        ${card('/buy', 'Buy / Checkout Configurator', 'Device count, plan selector, promo code (try DEMO20), Card & Crypto checkout.', 'Checkout')}
        ${card('/renew', 'Renew & Pro Fleet Upgrade', 'Inspect key (try SBX-DEMO-1111-2222-3333), renew Base or add Pro.', 'Billing')}
        ${card('/download', 'Download & Setup Overview', 'Desktop app downloads + iOS Sileo repository quick links.', 'Onboarding')}
        ${card('/jb', 'Jailbreak Guide', 'Interactive Palera1n & Dopamine compatibility & step-by-step guide.', 'Guide')}
        ${card('/transfer', 'Cloud Transfer Portal', 'Standalone encrypted container transfer lookup & management page.', 'Tool')}
      </div>
    </section>

    <section class="hub-section">
      <h2>3. Repo &amp; Sileo Installation Tutorials</h2>
      <div class="hub-grid">
        ${card('/repo/', 'Palera1n Repo Guide', '1-tap Sileo / Zebra installer for iPhone 8, 8 Plus & X (rootless iOS 16).', 'Repo UI')}
        ${card('/repo/first-install.html', 'Manual Sileo Setup Guide', 'Step-by-step manual repository setup & requirements page.', 'Tutorial')}
        ${card('/repo/squiddy/', 'Squiddy Sileo Product Page', 'Package showcase & depiction preview page (Palera1n).', 'Depiction')}
        ${card('/repo-dopamine/', 'Dopamine Repo Guide', '1-tap Sileo / Zebra installer for iPhone XS – 14 (Dopamine 2).', 'Repo UI')}
        ${card('/repo-dopamine/squiddy/', 'Squiddy (Dopamine) Depiction', 'Package showcase & depiction preview page (Dopamine).', 'Depiction')}
      </div>
    </section>

    <section class="hub-section">
      <h2>4. Squiddy Desktop Shell &amp; Companion Views</h2>
      <div class="hub-grid">
        ${card('/desktop-shell/', 'Squiddy Desktop App Shell', 'Electron sidebar, AI Split-Screen topbar, 1-Click Jailbreak Wizard & USB iPhones.', 'Desktop', true)}
        ${card('/desktop-shell/?auth=1', 'Desktop Sign-In Screen', 'License key & Account/VA login gate inside Squiddy Desktop.', 'Desktop')}
        ${card('/desktop-shell/?plan=standard', 'Desktop Pro Paywall', 'Standard user sidebar card & Pro upgrade showcase inside Desktop.', 'Desktop')}
        ${card('/mini', 'Live Mini Viewer', 'Compact live iPhone widget & AI action audit companion.', 'Widget')}
        ${card('/tg', 'Telegram WebApp Companion', 'Mobile-first Telegram Mini App interface.', 'Mobile')}
      </div>
    </section>

    <div class="hub-note">
      <strong>Tip for designers &amp; AI coding agents:</strong> Read <code>AI-DESIGN-GUIDE.md</code> before editing CSS or HTML.
      Every route here sends the same strict <code>Content-Security-Policy</code> header as production (no inline <code>&lt;script&gt;</code>, no inline <code>style="..."</code>, no <code>innerHTML</code>), so browser DevTools will catch CSP issues immediately.
    </div>
  </main>
</body>
</html>`;
}

/* ============================================================================
   API Router (Mock Endpoints)
   ============================================================================ */

async function handleApi(req, res, u) {
  const p = u.pathname;
  const method = req.method || 'GET';
  const flags = getRefererFlags(req);

  // Live phone screen image mock (serves crisp iPhone screenshot for Live Studio, Multi-Wall & Guest Share)
  if (p === '/api/remote-frame' || p === '/api/remote-stream' || p === '/api/share-stream') {
    const phoneId = u.searchParams.get('licenseId') || u.searchParams.get('phoneId') || 'demo-phone-1';
    const isClassic = phoneId === 'demo-phone-2';
    const imgPath = path.join(WEB_DIR, 'squiddy-app-screen.png');
    fs.readFile(imgPath, (err, buf) => {
      if (err) {
        res.writeHead(404);
        return res.end();
      }
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Cache-Control': 'no-store',
        'X-Frame-Width': isClassic ? '1242' : '1125',
        'X-Frame-Height': isClassic ? '2208' : '2436',
        'X-Squiddy-Frame-Seq': String(Date.now()),
        'Content-Length': buf.length,
      });
      res.end(buf);
    });
    return;
  }

  // Disable WS relay in local preview so dashboard cleanly falls back to HTTP frame polling with zero WS errors
  if (p === '/api/remote-relay-token') {
    return sendJson(res, 200, { ok: false, relayConfigured: false, fallback: 'http' });
  }

  if (p === '/api/client-auth') {
    if (method === 'POST') {
      const body = await readBody(req);
      if (body.action === 'logout') {
        DB.forcedLoggedOut = true;
        return sendJson(res, 200, { ok: true, authenticated: false });
      }
      DB.forcedLoggedOut = false;
      return sendJson(res, 200, buildAuthPayload({ ...flags, authGate: false }));
    }
    if (method === 'DELETE') {
      DB.forcedLoggedOut = true;
      return sendJson(res, 200, { ok: true, authenticated: false });
    }
    return sendJson(res, 200, buildAuthPayload(flags));
  }

  if (p === '/api/client-billing') {
    if (method === 'POST') {
      const body = await readBody(req);
      if (body.action === 'reveal_key') {
        return sendJson(res, 200, { ok: true, key: 'SBX-DEMO-1111-2222-3333' });
      }
      return sendJson(res, 200, {
        ok: true,
        message: 'Mock action applied in local preview.',
        state: buildAuthPayload(flags),
      });
    }
    return sendJson(res, 200, {
      ok: true,
      configured: true,
      stripeConfigured: true,
      cryptoConfigured: true,
      hasStripeCustomer: true,
      proPricePerPhone: 10,
      proTiers: { single: 15, starter: 10, fleet: 8, enterprise: 6 },
      lifetimeUpgradePrice: 199,
      plans: [
        { months: 1, days: 30, label: '1 Month', price: 29 },
        { months: 3, days: 90, label: '3 Months (Save 15%)', price: 74 },
        { months: 'lifetime', days: null, label: 'Upgrade to Lifetime (Never expires)', price: 199 },
      ],
      phones: DB.phones,
    });
  }

  if (p === '/api/proxy-shop') {
    if (method === 'POST') {
      const body = await readBody(req);
      const act = body.action || '';
      if (act === 'checkout') {
        const qty = Math.max(1, Number(body.quantity || 1));
        const isMob = body.productType === 'mobile';
        const now = nowSec();
        const created = [];
        for (let i = 0; i < qty; i++) {
          const id = `pso-demo-${Date.now()}-${i}`;
          const item = {
            id,
            productType: isMob ? 'mobile' : 'isp',
            country: String(body.location || 'US').toUpperCase(),
            name: isMob ? 'USA Florida 5G Mobile (New)' : `${body.location || 'US'} ISP #${DB.proxyShopOrders.length + 1}`,
            host: `198.51.100.${100 + DB.proxyShopOrders.length + i}`,
            port: isMob ? 8800 : 12324,
            proto: String(body.protocol || 'SOCKS5').toLowerCase(),
            username: `sq_demo_${DB.proxyShopOrders.length + 1}`,
            password: 'demo-pass-new',
            isp: isMob ? 'Florida 5G Mobile' : 'Residential Clean ISP',
            fraudScore: 0,
            phoneId: body.phoneId || 'demo-phone-1',
            pushedToPhone: true,
            expiresAt: now + DAY * Number(body.durationDays || 30),
            durationDays: Number(body.durationDays || 30),
            autoRenew: Boolean(body.autoRenew),
            retailPriceCents: Math.round(Number(body.expectedTotalCents || 695) / qty),
            renewPriceCents: Math.round(Number(body.expectedTotalCents || 695) / qty),
            paymentProvider: body.method || 'balance',
            status: isMob ? 'pending_setup' : 'active',
          };
          DB.proxyShopOrders.unshift(item);
          created.push(item);
        }
        if (body.method === 'balance') {
          DB.walletBalanceCents = Math.max(0, DB.walletBalanceCents - Number(body.expectedTotalCents || 0));
        }
        return sendJson(res, 200, {
          ok: true,
          status: 'balance_paid',
          pendingSetup: isMob,
          orderId: `ord-demo-${Date.now()}`,
          wallet: { balanceCents: DB.walletBalanceCents },
          proxies: DB.proxyShopOrders,
          orders: DB.proxyShopOrders,
        });
      }
      if (act === 'toggle_auto_renew' || act === 'set_auto_renew') {
        const target = DB.proxyShopOrders.find((o) => o.id === body.id || o.id === body.orderId);
        if (target) target.autoRenew = Boolean(body.autoRenew ?? !target.autoRenew);
        return sendJson(res, 200, { ok: true, orders: DB.proxyShopOrders });
      }
      if (act === 'check_fraud' || act === 'recheck') {
        const target = DB.proxyShopOrders.find((o) => o.id === body.id || o.id === body.orderId);
        if (target) target.fraudScore = 0;
        return sendJson(res, 200, { ok: true, score: 0, fraudScore: 0, orders: DB.proxyShopOrders });
      }
      if (act === 'push_to_phone' || act === 'send_to_phone') {
        const target = DB.proxyShopOrders.find((o) => o.id === body.id || o.id === body.orderId);
        if (target) {
          target.phoneId = body.phoneId || target.phoneId;
          target.pushedToPhone = true;
        }
        return sendJson(res, 200, { ok: true, orders: DB.proxyShopOrders });
      }
      return sendJson(res, 200, { ok: true, ...buildProxyShopSnapshot() });
    }
    return sendJson(res, 200, buildProxyShopSnapshot());
  }

  if (p === '/api/remote-cmd') {
    const body = await readBody(req);
    const phone = DB.phones.find((ph) => ph.licenseId === body.licenseId) || DB.phones[0];
    const cmd = body.cmd || body;
    if (phone && cmd?.type === 'switch_container' && cmd.cid) {
      phone.activeContainer = cmd.cid;
      phone.containers.forEach((c) => { c.active = c.cid === cmd.cid; });
    } else if (phone && cmd?.type === 'create_container') {
      const nextNum = phone.containers.length + 1;
      const cid = `c${nextNum}`;
      phone.containers.push({
        cid,
        name: cmd.name || `Container #${nextNum}`,
        active: false,
        spoofModel: 'iPhone14,4',
        spoofIOS: '17.5.1',
        spoofLocale: 'en-US',
        proxyId: '',
        proxyLabel: '',
        proxyOnline: false,
        exitIP: '',
        shield: 'red',
        shieldReason: 'No proxy assigned',
        galleryMode: 'isolated',
        galleryAlbum: '',
        tag: '',
        handle: '',
        note: '',
        accounts: {},
      });
    } else if (phone && cmd?.type === 'rename_container' && cmd.cid && cmd.name) {
      const c = phone.containers.find((x) => x.cid === cmd.cid);
      if (c) c.name = String(cmd.name).slice(0, 48);
    } else if (phone && cmd?.type === 'delete_container' && cmd.cid) {
      phone.containers = phone.containers.filter((x) => x.cid !== cmd.cid);
    }
    return sendJson(res, 200, { ok: true, queued: true, mock: true });
  }

  if (p === '/api/remote-account-meta') {
    const body = await readBody(req);
    const phone = DB.phones.find((ph) => ph.licenseId === body.licenseId);
    const cont = phone?.containers.find((c) => c.cid === body.cid);
    if (cont) {
      if (typeof body.tag === 'string') cont.tag = body.tag;
      if (typeof body.handle === 'string') cont.handle = body.handle;
      if (typeof body.note === 'string') cont.note = body.note;
    }
    return sendJson(res, 200, { ok: true });
  }

  if (p === '/api/routines') {
    if (method === 'POST') {
      const body = await readBody(req);
      if (body.action === 'save' && body.routine) {
        const rt = { ...body.routine };
        if (!rt.id) {
          rt.id = `rt-demo-${Date.now()}`;
          rt.number = DB.routines.length + 1;
          DB.routines.unshift(rt);
        } else {
          const idx = DB.routines.findIndex((r) => r.id === rt.id);
          if (idx >= 0) DB.routines[idx] = rt;
          else DB.routines.unshift(rt);
        }
        return sendJson(res, 200, { ok: true, routine: rt, routines: DB.routines });
      }
      if (body.action === 'delete' && body.id) {
        DB.routines = DB.routines.filter((r) => r.id !== body.id);
        return sendJson(res, 200, { ok: true, routines: DB.routines });
      }
      if (body.action === 'run_now' && body.id) {
        const rt = DB.routines.find((r) => r.id === body.id);
        const run = {
          id: `run-demo-${Date.now()}`,
          routineId: body.id,
          routineName: rt?.name || 'Demo Routine',
          status: 'queued',
          startedAt: nowSec(),
          finishedAt: 0,
          containersDone: 0,
          containersTotal: 2,
          summary: 'Preview mode — run queued locally',
        };
        DB.routineRuns.unshift(run);
        return sendJson(res, 200, { ok: true, run, runs: DB.routineRuns, routines: DB.routines });
      }
      return sendJson(res, 200, { ok: true, routines: DB.routines, runs: DB.routineRuns, inbox: DB.routineInbox });
    }
    return sendJson(res, 200, {
      ok: true,
      catalog: [],
      recipes: DB.routineRecipes,
      routines: DB.routines,
      runs: DB.routineRuns,
      inbox: DB.routineInbox,
      heartbeat: { agent: 'Grok / Claude MCP v3', lastSeenAt: nowSec() - 18 },
      taughtSkills: [],
      routinesSettings: { publicEnabled: true, requirePro: true },
    });
  }

  if (p === '/api/mcp-config') {
    if (method === 'POST') {
      const body = await readBody(req);
      if (typeof body.enabled === 'boolean') DB.mcpEnabled = body.enabled;
      if (body.scope) DB.mcpScope = body.scope;
    }
    return sendJson(res, 200, {
      ok: true,
      enabled: DB.mcpEnabled,
      scope: DB.mcpScope,
      endpointUrl: `http://${HOST}:${PORT}/api/mcp/v3`,
      hasToken: true,
      maskedToken: 'sqmcp_demo_••••_0000',
      sharedBrainOptIn: true,
      sharedBrainStats: { learnedFixes: 48, autoHeals: 19 },
    });
  }

  if (p === '/api/mcp-token') {
    return sendJson(res, 200, {
      ok: true,
      token: DB.mcpToken,
      maskedToken: 'sqmcp_demo_••••_0000',
      endpointUrl: `http://${HOST}:${PORT}/api/mcp/v3`,
    });
  }

  if (p === '/api/mcp-audit') {
    return sendJson(res, 200, {
      ok: true,
      entries: DB.mcpAudit,
      sharedBrainStats: { learnedFixes: 48, autoHeals: 19 },
    });
  }

  if (p === '/api/media-folders') {
    if (method === 'POST') {
      const body = await readBody(req);
      const fld = { id: `fld-${Date.now()}`, name: body.name || 'New Folder', count: 0, createdAt: nowSec() };
      DB.mediaFolders.push(fld);
      return sendJson(res, 200, { ok: true, folder: fld, folders: DB.mediaFolders });
    }
    if (method === 'DELETE') {
      const body = await readBody(req);
      DB.mediaFolders = DB.mediaFolders.filter((f) => f.id !== body.id);
      return sendJson(res, 200, { ok: true, folders: DB.mediaFolders });
    }
    return sendJson(res, 200, { ok: true, folders: DB.mediaFolders });
  }

  if (p === '/api/media-files') {
    const folderId = u.searchParams.get('folderId') || '';
    const files = folderId ? DB.mediaFiles.filter((f) => f.folderId === folderId) : DB.mediaFiles;
    return sendJson(res, 200, { ok: true, files, folders: DB.mediaFolders });
  }

  if (p === '/api/media-push') {
    return sendJson(res, 200, { ok: true, pushed: 1, message: 'Preview mode — media push simulated.' });
  }

  if (p === '/api/client-vas') {
    if (method === 'POST') {
      const body = await readBody(req);
      const va = {
        id: `va-demo-${Date.now()}`,
        email: body.email || 'new.va@agency.demo',
        name: body.name || 'New VA',
        licenseIds: Array.isArray(body.licenseIds) ? body.licenseIds : ['demo-phone-1'],
        permissions: body.permissions || { control: true, switchContainer: true, rotateProxy: false, pushMedia: true },
        hasPassword: false,
        createdAt: nowSec(),
        lastActiveAt: 0,
      };
      DB.vas.push(va);
      return sendJson(res, 200, { ok: true, va, accessCode: 'VA-DEMO-4829', vas: DB.vas });
    }
    if (method === 'DELETE') {
      const body = await readBody(req);
      DB.vas = DB.vas.filter((v) => v.id !== body.id);
      return sendJson(res, 200, { ok: true, vas: DB.vas });
    }
    return sendJson(res, 200, { ok: true, vas: DB.vas });
  }

  if (p === '/api/share-links') {
    if (method === 'POST') {
      const body = await readBody(req);
      const link = {
        id: `shr-${Date.now()}`,
        token: 'demo-share-token',
        licenseId: body.licenseId || 'demo-phone-1',
        deviceLabel: 'iPhone X · US Studio #1',
        label: body.label || 'Guest Session',
        allowControl: body.allowControl !== false,
        allowSwitch: Boolean(body.allowSwitch),
        expiresAt: nowSec() + 3600 * Number(body.hours || 6),
        createdAt: nowSec(),
      };
      DB.shareLinks.unshift(link);
      return sendJson(res, 200, { ok: true, link, url: `http://${HOST}:${PORT}/dashboard?share=${link.token}`, links: DB.shareLinks });
    }
    if (method === 'DELETE') {
      const body = await readBody(req);
      DB.shareLinks = DB.shareLinks.filter((l) => l.id !== body.id);
      return sendJson(res, 200, { ok: true, links: DB.shareLinks });
    }
    return sendJson(res, 200, { ok: true, links: DB.shareLinks });
  }

  if (p === '/api/share-session') {
    const phone = DB.phones[0];
    return sendJson(res, 200, {
      ok: true,
      token: u.searchParams.get('token') || 'demo-share-token',
      label: 'Client Review Session',
      allowControl: true,
      allowSwitch: true,
      expiresAt: nowSec() + 3600 * 12,
      phone,
    });
  }

  if (p === '/api/share-cmd') {
    return sendJson(res, 200, { ok: true, queued: true });
  }

  if (p === '/api/cloud-list') {
    return sendJson(res, 200, { ok: true, items: DB.cloudSnapshots, snapshots: DB.cloudSnapshots });
  }

  if (p === '/api/cloud-meta') {
    const code = u.searchParams.get('code') || 'SQ-CLOUD-8842';
    const item = DB.cloudSnapshots.find((s) => s.code === code) || DB.cloudSnapshots[0];
    return sendJson(res, 200, { ok: true, ...item });
  }

  if (p === '/api/cloud-delete') {
    const body = await readBody(req);
    DB.cloudSnapshots = DB.cloudSnapshots.filter((s) => s.code !== body.code);
    return sendJson(res, 200, { ok: true });
  }

  if (p === '/api/owner-account') {
    return sendJson(res, 200, { ok: true, ownerAccount: DB.ownerAccount });
  }

  if (p === '/api/telegram-alerts') {
    return sendJson(res, 200, { ok: true, ...DB.telegramAlerts });
  }

  if (p === '/api/gallery-presets') {
    return sendJson(res, 200, { ok: true, presets: ['US Fashion Reels', 'Streetwear Clips', 'Stories Archive'] });
  }

  if (p === '/api/release') {
    return sendJson(res, 200, {
      ok: true,
      available: true,
      latestVersion: '4.6.0-24',
      repoURL: 'https://sctweaks.com/repo/',
      dopamineRepoURL: 'https://sctweaks.com/repo-dopamine/',
      releaseNotes: 'Improved iPhone 8 Plus 16:9 capture framing, faster isolated container switching, and Dopamine 2 stability updates.',
    });
  }

  if (p === '/api/web-checkout-catalog') {
    return sendJson(res, 200, {
      ok: true,
      configured: true,
      stripeConfigured: true,
      cryptoConfigured: true,
      basePlans: [
        { id: '1m', months: 1, days: 30, label: '1 Month', price: 29, perMonth: 29 },
        { id: '3m', months: 3, days: 90, label: '3 Months', price: 74, perMonth: 24.67, badge: 'Save 15%' },
        { id: 'lifetime', months: 'lifetime', days: null, label: 'Lifetime', price: 199, badge: 'Most Popular' },
      ],
      proTiers: { single: 15, starter: 10, fleet: 8, enterprise: 6 },
      volumeDiscounts: [
        { min: 1, offPct: 0 },
        { min: 3, offPct: 10 },
        { min: 5, offPct: 15 },
        { min: 10, offPct: 25 },
      ],
    });
  }

  if (p === '/api/payments-config') {
    return sendJson(res, 200, {
      ok: true,
      configured: true,
      provider: 'stripe',
      stripeConfigured: true,
      cryptoConfigured: true,
      lifetimeUpgradePrice: 199,
      proPricePerPhone: 15,
      proTiers: { single: 15, starter: 10, fleet: 8, enterprise: 6 },
      plans: [
        { months: 1, days: 30, label: '1 Month (+30 days)', price: 29 },
        { months: 3, days: 90, label: '3 Months (+90 days · Save 15%)', price: 74 },
        { months: 6, days: 180, label: '6 Months (+180 days · Save 25%)', price: 130 },
        { months: 'lifetime', days: null, label: 'Upgrade to Lifetime (Never expires · Same Key)', price: 199 },
      ],
    });
  }

  if (p === '/api/payments-inspect') {
    return sendJson(res, 200, {
      ok: true,
      licenseId: 'demo-phone-1',
      maskedKey: 'SBX-DEMO-1111-••••-3333',
      status: 'active',
      lifetime: false,
      daysLeft: 18,
      expiresAt: nowSec() + DAY * 18,
      proActive: true,
      proPaidActive: true,
      proDaysRemaining: 24,
      canUpgradePro: true,
      fleetPhones: DB.phones.map((ph) => ({
        id: ph.licenseId,
        maskedKey: ph.maskedKey,
        note: ph.deviceLabel,
        lifetime: ph.lifetime,
        status: 'active',
        proActive: ph.proActive,
        proPaidActive: ph.proPaidActive,
        proDaysRemaining: ph.proDaysRemaining,
        canUpgradePro: true,
      })),
    });
  }

  if (p === '/api/promo-validate') {
    const body = await readBody(req);
    const code = String(body.code || '').trim().toUpperCase();
    if (code === 'DEMO20' || code === 'SAVE10' || code === 'SQUIDDY') {
      const pct = code === 'DEMO20' ? 20 : 10;
      return sendJson(res, 200, { ok: true, valid: true, code, discountPct: pct, label: `${pct}% OFF (Demo Promo)` });
    }
    return sendJson(res, 200, { ok: false, valid: false, error: 'Try demo promo code DEMO20 or SAVE10.' });
  }

  if (p === '/api/mcp-live-relay') {
    return sendJson(res, 200, {
      ok: true,
      phones: DB.phones.map((ph) => ({
        licenseId: ph.licenseId,
        deviceLabel: ph.deviceLabel,
        online: ph.online,
        activeContainer: ph.activeContainer,
        containers: ph.containers,
      })),
      audit: DB.mcpAudit,
    });
  }

  // Catch-all mock success for any other interactive POST/GET in UI preview
  return sendJson(res, 200, { ok: true, mock: true, message: `Mock response for ${p}` });
}

/* ============================================================================
   Static & Route Dispatcher
   ============================================================================ */

const PAGE_ROUTES = new Map([
  ['/', path.join(WEB_DIR, 'index.html')],
  ['/index.html', path.join(WEB_DIR, 'index.html')],
  ['/dashboard', path.join(WEB_DIR, 'dashboard.html')],
  ['/dashboard/', path.join(WEB_DIR, 'dashboard.html')],
  ['/buy', path.join(WEB_DIR, 'buy.html')],
  ['/buy/', path.join(WEB_DIR, 'buy.html')],
  ['/renew', path.join(WEB_DIR, 'renew.html')],
  ['/renew/', path.join(WEB_DIR, 'renew.html')],
  ['/download', path.join(WEB_DIR, 'download.html')],
  ['/download/', path.join(WEB_DIR, 'download.html')],
  ['/transfer', path.join(WEB_DIR, 'transfer.html')],
  ['/transfer/', path.join(WEB_DIR, 'transfer.html')],
  ['/jb', path.join(WEB_DIR, 'jb.html')],
  ['/jb/', path.join(WEB_DIR, 'jb.html')],
  ['/mini', path.join(WEB_DIR, 'mini.html')],
  ['/mini/', path.join(WEB_DIR, 'mini.html')],
  ['/tg', path.join(WEB_DIR, 'tg.html')],
  ['/tg/', path.join(WEB_DIR, 'tg.html')],
  ['/repo', path.join(WEB_DIR, 'repo', 'index.html')],
  ['/repo/', path.join(WEB_DIR, 'repo', 'index.html')],
  ['/repo/squiddy', path.join(WEB_DIR, 'repo', 'squiddy', 'index.html')],
  ['/repo/squiddy/', path.join(WEB_DIR, 'repo', 'squiddy', 'index.html')],
  ['/repo-dopamine', path.join(WEB_DIR, 'repo-dopamine', 'index.html')],
  ['/repo-dopamine/', path.join(WEB_DIR, 'repo-dopamine', 'index.html')],
  ['/repo-dopamine/squiddy', path.join(WEB_DIR, 'repo-dopamine', 'squiddy', 'index.html')],
  ['/repo-dopamine/squiddy/', path.join(WEB_DIR, 'repo-dopamine', 'squiddy', 'index.html')],
]);

function safeResolve(baseDir, relPath) {
  const cleaned = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const full = path.join(baseDir, cleaned);
  if (!full.startsWith(baseDir + path.sep) && full !== baseDir) return null;
  return full;
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const pathname = decodeURIComponent(u.pathname);

  if (pathname.startsWith('/api/')) {
    return handleApi(req, res, u);
  }

  if (pathname === '/preview' || pathname === '/preview/') {
    const html = buildPreviewHubHtml();
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': WEB_CSP,
      'Cache-Control': 'no-store',
      'Content-Length': Buffer.byteLength(html),
    });
    return res.end(html);
  }

  if (pathname === '/desktop-latest.json') {
    return sendJson(res, 200, {
      version: '1.7.1',
      releasedAt: '2026-12-26T10:25:00Z',
      notes: 'Mock desktop release feed for UI preview.',
      downloads: {
        'darwin-arm64': { url: '#mock-download-mac-arm64' },
        'darwin-x64': { url: '#mock-download-mac-x64' },
        'win32-x64': { url: '#mock-download-win-x64' },
        'linux-x64': { url: '#mock-download-linux-x64' },
      },
    });
  }

  // Desktop Shell routes (injects browser mock-preload.js at serve time without touching source HTML)
  if (pathname === '/desktop-shell' || pathname === '/desktop-shell/' || pathname === '/desktop-shell/index.html') {
    return sendFile(res, path.join(DESKTOP_DIR, 'index.html'), {
      csp: DESKTOP_SHELL_CSP,
      transformHtml: (html) =>
        html.replace(
          '<script src="./renderer.js"></script>',
          '<script src="/desktop-shell/mock-preload.js"></script>\n  <script src="./renderer.js"></script>'
        ),
    });
  }
  if (pathname.startsWith('/desktop-shell/')) {
    const rel = pathname.slice('/desktop-shell/'.length);
    const full = safeResolve(DESKTOP_DIR, rel);
    if (full && fs.existsSync(full) && fs.statSync(full).isFile()) {
      return sendFile(res, full, { csp: DESKTOP_SHELL_CSP });
    }
  }

  // Map /assets/* -> web/* so desktop-shell's ../../assets/squiddy-icon.png resolves cleanly
  if (pathname.startsWith('/assets/')) {
    const rel = pathname.slice('/assets/'.length);
    const full = safeResolve(WEB_DIR, rel);
    if (full && fs.existsSync(full) && fs.statSync(full).isFile()) {
      return sendFile(res, full);
    }
  }

  if (PAGE_ROUTES.has(pathname)) {
    return sendFile(res, PAGE_ROUTES.get(pathname));
  }

  // Static files inside web/
  const staticFull = safeResolve(WEB_DIR, pathname.replace(/^\/+/, ''));
  if (staticFull && fs.existsSync(staticFull) && fs.statSync(staticFull).isFile()) {
    return sendFile(res, staticFull);
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(`404 Not Found: ${pathname}\nOpen http://${HOST}:${PORT}/preview for all available UI routes.`);
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  Squiddy UI Local Mock Preview Server');
  console.log('  ──────────────────────────────────────────────────────────');
  console.log(`  Preview Hub (all routes):  http://${HOST}:${PORT}/preview`);
  console.log(`  Landing Page:              http://${HOST}:${PORT}/`);
  console.log(`  Web Studio (Advanced):     http://${HOST}:${PORT}/dashboard`);
  console.log(`  Web Studio (Simple):       http://${HOST}:${PORT}/dashboard?mode=simple`);
  console.log(`  Proxy Shop Modal:          http://${HOST}:${PORT}/dashboard#proxies`);
  console.log(`  Billing & Renew Tab:       http://${HOST}:${PORT}/dashboard#billing`);
  console.log(`  Desktop App Shell:         http://${HOST}:${PORT}/desktop-shell/`);
  console.log(`  Buy / Checkout:            http://${HOST}:${PORT}/buy`);
  console.log(`  Renew / Pro Upgrade:       http://${HOST}:${PORT}/renew`);
  console.log(`  Repo & Sileo Guide:        http://${HOST}:${PORT}/repo/`);
  console.log('  ──────────────────────────────────────────────────────────');
  console.log('  Press Ctrl+C to stop.');
  console.log('');
});
