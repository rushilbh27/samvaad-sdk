'use strict';

const { createErrorObject } = require('./utils');

// expo-av v14+ moved constants into RecordingOptionsPresets.
// We use the preset when available, fall back to explicit options for older versions.
function buildRecordingOptions(Audio) {
  const presets = Audio.RecordingOptionsPresets;
  if (presets && presets.HIGH_QUALITY) {
    // Merge HIGH_QUALITY preset with metering enabled
    return { ...presets.HIGH_QUALITY, isMeteringEnabled: true };
  }
  // Explicit fallback (expo-av <14)
  return {
    isMeteringEnabled: true,
    android: {
      extension: '.m4a',
      outputFormat: 2,   // MPEG_4
      audioEncoder: 3,   // AAC
      sampleRate: 44100,
      numberOfChannels: 2,
      bitRate: 128000,
    },
    ios: {
      extension: '.caf',
      audioQuality: 127, // MAX
      sampleRate: 44100,
      numberOfChannels: 2,
      bitRate: 128000,
      linearPCMBitDepth: 16,
      linearPCMIsBigEndian: false,
      linearPCMIsFloat: false,
    },
    web: {},
  };
}

class RNAudioRecorder {
  constructor() {
    this._recording = null;
    this._isRecording = false;
    this._levelInterval = null;
  }

  async start(onLevelChange) {
    if (this._isRecording) return;

    let Audio;
    try {
      Audio = require('expo-av').Audio;
    } catch (_) {
      throw createErrorObject('AUDIO_ERROR', 'expo-av is not installed', null);
    }

    let permissions;
    try {
      permissions = await Audio.requestPermissionsAsync();
    } catch (err) {
      throw createErrorObject('AUDIO_ERROR', 'Could not request microphone permission', err);
    }

    if (!permissions.granted) {
      throw createErrorObject('AUDIO_ERROR', 'Microphone permission denied', null);
    }

    await Audio.setAudioModeAsync({
      allowsRecordingIOS: true,
      playsInSilentModeIOS: true,
    });

    const recording = new Audio.Recording();
    try {
      await recording.prepareToRecordAsync(buildRecordingOptions(Audio));
      await recording.startAsync();
    } catch (err) {
      throw createErrorObject('AUDIO_ERROR', `Failed to start recording: ${err.message}`, err);
    }

    this._recording = recording;
    this._isRecording = true;

    if (typeof onLevelChange === 'function') {
      this._levelInterval = setInterval(async () => {
        if (!this._isRecording || !this._recording) return;
        try {
          const status = await this._recording.getStatusAsync();
          if (status.isRecording && status.metering != null) {
            // metering is dBFS (-160 to 0) — normalize to 0–1
            const level = Math.max(0, Math.min(1, (status.metering + 60) / 60));
            onLevelChange(level);
          }
        } catch (_) {}
      }, 33); // ~30 fps
    }
  }

  async stop() {
    if (!this._isRecording) return null;

    if (this._levelInterval) {
      clearInterval(this._levelInterval);
      this._levelInterval = null;
    }

    try {
      await this._recording.stopAndUnloadAsync();
    } catch (err) {
      throw createErrorObject('AUDIO_ERROR', `Failed to stop recording: ${err.message}`, err);
    }

    const uri = this._recording.getURI();
    this._isRecording = false;
    this._recording = null;
    return uri; // file:// URI consumed by api-client
  }

  isRecording() {
    return this._isRecording;
  }
}

module.exports = { RNAudioRecorder };
