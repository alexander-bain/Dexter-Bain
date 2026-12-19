// Runs on the audio thread. Only the timestamp of a drum attack is posted.
// The envelope follows ambient noise and the decay of the previous strike.
export class Detector {
  constructor() {
    this.noise = .001;
    this.envelope = .001;
    this.lastHit = -1;
  }
  sample(frame, time) {
    let sum = 0;
    for (const value of frame) sum += value*value;
    const rms = Math.sqrt(sum / frame.length);
    const hit = time-this.lastHit > .073 && rms > Math.max(.025, 4*this.noise, 1.65*this.envelope);
    this.noise += (rms-this.noise) * (rms < this.noise ? .04 : .002);
    this.envelope = Math.max(rms, this.envelope*.932);
    if (hit) this.lastHit = time;
    return hit;
  }
}

if (typeof AudioWorkletProcessor !== "undefined") {
  class AttackProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.detector = new Detector();
    }
    process(inputs) {
      const frame = inputs[0]?.[0];
      if (frame?.length && this.detector.sample(frame, currentTime)) {
        this.port.postMessage(currentTime);
      }
      return true;
    }
  }
  registerProcessor("drum-attacks",AttackProcessor);
}
