let context, noise, bus, worklet;

export async function audioReady() {
  if (!context) {
    context = new AudioContext({latencyHint:"interactive"});
    noise = context.createBuffer(1, Math.floor(context.sampleRate*.18), context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i=0; i<data.length; i++) data[i] = Math.random()*2 - 1;
  }
  await context.resume();
  if (!bus) {
    bus = context.createGain();
    bus.gain.value = .48;
    bus.connect(context.destination);
  }
  return context;
}

export function silence() {
  bus?.disconnect();
  bus = null;
}

function tone(time, frequency, duration, volume, bend = 1) {
  const source = context.createOscillator();
  const gain = context.createGain();
  source.frequency.setValueAtTime(frequency,time);
  source.frequency.exponentialRampToValueAtTime(frequency*bend,time+duration*.55);
  gain.gain.setValueAtTime(volume,time);
  gain.gain.exponentialRampToValueAtTime(.0001,time+duration);
  source.connect(gain).connect(bus);
  source.start(time);
  source.stop(time+duration);
}

export function clickAt(time, down) {
  tone(time,down ? 1390 : 980,.062,down ? .52 : .38);
}

export function snareAt(time, hand) {
  const src = context.createBufferSource();
  src.buffer = noise;
  const filter = context.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = hand === "R" ? 1550 : 1900;
  const gain = context.createGain();
  gain.gain.setValueAtTime(.76,time);
  gain.gain.exponentialRampToValueAtTime(.001,time+.16);
  src.connect(filter).connect(gain).connect(bus);
  src.start(time);
  tone(time,hand==="R" ? 244 : 220,.128,.58,.71);
  tone(time,380,.067,.16,.56);
}

export async function openMic(onHit, onLost) {
  if (!context.audioWorklet || !navigator.mediaDevices?.getUserMedia) throw new Error("mic");
  worklet ??= context.audioWorklet.addModule(new URL("./onsets.js?v=2",import.meta.url));
  await worklet;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1}
  });
  const stop = () => stream.getTracks().forEach(track => track.stop());
  try {
    const input = context.createMediaStreamSource(stream);
    const receiver = new AudioWorkletNode(context,"drum-attacks");
    const chunks = [], batch = [];
    // Build the WAV in roughly 1 MB pieces so finishing ten minutes doesn't
    // require copying an entire recording out of thousands of live buffers.
    function flush() {
      if (!batch.length) return;
      chunks.push(new Blob(batch));
      batch.length = 0;
    }
    receiver.port.onmessage = ({data}) => {
      if (typeof data === "number") onHit(data);
      else if (data instanceof Int16Array) {
        batch.push(data);
        if (batch.length>=256) flush();
      }
    };
    input.connect(receiver);
    // The worklet leaves its output silent, so no mic signal is played back.
    receiver.connect(context.destination);
    stream.getAudioTracks()[0].onended = onLost;
    return {
      chunks, sampleRate:context.sampleRate,
      capture(from,until) { receiver.port.postMessage({from,until}); },
      release() {
        receiver.port.close();
        input.disconnect();
        receiver.disconnect();
        stop();
        flush();
      }
    };
  } catch (error) {
    stop();
    throw error;
  }
}
