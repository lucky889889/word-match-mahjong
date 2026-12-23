/**
 * 麻将牌清脆碰牌音效（Web Audio API）+ 兼容 Firefox/Chrome/Safari 的多源真人英文发音
 * 采用 DOM 挂载 <audio> + 多 <source> 原生回退，确保单次点击手势内自动切换音源不触发 NotAllowedError。
 */
const SoundManager = (() => {
  const OXFORD_US_PREFIX = 'https://www.oxfordlearnersdictionaries.com/media/english/us_pron/';

  let audioCtx = null;
  let soundEnabled = true;
  let speechEnabled = true;
  let speakToken = 0;
  let toastTimer = null;
  let cachedVoices = [];

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el || !msg) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.add('hidden');
    }, 3600);
  }

  function getVoiceEl() {
    let el = document.getElementById('voice-player');
    if (!el) {
      el = document.createElement('audio');
      el.id = 'voice-player';
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
      el.preload = 'none';
      document.body.appendChild(el);
    }
    return el;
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
    if (token !== speakToken) return false;
    if (!('speechSynthesis' in window)) return false;
    try {
      const synth = window.speechSynthesis;
      const utter = new SpeechSynthesisUtterance(word);
      utter.lang = 'en-US';
      utter.rate = 0.92;
      utter.pitch = 1.0;
      const enVoice = pickEnglishVoice();
      if (enVoice) utter.voice = enVoice;
      if (synth.speaking || synth.pending) synth.cancel();
      if (synth.paused) synth.resume();
      synth.speak(utter);
      return true;
    } catch (_) {
      return false;
    }
  }

  function stopVoice() {
    speakToken += 1;
    const el = document.getElementById('voice-player');
    if (el) {
      try {
        el.pause();
        el.innerHTML = '';
        el.removeAttribute('src');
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
    const en = typeof wordOrObj === 'string'
      ? wordOrObj.trim()
      : (wordOrObj && wordOrObj.en ? wordOrObj.en.trim() : '');
    const au = typeof wordOrObj === 'object' && wordOrObj && wordOrObj.au ? wordOrObj.au : '';
    if (!en) return;

    stopVoice();
    const token = speakToken;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (!speakViaWebSpeech(en, token) && force) {
        showToast('当前离线，且浏览器缺少本地英文语音包');
      }
      return;
    }

    const enc = encodeURIComponent(en);
    const encLower = encodeURIComponent(en.toLowerCase());
    const urls = [
      `https://dict.youdao.com/dictvoice?audio=${enc}&type=2`,
      ...(au ? [`${OXFORD_US_PREFIX}${au}`] : []),
      `https://ssl.gstatic.com/dictionary/static/sounds/20200429/${encLower}--_us_1.mp3`,
      `https://api.dictionaryapi.dev/media/pronunciations/en/${encLower}-us.mp3`,
      `https://dict.youdao.com/dictvoice?audio=${enc}&type=1`
    ];

    const el = getVoiceEl();
    el.innerHTML = '';
    el.removeAttribute('src');
    el.muted = false;
    el.volume = 1.0;

    // 挂载多个 <source>，浏览器会在同一次用户点击手势内自动顺次尝试每个音频源
    urls.forEach((url, index) => {
      const src = document.createElement('source');
      src.src = url;
      src.type = 'audio/mpeg';
      if (index === urls.length - 1) {
        src.addEventListener('error', () => {
          if (token !== speakToken) return;
          const ok = speakViaWebSpeech(en, token);
          if (!ok && force) {
            showToast('语音加载失败，请检查网络连接或关闭拦截插件');
          }
        });
      }
      el.appendChild(src);
    });

    try {
      el.load();
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          if (token !== speakToken) return;
          if (err && err.name === 'NotAllowedError') {
            showToast('浏览器拦截了音频播放：请点地址栏左侧锁图标允许播放音频');
            return;
          }
          // AbortError 常见于快速连续点击下一词，无需提示
          if (err && err.name === 'AbortError') return;
          speakViaWebSpeech(en, token);
        });
      }
    } catch (_) {
      speakViaWebSpeech(en, token);
    }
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
