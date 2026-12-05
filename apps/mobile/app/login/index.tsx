import { colors } from '@agent-wallet/tokens';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';


import { supabase } from '@/src/supabase';

/** Email one-time code sign-in. Supabase sends a 6-digit code to the address (no password). */
export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const sendCode = async () => {
    setMessage(null);
    const { error } = await supabase().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
    if (error) {
      setMessage(error.message);
      return;
    }
    setSent(true);
    setMessage('Code sent. Check your email.');
  };

  const verify = async () => {
    setMessage(null);
    const { error } = await supabase().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    if (error) {
      setMessage(error.message);
      return;
    }
    router.replace('/');
  };

  const field = { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel2, color: colors.text, paddingHorizontal: 12 };
  const button = { minHeight: 44, borderRadius: 12, backgroundColor: colors.cyan, alignItems: 'center' as const, justifyContent: 'center' as const };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, padding: 16, gap: 12, justifyContent: 'center' }}>
      <Text style={{ color: colors.text, fontSize: 22 }}>Sign in</Text>
      <TextInput accessibilityLabel="Email" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={colors.dim} style={field} />
      {!sent ? (
        <Pressable accessibilityRole="button" onPress={sendCode} style={button}>
          <Text style={{ color: colors.bg, fontWeight: '600' }}>Send code</Text>
        </Pressable>
      ) : (
        <>
          <TextInput accessibilityLabel="Code" keyboardType="number-pad" value={code} onChangeText={setCode} placeholder="6-digit code" placeholderTextColor={colors.dim} style={field} />
          <Pressable accessibilityRole="button" onPress={verify} style={button}>
            <Text style={{ color: colors.bg, fontWeight: '600' }}>Verify and continue</Text>
          </Pressable>
        </>
      )}
      {message !== null && <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>{message}</Text>}
    </View>
  );
}
