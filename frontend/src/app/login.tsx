import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { SERVER_URL_MISSING } from '../lib/serverUrl';
import { FONT_SIZES, FORM_MAX_WIDTH, SPACING } from '../styles/styleConsts';
import { useTheme } from '../styles/useTheme';

export default function LoginScreen() {
  const router = useRouter();
  const theme = useTheme();
  const palette = theme.colors;
  const { setAuthenticated } = useAuth();
  const [password, setPassword] = useState('');
  // A native build made without EXPO_PUBLIC_API_BASE_URL has no server to log
  // in to. Nothing the user types can fix that, so say so and block sign-in.
  const [error, setError] = useState(
    SERVER_URL_MISSING
      ? 'This app was built without a server address (EXPO_PUBLIC_API_BASE_URL), so it cannot sign in. Rebuild it with the address set.'
      : '',
  );
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (SERVER_URL_MISSING) return;
    setError('');
    setLoading(true);
    try {
      const response = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      if (response.ok) {
        setAuthenticated(true);
        router.replace('/');
      } else {
        const data = await response.json().catch(() => ({}));
        setError(data.error || 'Invalid password');
      }
    } catch {
      setError("Couldn't reach the server.");
    } finally {
      setLoading(false);
    }
  };

  const inputStyle = [
    styles.input,
    {
      backgroundColor: palette.background,
      borderWidth: Math.max(theme.hairline, 1),
      borderColor: palette.divider,
      borderRadius: theme.radius.control,
      color: palette.textPrimary,
    },
  ];
  const submitDisabled = loading || !password || SERVER_URL_MISSING;

  return (
    <View
      style={[styles.screen, { backgroundColor: palette.background }]}
    >
      <View style={[styles.card, theme.surfaces.card]}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>
          Login
        </Text>

        {error ? (
          <Text style={[styles.error, { color: palette.error }]}>{error}</Text>
        ) : null}

        <TextInput
          placeholder="Password"
          placeholderTextColor={palette.textSecondary}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          // Let password managers offer/save the password for this login.
          textContentType="password"
          autoComplete="password"
          autoFocus
          onSubmitEditing={handleSubmit}
          style={inputStyle}
        />

        <Pressable
          disabled={submitDisabled}
          onPress={handleSubmit}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.submit,
            {
              backgroundColor: palette.primary,
              borderRadius: theme.radius.control,
              opacity: submitDisabled ? 0.5 : pressed ? 0.8 : 1,
            },
          ]}
        >
          <Text style={[styles.submitLabel, { color: palette.primaryContrast }]}>
            {loading ? 'Signing in...' : 'Sign In'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.MEDIUM,
  },
  card: {
    width: '100%',
    maxWidth: FORM_MAX_WIDTH,
    padding: SPACING.LARGE,
    gap: SPACING.MEDIUM,
  },
  title: {
    fontSize: FONT_SIZES.LARGE,
    fontWeight: '600',
    textAlign: 'center',
  },
  error: {
    fontSize: FONT_SIZES.SMALL,
  },
  input: {
    paddingHorizontal: SPACING.SMALL,
    paddingVertical: SPACING.SMALL,
    fontSize: FONT_SIZES.MEDIUM,
  },
  submit: {
    alignItems: 'center',
    paddingVertical: SPACING.SMALL,
  },
  submitLabel: {
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
  },
});
