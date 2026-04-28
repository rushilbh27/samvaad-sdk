'use strict';

const { createErrorObject } = require('./utils');

class AudioRecorder {
  constructor() {
    this._mediaRecorder = null;
    this._chunks = [];
    this._stream = null;
    this._analyser = null;
    this._audioCtx = null;
    this._levelRaf = null;
    this._recording = false;
  }

  async start(onLevelChange) {
    if (this._recording) return;

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    } catch (err) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        throw createErrorObject('AUDIO_ERROR', 'Microphone permission denied', err);
      }
      throw createErrorObject('AUDIO_ERROR', 'Could not access microphone', err);
    }

    this._stream = stream;
    this._chunks = [];

    // Set up analyser for waveform levels
    if (typeof AudioContext !== 'undefined' || typeof webkitAudioContext !== 'undefined') {
      try {
        const AC = typeof AudioContext !== 'undefined' ? AudioContext : webkitAudioContext;
        this._audioCtx = new AC();
        this._analyser = this._audioCtx.createAnalyser();
        this._analyser.fftSize = 256;
        const source = this._audioCtx.createMediaStreamSource(stream);
        source.connect(this._analyser);
        this._startLevelPolling(onLevelChange);
      } catch (_) {
        // non-fatal — waveform just won't animate
      }
    }

    const mimeType = this._getSupportedMimeType();
    const options = mimeType ? { mimeType } : {};
    this._mediaRecorder = new MediaRecorder(stream, options);
    this._mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this._chunks.push(e.data);
    };

    this._mediaRecorder.start(100); // collect in 100ms chunks
    this._recording = true;
  }

  _getSupportedMimeType() {
    const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg', 'audio/mp4'];
    for (const t of types) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) {
        return t;
      }
    }
    return '';
  }

  _startLevelPolling(onLevelChange) {
    if (!this._analyser || typeof onLevelChange !== 'function') return;
    const buf = new Uint8Array(this._analyser.frequencyBinCount);
    const tick = () => {
      if (!this._recording) return;
      this._analyser.getByteFrequencyData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i];
      const level = sum / (buf.length * 255);
      onLevelChange(level);
      this._levelRaf = requestAnimationFrame(tick);
    };
    this._levelRaf = requestAnimationFrame(tick);
  }

  async stop() {
    if (!this._recording) return new Blob([], { type: 'audio/webm' });

    return new Promise((resolve) => {
      this._mediaRecorder.onstop = () => {
        const mimeType = this._mediaRecorder.mimeType || 'audio/webm';
        const blob = new Blob(this._chunks, { type: mimeType });
        this._cleanup();
        resolve(blob);
      };
      this._mediaRecorder.stop();
    });
  }

  _cleanup() {
    this._recording = false;
    if (this._levelRaf) cancelAnimationFrame(this._levelRaf);
    if (this._stream) {
      this._stream.getTracks().forEach((t) => t.stop());
      this._stream = null;
    }
    if (this._audioCtx) {
      this._audioCtx.close().catch(() => {});
      this._audioCtx = null;
      this._analyser = null;
    }
    this._chunks = [];
  }

  isRecording() {
    return this._recording;
  }
}

module.exports = { AudioRecorder };
