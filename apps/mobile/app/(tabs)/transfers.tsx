import { colors } from '@agent-wallet/tokens';
import { ScrollView, Text, View } from 'react-native';

/** Transfers tab. Live data reads through the same RLS-scoped queries as the web app (Phase 8 part 3). */
export default function TransfersScreen() {
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 12, backgroundColor: colors.bg, flexGrow: 1 }}
    >
      <View
        style={{
          borderRadius: 18,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.panel,
          padding: 16,
        }}
      >
        <Text style={{ color: colors.text, fontSize: 18 }}>Transfers</Text>
        <Text style={{ color: colors.muted, marginTop: 6 }}>Coming in the next update.</Text>
      </View>
    </ScrollView>
  );
}
