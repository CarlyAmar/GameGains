export const ColorTokens = {
  // Primary Background Colors - Black Theme
  bgPrimary: '#000000',      // Pure black canvas
  bgSecondary: '#0A0A0A',    // Card backgrounds
  bgTertiary: '#1A1A1A',     // Panel backgrounds
  
  // Accent Colors - Yellow Theme
  accentPrimary: '#FFD300',   // Golden yellow CTAs
  accentSecondary: '#FFA500', // Orange secondary actions
  accentTertiary: '#FF6B00',  // Red-orange warnings
  
  // Text Colors
  textPrimary: '#FFFFFF',     // Pure white text
  textSecondary: '#E0E0E0',   // Light gray secondary
  textTertiary: '#A0A0A0',    // Medium gray tertiary
  
  // Status Colors
  success: '#00FF88',         // Win states
  danger: '#FF4444',          // Loss states
  warning: '#FFB800',         // Pending states
  info: '#00AAFF',           // Information
  
  // Utility Colors
  overlayLight: 'rgba(255, 255, 255, 0.1)',
  overlayDark: 'rgba(0, 0, 0, 0.7)',
  overlayAccent: 'rgba(255, 211, 0, 0.15)',
  borderAccent: 'rgba(255, 211, 0, 0.2)',
  glowYellow: 'rgba(255, 211, 0, 0.3)'
} as const;

export const Typography = {
  displayLarge: { fontSize: '72px', lineHeight: '78px', fontWeight: '800' },
  displayMedium: { fontSize: '48px', lineHeight: '52px', fontWeight: '700' },
  displaySmall: { fontSize: '36px', lineHeight: '40px', fontWeight: '600' },
  headingLarge: { fontSize: '32px', lineHeight: '38px', fontWeight: '600' },
  headingMedium: { fontSize: '24px', lineHeight: '28px', fontWeight: '600' },
  headingSmall: { fontSize: '20px', lineHeight: '24px', fontWeight: '500' },
  bodyLarge: { fontSize: '18px', lineHeight: '26px', fontWeight: '400' },
  bodyMedium: { fontSize: '16px', lineHeight: '24px', fontWeight: '400' },
  bodySmall: { fontSize: '14px', lineHeight: '20px', fontWeight: '400' },
  caption: { fontSize: '12px', lineHeight: '16px', fontWeight: '400' },
  micro: { fontSize: '10px', lineHeight: '14px', fontWeight: '500' }
} as const;

export const Spacing = {
  xs: '4px', sm: '8px', md: '16px', lg: '24px', xl: '32px', xxl: '48px', xxxl: '64px'
} as const;

export const Animation = {
  smooth: 'cubic-bezier(0.4, 0, 0.2, 1)',
  bounce: 'cubic-bezier(0.68, -0.55, 0.265, 1.55)',
  durations: { fast: '150ms', normal: '250ms', slow: '350ms', slower: '500ms' }
} as const;

// Legacy token aliases for backward compatibility
export const TypographyTokens = {
  fontPrimary: '"Inter", "Segoe UI", "Arial", sans-serif',
  fontSecondary: '"Fira Code", "Monaco", monospace',
  ...Typography
} as const;

export const SpacingTokens = Spacing;
export const AnimationTokens = Animation;