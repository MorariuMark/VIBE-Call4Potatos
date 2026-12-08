import * as THREE from 'three';
import type { SeededRng } from './toonAndOutlines.js';

export interface ValleyTextures {
  grass: THREE.CanvasTexture;
  path: THREE.CanvasTexture;
  plaza: THREE.CanvasTexture;
  soil: THREE.CanvasTexture;
  soilWet: THREE.CanvasTexture;
  bumpSoil: THREE.CanvasTexture;
  logs: THREE.CanvasTexture;
  bumpLogs: THREE.CanvasTexture;
  barnRed: THREE.CanvasTexture;
  redShingles: THREE.CanvasTexture;
  brownShingles: THREE.CanvasTexture;
  thatch: THREE.CanvasTexture;
  cobble: THREE.CanvasTexture;
  cliff: THREE.CanvasTexture;
  bumpStone: THREE.CanvasTexture;
  woodPlanks: THREE.CanvasTexture;
  water: THREE.CanvasTexture;
  waterfall: THREE.CanvasTexture;
  awningRed: THREE.CanvasTexture;
  awningBlue: THREE.CanvasTexture;
  plaster: THREE.CanvasTexture;
  leafOak: THREE.CanvasTexture;
  leafApple: THREE.CanvasTexture;
  leafOrange: THREE.CanvasTexture;
  leafCherry: THREE.CanvasTexture;
  heart: THREE.CanvasTexture;
  warningSign: THREE.CanvasTexture;
  disposeAll: () => void;
}

/**
 * Generates nearest-neighbor PS1 pixel textures and subtle bump maps with full disposal tracking.
 */
export function createValleyTextures(rng: SeededRng): ValleyTextures {
  const rand = rng.next;
  const created: THREE.CanvasTexture[] = [];

  const makePixelTexture = (
    size: number,
    drawFn: (g: CanvasRenderingContext2D, s: number) => void,
    repeatX = 1,
    repeatY = 1,
    isBump = false,
  ): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    if (g) {
      g.imageSmoothingEnabled = false;
      drawFn(g, size);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    if (!isBump) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.needsUpdate = true;
    created.push(tex);
    return tex;
  };

  const grass = makePixelTexture(
    64,
    (g, s) => {
      g.fillStyle = '#68a832';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        for (let x = 0; x < s; x += 2) {
          const r = rand();
          if (r < 0.16) {
            g.fillStyle = '#7ec23e';
            g.fillRect(x, y, 2, 2);
          } else if (r < 0.28) {
            g.fillStyle = '#589628';
            g.fillRect(x, y, 2, 2);
          }
        }
      }
      for (let i = 0; i < 42; i++) {
        const x = (rand() * (s - 3)) | 0;
        const y = (rand() * (s - 3)) | 0;
        g.fillStyle = rand() > 0.4 ? '#4a8021' : '#8fd649';
        g.fillRect(x, y, 1, 2);
        g.fillRect(x + 1, y + 1, 1, 1);
        g.fillRect(x + 2, y, 1, 2);
      }
      for (let i = 0; i < 8; i++) {
        const x = (rand() * (s - 2)) | 0;
        const y = (rand() * (s - 2)) | 0;
        g.fillStyle = rand() > 0.5 ? '#ffe85e' : '#ffffff';
        g.fillRect(x, y, 1, 1);
      }
    },
    48,
    44,
  );

  const path = makePixelTexture(32, (g, s) => {
    g.fillStyle = '#dfa34d';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 70; i++) {
      g.fillStyle = rand() > 0.5 ? '#efb969' : '#c78936';
      g.fillRect((rand() * s) | 0, (rand() * s) | 0, 2, 1);
    }
    for (let i = 0; i < 16; i++) {
      const x = (rand() * (s - 2)) | 0;
      const y = (rand() * (s - 2)) | 0;
      g.fillStyle = '#a66d2b';
      g.fillRect(x, y, 2, 2);
      g.fillStyle = '#f5cb82';
      g.fillRect(x, y, 1, 1);
    }
  });

  const plaza = makePixelTexture(
    64,
    (g, s) => {
      g.fillStyle = '#6c6866';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 8) {
        const off = ((y / 8) % 2) * 4;
        for (let x = -4; x < s + 4; x += 8) {
          g.fillStyle = rand() > 0.5 ? '#b3aba1' : '#9e968d';
          g.fillRect(x + off + 1, y + 1, 6, 6);
          g.fillStyle = '#cfc7bc';
          g.fillRect(x + off + 1, y + 1, 5, 1);
        }
      }
    },
    4,
    4,
  );

  const soil = makePixelTexture(64, (g, s) => {
    g.fillStyle = '#824b24';
    g.fillRect(0, 0, s, s);
    const rowH = s / 4;
    for (let r = 0; r < 4; r++) {
      const y0 = r * rowH;
      g.fillStyle = '#4e270f';
      g.fillRect(0, y0, s, 2);
      g.fillStyle = '#633416';
      g.fillRect(0, y0 + 2, s, 2);
      g.fillStyle = '#995c30';
      g.fillRect(0, y0 + 5, s, 6);
      g.fillStyle = '#b06d3b';
      g.fillRect(0, y0 + 6, s, 3);
      for (let x = 0; x < s; x += 2) {
        if (rand() < 0.45) {
          g.fillStyle = '#c47e49';
          g.fillRect(x, y0 + 7, 2, 1);
        }
        if (rand() < 0.35) {
          g.fillStyle = '#572c12';
          g.fillRect(x, y0 + 13, 2, 2);
        }
      }
    }
    for (let i = 0; i < 85; i++) {
      const px = (rand() * (s - 2)) | 0;
      const py = (rand() * (s - 2)) | 0;
      const r = rand();
      if (r < 0.4) {
        g.fillStyle = '#47220c';
        g.fillRect(px, py, 2, 1);
      } else if (r < 0.75) {
        g.fillStyle = '#ab6838';
        g.fillRect(px, py, 1, 1);
      } else {
        g.fillStyle = '#8c837a';
        g.fillRect(px, py, 2, 2);
        g.fillStyle = '#b8afa6';
        g.fillRect(px, py, 1, 1);
      }
    }
  });

  const soilWet = makePixelTexture(64, (g, s) => {
    g.fillStyle = '#4a2610';
    g.fillRect(0, 0, s, s);
    const rowH = s / 4;
    for (let r = 0; r < 4; r++) {
      const y0 = r * rowH;
      g.fillStyle = '#291306';
      g.fillRect(0, y0, s, 3);
      g.fillStyle = '#381b0a';
      g.fillRect(0, y0 + 3, s, 2);
      g.fillStyle = '#5c3116';
      g.fillRect(0, y0 + 6, s, 5);
      g.fillStyle = '#6e3c1d';
      g.fillRect(0, y0 + 7, s, 2);
      for (let x = 0; x < s; x += 3) {
        if (rand() < 0.32) {
          g.fillStyle = '#6a8ba8';
          g.fillRect(x, y0 + 1, 2, 1);
        }
      }
    }
    for (let i = 0; i < 75; i++) {
      const px = (rand() * (s - 2)) | 0;
      const py = (rand() * (s - 2)) | 0;
      g.fillStyle = rand() > 0.45 ? '#261105' : '#754222';
      g.fillRect(px, py, 2, 1);
    }
  });

  const bumpSoil = makePixelTexture(
    64,
    (g, s) => {
      g.fillStyle = '#707070';
      g.fillRect(0, 0, s, s);
      const rowH = s / 4;
      for (let r = 0; r < 4; r++) {
        const y0 = r * rowH;
        g.fillStyle = '#181818';
        g.fillRect(0, y0, s, 3);
        g.fillStyle = '#484848';
        g.fillRect(0, y0 + 3, s, 2);
        g.fillStyle = '#c8c8c8';
        g.fillRect(0, y0 + 5, s, 6);
        g.fillStyle = '#ffffff';
        g.fillRect(0, y0 + 7, s, 2);
        g.fillStyle = '#484848';
        g.fillRect(0, y0 + 12, s, 4);
      }
    },
    1,
    1,
    true,
  );

  const logs = makePixelTexture(
    32,
    (g, s) => {
      g.fillStyle = '#9c5d30';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 4) {
        g.fillStyle = '#472410';
        g.fillRect(0, y, s, 1);
        g.fillStyle = '#b87442';
        g.fillRect(0, y + 1, s, 1);
        g.fillStyle = '#874c25';
        g.fillRect(0, y + 3, s, 1);
      }
    },
    2,
    1.5,
  );

  const bumpLogs = makePixelTexture(
    32,
    (g, s) => {
      g.fillStyle = '#a0a0a0';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 4) {
        g.fillStyle = '#202020';
        g.fillRect(0, y, s, 1);
      }
    },
    2,
    1.5,
    true,
  );

  const barnRed = makePixelTexture(
    32,
    (g, s) => {
      g.fillStyle = '#b82924';
      g.fillRect(0, 0, s, s);
      for (let x = 0; x < s; x += 4) {
        g.fillStyle = '#821916';
        g.fillRect(x, 0, 1, s);
        g.fillStyle = '#cc3831';
        g.fillRect(x + 1, 0, 1, s);
      }
      g.fillStyle = '#f2ede4';
      g.fillRect(0, 0, s, 2);
      g.fillRect(0, s - 2, s, 2);
    },
    2,
    1,
  );

  const redShingles = makePixelTexture(
    32,
    (g, s) => {
      g.fillStyle = '#a83326';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 4) {
        const off = ((y / 4) % 2) * 4;
        g.fillStyle = '#6b1912';
        g.fillRect(0, y + 3, s, 1);
        for (let x = 0; x < s; x += 8) {
          g.fillStyle = '#c44635';
          g.fillRect((x + off) % s, y + 1, 6, 1);
          g.fillStyle = '#7a1f17';
          g.fillRect((x + off) % s, y, 1, 4);
        }
      }
    },
    2.5,
    2.5,
  );

  const brownShingles = makePixelTexture(
    32,
    (g, s) => {
      g.fillStyle = '#754930';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 4) {
        const off = ((y / 4) % 2) * 4;
        g.fillStyle = '#452717';
        g.fillRect(0, y + 3, s, 1);
        for (let x = 0; x < s; x += 8) {
          g.fillStyle = '#8f5d3f';
          g.fillRect((x + off) % s, y + 1, 6, 1);
        }
      }
    },
    2.5,
    2,
  );

  const thatch = makePixelTexture(
    32,
    (g, s) => {
      g.fillStyle = '#c99742';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        for (let x = 0; x < s; x += 2) {
          g.fillStyle = rand() > 0.5 ? '#e0b358' : '#a8772c';
          g.fillRect(x, y, 1, 2);
        }
      }
    },
    3,
    2,
  );

  const cobble = makePixelTexture(
    32,
    (g, s) => {
      g.fillStyle = '#585d66';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 6) {
        const off = ((y / 6) % 2) * 4;
        for (let x = -4; x < s + 4; x += 8) {
          g.fillStyle = rand() > 0.5 ? '#8e95a1' : '#7b828e';
          g.fillRect(x + off + 1, y + 1, 6, 4);
          g.fillStyle = '#aeb5c2';
          g.fillRect(x + off + 1, y + 1, 5, 1);
        }
      }
    },
    1.5,
    1.5,
  );

  const cliff = makePixelTexture(
    32,
    (g, s) => {
      g.fillStyle = '#8c5330';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 6) {
        g.fillStyle = '#522c16';
        g.fillRect(0, y, s, 1);
        for (let x = 0; x < s; x += 8) {
          g.fillStyle = rand() > 0.5 ? '#a6653c' : '#784527';
          g.fillRect(x + 1, y + 1, 6, 4);
        }
      }
    },
    3,
    1.5,
  );

  const bumpStone = makePixelTexture(
    32,
    (g, s) => {
      g.fillStyle = '#909090';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 6) {
        g.fillStyle = '#252525';
        g.fillRect(0, y, s, 1);
      }
    },
    2,
    2,
    true,
  );

  const woodPlanks = makePixelTexture(
    32,
    (g, s) => {
      g.fillStyle = '#a86b38';
      g.fillRect(0, 0, s, s);
      for (let x = 0; x < s; x += 4) {
        g.fillStyle = '#693b1a';
        g.fillRect(x, 0, 1, s);
        g.fillStyle = '#bf7e45';
        g.fillRect(x + 1, 0, 1, s);
      }
      g.fillStyle = '#47250e';
      for (let x = 2; x < s; x += 4) {
        g.fillRect(x, 3, 1, 1);
        g.fillRect(x, s - 4, 1, 1);
      }
    },
    2,
    2,
  );

  const water = makePixelTexture(
    64,
    (g, s) => {
      g.fillStyle = '#3184e8';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 4) {
        for (let x = 0; x < s; x += 8) {
          if (rand() < 0.35) {
            g.fillStyle = '#2468bf';
            g.fillRect(x, y, 6, 2);
          }
          if (rand() < 0.28) {
            g.fillStyle = '#7dc7ff';
            g.fillRect(x + 2, y + 1, 5, 1);
          }
        }
      }
      g.fillStyle = '#dff4ff';
      for (let y = 0; y < s; y += 4) {
        g.fillRect(0, y, 3 + ((y >> 2) % 2), 2);
        g.fillRect(s - 3 - ((y >> 2) % 2), y, 4, 2);
      }
    },
    1,
    9,
  );

  const waterfall = makePixelTexture(
    32,
    (g, s) => {
      g.fillStyle = '#4aa6ff';
      g.fillRect(0, 0, s, s);
      for (let x = 0; x < s; x += 4) {
        g.fillStyle = x % 8 === 0 ? '#a8e4ff' : '#2f7de0';
        g.fillRect(x, 0, 2, s);
      }
      for (let i = 0; i < 36; i++) {
        g.fillStyle = '#ffffff';
        g.fillRect((rand() * s) | 0, (rand() * s) | 0, 2, 4);
      }
    },
    1,
    2,
  );

  const makeStripeTex = (col1: string, col2: string) =>
    makePixelTexture(
      32,
      (g, s) => {
        for (let x = 0; x < s; x += 8) {
          g.fillStyle = col1;
          g.fillRect(x, 0, 4, s);
          g.fillStyle = col2;
          g.fillRect(x + 4, 0, 4, s);
        }
      },
      2,
      1,
    );

  const awningRed = makeStripeTex('#d9342b', '#f7f2e8');
  const awningBlue = makeStripeTex('#2d74d6', '#f7f2e8');

  const plaster = makePixelTexture(
    32,
    (g, s) => {
      g.fillStyle = '#f0dec0';
      g.fillRect(0, 0, s, s);
      g.fillStyle = '#5c3419';
      g.fillRect(0, 0, s, 3);
      g.fillRect(0, s - 3, s, 3);
      g.fillRect(0, 0, 3, s);
      g.fillRect(s - 3, 0, 3, s);
      g.fillRect(15, 0, 2, s);
    },
    2,
    1,
  );

  const makeFoliageTex = (
    base: string,
    mid: string,
    dark: string,
    fruit: string | null = null,
    hi: string | null = null,
  ) =>
    makePixelTexture(
      32,
      (g, s) => {
        g.fillStyle = base;
        g.fillRect(0, 0, s, s);
        for (let y = 0; y < s; y += 2) {
          for (let x = 0; x < s; x += 2) {
            const r = rand();
            if (r < 0.28) {
              g.fillStyle = mid;
              g.fillRect(x, y, 2, 2);
            } else if (r < 0.52) {
              g.fillStyle = dark;
              g.fillRect(x, y, 2, 2);
            }
          }
        }
        if (fruit && hi) {
          const spots: [number, number][] = [
            [4, 5],
            [16, 4],
            [25, 10],
            [8, 17],
            [20, 22],
            [13, 27],
          ];
          for (const [fx, fy] of spots) {
            g.fillStyle = '#26100a';
            g.fillRect(fx - 1, fy - 1, 5, 5);
            g.fillStyle = fruit;
            g.fillRect(fx, fy, 3, 3);
            g.fillStyle = hi;
            g.fillRect(fx, fy, 1, 1);
          }
        }
      },
      2,
      2,
    );

  const leafOak = makeFoliageTex('#3c8f26', '#5cc232', '#286619');
  const leafApple = makeFoliageTex('#3c8f26', '#5cc232', '#286619', '#e62b22', '#ff857d');
  const leafOrange = makeFoliageTex('#3c8f26', '#5cc232', '#286619', '#ff941a', '#ffe066');
  const leafCherry = makeFoliageTex('#f285b5', '#ffb3d4', '#c75888', '#fff0f7', '#ffffff');

  const heart = makePixelTexture(16, (g) => {
    const rows = [
      '..KKK....KKK....',
      '.KRRRK..KRRRK...',
      'KRWRRRKKRRRRRK..',
      'KRRRRRRRRRRRRK..',
      'KRRRRRRRRRRRRK..',
      '.KRRRRRRRRRRK...',
      '..KRRRRRRRRK....',
      '...KRRRRRRK.....',
      '....KRRRRK......',
      '.....KRRK.......',
      '......KK........',
    ];
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] === 'K') {
          g.fillStyle = '#3b0b19';
          g.fillRect(c, r + 2, 1, 1);
        } else if (row[c] === 'R') {
          g.fillStyle = '#ff3b72';
          g.fillRect(c, r + 2, 1, 1);
        } else if (row[c] === 'W') {
          g.fillStyle = '#ffb3c9';
          g.fillRect(c, r + 2, 1, 1);
        }
      }
    });
  });

  const warningSign = makePixelTexture(16, (g) => {
    const rows = [
      '......KKKK......',
      '.....KRRRRK.....',
      '.....KRWWRK.....',
      '....KRRWWRRK....',
      '....KRRWWRRK....',
      '...KRRRWWRRRK...',
      '...KRRRWWRRRK...',
      '..KRRRRWWRRRRK..',
      '..KRRRRWWRRRRK..',
      '.KRRRRRRRRRRRRK.',
      '.KRRRRRWWRRRRRK.',
      'KRRRRRRWWRRRRRRK',
      'KRRRRRRRRRRRRRRK',
      '.KKKKKKKKKKKKKK.',
    ];
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] === 'K') {
          g.fillStyle = '#450a0a';
          g.fillRect(c, r + 1, 1, 1);
        } else if (row[c] === 'R') {
          g.fillStyle = '#ef4444';
          g.fillRect(c, r + 1, 1, 1);
        } else if (row[c] === 'W') {
          g.fillStyle = '#fef08a';
          g.fillRect(c, r + 1, 1, 1);
        }
      }
    });
  });

  return {
    grass,
    path,
    plaza,
    soil,
    soilWet,
    bumpSoil,
    logs,
    bumpLogs,
    barnRed,
    redShingles,
    brownShingles,
    thatch,
    cobble,
    cliff,
    bumpStone,
    woodPlanks,
    water,
    waterfall,
    awningRed,
    awningBlue,
    plaster,
    leafOak,
    leafApple,
    leafOrange,
    leafCherry,
    heart,
    warningSign,
    disposeAll: () => {
      for (const tex of created) {
        tex.dispose();
      }
      created.length = 0;
    },
  };
}
