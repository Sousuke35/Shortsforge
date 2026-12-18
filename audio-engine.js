export class AudioEngine {
  constructor(audioElement) {
    this.audioElement = audioElement;
    this.context = null;
    this.master = null;
    this.destination = null;
    this.mediaSource = null;
    this.musicTimer = null;
    this.noteIndex = 0;
    this.musicEnabled = true;
  }

  async ensure() {
    if (!this.context) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) throw new Error('Web Audio is not supported in this browser.');
      this.context = new Context();
      this.master = this.context.createGain();
      this.master.gain.value = 0.2;
      this.master.connect(this.context.destination);
      this.destination = this.context.createMediaStreamDestination();
      this.master.connect(this.destination);
      if (this.audioElement) {
        this.mediaSource = this.context.createMediaElementSource(this.audioElement);
        this.mediaSource.connect(this.master);
      }
    }
    if (this.context.state === 'suspended') await this.context.resume();
    return this.destination.stream;
  }

  tone(frequency, duration = .18, type = 'sine', volume = .12, delay = 0) {
    if (!this.context || !this.master) return;
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0002, volume), start + .025);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(gain); gain.connect(this.master);
    oscillator.start(start); oscillator.stop(start + duration + .02);
  }

  playTransition(index) {
    const notes = [392, 440, 523.25, 587.33, 493.88, 659.25];
    this.tone(notes[index % notes.length], .24, 'triangle', .09);
    this.tone(notes[(index + 2) % notes.length] / 2, .38, 'sine', .045, .05);
  }

  startMusic() {
    if (!this.context || this.musicTimer || !this.musicEnabled) return;
    const sequence = [110, 130.81, 146.83, 164.81, 146.83, 130.81, 98, 130.81];
    this.noteIndex = 0;
    this.musicTimer = window.setInterval(() => {
      const note = sequence[this.noteIndex % sequence.length];
      this.tone(note, .68, 'sine', .022);
      this.tone(note * 1.5, .42, 'triangle', .008, .04);
      this.noteIndex++;
    }, 520);
  }

  stopMusic() {
    if (this.musicTimer) window.clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  getAudioTracks() {
    return this.destination?.stream.getAudioTracks() || [];
  }

  async startNarration() {
    if (!this.audioElement || !this.audioElement.src) return;
    this.audioElement.currentTime = 0;
    try { await this.audioElement.play(); } catch { /* Browser may block an unsupported audio format. */ }
  }

  stop() {
    this.stopMusic();
    if (this.audioElement) this.audioElement.pause();
  }
}
