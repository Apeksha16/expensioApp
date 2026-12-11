import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../components/Avatar';
import { Badge } from '../../components/Badge';
import { BottomSheet } from '../../components/BottomSheet';
import { colors, fontFamilies, radius, spacing, typography } from '../../theme';
import type { PersonBalance } from '../../types/splits';
import { formatMinorToInr } from './splitFormat';

export function SettleUpSheet({
  visible,
  people,
  avatarById,
  onClose,
  onSelectPerson,
  onOpenFriends,
}: {
  visible: boolean;
  people: PersonBalance[];
  avatarById: ReadonlyMap<string, string | null>;
  onClose: () => void;
  onSelectPerson: (person: PersonBalance) => void;
  onOpenFriends: () => void;
}) {
  const unsettled = people
    .filter((p) => p.netMinor !== 0)
    .sort((a, b) => Math.abs(b.netMinor) - Math.abs(a.netMinor));

  return (
    <BottomSheet visible={visible} onClose={onClose} overlay accessibilityLabel="Settle up with friends">
      <View style={styles.sheet}>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.title}>Settle Up</Text>
            <Text style={styles.subtitle}>
              {unsettled.length > 0
                ? 'Choose someone to record a payment or view split history.'
                : 'You are completely settled up with everyone.'}
            </Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={19} color={colors.white} />
          </Pressable>
        </View>

        {unsettled.length === 0 ? (
          <View style={styles.settledEmpty}>
            <View style={styles.settledCircle}>
              <Ionicons name="checkmark-done" size={26} color={colors.accentDark} />
            </View>
            <Text style={styles.settledTitle}>All balances are settled</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onOpenFriends();
              }}
              style={styles.friendsLinkBtn}
            >
              <Text style={styles.friendsLinkText}>View all friends</Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView style={styles.listScroll} showsVerticalScrollIndicator={false}>
            <View style={styles.groupedCard}>
              {unsettled.map((person, idx) => {
                const isOwed = person.netMinor > 0;
                return (
                  <View key={person.participantId}>
                    {idx > 0 ? <View style={styles.rowRule} /> : null}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        onClose();
                        onSelectPerson(person);
                      }}
                      style={({ pressed }) => [styles.personRow, pressed && styles.pressed]}
                    >
                      <Avatar
                        id={person.participantId}
                        name={person.displayName}
                        presetId={avatarById.get(person.participantId) ?? null}
                        size={40}
                        isGuest={person.isGuest}
                      />
                      <View style={styles.personBody}>
                        <View style={styles.nameRow}>
                          <Text style={styles.personName} numberOfLines={1}>{person.displayName}</Text>
                          {person.isGuest ? <Badge label="Guest" variant="neutral" /> : null}
                        </View>
                        <Text style={styles.personSub}>
                          {isOwed ? 'Owes you' : 'You owe'}
                        </Text>
                      </View>
                      <View style={[styles.statusPill, isOwed ? styles.pillOwed : styles.pillOwe]}>
                        <Text style={[styles.statusPillText, isOwed ? styles.textOwed : styles.textOwe]}>
                          {isOwed
                            ? `Owes ${formatMinorToInr(person.netMinor)}`
                            : `Owe ${formatMinorToInr(Math.abs(person.netMinor))}`}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        )}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    gap: spacing.md,
    paddingBottom: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerText: {
    flex: 1,
    gap: 4,
  },
  title: {
    ...typography.h2,
    color: colors.accentDark,
  },
  subtitle: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.accentDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listScroll: {
    maxHeight: 360,
  },
  groupedCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  rowRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderLight,
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  pressed: {
    opacity: 0.85,
  },
  personBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  personName: {
    ...typography.rowTitle,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  personSub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  statusPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  pillOwed: {
    backgroundColor: colors.toneEmeraldBg,
  },
  pillOwe: {
    backgroundColor: colors.toneRoseBg,
  },
  statusPillText: {
    ...typography.micro,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  textOwed: {
    color: colors.toneEmeraldFg,
  },
  textOwe: {
    color: colors.toneRoseFg,
  },
  settledEmpty: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    gap: spacing.sm,
  },
  settledCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settledTitle: {
    ...typography.bodySemibold,
    color: colors.accentDark,
  },
  friendsLinkBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.accentSoft,
  },
  friendsLinkText: {
    ...typography.captionMedium,
    fontFamily: fontFamilies.semibold,
    color: colors.accentDark,
  },
});
