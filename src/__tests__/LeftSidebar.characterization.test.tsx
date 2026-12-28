// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LeftSidebar } from "../components/LeftSidebar";
import { createStore } from "../state/createStore";
import { initialAudioState } from "../state/audioStore";
import type { AudioTelemetry, SceneObject3D } from "../types/studio";
import { makeConfig } from "./helpers/fixtures";
import { serializeDom } from "./helpers/domSnapshot";

/**
 * Characterization of LeftSidebar (Piano v9 M5, TD-042), recorded BEFORE the complexity split.
 * DOM snapshots for every contextual panel + interaction wiring. Never update in the refactor.
 */
type Props = React.ComponentProps<typeof LeftSidebar>;

function baseProps(over: Partial<Props> = {}): Props {
  return {
    config: makeConfig({ scene: "ribbons" }),
    onChange: vi.fn(),
    onMediaFile: vi.fn(),
    onToggleWebcam: vi.fn(),
    webcamActive: false,
    mediaLabel: null,
    onClearMedia: vi.fn(),
    onModelFile: vi.fn(),
    modelLabel: "Default",
    onResetModel: vi.fn(),
    animationClips: [],
    activeClipIndex: 0,
    onSelectClip: vi.fn(),
    sceneObjects: [],
    onSceneObjectsChange: vi.fn(),
    audioMode: "off",
    audioLabel: null,
    audioLevel: 0,
    onToggleAudioMic: vi.fn(),
    onAudioFile: vi.fn(),
    onStopAudio: vi.fn(),
    ...over,
  };
}

function setup(over: Partial<Props> = {}) {
  const props = baseProps(over);
  const user = userEvent.setup();
  const utils = render(<LeftSidebar {...props} />);
  return { props, user, ...utils };
}

const dom = () => serializeDom(document.body);

/** The 3D scene builder is lazy-loaded: wait until its Suspense fallback is gone before snapshotting. */
const panelLoaded = () =>
  waitFor(() =>
    expect(
      document.querySelector('[data-testid="scene-builder-fallback"]'),
    ).toBeNull(),
  );

const telemetry = (over: Partial<AudioTelemetry> = {}): AudioTelemetry => ({
  bass: 0.4,
  mid: 0.3,
  treble: 0.2,
  level: 0.5,
  bpm: 127.6,
  beat: true,
  beatPulse: 0.8,
  spectrum: Array.from({ length: 20 }, (_, i) => (i % 7) / 7),
  currentTime: 12.34,
  duration: 200.6,
  paused: false,
  volume: 0.65,
  ...over,
});

const OBJECTS: SceneObject3D[] = [
  {
    id: "o1",
    name: "Cube",
    kind: "box",
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color: "#ff00ff",
  } as SceneObject3D,
];

afterEach(cleanup);

describe("LeftSidebar characterization: DOM per state", () => {
  it("scene list: default, and each contextual scene", async () => {
    setup();
    expect(dom()).toMatchSnapshot("ribbons");
    cleanup();
    setup({
      config: makeConfig({ scene: "kinetic_text", kineticText: "HELLO" }),
    });
    expect(dom()).toMatchSnapshot("kinetic_text");
    cleanup();
    setup({
      config: makeConfig({ scene: "humanoid_3d" }),
      animationClips: ["Idle", "Run"],
      activeClipIndex: 1,
    });
    await panelLoaded();
    expect(dom()).toMatchSnapshot("humanoid_3d");
    cleanup();
    setup({
      config: makeConfig({ scene: "model_3d" }),
      sceneObjects: OBJECTS,
      modelLabel: "robot.glb",
    });
    await panelLoaded();
    expect(dom()).toMatchSnapshot("model_3d");
  });

  it("media panel: empty, label + video (paused / playing), webcam modes", () => {
    setup({ config: makeConfig({ scene: "media_upload" }) });
    expect(dom()).toMatchSnapshot("media-empty");
    cleanup();
    setup({
      config: makeConfig({ scene: "media_upload" }),
      mediaLabel: "clip.mp4",
      videoInfo: { duration: 30.25, currentTime: 4.5, paused: true },
    });
    expect(dom()).toMatchSnapshot("media-video-paused");
    cleanup();
    setup({
      config: makeConfig({ scene: "media_upload" }),
      mediaLabel: "clip.mp4",
      videoInfo: { duration: 30.25, currentTime: 4.5, paused: false },
    });
    expect(dom()).toMatchSnapshot("media-video-playing");
    cleanup();
    setup({
      config: makeConfig({ scene: "media_upload" }),
      videoInfo: { duration: 0, currentTime: 0, paused: true },
    });
    expect(dom()).toMatchSnapshot("media-video-zero-duration");
    cleanup();
    // webcam active on a non-media scene still shows the panel
    setup({ webcamActive: true });
    expect(dom()).toMatchSnapshot("webcam-no-mode-handler");
    cleanup();
    for (const mode of ["off", "silhouette", "mocap"] as const) {
      setup({
        webcamActive: true,
        webcamVisionMode: mode,
        onChangeWebcamVisionMode: vi.fn(),
        onRecalibrateWebcamBg: vi.fn(),
        webcamSensitivity: 0.6,
      });
      expect(dom()).toMatchSnapshot(`webcam-${mode}`);
      cleanup();
    }
    setup({
      webcamActive: true,
      webcamVisionMode: "mocap",
      onChangeWebcamVisionMode: vi.fn(),
    });
    expect(dom()).toMatchSnapshot("webcam-mocap-no-recalibrate");
  });

  it("audio panel: off, mic, file (playing/paused), levels, label", () => {
    setup();
    expect(dom()).toMatchSnapshot("off");
    cleanup();
    setup({ audioMode: "mic", audioLevel: 0.37, audioLabel: "Mic 1" });
    expect(dom()).toMatchSnapshot("mic-static-level");
    cleanup();
    setup({
      audioMode: "mic",
      audioTelemetry: telemetry({ bpm: 0, beatPulse: 0.1, spectrum: [] }),
      onAudioTapTempo: vi.fn(),
    });
    expect(dom()).toMatchSnapshot("mic-telemetry-no-bpm-empty-spectrum");
    cleanup();
    setup({
      audioMode: "mic",
      audioTelemetry: telemetry(),
      onAudioTapTempo: vi.fn(),
    });
    expect(dom()).toMatchSnapshot("mic-telemetry-beat");
    cleanup();
    setup({
      audioMode: "file",
      audioLabel: "song.mp3",
      audioTelemetry: telemetry({ paused: true }),
      onAudioTapTempo: vi.fn(),
    });
    expect(dom()).toMatchSnapshot("file-paused");
    cleanup();
    setup({ audioMode: "file", audioTelemetry: telemetry({ duration: 0 }) });
    expect(dom()).toMatchSnapshot("file-zero-duration");
    cleanup();
    setup({ audioMode: "file", audioTelemetry: telemetry() });
    expect(dom()).toMatchSnapshot("file-playing");
  });

  it("audio level store drives only the meter", () => {
    const store = createStore({ ...initialAudioState(), level: 0.2 });
    setup({ audioMode: "mic", audioLevelStore: store });
    expect(screen.getByTestId("audio-level-bar").style.width).toBe("20%");
    act(() => store.setState({ level: 0.81 }));
    expect(screen.getByTestId("audio-level-bar").style.width).toBe("81%");
    expect(dom()).toMatchSnapshot();
  });

  it("midi panel: absent, offline, connected (empty / learning / mappings + devices)", () => {
    setup();
    expect(dom()).toMatchSnapshot("absent");
    cleanup();
    setup({ onConnectMidi: vi.fn() });
    expect(dom()).toMatchSnapshot("offline");
    cleanup();
    setup({ onConnectMidi: vi.fn(), midiConnected: true });
    expect(dom()).toMatchSnapshot("connected-empty");
    cleanup();
    setup({
      onConnectMidi: vi.fn(),
      midiConnected: true,
      midiLearningTarget: "glitch",
    });
    expect(dom()).toMatchSnapshot("connected-learning");
    cleanup();
    setup({
      onConnectMidi: vi.fn(),
      midiConnected: true,
      midiInputs: ["Launchpad", "Korg"],
      midiMappings: [
        { id: "m1", cc: 21, channel: 1, target: "bloom", min: 0, max: 1 },
        { id: "m2", cc: 7, channel: 1, target: "speed", min: 0, max: 2 },
      ],
    });
    expect(dom()).toMatchSnapshot("connected-mappings");
  });
});

describe("LeftSidebar characterization: wiring", () => {
  it("every control forwards the exact payload", async () => {
    const onChangeWebcamVisionMode = vi.fn();
    const onChangeWebcamSensitivity = vi.fn();
    const onRecalibrateWebcamBg = vi.fn();
    const onVideoTogglePlay = vi.fn();
    const onVideoSeek = vi.fn();
    const { props, user } = setup({
      config: makeConfig({ scene: "media_upload" }),
      webcamActive: true,
      webcamVisionMode: "silhouette",
      onChangeWebcamVisionMode,
      onChangeWebcamSensitivity,
      onRecalibrateWebcamBg,
      mediaLabel: "a.png",
      videoInfo: { duration: 10, currentTime: 2, paused: true },
      onVideoTogglePlay,
      onVideoSeek,
    });
    await user.click(screen.getByRole("button", { name: "Raw" }));
    await user.click(screen.getByRole("button", { name: "3D MoCap" }));
    expect(onChangeWebcamVisionMode.mock.calls).toEqual([["off"], ["mocap"]]);
    await user.click(screen.getByRole("button", { name: /Ricalibra/ }));
    expect(onRecalibrateWebcamBg).toHaveBeenCalledTimes(1);
    const sliders = screen.getAllByRole("slider");
    act(() => {
      const sens = sliders[0] as HTMLInputElement;
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(sens, "0.8");
      sens.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onChangeWebcamSensitivity).toHaveBeenCalledWith(0.8);
    await user.click(screen.getByRole("button", { name: /Play|Riproduci/ }));
    expect(onVideoTogglePlay).toHaveBeenCalledTimes(1);
    act(() => {
      const seek = sliders[1] as HTMLInputElement;
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(seek, "5.5");
      seek.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onVideoSeek).toHaveBeenCalledWith(5.5);
    await user.click(screen.getByRole("button", { name: /Rimuovi/ }));
    expect(props.onClearMedia).toHaveBeenCalledTimes(1);
  });

  it("audio file input, transport, seek and volume", async () => {
    const onAudioTogglePlay = vi.fn();
    const onAudioSeek = vi.fn();
    const onAudioVolume = vi.fn();
    const { props, user } = setup({
      audioMode: "file",
      audioTelemetry: telemetry(),
      onAudioTogglePlay,
      onAudioSeek,
      onAudioVolume,
    });
    const file = new File(["x"], "a.mp3", { type: "audio/mpeg" });
    await user.upload(
      document.querySelector(
        'input[type="file"][accept="audio/*"]',
      ) as HTMLInputElement,
      file,
    );
    expect(props.onAudioFile).toHaveBeenCalledWith(file);
    await user.click(screen.getByRole("button", { name: /MP3\/WAV/ }));
    await user.click(screen.getByRole("button", { name: /Pausa|Pause/ }));
    expect(onAudioTogglePlay).toHaveBeenCalledTimes(1);
    const [seek, vol] = screen.getAllByRole("slider") as HTMLInputElement[];
    const setValue = (el: HTMLInputElement, v: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )!.set!.call(el, v);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
    setValue(seek, "50");
    setValue(vol, "0.3");
    expect(onAudioSeek).toHaveBeenCalledWith(50);
    expect(onAudioVolume).toHaveBeenCalledWith(0.3);
  });

  it("midi: learn / cancel / remove and the scene panel callbacks", async () => {
    const onStartMidiLearn = vi.fn();
    const onCancelMidiLearn = vi.fn();
    const onRemoveMidiMapping = vi.fn();
    const first = setup({
      onConnectMidi: vi.fn(),
      midiConnected: true,
      onStartMidiLearn,
      onCancelMidiLearn,
      midiMappings: [
        { id: "m9", cc: 5, channel: 1, target: "trails", min: 0, max: 1 },
      ],
      onRemoveMidiMapping,
    });
    await first.user.click(screen.getByRole("button", { name: "Learn" }));
    expect(onStartMidiLearn).toHaveBeenLastCalledWith("bloom");
    await first.user.click(
      screen.getByRole("button", { name: /Rimuovi mappatura/ }),
    );
    expect(onRemoveMidiMapping).toHaveBeenCalledWith("m9");
    cleanup();
    const second = setup({
      onConnectMidi: vi.fn(),
      midiConnected: true,
      midiLearningTarget: "speed",
      onStartMidiLearn,
      onCancelMidiLearn,
    });
    await second.user.click(
      screen
        .getAllByRole("button")
        .find((b) => b.className.includes("animate-pulse"))!,
    );
    expect(onCancelMidiLearn).toHaveBeenCalledTimes(1);
  });

  it("scene selection and kinetic text", async () => {
    const { props, user } = setup({
      config: makeConfig({ scene: "kinetic_text", kineticText: "" }),
    });
    await user.type(screen.getByPlaceholderText("Scrivi parola..."), "Z");
    expect(props.onChange).toHaveBeenLastCalledWith({ kineticText: "Z" });
    const pressed = screen
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-pressed") === "true");
    expect(pressed).toHaveLength(1);
  });
});
