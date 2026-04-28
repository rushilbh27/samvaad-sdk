'use strict';

// ClarificationUI is a lightweight state object.
// Actual rendering is done by VoiceButton components that subscribe to it.

class ClarificationUI {
  constructor() {
    this._visible = false;
    this._suggestions = [];
    this._onSelectCb = null;
    this._changeListeners = [];
  }

  show(suggestions, onSelect) {
    this._suggestions = Array.isArray(suggestions) ? suggestions : [];
    this._onSelectCb = onSelect;
    this._visible = true;
    this._notifyListeners();
  }

  hide() {
    this._visible = false;
    this._suggestions = [];
    this._onSelectCb = null;
    this._notifyListeners();
  }

  select(intentName) {
    if (typeof this._onSelectCb === 'function') {
      this._onSelectCb(intentName);
    }
    this.hide();
  }

  isVisible() {
    return this._visible;
  }

  getSuggestions() {
    return this._suggestions;
  }

  onChange(listener) {
    this._changeListeners.push(listener);
    return () => {
      this._changeListeners = this._changeListeners.filter((l) => l !== listener);
    };
  }

  _notifyListeners() {
    this._changeListeners.forEach((l) => {
      try { l(); } catch (_) {}
    });
  }
}

module.exports = { ClarificationUI };
