// Every effect a layer can have. To add one, add a line here: the file format, the Inspector and the renderer read it.

interface EffectInfo {
  /** Amount when none is given. */
  amount: number;
  /** Range and step of the slider. */
  min: number;
  max: number;
  step: number;
  unit: string;
  /** The CSS filter that draws it. `pxScale` is canvas pixels per project pixel, for amounts that are in pixels. */
  filter: (amount: number, pxScale: number) => string;
}

const list = {
  brightness: { amount: 1.2, min: 0, max: 3, step: 0.01, unit: 'x', filter: (a) => `brightness(${a})` },
  contrast: { amount: 1.2, min: 0, max: 3, step: 0.01, unit: 'x', filter: (a) => `contrast(${a})` },
  saturation: { amount: 1.5, min: 0, max: 3, step: 0.01, unit: 'x', filter: (a) => `saturate(${a})` },
  hue: { amount: 90, min: -180, max: 180, step: 1, unit: '°', filter: (a) => `hue-rotate(${a}deg)` },
  blur: { amount: 6, min: 0, max: 100, step: 0.5, unit: 'px', filter: (a, pxScale) => (a > 0 ? `blur(${a * pxScale}px)` : '') },
  grayscale: { amount: 1, min: 0, max: 1, step: 0.01, unit: '', filter: (a) => `grayscale(${a})` },
  invert: { amount: 1, min: 0, max: 1, step: 0.01, unit: '', filter: (a) => `invert(${a})` },
  sepia: { amount: 1, min: 0, max: 1, step: 0.01, unit: '', filter: (a) => `sepia(${a})` },
} satisfies Record<string, EffectInfo>;

export type EffectType = keyof typeof list;
export const EFFECTS: Record<EffectType, EffectInfo> = list;
export const EFFECT_TYPES = Object.keys(list) as [EffectType, ...EffectType[]];
