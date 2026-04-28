'use strict';

const React = require('react');
const { VoiceSDK } = require('./index');

let RN, Animated, TouchableOpacity, View, Text, StyleSheet;
try {
  RN = require('react-native');
  ({ Animated, TouchableOpacity, View, Text, StyleSheet } = RN);
} catch (_) {
  // Will throw at runtime if react-native not installed — expected
}

let Haptics;
try {
  Haptics = require('expo-haptics');
} catch (_) {}

function WaveformBars({ active, level }) {
  const bars = React.useRef(Array(12).fill(null).map(() => new Animated.Value(0)));

  React.useEffect(() => {
    if (!Animated) return;
    const animate = () => {
      const anims = bars.current.map((bar) => {
        const toValue = active ? Math.max(0.05, level * (0.3 + Math.random() * 0.7)) : 0.05;
        return Animated.timing(bar, {
          toValue,
          duration: 100,
          useNativeDriver: false,
        });
      });
      Animated.parallel(anims).start(() => {
        if (active) animate();
      });
    };
    animate();
    return () => bars.current.forEach((b) => b.stopAnimation());
  }, [active, level]);

  if (!Animated || !View) return null;

  return React.createElement(
    View,
    { style: { flexDirection: 'row', alignItems: 'center', height: 24, gap: 2 } },
    ...bars.current.map((bar, i) =>
      React.createElement(Animated.View, {
        key: i,
        style: {
          width: 3,
          backgroundColor: '#2563eb',
          borderRadius: 2,
          height: bar.interpolate({ inputRange: [0, 1], outputRange: [3, 24] }),
        },
      })
    )
  );
}

function VoiceButton({ screen, disabled, style, onPress, onRelease }) {
  const [state, setState] = React.useState('idle');
  const [level, setLevel] = React.useState(0);
  const [errorMsg, setErrorMsg] = React.useState('');
  const [suggestions, setSuggestions] = React.useState([]);

  React.useEffect(() => {
    const clarification = VoiceSDK.getClarificationUI();
    if (!clarification) return;
    const unsub = clarification.onChange(() => {
      if (clarification.isVisible()) {
        setSuggestions(clarification.getSuggestions());
      } else {
        setSuggestions([]);
      }
    });
    return unsub;
  }, []);

  const handlePressIn = async () => {
    if (disabled || state === 'recording' || state === 'processing') return;
    if (onPress) onPress();
    setErrorMsg('');
    setSuggestions([]);
    if (Haptics) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    setState('recording');
    try {
      await VoiceSDK.startRecording((lvl) => setLevel(lvl));
    } catch (err) {
      setState('error');
      setErrorMsg((err && err.message) || 'Microphone error');
    }
  };

  const handlePressOut = async () => {
    if (state !== 'recording') return;
    if (onRelease) onRelease();
    if (Haptics) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    setState('processing');
    try {
      await VoiceSDK.stopRecordingAndProcess();
    } catch (_) {}
    setState('idle');
  };

  const handleSelectSuggestion = (name) => {
    VoiceSDK.getClarificationUI().select(name);
  };

  const handleReRecord = () => {
    VoiceSDK.getClarificationUI().hide();
    setSuggestions([]);
  };

  if (!View || !TouchableOpacity || !Text) {
    return null;
  }

  const bgColor =
    state === 'recording' ? '#2563eb'
    : state === 'processing' ? '#7c3aed'
    : state === 'error' ? '#ef4444'
    : '#1e293b';

  const label =
    state === 'recording' ? 'Listening...'
    : state === 'processing' ? 'Processing...'
    : state === 'error' ? errorMsg
    : 'Hold to speak';

  return React.createElement(
    View,
    { style: { alignItems: 'center', gap: 8 } },

    React.createElement(WaveformBars, { active: state === 'recording', level }),

    React.createElement(
      TouchableOpacity,
      {
        onPressIn: handlePressIn,
        onPressOut: handlePressOut,
        disabled: disabled || state === 'processing',
        style: [
          {
            width: 60,
            height: 60,
            borderRadius: 30,
            backgroundColor: bgColor,
            alignItems: 'center',
            justifyContent: 'center',
          },
          style,
        ],
        activeOpacity: 0.8,
      },
      state === 'processing'
        ? React.createElement(Text, { style: { color: 'white', fontSize: 10 } }, '...')
        : React.createElement(Text, { style: { color: 'white', fontSize: 22 } }, '🎤')
    ),

    React.createElement(Text, { style: { fontSize: 12, color: '#555' } }, label),

    state === 'error'
      ? React.createElement(
          TouchableOpacity,
          {
            onPress: () => { setState('idle'); setErrorMsg(''); },
            style: {
              marginTop: 4,
              paddingHorizontal: 12,
              paddingVertical: 4,
              backgroundColor: '#ef4444',
              borderRadius: 12,
            },
          },
          React.createElement(Text, { style: { color: 'white', fontSize: 12 } }, 'Retry')
        )
      : null,

    suggestions.length > 0
      ? React.createElement(
          View,
          { style: { width: 200, gap: 6, marginTop: 4 } },
          React.createElement(Text, { style: { fontSize: 12, color: '#555' } }, 'Did you mean:'),
          ...suggestions.map((s) =>
            React.createElement(
              TouchableOpacity,
              {
                key: s,
                onPress: () => handleSelectSuggestion(s),
                style: {
                  padding: 8,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: '#2563eb',
                  backgroundColor: 'white',
                  alignItems: 'center',
                },
              },
              React.createElement(Text, { style: { color: '#2563eb', fontSize: 13 } }, s.replace(/_/g, ' '))
            )
          ),
          React.createElement(
            TouchableOpacity,
            {
              onPress: handleReRecord,
              style: {
                padding: 8,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: '#9ca3af',
                backgroundColor: 'white',
                alignItems: 'center',
              },
            },
            React.createElement(Text, { style: { color: '#6b7280', fontSize: 13 } }, 'Record Again')
          )
        )
      : null
  );
}

module.exports = { VoiceButton };
