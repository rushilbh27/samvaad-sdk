'use strict';

const { createErrorObject, isNetworkError, sleep } = require('./utils');

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;

  try {
    const fetchOptions = controller
      ? { ...options, signal: controller.signal }
      : options;
    return await fetch(url, fetchOptions);
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw createErrorObject('TIMEOUT', `Request timed out after ${timeoutMs}ms`, err);
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function postAudioToAPI(audioData, schema, language, apiUrl, apiKey, hints, config) {
  const maxRetries = (config && config.maxRetries != null) ? config.maxRetries : 3;
  const retryDelay = (config && config.retryDelay != null) ? config.retryDelay : 1000;
  const timeout = (config && config.timeout != null) ? config.timeout : 30000;

  const formData = new FormData();

  if (audioData instanceof Blob || audioData instanceof File) {
    // Web MediaRecorder blob
    const ext = audioData.type && audioData.type.includes('wav') ? 'wav' : 'webm';
    formData.append('audio', audioData, `recording.${ext}`);
  } else if (typeof audioData === 'string' && audioData.startsWith('file://')) {
    // React Native file URI (returned by expo-av recorder).
    // RN's FormData accepts a { uri, name, type } object directly — no base64 needed.
    const ext = audioData.split('.').pop().split('?')[0] || 'm4a';
    const mime = ext === 'wav' ? 'audio/wav' : ext === 'mp4' ? 'audio/mp4' : 'audio/m4a';
    formData.append('audio', { uri: audioData, name: `recording.${ext}`, type: mime });
  } else if (typeof audioData === 'string') {
    // Fallback: treat as base64 (web only)
    try {
      const byteString = atob(audioData);
      const ab = new ArrayBuffer(byteString.length);
      const ia = new Uint8Array(ab);
      for (let i = 0; i < byteString.length; i++) ia[i] = byteString.charCodeAt(i);
      const blob = new Blob([ab], { type: 'audio/wav' });
      formData.append('audio', blob, 'recording.wav');
    } catch (e) {
      throw createErrorObject('AUDIO_ERROR', 'Failed to encode audio data', e);
    }
  } else {
    throw createErrorObject('AUDIO_ERROR', 'Invalid audio data format', null);
  }

  formData.append('schema', JSON.stringify(schema));
  formData.append('language', language || 'hinglish');

  if (Array.isArray(hints) && hints.length > 0) {
    formData.append('context', JSON.stringify(hints));
  }

  const headers = { Authorization: `Bearer ${apiKey}` };

  let lastError = null;
  let attempt = 0;

  while (attempt <= maxRetries) {
    try {
      const response = await fetchWithTimeout(
        `${apiUrl}/process`,
        { method: 'POST', headers, body: formData },
        timeout
      );

      if (!response.ok) {
        if (response.status >= 400 && response.status < 500) {
          let body = {};
          try { body = await response.json(); } catch (_) {}
          throw createErrorObject(
            'API_ERROR',
            body.error || `API returned ${response.status}`,
            null
          );
        }
        // 5xx — retry
        lastError = createErrorObject('API_ERROR', `Server error ${response.status}`, null);
        attempt++;
        if (attempt <= maxRetries) await sleep(retryDelay * Math.pow(2, attempt - 1));
        continue;
      }

      let data;
      try {
        data = await response.json();
      } catch (e) {
        throw createErrorObject('API_ERROR', 'Server returned invalid JSON', e);
      }
      return data;
    } catch (err) {
      if (err && err.code) throw err; // already structured

      if (isNetworkError(err)) {
        lastError = createErrorObject('NETWORK_ERROR', 'Network request failed', err);
        attempt++;
        if (attempt <= maxRetries) await sleep(retryDelay * Math.pow(2, attempt - 1));
        continue;
      }

      throw createErrorObject('NETWORK_ERROR', err.message || 'Unknown error', err);
    }
  }

  throw lastError || createErrorObject('NETWORK_ERROR', 'Max retries exceeded', null);
}

module.exports = { postAudioToAPI };
