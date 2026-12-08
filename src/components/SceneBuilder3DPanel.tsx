import React, { useMemo, useRef, useState } from 'react';
import {
  Box,
  Circle,
  Copy,
  Disc,
  Eye,
  EyeOff,
  Film,
  Grid3x3,
  Hexagon,
  Layers,
  Lock,
  Mic,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Unlock,
  Upload,
  User,
} from 'lucide-react';
import {
  HumanoidPoseId,
  HumanoidPoseState,
  PrimitiveKind,
  SceneObject3D,
} from '../types/studio';
import { useI18n } from '../i18n/i18n';

export interface SceneBuilder3DPanelProps {
  modelLabel: string;
  onModelFile: (file: File) => void;
  onResetModel: () => void;
  animationClips?: string[];
  activeClipIndex?: number;
  onSelectClip?: (index: number) => void;
  pose: HumanoidPoseState;
  onPoseChange: (patch: Partial<HumanoidPoseState>) => void;
  sceneObjects: SceneObject3D[];
  onSceneObjectsChange: (objects: SceneObject3D[]) => void;
  pbrEnvironment?: boolean;
  vrmLipSync?: boolean;
  onTogglePbr?: (v: boolean) => void;
  onToggleLipSync?: (v: boolean) => void;
}

const POSE_PRESETS: { id: HumanoidPoseId; label: string }[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'levitate', label: 'Levitate' },
  { id: 'tpose', label: 'T-Pose' },
  { id: 'wave', label: 'Wave' },
  { id: 'meditate', label: 'Meditate' },
];

const PRIMITIVE_OPTIONS: {
  kind: PrimitiveKind;
  label: string;
  defaultColor: string;
  icon: React.ReactNode;
}[] = [
  { kind: 'sphere', label: 'Sphere', defaultColor: '#38bdf8', icon: <Circle className="w-3 h-3" /> },
  { kind: 'capsule', label: 'Capsule', defaultColor: '#818cf8', icon: <Layers className="w-3 h-3" /> },
  { kind: 'torus', label: 'Torus', defaultColor: '#a855f7', icon: <Disc className="w-3 h-3" /> },
  { kind: 'box', label: 'Box', defaultColor: '#e2e8f0', icon: <Box className="w-3 h-3" /> },
  {
    kind: 'octahedron',
    label: 'Octahedron',
    defaultColor: '#c084fc',
    icon: <Hexagon className="w-3 h-3" />,
  },
  { kind: 'ring', label: 'Ring', defaultColor: '#38bdf8', icon: <Sparkles className="w-3 h-3" /> },
  // text3d: label from the catalogue (`builder.text3d`), see primitiveLabel()
  { kind: 'text3d', label: 'Text 3D', defaultColor: '#38bdf8', icon: <Type className="w-3 h-3" /> },
];

const QUICK_SWATCHES = ['#38bdf8', '#a855f7', '#ffffff', '#60a5fa', '#c084fc', '#22d3ee'];

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

function radToDeg(rad: number): number {
  return Math.max(-180, Math.min(180, Math.round(rad * RAD_TO_DEG)));
}

function degToRad(deg: number): number {
  return Number((deg * DEG_TO_RAD).toFixed(4));
}

interface CompactSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display?: string;
  accent?: 'sky' | 'purple';
  onChange: (value: number) => void;
}

const CompactSlider: React.FC<CompactSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  display,
  accent = 'sky',
  onChange,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11px] leading-none">
      <span className="text-white/70">{label}</span>
      <span
        className={`font-mono tabular-nums text-[10px] ${
          accent === 'purple' ? 'text-purple-300' : 'text-sky-300'
        }`}
      >
        {display ?? value.toFixed(step < 1 ? 2 : 0)}
      </span>
    </div>
    <input
      type="range"
      aria-label={label}
      aria-valuetext={display ?? value.toFixed(step < 1 ? 2 : 0)}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="studio-slider"
    />
  </div>
);

interface ToggleRowProps {
  label: string;
  subtitle?: string;
  checked: boolean;
  accent?: 'sky' | 'purple';
  icon: React.ReactNode;
  disabled?: boolean;
  onToggle: () => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({
  label,
  subtitle,
  checked,
  accent = 'purple',
  icon,
  disabled = false,
  onToggle,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={onToggle}
    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/70 border border-white/10 transition-colors ${
      disabled ? 'opacity-50 cursor-not-allowed' : 'hover:bg-white/[0.05]'
    }`}
  >
    <span className="flex items-center gap-1.5 min-w-0 text-left">
      <span
        className={`shrink-0 ${
          checked
            ? accent === 'sky'
              ? 'text-sky-400'
              : 'text-purple-400'
            : 'text-glyph-muted'
        }`}
      >
        {icon}
      </span>
      <span className="truncate text-[11px] text-white/85">
        {label}
        {subtitle && <span className="ml-1 font-mono text-[9.5px] text-glyph-muted">{subtitle}</span>}
      </span>
    </span>
    <span
      className={`w-8 h-4 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
        checked
          ? accent === 'sky'
            ? 'bg-sky-500 justify-end'
            : 'bg-purple-500 justify-end'
          : 'bg-white/15 justify-start'
      }`}
    >
      <span className="w-3 h-3 rounded-full bg-white shadow" />
    </span>
  </button>
);

export const SceneBuilder3DPanel: React.FC<SceneBuilder3DPanelProps> = ({
  modelLabel,
  onModelFile,
  onResetModel,
  animationClips = [],
  activeClipIndex = -1,
  onSelectClip,
  pose,
  onPoseChange,
  sceneObjects,
  onSceneObjectsChange,
  pbrEnvironment = true,
  vrmLipSync = true,
  onTogglePbr,
  onToggleLipSync,
}) => {
  const { t } = useI18n();
  const primitiveLabel = (p: { kind: PrimitiveKind; label: string }) => (p.kind === 'text3d' ? t('builder.text3d') : p.label);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const idCounterRef = useRef(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [uniformScale, setUniformScale] = useState<boolean>(true);

  const selectedObject = useMemo(
    () => sceneObjects.find((obj) => obj.id === selectedId) ?? null,
    [sceneObjects, selectedId]
  );

  const nextUniqueId = (kind: PrimitiveKind) => {
    idCounterRef.current += 1;
    return `obj_${kind}_${sceneObjects.length + 1}_${idCounterRef.current}`;
  };

  const handleAddPrimitive = (kind: PrimitiveKind) => {
    const meta = PRIMITIVE_OPTIONS.find((p) => p.kind === kind)!;
    const count = sceneObjects.length;
    const angle = count * 1.15;
    const radius = kind === 'ring' || kind === 'text3d' ? 0 : 1.05;

    const newObj: SceneObject3D = {
      id: nextUniqueId(kind),
      name: `${primitiveLabel(meta)} ${count + 1}`,
      kind,
      position:
        kind === 'text3d'
          ? [0, Number((0.2 + (count % 3) * 0.25).toFixed(2)), 0.85]
          : [
              Number((Math.cos(angle) * radius).toFixed(2)),
              Number((Math.sin(count * 0.8) * 0.45).toFixed(2)),
              Number((Math.sin(angle) * radius).toFixed(2)),
            ],
      rotation: kind === 'ring' ? [Math.PI * 0.45, 0.2, 0] : [0, 0, 0],
      scale: [1, 1, 1],
      color: meta.defaultColor,
      emissive: kind === 'ring' || kind === 'octahedron' || kind === 'text3d',
      text: kind === 'text3d' ? 'GLYPH' : undefined,
      roughness: kind === 'text3d' ? 0.2 : 0.25,
      metalness: kind === 'text3d' ? 0.75 : 0.65,
      wireframe: false,
      visible: true,
      autoSpin: 0,
    };

    onSceneObjectsChange([...sceneObjects, newObj]);
    setSelectedId(newObj.id);
  };

  const handleUpdateObject = (id: string, patch: Partial<SceneObject3D>) => {
    onSceneObjectsChange(
      sceneObjects.map((obj) => (obj.id === id ? { ...obj, ...patch } : obj))
    );
  };

  const handleUpdateSelected = (patch: Partial<SceneObject3D>) => {
    if (!selectedObject) return;
    handleUpdateObject(selectedObject.id, patch);
  };

  const handleToggleVisible = (obj: SceneObject3D) => {
    handleUpdateObject(obj.id, { visible: !(obj.visible ?? true) });
  };

  const handleDuplicateObject = (obj: SceneObject3D) => {
    const duplicate: SceneObject3D = {
      ...obj,
      id: nextUniqueId(obj.kind),
      name: `${obj.name} Copy`,
      position: [
        Number(Math.min(2.5, obj.position[0] + 0.25).toFixed(2)),
        obj.position[1],
        obj.position[2],
      ],
      rotation: [...obj.rotation] as [number, number, number],
      scale: [...obj.scale] as [number, number, number],
    };
    onSceneObjectsChange([...sceneObjects, duplicate]);
    setSelectedId(duplicate.id);
  };

  const handleDeleteObject = (id: string) => {
    onSceneObjectsChange(sceneObjects.filter((obj) => obj.id !== id));
    if (selectedId === id) {
      setSelectedId(null);
    }
  };

  const handleClearScene = () => {
    onSceneObjectsChange([]);
    setSelectedId(null);
  };

  const handleResetPose = () => {
    onPoseChange({
      preset: 'idle',
      headYaw: 0,
      armsRaise: 0,
      torsoTwist: 0,
      haloSpeed: 1.0,
      cameraFov: 36,
      lightAngle: 0.8,
      depthFog: 0.2,
    });
  };

  return (
    <div className="bg-black text-xs text-white rounded-xl border border-white/10 divide-y divide-white/10 overflow-hidden">
      {/* 1. Model Loader & Embedded Animation Clips */}
      <div className="p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-sky-300">
            <Box className="w-3.5 h-3.5 text-sky-400" />
            3D Model & VRM
          </span>
          <button
            type="button"
            onClick={onResetModel}
            title="Reset to default Cyber-Humanoid"
            className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.04] hover:bg-sky-500/20 border border-white/10 hover:border-sky-400/40 text-[10px] font-mono text-white/70 hover:text-sky-200 transition-colors"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Reset</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".vrm,.glb,.gltf,.obj"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onModelFile(file);
            e.target.value = '';
          }}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full py-2 px-3 rounded-lg bg-gradient-to-r from-sky-500/20 to-purple-500/20 hover:from-sky-500/30 hover:to-purple-500/30 border border-sky-400/35 text-xs font-medium text-white flex items-center justify-center gap-2 transition-all"
        >
          <Upload className="w-3.5 h-3.5 text-sky-300" />
          <span>Upload .VRM / .GLB / .GLTF / .OBJ</span>
        </button>

        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/10">
          <span className="font-mono text-[10px] text-sky-200 truncate" title={modelLabel}>
            {modelLabel}
          </span>
          <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/25 shrink-0">
            ACTIVE
          </span>
        </div>

        {animationClips.length > 0 && onSelectClip && (
          <div className="space-y-1 pt-0.5">
            <label htmlFor="sb-anim-clip" className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-purple-300">
              <Film className="w-3 h-3 text-purple-400" />
              <span>Animation Clip ({animationClips.length})</span>
            </label>
            <select
              id="sb-anim-clip"
              value={activeClipIndex}
              onChange={(e) => onSelectClip(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-purple-400/40 text-xs font-mono text-white focus:outline-none focus:border-sky-400"
            >
              <option value={-1}>Manual Pose (No Clip)</option>
              {animationClips.map((clipName, idx) => (
                <option key={`${clipName}_${idx}`} value={idx}>
                  {idx + 1}. {clipName}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* 2. Humanoid Pose Presets & Rig / Camera / 3D Lighting */}
      <div className="p-3 space-y-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-purple-300">
            <User className="w-3.5 h-3.5 text-purple-400" />
            Humanoid Pose & Rig
          </span>
          <button
            type="button"
            onClick={handleResetPose}
            title="Reset Pose Sliders"
            className="text-[10px] font-mono text-glyph-muted hover:text-sky-300 transition-colors"
          >
            Default
          </button>
        </div>

        <div className="grid grid-cols-5 gap-1">
          {POSE_PRESETS.map((preset) => {
            const active = pose.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => onPoseChange({ preset: preset.id })}
                className={`py-1.5 px-1 rounded-lg font-mono text-[10px] border transition-all truncate ${
                  active
                    ? 'bg-purple-500/25 border-purple-400/60 text-white shadow-[0_0_12px_rgba(168,85,247,0.25)]'
                    : 'bg-white/[0.03] border-white/10 text-white/60 hover:text-white hover:border-white/20'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5 pt-0.5">
          <CompactSlider
            label="Head Yaw"
            value={pose.headYaw}
            min={-1}
            max={1}
            step={0.05}
            onChange={(headYaw) => onPoseChange({ headYaw })}
          />
          <CompactSlider
            label="Arms Raise"
            value={pose.armsRaise}
            min={-1}
            max={1.5}
            step={0.05}
            onChange={(armsRaise) => onPoseChange({ armsRaise })}
          />
          <CompactSlider
            label="Torso Twist"
            value={pose.torsoTwist}
            min={-1}
            max={1}
            step={0.05}
            onChange={(torsoTwist) => onPoseChange({ torsoTwist })}
          />
          <CompactSlider
            label="Halo Speed"
            value={pose.haloSpeed}
            min={0}
            max={3}
            step={0.05}
            display={`${pose.haloSpeed.toFixed(2)}x`}
            accent="purple"
            onChange={(haloSpeed) => onPoseChange({ haloSpeed })}
          />
          <CompactSlider
            label="Camera FOV"
            value={pose.cameraFov}
            min={22}
            max={65}
            step={1}
            display={`${Math.round(pose.cameraFov)}°`}
            onChange={(cameraFov) => onPoseChange({ cameraFov })}
          />
          <CompactSlider
            label="Light Angle"
            value={pose.lightAngle}
            min={0}
            max={6.28}
            step={0.05}
            display={`${Math.round((pose.lightAngle * 180) / Math.PI)}°`}
            accent="purple"
            onChange={(lightAngle) => onPoseChange({ lightAngle })}
          />
          <CompactSlider
            label="Depth Fog"
            value={pose.depthFog}
            min={0}
            max={1}
            step={0.02}
            display={`${Math.round(pose.depthFog * 100)}%`}
            onChange={(depthFog) => onPoseChange({ depthFog })}
          />
        </div>

        {/* 3D Studio Pro Lighting & VRM Expression Toggles */}
        <div className="pt-2 border-t border-white/10 space-y-1.5">
          <ToggleRow
            label="PBR Studio IBL"
            subtitle="RoomEnv"
            checked={pbrEnvironment}
            accent="sky"
            icon={<Sun className="w-3 h-3" />}
            disabled={!onTogglePbr}
            onToggle={() => onTogglePbr?.(!pbrEnvironment)}
          />
          <ToggleRow
            label="VRM Lip-Sync & Blink"
            checked={vrmLipSync}
            accent="purple"
            icon={<Mic className="w-3 h-3" />}
            disabled={!onToggleLipSync}
            onToggle={() => onToggleLipSync?.(!vrmLipSync)}
          />
        </div>
      </div>

      {/* 3. No-Code 3D Primitive Builder & Scene Graph */}
      <div className="p-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-sky-300">
            <Sliders className="w-3.5 h-3.5 text-sky-400" />
            Scene Builder
          </span>
          <div className="flex items-center gap-1.5">
            {sceneObjects.length > 0 && (
              <button
                type="button"
                onClick={handleClearScene}
                title={t('builder.clearTitle')}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/25 text-[9.5px] font-mono text-rose-300 transition-colors"
              >
                <Trash2 className="w-2.5 h-2.5" />
                <span>{t('builder.clear')}</span>
              </button>
            )}
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/[0.05] text-white/65 border border-white/10">
              {sceneObjects.length} obj
            </span>
          </div>
        </div>

        {/* Add Primitive & 3D Text Buttons */}
        <div className="grid grid-cols-3 gap-1.5">
          {PRIMITIVE_OPTIONS.map((prim) => {
            const isText3D = prim.kind === 'text3d';
            return (
              <button
                key={prim.kind}
                type="button"
                onClick={() => handleAddPrimitive(prim.kind)}
                className={
                  isText3D
                    ? 'col-span-3 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-gradient-to-r from-sky-500/15 to-purple-500/15 hover:from-sky-500/25 hover:to-purple-500/25 border border-sky-400/35 text-[11px] font-medium text-sky-100 transition-all'
                    : 'flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-white/[0.03] hover:bg-sky-500/15 border border-white/10 hover:border-sky-400/40 text-[10.5px] text-white/80 hover:text-white transition-colors'
                }
              >
                <Plus className="w-2.5 h-2.5 text-sky-400 shrink-0" />
                {isText3D && <span className="text-purple-300 shrink-0">{prim.icon}</span>}
                <span className="truncate">{primitiveLabel(prim)}</span>
              </button>
            );
          })}
        </div>

        {/* Scene Graph List */}
        {sceneObjects.length > 0 ? (
          <div className="space-y-1 max-h-40 overflow-y-auto studio-scroll pr-0.5">
            {sceneObjects.map((obj) => {
              const isSelected = obj.id === selectedId;
              const isVisible = obj.visible ?? true;
              return (
                <div
                  key={obj.id}
                  role="group"
                  aria-label={t('builder.object', { name: obj.name })}
                  className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg border transition-colors ${
                    isSelected
                      ? 'bg-sky-500/15 border-sky-400/50 text-white'
                      : 'bg-white/[0.02] border-white/[0.08] text-white/75 hover:bg-white/[0.05]'
                  } ${!isVisible ? 'opacity-50' : ''}`}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedId(isSelected ? null : obj.id)}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer rounded"
                  >
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/30"
                      style={{
                        backgroundColor: obj.color,
                        boxShadow: obj.emissive ? `0 0 8px ${obj.color}` : undefined,
                      }}
                    />
                    <span className="truncate font-medium text-[11px]">{obj.name}</span>
                    <span className="font-mono text-[9px] uppercase text-glyph-muted shrink-0">
                      {obj.kind === 'text3d' ? '3D TXT' : obj.kind}
                    </span>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleVisible(obj);
                      }}
                      title={isVisible ? t('builder.hide', { name: obj.name }) : t('builder.show', { name: obj.name })}
                      aria-label={isVisible ? t('builder.hide', { name: obj.name }) : t('builder.show', { name: obj.name })}
                      className={`p-1 rounded transition-colors ${
                        isVisible
                          ? 'text-glyph-muted hover:text-sky-300 hover:bg-sky-500/10'
                          : 'text-glyph-muted hover:text-white/80 hover:bg-white/10'
                      }`}
                    >
                      {isVisible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDuplicateObject(obj);
                      }}
                      title={t('builder.duplicateNamed', { name: obj.name })}
                      aria-label={t('builder.duplicateNamed', { name: obj.name })}
                      className="p-1 rounded text-glyph-muted hover:text-purple-300 hover:bg-purple-500/10 transition-colors"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteObject(obj.id);
                      }}
                      title={t('builder.deleteNamed', { name: obj.name })}
                      aria-label={t('builder.deleteNamed', { name: obj.name })}
                      className="p-1 rounded text-glyph-muted hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-2.5 px-3 rounded-lg bg-white/[0.02] border border-dashed border-white/10 text-center text-[10.5px] font-mono text-glyph-muted">
            Add primitives or 3D text above to build your scene
          </div>
        )}

        {/* Selected Object Full Transform & PBR Material Inspector */}
        {selectedObject && (
          <div className="p-2.5 rounded-xl bg-white/[0.03] border border-purple-400/30 space-y-3">
            {/* Object Name & Actions */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 flex-1 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-purple-400 shrink-0" />
                  <input
                    type="text"
                    value={selectedObject.name}
                    maxLength={32}
                    onChange={(e) => handleUpdateSelected({ name: e.target.value })}
                    aria-label={t('builder.objectName')}
                    placeholder={t('builder.objectName')}
                    className="w-full px-2 py-1 rounded-md bg-black/80 border border-white/15 focus:border-sky-400 font-mono text-[11px] font-semibold text-white focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleDuplicateObject(selectedObject)}
                  title={t('builder.duplicate')}
                  aria-label={t('builder.duplicate')}
                  className="p-1.5 rounded-md bg-purple-500/15 hover:bg-purple-500/25 border border-purple-400/30 text-purple-300 transition-colors shrink-0"
                >
                  <Copy className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteObject(selectedObject.id)}
                  title={t('builder.delete')}
                  aria-label={t('builder.delete')}
                  className="p-1.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-300 transition-colors shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>

              {selectedObject.kind === 'text3d' && (
                <div className="space-y-1 pt-0.5">
                  <label htmlFor="sb-text3d" className="flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-sky-300">
                    <Type className="w-3 h-3" aria-hidden="true" />
                    <span>{t('builder.text3d')}</span>
                  </label>
                  <input
                    id="sb-text3d"
                    type="text"
                    value={selectedObject.text ?? ''}
                    maxLength={24}
                    onChange={(e) => handleUpdateSelected({ text: e.target.value })}
                    placeholder="GLYPH"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/80 border border-sky-400/35 focus:border-sky-400 font-mono text-xs text-white focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Position X / Y / Z */}
            <div className="space-y-2 pt-1 border-t border-white/10">
              <div className="text-[9.5px] font-mono uppercase tracking-wider text-glyph-muted">
                {t('builder.position')}
              </div>
              <CompactSlider
                label="Pos X"
                value={selectedObject.position[0]}
                min={-2.5}
                max={2.5}
                step={0.05}
                onChange={(x) =>
                  handleUpdateSelected({
                    position: [x, selectedObject.position[1], selectedObject.position[2]],
                  })
                }
              />
              <CompactSlider
                label="Pos Y"
                value={selectedObject.position[1]}
                min={-2.5}
                max={2.5}
                step={0.05}
                onChange={(y) =>
                  handleUpdateSelected({
                    position: [selectedObject.position[0], y, selectedObject.position[2]],
                  })
                }
              />
              <CompactSlider
                label="Pos Z"
                value={selectedObject.position[2]}
                min={-2.5}
                max={2.5}
                step={0.05}
                onChange={(z) =>
                  handleUpdateSelected({
                    position: [selectedObject.position[0], selectedObject.position[1], z],
                  })
                }
              />
            </div>

            {/* Rotation X / Y / Z (degrees -180..180 -> radians) */}
            <div className="space-y-2 pt-1 border-t border-white/10">
              <div className="text-[9.5px] font-mono uppercase tracking-wider text-glyph-muted">
                {t('builder.rotation')}
              </div>
              <CompactSlider
                label="Rot X"
                value={radToDeg(selectedObject.rotation[0])}
                min={-180}
                max={180}
                step={1}
                display={`${radToDeg(selectedObject.rotation[0])}°`}
                accent="purple"
                onChange={(deg) =>
                  handleUpdateSelected({
                    rotation: [
                      degToRad(deg),
                      selectedObject.rotation[1],
                      selectedObject.rotation[2],
                    ],
                  })
                }
              />
              <CompactSlider
                label="Rot Y"
                value={radToDeg(selectedObject.rotation[1])}
                min={-180}
                max={180}
                step={1}
                display={`${radToDeg(selectedObject.rotation[1])}°`}
                accent="purple"
                onChange={(deg) =>
                  handleUpdateSelected({
                    rotation: [
                      selectedObject.rotation[0],
                      degToRad(deg),
                      selectedObject.rotation[2],
                    ],
                  })
                }
              />
              <CompactSlider
                label="Rot Z"
                value={radToDeg(selectedObject.rotation[2])}
                min={-180}
                max={180}
                step={1}
                display={`${radToDeg(selectedObject.rotation[2])}°`}
                accent="purple"
                onChange={(deg) =>
                  handleUpdateSelected({
                    rotation: [
                      selectedObject.rotation[0],
                      selectedObject.rotation[1],
                      degToRad(deg),
                    ],
                  })
                }
              />
            </div>

            {/* Scale X / Y / Z with Uniform Lock Toggle */}
            <div className="space-y-2 pt-1 border-t border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-[9.5px] font-mono uppercase tracking-wider text-glyph-muted">
                  {t('builder.scale')}
                </span>
                <button
                  type="button"
                  onClick={() => setUniformScale((prev) => !prev)}
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-mono border transition-colors ${
                    uniformScale
                      ? 'bg-sky-500/15 border-sky-400/40 text-sky-300'
                      : 'bg-purple-500/15 border-purple-400/40 text-purple-300'
                  }`}
                >
                  {uniformScale ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                  <span>{uniformScale ? t('builder.uniform') : 'X / Y / Z'}</span>
                </button>
              </div>

              {uniformScale ? (
                <CompactSlider
                  label={t('builder.scale')}
                  value={selectedObject.scale[0]}
                  min={0.15}
                  max={3.0}
                  step={0.05}
                  display={`${selectedObject.scale[0].toFixed(2)}x`}
                  accent="purple"
                  onChange={(s) => handleUpdateSelected({ scale: [s, s, s] })}
                />
              ) : (
                <>
                  <CompactSlider
                    label={t('builder.scaleX')}
                    value={selectedObject.scale[0]}
                    min={0.15}
                    max={3.0}
                    step={0.05}
                    display={`${selectedObject.scale[0].toFixed(2)}x`}
                    onChange={(sx) =>
                      handleUpdateSelected({
                        scale: [sx, selectedObject.scale[1], selectedObject.scale[2]],
                      })
                    }
                  />
                  <CompactSlider
                    label={t('builder.scaleY')}
                    value={selectedObject.scale[1]}
                    min={0.15}
                    max={3.0}
                    step={0.05}
                    display={`${selectedObject.scale[1].toFixed(2)}x`}
                    onChange={(sy) =>
                      handleUpdateSelected({
                        scale: [selectedObject.scale[0], sy, selectedObject.scale[2]],
                      })
                    }
                  />
                  <CompactSlider
                    label={t('builder.scaleZ')}
                    value={selectedObject.scale[2]}
                    min={0.15}
                    max={3.0}
                    step={0.05}
                    display={`${selectedObject.scale[2].toFixed(2)}x`}
                    onChange={(sz) =>
                      handleUpdateSelected({
                        scale: [selectedObject.scale[0], selectedObject.scale[1], sz],
                      })
                    }
                  />
                </>
              )}
            </div>

            {/* PBR Material & Auto-Spin Controls */}
            <div className="pt-1 border-t border-white/10 space-y-2">
              <div className="text-[9.5px] font-mono uppercase tracking-wider text-glyph-muted">
                {t('builder.material')}
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-white/70">{t('builder.color')}</span>
                <div className="flex items-center gap-1.5">
                  {QUICK_SWATCHES.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      aria-pressed={selectedObject.color.toLowerCase() === swatch}
                      onClick={() => handleUpdateSelected({ color: swatch })}
                      title={swatch}
                      aria-label={t('builder.colorSwatch', { color: swatch })}
                      className={`w-4 h-4 rounded-full border transition-transform ${
                        selectedObject.color.toLowerCase() === swatch
                          ? 'border-white scale-110'
                          : 'border-white/25 hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch }}
                    />
                  ))}
                  <input aria-label={t('builder.selectedColor')}
                    type="color"
                    value={selectedObject.color}
                    onChange={(e) => handleUpdateSelected({ color: e.target.value })}
                    className="w-5 h-5 rounded bg-transparent border border-white/20 cursor-pointer p-0"
                    title={t('builder.customColor')}
                  />
                </div>
              </div>

              <CompactSlider
                label="Roughness"
                value={selectedObject.roughness ?? 0.25}
                min={0}
                max={1}
                step={0.02}
                onChange={(roughness) => handleUpdateSelected({ roughness })}
              />
              <CompactSlider
                label="Metalness"
                value={selectedObject.metalness ?? 0.65}
                min={0}
                max={1}
                step={0.02}
                accent="purple"
                onChange={(metalness) => handleUpdateSelected({ metalness })}
              />
              <CompactSlider
                label="Auto-Spin"
                value={selectedObject.autoSpin ?? 0}
                min={-3}
                max={3}
                step={0.1}
                display={`${(selectedObject.autoSpin ?? 0).toFixed(1)} rad/s`}
                onChange={(autoSpin) => handleUpdateSelected({ autoSpin })}
              />

              <div className="space-y-1.5 pt-0.5">
                <ToggleRow
                  label="Emissive Glow"
                  checked={selectedObject.emissive}
                  accent="purple"
                  icon={<Sparkles className="w-3 h-3" />}
                  onToggle={() => handleUpdateSelected({ emissive: !selectedObject.emissive })}
                />
                <ToggleRow
                  label="Wireframe"
                  checked={selectedObject.wireframe ?? false}
                  accent="sky"
                  icon={<Grid3x3 className="w-3 h-3" />}
                  onToggle={() =>
                    handleUpdateSelected({ wireframe: !(selectedObject.wireframe ?? false) })
                  }
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default SceneBuilder3DPanel;
