// Synthesised sound only: every effect is built from oscillators and filtered noise
// in the Web Audio API, so the game ships no audio files and loads nothing.
// The context is created on the first user gesture (browsers block autoplay audio).

function noiseBuffer(context, seconds) {
  const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;
  let cheerBuffer = null;

  function ensure() {
    if (context !== null) {
      if (context.state === 'suspended') context.resume();
      return true;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return false;
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0.5;
    master.connect(context.destination);
    cheerBuffer = noiseBuffer(context, 2.5);
    return true;
  }

  function tone(freqStart, freqEnd, duration, type, gainValue, delay) {
    if (!ensure() || muted) return;
    const start = context.currentTime + (delay || 0);
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), start + duration);
    gain.gain.setValueAtTime(gainValue, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  function noise(duration, filterFreq, gainValue, delay, type) {
    if (!ensure() || muted) return;
    const start = context.currentTime + (delay || 0);
    const source = context.createBufferSource();
    source.buffer = cheerBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type || 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.8;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(start);
    source.stop(start + duration + 0.02);
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    /** Ball struck: a low thump with a click on top. */
    kick(power) {
      tone(150, 55, 0.12, 'sine', 0.5 + 0.3 * power);
      noise(0.06, 900, 0.25, 0, 'highpass');
    },
    /** A clean pass: a short soft tap. */
    pass() {
      tone(320, 180, 0.07, 'triangle', 0.22);
    },
    /** Boot on ball tackle: a dull thud. */
    tackle() {
      tone(110, 45, 0.14, 'sine', 0.55);
      noise(0.08, 500, 0.3, 0, 'lowpass');
    },
    /** Whistle: two-peaked referee blast, or one long blast for full time. */
    whistle(long) {
      const blasts = long ? [[0, 1.4]] : [[0, 0.28], [0.36, 0.28], [0.72, 0.5]];
      for (const [delay, length] of blasts) {
        tone(2350, 2150, length, 'square', 0.12, delay);
        tone(2470, 2280, length, 'square', 0.07, delay);
      }
    },
    /** Crowd roar after a goal: filtered noise swelling, then settling. */
    cheer() {
      noise(2.4, 700, 0.5, 0, 'bandpass');
      noise(1.6, 1400, 0.22, 0.1, 'bandpass');
    },
    /** A save: the crowd gasps, short and sharp. */
    gasp() {
      noise(0.7, 1100, 0.3, 0, 'bandpass');
    },
    /** Menu click. */
    click() {
      tone(660, 520, 0.05, 'triangle', 0.18);
    },
    /** Coin earned: a bright two-note tick. */
    coin() {
      tone(880, 880, 0.06, 'sine', 0.14);
      tone(1318, 1318, 0.09, 'sine', 0.12, 0.06);
    },
  };
}
