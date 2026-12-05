import { formatEUR } from '@agent-wallet/core';
import { colors } from '@agent-wallet/tokens';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';


import { supabase } from '@/src/supabase';

interface Balance {
  balance_cents: number;
  pending_cents: number;
}

/** Overview: balance and pending top-ups, read through RLS for the signed-in user. Signs out to /login when there is no session. */
export default function OverviewScreen() {
  const [balance, setBalance] = useState<Balance | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cancelledRef = useRef(false);

  useEffect(() => {
    void (async () => {
      const { data: session } = await supabase().auth.getSession();
      if (!session.session) {
        router.replace('/login');
        return;
      }
      const { data, error: err } = await supabase().from('wallets').select('balance_cents, pending_cents').maybeSingle();
      if (cancelledRef.current) return;
      if (err) setError(err.message);
      else setBalance(data);
    })();
    return () => {
      cancelledRef.current = true;
    };
  }, []);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, backgroundColor: colors.bg, flexGrow: 1 }}>
      <View style={{ borderRadius: 18, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, padding: 16 }}>
        <Text style={{ color: colors.muted }}>Available balance</Text>
        <Text style={{ color: colors.text, fontSize: 32, marginTop: 6 }}>
          {balance ? formatEUR(balance.balance_cents, 'en-IE') : error ?? '…'}
        </Text>
        {balance && <Text style={{ color: colors.muted, marginTop: 6 }}>Pending top-ups: {formatEUR(balance.pending_cents, 'en-IE')}</Text>}
      </View>
    </ScrollView>
  );
}
