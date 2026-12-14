// Öffentliche Lobby – „Gegner suchen" für Schach, TicTacToe und Schiffe versenken.
//
// Ein Klick auf „Gegner suchen" trägt den Spieler in die Warteschlange ein.
// Sobald jemand anderes dasselbe tut, werden beide automatisch gepaart und
// das Spiel wird angelegt. Der Lobby-Token wird selbst zum Spiel-Token.
//
// Läuft über die SQL-Funktionen lobby_enqueue / lobby_status / lobby_cancel
// (Supabase PostgREST). Diese Datei ist ein klassisches Skript und hängt
// den Client an window.FkgLobby – nutzbar von Modulen und normalen Skripten.
//
//   const handle = FkgLobby.search("schach"|"tictactoe"|"schiffe", {
//     clock: 300,                  // nur Schach: Bedenkzeit in Sekunden
//     onUpdate(update) { ... },    // { phase, message?, code?, seat?, token? }
//   });
//   handle.cancel();               // Suche abbrechen

(function () {
  "use strict";

  var REST_ENDPOINT = "https://rsshyrnohmiotwohspvw.supabase.co/rest/v1/rpc/";
  var SUPABASE_KEY = "sb_publishable_olgYybAcmvNySIl_-xyknw_41MZ_XXR";
  var POLL_MS = 2000;
  var MAX_POLL_FAILURES = 5;

  function rpc(name, args) {
    return fetch(REST_ENDPOINT + name, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_KEY,
        "Authorization": "Bearer " + SUPABASE_KEY,
        "Accept": "application/json"
      },
      body: JSON.stringify(args)
    }).then(function (response) {
      return response.json().catch(function () { return null; }).then(function (data) {
        if (!response.ok) {
          throw new Error((data && data.error) || "Der Server hat nicht geantwortet.");
        }
        return data || {};
      });
    });
  }

  function search(game, options) {
    options = options || {};
    var onUpdate = typeof options.onUpdate === "function" ? options.onUpdate : function () {};
    var clock = Number(options.clock) || 300;
    var token = null;
    var stopped = false;
    var pollTimer = null;
    var failures = 0;

    function emit(update) {
      onUpdate(update);
    }

    function poll() {
      if (stopped || !token) return;
      rpc("lobby_status", { p_token: token }).then(function (result) {
        failures = 0;
        if (stopped) return;
        if (result.error) {
          stopped = true;
          emit({ phase: "error", message: result.error });
          return;
        }
        if (result.status === "matched") {
          stopped = true;
          emit({ phase: "matched", game: result.game, code: result.code, seat: result.seat, token: token });
          return;
        }
        pollTimer = setTimeout(poll, POLL_MS);
      }).catch(function () {
        if (stopped) return;
        failures++;
        if (failures >= MAX_POLL_FAILURES) {
          stopped = true;
          emit({ phase: "error", message: "Keine Verbindung – bitte starte die Suche neu." });
          return;
        }
        pollTimer = setTimeout(poll, POLL_MS);
      });
    }

    emit({ phase: "searching", message: "Suche nach einem Gegner …" });
    rpc("lobby_enqueue", { p_game: game, p_clock: clock }).then(function (result) {
      if (stopped) return;
      if (result.error) {
        stopped = true;
        emit({ phase: "error", message: result.error });
        return;
      }
      token = result.token;
      if (result.status === "matched") {
        stopped = true;
        emit({ phase: "matched", game: result.game, code: result.code, seat: result.seat, token: token });
        return;
      }
      pollTimer = setTimeout(poll, POLL_MS);
    }).catch(function (error) {
      if (stopped) return;
      stopped = true;
      var network = !error || error instanceof TypeError || error.network;
      emit({ phase: "error", message: network ? "Keine Verbindung zum Server. Bitte prüfe deine Verbindung." : (error.message || "Suche fehlgeschlagen.") });
    });

    return {
      cancel: function () {
        if (stopped) return;
        stopped = true;
        clearTimeout(pollTimer);
        if (!token) {
          emit({ phase: "cancelled" });
          return;
        }
        rpc("lobby_cancel", { p_token: token }).then(function (result) {
          // Zu spät abgebrochen? Dann gab es schon ein Spiel – trotzdem liefern.
          if (result && result.status === "matched") {
            emit({ phase: "matched", game: result.game, code: result.code, seat: result.seat, token: token });
          } else {
            emit({ phase: "cancelled" });
          }
        }).catch(function () {
          emit({ phase: "cancelled" });
        });
      }
    };
  }

  window.FkgLobby = { search: search };
})();
