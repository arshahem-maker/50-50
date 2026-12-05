import { Stack } from 'expo-router';

import { colors } from '@agent-wallet/tokens';

/** Root stack: the tab bar lives in (tabs); approval detail and modal screens sit above it. */
export default function RootLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.panel },
        headerTintColor: colors.text,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="approvals/[id]" options={{ title: 'Approval' }} />
    </Stack>
  );
}
