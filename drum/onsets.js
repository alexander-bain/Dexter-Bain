// Runs on the audio thread. Hit timing and local recording use the same clock.
// The envelope follows ambient noise and the decay of the previous strike.
export class Detector {
  constructor() {
    this.noise = null;
    this.envelope = .001;
    this.lastHit = -1;
  }
  sample(frame, time) {
    let sum = 0;
    for (const value of frame) sum += value*value;
    const rms = Math.sqrt(sum / frame.length);
    // Learn the room during the count-in. A soft rubber pad can be much
    // quieter than a snare, so look for a rise over background noise.
    this.noise ??= rms;
    const hit = time-this.lastHit > .073 && rms > Math.max(.003, 3*this.noise, 1.8*this.envelope);
    this.noise += (rms-this.noise) * (rms < this.noise ? .04 : .002);
    this.envelope = Math.max(rms, this.envelope*.932);
    if (hit) this.lastHit = time;
    return hit;
  }
}

// Send PCM in small batches rather than allocating on every audio callback.
// The capture window exactly covers the scoring window, including early hits.
export class Capture {
  constructor(from, until, send) {
    this.from = from;
    this.until = until;
    this.send = send;
    this.samples = new Int16Array(2048);
    this.used = 0;
  }
  append(frame, offset) {
    const end = Math.min(frame.length, this.until-offset);
    for (let i=Math.max(0, this.from-offset); i<end; i++) {
      this.samples[this.used++] = Math.round(Math.max(-1, Math.min(1,frame[i]))*32767);
      if (this.used === this.samples.length) {
        this.send(this.samples);
        this.samples = new Int16Array(2048);
        this.used = 0;
      }
    }
    if (offset+frame.length < this.until) return false;
    if (this.used) this.send(this.samples.slice(0,this.used));
    return true;
  }
}

if (typeof AudioWorkletProcessor !== "undefined") {
  class AttackProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.detector = new Detector();
      this.port.onmessage = ({data}) => {
        this.capture = new Capture(Math.round(data.from*sampleRate), Math.round(data.until*sampleRate),
          samples => this.port.postMessage(samples,[samples.buffer]));
      };
    }
    process(inputs) {
      const frame = inputs[0]?.[0];
      if (frame?.length && this.detector.sample(frame, currentTime)) {
        this.port.postMessage(currentTime);
      }
      if (frame?.length && this.capture?.append(frame,currentFrame)) this.capture = null;
      return true;
    }
  }
  registerProcessor("drum-attacks",AttackProcessor);
}
