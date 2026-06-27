// Web Audio API procedural sound synthesizer and music scheduler
// No external assets required, fully local and highly performance optimized.

class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterVolumeNode: GainNode | null = null;
  private sfxVolumeNode: GainNode | null = null;
  private musicVolumeNode: GainNode | null = null;

  // Music state
  private isMusicPlaying: boolean = false;
  private musicSchedulerId: any = null;
  private currentBeat: number = 0;
  private musicVolume: number = 0.3;
  private sfxVolume: number = 0.5;

  // Melody chords (A-minor, F-major, C-major, G-major in a cozy nostalgic progression)
  private chords = [
    { root: 57, notes: [57, 60, 64, 69] }, // Am (A2, C3, E3, A3)
    { root: 53, notes: [53, 57, 60, 65] }, // F  (F2, A2, C3, F3)
    { root: 48, notes: [48, 52, 55, 60] }, // C  (C2, E2, G2, C3)
    { root: 55, notes: [55, 59, 62, 67] }, // G  (G2, B2, D3, G3)
  ];

  constructor() {
    // Lazy initialization on first user interaction
  }

  private init() {
    if (this.ctx) return;
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioContextClass();
      
      this.masterVolumeNode = this.ctx.createGain();
      this.masterVolumeNode.gain.setValueAtTime(1.0, this.ctx.currentTime);
      this.masterVolumeNode.connect(this.ctx.destination);

      this.sfxVolumeNode = this.ctx.createGain();
      this.sfxVolumeNode.gain.setValueAtTime(this.sfxVolume, this.ctx.currentTime);
      this.sfxVolumeNode.connect(this.masterVolumeNode);

      this.musicVolumeNode = this.ctx.createGain();
      this.musicVolumeNode.gain.setValueAtTime(this.musicVolume, this.ctx.currentTime);
      this.musicVolumeNode.connect(this.masterVolumeNode);
    } catch (e) {
      console.error('Failed to initialize Web Audio Context', e);
    }
  }

  public setMusicVolume(vol: number) {
    this.musicVolume = vol;
    this.init();
    if (this.musicVolumeNode && this.ctx) {
      this.musicVolumeNode.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.1);
    }
  }

  public setSfxVolume(vol: number) {
    this.sfxVolume = vol;
    this.init();
    if (this.sfxVolumeNode && this.ctx) {
      this.sfxVolumeNode.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.1);
    }
  }

  // SFX: Walk / Step (brief low pitch thud with noise)
  public playStep() {
    this.init();
    if (!this.ctx || this.ctx.state === 'suspended' || this.sfxVolume <= 0) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(80, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(10, this.ctx.currentTime + 0.12);

    gain.gain.setValueAtTime(0.12, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.12);

    osc.connect(gain);
    gain.connect(this.sfxVolumeNode!);

    osc.start();
    osc.stop(this.ctx.currentTime + 0.13);
  }

  // SFX: Jump (Frequency slide upward)
  public playJump() {
    this.init();
    if (!this.ctx || this.ctx.state === 'suspended' || this.sfxVolume <= 0) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(450, this.ctx.currentTime + 0.18);

    gain.gain.setValueAtTime(0.18, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.18);

    osc.connect(gain);
    gain.connect(this.sfxVolumeNode!);

    osc.start();
    osc.stop(this.ctx.currentTime + 0.19);
  }

  // SFX: Landing thud (lower pitch noise)
  public playLand() {
    this.init();
    if (!this.ctx || this.ctx.state === 'suspended' || this.sfxVolume <= 0) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(70, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(5, this.ctx.currentTime + 0.2);

    gain.gain.setValueAtTime(0.2, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.2);

    osc.connect(gain);
    gain.connect(this.sfxVolumeNode!);

    osc.start();
    osc.stop(this.ctx.currentTime + 0.21);
  }

  // SFX: Portal Teleport (sci-fi resonance sweep)
  public playPortal() {
    this.init();
    if (!this.ctx || this.ctx.state === 'suspended' || this.sfxVolume <= 0) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(200, now);
    osc.frequency.exponentialRampToValueAtTime(1200, now + 0.4);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(400, now);
    osc2.frequency.exponentialRampToValueAtTime(1800, now + 0.4);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.sfxVolumeNode!);

    osc.start();
    osc2.start();
    osc.stop(now + 0.42);
    osc2.stop(now + 0.42);
  }

  // SFX: Sword Swing / Slash (high pass filter noise sweep)
  public playSlash() {
    this.init();
    if (!this.ctx || this.ctx.state === 'suspended' || this.sfxVolume <= 0) return;

    const now = this.ctx.currentTime;
    const duration = 0.25;
    
    // Create white noise buffer
    const bufferSize = this.ctx.sampleRate * duration;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(5.0, now);
    filter.frequency.setValueAtTime(800, now);
    filter.frequency.exponentialRampToValueAtTime(4000, now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + duration);

    noiseSource.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxVolumeNode!);

    noiseSource.start(now);
    noiseSource.stop(now + duration + 0.05);

    // Add a high sine-wave accent for metal clink
    const clink = this.ctx.createOscillator();
    const clinkGain = this.ctx.createGain();
    clink.type = 'sine';
    clink.frequency.setValueAtTime(2200, now);
    clink.frequency.exponentialRampToValueAtTime(100, now + 0.08);

    clinkGain.gain.setValueAtTime(0.08, now);
    clinkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    clink.connect(clinkGain);
    clinkGain.connect(this.sfxVolumeNode!);

    clink.start(now);
    clink.stop(now + 0.09);
  }

  // SFX: Dialogue Chime (two-tone bright harmony)
  public playChime() {
    this.init();
    if (!this.ctx || this.ctx.state === 'suspended' || this.sfxVolume <= 0) return;

    const now = this.ctx.currentTime;
    
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(523.25, now); // C5
    osc1.frequency.setValueAtTime(783.99, now + 0.08); // G5

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(659.25, now + 0.04); // E5
    osc2.frequency.setValueAtTime(1046.50, now + 0.12); // C6

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.sfxVolumeNode!);

    osc1.start(now);
    osc2.start(now + 0.04);

    osc1.stop(now + 0.32);
    osc2.stop(now + 0.32);
  }

  // Start Background Music Loop (procedural music scheduling)
  public startMusic() {
    this.init();
    if (this.isMusicPlaying) return;
    this.isMusicPlaying = true;

    // Resume context if suspended (browser security)
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    this.currentBeat = 0;
    this.scheduleNextBeats();
  }

  public stopMusic() {
    this.isMusicPlaying = false;
    if (this.musicSchedulerId) {
      clearTimeout(this.musicSchedulerId);
      this.musicSchedulerId = null;
    }
  }

  private mtof(note: number): number {
    return 440 * Math.pow(2, (note - 69) / 12);
  }

  private scheduleNextBeats() {
    if (!this.isMusicPlaying || !this.ctx) return;

    const tempoBPM = 110;
    const secondsPerBeat = 60 / tempoBPM;
    const eighthNoteDuration = secondsPerBeat / 2; // 0.27s approx

    const now = this.ctx.currentTime;

    // Schedule 8 steps of arpeggios
    const chordIndex = Math.floor(this.currentBeat / 8) % this.chords.length;
    const chord = this.chords[chordIndex];
    const beatIndex = this.currentBeat % 8;

    // Bass note on the downbeat of chord changes
    if (beatIndex === 0) {
      this.playSynthBass(chord.root - 12, now, secondsPerBeat * 4);
      this.playSynthPad(chord.notes, now, secondsPerBeat * 4);
    }

    // Dynamic arpeggiator patterns for the cozy plaza vibe
    let noteIndex = 0;
    if (beatIndex === 0) noteIndex = 0;
    else if (beatIndex === 1) noteIndex = 1;
    else if (beatIndex === 2) noteIndex = 2;
    else if (beatIndex === 3) noteIndex = 3;
    else if (beatIndex === 4) noteIndex = 2;
    else if (beatIndex === 5) noteIndex = 1;
    else if (beatIndex === 6) noteIndex = 3;
    else if (beatIndex === 7) noteIndex = 2;

    const melodyNote = chord.notes[noteIndex];
    
    // Play light synth lead arpeggio
    this.playSynthArp(melodyNote, now, eighthNoteDuration);

    // Play light hi-hat / percussion click
    if (beatIndex % 2 === 0) {
      this.playHihat(now);
    }

    this.currentBeat++;

    // Check back in 1 beat duration to schedule more notes
    this.musicSchedulerId = setTimeout(() => {
      this.scheduleNextBeats();
    }, eighthNoteDuration * 1000);
  }

  // Instrument: Deep Warm Synth Bass
  private playSynthBass(note: number, time: number, duration: number) {
    if (!this.ctx || !this.musicVolumeNode || this.musicVolume <= 0) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(this.mtof(note), time);
    
    gain.gain.setValueAtTime(0.0, time);
    gain.gain.linearRampToValueAtTime(0.18, time + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration - 0.05);

    osc.connect(gain);
    gain.connect(this.musicVolumeNode);

    osc.start(time);
    osc.stop(time + duration);
  }

  // Instrument: Cozy Ambient Pad (chords)
  private playSynthPad(notes: number[], time: number, duration: number) {
    if (!this.ctx || !this.musicVolumeNode || this.musicVolume <= 0) return;

    notes.forEach((note) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(this.mtof(note), time);

      gain.gain.setValueAtTime(0.0, time);
      gain.gain.linearRampToValueAtTime(0.03, time + 0.8); // slow attack
      gain.gain.exponentialRampToValueAtTime(0.001, time + duration - 0.1);

      osc.connect(gain);
      gain.connect(this.musicVolumeNode!);

      osc.start(time);
      osc.stop(time + duration);
    });
  }

  // Instrument: Chime-like Arpeggiator Lead
  private playSynthArp(note: number, time: number, duration: number) {
    if (!this.ctx || !this.musicVolumeNode || this.musicVolume <= 0) return;

    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    // Soft square wave for 8-bit aesthetic
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(this.mtof(note + 12), time); // Up one octave

    // Sine wave overlay
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(this.mtof(note + 24), time); // Up two octaves

    gain.gain.setValueAtTime(0.0, time);
    gain.gain.linearRampToValueAtTime(0.06, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration - 0.02);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.musicVolumeNode);

    osc.start(time);
    osc2.start(time);
    osc.stop(time + duration);
    osc2.stop(time + duration);
  }

  // Instrument: White Noise Hi-Hat Click
  private playHihat(time: number) {
    if (!this.ctx || !this.musicVolumeNode || this.musicVolume <= 0) return;

    const duration = 0.04;
    const bufferSize = this.ctx.sampleRate * duration;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(8000, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.008, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicVolumeNode);

    noise.start(time);
    noise.stop(time + duration + 0.01);
  }
}

export const gameAudio = new AudioEngine();
