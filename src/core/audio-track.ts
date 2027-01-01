export interface AudioTrack {
  /** Audio file (mp3, wav, m4a, ogg, flac...). */
  path: string;
  /** When playback starts in the video (seconds). */
  start?: number;
  /** Seconds to skip at the beginning of the audio file. */
  offset?: number;
  /** 1 = original volume. */
  volume?: number;
  fadeIn?: number;
  fadeOut?: number;
  /** Repeat if the music is shorter than the video. */
  loop?: boolean;
  /**
   * Volume over the video's time: `[seconds, volume]` keys, linear in between, held before the first and after the last key.
   * It multiplies `volume`, so one continuous track can swell around a logo and drop back, with no restart.
   */
  envelope?: [number, number][];
}
