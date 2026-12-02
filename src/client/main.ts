import './styles.css';
import { RoomState } from '../shared/types.js';
import { SoundEngine } from './audio/soundEngine.js';
import { GameEngine } from './game/gameEngine.js';
import { preloadCustomCarModels } from './game/modelLoader.js';
import { recordRaceProgression } from './game/progression.js';
import { loadSettings } from './game/settings.js';
import { NetworkClient } from './net/networkClient.js';
import { HudManager } from './ui/hudManager.js';
import { MenuManager } from './ui/menuManager.js';

const gameContainer = document.getElementById('game-container')!;
const uiOverlay = document.getElementById('ui-overlay')!;
const hudRoot = document.getElementById('hud-root')!;

const sound = new SoundEngine();
const initialSettings = loadSettings();
preloadCustomCarModels();

let currentRoom: RoomState | null = null;
let engine!: GameEngine;
let menu!: MenuManager;

const hud = new HudManager(hudRoot, () => {
  if (!engine.isRaceActive()) return;
  engine.setPaused(true);
  menu.showSettings(engine.getSettings(), engine.getFps(), 'none');
});

const net = new NetworkClient({
  onRoomUpdate(room) {
    currentRoom = room;
    menu.setIdentity(net.playerId);
    engine.setTrackAndMood(room.trackId, room.lightingMood);

    if (room.phase === 'lobby') {
      engine.setRaceActive(false);
      menu.showLobby(room);
    } else if (room.phase === 'countdown' || room.phase === 'racing') {
      if (!engine.isRaceActive()) {
        menu.hide();
        engine.setRaceActive(true);
      }
    }
  },
  onSnapshot(snapshot) {
    if (!engine.isRaceActive() && (snapshot.phase === 'countdown' || snapshot.phase === 'racing')) {
      menu.hide();
      engine.setRaceActive(true);
    }
    engine.handleSnapshot(snapshot);
  },
  onPodium(entries) {
    engine.setPaused(false);
    hud.show(false);
    sound.updateContinuous(false, 'apex_gt', 0, 0.1, 0, false, 0, 0, 'none', null);
    sound.updateSpatialRivals(false, 0, 0, 0, 0, 0, []);

    const me = entries.find((e) => e.id === net.playerId);
    if (me) {
      const updated = recordRaceProgression(me.fansEarned, me.rank === 1, me.wrecksDealt);
      menu.setProgression(updated);
    }
    menu.showPodium(entries, currentRoom);
  },
  onError(msg) {
    menu.setError(msg);
  },
  onDisconnect() {
    currentRoom = null;
    engine.setRaceActive(false);
    menu.showHome();
  },
});

engine = new GameEngine(gameContainer, sound, hud, net, (paused) => {
  if (paused) {
    menu.showPause(engine.getSettings(), engine.getFps());
  } else {
    menu.hide();
  }
});

menu = new MenuManager(uiOverlay, initialSettings, {
  onQuickPlay(name, carId, skinId, modId) {
    sound.unlock();
    net.quickPlay(name, carId, skinId, modId, (res) => {
      if (!res.ok || !res.room) {
        menu.setError(res.error || 'Could not quick-join.');
        return;
      }
      currentRoom = res.room;
      menu.setIdentity(net.playerId);
      engine.setTrackAndMood(res.room.trackId, res.room.lightingMood);
      if (res.hotJoined) {
        menu.hide();
        engine.setRaceActive(true);
        hud.showBanner('HOT-JOINED LIVE RACE!', '#4ade80', 1800);
      } else {
        menu.showLobby(res.room);
      }
    });
  },
  onCreateRoom(name, carId, skinId, modId) {
    sound.unlock();
    net.createRoom(name, carId, skinId, modId, (res) => {
      if (!res.ok || !res.room) {
        menu.setError(res.error || 'Could not create room.');
        return;
      }
      currentRoom = res.room;
      menu.setIdentity(net.playerId);
      engine.setTrackAndMood(res.room.trackId, res.room.lightingMood);
      menu.showLobby(res.room);
    });
  },
  onJoinRoom(code, name, carId, skinId, modId) {
    sound.unlock();
    net.joinRoom(code, name, carId, skinId, modId, (res) => {
      if (!res.ok || !res.room) {
        menu.setError(res.error || 'Could not join room.');
        return;
      }
      currentRoom = res.room;
      menu.setIdentity(net.playerId);
      engine.setTrackAndMood(res.room.trackId, res.room.lightingMood);
      if (res.hotJoined) {
        menu.hide();
        engine.setRaceActive(true);
        hud.showBanner('HOT-JOINED LIVE RACE!', '#4ade80', 1800);
      } else {
        menu.showLobby(res.room);
      }
    });
  },
  onRefreshPublicRooms(cb) {
    net.listPublicRooms(cb);
  },
  onSelectCar(carId) {
    net.selectCar(carId);
  },
  onSelectSkin(skinId) {
    net.selectSkin(skinId);
  },
  onSelectMod(modId) {
    net.selectMod(modId);
  },
  onToggleFillBots(fillBots) {
    net.setFillBots(fillBots);
  },
  onUpdateRoomSettings(patch) {
    net.updateRoomSettings(patch);
  },
  onStartRace() {
    sound.unlock();
    net.startRace();
  },
  onRematch() {
    sound.unlock();
    engine.setRaceActive(false);
    net.rematch();
  },
  onReturnLobby() {
    engine.setRaceActive(false);
    net.returnLobby();
  },
  onLeaveRoom() {
    currentRoom = null;
    engine.setRaceActive(false);
    net.leaveRoom();
    menu.showHome();
  },
  onResume() {
    engine.setPaused(false);
    menu.hide();
  },
  onSettingsChanged(nextSettings) {
    engine.applySettings(nextSettings);
  },
});
