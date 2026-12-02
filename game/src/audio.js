// Synthesised sound: engine note follows speed, skid noise while
// drifting, countdown beeps and a GO tone. No audio files are loaded;
// everything is generated with WebAudio after the first user gesture.

export function createAudioEngine() {
  return {
    ctx: null,
    engineOsc: null,
    engineGain: null,
    skidSource: null,
    skidGain: null,
    muted: false,
    lastLight: 0,
  };
}

export function startAudio(audio) {
  if (audio.ctx) {
    if (audio.ctx.state === "suspended") audio.ctx.resume();
    return;
  }
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    audio.ctx = ctx;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 55;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start();
    audio.engineOsc = osc;
    audio.engineGain = gain;

    const noiseLength = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLength; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 900;
    const skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    noise.connect(band).connect(skidGain).connect(ctx.destination);
    noise.start();
    audio.skidSource = noise;
    audio.skidGain = skidGain;
  } catch (err) {
    audio.ctx = null;
  }
}

export function updateEngineSound(audio, speedRatio, drifting, racing) {
  if (!audio.ctx || !audio.engineOsc) return;
  const now = audio.ctx.currentTime;
  const targetFreq = 52 + speedRatio * 210;
  audio.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.06);
  const targetGain = audio.muted || !racing ? 0 : 0.035 + speedRatio * 0.05;
  audio.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);
  const skid = audio.muted ? 0 : drifting ? 0.07 : 0;
  audio.skidGain.gain.setTargetAtTime(skid, now, 0.05);
}

export function playBeep(audio, frequency, seconds) {
  if (!audio.ctx || audio.muted) return;
  const ctx = audio.ctx;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.12, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + seconds);
}

export function playCountdownBeep(audio) {
  playBeep(audio, 440, 0.16);
}

export function playGoTone(audio) {
  playBeep(audio, 880, 0.4);
}

export function toggleMute(audio) {
  audio.muted = !audio.muted;
  return audio.muted;
}
