'use strict';

const { createErrorObject } = require('./utils');

// Encode an AudioBuffer as a 16kHz mono WAV Blob.
// getChannelData() is read-only — never modify it in-place.
function encodeWav(audioBuffer) {
  const TARGET_RATE = 16000;
  const srcRate = audioBuffer.sampleRate;
  const ratio = srcRate / TARGET_RATE;

  // Read channels (read-only Float32Arrays)
  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;

  const numSamples = Math.ceil(audioBuffer.length / ratio);
  const dataLen = numSamples * 2; // 16-bit PCM
  const wavBuf = new ArrayBuffer(44 + dataLen);
  const view = new DataView(wavBuf);

  const ws = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); view.setUint32(4, 36 + dataLen, true);
  ws(8, 'WAVE'); ws(12, 'fmt ');
  view.setUint32(16, 16, true);   // chunk size
  view.setUint16(20, 1, true);    // PCM
  view.setUint16(22, 1, true);    // mono
  view.setUint32(24, TARGET_RATE, true);
  view.setUint32(28, TARGET_RATE * 2, true);
  view.setUint16(32, 2, true);    // block align
  view.setUint16(34, 16, true);   // bits per sample
  ws(36, 'data'); view.setUint32(40, dataLen, true);

  let off = 44;
  for (let i = 0; i < numSamples; i++) {
    const src = Math.min(Math.round(i * ratio), ch0.length - 1);
    // mix to mono without touching read-only array
    const s = Math.max(-1, Math.min(1, ch1 ? (ch0[src] + ch1[src]) / 2 : ch0[src]));
    view.setInt16(off, s < 0 ? s * 32768 : s * 32767, true);
    off += 2;
  }

  return new Blob([wavBuf], { type: 'audio/wav' });
}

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

    // Analyser for waveform level feedback
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this._audioCtx = new AC();
        this._analyser = this._audioCtx.createAnalyser();
        this._analyser.fftSize = 256;
        this._audioCtx.createMediaStreamSource(stream).connect(this._analyser);
        this._startLevelPolling(onLevelChange);
      }
    } catch (_) {}

    const mimeType = this._getSupportedMimeType();
    this._mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});
    this._mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this._chunks.push(e.data);
    };
    this._mediaRecorder.start(100);
    this._recording = true;
  }

  _getSupportedMimeType() {
    const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    for (const t of types) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(t)) return t;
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
      onLevelChange(sum / (buf.length * 255));
      this._levelRaf = requestAnimationFrame(tick);
    };
    this._levelRaf = requestAnimationFrame(tick);
  }

  async stop() {
    if (!this._recording) return new Blob([], { type: 'audio/wav' });

    // 1. Collect the raw webm blob from MediaRecorder
    const rawBlob = await new Promise((resolve) => {
      this._mediaRecorder.onstop = () => {
        const mime = this._mediaRecorder.mimeType || 'audio/webm';
        resolve(new Blob(this._chunks, { type: mime }));
      };
      this._mediaRecorder.stop();
    });

    this._cleanup();

    // Guard: if the blob is empty the recording was too short
    if (rawBlob.size < 1000) {
      throw createErrorObject('AUDIO_ERROR', 'Recording too short — please speak for at least 1 second', null);
    }

    // 2. Decode + re-encode as 16 kHz mono WAV so FFmpeg on the server has no trouble
    const arrayBuf = await rawBlob.arrayBuffer();
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    let decoded;
    try {
      decoded = await ctx.decodeAudioData(arrayBuf);
    } catch (e) {
      ctx.close();
      throw createErrorObject('AUDIO_ERROR', 'Could not decode recorded audio', e);
    }
    ctx.close();
    return encodeWav(decoded);
  }

  _cleanup() {
    this._recording = false;
    if (this._levelRaf) cancelAnimationFrame(this._levelRaf);
    if (this._stream) { this._stream.getTracks().forEach((t) => t.stop()); this._stream = null; }
    if (this._audioCtx) { this._audioCtx.close().catch(() => {}); this._audioCtx = null; this._analyser = null; }
    this._chunks = [];
  }

  isRecording() { return this._recording; }
}

module.exports = { AudioRecorder };
