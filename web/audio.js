let context;

async function unlock() {
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Audio) return;
  context ??= new Audio({ latencyHint: "interactive" });
  if (context.state !== "running") await context.resume();
}

function create(bytes, channels, rate, repeating) {
  const frames = Math.floor(bytes.length / (2 * channels));
  const buffer = context.createBuffer(channels, frames, rate);
  const pcm = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let channel = 0; channel < channels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < frames; i++) {
      samples[i] = pcm.getInt16(2 * (i * channels + channel), true) / 32768;
    }
  }

  const volume = context.createGain();
  const placement = [context.createGain(), context.createGain()];
  const splitter = channels === 2 ? context.createChannelSplitter(2) : null;
  const merge = context.createChannelMerger(2);
  for (let i = 0; i < 2; i++) {
    splitter?.connect(placement[i], i);
    placement[i].connect(merge, 0, i);
  }
  merge.connect(volume);
  volume.connect(context.destination);

  let node;
  let offset = 0;
  let started = 0;
  let elapsed = 0;
  let loop = repeating;
  const duration = buffer.duration;
  const position = () => {
    const value = offset + (node ? Math.max(0, context.currentTime - started) : 0);
    return loop ? value % duration : Math.min(value, duration);
  };

  function pause() {
    if (!node) return;
    offset = position();
    node.onended = null;
    node.stop();
    node.disconnect();
    node = undefined;
  }

  function play() {
    if (node) return;
    if (offset >= duration) offset = 0;
    node = context.createBufferSource();
    node.buffer = buffer;
    node.loop = loop;
    if (splitter) node.connect(splitter);
    else for (const channel of placement) node.connect(channel);
    const current = node;
    current.onended = () => {
      if (node !== current) return;
      offset = duration;
      current.disconnect();
      node = undefined;
    };
    started = context.currentTime;
    elapsed = offset;
    node.start(started, offset);
  }

  return {
    play, pause, position,
    playing: () => Boolean(node),
    audiblePosition: () => {
      const time = context.getOutputTimestamp?.().contextTime;
      const audible = time > 0 ? time : context.currentTime - (context.baseLatency ?? 0);
      return Math.max(0, elapsed + audible - started);
    },
    volume: () => volume.gain.value,
    setVolume: value => { volume.gain.value = value; },
    placement: (left, right) => {
      placement[0].gain.setTargetAtTime(left, context.currentTime, .005);
      placement[1].gain.setTargetAtTime(right, context.currentTime, .005);
    },
    repeat: value => {
      if (loop === value) return;
      const playing = Boolean(node);
      pause();
      loop = value;
      if (playing) play();
    },
    seek: position => {
      const playing = Boolean(node);
      pause();
      offset = loop ? Math.max(0, position) % duration : Math.min(duration, Math.max(0, position));
      if (playing) play();
    },
    close: () => {
      pause();
      volume.disconnect();
      merge.disconnect();
      splitter?.disconnect();
      for (const channel of placement) channel.disconnect();
    },
  };
}

globalThis.againromAudio = { unlock, create, available: () => Boolean(context) };
