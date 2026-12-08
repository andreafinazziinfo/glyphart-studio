/**
 * The only symbols of `mediabunny` the app uses. `exportCodecs.ts` imports THIS module dynamically:
 * importing the package namespace directly would defeat tree-shaking (chunk 250 kB -> 767 kB).
 */
export {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';
