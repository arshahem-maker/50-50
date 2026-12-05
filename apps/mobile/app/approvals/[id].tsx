import { colors } from '@agent-wallet/tokens';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { humanApiFromEnv } from '@/src/api';
import { accessToken } from '@/src/session';

/**
 * Approval detail, reached from a push (agentwallet://approvals/<id>) or from the list.
 * Approve and decline fire haptics on success. Calls go through the Human API with the user's session.
 */
export default function ApprovalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  const [message, setMessage] = useState<string | null>(null);

  const decide = async (decision: 'approve' | 'decline') => {
    try {
      const result = await humanApiFromEnv(accessToken).decideApproval(id, decision);
      await Haptics.impactAsync(
        decision === 'approve'
          ? Haptics.ImpactFeedbackStyle.Medium
          : Haptics.ImpactFeedbackStyle.Light,
      );
      setMessage(`Recorded: ${result.status}`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not record the decision');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, padding: 16, gap: 12 }}>
      <Text style={{ color: colors.text, fontSize: 18 }}>Approval {id}</Text>
      {message !== null && (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>
          {message}
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        onPress={() => decide('approve')}
        style={{
          minHeight: 44,
          borderRadius: 12,
          backgroundColor: colors.cyan,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: colors.bg, fontWeight: '600' }}>Approve</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => decide('decline')}
        style={{
          minHeight: 44,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.line,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: colors.text }}>Decline</Text>
      </Pressable>
    </View>
  );
}
