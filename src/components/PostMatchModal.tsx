import { useEffect, useState } from 'react';
import { Coins, RotateCcw, Star, Trophy, Wrench } from 'lucide-react';
import { sound } from '../game/audio';
import {
  POINTS_FOR_WIN,
  POINTS_PER_KILL,
  POINTS_PER_STAR,
  PROGRESSION_TARGET,
  type MatchSummary,
} from '../game/types';
import { TankPreview } from './TankPreview';

interface PostMatchModalProps {
  summary: MatchSummary;
  selfId: string;
  isHost: boolean;
  prevTotalPoints: number;
  newTotalPoints: number;
  tiersGained: number;
  tierBonusCoins: number;
  lowResources: boolean;
  rivalScores?: Record<string, { myKills: number; theirKills: number; theirStreak: number }>;
  nemesisId?: string | null;
  onPlayAgain: () => void;
  onOpenArmory: () => void;
  onReturnMenu: () => void;
}

export function PostMatchModal({
  summary,
  selfId,
  isHost,
  prevTotalPoints,
  newTotalPoints,
  tiersGained,
  tierBonusCoins,
  lowResources,
  rivalScores,
  nemesisId,
  onPlayAgain,
  onOpenArmory,
  onReturnMenu,
}: PostMatchModalProps) {
  const me = summary.entries.find((e) => e.id === selfId);
  const winner = summary.entries.find((e) => e.isWinner);
  const didWin = Boolean(me?.isWinner);

  const [displayPoints, setDisplayPoints] = useState(prevTotalPoints);
  const [animDone, setAnimDone] = useState(false);

  // Smooth animated progression counter across 1000-point milestones
  useEffect(() => {
    const start = prevTotalPoints;
    const end = newTotalPoints;
    if (end <= start) {
      setDisplayPoints(end);
      setAnimDone(true);
      return;
    }

    const duration = Math.min(2200, Math.max(900, (end - start) * 1.1));
    const startTime = performance.now();
    let lastTick = 0;
    let raf = 0;

    const frame = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      // Smooth ease-out cubic
      const eased = 1 - Math.pow(1 - t, 3);
      const current = Math.round(start + (end - start) * eased);
      setDisplayPoints(current);

      if (now - lastTick > 110 && t < 0.98) {
        lastTick = now;
        sound.playTick();
      }

      if (t < 1) {
        raf = requestAnimationFrame(frame);
      } else {
        setAnimDone(true);
        if (tiersGained > 0) sound.playStar();
      }
    };

    const delay = setTimeout(() => {
      raf = requestAnimationFrame(frame);
    }, 320);

    return () => {
      clearTimeout(delay);
      cancelAnimationFrame(raf);
    };
  }, [prevTotalPoints, newTotalPoints, tiersGained]);

  const currentTier = Math.floor(displayPoints / PROGRESSION_TARGET) + 1;
  const barValue = displayPoints % PROGRESSION_TARGET;
  const barPct = (barValue / PROGRESSION_TARGET) * 100;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/78 p-4 backdrop-blur-sm">
      <div className="tactical-scroll flex max-h-[92vh] w-full max-w-3xl flex-col overflow-y-auto rounded-xl border border-white/14 bg-[#12171b]">
        {/* Hero Result Banner */}
        <div className="flex flex-col items-center justify-between gap-4 border-b border-white/10 bg-[#171e23] px-6 py-5 sm:flex-row">
          <div className="flex items-center gap-4">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-lg ${
                didWin ? 'bg-[#e5a91a] text-[#0e1215]' : 'bg-[#252f36] text-[#9aa7ac]'
              }`}
            >
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-[#f0f3f1] leading-none">
                {didWin ? 'VICTORY' : 'MATCH COMPLETE'}
              </h2>
              <p className="mt-1 text-xs text-[#98a4a9]">
                Winner: <span className="font-bold text-[#f5c442]">{summary.winnerName}</span> ·{' '}
                Duration {summary.durationSec}s
              </p>
            </div>
          </div>

          {winner && (
            <div className="hidden sm:block rounded-lg border border-white/8 bg-[#0e1215] px-2">
              <TankPreview
                loadout={winner.loadout}
                width={110}
                height={66}
                scale={1.05}
                lowResources={lowResources}
              />
            </div>
          )}
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Personal Score & Rewards Breakdown */}
          {me && (
            <div className="rounded-lg border border-white/10 bg-[#161d22] p-4 sm:p-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <div className="text-[11px] text-[#8f9ca2]">Eliminations</div>
                  <div className="font-mono-num text-lg font-bold text-[#f0f3f1]">
                    {me.kills} <span className="text-xs font-medium text-[#7d8a90]">× {POINTS_PER_KILL}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#8f9ca2]">Center Stars</div>
                  <div className="font-mono-num flex items-center gap-1 text-lg font-bold text-[#f0f3f1]">
                    <span>{me.stars}</span>
                    <Star className="h-3.5 w-3.5 text-[#facc15] fill-[#facc15]" />
                    <span className="text-xs font-medium text-[#7d8a90]">× {POINTS_PER_STAR}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#8f9ca2]">Victory Bonus</div>
                  <div className="font-mono-num text-lg font-bold text-[#f5c442]">
                    +{me.isWinner ? POINTS_FOR_WIN : 0}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#8f9ca2]">Coins Earned</div>
                  <div className="font-mono-num flex items-center gap-1 text-lg font-bold text-[#f5c442]">
                    <Coins className="h-4 w-4" />
                    <span>+{me.coinsAwarded + tierBonusCoins}</span>
                  </div>
                </div>
              </div>

              {/* Animated 1000-Point Progression Bar */}
              <div className="mt-5 pt-4 border-t border-white/10">
                <div className="flex items-baseline justify-between text-xs mb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#f0f3f1]">Tier {currentTier} Progress</span>
                    {animDone && tiersGained > 0 && (
                      <span className="font-bold text-[#3fb67a]">
                        +{tiersGained} Tier{tiersGained > 1 ? 's' : ''} (+{tierBonusCoins} Bonus Coins)
                      </span>
                    )}
                  </div>
                  <span className="font-mono-num font-bold text-[#f5c442]">
                    {barValue} / {PROGRESSION_TARGET} pts
                  </span>
                </div>
                <div className="h-4 w-full overflow-hidden rounded-sm bg-[#0e1215] border border-white/10">
                  <div
                    className="h-full bg-[#e5a91a]"
                    style={{ width: `${Math.min(100, barPct)}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#8f9ca2]">
                  <span>+{me.score} pts this match</span>
                  <span className="font-mono-num">Total: {displayPoints} pts</span>
                </div>
              </div>
            </div>
          )}

          {/* Standings Table */}
          <div className="overflow-hidden rounded-lg border border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#182026] text-[#8f9ca2]">
                <tr>
                  <th className="py-2.5 pl-4 font-semibold">#</th>
                  <th className="py-2.5 font-semibold">Player</th>
                  <th className="py-2.5 text-right font-semibold">Elims</th>
                  <th className="py-2.5 text-right font-semibold">Stars</th>
                  <th className="py-2.5 text-right font-semibold">Coins</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 bg-[#13191d]">
                {summary.entries.map((entry) => (
                  <tr
                    key={entry.id}
                    className={entry.id === selfId ? 'bg-[#e5a91a]/8' : ''}
                  >
                    <td className="font-mono-num py-2.5 pl-4 font-bold text-[#c5d0d4]">
                      {entry.placement}
                    </td>
                    <td className="py-2.5 font-bold text-[#f0f3f1]">
                      {entry.name}
                      {entry.isWinner && (
                        <span className="ml-2 text-[11px] font-semibold text-[#f5c442]">Winner</span>
                      )}
                      {entry.id !== selfId && nemesisId === entry.id && (
                        <span className="ml-2 text-[10px] font-extrabold tracking-wide text-[#f87171] uppercase">
                          Némesis
                        </span>
                      )}
                      {entry.id !== selfId && rivalScores?.[entry.id] && (rivalScores[entry.id].myKills > 0 || rivalScores[entry.id].theirKills > 0) && (
                        <span className="ml-2 font-mono-num text-[10px] font-semibold text-[#9aa7ac]">
                          ({rivalScores[entry.id].myKills}–{rivalScores[entry.id].theirKills})
                        </span>
                      )}
                      {entry.isBot && (
                        <span className="ml-2 text-[11px] font-normal text-[#7c898f]">Bot</span>
                      )}
                    </td>
                    <td className="font-mono-num py-2.5 text-right text-[#d2dbdf]">{entry.kills}</td>
                    <td className="font-mono-num py-2.5 text-right text-[#d2dbdf]">{entry.stars}</td>
                    <td className="font-mono-num py-2.5 text-right text-[#f5c442]">
                      +{entry.coinsAwarded}
                    </td>
                    <td className="font-mono-num py-2.5 pr-4 text-right font-bold text-[#f0f3f1]">
                      {entry.score}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onReturnMenu}
                className="h-10 rounded-md border border-white/14 bg-[#1c242a] px-4 text-xs font-bold text-[#e1e8eb] hover:border-white/30 cursor-pointer"
              >
                Main Menu
              </button>
              <button
                type="button"
                onClick={onOpenArmory}
                className="flex h-10 items-center gap-1.5 rounded-md border border-white/14 bg-[#1c242a] px-4 text-xs font-bold text-[#e1e8eb] hover:border-[#e5a91a] cursor-pointer"
              >
                <Wrench className="h-3.5 w-3.5" />
                <span>Armory</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onPlayAgain}
              className="flex h-11 items-center gap-2 rounded-md bg-[#e5a91a] px-6 text-sm font-bold text-[#0e1215] hover:bg-[#f2bb33] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{isHost ? 'Play Again (Lobby)' : 'Back to Lobby'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
