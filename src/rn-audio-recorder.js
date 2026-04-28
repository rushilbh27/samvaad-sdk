'use strict';

const { createErrorObject } = require('./utils');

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
      await recording.prepareToRecordAsync({
        android: {
          extension: '.wav',
          outputFormat: Audio.RECORDING_OPTION_ANDROID_OUTPUT_FORMAT_DEFAULT,
          audioEncoder: Audio.RECORDING_OPTION_ANDROID_AUDIO_ENCODER_DEFAULT,
          sampleRate: 16000,
          numberOfChannels: 1,
          bitRate: 128000,
        },
        ios: {
          extension: '.wav',
          outputFormat: Audio.RECORDING_OPTION_IOS_OUTPUT_FORMAT_LINEARPCM,
          sampleRate: 16000,
          numberOfChannels: 1,
          bitRate: 128000,
          linearPCMBitDepth: 16,
          linearPCMIsBigEndian: false,
          linearPCMIsFloat: false,
        },
        web: {},
      });
      await recording.startAsync();
    } catch (err) {
      throw createErrorObject('AUDIO_ERROR', 'Failed to start recording', err);
    }

    this._recording = recording;
    this._isRecording = true;

    if (typeof onLevelChange === 'function') {
      this._levelInterval = setInterval(async () => {
        if (!this._isRecording) return;
        try {
          const status = await this._recording.getStatusAsync();
          if (status.isRecording && status.metering != null) {
            // metering is in dBFS (-160 to 0), normalize to 0-1
            const level = Math.max(0, (status.metering + 160) / 160);
            onLevelChange(level);
          }
        } catch (_) {}
      }, 33); // ~30fps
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
      throw createErrorObject('AUDIO_ERROR', 'Failed to stop recording', err);
    }

    const uri = this._recording.getURI();
    this._isRecording = false;
    this._recording = null;
    return uri;
  }

  isRecording() {
    return this._isRecording;
  }
}

module.exports = { RNAudioRecorder };
