import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Avatar } from '../../components/Avatar';
import { Badge } from '../../components/Badge';
import { BottomSheet } from '../../components/BottomSheet';
import { PrimaryButton } from '../../components/PrimaryButton';
import { splitsApi } from '../../services/api/splitsApi';
import { colors, fontFamilies, radius, spacing, textInputTypography, typography } from '../../theme';
import type { Friend } from '../../types';
import type { GroupSimplifyResponse, SplitGroupRecord } from '../../types/splits';
import { formatMinorToInr } from './splitFormat';

export function SplitGroupSheet({
  visible,
  group,
  groupNetMinor,
  currentUserId,
  friends,
  onClose,
  onSaved,
  onSplitInGroup,
}: {
  visible: boolean;
  group: SplitGroupRecord | null;
  groupNetMinor?: number;
  currentUserId: string | null;
  friends: Friend[];
  onClose: () => void;
  onSaved: (message: string, savedGroup?: SplitGroupRecord) => Promise<void> | void;
  onSplitInGroup: (groupId: string) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [simplifyData, setSimplifyData] = useState<GroupSimplifyResponse | null>(null);
  const [simplifyLoading, setSimplifyLoading] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [memberBusyId, setMemberBusyId] = useState<string | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!visible) return;
    setError('');
    setAddMemberOpen(false);
    setSimplifyData(null);
    if (!group) {
      setName('');
      setDescription('');
      setSelectedIds([]);
      return;
    }

    let cancelled = false;
    setSimplifyLoading(true);
    void splitsApi.simplifyGroupDebts(group.id)
      .then((res) => {
        if (!cancelled) setSimplifyData(res);
      })
      .catch(() => {
        if (!cancelled) setSimplifyData(null);
      })
      .finally(() => {
        if (!cancelled) setSimplifyLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [group, visible]);

  const isCreateMode = group === null;
  const isAdmin = useMemo(() => {
    if (!group || !currentUserId) return false;
    return group.members.some((m) => m.participantId === currentUserId && m.role === 'ADMIN');
  }, [currentUserId, group]);

  const availableFriendsToAdd = useMemo(() => {
    if (!group) return friends;
    const memberIds = new Set(group.members.map((m) => m.participantId));
    return friends.filter((f) => !memberIds.has(f.id));
  }, [friends, group]);

  const toggleFriend = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    if (error) setError('');
  };

  const handleCreate = async () => {
    if (savingRef.current) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a group name.');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      const created = await splitsApi.createGroup({
        name: trimmed,
        description: description.trim() || null,
        memberParticipantIds: selectedIds,
      });
      await onSaved(`"${created.name}" group created.`, created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create group.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleAddMember = async (participantId: string, memberName: string) => {
    if (!group || memberBusyId) return;
    setMemberBusyId(participantId);
    setError('');
    try {
      const updated = await splitsApi.addGroupMember(group.id, participantId);
      setAddMemberOpen(false);
      await onSaved(`${memberName} added to ${updated.name}.`, updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add member.');
    } finally {
      setMemberBusyId(null);
    }
  };

  const handleRemoveMember = (participantId: string, memberName: string) => {
    if (!group || memberBusyId) return;
    Alert.alert(
      `Remove ${memberName}?`,
      'Their existing split expenses and balances stay in your history.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setMemberBusyId(participantId);
              setError('');
              try {
                await splitsApi.removeGroupMember(group.id, participantId);
                const refreshed = await splitsApi.getGroup(group.id);
                await onSaved(`${memberName} removed.`, refreshed);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Unable to remove member.');
              } finally {
                setMemberBusyId(null);
              }
            })();
          },
        },
      ],
    );
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={saving ? () => {} : onClose}
      overlay
      accessibilityLabel={isCreateMode ? 'Create split group' : group.name}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.sheet}
      >
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.title}>{isCreateMode ? 'Add Group' : group.name}</Text>
            <Text style={styles.subtitle}>
              {isCreateMode
                ? 'Bundle friends or guests for trips, rent, or shared bills.'
                : group.description || `${group.members.length} members in this group`}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={onClose}
            style={styles.closeBtn}
          >
            <Ionicons name="close" size={19} color={colors.white} />
          </Pressable>
        </View>

        {isCreateMode ? (
          <>
            <View style={styles.createIconCircle}>
              <Ionicons name="people-outline" size={28} color={colors.accentDark} />
            </View>
            <View style={styles.card}>
              <View style={styles.inputRow}>
                <Text style={styles.inputLabel}>Name</Text>
                <TextInput
                  value={name}
                  onChangeText={(value) => {
                    setName(value);
                    if (error) setError('');
                  }}
                  placeholder="e.g. Trip to Goa"
                  placeholderTextColor={colors.textTertiary}
                  keyboardType="ascii-capable"
                  maxLength={100}
                  style={styles.input}
                />
              </View>
              <View style={styles.rowRule} />
              <View style={styles.inputRow}>
                <Text style={styles.inputLabel}>Note</Text>
                <TextInput
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Optional description"
                  placeholderTextColor={colors.textTertiary}
                  keyboardType="ascii-capable"
                  maxLength={100}
                  style={styles.input}
                />
                <Text style={styles.charCounter}>{description.length}/100</Text>
              </View>
            </View>

            <View style={styles.sectionBlock}>
              <Text style={styles.sectionTitle}>Add members</Text>
              {friends.length > 0 ? (
                <View style={styles.memberPickerList}>
                  {friends.map((friend) => {
                    const selected = selectedIds.includes(friend.id);
                    return (
                      <Pressable
                        key={friend.id}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: selected }}
                        onPress={() => toggleFriend(friend.id)}
                        style={[styles.memberRow, selected && styles.memberRowSelected]}
                      >
                        <Avatar
                          id={friend.id}
                          name={friend.name}
                          presetId={friend.avatarId}
                          size={34}
                          isGuest={friend.isGuest}
                        />
                        <Text style={styles.memberName} numberOfLines={1}>{friend.name}</Text>
                        {friend.isGuest ? <Badge label="Guest" variant="neutral" /> : null}
                        <View style={[styles.checkCircle, selected && styles.checkCircleActive]}>
                          {selected ? <Ionicons name="checkmark" size={14} color={colors.white} /> : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                <Text style={styles.emptyNote}>
                  You can create the group now and invite or add friends later.
                </Text>
              )}
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <PrimaryButton
              title={saving ? 'Creating...' : 'Create group'}
              loading={saving}
              disabled={saving}
              onPress={() => void handleCreate()}
            />
          </>
        ) : (
          <>
            {typeof groupNetMinor === 'number' && groupNetMinor !== 0 ? (
              <View style={[styles.balanceBanner, groupNetMinor > 0 ? styles.bannerOwed : styles.bannerOwe]}>
                <Text style={styles.bannerLabel}>Your group balance</Text>
                <Text style={[styles.bannerAmount, groupNetMinor > 0 ? styles.owedText : styles.oweText]}>
                  {groupNetMinor > 0
                    ? `Owed to you ${formatMinorToInr(groupNetMinor)}`
                    : `You owe ${formatMinorToInr(Math.abs(groupNetMinor))}`}
                </Text>
              </View>
            ) : null}

            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Members ({group.members.length})</Text>
                {isAdmin && availableFriendsToAdd.length > 0 ? (
                  <Pressable accessibilityRole="button" onPress={() => setAddMemberOpen((v) => !v)}>
                    <Text style={styles.linkText}>{addMemberOpen ? 'Done' : '+ Add member'}</Text>
                  </Pressable>
                ) : null}
              </View>

              {addMemberOpen && availableFriendsToAdd.length > 0 ? (
                <View style={styles.addMemberCard}>
                  {availableFriendsToAdd.map((friend) => (
                    <Pressable
                      key={friend.id}
                      accessibilityRole="button"
                      disabled={memberBusyId === friend.id}
                      onPress={() => void handleAddMember(friend.id, friend.name)}
                      style={styles.memberRow}
                    >
                      <Avatar
                        id={friend.id}
                        name={friend.name}
                        presetId={friend.avatarId}
                        size={32}
                        isGuest={friend.isGuest}
                      />
                      <Text style={styles.memberName} numberOfLines={1}>{friend.name}</Text>
                      {memberBusyId === friend.id ? (
                        <ActivityIndicator size="small" color={colors.accent} />
                      ) : (
                        <Ionicons name="add-circle" size={20} color={colors.accent} />
                      )}
                    </Pressable>
                  ))}
                </View>
              ) : null}

              <View style={styles.card}>
                {group.members.map((member, idx) => {
                  const isSelf = currentUserId !== null && member.participantId === currentUserId;
                  return (
                    <View key={member.participantId}>
                      {idx > 0 ? <View style={styles.rowRule} /> : null}
                      <View style={styles.detailMemberRow}>
                        <Avatar
                          id={member.participantId}
                          name={member.displayName}
                          size={36}
                          isGuest={member.isGuest}
                        />
                        <View style={styles.memberCopy}>
                          <Text style={styles.memberName} numberOfLines={1}>
                            {isSelf ? `${member.displayName} (You)` : member.displayName}
                          </Text>
                          <Text style={styles.memberRole}>
                            {member.role === 'ADMIN' ? 'Admin' : member.isGuest ? 'Guest' : 'Member'}
                          </Text>
                        </View>
                        {isAdmin && !isSelf && member.role !== 'ADMIN' ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Remove ${member.displayName}`}
                            hitSlop={8}
                            disabled={memberBusyId === member.participantId}
                            onPress={() => handleRemoveMember(member.participantId, member.displayName)}
                          >
                            <Ionicons name="close-circle-outline" size={20} color={colors.textTertiary} />
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>

            <View style={styles.sectionBlock}>
              <Text style={styles.sectionTitle}>Suggested settlements</Text>
              <View style={styles.card}>
                {simplifyLoading ? (
                  <View style={styles.simplifyLoading}>
                    <ActivityIndicator size="small" color={colors.accent} />
                    <Text style={styles.emptyNote}>Calculating minimal transfers…</Text>
                  </View>
                ) : simplifyData && simplifyData.suggestedTransfers.length > 0 ? (
                  simplifyData.suggestedTransfers.map((transfer, idx) => (
                    <View key={`${transfer.fromParticipantId}-${transfer.toParticipantId}-${idx}`}>
                      {idx > 0 ? <View style={styles.rowRule} /> : null}
                      <View style={styles.transferRow}>
                        <Text style={styles.transferCopy} numberOfLines={1}>
                          {transfer.fromName} → {transfer.toName}
                        </Text>
                        <Text style={styles.transferAmount}>{formatMinorToInr(transfer.amountMinor)}</Text>
                      </View>
                    </View>
                  ))
                ) : (
                  <Text style={styles.emptyNote}>All balances inside this group are settled.</Text>
                )}
              </View>
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <PrimaryButton
              title="New split in this group"
              onPress={() => {
                onClose();
                onSplitInGroup(group.id);
              }}
            />
          </>
        )}
      </ScrollView>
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
  createIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.toneLimeBg,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  charCounter: {
    ...typography.micro,
    color: colors.textTertiary,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 46,
  },
  inputLabel: {
    ...typography.captionMedium,
    color: colors.textSecondary,
    width: 56,
  },
  input: {
    flex: 1,
    ...textInputTypography(typography.bodyMedium),
    color: colors.textPrimary,
    paddingVertical: spacing.xs,
  },
  rowRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderLight,
  },
  sectionBlock: {
    gap: spacing.xs,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    ...typography.captionMedium,
    fontFamily: fontFamilies.bold,
    color: colors.accentDark,
  },
  linkText: {
    ...typography.captionMedium,
    color: colors.accent,
  },
  memberPickerList: {
    gap: spacing.xs,
  },
  addMemberCard: {
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    minHeight: 48,
  },
  memberRowSelected: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  detailMemberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  memberCopy: {
    flex: 1,
    minWidth: 0,
  },
  memberName: {
    flex: 1,
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  memberRole: {
    ...typography.micro,
    color: colors.textSecondary,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  checkCircleActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  balanceBanner: {
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bannerOwed: {
    backgroundColor: colors.accentSoft,
  },
  bannerOwe: {
    backgroundColor: colors.dangerSoft,
  },
  bannerLabel: {
    ...typography.captionMedium,
    color: colors.textSecondary,
  },
  bannerAmount: {
    ...typography.captionMedium,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  owedText: {
    color: colors.income,
  },
  oweText: {
    color: colors.expense,
  },
  simplifyLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  transferRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  transferCopy: {
    flex: 1,
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  transferAmount: {
    ...typography.bodySemibold,
    fontVariant: ['tabular-nums'],
    color: colors.accentDark,
  },
  emptyNote: {
    ...typography.caption,
    color: colors.textSecondary,
    paddingVertical: spacing.xs,
  },
  errorText: {
    ...typography.caption,
    color: colors.expense,
  },
});
