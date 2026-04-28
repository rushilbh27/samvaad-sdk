'use strict';

class IntentHandler {
  constructor() {
    this._intentCb = null;
    this._errorCb = null;
    this._loadingCb = null;
  }

  registerIntentCallback(fn) {
    this._intentCb = fn;
  }

  registerErrorCallback(fn) {
    this._errorCb = fn;
  }

  registerLoadingCallback(fn) {
    this._loadingCb = fn;
  }

  fireIntent(intent) {
    if (typeof this._intentCb === 'function') {
      Promise.resolve().then(() => this._intentCb(intent)).catch(() => {});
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
