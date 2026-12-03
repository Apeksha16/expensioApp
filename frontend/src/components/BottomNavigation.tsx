import Ionicons from '@expo/vector-icons/Ionicons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import type { NavigationState, PartialState } from '@react-navigation/native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { moduleRegistryService } from '../services/moduleRegistryService';
import { fontFamilies, colors, radius, shadows, spacing, typography } from '../theme';

type NavState = NavigationState | PartialState<NavigationState> | undefined;

/** Walk focused nested navigators to the leaf route name. */
function getFocusedRouteName(navState: NavState): string | undefined {
  if (!navState || !('routes' in navState) || !Array.isArray(navState.routes) || navState.routes.length === 0) {
    return undefined;
  }
  const index =
    typeof navState.index === 'number'
      ? navState.index
      : Math.max(0, navState.routes.length - 1);
  const route = navState.routes[index] as { name?: string; state?: NavState } | undefined;
  if (!route?.name) return undefined;
  if (route.state) {
    return getFocusedRouteName(route.state) ?? route.name;
  }
  return route.name;
}

/** True when any focused leaf/ancestor in this tab subtree is Friends. */
function routeTreeIncludesFriends(navState: NavState): boolean {
  if (!navState || !('routes' in navState) || !Array.isArray(navState.routes)) return false;
  const index =
    typeof navState.index === 'number'
      ? navState.index
      : Math.max(0, navState.routes.length - 1);
  const route = navState.routes[index] as { name?: string; state?: NavState } | undefined;
  if (!route) return false;
  if (route.name === 'Friends') return true;
  return routeTreeIncludesFriends(route.state);
}

export function BottomNavigation({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { preferredModuleIds, triggerGlobalAddFriend } = useApp();
  const tabs = preferredModuleIds
    .map((id) => moduleRegistryService.getModuleById(id))
    .filter((module): module is NonNullable<typeof module> => Boolean(
      module?.available
      && module.navigationVisible
      && state.routes.some((route) => route.name === module.route),
    ));
  const selectedRoutes = new Set<string>(tabs.map((module) => module.route));
  const currentRoute = state.routes[state.index];
  const currentRouteName = currentRoute?.name;
  const focusedLeafName = getFocusedRouteName(currentRoute?.state) ?? currentRouteName;
  const isFriendsActive =
    currentRouteName === 'Friends'
    || focusedLeafName === 'Friends'
    || routeTreeIncludesFriends(currentRoute?.state);

  const historyRouteNames = state.history
    .slice()
    .reverse()
    .map((entry) => state.routes.find((route) => route.key === entry.key)?.name);
  const activeRouteName = currentRouteName && selectedRoutes.has(currentRouteName)
    ? currentRouteName
    : isFriendsActive
      ? (selectedRoutes.has('Friends')
          ? 'Friends'
          : currentRouteName === 'Split' && selectedRoutes.has('Split')
            ? 'Split'
            : undefined)
      : currentRouteName === 'Profile' || currentRouteName === 'EmailChange' || currentRouteName === 'AdditionalModules'
        ? historyRouteNames.find((name) => name && selectedRoutes.has(name))
        : undefined;

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      <View style={styles.bar}>
        {tabs.map((module) => {
          const route = state.routes.find((item) => item.name === module.route);
          if (!route) return null;
          const focused = activeRouteName === route.name;
          return (
            <Pressable
              key={module.id}
              accessibilityRole="button"
              accessibilityLabel={isFriendsActive && route.name === 'Add' ? 'Add friend or guest' : module.name}
              accessibilityState={{ selected: focused }}
              onPress={() => {
                if (isFriendsActive && route.name === 'Add') {
                  triggerGlobalAddFriend();
                  return;
                }
                navigation.navigate(route.name as never);
              }}
              style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
            >
              <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
                <Ionicons
                  name={(focused ? module.activeIcon : module.icon) as keyof typeof Ionicons.glyphMap}
                  size={21}
                  color={focused ? colors.accent : colors.textTertiary}
                />
              </View>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.2} adjustsFontSizeToFit style={[styles.label, focused && styles.labelActive]}>
                {module.navLabel}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.background,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
    ...shadows.card,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 2,
  },
  iconWrap: {
    width: 38,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
  },
  iconWrapActive: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentMuted,
  },
  label: {
    ...typography.microTag,
    color: colors.textTertiary,
    maxWidth: '100%',
  },
  labelActive: {
    color: colors.accent,
    fontFamily: fontFamilies.bold,
  },
  pressed: {
    opacity: 0.75,
  },
});
