// Minimal zero-cache Service Worker for PrepPrint.in & NEET 360 Tracker.
// Unlocks native "Install App" prompt on Android/Desktop Chrome without caching stale builds.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Pass-through: let the network handle all requests so Cloudflare deploys are always fresh.
});