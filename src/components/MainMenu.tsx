import { useState } from 'react';
import {
  ArrowRight,
  Coins,
  Plus,
  Shield,
  Volume2,
  VolumeX,
  Wrench,
  Zap,
} from 'lucide-react';
import { normalizeRoomCode } from '../game/net';
import { PROGRESSION_TARGET, type PlayerProfile } from '../game/types';
import { TankPreview } from './TankPreview';

interface MainMenuProps {
  profile: PlayerProfile;
  initialRoomCode?: string;
  errorMsg: string | null;
  onNameChange: (name: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onOpenArmory: () => void;
  onToggleLowResources: () => void;
  onToggleSound: () => void;
  onClearError: () => void;
}

export function MainMenu({
  profile,
  initialRoomCode = '',
  errorMsg,
  onNameChange,
  onCreateRoom,
  onJoinRoom,
  onOpenArmory,
  onToggleLowResources,
  onToggleSound,
  onClearError,
}: MainMenuProps) {
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const tierProgress = profile.totalPoints % PROGRESSION_TARGET;
  const tierPct = Math.round((tierProgress / PROGRESSION_TARGET) * 100);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(joinCode);
    if (cleaned.length < 3) return;
    onJoinRoom(cleaned);
  };

  return (
    <div className="relative z-10 flex h-full w-full flex-col justify-between p-5 sm:p-8">
      {/* Minimal Top Bar */}
      <header className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#e5a91a] text-[#0e1215]">
            <Shield className="h-5 w-5" strokeWidth={2.5} />
          </div>
          <span className="font-display text-2xl font-extrabold tracking-wide text-[#f0f3f1] whitespace-nowrap">
            TANK ARENA
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onToggleLowResources}
            className={`flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              profile.lowResources
                ? 'border-[#e5a91a] bg-[#e5a91a]/15 text-[#f7c84b]'
                : 'border-white/12 bg-[#161c20]/85 text-[#c8d2d6] hover:border-white/25 hover:text-white'
            }`}
            title="Disable background textures, smoke, and particles for slower devices"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>Low Resources</span>
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            aria-label={profile.soundEnabled ? 'Mute sound' : 'Unmute sound'}
            className="flex h-9 w-9 items-center justify-center rounded-md border border-white/12 bg-[#161c20]/85 text-[#c8d2d6] transition-colors hover:border-white/25 hover:text-white shrink-0 cursor-pointer"
          >
            {profile.soundEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4 text-[#dc4c3e]" />
            )}
          </button>
        </div>
      </header>

      {/* Center Stage */}
      <main className="mx-auto flex w-full max-w-4xl flex-col items-center justify-center gap-8 lg:flex-row lg:items-stretch lg:gap-10">
        {/* Left: Command Panel */}
        <section className="flex w-full max-w-md flex-col justify-center rounded-xl border border-white/12 bg-[#12171b]/90 p-6 sm:p-8 backdrop-blur-sm">
          <h1 className="font-display text-5xl sm:text-6xl font-extrabold leading-[0.95] text-[#f0f3f1]">
            TANK ARENA
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#a6b2b7]">
            Real-time peer-to-peer tank battles for up to 10 players. Break cover, detonate hazard barrels, capture the center star, and survive last.
          </p>

          {errorMsg && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-md border border-[#dc4c3e]/50 bg-[#dc4c3e]/15 px-3 py-2 text-xs font-medium text-[#ffb4ab]">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={onClearError}
                className="text-[#ffd8d3] underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Callsign */}
          <div className="mt-6">
            <label
              htmlFor="player-callsign"
              className="block text-xs font-semibold text-[#98a4a9] mb-1.5"
            >
              Callsign
            </label>
            <input
              id="player-callsign"
              type="text"
              value={profile.name}
              maxLength={16}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Enter callsign"
              className="h-11 w-full rounded-md border border-white/15 bg-[#0e1215] px-3.5 text-sm font-semibold text-[#f0f3f1] placeholder:text-[#5f6b70] focus:border-[#e5a91a] focus:outline-none"
            />
          </div>

          {/* Primary Actions */}
          <div className="mt-4 flex flex-col gap-3">
            <button
              type="button"
              onClick={onCreateRoom}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-[#e5a91a] px-5 text-sm font-bold text-[#0e1215] transition-colors hover:bg-[#f2bb33] cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" strokeWidth={2.8} />
              <span>Create Room</span>
            </button>

            <form onSubmit={handleJoinSubmit} className="flex gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                placeholder="Room code"
                maxLength={8}
                autoCapitalize="characters"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="go"
                aria-label="Room code"
                className="font-mono-num h-11 flex-1 min-w-0 rounded-md border border-white/15 bg-[#0e1215] px-3.5 text-sm font-bold tracking-[0.18em] text-[#f0f3f1] uppercase placeholder:tracking-normal placeholder:font-normal placeholder:text-[#5f6b70] focus:border-[#e5a91a] focus:outline-none"
              />
              <button
                type="submit"
                disabled={normalizeRoomCode(joinCode).length < 3}
                className="flex h-11 items-center gap-1.5 rounded-md border border-white/18 bg-[#1e262b] px-4 text-sm font-bold text-[#f0f3f1] transition-colors hover:border-[#e5a91a] hover:bg-[#273137] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Join Room</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>

          <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between gap-4 text-xs text-[#8f9ca2]">
            <span>WASD move · Mouse aim · Click shoot</span>
            <span className="font-mono-num">Max 10 players</span>
          </div>
        </section>

        {/* Right: Active Tank & Local Progression */}
        <section className="flex w-full max-w-md flex-col justify-between rounded-xl border border-white/12 bg-[#12171b]/88 p-6 backdrop-blur-sm lg:w-80">
          <div>
            <div className="flex items-center justify-between text-xs text-[#98a4a9]">
              <span className="font-semibold text-[#d2dbdf]">Active Tank</span>
              <span className="font-mono-num">Tier {profile.tier}</span>
            </div>

            <div className="mt-3 flex items-center justify-center rounded-lg border border-white/8 bg-[#0e1215]/75 py-2">
              <TankPreview
                loadout={profile.loadout}
                width={220}
                height={128}
                scale={1.65}
                lowResources={profile.lowResources}
              />
            </div>

            <div className="mt-4">
              <div className="flex items-baseline justify-between text-xs">
                <span className="text-[#98a4a9]">Progress to Tier {profile.tier + 1}</span>
                <span className="font-mono-num font-semibold text-[#f0f3f1]">
                  {tierProgress} / {PROGRESSION_TARGET}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-sm bg-[#232c32]">
                <div
                  className="h-full bg-[#e5a91a] transition-all duration-300"
                  style={{ width: `${tierPct}%` }}
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/8 pt-4 text-center">
              <div>
                <div className="font-mono-num text-lg font-bold text-[#f0f3f1]">
                  {profile.wins}
                </div>
                <div className="text-[11px] text-[#8f9ca2]">Wins</div>
              </div>
              <div>
                <div className="font-mono-num text-lg font-bold text-[#f0f3f1]">
                  {profile.kills}
                </div>
                <div className="text-[11px] text-[#8f9ca2]">Elims</div>
              </div>
              <div>
                <div className="font-mono-num text-lg font-bold text-[#f0f3f1]">
                  {profile.stars}
                </div>
                <div className="text-[11px] text-[#8f9ca2]">Stars</div>
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
            <div className="flex items-center gap-1.5 text-sm font-bold text-[#f5c442]">
              <Coins className="h-4 w-4" />
              <span className="font-mono-num">{profile.coins}</span>
            </div>
            <button
              type="button"
              onClick={onOpenArmory}
              className="flex h-10 items-center gap-2 rounded-md border border-white/15 bg-[#1e262b] px-4 text-xs font-bold text-[#f0f3f1] transition-colors hover:border-[#e5a91a] hover:text-[#fde047] whitespace-nowrap cursor-pointer"
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>Armory</span>
            </button>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="flex items-center justify-between text-xs text-[#7d8a90]">
        <span>Online multiplayer (WSS) · No account or install required</span>
        <span>Shift / Right-Click to Dash when powered up</span>
      </footer>
    </div>
  );
}
