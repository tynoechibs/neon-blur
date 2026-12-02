import { CAR_LIST, getCarSpec } from '../../shared/cars.js';
import { getCarSkin, SKIN_LIST } from '../../shared/skins.js';
import {
  BotDifficulty,
  CarId,
  GameMode,
  LightingMood,
  MOD_LIST,
  ModId,
  PodiumEntry,
  PublicRoomSummary,
  RoomSettings,
  RoomState,
  SkinId,
  TRACK_LIST,
  TrackId,
} from '../../shared/types.js';
import { getRankTier, loadProgression, PlayerProgression } from '../game/progression.js';
import {
  DEFAULT_SETTINGS,
  GameSettings,
  PostProcessMode,
  presetToGraphics,
  QualityPreset,
  saveSettings,
  ShadowQuality,
  SpeedUnit,
} from '../game/settings.js';
import { formatTimeMs } from './hudManager.js';

export interface MenuCallbacks {
  onQuickPlay: (name: string, carId: CarId, skinId: SkinId, modId: ModId) => void;
  onCreateRoom: (name: string, carId: CarId, skinId: SkinId, modId: ModId) => void;
  onJoinRoom: (code: string, name: string, carId: CarId, skinId: SkinId, modId: ModId) => void;
  onRefreshPublicRooms: (cb: (rooms: PublicRoomSummary[]) => void) => void;
  onSelectCar: (carId: CarId) => void;
  onSelectSkin: (skinId: SkinId) => void;
  onSelectMod: (modId: ModId) => void;
  onToggleFillBots: (fillBots: boolean) => void;
  onUpdateRoomSettings: (patch: Partial<RoomSettings>) => void;
  onStartRace: () => void;
  onRematch: () => void;
  onReturnLobby: () => void;
  onLeaveRoom: () => void;
  onResume: () => void;
  onSettingsChanged: (settings: GameSettings) => void;
}

type MenuView = 'home' | 'lobby' | 'pause' | 'podium' | 'settings' | 'none';
type SettingsTab = 'graphics' | 'audio' | 'camera';

export class MenuManager {
  private root: HTMLElement;
  private cb: MenuCallbacks;

  private playerName: string;
  private selectedCar: CarId;
  private selectedSkin: SkinId;
  private selectedMod: ModId;
  private errorMessage = '';
  private currentView: MenuView = 'home';
  private returnView: MenuView = 'home';
  private settingsTab: SettingsTab = 'graphics';

  private roomState: RoomState | null = null;
  private publicRooms: PublicRoomSummary[] = [];
  private myId = '';
  private podiumEntries: PodiumEntry[] = [];
  private progression: PlayerProgression = loadProgression();

  private settings: GameSettings;
  private currentFps = 60;

  constructor(root: HTMLElement, initialSettings: GameSettings, callbacks: MenuCallbacks) {
    this.root = root;
    this.settings = { ...initialSettings };
    this.cb = callbacks;

    this.playerName = localStorage.getItem('neonblur_name') || '';
    const savedCar = localStorage.getItem('neonblur_car') as CarId | null;
    this.selectedCar = savedCar && CAR_LIST.some((c) => c.id === savedCar) ? savedCar : 'apex_gt';
    const savedSkin = localStorage.getItem('neonblur_skin') as SkinId | null;
    this.selectedSkin =
      savedSkin && SKIN_LIST.some((s) => s.id === savedSkin) ? savedSkin : 'midnight_sapphire';
    const savedMod = localStorage.getItem('neonblur_mod') as ModId | null;
    this.selectedMod =
      savedMod && MOD_LIST.some((m) => m.id === savedMod) ? savedMod : 'overcharge';

    this.render();
    this.refreshPublicRooms();
  }

  public setIdentity(playerId: string): void {
    this.myId = playerId;
  }

  public setError(msg: string): void {
    this.errorMessage = msg;
    if (this.currentView === 'home' || this.currentView === 'lobby') {
      this.render();
    }
  }

  public setProgression(prog: PlayerProgression): void {
    this.progression = prog;
  }

  public refreshPublicRooms(): void {
    this.cb.onRefreshPublicRooms((rooms) => {
      this.publicRooms = rooms;
      if (this.currentView === 'home') {
        this.renderPublicRoomList();
      }
    });
  }

  public showHome(): void {
    this.roomState = null;
    this.errorMessage = '';
    this.progression = loadProgression();
    this.currentView = 'home';
    this.render();
    this.refreshPublicRooms();
  }

  public showLobby(room: RoomState): void {
    this.roomState = room;
    this.errorMessage = '';
    this.currentView = 'lobby';
    const me = room.players.find((p) => p.id === this.myId);
    if (me) {
      this.selectedCar = me.carId;
      this.selectedSkin = me.skinId;
      this.selectedMod = me.modId;
    }
    this.render();
  }

  public showPause(settings: GameSettings, fps: number): void {
    this.settings = { ...settings };
    this.currentFps = fps;
    this.currentView = 'pause';
    this.render();
  }

  public showSettings(settings: GameSettings, fps: number, returnTo?: MenuView): void {
    this.settings = { ...settings };
    this.currentFps = fps;
    this.returnView =
      returnTo ?? (this.currentView === 'settings' ? this.returnView : this.currentView);
    this.currentView = 'settings';
    this.render();
  }

  public showPodium(entries: PodiumEntry[], room: RoomState | null): void {
    this.podiumEntries = entries;
    this.roomState = room;
    this.progression = loadProgression();
    this.currentView = 'podium';
    this.render();
  }

  public hide(): void {
    this.currentView = 'none';
    this.root.innerHTML = '';
    this.root.classList.add('hidden');
  }

  public getView(): string {
    return this.currentView;
  }

  private savePrefs(): void {
    localStorage.setItem('neonblur_name', this.playerName);
    localStorage.setItem('neonblur_car', this.selectedCar);
    localStorage.setItem('neonblur_skin', this.selectedSkin);
    localStorage.setItem('neonblur_mod', this.selectedMod);
  }

  private commitSettings(rerender = false): void {
    saveSettings(this.settings);
    this.cb.onSettingsChanged({ ...this.settings });
    if (rerender) this.render();
  }

  private renderSkinSelector(): string {
    const activeSkin = getCarSkin(this.selectedSkin, this.selectedCar);
    return `
      <div class="skin-bar">
        <span class="skin-bar-label">PAINT FINISH: <strong id="skin-active-name">${activeSkin.name}</strong></span>
        <div class="skin-swatches">
          ${SKIN_LIST.map((s) => {
            const active = s.id === this.selectedSkin;
            return `
              <button type="button" class="skin-swatch ${active ? 'selected' : ''}" data-skin="${s.id}" title="${s.name}" style="--s-body:${s.bodyColor}; --s-stripe:${s.stripeColor}">
                <span class="swatch-half"></span>
                <span class="swatch-stripe"></span>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  private renderModSelector(): string {
    return `
      <div class="section-label">TACTICAL MOD (PASSIVE PERK)</div>
      <div class="mod-grid">
        ${MOD_LIST.map((m) => {
          const active = m.id === this.selectedMod;
          return `
            <button type="button" class="mod-card ${active ? 'selected' : ''}" data-mod="${m.id}" style="--mod-accent:${m.accent}">
              <div class="mod-name">${m.name}</div>
              <div class="mod-desc">${m.tagline}</div>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  private renderCarSelector(): string {
    return `
      <div class="car-grid">
        ${CAR_LIST.map((car) => {
          const active = car.id === this.selectedCar;
          return `
            <button type="button" class="car-card ${active ? 'selected' : ''}" data-car="${car.id}" style="--car-accent: ${car.accentColor}">
              <div class="car-card-top">
                <div>
                  <div class="car-name">${car.name}</div>
                  <div class="car-arch">${car.archetype}</div>
                </div>
                <span class="car-swatch" style="background:${car.accentColor}"></span>
              </div>
              <div class="stat-rows">
                ${this.statBar('SPEED', car.stats.topSpeed)}
                ${this.statBar('ACCEL', car.stats.acceleration)}
                ${this.statBar('HANDL', car.stats.handling)}
                ${this.statBar('ARMOR', car.stats.armor)}
              </div>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  private statBar(label: string, val: number): string {
    return `
      <div class="stat-row">
        <span class="stat-label">${label}</span>
        <div class="stat-track"><div class="stat-fill" style="width:${val}%"></div></div>
        <span class="stat-val">${val}</span>
      </div>
    `;
  }

  private renderPublicRoomList(): void {
    const container = this.root.querySelector('#public-rooms-list');
    if (!container) return;

    if (this.publicRooms.length === 0) {
      container.innerHTML = `<div class="public-empty">No live public lobbies right now — click <strong>QUICK PLAY</strong> or <strong>CREATE ROOM</strong> to host!</div>`;
      return;
    }

    container.innerHTML = this.publicRooms
      .map((r) => {
        const trackName = TRACK_LIST.find((t) => t.id === r.trackId)?.name ?? r.trackId;
        const badge =
          r.phase === 'lobby'
            ? '<span class="pub-tag open">OPEN LOBBY</span>'
            : r.canHotJoin
              ? '<span class="pub-tag hot">LIVE · HOT-JOIN</span>'
              : '<span class="pub-tag full">IN RACE</span>';
        return `
          <div class="public-room-row">
            <div class="pub-info">
              <strong>${r.code}</strong> · ${this.escapeHtml(r.hostName)}
              <span class="pub-meta">${trackName} · ${r.gameMode.toUpperCase()} · ${r.humanCount}/${r.maxPlayers}</span>
            </div>
            ${badge}
            <button type="button" class="btn btn-small btn-pub-join" data-code="${r.code}" ${!r.canHotJoin ? 'disabled' : ''}>
              ${r.phase === 'lobby' ? 'JOIN' : 'HOT-JOIN'}
            </button>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll<HTMLButtonElement>('.btn-pub-join').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.code;
        if (!code) return;
        const nameInput = this.root.querySelector<HTMLInputElement>('#input-name');
        this.playerName = nameInput?.value.trim() || this.playerName || 'DRIVER';
        this.savePrefs();
        this.cb.onJoinRoom(code, this.playerName, this.selectedCar, this.selectedSkin, this.selectedMod);
      });
    });
  }

  private renderSettingsPanel(): string {
    const s = this.settings;
    return `
      <div class="panel panel-settings">
        <div class="settings-header">
          <div>
            <div class="pause-title" style="margin-bottom:2px">SETTINGS</div>
            <div class="brand-sub">PERFORMANCE · AUDIO MIX · CAMERA &amp; HUD (${Math.round(this.currentFps)} FPS)</div>
          </div>
          <button id="btn-settings-close" class="btn btn-primary">DONE</button>
        </div>

        <div class="settings-tabs">
          <button class="tab-btn ${this.settingsTab === 'graphics' ? 'active' : ''}" data-tab="graphics">GRAPHICS</button>
          <button class="tab-btn ${this.settingsTab === 'audio' ? 'active' : ''}" data-tab="audio">SOUND</button>
          <button class="tab-btn ${this.settingsTab === 'camera' ? 'active' : ''}" data-tab="camera">CAMERA &amp; HUD</button>
        </div>

        ${
          this.settingsTab === 'graphics'
            ? `
          <div class="settings-body">
            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-title">QUALITY PRESET</div>
                <div class="setting-desc">Choose LOW for maximum FPS on laptops, MEDIUM for balanced 60 FPS, or HIGH for SSAO + 2K shadows.</div>
              </div>
              <div class="segmented seg-4">
                <button class="seg-btn ${s.preset === 'auto' ? 'active' : ''}" data-preset="auto">AUTO</button>
                <button class="seg-btn ${s.preset === 'low' ? 'active' : ''}" data-preset="low">LOW</button>
                <button class="seg-btn ${s.preset === 'medium' ? 'active' : ''}" data-preset="medium">MED</button>
                <button class="seg-btn ${s.preset === 'high' ? 'active' : ''}" data-preset="high">HIGH</button>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-title">RENDER RESOLUTION</div>
                <div class="setting-desc">Lower scale reduces GPU pixel load dramatically without changing HUD sharpness.</div>
              </div>
              <div class="segmented">
                <button class="seg-btn ${s.resolutionScale <= 0.72 ? 'active' : ''}" data-res="0.7">70%</button>
                <button class="seg-btn ${s.resolutionScale > 0.72 && s.resolutionScale <= 0.9 ? 'active' : ''}" data-res="0.85">85%</button>
                <button class="seg-btn ${s.resolutionScale > 0.9 ? 'active' : ''}" data-res="1.0">100%</button>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-title">DYNAMIC SUN SHADOWS</div>
                <div class="setting-desc">Cars always keep grounded contact shadows even with dynamic sun shadows OFF.</div>
              </div>
              <div class="segmented">
                <button class="seg-btn ${s.shadows === 'off' ? 'active' : ''}" data-shadows="off">OFF</button>
                <button class="seg-btn ${s.shadows === 'medium' ? 'active' : ''}" data-shadows="medium">MED (1K)</button>
                <button class="seg-btn ${s.shadows === 'high' ? 'active' : ''}" data-shadows="high">HIGH (2K)</button>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-title">POST-PROCESSING</div>
                <div class="setting-desc">SSAO adds ambient occlusion micro-shadows but requires an extra render pass.</div>
              </div>
              <div class="segmented">
                <button class="seg-btn ${s.postProcess === 'off' ? 'active' : ''}" data-pp="off">OFF</button>
                <button class="seg-btn ${s.postProcess === 'bloom' ? 'active' : ''}" data-pp="bloom">BLOOM</button>
                <button class="seg-btn ${s.postProcess === 'ssao' ? 'active' : ''}" data-pp="ssao">BLOOM+SSAO</button>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-title">PARTICLE &amp; SMOKE DENSITY</div>
                <div class="setting-desc">Controls tire smoke, impact sparks, and explosion debris count.</div>
              </div>
              <div class="segmented seg-2">
                <button class="seg-btn ${s.particles === 'low' ? 'active' : ''}" data-part="low">LOW</button>
                <button class="seg-btn ${s.particles === 'high' ? 'active' : ''}" data-part="high">HIGH</button>
              </div>
            </div>
          </div>
        `
            : this.settingsTab === 'audio'
              ? `
          <div class="settings-body">
            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-title">MASTER VOLUME (<span id="val-master">${Math.round(s.masterVolume * 100)}%</span>)</div>
                <div class="setting-desc">Overall game output level.</div>
              </div>
              <div class="audio-row">
                <input id="sl-master" type="range" min="0" max="100" value="${Math.round(s.masterVolume * 100)}" />
                <button id="btn-mute-set" class="btn btn-small">${s.muted ? 'UNMUTE' : 'MUTE'}</button>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-title">ENGINE &amp; RIVAL DOPPLER (<span id="val-engine">${Math.round(s.engineVolume * 100)}%</span>)</div>
                <div class="setting-desc">Your engine combustion drone/rasp plus 3D spatial rival vehicles.</div>
              </div>
              <div class="audio-row">
                <input id="sl-engine" type="range" min="0" max="100" value="${Math.round(s.engineVolume * 100)}" />
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-title">WEAPONS &amp; IMPACTS (<span id="val-sfx">${Math.round(s.sfxVolume * 100)}%</span>)</div>
                <div class="setting-desc">Shunt, Shock, Mines, Bolts, collisions, countdowns, and gear shifts.</div>
              </div>
              <div class="audio-row">
                <input id="sl-sfx" type="range" min="0" max="100" value="${Math.round(s.sfxVolume * 100)}" />
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-title">TIRES, CURBS &amp; WIND (<span id="val-amb">${Math.round(s.ambienceVolume * 100)}%</span>)</div>
                <div class="setting-desc">Drift squeal, curb rumble strips, and high-speed wind rush.</div>
              </div>
              <div class="audio-row">
                <input id="sl-amb" type="range" min="0" max="100" value="${Math.round(s.ambienceVolume * 100)}" />
              </div>
            </div>
          </div>
        `
              : `
          <div class="settings-body">
            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-title">CHASE CAMERA BASE FOV (<span id="val-fov">${s.baseFov}°</span>)</div>
                <div class="setting-desc">Wider FOV increases peripheral vision and sense of speed.</div>
              </div>
              <div class="audio-row">
                <input id="sl-fov" type="range" min="55" max="75" value="${s.baseFov}" />
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-title">CAMERA SHAKE</div>
                <div class="setting-desc">Road vibration and impact/explosion screen shake intensity.</div>
              </div>
              <div class="segmented">
                <button class="seg-btn ${s.cameraShake === 0 ? 'active' : ''}" data-shake="0">OFF</button>
                <button class="seg-btn ${s.cameraShake === 0.5 ? 'active' : ''}" data-shake="0.5">50%</button>
                <button class="seg-btn ${s.cameraShake === 1 ? 'active' : ''}" data-shake="1">100%</button>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-title">SPEEDOMETER UNITS</div>
                <div class="setting-desc">Display vehicle speed in kilometers or miles per hour.</div>
              </div>
              <div class="segmented seg-2">
                <button class="seg-btn ${s.speedUnit === 'kmh' ? 'active' : ''}" data-unit="kmh">KM/H</button>
                <button class="seg-btn ${s.speedUnit === 'mph' ? 'active' : ''}" data-unit="mph">MPH</button>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-title">SHOW FPS COUNTER</div>
                <div class="setting-desc">Display live framerate and active quality mode in top-right HUD.</div>
              </div>
              <div class="segmented seg-2">
                <button class="seg-btn ${s.showFps ? 'active' : ''}" data-fps="1">ON</button>
                <button class="seg-btn ${!s.showFps ? 'active' : ''}" data-fps="0">OFF</button>
              </div>
            </div>
          </div>
        `
        }

        <div class="settings-footer">
          <button id="btn-settings-reset" class="btn btn-ghost">RESET DEFAULTS</button>
          <span class="settings-saved-note">Changes apply live &amp; save automatically</span>
        </div>
      </div>
    `;
  }

  private render(): void {
    if (this.currentView === 'none') {
      this.hide();
      return;
    }
    this.root.classList.remove('hidden');

    if (this.currentView === 'settings') {
      this.root.innerHTML = this.renderSettingsPanel();
      this.bindSettingsEvents();
      return;
    }

    if (this.currentView === 'home') {
      const urlCode = new URLSearchParams(window.location.search).get('room') || '';
      const tier = getRankTier(this.progression.totalFans);
      this.root.innerHTML = `
        <div class="panel panel-home">
          <div class="brand-header brand-header-row">
            <div>
              <div class="brand-title">NEON <span>BLUR</span></div>
              <div class="brand-sub">URBAN STREET COMBAT RACING // LVL ${tier.level} ${tier.title} · ${this.progression.totalFans} FANS (${this.progression.wins} WINS)</div>
            </div>
            <button id="btn-open-settings" class="btn btn-ghost">⚙ SETTINGS</button>
          </div>

          ${this.errorMessage ? `<div class="error-banner">${this.errorMessage}</div>` : ''}

          <div class="home-form-row">
            <label class="field-group">
              <span>DRIVER CALLSIGN</span>
              <input id="input-name" type="text" maxlength="14" placeholder="ENTER NAME" value="${this.escapeHtml(this.playerName)}" />
            </label>
          </div>

          <div class="section-label">SELECT CHASSIS</div>
          ${this.renderCarSelector()}
          ${this.renderSkinSelector()}
          ${this.renderModSelector()}

          <div class="home-actions">
            <a href="/world-preview.html" class="btn btn-ghost">WORLD PREVIEW</a>
            <a href="/car-preview.html" class="btn btn-ghost">HERO GARAGE</a>
            <button id="btn-quickplay" class="btn btn-primary">⚡ QUICK PLAY</button>
            <button id="btn-create" class="btn btn-ghost">CREATE ROOM</button>
            <div class="join-group">
              <input id="input-code" type="text" maxlength="4" placeholder="CODE" value="${this.escapeHtml(urlCode.toUpperCase())}" />
              <button id="btn-join" class="btn btn-accent">JOIN</button>
            </div>
          </div>

          <div class="public-rooms-box">
            <div class="pub-header">
              <span class="section-label" style="margin:0">LIVE PUBLIC ROOMS (HOT-JOIN SUPPORTED)</span>
              <button id="btn-refresh-rooms" class="btn btn-small">REFRESH</button>
            </div>
            <div id="public-rooms-list" class="public-rooms-list">Loading lobbies...</div>
          </div>

          <div class="controls-strip">
            <span><kbd>WASD</kbd> / GAMEPAD DRIVE</span>
            <span><kbd>SPACE</kbd> DRIFT</span>
            <span><kbd>Q</kbd>/<kbd>E</kbd> CYCLE · <kbd>X</kbd> DROP</span>
            <span><kbd>LMB</kbd>/<kbd>F</kbd> FIRE FWD</span>
            <span><kbd>RMB</kbd>/<kbd>R</kbd> FIRE BACK</span>
            <span><kbd>C</kbd> REAR VIEW</span>
            <a href="/credits.html" target="_blank" rel="noopener">ASSET CREDITS</a>
          </div>
        </div>
      `;
      this.bindHomeEvents();
      this.renderPublicRoomList();
    } else if (this.currentView === 'lobby' && this.roomState) {
      const room = this.roomState;
      const isHost = room.hostId === this.myId;
      const botCount = room.fillBots ? Math.max(0, 8 - room.players.length) : 0;

      this.root.innerHTML = `
        <div class="panel panel-lobby">
          <div class="lobby-header">
            <div>
              <div class="section-label">ROOM CODE (${room.isPublic ? 'PUBLIC · HOT-JOIN ON' : 'PRIVATE'})</div>
              <div class="room-code-row">
                <span class="room-code">${room.code}</span>
                <button id="btn-copy-code" class="btn btn-small">COPY LINK</button>
              </div>
            </div>
            <div class="header-btn-group">
              <button id="btn-open-settings" class="btn btn-ghost">⚙ SETTINGS</button>
              <button id="btn-leave" class="btn btn-ghost">LEAVE</button>
            </div>
          </div>

          ${this.errorMessage ? `<div class="error-banner">${this.errorMessage}</div>` : ''}

          <div class="lobby-columns">
            <div class="lobby-col">
              <div class="section-label">GRID (${room.players.length + botCount} / 8 RACERS)</div>
              <div class="roster-list">
                ${room.players
                  .map((p) => {
                    const spec = getCarSpec(p.carId);
                    const modName = MOD_LIST.find((m) => m.id === p.modId)?.name ?? '';
                    return `
                      <div class="roster-row ${p.id === this.myId ? 'me' : ''}">
                        <span class="roster-dot" style="background:${spec.accentColor}"></span>
                        <span class="roster-name">${this.escapeHtml(p.name)} ${p.isHost ? '<em class="tag-host">HOST</em>' : ''}</span>
                        <span class="roster-car">${spec.name} · ${modName}</span>
                      </div>
                    `;
                  })
                  .join('')}
                ${
                  botCount > 0
                    ? `<div class="roster-bots-note">+ ${botCount} AI BOT${botCount > 1 ? 'S' : ''} (${room.botDifficulty.toUpperCase()}) FILLING GRID</div>`
                    : ''
                }
              </div>

              <div class="lobby-rules-box">
                <div class="section-label">RACE SETUP ${isHost ? '(HOST CONTROLS)' : '(HOST ONLY)'}</div>
                <div class="rule-row">
                  <span>CIRCUIT</span>
                  <div class="segmented">
                    ${TRACK_LIST.map(
                      (t) =>
                        `<button type="button" class="seg-btn ${room.trackId === t.id ? 'active' : ''}" data-track="${t.id}" ${!isHost ? 'disabled' : ''}>${t.name.split(' ')[0]}</button>`
                    ).join('')}
                  </div>
                </div>
                <div class="rule-row">
                  <span>TIME / LIGHTING</span>
                  <div class="segmented">
                    <button type="button" class="seg-btn ${room.lightingMood === 'golden_hour' ? 'active' : ''}" data-mood="golden_hour" ${!isHost ? 'disabled' : ''}>GOLDEN</button>
                    <button type="button" class="seg-btn ${room.lightingMood === 'clear_noon' ? 'active' : ''}" data-mood="clear_noon" ${!isHost ? 'disabled' : ''}>NOON</button>
                    <button type="button" class="seg-btn ${room.lightingMood === 'overcast_dusk' ? 'active' : ''}" data-mood="overcast_dusk" ${!isHost ? 'disabled' : ''}>DUSK</button>
                  </div>
                </div>
                <div class="rule-row">
                  <span>MODE</span>
                  <div class="segmented">
                    <button type="button" class="seg-btn ${room.gameMode === 'combat' ? 'active' : ''}" data-mode="combat" ${!isHost ? 'disabled' : ''}>COMBAT</button>
                    <button type="button" class="seg-btn ${room.gameMode === 'pure_race' ? 'active' : ''}" data-mode="pure_race" ${!isHost ? 'disabled' : ''}>PURE RACE</button>
                    <button type="button" class="seg-btn ${room.gameMode === 'destruction' ? 'active' : ''}" data-mode="destruction" ${!isHost ? 'disabled' : ''}>DESTRUCT</button>
                  </div>
                </div>
                <div class="rule-row rule-row-split">
                  <div>
                    <span>LAPS</span>
                    <div class="segmented">
                      <button type="button" class="seg-btn ${room.totalLaps === 2 ? 'active' : ''}" data-laps="2" ${!isHost ? 'disabled' : ''}>2</button>
                      <button type="button" class="seg-btn ${room.totalLaps === 3 ? 'active' : ''}" data-laps="3" ${!isHost ? 'disabled' : ''}>3</button>
                      <button type="button" class="seg-btn ${room.totalLaps === 5 ? 'active' : ''}" data-laps="5" ${!isHost ? 'disabled' : ''}>5</button>
                    </div>
                  </div>
                  <div>
                    <span>AI SKILL</span>
                    <div class="segmented">
                      <button type="button" class="seg-btn ${room.botDifficulty === 'casual' ? 'active' : ''}" data-diff="casual" ${!isHost ? 'disabled' : ''}>EASY</button>
                      <button type="button" class="seg-btn ${room.botDifficulty === 'pro' ? 'active' : ''}" data-diff="pro" ${!isHost ? 'disabled' : ''}>PRO</button>
                      <button type="button" class="seg-btn ${room.botDifficulty === 'ruthless' ? 'active' : ''}" data-diff="ruthless" ${!isHost ? 'disabled' : ''}>ACE</button>
                    </div>
                  </div>
                </div>
              </div>

              <label class="bot-toggle ${!isHost ? 'disabled' : ''}">
                <input id="chk-bots" type="checkbox" ${room.fillBots ? 'checked' : ''} ${!isHost ? 'disabled' : ''} />
                <span>FILL EMPTY SLOTS WITH AI BOTS (UP TO 8 RACERS)</span>
              </label>

              ${
                isHost
                  ? `<button id="btn-start-race" class="btn btn-primary btn-wide">START ${room.totalLaps}-LAP RACE</button>`
                  : `<div class="waiting-host">WAITING FOR HOST TO START RACE...</div>`
              }
            </div>

            <div class="lobby-col">
              <div class="section-label">SELECT YOUR CHASSIS, PAINT &amp; TACTICAL MOD</div>
              ${this.renderCarSelector()}
              ${this.renderSkinSelector()}
              ${this.renderModSelector()}
            </div>
          </div>
        </div>
      `;
      this.bindLobbyEvents();
    } else if (this.currentView === 'pause') {
      const isHost = this.roomState?.hostId === this.myId;
      const s = this.settings;
      this.root.innerHTML = `
        <div class="panel panel-pause">
          <div class="pause-title">PAUSED</div>
          <div class="pause-section">
            <div class="section-label">QUICK GRAPHICS PRESET (${Math.round(this.currentFps)} FPS)</div>
            <div class="segmented seg-4">
              <button class="seg-btn ${s.preset === 'auto' ? 'active' : ''}" data-preset="auto">AUTO</button>
              <button class="seg-btn ${s.preset === 'low' ? 'active' : ''}" data-preset="low">LOW</button>
              <button class="seg-btn ${s.preset === 'medium' ? 'active' : ''}" data-preset="medium">MED</button>
              <button class="seg-btn ${s.preset === 'high' ? 'active' : ''}" data-preset="high">HIGH</button>
            </div>
          </div>

          <div class="pause-section">
            <div class="section-label">MASTER VOLUME</div>
            <div class="audio-row">
              <input id="slider-vol" type="range" min="0" max="100" value="${Math.round(s.masterVolume * 100)}" />
              <button id="btn-mute" class="btn btn-small">${s.muted ? 'UNMUTE' : 'MUTE'}</button>
            </div>
          </div>

          <div class="pause-controls">
            <div><kbd>WASD</kbd>/GAMEPAD Drive · <kbd>SPACE</kbd> Drift · <kbd>C</kbd> Rear View</div>
            <div><kbd>Q</kbd>/<kbd>E</kbd> Cycle · <kbd>X</kbd> Drop · <kbd>LMB</kbd>/<kbd>F</kbd> Fire Fwd · <kbd>RMB</kbd>/<kbd>R</kbd> Fire Back</div>
          </div>

          <div class="pause-actions">
            <button id="btn-resume" class="btn btn-primary btn-wide">RESUME RACE</button>
            <button id="btn-open-settings" class="btn btn-ghost">⚙ FULL GRAPHICS &amp; AUDIO SETTINGS</button>
            ${isHost ? `<button id="btn-back-lobby" class="btn btn-accent">END TO LOBBY</button>` : ''}
            <button id="btn-leave" class="btn btn-ghost">LEAVE ROOM</button>
          </div>
        </div>
      `;
      this.bindPauseEvents();
    } else if (this.currentView === 'podium') {
      const isHost = this.roomState?.hostId === this.myId;
      const tier = getRankTier(this.progression.totalFans);
      const trackName =
        TRACK_LIST.find((t) => t.id === this.roomState?.trackId)?.name ?? 'HARBOR EXPRESSWAY';
      this.root.innerHTML = `
        <div class="panel panel-podium">
          <div class="brand-header">
            <div class="brand-title">RACE <span>RESULTS</span></div>
            <div class="brand-sub">${trackName} · LVL ${tier.level} ${tier.title} (${this.progression.totalFans} TOTAL FANS)</div>
          </div>

          <table class="podium-table">
            <thead>
              <tr>
                <th>POS</th>
                <th>RACER</th>
                <th>CHASSIS</th>
                <th>TIME</th>
                <th>WRECKS</th>
                <th>FANS</th>
              </tr>
            </thead>
            <tbody>
              ${this.podiumEntries
                .map((e) => {
                  const spec = getCarSpec(e.carId);
                  const isMe = e.id === this.myId;
                  return `
                    <tr class="${isMe ? 'row-me' : ''} ${e.rank <= 3 ? `rank-${e.rank}` : ''}">
                      <td class="col-pos">#${e.rank}</td>
                      <td>
                        ${this.escapeHtml(e.name)}
                        ${e.isBot ? '<span class="tag-bot">AI</span>' : ''}
                        ${e.award ? `<span class="tag-award">${e.award}</span>` : ''}
                      </td>
                      <td><span class="car-dot" style="background:${spec.accentColor}"></span>${spec.name}</td>
                      <td>${e.finished ? formatTimeMs(e.finishTimeMs) : 'DNF'}</td>
                      <td>${e.wrecksDealt} / ${e.wrecksTaken}</td>
                      <td><strong>+${e.fansEarned}</strong></td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>

          <div class="podium-actions">
            ${
              isHost
                ? `
                  <button id="btn-rematch" class="btn btn-primary">REMATCH</button>
                  <button id="btn-back-lobby" class="btn btn-accent">CHANGE TRACK / LOBBY</button>
                `
                : `<div class="waiting-host">WAITING FOR HOST TO START REMATCH...</div>`
            }
            <button id="btn-leave" class="btn btn-ghost">LEAVE ROOM</button>
          </div>
        </div>
      `;
      this.bindPodiumEvents();
    }
  }

  private bindSettingsEvents(): void {
    this.root.querySelector('#btn-settings-close')?.addEventListener('click', () => {
      if (this.returnView === 'none') {
        this.cb.onResume();
      } else {
        this.currentView = this.returnView;
        this.render();
      }
    });

    this.root.querySelector('#btn-settings-reset')?.addEventListener('click', () => {
      this.settings = { ...DEFAULT_SETTINGS };
      this.commitSettings(true);
    });

    this.root.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.settingsTab = btn.dataset.tab as SettingsTab;
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.preset as QualityPreset;
        this.settings.preset = preset;
        const base = presetToGraphics(preset === 'auto' ? 'medium' : preset);
        this.settings = { ...this.settings, ...base };
        this.commitSettings(true);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-res]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.settings.resolutionScale = Number(btn.dataset.res);
        this.commitSettings(true);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-shadows]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.settings.shadows = btn.dataset.shadows as ShadowQuality;
        this.commitSettings(true);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.settings.postProcess = btn.dataset.pp as PostProcessMode;
        this.commitSettings(true);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-part]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.settings.particles = btn.dataset.part as 'low' | 'high';
        this.commitSettings(true);
      });
    });

    const bindSlider = (id: string, valId: string, setter: (v: number) => void, suffix = '%') => {
      const el = this.root.querySelector<HTMLInputElement>(id);
      const valEl = this.root.querySelector(valId);
      el?.addEventListener('input', () => {
        const raw = Number(el.value);
        if (valEl) valEl.textContent = `${raw}${suffix}`;
        setter(raw);
        this.commitSettings(false);
      });
    };

    bindSlider('#sl-master', '#val-master', (v) => {
      this.settings.masterVolume = v / 100;
    });
    bindSlider('#sl-engine', '#val-engine', (v) => {
      this.settings.engineVolume = v / 100;
    });
    bindSlider('#sl-sfx', '#val-sfx', (v) => {
      this.settings.sfxVolume = v / 100;
    });
    bindSlider('#sl-amb', '#val-amb', (v) => {
      this.settings.ambienceVolume = v / 100;
    });
    bindSlider('#sl-fov', '#val-fov', (v) => {
      this.settings.baseFov = v;
    }, '°');

    this.root.querySelector('#btn-mute-set')?.addEventListener('click', () => {
      this.settings.muted = !this.settings.muted;
      this.commitSettings(true);
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-shake]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.settings.cameraShake = Number(btn.dataset.shake);
        this.commitSettings(true);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-unit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.settings.speedUnit = btn.dataset.unit as SpeedUnit;
        this.commitSettings(true);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-fps]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.settings.showFps = btn.dataset.fps === '1';
        this.commitSettings(true);
      });
    });
  }

  private bindCarCardClicks(notifyServer: boolean): void {
    this.root.querySelectorAll<HTMLButtonElement>('.car-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const carId = btn.dataset.car as CarId;
        if (!carId) return;
        this.selectedCar = carId;
        this.savePrefs();
        if (notifyServer) this.cb.onSelectCar(carId);
        this.root.querySelectorAll('.car-card').forEach((c) => {
          c.classList.toggle('selected', (c as HTMLElement).dataset.car === carId);
        });
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('.skin-swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        const skinId = btn.dataset.skin as SkinId;
        if (!skinId) return;
        this.selectedSkin = skinId;
        this.savePrefs();
        if (notifyServer) this.cb.onSelectSkin(skinId);
        this.root.querySelectorAll('.skin-swatch').forEach((s) => {
          s.classList.toggle('selected', (s as HTMLElement).dataset.skin === skinId);
        });
        const label = this.root.querySelector('#skin-active-name');
        if (label) {
          label.textContent = getCarSkin(skinId, this.selectedCar).name;
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('.mod-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const modId = btn.dataset.mod as ModId;
        if (!modId) return;
        this.selectedMod = modId;
        this.savePrefs();
        if (notifyServer) this.cb.onSelectMod(modId);
        this.root.querySelectorAll('.mod-card').forEach((m) => {
          m.classList.toggle('selected', (m as HTMLElement).dataset.mod === modId);
        });
      });
    });
  }

  private bindHomeEvents(): void {
    const nameInput = this.root.querySelector<HTMLInputElement>('#input-name')!;
    const codeInput = this.root.querySelector<HTMLInputElement>('#input-code')!;

    this.root.querySelector('#btn-open-settings')?.addEventListener('click', () => {
      this.showSettings(this.settings, this.currentFps, 'home');
    });

    this.root.querySelector('#btn-refresh-rooms')?.addEventListener('click', () => {
      this.refreshPublicRooms();
    });

    nameInput.addEventListener('input', () => {
      this.playerName = nameInput.value;
      this.savePrefs();
    });

    codeInput.addEventListener('input', () => {
      codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    });

    this.bindCarCardClicks(false);

    this.root.querySelector('#btn-quickplay')?.addEventListener('click', () => {
      this.playerName = nameInput.value.trim() || 'DRIVER';
      this.savePrefs();
      this.cb.onQuickPlay(this.playerName, this.selectedCar, this.selectedSkin, this.selectedMod);
    });

    this.root.querySelector('#btn-create')?.addEventListener('click', () => {
      this.playerName = nameInput.value.trim() || 'DRIVER';
      this.savePrefs();
      this.cb.onCreateRoom(this.playerName, this.selectedCar, this.selectedSkin, this.selectedMod);
    });

    const doJoin = () => {
      const code = codeInput.value.trim().toUpperCase();
      if (code.length !== 4) {
        this.setError('Enter a valid 4-letter Room Code.');
        return;
      }
      this.playerName = nameInput.value.trim() || 'DRIVER';
      this.savePrefs();
      this.cb.onJoinRoom(code, this.playerName, this.selectedCar, this.selectedSkin, this.selectedMod);
    };

    this.root.querySelector('#btn-join')?.addEventListener('click', doJoin);
    codeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doJoin();
    });
  }

  private bindLobbyEvents(): void {
    this.bindCarCardClicks(true);

    this.root.querySelector('#btn-open-settings')?.addEventListener('click', () => {
      this.showSettings(this.settings, this.currentFps, 'lobby');
    });

    this.root.querySelector('#btn-copy-code')?.addEventListener('click', (ev) => {
      if (!this.roomState) return;
      const url = `${window.location.origin}/?room=${this.roomState.code}`;
      navigator.clipboard?.writeText(url).catch(() => {});
      const btn = ev.currentTarget as HTMLButtonElement;
      btn.textContent = 'COPIED!';
      window.setTimeout(() => {
        btn.textContent = 'COPY LINK';
      }, 1200);
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-track]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onUpdateRoomSettings({ trackId: btn.dataset.track as TrackId });
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-mood]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onUpdateRoomSettings({ lightingMood: btn.dataset.mood as LightingMood });
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onUpdateRoomSettings({ gameMode: btn.dataset.mode as GameMode });
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-laps]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onUpdateRoomSettings({ totalLaps: Number(btn.dataset.laps) });
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onUpdateRoomSettings({ botDifficulty: btn.dataset.diff as BotDifficulty });
      });
    });

    this.root.querySelector<HTMLInputElement>('#chk-bots')?.addEventListener('change', (ev) => {
      this.cb.onToggleFillBots((ev.currentTarget as HTMLInputElement).checked);
    });

    this.root.querySelector('#btn-start-race')?.addEventListener('click', () => {
      this.cb.onStartRace();
    });

    this.root.querySelector('#btn-leave')?.addEventListener('click', () => {
      this.cb.onLeaveRoom();
    });
  }

  private bindPauseEvents(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.preset as QualityPreset;
        this.settings.preset = preset;
        const base = presetToGraphics(preset === 'auto' ? 'medium' : preset);
        this.settings = { ...this.settings, ...base };
        this.commitSettings(true);
      });
    });

    this.root.querySelector<HTMLInputElement>('#slider-vol')?.addEventListener('input', (ev) => {
      this.settings.masterVolume = Number((ev.currentTarget as HTMLInputElement).value) / 100;
      this.commitSettings(false);
    });

    this.root.querySelector('#btn-mute')?.addEventListener('click', () => {
      this.settings.muted = !this.settings.muted;
      this.commitSettings(true);
    });

    this.root.querySelector('#btn-open-settings')?.addEventListener('click', () => {
      this.showSettings(this.settings, this.currentFps, 'pause');
    });

    this.root.querySelector('#btn-resume')?.addEventListener('click', () => this.cb.onResume());
    this.root.querySelector('#btn-back-lobby')?.addEventListener('click', () => this.cb.onReturnLobby());
    this.root.querySelector('#btn-leave')?.addEventListener('click', () => this.cb.onLeaveRoom());
  }

  private bindPodiumEvents(): void {
    this.root.querySelector('#btn-rematch')?.addEventListener('click', () => this.cb.onRematch());
    this.root.querySelector('#btn-back-lobby')?.addEventListener('click', () => this.cb.onReturnLobby());
    this.root.querySelector('#btn-leave')?.addEventListener('click', () => this.cb.onLeaveRoom());
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
