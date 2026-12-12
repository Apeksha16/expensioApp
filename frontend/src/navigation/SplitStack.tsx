import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import { FRIENDS_CONFIG } from '../config/friendsConfig';
import { FriendDetailScreen } from '../screens/friends/FriendDetailScreen';
import { FriendsScreen } from '../screens/friends/FriendsScreen';
import { CreateSplitScreen } from '../screens/split/CreateSplitScreen';
import { GroupDetailScreen } from '../screens/split/GroupDetailScreen';
import { SplitDetailScreen } from '../screens/split/SplitDetailScreen';
import { SplitGroupsScreen } from '../screens/split/SplitGroupsScreen';
import { SplitHomeScreen } from '../screens/split/SplitHomeScreen';
import type { SplitGroupRecord } from '../types/splits';

export type SplitStackParamList = {
  SplitHome: undefined;
  SplitGroups: undefined;
  GroupDetail: { groupId: string; initialGroup?: SplitGroupRecord };
  Friends: undefined;
  FriendDetail: { friendId: string; displayName?: string; avatarId?: string | null };
  CreateSplit: { groupId?: string; expenseId?: string } | undefined;
  SplitDetail: { splitId: string };
};

const Stack = createNativeStackNavigator<SplitStackParamList>();

export function SplitStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="SplitHome" component={SplitHomeScreen} />
      <Stack.Screen name="SplitGroups" component={SplitGroupsScreen} />
      <Stack.Screen name="GroupDetail" component={GroupDetailScreen} />
      {FRIENDS_CONFIG.FRIENDS_ENABLED ? <Stack.Screen name="Friends" component={FriendsScreen} /> : null}
      {FRIENDS_CONFIG.FRIENDS_ENABLED ? <Stack.Screen name="FriendDetail" component={FriendDetailScreen} /> : null}
      <Stack.Screen name="CreateSplit" component={CreateSplitScreen} />
      <Stack.Screen name="SplitDetail" component={SplitDetailScreen} />
    </Stack.Navigator>
  );
}
