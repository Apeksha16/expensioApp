import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { authColors, authSpacing } from '../../auth/tokens';
import { AuthLottieIcon, type AuthLottieKind } from './AuthLottieIcon';

const HERO_SIZE = 148;

export type AuthHeroVisualKind =
  | 'phone'
  | 'lock'
  | 'mail'
  | 'otp'
  | 'user'
  | 'userPlus'
  | 'key'
  | 'shield'
  | 'briefcase'
  | 'trendingUp'
  | 'pieChart'
  | 'barChart'
  | 'creditCard'
  | 'checkCircle';

interface AuthHeroVisualProps {
  kind: AuthHeroVisualKind;
}

/** Shared soft rings + dots used across all auth heroes. */
function Backdrop() {
  return (
    <>
      <Circle cx="160" cy="140" r="118" stroke={authColors.lime} strokeOpacity={0.1} strokeWidth={1.5} fill="none" />
      <Circle cx="160" cy="140" r="88" stroke={authColors.lime} strokeOpacity={0.14} strokeWidth={1.25} fill="none" />
      <Circle cx="160" cy="140" r="58" stroke={authColors.lime} strokeOpacity={0.08} strokeWidth={1} fill="none" />

      <Circle cx="52" cy="78" r="4" fill={authColors.lime} fillOpacity={0.35} />
      <Circle cx="268" cy="64" r="3" fill={authColors.lime} fillOpacity={0.28} />
      <Circle cx="286" cy="168" r="5" fill={authColors.lime} fillOpacity={0.22} />
      <Circle cx="44" cy="190" r="3.5" fill={authColors.lime} fillOpacity={0.3} />
      <Circle cx="240" cy="232" r="2.5" fill={authColors.lime} fillOpacity={0.25} />

      <Path
        d="M70 120c18-36 56-54 96-54"
        stroke={authColors.lime}
        strokeOpacity={0.16}
        strokeWidth={1.25}
        fill="none"
        strokeLinecap="round"
      />
      <Path
        d="M250 160c-12 34-42 54-84 58"
        stroke={authColors.lime}
        strokeOpacity={0.14}
        strokeWidth={1.25}
        fill="none"
        strokeLinecap="round"
      />
    </>
  );
}

function MessageAccent() {
  return (
    <>
      <Path
        d="M236 46h34a10 10 0 0 1 10 10v16a10 10 0 0 1-10 10h-18l-10 8v-8h-6a10 10 0 0 1-10-10V56a10 10 0 0 1 10-10z"
        stroke={authColors.lime}
        strokeOpacity={0.45}
        strokeWidth={1.6}
        fill="none"
        strokeLinejoin="round"
      />
      <Circle cx="248" cy="64" r="1.8" fill={authColors.lime} fillOpacity={0.55} />
      <Circle cx="256" cy="64" r="1.8" fill={authColors.lime} fillOpacity={0.55} />
      <Circle cx="264" cy="64" r="1.8" fill={authColors.lime} fillOpacity={0.55} />
    </>
  );
}

function ShieldAccent({ x = 48, y = 198 }: { x?: number; y?: number }) {
  return (
    <Path
      d={`M${x} ${y}l16-6 16 6v14c0 10-7 18-16 22-9-4-16-12-16-22v-14z`}
      stroke={authColors.lime}
      strokeOpacity={0.4}
      strokeWidth={1.6}
      fill="none"
      strokeLinejoin="round"
    />
  );
}

function LockAccent({ x = 248, y = 204 }: { x?: number; y?: number }) {
  return (
    <>
      <Rect
        x={x}
        y={y}
        width="22"
        height="18"
        rx="4"
        stroke={authColors.lime}
        strokeOpacity={0.4}
        strokeWidth={1.6}
        fill="none"
      />
      <Path
        d={`M${x + 5} ${y}v-5a6 6 0 0 1 12 0v5`}
        stroke={authColors.lime}
        strokeOpacity={0.4}
        strokeWidth={1.6}
        fill="none"
        strokeLinecap="round"
      />
    </>
  );
}

function MailAccent() {
  return (
    <Path
      d="M44 52h36a8 8 0 0 1 8 8v22a8 8 0 0 1-8 8H44a8 8 0 0 1-8-8V60a8 8 0 0 1 8-8z"
      stroke={authColors.lime}
      strokeOpacity={0.42}
      strokeWidth={1.6}
      fill="none"
      strokeLinejoin="round"
    />
  );
}

function MailFlap() {
  return (
    <Path
      d="M36 60l26 14 26-14"
      stroke={authColors.lime}
      strokeOpacity={0.42}
      strokeWidth={1.6}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

function KeyAccent() {
  return (
    <Path
      d="M56 210a10 10 0 1 1 0.01 0zm10-2 28-10 4 6-8 4 6 8-7 4-6-8-10 4z"
      stroke={authColors.lime}
      strokeOpacity={0.42}
      strokeWidth={1.6}
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
    />
  );
}

function UserAccent() {
  return (
    <>
      <Circle
        cx="258"
        cy="54"
        r="8"
        stroke={authColors.lime}
        strokeOpacity={0.42}
        strokeWidth={1.6}
        fill="none"
      />
      <Path
        d="M242 78c2-10 9-16 16-16s14 6 16 16"
        stroke={authColors.lime}
        strokeOpacity={0.42}
        strokeWidth={1.6}
        fill="none"
        strokeLinecap="round"
      />
    </>
  );
}

function OtpDotsAccent() {
  return (
    <>
      <Rect x="230" y="198" width="14" height="18" rx="3" stroke={authColors.lime} strokeOpacity={0.4} strokeWidth={1.5} fill="none" />
      <Rect x="248" y="198" width="14" height="18" rx="3" stroke={authColors.lime} strokeOpacity={0.4} strokeWidth={1.5} fill="none" />
      <Rect x="266" y="198" width="14" height="18" rx="3" stroke={authColors.lime} strokeOpacity={0.4} strokeWidth={1.5} fill="none" />
      <Circle cx="237" cy="212" r="1.6" fill={authColors.lime} fillOpacity={0.55} />
      <Circle cx="255" cy="212" r="1.6" fill={authColors.lime} fillOpacity={0.55} />
      <Circle cx="273" cy="212" r="1.6" fill={authColors.lime} fillOpacity={0.55} />
    </>
  );
}

function Accents({ kind }: { kind: AuthHeroVisualKind }) {
  switch (kind) {
    case 'phone':
      return (
        <>
          <MessageAccent />
          <ShieldAccent />
          <LockAccent />
        </>
      );
    case 'lock':
      return (
        <>
          <MailAccent />
          <MailFlap />
          <ShieldAccent />
          <KeyAccent />
        </>
      );
    case 'mail':
      return (
        <>
          <MessageAccent />
          <ShieldAccent />
          <OtpDotsAccent />
        </>
      );
    case 'otp':
      return (
        <>
          <MessageAccent />
          <ShieldAccent />
          <OtpDotsAccent />
        </>
      );
    case 'user':
    case 'userPlus':
      return (
        <>
          <UserAccent />
          <MailAccent />
          <MailFlap />
          <ShieldAccent x={248} y={198} />
        </>
      );
    case 'key':
      return (
        <>
          <MailAccent />
          <MailFlap />
          <LockAccent />
          <KeyAccent />
        </>
      );
    case 'shield':
      return (
        <>
          <LockAccent x={48} y={52} />
          <KeyAccent />
          <ShieldAccent x={248} y={198} />
        </>
      );
    case 'briefcase':
      return (
        <>
          <UserAccent />
          <ShieldAccent />
          <LockAccent />
        </>
      );
    case 'trendingUp':
      return (
        <>
          <MailAccent />
          <KeyAccent />
          <ShieldAccent x={248} y={198} />
        </>
      );
    case 'pieChart':
      return (
        <>
          <ShieldAccent />
          <LockAccent />
          <KeyAccent />
        </>
      );
    case 'barChart':
      return (
        <>
          <MailAccent />
          <ShieldAccent />
          <LockAccent />
        </>
      );
    case 'creditCard':
      return (
        <>
          <ShieldAccent />
          <LockAccent />
          <KeyAccent />
        </>
      );
    case 'checkCircle':
      return (
        <>
          <UserAccent />
          <ShieldAccent />
          <MessageAccent />
        </>
      );
    default:
      return null;
  }
}

const LOTTIE_KIND: Record<AuthHeroVisualKind, AuthLottieKind> = {
  phone: 'phone',
  lock: 'lock',
  mail: 'mail',
  otp: 'otp',
  user: 'user',
  userPlus: 'userPlus',
  key: 'key',
  shield: 'shield',
  briefcase: 'briefcase',
  trendingUp: 'trendingUp',
  pieChart: 'pieChart',
  barChart: 'barChart',
  creditCard: 'creditCard',
  checkCircle: 'checkCircle',
};

/**
 * Auth form hero: smaller centered Lottie + soft SVG accents filling
 * the deep-green zone (same pattern as mobile sign-in).
 */
export function AuthHeroVisual({ kind }: AuthHeroVisualProps) {
  return (
    <View style={styles.stage} accessibilityElementsHidden importantForAccessibility="no">
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 320 280"
        style={StyleSheet.absoluteFill}
        preserveAspectRatio="xMidYMid meet"
      >
        <Backdrop />
        <Accents kind={kind} />
      </Svg>

      <View style={styles.iconWrap}>
        <AuthLottieIcon kind={LOTTIE_KIND[kind]} size={HERO_SIZE} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: '100%',
    minHeight: 200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: authSpacing.xs,
  },
});
