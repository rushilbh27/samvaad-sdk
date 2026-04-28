'use strict';

const React = require('react');
const { VoiceSDK } = require('./index');

const MIC_ICON = `<svg viewBox="0 0 24 24" fill="currentColor" width="24" height="24">
  <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z"/>
  <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/>
</svg>`;

const STYLES = {
  wrapper: {
    display: 'inline-flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '8px',
    fontFamily: 'sans-serif',
  },
  button: {
    width: '60px',
    height: '60px',
    borderRadius: '50%',
    border: 'none',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    outline: 'none',
    position: 'relative',
    transition: 'background 0.2s',
    flexShrink: 0,
  },
  label: {
    fontSize: '12px',
    color: '#555',
    textAlign: 'center',
    minHeight: '16px',
  },
  suggestionsWrapper: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    marginTop: '4px',
    width: '200px',
  },
  suggestionBtn: {
    padding: '6px 12px',
    borderRadius: '16px',
    border: '1px solid #2563eb',
    background: 'white',
    color: '#2563eb',
    cursor: 'pointer',
    fontSize: '13px',
    textAlign: 'center',
  },
  reRecordBtn: {
    padding: '6px 12px',
    borderRadius: '16px',
    border: '1px solid #9ca3af',
    background: 'white',
    color: '#6b7280',
    cursor: 'pointer',
    fontSize: '13px',
    textAlign: 'center',
  },
  errorRetryBtn: {
    marginTop: '4px',
    padding: '4px 12px',
    borderRadius: '12px',
    border: 'none',
    background: '#ef4444',
    color: 'white',
    cursor: 'pointer',
    fontSize: '12px',
  },
};

function WaveformCanvas({ active, level }) {
  const canvasRef = React.useRef(null);
  const rafRef = React.useRef(null);
  const barsRef = React.useRef(Array(12).fill(0));

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const BAR_COUNT = 12;
    const BAR_W = 3;
    const GAP = (W - BAR_COUNT * BAR_W) / (BAR_COUNT + 1);

    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      const bars = barsRef.current;
      for (let i = 0; i < BAR_COUNT; i++) {
        if (active) {
          const target = level * (0.3 + Math.random() * 0.7);
          bars[i] = bars[i] * 0.6 + target * 0.4;
        } else {
          bars[i] *= 0.85;
        }
        const h = Math.max(3, bars[i] * H);
        const x = GAP + i * (BAR_W + GAP);
        const y = (H - h) / 2;
        const grad = ctx.createLinearGradient(0, y, 0, y + h);
        grad.addColorStop(0, '#60a5fa');
        grad.addColorStop(1, '#2563eb');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(x, y, BAR_W, h, 2);
        ctx.fill();
      }
      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [active, level]);

  return React.createElement('canvas', {
    ref: canvasRef,
    width: 60,
    height: 24,
    style: { display: 'block' },
  });
}

function VoiceButton({ screen, disabled, style, onPress, onRelease }) {
  const [state, setState] = React.useState('idle'); // idle | recording | processing | error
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
    setState('processing');
    try {
      await VoiceSDK.stopRecordingAndProcess();
    } catch (_) {}
    setState('idle');
  };

  const handleRetry = () => {
    setState('idle');
    setErrorMsg('');
  };

  const handleSelectSuggestion = (name) => {
    VoiceSDK.getClarificationUI().select(name);
  };

  const handleReRecord = () => {
    VoiceSDK.getClarificationUI().hide();
    setSuggestions([]);
  };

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
    'div',
    { style: { ...STYLES.wrapper } },

    React.createElement(WaveformCanvas, { active: state === 'recording', level }),

    React.createElement(
      'button',
      {
        onMouseDown: handlePressIn,
        onMouseUp: handlePressOut,
        onTouchStart: handlePressIn,
        onTouchEnd: handlePressOut,
        disabled: disabled || state === 'processing',
        style: {
          ...STYLES.button,
          background: bgColor,
          color: 'white',
          ...(style || {}),
        },
        'aria-label': 'Voice input',
        'data-screen': screen || '',
      },
      state === 'processing'
        ? React.createElement(Spinner)
        : React.createElement('span', { dangerouslySetInnerHTML: { __html: MIC_ICON } })
    ),

    React.createElement('span', { style: STYLES.label }, label),

    state === 'error'
      ? React.createElement(
          'button',
          { style: STYLES.errorRetryBtn, onClick: handleRetry },
          'Retry'
        )
      : null,

    suggestions.length > 0
      ? React.createElement(
          'div',
          { style: STYLES.suggestionsWrapper },
          React.createElement('span', { style: { fontSize: '12px', color: '#555' } }, 'Did you mean:'),
          ...suggestions.map((s) =>
            React.createElement(
              'button',
              { key: s, style: STYLES.suggestionBtn, onClick: () => handleSelectSuggestion(s) },
              s.replace(/_/g, ' ')
            )
          ),
          React.createElement(
            'button',
            { style: STYLES.reRecordBtn, onClick: handleReRecord },
            'Record Again'
          )
        )
      : null
  );
}

function Spinner() {
  return React.createElement(
    'div',
    {
      style: {
        width: '20px',
        height: '20px',
        border: '2px solid rgba(255,255,255,0.4)',
        borderTopColor: 'white',
        borderRadius: '50%',
        animation: 'samvaad-spin 0.8s linear infinite',
      },
    }
  );
}

// Inject spinner keyframe once
if (typeof document !== 'undefined' && !document.getElementById('samvaad-styles')) {
  const style = document.createElement('style');
  style.id = 'samvaad-styles';
  style.textContent = `@keyframes samvaad-spin { to { transform: rotate(360deg); } }`;
  document.head.appendChild(style);
}

module.exports = { VoiceButton };
