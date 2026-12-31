import { useCallback, useEffect, useRef, useState } from 'react';
import { Armory } from './components/Armory';
import { GameHUD } from './components/GameHUD';
import { Lobby } from './components/Lobby';
import { MainMenu } from './components/MainMenu';
import { PostMatchModal } from './components/PostMatchModal';
import { sound } from './game/audio';
import { COLORS, EMOTES, KILL_EFFECTS, SKINS, TRAILS } from './game/cosmetics';
import { GameEngine } from './game/engine';
import { randomSeed } from './game/mapGen';
import { generateRoomCode, normalizeRoomCode, TankNet } from './game/net';
import { ArenaRenderer } from './game/renderer';
import { applyMatchRewards, loadProfile, saveProfile } from './game/storage';
import {
  DEFAULT_SETTINGS,
  MAX_PLAYERS,
  type ColorId,
  type EmoteId,
  type GameEvent,
  type KillEffectId,
  type LobbyPlayer,
  type MatchSettings,
  type MatchSummary,
  type PlayerInput,
  type PlayerProfile,
  type ScreenMode,
  type SkinId,
  type TrailId,
} from './game/types';

const BOT_NAMES = [
  'Ironclad',
  'Jackal',
  'Sentry',
  'Badger',
  'Mantis',
  'Corsair',
  'Titan',
  'Osprey',
  'Bruiser',
];

function createBotPlayer(index: number): LobbyPlayer {
  const skin = SKINS[(index + 1) % SKINS.length].id;
  const color = COLORS[(index + 2) % COLORS.length].id;
  const trail = TRAILS[(index % 4) + 1].id;
  const killEffect = KILL_EFFECTS[index % KILL_EFFECTS.length].id;
  return {
    id: `bot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: BOT_NAMES[index % BOT_NAMES.length],
    ready: true,
    isHost: false,
    isBot: true,
    loadout: { skin, color, trail, killEffect },
    joinedAt: Date.now(),
  };
}

function createAmbientPlayers(): LobbyPlayer[] {
  return [
    { id: 'demo_1', name: 'Alpha', ready: true, isHost: false, isBot: true, loadout: { skin: 'heavy', color: 'olive', trail: 'smoke', killEffect: 'standard' }, joinedAt: 1 },
    { id: 'demo_2', name: 'Bravo', ready: true, isHost: false, isBot: true, loadout: { skin: 'viper', color: 'crimson', trail: 'embers', killEffect: 'crimson_nova' }, joinedAt: 2 },
    { id: 'demo_3', name: 'Delta', ready: true, isHost: false, isBot: true, loadout: { skin: 'twin', color: 'cobalt', trail: 'dust', killEffect: 'electric_arc' }, joinedAt: 3 },
    { id: 'demo_4', name: 'Echo', ready: true, isHost: false, isBot: true, loadout: { skin: 'stealth', color: 'hazard', trail: 'amber', killEffect: 'amber_burst' }, joinedAt: 4 },
    { id: 'demo_5', name: 'Sierra', ready: true, isHost: false, isBot: true, loadout: { skin: 'juggernaut', color: 'sand', trail: 'smoke', killEffect: 'gold_confetti' }, joinedAt: 5 },
  ];
}

export default function App() {
  const [profile, setProfile] = useState<PlayerProfile>(() => {
    const p = loadProfile();
    sound.enabled = p.soundEnabled;
    return p;
  });
  const [screen, setScreen] = useState<ScreenMode>('menu');
  const [armoryOpen, setArmoryOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connectionNote, setConnectionNote] = useState<string | null>(null);

  const [roomCode, setRoomCode] = useState('');
  const [isHost, setIsHost] = useState(false);
  const [selfId, setSelfId] = useState('');
  const [players, setPlayers] = useState<LobbyPlayer[]>([]);
  const [settings, setSettings] = useState<MatchSettings>(DEFAULT_SETTINGS);
  const [mapSeed, setMapSeed] = useState<number>(() => randomSeed());

  const [matchSummary, setMatchSummary] = useState<MatchSummary | null>(null);
  const [nemesisId, setNemesisId] = useState<string | null>(null);
  const [rivalScores, setRivalScores] = useState<
    Record<string, { myKills: number; theirKills: number; theirStreak: number }>
  >({});
  const [rewardAnim, setRewardAnim] = useState({
    prevTotalPoints: 0,
    newTotalPoints: 0,
    tiersGained: 0,
    tierBonusCoins: 0,
  });

  // Session head-to-head rivalry tracking (killerId -> victimId -> stats)
  const rivalryRef = useRef<
    Record<string, { myKills: number; theirKills: number; theirStreak: number }>
  >({});
  const nemesisIdRef = useRef<string | null>(null);
  nemesisIdRef.current = nemesisId;

  // Trigger lightweight HUD refreshes at ~10 Hz
  const [, setHudTick] = useState(0);

  // URL invite code (?room=ABCDE)
  const initialUrlRoom = useRef<string>('');
  if (!initialUrlRoom.current && typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code) initialUrlRoom.current = normalizeRoomCode(code);
  }

  // Mutable refs for real-time 60fps loop without React re-render stalls
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<ArenaRenderer>(new ArenaRenderer());
  const engineRef = useRef<GameEngine>(new GameEngine(DEFAULT_SETTINGS));
  const netRef = useRef<TankNet>(new TankNet());

  const screenRef = useRef<ScreenMode>('menu');
  const isHostRef = useRef(false);
  const selfIdRef = useRef('');
  const playersRef = useRef<LobbyPlayer[]>([]);
  const settingsRef = useRef<MatchSettings>(DEFAULT_SETTINGS);
  const mapSeedRef = useRef<number>(mapSeed);
  const roomCodeRef = useRef('');
  const profileRef = useRef<PlayerProfile>(profile);
  const joinMonitorRef = useRef<number | null>(null);
  const clientSyncedRef = useRef(false);
  const joinStartedAtRef = useRef(0);
  const lastJoinCodeRef = useRef('');

  const stopJoinMonitor = useCallback(() => {
    if (joinMonitorRef.current !== null) {
      window.clearInterval(joinMonitorRef.current);
      joinMonitorRef.current = null;
    }
  }, []);

  screenRef.current = screen;
  isHostRef.current = isHost;
  selfIdRef.current = selfId;
  playersRef.current = players;
  settingsRef.current = settings;
  mapSeedRef.current = mapSeed;
  roomCodeRef.current = roomCode;
  profileRef.current = profile;

  // Input state
  const keysRef = useRef<Set<string>>(new Set());
  const mouseWorldRef = useRef<{ x: number; y: number }>({ x: 728, y: 468 });
  const mouseDownRef = useRef(false);
  const dashPressedRef = useRef(false);
  const inputSeqRef = useRef(0);
  const inputSendAccumRef = useRef(0);
  const lastSentInputRef = useRef({ dx: 0, dy: 0, fire: false });
  const lastEmoteRef = useRef(0);

  // Mobile touch joystick state
  const touchMoveRef = useRef<{ active: boolean; id: number | null; startX: number; startY: number; dx: number; dy: number }>({
    active: false,
    id: null,
    startX: 0,
    startY: 0,
    dx: 0,
    dy: 0,
  });
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    setIsTouchDevice(
      typeof window !== 'undefined' &&
        (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window)
    );
  }, []);

  // Persist profile updates
  const updateProfile = useCallback((updater: (p: PlayerProfile) => PlayerProfile) => {
    setProfile((prev) => {
      const next = updater(prev);
      sound.enabled = next.soundEnabled;
      engineRef.current.lowResources = next.lowResources;
      saveProfile(next);
      return next;
    });
  }, []);

  // Broadcast lobby state when host
  const broadcastLobby = useCallback(
    (nextPlayers?: LobbyPlayer[], nextSettings?: MatchSettings, nextSeed?: number) => {
      if (!isHostRef.current) return;
      const pList = nextPlayers ?? playersRef.current;
      const s = nextSettings ?? settingsRef.current;
      const seed = nextSeed ?? mapSeedRef.current;
      netRef.current.sendLobby({
        roomCode: roomCodeRef.current,
        hostId: selfIdRef.current,
        players: pList,
        settings: s,
        mapSeed: seed,
        phase: screenRef.current === 'playing' ? 'playing' : 'lobby',
      });
    },
    []
  );

  // Start ambient background battle on menu
  const startAmbientDemo = useCallback(() => {
    engineRef.current.lowResources = profileRef.current.lowResources;
    engineRef.current.initMatch({
      mapSeed: randomSeed(),
      settings: {
        ...DEFAULT_SETTINGS,
        maxHealth: 4,
        biome: 'verdant',
        explosiveCount: 8,
        powerUpsEnabled: true,
      },
      players: createAmbientPlayers(),
      isHost: true,
      selfId: 'demo_none',
      ambientDemo: true,
    });
  }, []);

  useEffect(() => {
    return () => {
      stopJoinMonitor();
      void netRef.current.leave();
    };
  }, [stopJoinMonitor]);

  // Handle match end (runs on both host and clients when match_end event arrives)
  const handleMatchEnd = useCallback(
    (summary: MatchSummary) => {
      setMatchSummary(summary);
      setScreen('postmatch');
      const me = summary.entries.find((e) => e.id === selfIdRef.current);
      if (me) {
        const result = applyMatchRewards(profileRef.current, {
          pointsEarned: me.score,
          coinsEarned: me.coinsAwarded,
          kills: me.kills,
          stars: me.stars,
          won: me.isWinner,
        });
        setProfile(result.nextProfile);
        setRewardAnim({
          prevTotalPoints: result.prevPoints,
          newTotalPoints: result.newPoints,
          tiersGained: result.tiersGained,
          tierBonusCoins: result.tierBonusCoins,
        });
      } else {
        setRewardAnim({
          prevTotalPoints: profileRef.current.totalPoints,
          newTotalPoints: profileRef.current.totalPoints,
          tiersGained: 0,
          tierBonusCoins: 0,
        });
      }
    },
    []
  );

  // Track head-to-head rivalry and Nemesis (3 consecutive kills on the local player)
  const processRivalryEvent = useCallback((ev: GameEvent) => {
    if (ev.type !== 'tank_kill' || !ev.killerId || ev.killerId === ev.victimId) return;
    const me = selfIdRef.current;
    if (!me) return;

    if (ev.victimId === me) {
      const rivalId = ev.killerId;
      const cur = rivalryRef.current[rivalId] ?? { myKills: 0, theirKills: 0, theirStreak: 0 };
      const next = {
        myKills: cur.myKills,
        theirKills: cur.theirKills + 1,
        theirStreak: cur.theirStreak + 1,
      };
      rivalryRef.current = { ...rivalryRef.current, [rivalId]: next };
      setRivalScores({ ...rivalryRef.current });

      if (next.theirStreak >= 3 && nemesisIdRef.current !== rivalId) {
        setNemesisId(rivalId);
        nemesisIdRef.current = rivalId;
        engineRef.current.triggerNemesisBanner(rivalId, ev.killerName);
      } else if (next.theirStreak >= 3) {
        engineRef.current.nemesisId = rivalId;
      }
    } else if (ev.killerId === me) {
      const rivalId = ev.victimId;
      const cur = rivalryRef.current[rivalId] ?? { myKills: 0, theirKills: 0, theirStreak: 0 };
      const wasNemesis = nemesisIdRef.current === rivalId;
      const next = {
        myKills: cur.myKills + 1,
        theirKills: cur.theirKills,
        theirStreak: 0,
      };
      rivalryRef.current = { ...rivalryRef.current, [rivalId]: next };
      setRivalScores({ ...rivalryRef.current });

      if (wasNemesis) {
        setNemesisId(null);
        nemesisIdRef.current = null;
        engineRef.current.nemesisId = null;
        engineRef.current.triggerRevenge(ev.victimName, ev.x, ev.y);
      }
    }
  }, []);

  // Wire engine callbacks
  useEffect(() => {
    engineRef.current = new GameEngine(DEFAULT_SETTINGS, {
      onSnapshot: (snap) => {
        if (isHostRef.current && screenRef.current === 'playing') {
          netRef.current.sendState(snap);
        }
      },
      onEvent: (ev: GameEvent) => {
        if (isHostRef.current && screenRef.current === 'playing') {
          netRef.current.sendEvent(ev);
        }
        processRivalryEvent(ev);
        if (ev.type === 'match_end') {
          handleMatchEnd(ev.summary);
        }
      },
      onHudTick: () => {
        if (screenRef.current === 'playing') {
          setHudTick((t) => (t + 1) % 10000);
        }
      },
    });
    engineRef.current.lowResources = profileRef.current.lowResources;
    startAmbientDemo();
  }, [handleMatchEnd, processRivalryEvent, startAmbientDemo]);

  // Connect as Host
  const handleCreateRoom = useCallback(async () => {
    sound.unlock();
    sound.playClick();
    setErrorMsg(null);
    const code = generateRoomCode(5);
    const cleanName = profileRef.current.name.trim() || 'Commander';
    setRoomCode(code);
    roomCodeRef.current = code;
    setIsHost(true);
    isHostRef.current = true;
    const seed = randomSeed();
    setMapSeed(seed);
    mapSeedRef.current = seed;
    setSettings(DEFAULT_SETTINGS);
    settingsRef.current = DEFAULT_SETTINGS;
    setConnectionNote('Room ready — share the code to invite players');

    const initialHostId = `host_${Math.random().toString(36).slice(2, 8)}`;
    setSelfId(initialHostId);
    selfIdRef.current = initialHostId;
    const hostPlayer: LobbyPlayer = {
      id: initialHostId,
      name: cleanName,
      ready: true,
      isHost: true,
      isBot: false,
      loadout: profileRef.current.loadout,
      joinedAt: Date.now(),
    };
    setPlayers([hostPlayer]);
    playersRef.current = [hostPlayer];
    setScreen('lobby');

    await netRef.current.connect(code, true, {
      onSelfReady: (realId) => {
        setSelfId(realId);
        selfIdRef.current = realId;
        setPlayers((prev) => {
          const next = prev.map((p) => (p.isHost ? { ...p, id: realId } : p));
          playersRef.current = next;
          broadcastLobby(next);
          return next;
        });
      },
      onPeerJoin: (peerId) => {
        if (screenRef.current === 'playing') {
          netRef.current.sendReject(
            { reason: 'match_in_progress', message: 'A match is currently in progress.' },
            peerId
          );
          return;
        }
        if (playersRef.current.length >= MAX_PLAYERS) {
          netRef.current.sendReject(
            { reason: 'room_full', message: `Room is full (${MAX_PLAYERS}/${MAX_PLAYERS} players).` },
            peerId
          );
          return;
        }
        // Send current lobby snapshot immediately so joiner sees room state
        netRef.current.sendLobby(
          {
            roomCode: roomCodeRef.current,
            hostId: selfIdRef.current,
            players: playersRef.current,
            settings: settingsRef.current,
            mapSeed: mapSeedRef.current,
            phase: 'lobby',
          },
          peerId
        );
      },
      onHello: (data, peerId) => {
        if (screenRef.current === 'playing') return;
        setPlayers((prev) => {
          const existing = prev.find((p) => p.id === peerId);
          if (existing) {
            // Always echo lobby back on duplicate hello so a dropped first packet never stalls a mobile joiner
            netRef.current.sendLobby(
              {
                roomCode: roomCodeRef.current,
                hostId: selfIdRef.current,
                players: prev,
                settings: settingsRef.current,
                mapSeed: mapSeedRef.current,
                phase: 'lobby',
              },
              peerId
            );
            return prev;
          }
          if (prev.length >= MAX_PLAYERS) {
            netRef.current.sendReject(
              { reason: 'room_full', message: `Room is full (${MAX_PLAYERS}/${MAX_PLAYERS} players).` },
              peerId
            );
            return prev;
          }
          const next: LobbyPlayer[] = [
            ...prev,
            {
              id: peerId,
              name: (data.name || 'Player').slice(0, 16),
              ready: false,
              isHost: false,
              isBot: false,
              loadout: data.loadout,
              joinedAt: Date.now(),
            },
          ];
          playersRef.current = next;
          broadcastLobby(next);
          return next;
        });
      },
      onReady: (data, peerId) => {
        setPlayers((prev) => {
          const next = prev.map((p) =>
            p.id === peerId
              ? { ...p, ready: data.ready, loadout: data.loadout, name: data.name || p.name }
              : p
          );
          playersRef.current = next;
          broadcastLobby(next);
          return next;
        });
      },
      onInput: (data, peerId) => {
        if (screenRef.current !== 'playing') return;
        engineRef.current.setRemoteInput(peerId, {
          dx: data.dx,
          dy: data.dy,
          aimAngle: data.aim,
          fire: data.fire === 1,
          dash: data.dash === 1,
        });
      },
      onEmote: (data, peerId) => {
        if (screenRef.current !== 'playing') return;
        engineRef.current.triggerEmote(peerId, data.emote);
      },
      onPeerLeave: (peerId) => {
        if (screenRef.current === 'playing') {
          engineRef.current.removePlayer(peerId);
        }
        setPlayers((prev) => {
          const next = prev.filter((p) => p.id !== peerId);
          playersRef.current = next;
          if (screenRef.current === 'lobby') broadcastLobby(next);
          return next;
        });
      },
      onError: () => {
        setConnectionNote('P2P relay warning — local bots remain playable');
      },
    });
  }, [broadcastLobby]);

  // Connect as Client
  const handleJoinRoom = useCallback(async (rawCode: string) => {
    sound.unlock();
    sound.playClick();
    const code = normalizeRoomCode(rawCode);
    if (code.length < 3) return;
    stopJoinMonitor();
    lastJoinCodeRef.current = code;
    clientSyncedRef.current = false;
    joinStartedAtRef.current = Date.now();
    setErrorMsg(null);
    setRoomCode(code);
    roomCodeRef.current = code;
    setIsHost(false);
    isHostRef.current = false;
    // Clear any stale peer ID from a previous room before joining
    setSelfId('');
    selfIdRef.current = '';
    setPlayers([]);
    playersRef.current = [];
    setConnectionNote('Connecting to signaling servers…');
    setScreen('lobby');

    const sendMyHello = (target?: string) => {
      netRef.current.sendHello(
        {
          name: profileRef.current.name.trim() || 'Player',
          loadout: profileRef.current.loadout,
        },
        target
      );
    };

    // Monitor relay health & retry hello handshake until client is listed in the host's lobby
    joinMonitorRef.current = window.setInterval(() => {
      if (screenRef.current !== 'lobby' || isHostRef.current) {
        stopJoinMonitor();
        return;
      }
      const peers = netRef.current.getPeerIds();
      if (peers.length > 0) {
        if (!clientSyncedRef.current) {
          sendMyHello();
          setConnectionNote('Room host found — syncing lobby…');
        }
        return;
      }
      const elapsedSec = Math.floor((Date.now() - joinStartedAtRef.current) / 1000);
      const { open, total } = netRef.current.getRelayStats();
      if (elapsedSec >= 12) {
        setConnectionNote(
          open === 0
            ? 'No signaling servers reachable — check internet/VPN and tap Retry.'
            : `Still searching for room ${code} (${open}/${total} servers open). Verify the code on both devices and tap Retry.`
        );
      } else if (open > 0) {
        setConnectionNote(`Searching for room ${code} (${open}/${total} servers open)…`);
      } else {
        setConnectionNote('Connecting to signaling servers…');
      }
    }, 1500);

    await netRef.current.connect(code, false, {
      onSelfReady: (realId) => {
        setSelfId(realId);
        selfIdRef.current = realId;
        if (!clientSyncedRef.current && netRef.current.getPeerIds().length > 0) {
          sendMyHello();
        }
      },
      onBrokerOpen: () => {
        if (!clientSyncedRef.current) {
          sendMyHello();
          setConnectionNote(`Connected to server — joining room ${code}…`);
        }
      },
      onPeerJoin: (peerId) => {
        sendMyHello(peerId);
        if (!clientSyncedRef.current) {
          setConnectionNote('Connected to peer — syncing lobby…');
        }
      },
      onLobby: (data) => {
        setRoomCode(data.roomCode);
        setPlayers(data.players);
        playersRef.current = data.players;
        setSettings(data.settings);
        settingsRef.current = data.settings;
        setMapSeed(data.mapSeed);
        mapSeedRef.current = data.mapSeed;
        const listed =
          Boolean(selfIdRef.current) &&
          data.players.some((p) => p.id === selfIdRef.current);
        if (listed) {
          clientSyncedRef.current = true;
          stopJoinMonitor();
          setConnectionNote(null);
        } else {
          // Always re-send hello even if selfId hasn't finished resolving yet
          sendMyHello(data.hostId);
          setConnectionNote('Joining lobby roster…');
        }
      },
      onReject: (data) => {
        stopJoinMonitor();
        void netRef.current.leave();
        setErrorMsg(data.message);
        setScreen('menu');
        startAmbientDemo();
      },
      onStart: (data) => {
        stopJoinMonitor();
        setSettings(data.settings);
        setMapSeed(data.mapSeed);
        setPlayers(data.players);
        setMatchSummary(null);
        engineRef.current.lowResources = profileRef.current.lowResources;
        engineRef.current.initMatch({
          mapSeed: data.mapSeed,
          settings: data.settings,
          players: data.players,
          isHost: false,
          selfId: selfIdRef.current,
          ambientDemo: false,
        });
        engineRef.current.nemesisId = nemesisIdRef.current;
        setScreen('playing');
      },
      onState: (snap) => {
        if (screenRef.current === 'playing') {
          engineRef.current.applySnapshot(snap);
        }
      },
      onEvent: (ev) => {
        if (screenRef.current === 'playing' || ev.type === 'match_end') {
          engineRef.current.applyEventVisuals(ev);
          processRivalryEvent(ev);
          if (ev.type === 'match_end') {
            handleMatchEnd(ev.summary);
          }
        }
      },
      onControl: (ctrl) => {
        if (ctrl.kind === 'return_to_lobby') {
          setScreen('lobby');
          setMatchSummary(null);
        } else if (ctrl.kind === 'host_closing') {
          stopJoinMonitor();
          void netRef.current.leave();
          setErrorMsg('The host closed the room.');
          setScreen('menu');
          startAmbientDemo();
        }
      },
      onPeerLeave: (peerId) => {
        const hostPlayer = playersRef.current.find((p) => p.isHost);
        if (hostPlayer && hostPlayer.id === peerId) {
          stopJoinMonitor();
          void netRef.current.leave();
          setErrorMsg('Disconnected from room host.');
          setScreen('menu');
          startAmbientDemo();
        }
      },
      onError: (msg) => {
        setConnectionNote(msg);
      },
    });
  }, [handleMatchEnd, processRivalryEvent, startAmbientDemo, stopJoinMonitor]);

  // Leave room / return to main menu
  const handleLeave = useCallback(async () => {
    sound.playClick();
    stopJoinMonitor();
    clientSyncedRef.current = false;
    if (isHostRef.current) {
      netRef.current.sendControl({ kind: 'host_closing' });
    }
    await netRef.current.leave();
    setSelfId('');
    selfIdRef.current = '';
    setPlayers([]);
    setMatchSummary(null);
    setRoomCode('');
    setIsHost(false);
    setConnectionNote(null);
    rivalryRef.current = {};
    setRivalScores({});
    setNemesisId(null);
    nemesisIdRef.current = null;
    engineRef.current.nemesisId = null;
    setScreen('menu');
    startAmbientDemo();
  }, [startAmbientDemo, stopJoinMonitor]);

  // Host starts the match
  const handleStartMatch = useCallback(() => {
    if (!isHostRef.current || playersRef.current.length < 2) return;
    sound.unlock();
    sound.playClick();
    const seed = mapSeedRef.current;
    const matchSettings = settingsRef.current;
    const roster = playersRef.current;

    netRef.current.sendStart({
      mapSeed: seed,
      settings: matchSettings,
      players: roster,
      startedAt: Date.now(),
    });

    setMatchSummary(null);
    engineRef.current.lowResources = profileRef.current.lowResources;
    engineRef.current.initMatch({
      mapSeed: seed,
      settings: matchSettings,
      players: roster,
      isHost: true,
      selfId: selfIdRef.current,
      ambientDemo: false,
    });
    engineRef.current.nemesisId = nemesisIdRef.current;
    setScreen('playing');
  }, []);

  // Return to lobby after match
  const handlePlayAgain = useCallback(() => {
    sound.playClick();
    setMatchSummary(null);
    if (isHostRef.current) {
      const nextSeed = randomSeed();
      setMapSeed(nextSeed);
      mapSeedRef.current = nextSeed;
      netRef.current.sendControl({ kind: 'return_to_lobby' });
      broadcastLobby(playersRef.current, settingsRef.current, nextSeed);
    }
    setScreen('lobby');
  }, [broadcastLobby]);

  // Lobby actions
  const handleUpdateSettings = useCallback(
    (next: MatchSettings) => {
      if (!isHostRef.current) return;
      setSettings(next);
      settingsRef.current = next;
      broadcastLobby(playersRef.current, next);
    },
    [broadcastLobby]
  );

  const handleRegenMap = useCallback(() => {
    if (!isHostRef.current) return;
    sound.playClick();
    const nextSeed = randomSeed();
    setMapSeed(nextSeed);
    mapSeedRef.current = nextSeed;
    broadcastLobby(playersRef.current, settingsRef.current, nextSeed);
  }, [broadcastLobby]);

  const handleAddBot = useCallback(() => {
    if (!isHostRef.current || playersRef.current.length >= MAX_PLAYERS) return;
    sound.playClick();
    const botCount = playersRef.current.filter((p) => p.isBot).length;
    const next = [...playersRef.current, createBotPlayer(botCount)];
    setPlayers(next);
    playersRef.current = next;
    broadcastLobby(next);
  }, [broadcastLobby]);

  const handleRemovePlayer = useCallback(
    (id: string) => {
      if (!isHostRef.current) return;
      sound.playClick();
      const target = playersRef.current.find((p) => p.id === id);
      if (target && !target.isBot) {
        netRef.current.sendReject({ reason: 'kicked', message: 'You were removed by the host.' }, id);
      }
      const next = playersRef.current.filter((p) => p.id !== id);
      setPlayers(next);
      playersRef.current = next;
      broadcastLobby(next);
    },
    [broadcastLobby]
  );

  const handleToggleReady = useCallback(() => {
    sound.playClick();
    const me = playersRef.current.find((p) => p.id === selfIdRef.current);
    const nextReady = !me?.ready;
    netRef.current.sendReady({
      ready: nextReady,
      loadout: profileRef.current.loadout,
      name: profileRef.current.name.trim() || 'Player',
    });
  }, []);

  // Sync loadout changes inside lobby
  const syncLoadoutToLobby = useCallback(
    (nextLoadout: PlayerProfile['loadout']) => {
      if (screenRef.current !== 'lobby') return;
      if (isHostRef.current) {
        setPlayers((prev) => {
          const next = prev.map((p) => (p.id === selfIdRef.current ? { ...p, loadout: nextLoadout } : p));
          playersRef.current = next;
          broadcastLobby(next);
          return next;
        });
      } else {
        const me = playersRef.current.find((p) => p.id === selfIdRef.current);
        netRef.current.sendReady({
          ready: Boolean(me?.ready),
          loadout: nextLoadout,
          name: profileRef.current.name.trim() || 'Player',
        });
      }
    },
    [broadcastLobby]
  );

  // Send emote (authoritative host broadcasts to everyone; clients send to host)
  const handleSendEmote = useCallback((emote: EmoteId) => {
    if (screenRef.current !== 'playing') return;
    const now = performance.now();
    if (now - lastEmoteRef.current < 550) return;
    lastEmoteRef.current = now;
    sound.unlock();
    if (isHostRef.current) {
      engineRef.current.triggerEmote(selfIdRef.current, emote);
    } else {
      netRef.current.sendEmote({ emote });
    }
  }, []);

  // Keyboard & Mouse Listeners
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.toLowerCase();
      keysRef.current.add(k);
      if (k === 'shift' || k === 'e') {
        dashPressedRef.current = true;
      }
      if (screenRef.current === 'playing') {
        const idx = ['1', '2', '3', '4', '5', '6'].indexOf(k);
        if (idx !== -1 && EMOTES[idx]) {
          handleSendEmote(EMOTES[idx].id);
        }
      }
      if (k === ' ' && screenRef.current === 'playing') {
        e.preventDefault();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    const onMouseMove = (e: MouseEvent) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const tf = rendererRef.current.getViewportTransform(
        rect.width,
        rect.height,
        engineRef.current.worldWidth,
        engineRef.current.worldHeight
      );
      const wx = (e.clientX - rect.left - tf.offsetX) / tf.scale;
      const wy = (e.clientY - rect.top - tf.offsetY) / tf.scale;
      mouseWorldRef.current = { x: wx, y: wy };
    };
    const onMouseDown = (e: MouseEvent) => {
      if (screenRef.current !== 'playing') return;
      if (e.target !== canvasRef.current) return;
      sound.unlock();
      if (e.button === 0) mouseDownRef.current = true;
      if (e.button === 2) dashPressedRef.current = true;
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) mouseDownRef.current = false;
    };
    const onContextMenu = (e: MouseEvent) => {
      if (screenRef.current === 'playing') e.preventDefault();
    };
    const onBlur = () => {
      keysRef.current.clear();
      mouseDownRef.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleSendEmote]);

  // Main 60 FPS Canvas Loop
  useEffect(() => {
    let raf = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, profileRef.current.lowResources ? 1 : 2);
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          const eng = engineRef.current;
          const isPlay = screenRef.current === 'playing';
          const isMenuBg = screenRef.current === 'menu' || screenRef.current === 'lobby';

          // Build local player input
          let dx = 0;
          let dy = 0;
          const keys = keysRef.current;
          if (isPlay) {
            if (keys.has('w') || keys.has('arrowup')) dy -= 1;
            if (keys.has('s') || keys.has('arrowdown')) dy += 1;
            if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
            if (keys.has('d') || keys.has('arrowright')) dx += 1;
            if (touchMoveRef.current.active) {
              dx = touchMoveRef.current.dx;
              dy = touchMoveRef.current.dy;
            }
          }

          const myTank = eng.tanks.find((t) => t.id === selfIdRef.current);
          const aimAngle = myTank
            ? Math.atan2(mouseWorldRef.current.y - myTank.y, mouseWorldRef.current.x - myTank.x)
            : 0;
          const fire = isPlay && (mouseDownRef.current || keys.has(' '));
          const dash = isPlay && dashPressedRef.current;
          dashPressedRef.current = false;

          const localInput: PlayerInput = { dx, dy, aimAngle, fire, dash };

          // Skip ambient sim updates when Low Resources mode is enabled on menu/lobby
          const shouldStep = isPlay || (!profileRef.current.lowResources && screenRef.current === 'menu');
          if (shouldStep) {
            eng.step(dt, localInput);
          }

          // Client sends input immediately on movement/fire/dash changes, plus 20 Hz continuous updates
          if (isPlay && !isHostRef.current) {
            inputSendAccumRef.current += dt;
            const prevSent = lastSentInputRef.current;
            const inputChanged =
              Math.abs(dx - prevSent.dx) > 0.1 ||
              Math.abs(dy - prevSent.dy) > 0.1 ||
              fire !== prevSent.fire;
            if (inputChanged || dash || inputSendAccumRef.current >= 0.066) {
              inputSendAccumRef.current = 0;
              lastSentInputRef.current = { dx, dy, fire };
              netRef.current.sendInput({
                seq: inputSeqRef.current++,
                dx: Number(dx.toFixed(2)),
                dy: Number(dy.toFixed(2)),
                aim: Number(aimAngle.toFixed(2)),
                fire: fire ? 1 : 0,
                dash: dash ? 1 : 0,
              });
            }
          }

          rendererRef.current.render(
            ctx,
            eng,
            w,
            h,
            profileRef.current.lowResources,
            isMenuBg
          );

          // Dim background softly behind main menu
          if (screenRef.current === 'menu') {
            ctx.fillStyle = profileRef.current.lowResources
              ? 'rgba(14, 18, 21, 0.86)'
              : 'rgba(10, 14, 17, 0.62)';
            ctx.fillRect(0, 0, w, h);
          }
        }
      }

      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Touch handlers for mobile devices
  const handleJoystickStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.changedTouches[0];
    touchMoveRef.current = {
      active: true,
      id: t.identifier,
      startX: t.clientX,
      startY: t.clientY,
      dx: 0,
      dy: 0,
    };
  };
  const handleJoystickMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const tm = touchMoveRef.current;
    if (!tm.active) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === tm.id) {
        const rx = t.clientX - tm.startX;
        const ry = t.clientY - tm.startY;
        const max = 42;
        tm.dx = Math.max(-1, Math.min(1, rx / max));
        tm.dy = Math.max(-1, Math.min(1, ry / max));
      }
    }
  };
  const handleJoystickEnd = () => {
    touchMoveRef.current = { active: false, id: null, startX: 0, startY: 0, dx: 0, dy: 0 };
  };

  // Armory handlers
  const handleEquipSkin = (id: SkinId) => {
    sound.playClick();
    updateProfile((p) => {
      const loadout = { ...p.loadout, skin: id };
      syncLoadoutToLobby(loadout);
      return { ...p, loadout };
    });
  };
  const handleEquipColor = (id: ColorId) => {
    sound.playClick();
    updateProfile((p) => {
      const loadout = { ...p.loadout, color: id };
      syncLoadoutToLobby(loadout);
      return { ...p, loadout };
    });
  };
  const handleEquipTrail = (id: TrailId) => {
    sound.playClick();
    updateProfile((p) => {
      const loadout = { ...p.loadout, trail: id };
      syncLoadoutToLobby(loadout);
      return { ...p, loadout };
    });
  };
  const handleEquipKillEffect = (id: KillEffectId) => {
    sound.playClick();
    updateProfile((p) => {
      const loadout = { ...p.loadout, killEffect: id };
      syncLoadoutToLobby(loadout);
      return { ...p, loadout };
    });
  };
  const handleBuySkin = (id: SkinId, price: number) => {
    sound.playPowerUp();
    updateProfile((p) => {
      if (p.coins < price || p.unlockedSkins.includes(id)) return p;
      const loadout = { ...p.loadout, skin: id };
      syncLoadoutToLobby(loadout);
      return {
        ...p,
        coins: p.coins - price,
        unlockedSkins: [...p.unlockedSkins, id],
        loadout,
      };
    });
  };
  const handleBuyColor = (id: ColorId, price: number) => {
    sound.playPowerUp();
    updateProfile((p) => {
      if (p.coins < price || p.unlockedColors.includes(id)) return p;
      const loadout = { ...p.loadout, color: id };
      syncLoadoutToLobby(loadout);
      return {
        ...p,
        coins: p.coins - price,
        unlockedColors: [...p.unlockedColors, id],
        loadout,
      };
    });
  };
  const handleBuyTrail = (id: TrailId, price: number) => {
    sound.playPowerUp();
    updateProfile((p) => {
      if (p.coins < price || p.unlockedTrails.includes(id)) return p;
      const loadout = { ...p.loadout, trail: id };
      syncLoadoutToLobby(loadout);
      return {
        ...p,
        coins: p.coins - price,
        unlockedTrails: [...p.unlockedTrails, id],
        loadout,
      };
    });
  };
  const handleBuyKillEffect = (id: KillEffectId, price: number) => {
    sound.playPowerUp();
    updateProfile((p) => {
      if (p.coins < price || p.unlockedKillEffects.includes(id)) return p;
      const loadout = { ...p.loadout, killEffect: id };
      syncLoadoutToLobby(loadout);
      return {
        ...p,
        coins: p.coins - price,
        unlockedKillEffects: [...p.unlockedKillEffects, id],
        loadout,
      };
    });
  };

  const eng = engineRef.current;
  const selfTank = eng.tanks.find((t) => t.id === selfId) ?? null;
  const aliveCount = eng.tanks.filter((t) => t.alive).length;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0e1215]">
      {/* Primary Full-Viewport Arena Canvas */}
      <canvas
        ref={canvasRef}
        className={`fixed inset-0 h-full w-full ${screen === 'playing' ? 'cursor-crosshair' : ''}`}
      />

      {screen === 'menu' && (
        <MainMenu
          profile={profile}
          initialRoomCode={initialUrlRoom.current}
          errorMsg={errorMsg}
          onNameChange={(name) => updateProfile((p) => ({ ...p, name }))}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onOpenArmory={() => {
            sound.playClick();
            setArmoryOpen(true);
          }}
          onToggleLowResources={() => {
            sound.playClick();
            updateProfile((p) => ({ ...p, lowResources: !p.lowResources }));
          }}
          onToggleSound={() => {
            updateProfile((p) => ({ ...p, soundEnabled: !p.soundEnabled }));
          }}
          onClearError={() => setErrorMsg(null)}
        />
      )}

      {screen === 'lobby' && (
        <Lobby
          roomCode={roomCode}
          isHost={isHost}
          selfId={selfId}
          players={players}
          settings={settings}
          mapSeed={mapSeed}
          profile={profile}
          connectionNote={connectionNote}
          onLeave={handleLeave}
          onToggleReady={handleToggleReady}
          onUpdateSettings={handleUpdateSettings}
          onRegenMap={handleRegenMap}
          onAddBot={handleAddBot}
          onRemovePlayer={handleRemovePlayer}
          onStartMatch={handleStartMatch}
          onOpenArmory={() => {
            sound.playClick();
            setArmoryOpen(true);
          }}
          onToggleLowResources={() => {
            sound.playClick();
            updateProfile((p) => ({ ...p, lowResources: !p.lowResources }));
          }}
          onToggleSound={() => {
            updateProfile((p) => ({ ...p, soundEnabled: !p.soundEnabled }));
          }}
          onRetry={() => {
            if (lastJoinCodeRef.current) {
              void handleJoinRoom(lastJoinCodeRef.current);
            }
          }}
        />
      )}

      {screen === 'playing' && (
        <>
          <GameHUD
            aliveCount={aliveCount}
            totalCount={eng.tanks.length}
            elapsed={eng.elapsed}
            matchDurationSec={eng.settings.matchDurationSec}
            zoneActive={eng.zoneActive}
            countdown={eng.countdown}
            winnerPhase={eng.winnerPhase}
            winnerTimer={eng.winnerTimer}
            winnerName={eng.winnerName}
            winnerId={eng.winnerId}
            finalDuelBannerTimer={eng.finalDuelBannerTimer}
            finalDuelNames={eng.finalDuelNames}
            arenaClearBannerTimer={eng.arenaClearBannerTimer}
            nemesisBannerTimer={eng.nemesisBannerTimer}
            nemesisBannerName={eng.nemesisBannerName}
            nemesisId={nemesisId}
            selfId={selfId}
            starActive={eng.star.active}
            starRespawn={eng.star.respawnTimer}
            selfTank={selfTank}
            killFeed={eng.killFeed}
            lowResources={profile.lowResources}
            soundEnabled={profile.soundEnabled}
            roomCode={roomCode}
            onToggleLowResources={() => {
              sound.playClick();
              updateProfile((p) => ({ ...p, lowResources: !p.lowResources }));
            }}
            onToggleSound={() => {
              updateProfile((p) => ({ ...p, soundEnabled: !p.soundEnabled }));
            }}
            onSendEmote={handleSendEmote}
            onLeave={handleLeave}
          />

          {/* Touch Controls shown only on touch devices */}
          {isTouchDevice && selfTank?.alive && (
            <div className="fixed inset-x-0 bottom-4 z-25 flex items-end justify-between px-5 pointer-events-none">
              <div
                onTouchStart={handleJoystickStart}
                onTouchMove={handleJoystickMove}
                onTouchEnd={handleJoystickEnd}
                onTouchCancel={handleJoystickEnd}
                className="pointer-events-auto flex h-24 w-24 items-center justify-center rounded-full border-2 border-white/25 bg-[#0e1215]/55 text-[10px] font-bold text-white/60 touch-none"
              >
                MOVE
              </div>
              <div className="pointer-events-auto flex items-center gap-3">
                {selfTank.powerUps.dashCharges > 0 && (
                  <button
                    type="button"
                    onTouchStart={() => {
                      dashPressedRef.current = true;
                    }}
                    className="h-14 w-14 rounded-full border-2 border-[#facc15] bg-[#3d3107]/80 text-xs font-bold text-[#fde047]"
                  >
                    DASH
                  </button>
                )}
                <button
                  type="button"
                  onTouchStart={() => {
                    mouseDownRef.current = true;
                  }}
                  onTouchEnd={() => {
                    mouseDownRef.current = false;
                  }}
                  onTouchCancel={() => {
                    mouseDownRef.current = false;
                  }}
                  className="h-20 w-20 rounded-full border-2 border-[#e5a91a] bg-[#e5a91a]/75 text-sm font-extrabold text-[#0e1215] touch-none"
                >
                  FIRE
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {screen === 'postmatch' && matchSummary && (
        <PostMatchModal
          summary={matchSummary}
          selfId={selfId}
          isHost={isHost}
          prevTotalPoints={rewardAnim.prevTotalPoints}
          newTotalPoints={rewardAnim.newTotalPoints}
          tiersGained={rewardAnim.tiersGained}
          tierBonusCoins={rewardAnim.tierBonusCoins}
          lowResources={profile.lowResources}
          rivalScores={rivalScores}
          nemesisId={nemesisId}
          onPlayAgain={handlePlayAgain}
          onOpenArmory={() => {
            sound.playClick();
            setArmoryOpen(true);
          }}
          onReturnMenu={handleLeave}
        />
      )}

      {armoryOpen && (
        <Armory
          profile={profile}
          onClose={() => {
            sound.playClick();
            setArmoryOpen(false);
          }}
          onEquipSkin={handleEquipSkin}
          onEquipColor={handleEquipColor}
          onEquipTrail={handleEquipTrail}
          onEquipKillEffect={handleEquipKillEffect}
          onBuySkin={handleBuySkin}
          onBuyColor={handleBuyColor}
          onBuyTrail={handleBuyTrail}
          onBuyKillEffect={handleBuyKillEffect}
        />
      )}
    </div>
  );
}
