import { createStore, type Store } from './createStore';

/**
 * Playback of the scene sequence on the preview (TD-068, slice per ADR-008). Read by the Project tab
 * only: `time` changes on every animation frame while it plays. No project data lives here.
 */
export interface SequencePlaybackState {
  /** `loading`: on-demand chunks or a running export; the preview still shows the open scene. */
  status: 'idle' | 'loading' | 'playing';
  /** Seconds from the start of the sequence. */
  time: number;
  /** Scene on screen (the outgoing one during a dissolve). */
  sceneIndex: number;
}

export interface SequenceSlice {
  store: Store<SequencePlaybackState>;
  setLoading(): void;
  setFrame(time: number, sceneIndex: number): void;
  reset(): void;
}

const IDLE: SequencePlaybackState = { status: 'idle', time: 0, sceneIndex: 0 };

export function createSequenceSlice(): SequenceSlice {
  const store = createStore<SequencePlaybackState>({ ...IDLE });
  return {
    store,
    setLoading: () => store.setState({ ...IDLE, status: 'loading' }),
    setFrame: (time, sceneIndex) => store.setState({ status: 'playing', time, sceneIndex }),
    reset: () => store.setState(IDLE),
  };
}
