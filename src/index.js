'use strict';

const { IntentHandler } = require('./intent-handler');
const { ClarificationUI } = require('./clarification-ui');
const { postAudioToAPI } = require('./api-client');
const { createErrorObject } = require('./utils');

const VALID_LANGUAGES = ['hinglish', 'hi-IN', 'en-IN'];

function isValidUrl(str) {
  try {
    new URL(str);
    return true;
  } catch (_) {
    return false;
  }
}

function validateConfig(config) {
  if (!config || typeof config !== 'object') throw new Error('Config must be an object');
  if (!config.apiKey || typeof config.apiKey !== 'string') throw new Error('apiKey is required and must be a string');
  if (!config.apiUrl || typeof config.apiUrl !== 'string') throw new Error('apiUrl is required and must be a string');
  if (!isValidUrl(config.apiUrl)) throw new Error(`apiUrl "${config.apiUrl}" is not a valid URL`);
  if (!config.language || !VALID_LANGUAGES.includes(config.language)) {
    throw new Error(`language must be one of: ${VALID_LANGUAGES.join(', ')}`);
  }
  if (!Array.isArray(config.intents) || config.intents.length === 0) {
    throw new Error('intents must be a non-empty array');
  }

  config.intents.forEach((intent, i) => {
    if (!intent || typeof intent.name !== 'string') throw new Error(`intents[${i}].name is required`);
    if (typeof intent.description !== 'string') throw new Error(`intents[${i}].description is required`);
    if (!Array.isArray(intent.params)) throw new Error(`intents[${i}].params must be an array`);
    intent.params.forEach((p, j) => {
      if (!p || typeof p.name !== 'string') throw new Error(`intents[${i}].params[${j}].name is required`);
      if (!['string', 'array', 'date'].includes(p.type)) {
        throw new Error(`intents[${i}].params[${j}].type must be "string", "array", or "date"`);
      }
    });
  });
}

function detectPlatform() {
  if (typeof navigator !== 'undefined' && navigator.product === 'ReactNative') return 'native';
  if (typeof window !== 'undefined' && typeof window.document !== 'undefined') return 'web';
  return 'node';
}

class VoiceSDKClass {
  constructor() {
    this._config = null;
    this._handler = new IntentHandler();
    this._clarification = new ClarificationUI();
    this._recorder = null;
    this._platform = detectPlatform();
  }

  init(config) {
    validateConfig(config);
    this._config = {
      apiKey: config.apiKey,
      apiUrl: config.apiUrl.replace(/\/$/, ''),
      language: config.language,
      intents: config.intents,
      hints: Array.isArray(config.hints) ? config.hints : [],
      confidenceThreshold: config.confidenceThreshold != null ? config.confidenceThreshold : 0.6,
      maxRetries: config.maxRetries != null ? config.maxRetries : 3,
      retryDelay: config.retryDelay != null ? config.retryDelay : 1000,
      timeout: config.timeout != null ? config.timeout : 30000,
    };
    this._recorder = null;
  }

  onIntent(callback) {
    this._handler.registerIntentCallback(callback);
  }

  onError(callback) {
    this._handler.registerErrorCallback(callback);
  }

  onLoading(callback) {
    this._handler.registerLoadingCallback(callback);
  }

  _getRecorder(onLevelChange) {
    if (this._platform === 'native') {
      const { RNAudioRecorder } = require('./rn-audio-recorder');
      if (!this._recorder) this._recorder = new RNAudioRecorder();
    } else {
      const { AudioRecorder } = require('./audio-recorder');
      if (!this._recorder) this._recorder = new AudioRecorder();
    }
    return this._recorder;
  }

  async startRecording(onLevelChange) {
    if (!this._config) {
      this._handler.fireError(createErrorObject('INVALID_CONFIG', 'VoiceSDK.init() must be called before recording', null));
      return;
    }

    const recorder = this._getRecorder();

    try {
      await recorder.start(onLevelChange || (() => {}));
      this._handler.fireLoading('recording');
    } catch (err) {
      const error = err && err.code
        ? err
        : createErrorObject('AUDIO_ERROR', err.message || 'Failed to start recording', err);
      this._handler.fireError(error);
      throw error;
    }
  }

  async stopRecordingAndProcess() {
    if (!this._config) {
      this._handler.fireError(createErrorObject('INVALID_CONFIG', 'VoiceSDK.init() must be called before processing', null));
      return;
    }

    const recorder = this._recorder;
    if (!recorder || !recorder.isRecording()) return;

    let audioData;
    try {
      audioData = await recorder.stop();
    } catch (err) {
      const error = err && err.code
        ? err
        : createErrorObject('AUDIO_ERROR', err.message || 'Failed to stop recording', err);
      this._handler.fireError(error);
      return;
    }

    this._handler.fireLoading('processing');

    let apiResponse;
    try {
      apiResponse = await postAudioToAPI(
        audioData,
        this._config.intents,
        this._config.language,
        this._config.apiUrl,
        this._config.apiKey,
        this._config.hints,
        {
          maxRetries: this._config.maxRetries,
          retryDelay: this._config.retryDelay,
          timeout: this._config.timeout,
        }
      );
    } catch (err) {
      const error = err && err.code
        ? err
        : createErrorObject('NETWORK_ERROR', err.message || 'API request failed', err);
      this._handler.fireError(error);
      return;
    }

    const { intent, confidence, rawTranscript, ttsUrl, suggestions } = apiResponse;

    if (intent && confidence >= this._config.confidenceThreshold) {
      this._clarification.hide();
      this._handler.fireIntent({ name: intent, params: apiResponse.params || {}, confidence, rawTranscript, ttsUrl: ttsUrl || null });

      if (ttsUrl) {
        this._playTTS(ttsUrl).catch(() => {});
      }
    } else {
      const intentNames = this._config.intents.map((i) => i.name);
      const shown = Array.isArray(suggestions) && suggestions.length > 0 ? suggestions : intentNames;
      this._clarification.show(shown, (selectedName) => {
        this._handler.fireIntent({
          name: selectedName,
          params: {},
          confidence: 1,
          rawTranscript: rawTranscript || '',
          ttsUrl: null,
        });
      });
    }
  }

  async _playTTS(url) {
    if (typeof Audio !== 'undefined') {
      const audio = new Audio(url);
      await audio.play();
    }
  }

  getClarificationUI() {
    return this._clarification;
  }

  getConfig() {
    return this._config;
  }
}

const VoiceSDK = new VoiceSDKClass();

module.exports = { VoiceSDK, VoiceSDKClass };
