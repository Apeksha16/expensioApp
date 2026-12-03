import React, { useCallback, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  clampOnboardingHeroSize,
  OnboardingFeatures,
  OnboardingVisual,
} from '../../components/OnboardingVisual';
import { PageIndicator } from '../../components/PageIndicator';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenStatusBar } from '../../components/ScreenStatusBar';
import { useApp } from '../../context/AppContext';
import { onboardingSlides } from '../../data/mock';
import { authColors, authSpacing, authType, fontFamilies } from '../../auth/tokens';
import { colors, layout, radius, spacing, typography } from '../../theme';
import type { OnboardingSlide } from '../../types';

export function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const pageWidth = Math.min(windowWidth, layout.maxContentWidth);
  const contentWidth = pageWidth - layout.screenMargin * 2;
  const { setAuthPhase } = useApp();
  const [index, setIndex] = useState(0);
  const [carouselHeight, setCarouselHeight] = useState(0);
  const [heroSize, setHeroSize] = useState(168);
  const listRef = useRef<FlatList<OnboardingSlide>>(null);
  const scrollX = useRef(new Animated.Value(0)).current;
  const isLast = index === onboardingSlides.length - 1;
  const isBudget = index === 2;
  const isDark = index === 0 || index === 3;
  const pageBackground = isBudget ? colors.surprise : isDark ? colors.heroBg : colors.heroCardBg;

  const goNext = () => {
    if (isLast) {
      setAuthPhase('login');
      return;
    }
    const next = index + 1;
    setIndex(next);
    listRef.current?.scrollToIndex({ index: next, animated: true });
  };

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / Math.max(contentWidth, 1));
    setIndex(Math.min(Math.max(next, 0), onboardingSlides.length - 1));
  };

  const onCarouselLayout = useCallback((e: LayoutChangeEvent) => {
    const next = Math.round(e.nativeEvent.layout.height);
    setCarouselHeight((prev) => (prev === next ? prev : next));
  }, []);

  const onHeroLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    // Fill leftover space; keep square and inside the measured box.
    const next = clampOnboardingHeroSize(Math.min(width, height) - authSpacing.md);
    setHeroSize((prev) => (prev === next ? prev : next));
  }, []);

  const pageProgress = Animated.divide(scrollX, Math.max(contentWidth, 1));

  return (
    <View style={[styles.container, { backgroundColor: pageBackground }]}>
      <ScreenStatusBar surface={isDark ? 'dark' : isBudget ? 'lime' : 'light'} />

      <View
        style={[
          styles.frame,
          {
            width: pageWidth,
            paddingHorizontal: layout.screenMargin,
            paddingTop: insets.top + spacing.xs,
            paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.xs,
          },
        ]}
      >
        <PageIndicator
          count={onboardingSlides.length}
          activeIndex={index}
          progress={pageProgress}
          tone={isDark ? 'lime' : 'forest'}
        />
        <View style={styles.topBar}>
          <View style={styles.brandLockup}>
            <View style={styles.brandMark}>
              <Text style={styles.brandMarkText}>e</Text>
            </View>
            <Text style={[styles.brandLight, !isDark && styles.brandDark]}>expensio</Text>
          </View>

          {!isLast ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip onboarding"
              onPress={() => setAuthPhase('login')}
              style={styles.skipButton}
            >
              <Text style={[styles.skip, isDark && styles.skipLight, isBudget && styles.skipBudget]}>Skip</Text>
            </Pressable>
          ) : <View style={styles.skipButton} />}
        </View>

        <Animated.FlatList
          key={pageWidth}
          ref={listRef}
          data={onboardingSlides}
          keyExtractor={(item) => item.id}
          horizontal
          pagingEnabled
          style={styles.carousel}
          onLayout={onCarouselLayout}
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { x: scrollX } } }],
            { useNativeDriver: true },
          )}
          onMomentumScrollEnd={onScrollEnd}
          onScrollEndDrag={onScrollEnd}
          getItemLayout={(_, itemIndex) => ({
            length: contentWidth,
            offset: contentWidth * itemIndex,
            index: itemIndex,
          })}
          renderItem={({ item, index: itemIndex }) => {
            const itemDark = itemIndex === 0 || itemIndex === 3;
            const itemBudget = itemIndex === 2;
            const tone = itemDark ? 'lime' : 'forest';
            const a11yTitle = `${item.titleLine1} ${item.titleAccent}`;
            return (
              <View
                style={[
                  styles.slide,
                  {
                    width: contentWidth,
                    height: carouselHeight > 0 ? carouselHeight : undefined,
                  },
                ]}
              >
                {/* Leftover space → large Lottie scales to fill */}
                <View style={styles.heroArea} onLayout={onHeroLayout}>
                  <OnboardingVisual visual={item.visual} tone={tone} size={heroSize} />
                </View>

                {/* Anchored just above the bottom CTA */}
                <View style={styles.copyBlock}>
                  <View
                    accessible
                    accessibilityRole="header"
                    accessibilityLabel={`${a11yTitle}. ${item.subtitle}`}
                    style={styles.headingBlock}
                  >
                    <Text
                      maxFontSizeMultiplier={1.35}
                      style={[styles.title, !itemDark && styles.titleOnLight]}
                      numberOfLines={2}
                      accessibilityElementsHidden
                    >
                      {item.titleLine1}
                      {'\n'}
                      <Text style={[styles.titleAccent, itemBudget && styles.titleAccentOnLime]}>
                        {item.titleAccent}
                      </Text>
                    </Text>
                    <Text
                      maxFontSizeMultiplier={1.35}
                      style={[
                        styles.subtitle,
                        itemDark && styles.subtitleLight,
                        itemBudget && styles.subtitleOnLime,
                        !itemDark && !itemBudget && styles.subtitleOnCream,
                      ]}
                      numberOfLines={3}
                      accessibilityElementsHidden
                    >
                      {item.subtitle}
                    </Text>
                  </View>

                  <OnboardingFeatures features={item.features} tone={tone} />
                </View>
              </View>
            );
          }}
        />

        <PrimaryButton
          title={isLast ? 'Get Started' : 'Next  →'}
          onPress={goNext}
          variant={isDark ? 'lime' : 'primary'}
          surface={isDark ? 'dark' : 'light'}
          labelColor={isDark ? colors.accentDark : colors.surprise}
          style={!isDark ? styles.ctaLight : styles.ctaDark}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
  },
  frame: {
    flex: 1,
    backgroundColor: colors.transparent,
  },
  topBar: {
    height: layout.headerButtonSize,
    marginTop: spacing.xs,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandLockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  brandMark: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    backgroundColor: colors.surprise,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMarkText: {
    ...typography.h3,
    color: colors.accentDark,
    fontFamily: fontFamilies.extrabold,
  },
  brandLight: {
    ...typography.h3,
    color: colors.white,
    fontFamily: fontFamilies.extrabold,
    letterSpacing: -0.8,
  },
  brandDark: {
    color: colors.accentDark,
  },
  skipButton: {
    minWidth: layout.headerButtonSize,
    height: layout.headerButtonSize,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  skip: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  skipLight: {
    color: colors.heroTextMuted,
  },
  skipBudget: {
    color: colors.accentDark,
  },
  carousel: {
    flex: 1,
    minHeight: 0,
  },
  slide: {
    minHeight: 0,
    justifyContent: 'flex-end',
  },
  heroArea: {
    flex: 1,
    minHeight: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  copyBlock: {
    flexGrow: 0,
    flexShrink: 0,
    gap: authSpacing.md,
    paddingTop: spacing.sm,
    /** Extra air between feature pointers and the bottom CTA. */
    paddingBottom: spacing.xxl,
  },
  headingBlock: {
    gap: authSpacing.xs,
  },
  title: {
    ...authType.display,
    fontSize: 32,
    lineHeight: 36,
    color: authColors.heroText,
  },
  titleOnLight: {
    color: authColors.deepGreen,
  },
  titleAccent: {
    color: authColors.lime,
  },
  titleAccentOnLime: {
    color: authColors.deepGreen,
  },
  subtitle: {
    ...authType.caption,
    fontSize: 13,
    lineHeight: 18,
    maxWidth: 320,
    color: authColors.heroTextMuted,
  },
  subtitleLight: {
    color: authColors.heroTextMuted,
  },
  subtitleOnCream: {
    color: authColors.textSecondary,
  },
  subtitleOnLime: {
    color: authColors.deepGreen,
  },
  ctaDark: {
    width: '100%',
    minHeight: layout.buttonHeight,
    shadowOpacity: 0,
    elevation: 0,
  },
  ctaLight: {
    width: '100%',
    minHeight: layout.buttonHeight,
    backgroundColor: colors.accentDark,
    shadowOpacity: 0,
    elevation: 0,
  },
});
