import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { auth } from '../firebaseConfig';
import { useTheme } from '../theme/ThemeContext';
import { fetchSubscription, Plan } from '../utils/subscription';
import { openPlans } from '../utils/upgradePrompt';

const CONTENT: Record<Plan, { title: string; subtitle: string }> = {
  free: { title: 'Passe à Premium', subtitle: 'Plus de messages, d’imports et de cas cliniques, dès 3,99 € par mois.' },
  premium: { title: 'Offre Premium', subtitle: 'Voir et gérer ton abonnement.' },
  university: { title: 'Offre Université', subtitle: 'Voir et gérer ton abonnement.' },
};

/** Accès aux offres (F47), mis en avant sur le compte. */
export function PlanBanner() {
  const { colors } = useTheme();
  const [plan, setPlan] = useState<Plan>('free');

  useFocusEffect(
    useCallback(() => {
      const user = auth.currentUser;
      if (!user) return;
      // Hors ligne : on garde la dernière offre connue.
      fetchSubscription(user).then((s) => setPlan(s.plan)).catch(() => {});
    }, [])
  );

  const { title, subtitle } = CONTENT[plan] ?? CONTENT.free;

  return (
    <TouchableOpacity
      style={[styles.banner, { backgroundColor: colors.action }]}
      onPress={openPlans}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
    >
      <Ionicons name="sparkles" size={28} color={colors.onAction} />
      <View style={styles.text}>
        <Text style={[styles.title, { color: colors.onAction }]}>{title}</Text>
        <Text style={[styles.subtitle, { color: colors.onAction }]}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={22} color={colors.onAction} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: 20 },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 18, fontWeight: '700' },
  subtitle: { fontSize: 14, lineHeight: 20 },
});
