
const CACHE_NAME = "fkg-students-v94";

const APP_FILES = [
  "/",
  "/offline.html",
  "/Installation/",
  "/Upcoming/",
  "/Umfragen/",
  "/Umfragen/style.css",
  "/Umfragen/app.js",
  "/Stundenplan/",
  "/Stundenplan/style.css",
  "/Stundenplan/app.js",
  "/Stundenplan/qr.js",
  "/Stundenplan/export.js",
  "/Quiz/",
  "/Quiz/style.css",
  "/Quiz/app.js",
  "/Lernen/Vokabeln/",
  "/Lernen/Vokabeln/style.css",
  "/Lernen/Vokabeln/app.js",
  "/Schulleben/Ferien/",
  "/Schulleben/Ferien/ferien.json",
  "/manifest.webmanifest",
  "/Spiele/",
  "/Spiele/StadtTycoon/",
  "/Spiele/StadtTycoon/style.css",
  "/Spiele/StadtTycoon/app.js",
  "/Spiele/TicTacToe/",
  "/Spiele/TicTacToe/style.css",
  "/Spiele/TicTacToe/app.js",
  "/Spiele/Minesweeper/",
  "/Spiele/Minesweeper/style.css",
  "/Spiele/Minesweeper/app.js",
  "/Spiele/Snake/",
  "/Spiele/Snake/style.css",
  "/Spiele/Snake/app.js",
  "/Spiele/VierGewinnt/",
  "/Spiele/VierGewinnt/style.css",
  "/Spiele/VierGewinnt/app.js",
  "/Spiele/Wordle/",
  "/Spiele/Wordle/style.css",
  "/Spiele/Wordle/app.js",
  "/Spiele/Sudoku/",
  "/Spiele/Sudoku/style.css",
  "/Spiele/Sudoku/app.js",
  "/Spiele/Sudoku/engine.js",
  "/Spiele/BlockBlast/",
  "/Spiele/BlockBlast/style.css",
  "/Spiele/BlockBlast/app.js",
  "/Spiele/BlockBlast/engine.js",
  "/Spiele/Schach/",
  "/Spiele/Schach/style.css",
  "/Spiele/Schach/app.js",
  "/Spiele/Schach/analysis.js",
  "/Spiele/Schach/review.js",
  "/Spiele/Schach/online.js",
  "/Spiele/Schach/engine.js",
  "/Spiele/Schach/worker.js",
  "/Spiele/Schach/pieces.js",
  "/Spiele/Schach/design.js",
  "/Spiele/Schach/vendor/chess.js",
  "/Spiele/SchiffeVersenken/",
  "/Spiele/SchiffeVersenken/style.css",
  "/Spiele/SchiffeVersenken/app.js",
  "/Spiele/SchiffeVersenken/rules.js",
  "/Spiele/SchiffeVersenken/engine.js",
  "/Spiele/SchiffeVersenken/analysis.js",
  "/Spiele/SchiffeVersenken/online.js",
  "/assets/navigation.js",
  "/assets/schulzeit.js",
  "/assets/lobby.js",
  "/assets/theme.js",
  "/assets/polish.css",
  "/assets/apple-touch-icon.png",
  "/assets/icon-192.png",
  "/assets/icon-512.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_FILES.map(path => new Request(path, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin
  ) {
    return;
  }

  // Immer zuerst aus dem Netz laden (cache: "no-cache" umgeht den HTTP-Cache),
  // damit neue Versionen SOFORT ankommen. Offline dient der eigene Cache als Fallback.
  event.respondWith(
    fetch(request, { cache: "no-cache" })
      .then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache =>
            cache.put(request, copy)
          );
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === "navigate") {
          return (await caches.match("/offline.html")) || Response.error();
        }
        return Response.error();
      })
  );
});
