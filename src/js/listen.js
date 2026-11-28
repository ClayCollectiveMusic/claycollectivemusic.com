/**
 * Clay Collective — Dedicated Song Listen & Share Page
 */

import { qrToSvg, qrToPngBlob } from './qr.js';
import spotifyIcon from '../images/icons/spotify.svg';
import appleMusicIcon from '../images/icons/apple-music.svg';
import youtubeIcon from '../images/icons/youtube.svg';
import amazonMusicIcon from '../images/icons/amazon-music.svg';

const ICONS = {
  spotify: spotifyIcon,
  'apple-music': appleMusicIcon,
  youtube: youtubeIcon,
  'amazon-music': amazonMusicIcon,
};

const songs = window.LISTEN_SONGS || [];
const siteListen = window.SITE_LISTEN || [];

const PLATFORMS = [
  { key: 'spotifyUrl', name: 'Spotify', icon: spotifyIcon },
  { key: 'appleMusicUrl', name: 'Apple Music', icon: appleMusicIcon },
  { key: 'youtubeUrl', name: 'YouTube', icon: youtubeIcon },
  { key: 'amazonMusicUrl', name: 'Amazon Music', icon: amazonMusicIcon },
];

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function findSong(query) {
  if (!query) return null;
  const q = query.trim().toLowerCase();
  return (
    songs.find((s) => s.slug.toLowerCase() === q) ||
    songs.find((s) => s.trackSlug.toLowerCase() === q) ||
    null
  );
}

// --- Copy button (Invoker Commands + fallback, Async Clipboard + legacy fallback) ---
const copyTimers = new WeakMap();
let lastAnnouncement = '';

function legacyCopy(text) {
  const previousFocus = document.activeElement;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

function reportCopy(button, ok) {
  const tip = button.nextElementSibling;
  clearTimeout(copyTimers.get(button));
  button.removeAttribute('data-copied');
  button.removeAttribute('data-failed');

  let message = ok ? 'Copied' : 'Copy failed';
  if (message === lastAnnouncement) message += '\u00A0';
  lastAnnouncement = message;

  tip.textContent = '';
  void button.offsetWidth;
  button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
  requestAnimationFrame(() => {
    tip.textContent = message;
  });

  copyTimers.set(
    button,
    setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      tip.textContent = '';
    }, 2000)
  );
}

async function copyFromTarget(button, target) {
  const text = target.matches('input, textarea') ? target.value : target.textContent.trim();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    reportCopy(button, true);
  } catch {
    if (legacyCopy(text)) {
      reportCopy(button, true);
    } else {
      reportCopy(button, false);
    }
  }
}

if ('CommandEvent' in window) {
  document.addEventListener(
    'command',
    (event) => {
      if (event.command.startsWith('--copy')) {
        copyFromTarget(event.source, event.target);
      }
    },
    true
  );
} else {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented) return;
    const button = event.target.closest('button[command^="--copy"]');
    if (!button) return;
    const target = document.getElementById(button.getAttribute('commandfor'));
    if (target) copyFromTarget(button, target);
  });
}

// --- Inline Audio Preview ---
function initAudioPreview(song) {
  const preview = document.getElementById('listen-preview');
  const playBtn = document.getElementById('listen-play-btn');
  const bar = document.getElementById('listen-progress-bar');
  const wf = document.getElementById('listen-waveform');
  const wfPlayed = document.getElementById('listen-waveform-played');
  const fill = document.getElementById('listen-progress-fill');
  const timeEl = document.getElementById('listen-time');

  if (!song.mp3Url) {
    preview.hidden = true;
    return;
  }

  if (song.waveformUrl) {
    const mask = `url('${song.waveformUrl}')`;
    wf.style.webkitMaskImage = mask;
    wf.style.maskImage = mask;
    wfPlayed.style.webkitMaskImage = mask;
    wfPlayed.style.maskImage = mask;
    fill.style.display = 'none';
  } else {
    wf.style.display = 'none';
    wfPlayed.style.display = 'none';
  }

  const audio = new Audio(song.mp3Url);
  audio.preload = 'metadata';

  const updateProgress = () => {
    const dur = audio.duration || 0;
    const cur = audio.currentTime || 0;
    const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
    bar.style.setProperty('--played', `${pct}%`);
    fill.style.width = `${pct}%`;
    bar.setAttribute('aria-valuenow', String(Math.round(pct)));
    timeEl.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
  };

  audio.addEventListener('loadedmetadata', updateProgress);
  audio.addEventListener('timeupdate', updateProgress);
  audio.addEventListener('play', () => playBtn.classList.add('playing'));
  audio.addEventListener('pause', () => playBtn.classList.remove('playing'));
  audio.addEventListener('ended', () => {
    playBtn.classList.remove('playing');
    updateProgress();
  });

  playBtn.addEventListener('click', () => {
    if (audio.paused) {
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  });

  bar.addEventListener('click', (e) => {
    if (!audio.duration) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * audio.duration;
    updateProgress();
  });

  bar.addEventListener('keydown', (e) => {
    if (!audio.duration) return;
    if (e.key === 'ArrowRight') {
      audio.currentTime = Math.min(audio.duration, audio.currentTime + 5);
    } else if (e.key === 'ArrowLeft') {
      audio.currentTime = Math.max(0, audio.currentTime - 5);
    }
  });
}

// --- Render Single Song Landing View ---
function renderSong(song) {
  document.title = `${song.name} | Listen | Clay Collective Music`;

  const songView = document.getElementById('listen-song-view');
  songView.hidden = false;

  const art = document.getElementById('listen-art');
  if (song.artUrl) {
    art.src = song.artUrl;
    art.alt = `${song.albumName} album art`;
  } else {
    art.remove();
  }

  const albumLink = document.getElementById('listen-album-link');
  const isTitleTrack = song.name.toLowerCase().startsWith(song.albumName.toLowerCase());
  if (isTitleTrack && song.albumYear) {
    albumLink.textContent = String(song.albumYear);
  } else {
    albumLink.textContent = song.albumYear
      ? `${song.albumName} · ${song.albumYear}`
      : song.albumName;
  }
  albumLink.href = `music.html#${song.albumSlug}`;

  document.getElementById('listen-title').textContent = song.name;

  initAudioPreview(song);

  // Streaming platform links
  const platformsEl = document.getElementById('listen-platforms');
  const songPlatforms = PLATFORMS.filter((p) => Boolean(song[p.key])).map((p) => ({
    name: p.name,
    url: song[p.key],
    icon: p.icon,
  }));

  const linksToRender =
    songPlatforms.length > 0
      ? songPlatforms
      : siteListen.map((l) => ({
          name: l.name,
          url: l.url,
          icon: ICONS[l.icon] || '',
        }));

  for (const item of linksToRender) {
    const a = document.createElement('a');
    a.className = 'listen-platform-btn';
    a.href = item.url;
    a.target = '_blank';
    a.rel = 'noopener';

    const img = document.createElement('img');
    img.src = item.icon;
    img.width = 22;
    img.height = 22;
    img.alt = '';

    const label = document.createElement('span');
    label.textContent = item.name;

    const arrow = document.createElement('span');
    arrow.className = 'listen-platform-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.innerHTML = '&#8599;';

    a.append(img, label, arrow);
    platformsEl.append(a);
  }

  // Secondary resources (Stem Player / Stems)
  const downloadBtn = document.getElementById('listen-download-btn');
  if (song.mp3Url) {
    downloadBtn.href = song.mp3Url;
    downloadBtn.hidden = false;
  }

  const resourcesEl = document.getElementById('listen-resources');
  const resourceLinks = [];
  if (song.hasStems) {
    resourceLinks.push({ label: 'Open in Stem Player', href: `player.html?song=${song.slug}`, external: false });
  }
  if (song.stemsLink) {
    resourceLinks.push({ label: 'Download Stems (.zip)', href: song.stemsLink, external: true });
  }
  if (resourceLinks.length > 0) {
    resourcesEl.hidden = false;
    for (const r of resourceLinks) {
      const a = document.createElement('a');
      a.className = 'btn btn-outline btn-sm';
      a.href = r.href;
      a.textContent = r.label;
      if (r.external) {
        a.target = '_blank';
        a.rel = 'noopener';
      }
      resourcesEl.append(a);
    }
  }

  // Share URL + QR Code (rendered as PNG <img> so long-press / right-click Copy Image works too)
  const shareUrlObj = new URL(window.location.href);
  shareUrlObj.searchParams.set('song', song.slug);
  shareUrlObj.hash = '';
  const shareUrl = shareUrlObj.toString();

  document.getElementById('share-url').textContent = shareUrl;

  const qrBox = document.getElementById('listen-qr');
  let qrPngBlobPromise = null;
  try {
    qrPngBlobPromise = qrToPngBlob(shareUrl);
    qrPngBlobPromise.then((blob) => {
      const img = document.createElement('img');
      img.src = URL.createObjectURL(blob);
      img.alt = `QR code to listen to ${song.name}`;
      img.width = 112;
      img.height = 112;
      qrBox.replaceChildren(img);
    }).catch(() => {
      qrBox.innerHTML = qrToSvg(shareUrl, { label: `QR code to listen to ${song.name}` });
    });
  } catch {
    qrBox.innerHTML = qrToSvg(shareUrl, { label: `QR code to listen to ${song.name}` });
  }

  const copyQrBtn = document.getElementById('listen-qr-copy');
  copyQrBtn.addEventListener('click', async () => {
    try {
      if (!qrPngBlobPromise) throw new Error('No PNG');
      const blob = await qrPngBlobPromise;
      if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        reportCopy(copyQrBtn, true);
        return;
      }
      // Fallback: download the PNG if clipboard image write is unsupported
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${song.slug}-qr.png`;
      document.body.append(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      reportCopy(copyQrBtn, true);
    } catch {
      reportCopy(copyQrBtn, false);
    }
  });

  if (window.isSecureContext && typeof navigator.share === 'function') {
    const nativeBtn = document.getElementById('listen-native-share');
    nativeBtn.hidden = false;
    nativeBtn.addEventListener('click', async () => {
      try {
        await navigator.share({
          title: `${song.name} | Clay Collective Music`,
          text: `Check out "${song.name}" by Clay Collective Music`,
          url: shareUrl,
        });
      } catch (err) {
        if (err?.name === 'AbortError') return;
        try {
          await navigator.clipboard.writeText(shareUrl);
          reportCopy(nativeBtn, true);
        } catch {
          reportCopy(nativeBtn, legacyCopy(shareUrl));
        }
      }
    });
  }
}

// --- Render Song Directory (fallback when no ?song= is given) ---
function renderDirectory() {
  const dirView = document.getElementById('listen-directory-view');
  dirView.hidden = false;

  const container = document.getElementById('listen-directory');
  const groups = new Map();
  for (const s of songs) {
    if (!groups.has(s.albumSlug)) {
      groups.set(s.albumSlug, {
        name: s.albumName,
        year: s.albumYear,
        artUrl: s.artUrl,
        tracks: [],
      });
    }
    groups.get(s.albumSlug).tracks.push(s);
  }

  for (const [, album] of groups) {
    const card = document.createElement('article');
    card.className = 'listen-dir-album';

    const header = document.createElement('div');
    header.className = 'listen-dir-album-head';
    if (album.artUrl) {
      const img = document.createElement('img');
      img.src = album.artUrl;
      img.alt = `${album.name} album art`;
      img.width = 56;
      img.height = 56;
      header.append(img);
    }
    const titleWrap = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = album.name;
    const year = document.createElement('span');
    year.className = 'album-year';
    year.textContent = album.year;
    titleWrap.append(h2, year);
    header.append(titleWrap);

    const list = document.createElement('ul');
    list.className = 'listen-dir-tracks';
    for (const track of album.tracks) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = `listen.html?song=${encodeURIComponent(track.slug)}`;
      a.textContent = track.name;
      li.append(a);
      list.append(li);
    }

    card.append(header, list);
    container.append(card);
  }
}

const params = new URLSearchParams(window.location.search);
const matched = findSong(params.get('song'));
if (matched) {
  renderSong(matched);
} else {
  renderDirectory();
}
