const $ = id => document.getElementById(id);
const officialRepository = 'https://sctweaks.com/repo/';
const EDITIONS = {
  palerain: {
    repo: 'https://sctweaks.com/repo/',
    pkgName: 'Squiddy',
    deviceHint: 'Selected: Palera1n edition (iPhone 8, 8 Plus & iPhone X on rootless iOS 16).',
    installCopy: 'Open the added source in Sileo or Zebra, tap Squiddy → Get → open the queue and tap Confirm. Respring when prompted.',
  },
  dopamine: {
    repo: 'https://sctweaks.com/repo-dopamine/',
    pkgName: 'Squiddy (Dopamine)',
    deviceHint: 'Selected: Dopamine 2 standalone edition (iPhone XS – iPhone 14 on iOS 16.0 – 16.6.1).',
    installCopy: 'Open the added source in Sileo or Zebra, tap Squiddy (Dopamine) → Get → open the queue and tap Confirm. Respring Userspace when prompted.',
  },
};

let selectedEdition = 'palerain';
if (typeof location !== 'undefined' && typeof location.search === 'string') {
  if (location.pathname && location.pathname.startsWith('/repo-dopamine')) selectedEdition = 'dopamine';
  try {
    if (new URLSearchParams(location.search).get('jb') === 'dopamine') selectedEdition = 'dopamine';
  } catch { /* Ignore malformed query parameters. */ }
}

let repository = EDITIONS[selectedEdition].repo;
let releaseVerified = false;
let noticeTimer;

function trustedRepository(value) {
  // Pinned to our official primary release origin; server data cannot redirect install links elsewhere.
  try { return new URL(value).href === officialRepository ? officialRepository : null; }
  catch { return null; }
}

function applyEdition(key) {
  if (!EDITIONS[key]) return;
  selectedEdition = key;
  const info = EDITIONS[key];
  repository = info.repo;
  $('repo-url').value = repository;
  if (releaseVerified) {
    $('sileo-link').href = `sileo://source/${repository}`;
    $('zebra-link').href = `zbra://sources/add/${repository}`;
  }
  const palBtn = $('jb-palerain');
  const dopBtn = $('jb-dopamine');
  if (palBtn) {
    palBtn.setAttribute?.('data-active', key === 'palerain' ? 'true' : 'false');
    palBtn.setAttribute?.('aria-pressed', key === 'palerain' ? 'true' : 'false');
  }
  if (dopBtn) {
    dopBtn.setAttribute?.('data-active', key === 'dopamine' ? 'true' : 'false');
    dopBtn.setAttribute?.('aria-pressed', key === 'dopamine' ? 'true' : 'false');
  }
  const pkgEl = $('jb-pkg-name');
  if (pkgEl) pkgEl.textContent = info.pkgName;
  const hintEl = $('jb-device-hint');
  if (hintEl) hintEl.textContent = info.deviceHint;
  const copyEl = $('jb-install-copy');
  if (copyEl) copyEl.textContent = info.installCopy;
}

$('jb-palerain')?.addEventListener('click', () => applyEdition('palerain'));
$('jb-dopamine')?.addEventListener('click', () => applyEdition('dopamine'));

const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 8000);
try {
  const response = await fetch('/api/release', { credentials: 'omit', cache: 'no-store', signal: controller.signal });
  if (!response.ok) throw new Error('metadata unavailable');
  const release = await response.json();
  const releasedRepository = release.available === true && trustedRepository(release.repoURL);
  if (releasedRepository) {
    releaseVerified = true;
    applyEdition(selectedEdition);
    $('repo-actions').hidden = false;
    $('repo-unavailable').hidden = true;
  }
  const version = typeof release.latestVersion === 'string' && /^(?:0|[1-9][0-9]{0,5})(?:\.(?:0|[1-9][0-9]{0,5})){0,2}$/.test(release.latestVersion) ? release.latestVersion : null;
  $('release-status').textContent = release.available === true && version ? `Current release · Squiddy ${version}` : 'Release information is temporarily unavailable. Please refresh.';
  if ($('release-notes-panel') && release.available === true && version && typeof release.releaseNotes === 'string' && release.releaseNotes.length <= 2000 && release.releaseNotes.trim()) {
    $('release-version').textContent = `Squiddy ${version}`;
    $('release-notes').textContent = release.releaseNotes;
    $('release-notes-panel').hidden = false;
  }
} catch {
  $('release-status').textContent = 'Release information is temporarily unavailable. Please refresh.';
} finally {
  clearTimeout(timeout);
}

$('copy-repo').addEventListener('click', async () => {
  let copied = false;
  try { await navigator.clipboard.writeText(repository); copied = true; }
  catch {
    const input = $('repo-url');
    input.focus(); input.select(); input.setSelectionRange(0, input.value.length);
    try { copied = document.execCommand('copy'); } catch { /* Keep the URL selected for manual copy. */ }
  }
  $('notice').textContent = copied ? 'Repository URL copied ✓' : 'Press and hold the selected URL, then choose Copy.';
  $('notice').hidden = false;
  $('copy-repo').textContent = copied ? 'Copied ✓' : 'Select and copy';
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('notice').hidden = true; $('copy-repo').textContent = 'Copy repo URL'; }, 5000);
});
