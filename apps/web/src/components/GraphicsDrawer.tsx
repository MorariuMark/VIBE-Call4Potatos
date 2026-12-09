import type {
  CameraPresetId,
  TimeOfDay,
  VisualFilterSettings,
} from '@valleyyield/shared';
import { useState } from 'react';
import type { AudioSettings } from '../audio/audioSettings.js';

interface GraphicsDrawerProps {
  filters: VisualFilterSettings;
  timeOfDay: TimeOfDay;
  lockToDay: boolean;
  rainstorm: boolean;
  isPlaying: boolean;
  activePreset: CameraPresetId;
  audioSettings: AudioSettings;
  onToggleFilter: (key: keyof VisualFilterSettings) => void;
  onChangeTimeOfDay: (mode: TimeOfDay) => void;
  onToggleLockToDay: () => void;
  onToggleRainstorm: () => void;
  onTogglePlay: () => void;
  onSelectPreset: (preset: CameraPresetId) => void;
  onChangeAudioSettings: (next: AudioSettings) => void;
}

const MOBILE_CAMERA_CHIPS: { id: CameraPresetId; label: string }[] = [
  { id: 'overview', label: 'Valley' },
  { id: 'plots', label: '3 Plots' },
  { id: 'farmer', label: 'Farmer' },
  { id: 'barn', label: 'Barn' },
  { id: 'forest', label: 'Forest' },
  { id: 'market', label: 'Market' },
];

export function GraphicsDrawer({
  filters,
  timeOfDay,
  lockToDay,
  rainstorm,
  isPlaying,
  activePreset,
  audioSettings,
  onToggleFilter,
  onChangeTimeOfDay,
  onToggleLockToDay,
  onToggleRainstorm,
  onTogglePlay,
  onSelectPreset,
  onChangeAudioSettings,
}: GraphicsDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div
      data-testid="graphics-drawer"
      className="pointer-events-auto absolute top-10 left-2 sm:top-[264px] sm:left-3 z-30 flex flex-col items-start gap-1.5 max-w-[276px] sm:max-w-[260px]"
    >
      <button
        type="button"
        data-testid="toggle-ctrl-btn"
        onClick={() => setIsOpen((v) => !v)}
        className="ctrl-panel pixel-font text-[9.5px] sm:text-[10px] px-2.5 py-1.5 hover:brightness-110 cursor-pointer flex items-center gap-1.5"
      >
        <span>⚙ CONTROLS</span>
        <span>{isOpen ? '▾' : '▸'}</span>
      </button>

      {isOpen && (
        <div
          data-testid="ctrl-body"
          className="ctrl-panel p-2.5 flex flex-col gap-2 w-[276px] sm:w-[260px]"
        >
          <div>
            <div className="pixel-font text-[8.5px] text-[#cfa97c] mb-1">TIME &amp; WEATHER</div>
            <div className="grid grid-cols-4 gap-1">
              {(['day', 'sunset', 'night'] as TimeOfDay[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  data-testid={`time-mode-${mode}`}
                  onClick={() => onChangeTimeOfDay(mode)}
                  className={`ctrl-btn pixel-font ${timeOfDay === mode ? 'active' : ''}`}
                >
                  {mode === 'day' ? '☀ Day' : mode === 'sunset' ? '🌇 Dusk' : '🌙 Night'}
                </button>
              ))}
              <button
                type="button"
                onClick={onToggleRainstorm}
                className={`ctrl-btn pixel-font ${rainstorm ? 'active' : ''}`}
              >
                🌧 Rain
              </button>
            </div>
            <button
              type="button"
              data-testid="lock-to-day-toggle"
              onClick={onToggleLockToDay}
              className={`ctrl-btn pixel-font w-full mt-1 ${lockToDay ? 'active' : ''}`}
            >
              {lockToDay ? '☀️ Lock to Day: ON (Auto Clock Paused)' : '🕒 Real-Time Clock: ON (Lock to Day)'}
            </button>
          </div>

          <div>
            <div className="pixel-font text-[8.5px] text-[#cfa97c] mb-1">
              VISUAL FILTERS
            </div>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                data-testid="filter-outlines"
                onClick={() => onToggleFilter('outlines')}
                className={`ctrl-btn pixel-font ${filters.outlines ? 'active' : ''}`}
              >
                Outlines
              </button>
              <button
                type="button"
                data-testid="filter-ps1"
                onClick={() => onToggleFilter('ps1Pixel')}
                className={`ctrl-btn pixel-font ${filters.ps1Pixel ? 'active' : ''}`}
              >
                PS1 Pixel
              </button>
              <button
                type="button"
                data-testid="filter-dof"
                onClick={() => onToggleFilter('dof')}
                className={`ctrl-btn pixel-font ${filters.dof ? 'active' : ''}`}
              >
                DoF
              </button>
              <button
                type="button"
                data-testid="filter-bloom"
                onClick={() => onToggleFilter('bloom')}
                className={`ctrl-btn pixel-font ${filters.bloom ? 'active' : ''}`}
              >
                Bloom
              </button>
              <button
                type="button"
                data-testid="filter-shadows"
                onClick={() => onToggleFilter('shadows')}
                className={`ctrl-btn pixel-font ${filters.shadows ? 'active' : ''}`}
              >
                Shadows
              </button>
              <button
                type="button"
                data-testid="filter-hud"
                onClick={() => onToggleFilter('hud')}
                className={`ctrl-btn pixel-font ${filters.hud ? 'active' : ''}`}
              >
                HUD
              </button>
            </div>
          </div>

          <div className="sm:hidden">
            <div className="pixel-font text-[8.5px] text-[#cfa97c] mb-1">ZONE CAMERAS</div>
            <div className="grid grid-cols-3 gap-1">
              {MOBILE_CAMERA_CHIPS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectPreset(c.id)}
                  className={`ctrl-btn pixel-font ${activePreset === c.id ? 'active' : ''}`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-[#4a3120] pt-1.5 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="pixel-font text-[8.5px] text-[#cfa97c]">AUDIO &amp; MUSIC</span>
              <button
                type="button"
                data-testid="audio-mute-toggle"
                onClick={() =>
                  onChangeAudioSettings({ ...audioSettings, muted: !audioSettings.muted })
                }
                className={`ctrl-btn pixel-font px-2 ${audioSettings.muted ? '' : 'active'}`}
              >
                {audioSettings.muted ? '🔇 Muted' : '🔊 Sound ON'}
              </button>
            </div>
            <label className="flex items-center justify-between gap-2 text-[9px] text-[#e7cfac]">
              <span>Master</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audioSettings.masterVolume}
                onChange={(e) =>
                  onChangeAudioSettings({
                    ...audioSettings,
                    masterVolume: Number(e.target.value),
                  })
                }
                className="w-28 accent-[#e0a24a]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-[9px] text-[#e7cfac]">
              <span>SFX</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audioSettings.sfxVolume}
                onChange={(e) =>
                  onChangeAudioSettings({
                    ...audioSettings,
                    sfxVolume: Number(e.target.value),
                  })
                }
                className="w-28 accent-[#e0a24a]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-[9px] text-[#e7cfac]">
              <span>Music</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audioSettings.musicVolume}
                onChange={(e) =>
                  onChangeAudioSettings({
                    ...audioSettings,
                    musicVolume: Number(e.target.value),
                  })
                }
                className="w-28 accent-[#e0a24a]"
              />
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[#4a3120] pt-1.5">
            <button
              type="button"
              onClick={onTogglePlay}
              className={`ctrl-btn pixel-font ${isPlaying ? 'active' : ''}`}
            >
              {isPlaying ? '⏸ Playing' : '▶ Paused'}
            </button>
            <span className="text-[9.5px] text-[#bda382] leading-tight">
              Click plots / farmer / barn
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
