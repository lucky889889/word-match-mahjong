/**
 * 麻将牌清脆碰牌音效（Web Audio API）与英文发音朗读（Web Speech API）
 */
const SoundManager = (() => {
  let audioCtx = null;
  let soundEnabled = true;
  let speechEnabled = true;

  function getContext() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  // 模拟麻将象牙牌轻敲的清脆短促声
  function playTileClack(startOffset = 0, pitch = 1.0, volume = 0.09) {
    if (!soundEnabled) return;
    const ctx = getContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;

    // 1. 短促高频共振体（骨牌感）
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1450 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(620 * pitch, now + 0.032);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);

    // 2. 极短带通噪声脉冲（碰撞瞬态）
    const bufferSize = Math.floor(ctx.sampleRate * 0.025);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400 * pitch, now);
    filter.Q.setValueAtTime(2.6, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(volume * 0.8, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.024);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
  }

  function playTone(freq, startOffset, duration, gainPeak = 0.065, type = 'sine') {
    if (!soundEnabled) return;
    const ctx = getContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playSelect() {
    playTileClack(0, 1.05, 0.085);
  }

  function playShuffle() {
    for (let i = 0; i < 4; i++) {
      playTileClack(i * 0.045, 0.92 + i * 0.07, 0.06);
    }
  }

  function playMatch(combo = 1) {
    playTileClack(0, 1.15, 0.09);
    playTileClack(0.055, 1.32, 0.085);
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const base = pentatonic[Math.min(combo - 1, pentatonic.length - 1)];
    playTone(base, 0.04, 0.18, 0.065, 'sine');
    playTone(base * 1.25, 0.1, 0.22, 0.06, 'sine');
  }

  function playMismatch() {
    playTileClack(0, 0.72, 0.07);
    playTone(215, 0.02, 0.14, 0.055, 'triangle');
    playTone(175, 0.11, 0.16, 0.05, 'triangle');
  }

  function playWin() {
    // 五声音阶清盘祝捷音效
    const notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      playTone(n, idx * 0.075, 0.3, 0.07, 'sine');
    });
  }

  function speak(word) {
    if (!speechEnabled || !word || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(word);
      utter.lang = 'en-US';
      utter.rate = 0.92;
      utter.pitch = 1.0;
      window.speechSynthesis.speak(utter);
    } catch (_) {
      // Ignore restricted speech environments
    }
  }

  return {
    playSelect,
    playShuffle,
    playMatch,
    playMismatch,
    playWin,
    speak,
    isSoundEnabled: () => soundEnabled,
    isSpeechEnabled: () => speechEnabled,
    setSoundEnabled(val) {
      soundEnabled = Boolean(val);
    },
    setSpeechEnabled(val) {
      speechEnabled = Boolean(val);
      if (!speechEnabled && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    }
  };
})();
