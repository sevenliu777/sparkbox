import { Platform } from 'react-native';

export type ResolvedTheme = 'light' | 'dark';

export interface ThemePalette {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceSubtle: string;
  border: string;
  borderSubtle: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  tagBg: string;
  tagText: string;
  pin: string;
  pinSoft: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  highlightBg: string;
  tabBarBg: string;
  shadow: string;
  overlay: string;
}

export const Palettes: Record<ResolvedTheme, ThemePalette> = {
  // 温暖淡黄书本页质感（日光书页）
  light: {
    background: '#F6EEDB',
    surface: '#FCF8EE',
    surfaceElevated: '#FFFDF6',
    surfaceSubtle: '#EDE2C8',
    border: '#D9CBAF',
    borderSubtle: '#E8DCC2',
    text: '#2B2318',
    textSecondary: '#685B48',
    textMuted: '#998A73',
    accent: '#B55828',
    accentSoft: '#F5E1D1',
    accentText: '#FFFDF8',
    tagBg: '#E4EDE5',
    tagText: '#35634E',
    pin: '#B57614',
    pinSoft: '#F7E7C0',
    danger: '#B9382C',
    dangerSoft: '#F6DDD9',
    success: '#2F7A4D',
    successSoft: '#DDF0E3',
    warning: '#C2611A',
    warningSoft: '#F8E3CD',
    highlightBg: '#F4D573',
    tabBarBg: '#F9F2E1',
    shadow: '#4A381D',
    overlay: 'rgba(34, 26, 16, 0.44)',
  },
  // 暖灯夜读质感（配套暗色书页）
  dark: {
    background: '#191611',
    surface: '#231F18',
    surfaceElevated: '#2B261E',
    surfaceSubtle: '#322C22',
    border: '#40382B',
    borderSubtle: '#302A20',
    text: '#F2E9D8',
    textSecondary: '#BCB09A',
    textMuted: '#867A67',
    accent: '#E0814E',
    accentSoft: '#3E291D',
    accentText: '#FFFDF8',
    tagBg: '#22332A',
    tagText: '#87C1A5',
    pin: '#E5A336',
    pinSoft: '#3B2D14',
    danger: '#EA6F66',
    dangerSoft: '#3E201D',
    success: '#5AC484',
    successSoft: '#1B3827',
    warning: '#EC934B',
    warningSoft: '#3E2816',
    highlightBg: '#6B531B',
    tabBarBg: '#1E1A14',
    shadow: '#000000',
    overlay: 'rgba(10, 8, 6, 0.68)',
  },
};

export const BookFonts = {
  serif: Platform.select({
    ios: 'Georgia',
    android: 'serif',
    default: 'Georgia, "Noto Serif SC", "Songti SC", serif',
  }),
};

export const Radii = {
  sm: 8,
  md: 12,
  lg: 15,
  xl: 22,
  pill: 999,
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
} as const;
