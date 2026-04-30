'use strict';

class IntentHandler {
  constructor() {
    // Intent callbacks are an array so global (_layout) + screen-level handlers coexist.
    this._intentCbs = [];
    // Loading and error are single-slot — only the active UI component needs them.
    this._errorCb = null;
    this._loadingCb = null;
  }

  registerIntentCallback(fn) {
    this._intentCbs.push(fn);
  }

  // Remove a previously registered intent callback (used by screen useEffect cleanup).
  unregisterIntentCallback(fn) {
    this._intentCbs = this._intentCbs.filter((cb) => cb !== fn);
  }

  registerErrorCallback(fn) {
    this._errorCb = fn;
  }

  registerLoadingCallback(fn) {
    this._loadingCb = fn;
  }

  fireIntent(intent) {
    for (const cb of this._intentCbs.slice()) {
      Promise.resolve().then(() => cb(intent)).catch(() => {});
    }
  }

  fireError(error) {
    if (typeof this._errorCb === 'function') {
      Promise.resolve().then(() => this._errorCb(error)).catch(() => {});
    }
  }

  fireLoading(state) {
    if (typeof this._loadingCb === 'function') {
      Promise.resolve().then(() => this._loadingCb(state)).catch(() => {});
    }
  }
}

module.exports = { IntentHandler };
