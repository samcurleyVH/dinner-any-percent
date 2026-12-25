let audio: AudioContext | null = null;

/** Three soft two-tone rings, for a background timer that has come due. Silent if Chrome blocks sound. */
export function chime(): void {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    for (let ring = 0; ring < 3; ring += 1) {
      for (const [offset, frequency] of [[0, 880], [0.16, 1174.7]] as const) {
        const at = audio.currentTime + ring * 0.7 + offset;
        const tone = audio.createOscillator();
        const volume = audio.createGain();
        tone.frequency.value = frequency;
        volume.gain.setValueAtTime(0.0001, at);
        volume.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
        volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.45);
        tone.connect(volume).connect(audio.destination);
        tone.start(at);
        tone.stop(at + 0.5);
      }
    }
  } catch {
    // The banner on screen is the real signal.
  }
}
