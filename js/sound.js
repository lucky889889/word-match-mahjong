/**
 * 麻将牌清脆碰牌音效（Web Audio API）+ 多源真人英文发音（HTML5 Audio + Web Speech 离线兜底）
 * 解决安卓/iOS/微信内置浏览器缺少系统英文 TTS 语音包或 speechSynthesis 静音的问题。
 */
const SoundManager = (() => {
  const OXFORD_US_PREFIX = 'https://www.oxfordlearnersdictionaries.com/media/english/us_pron/';

  let audioCtx = null;
  let soundEnabled = true;
  let speechEnabled = true;

  // 复用单个 HTMLAudioElement，确保在手机 Safari/Chrome 点击手势栈内可稳定触发播放
  let voiceEl = null;
  let speakToken = 0;
  let stallTimer = null;
  let cachedVoices = [];

  function ensureVoiceEl() {
    if (!voiceEl && typeof Audio !== 'undefined') {
      voiceEl = new Audio();
      voiceEl.preload = 'auto';
      voiceEl.setAttribute('playsinline', '');
      voiceEl.setAttribute('webkit-playsinline', '');
    }
    return voiceEl;
  }

  function refreshVoices() {
    if ('speechSynthesis' in window) {
      try {
        cachedVoices = window.speechSynthesis.getVoices() || [];
      } catch (_) {}
    }
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    refreshVoices();
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
    } else {
      window.speechSynthesis.onvoiceschanged = refreshVoices;
    }
  }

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
    const notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      playTone(n, idx * 0.075, 0.3, 0.07, 'sine');
    });
  }

  function pickEnglishVoice() {
    if (!cachedVoices.length) refreshVoices();
    if (!cachedVoices.length) return null;
    return (
      cachedVoices.find((v) => /^en[-_]US$/i.test(v.lang)) ||
      cachedVoices.find((v) => /^en[-_]GB$/i.test(v.lang)) ||
      cachedVoices.find((v) => /^en/i.test(v.lang)) ||
      null
    );
  }

  function speakViaWebSpeech(word, token) {
    if (token !== speakToken || !('speechSynthesis' in window)) return;
    try {
      const synth = window.speechSynthesis;
      const doSpeak = () => {
        if (token !== speakToken) return;
        const utter = new SpeechSynthesisUtterance(word);
        utter.lang = 'en-US';
        utter.rate = 0.92;
        utter.pitch = 1.0;
        const enVoice = pickEnglishVoice();
        if (enVoice) utter.voice = enVoice;
        if (synth.paused) synth.resume();
        synth.speak(utter);
      };

      if (synth.speaking || synth.pending) {
        synth.cancel();
        // 避免 Chrome/Safari 上 cancel 后立刻 speak 被吞音
        setTimeout(doSpeak, 60);
      } else {
        doSpeak();
      }
    } catch (_) {}
  }

  function stopVoice() {
    speakToken += 1;
    if (stallTimer) {
      clearTimeout(stallTimer);
      stallTimer = null;
    }
    if (voiceEl) {
      try {
        voiceEl.onerror = null;
        voiceEl.onplaying = null;
        voiceEl.pause();
      } catch (_) {}
    }
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }
  }

  function speak(wordOrObj, { force = false } = {}) {
    if (!force && !speechEnabled) return;
    const en = typeof wordOrObj === 'string' ? wordOrObj.trim() : (wordOrObj && wordOrObj.en ? wordOrObj.en.trim() : '');
    const au = typeof wordOrObj === 'object' && wordOrObj && wordOrObj.au ? wordOrObj.au : '';
    if (!en) return;

    stopVoice();
    const token = speakToken;

    // 多源真人 MP3 发音队列：有道美音（国内外均快）→ Oxford 录音室原声 → 有道英音 → 本地 Web Speech 离线兜底
    const urls = [
      `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(en)}&type=2`
    ];
    if (au) {
      urls.push(`${OXFORD_US_PREFIX}${au}`);
    }
    urls.push(`https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(en)}&type=1`);

    const el = ensureVoiceEl();
    if (!el || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      speakViaWebSpeech(en, token);
      return;
    }

    let idx = 0;

    const tryNext = () => {
      if (token !== speakToken) return;
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
      if (idx >= urls.length) {
        speakViaWebSpeech(en, token);
        return;
      }

      const url = urls[idx++];
      let advanced = false;
      const failOver = () => {
        if (advanced || token !== speakToken) return;
        advanced = true;
        tryNext();
      };

      el.onplaying = () => {
        if (stallTimer) {
          clearTimeout(stallTimer);
          stallTimer = null;
        }
      };
      el.onerror = failOver;

      // 若 2.4 秒内未开始播放则自动切到下一个音源
      stallTimer = setTimeout(failOver, 2400);

      try {
        el.src = url;
        const p = el.play();
        if (p && typeof p.catch === 'function') {
          p.catch(failOver);
        }
      } catch (_) {
        failOver();
      }
    };

    tryNext();
  }

  return {
    playSelect,
    playShuffle,
    playMatch,
    playMismatch,
    playWin,
    speak,
    stopVoice,
    isSoundEnabled: () => soundEnabled,
    isSpeechEnabled: () => speechEnabled,
    setSoundEnabled(val) {
      soundEnabled = Boolean(val);
    },
    setSpeechEnabled(val) {
      speechEnabled = Boolean(val);
      if (!speechEnabled) stopVoice();
    }
  };
})();
