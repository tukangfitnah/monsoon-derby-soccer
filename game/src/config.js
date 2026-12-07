// Monsoon Derby — tuning numbers, teams and palette in one place.
// Direction (unslop): wet, electric, scrappy night football. Deep-green striped pitch,
// amber floodlights, rain streaks, chalk-white HUD type. The chrome stays quiet; the
// goal explosion (confetti + jumping crowd) is the one rich moment.
// Logical playfield is a fixed 1280x720; the renderer scales it to the window.

export const FIELD = { width: 1280, height: 720 };

// The pitch itself, inside the stands. Goals sit on its left and right edges.
export const PITCH = { x: 64, y: 96, w: 1152, h: 528 };
export const GOAL = { halfMouth: 62, depth: 26, post: 6 };
export const CENTRE = { x: 640, y: 360 };

// One real second is half a match minute: 180 real seconds play a full 90 minutes.
export const MATCH_SECONDS = 180;
export const HALFTIME_AT = 90;

export const STEP = 1 / 60;

export const BALL = {
  radius: 7,
  friction: 0.55, // exponential damping per second on a free ball
  maxSpeed: 900,
  controlRadius: 26, // a slow ball this close to a player is trapped
  controlSpeed: 380, // a ball faster than this cannot be trapped
  passSpeed: 560,
  shootSpeed: 760,
  dribbleOffset: 19, // ball sits this far ahead of its owner's feet
};

export const PLAYER = {
  radius: 13,
  accel: 2600,
  walkSpeed: 215,
  sprintSpeed: 325,
  carrierFactor: 0.9, // the ball carrier runs a touch slower
  tackleLunge: 430,
  tackleTime: 0.15,
  tackleCooldown: 1.4,
  tackleRadius: 34,
  staminaMax: 100,
  sprintDrain: 24,
  staminaRegen: 13,
  lowStamina: 30, // below this a player runs at 0.82x
};

export const AI = {
  presserChase: 0.98,
  interceptorLane: 0.55,
  keeperLine: 26, // how far off the goal line the keeper stands
  keeperDive: 520,
  keeperReact: 0.22, // seconds before the keeper reacts to a shot
  teammateSupport: 150,
  shotRange: 190,
  passPressure: 120,
};

export const ECONOMY = {
  passCoin: 1,
  tackleCoin: 2,
  shotOnTargetCoin: 2,
  goalCoin: 10,
  comboMax: 5,
  upgradeMaxLevel: 3,
  upgradeGrowth: 1.8,
  upgrades: {
    powerShot: { base: 15, label: 'Power Shot' },
    sprintBoots: { base: 12, label: 'Sprint Boots' },
    ironLungs: { base: 10, label: 'Iron Lungs' },
    energyDrink: { cost: 5, label: 'Energy Drink' },
  },
};

export const TEAMS = {
  home: {
    key: 'home',
    name: 'Banyan Rovers',
    short: 'BAN',
    kit: '#f4f7f2',
    trim: '#0fa968',
    // GK, DF, DF, FW, FW — x/y are kickoff formation spots.
    players: [
      { name: 'Agus', role: 'Keeper', x: 108, y: 360 },
      { name: 'Rian', role: 'Presser', x: 330, y: 220 },
      { name: 'Bimo', role: 'Presser', x: 330, y: 500 },
      { name: 'Sakti', role: 'Interceptor', x: 560, y: 290 },
      { name: 'Dedi', role: 'Interceptor', x: 560, y: 430 },
    ],
  },
  away: {
    key: 'away',
    name: 'Coral Strikers',
    short: 'COR',
    kit: '#ff6a4d',
    trim: '#1c2733',
    players: [
      { name: 'Kian', role: 'Keeper', x: 1172, y: 360 },
      { name: 'Vega', role: 'Presser', x: 950, y: 220 },
      { name: 'Raka', role: 'Presser', x: 950, y: 500 },
      { name: 'Timo', role: 'Interceptor', x: 720, y: 290 },
      { name: 'Ezra', role: 'Interceptor', x: 720, y: 430 },
    ],
  },
};

export const PALETTE = {
  backdrop: '#0b1220',
  standTop: '#131c2e',
  standBottom: '#101827',
  grassA: '#2e7d46',
  grassB: '#2a7340',
  grassWet: '#27653a',
  line: '#eef6ee',
  lineSoft: 'rgba(238,246,238,0.55)',
  goalNet: 'rgba(255,255,255,0.85)',
  text: '#f4f7f2',
  muted: '#aebfc9',
  amber: '#ffc53d',
  amberDim: '#d9a521',
  red: '#ff5d5d',
  blue: '#6ec1ff',
  panel: 'rgba(10,17,28,0.92)',
  panelEdge: '#2c3d52',
  rain: 'rgba(174,205,226,0.5)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'monsoon-derby.best';
