// Web-Worker: rechnet den Bot-Zug aus, damit die Seite flüssig bleibt.
import { chooseMove } from "./engine.js";

self.onmessage = event => {
  const { id, history, level, hint } = event.data || {};
  try {
    const move = chooseMove({ history, level, hint });
    self.postMessage({ id, move });
  } catch (error) {
    self.postMessage({ id, error: String((error && error.message) || error) });
  }
};
