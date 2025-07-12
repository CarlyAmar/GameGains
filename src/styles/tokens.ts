// Design System Tokens - GameGains MVP
export const ColorTokens = {
  // Primary Background Colors
  bgPrimary: '#0C0C0C',      // Deep black canvas
  bgSecondary: '#1A1A1A',    // Secondary panels
  bgTertiary: '#2A2A2A',     // Elevated surfaces
  
  // Accent Colors
  accentPrimary: '#FFD300',   // Golden yellow - primary CTAs
  accentSecondary: '#FFA500', // Orange - secondary actions
  accentTertiary: '#FF6B00',  // Red-orange - warnings
  
  // Text Colors
  textPrimary: '#EAEAEA',     // Primary text - high contrast
  textSecondary: '#A0A0A0',   // Secondary text - medium contrast
  textTertiary: '#707070',    // Tertiary text - low contrast
  
  // Status Colors
  success: '#00FF88',         // Win states, positive values
  danger: '#FF4444',          // Loss states, negative values
  warning: '#FFB800',         // Caution states, pending
  info: '#00AAFF',           // Informational states
  
  // Transparency Overlays
  overlayLight: 'rgba(255, 255, 255, 0.1)',
  overlayDark: 'rgba(0, 0, 0, 0.7)',
  overlayAccent: 'rgba(255, 211, 0, 0.15)'
} as const;

export const TypographyTokens = {
  // Font Families
  fontPrimary: 'Inter, system-ui, -apple-system, sans-serif',
  fontMono: "'Roboto Mono', 'Monaco', monospace",
  
  // Font Weights
  weights: {
    light: 300,
    regular: 400,
    medium: 500,
    semibold: 600,
    bold: 700
  },
  
  // Typography Scale
  scale: {
    displayLarge: { size: '72px', lineHeight: '1.1', weight: 700 },
    displayMedium: { size: '48px', lineHeight: '1.2', weight: 600 },
    displaySmall: { size: '32px', lineHeight: '1.3', weight: 600 },
    heading1: { size: '24px', lineHeight: '1.4', weight: 600 },
    heading2: { size: '20px', lineHeight: '1.4', weight: 500 },
    bodyLarge: { size: '18px', lineHeight: '1.5', weight: 400 },
    bodyMedium: { size: '16px', lineHeight: '1.5', weight: 400 },
    bodySmall: { size: '14px', lineHeight: '1.5', weight: 400 },
    caption: { size: '12px', lineHeight: '1.4', weight: 400 },
    micro: { size: '10px', lineHeight: '1.3', weight: 400 }
  }
} as const;

export const SpacingTokens = {
  micro: '4px',
  small: '8px',
  medium: '16px',
  large: '24px',
  xlarge: '32px',
  xxlarge: '48px'
} as const;

export const AnimationTokens = {
  durations: {
    micro: '150ms',
    small: '250ms',
    medium: '350ms',
    large: '500ms',
    xlarge: '800ms'
  },
  
  easings: {
    standard: 'cubic-bezier(0.4, 0, 0.2, 1)',
    accelerate: 'cubic-bezier(0.4, 0, 1, 1)',
    decelerate: 'cubic-bezier(0, 0, 0.2, 1)',
    bounce: 'cubic-bezier(0.68, -0.55, 0.265, 1.55)'
  }
} as const;

export const BreakpointTokens = {
  mobile: '320px',
  tablet: '768px',
  desktop: '1024px',
  largeDesktop: '1440px'
} as const;

export const LayoutTokens = {
  containerWidth: '1280px',
  gameCanvas: { width: '1280px', height: '720px' },
  sidebarWidth: '280px',
  sidebarCollapsed: '240px',
  headerHeight: '64px',
  headerMobile: '56px',
  footerHeight: '120px',
  footerMobile: '80px',
  gridColumns: 12,
  gridGutter: '20px',
  baseUnit: '8px'
} as const;