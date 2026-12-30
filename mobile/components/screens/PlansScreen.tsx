import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { PurchasesPackage } from 'react-native-purchases';
import { auth } from '../../firebaseConfig';
import { useTheme } from '../../theme/ThemeContext';
import type { ThemeColors } from '../../theme/colors';
import { appAlert } from '../../utils/appAlert';
import { errorMessage } from '../../utils/network';
import { getStorePackages, purchase, restorePurchases, storeAvailable } from '../../utils/purchases';
import { demoPurchase, fetchSubscription, PaidPlan, Plan, Subscription, syncSubscription } from '../../utils/subscription';
import { useScreenInsets } from '../navigation/constants';
import { Button } from '../ui/button';
import { StateView } from '../ui/StateView';

// Prix indicatifs tant que la boutique ne répond pas ; sinon, ceux de la
// boutique, dans la monnaie de l'utilisateur. L'offre Université se vend aux
// établissements, sur devis : elle n'est pas achetable dans l'app.
const PLANS: { id: Plan; name: string; price: string; period: string; tagline: string }[] = [
  { id: 'premium', name: 'Premium', price: '3,99 €', period: 'par mois', tagline: 'Sans engagement sur l’année.' },
  { id: 'university', name: 'Université', price: 'Sur demande', period: '', tagline: 'Pour les universités : des accès Premium pour toute une promo.' },
  { id: 'free', name: 'Gratuit', price: '0 €', period: '', tagline: 'Pour découvrir MedFlow.' },
];

const QUOTE_URL = 'mailto:medflow.app.contact@gmail.com?subject=' + encodeURIComponent('Devis MedFlow Université');

const STORE_URL = Platform.select({
  ios: 'https://apps.apple.com/account/subscriptions',
  default: 'https://play.google.com/store/account/subscriptions',
});
// Conditions d'utilisation standard d'Apple (exigées sur l'écran d'achat).
const APPLE_TERMS_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

export function PlansScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<any>();
  const { top, bottom } = useScreenInsets();
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [packages, setPackages] = useState<Partial<Record<PaidPlan, PurchasesPackage>>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<PaidPlan | 'restore' | null>(null);

  const load = async () => {
    const user = auth.currentUser;
    if (!user) return;
    setLoadError(null);
    try {
      setSubscription(await fetchSubscription(user));
    } catch (err) {
      setLoadError(errorMessage(err, 'Impossible de charger les offres.'));
      return;
    }
    // La boutique peut échouer (pas de Play Store, produits absents) : l'écran reste lisible.
    getStorePackages().then(setPackages).catch(() => {});
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [])
  );

  const activate = async () => {
    const user = auth.currentUser;
    if (!user) return;
    try {
      const next = await syncSubscription(user);
      setSubscription(next);
      if (next.plan === 'free') {
        appAlert('Activation en cours', 'Ton abonnement n’est pas encore visible. Réessaie avec « Restaurer mes achats » dans un instant.');
      } else {
        appAlert('Merci !', 'Ton abonnement est actif : tes nouvelles limites s’appliquent dès maintenant.');
      }
    } catch (err) {
      appAlert('Activation en cours', `${errorMessage(err, 'Vérification impossible.')} Utilise « Restaurer mes achats » pour réessayer.`);
    }
  };

  const buy = async (plan: PaidPlan) => {
    const pkg = packages[plan];
    if (!pkg || busy) return;
    setBusy(plan);
    try {
      if (await purchase(pkg)) await activate();
    } catch (err) {
      appAlert('Achat impossible', errorMessage(err, 'La boutique n’a pas pu finaliser l’achat.'));
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    if (busy) return;
    setBusy('restore');
    try {
      if (await restorePurchases()) await activate();
      else appAlert('Aucun abonnement trouvé', 'Aucun abonnement actif n’est lié à ce compte de boutique.');
    } catch (err) {
      appAlert('Restauration impossible', errorMessage(err, 'Réessaie dans un instant.'));
    } finally {
      setBusy(null);
    }
  };

  const runDemo = async (plan: Plan) => {
    const user = auth.currentUser;
    if (!user || busy) return;
    setBusy(plan === 'free' ? 'restore' : plan);
    try {
      setSubscription(await demoPurchase(user, plan));
      appAlert(
        plan === 'free' ? 'Démonstration terminée' : 'Achat de démonstration réussi',
        plan === 'free' ? 'Tu es revenu à l’offre gratuite.' : 'Aucun argent débité. Tes nouvelles limites s’appliquent dès maintenant.'
      );
    } catch (err) {
      appAlert('Démonstration impossible', errorMessage(err, 'Réessaie dans un instant.'));
    } finally {
      setBusy(null);
    }
  };

  const confirmDemo = (plan: PaidPlan, name: string) =>
    appAlert(`Essayer ${name}`, 'Achat de démonstration : aucun paiement, aucun argent débité. L’offre reste active 7 jours.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Confirmer', onPress: () => runDemo(plan) },
    ]);

  const openQuote = () =>
    Linking.openURL(QUOTE_URL).catch(() => appAlert('Demander un devis', 'Écris-nous à medflow.app.contact@gmail.com.'));

  if (loadError && !subscription) {
    return (
      <StateView
        icon="cloud-offline-outline"
        tone="danger"
        title="Offres indisponibles"
        subtitle={loadError}
        primary={{ label: 'Réessayer', onPress: load }}
        onClose={() => navigation.goBack()}
      />
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: top, paddingBottom: bottom + 24 }]}
    >
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Retour"
        >
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} accessibilityRole="header">Offres</Text>
      </View>

      {!subscription ? (
        <ActivityIndicator color={colors.primaryDark} accessibilityLabel="Chargement des offres" />
      ) : (
        <>
          {subscription.demo && (
            <Text style={styles.demo}>Mode démonstration : aucun paiement réel.</Text>
          )}
          {PLANS.map((plan) => {
            const current = subscription.plan === plan.id;
            const paid = plan.id === 'premium' ? plan.id : null;
            const price = (paid && packages[paid]?.product.priceString) || plan.price;
            const limits = subscription.limits[plan.id];
            const best = plan.id === 'premium' && subscription.plan === 'free';
            return (
              <View key={plan.id} style={[styles.card, (best || (current && paid)) && styles.cardCurrent]}>
                <View style={styles.cardHeader}>
                  <Text style={styles.planName} accessibilityRole="header">{plan.name}</Text>
                  {current && <Text style={styles.badge}>Ton offre</Text>}
                  {best && <Text style={[styles.badge, styles.badgeBest]}>Recommandé</Text>}
                </View>
                <View style={styles.priceRow}>
                  <Text style={styles.price}>{price}</Text>
                  <Text style={styles.period}>{plan.period}</Text>
                </View>
                <Text style={styles.tagline}>{plan.tagline}</Text>
                {[
                  `${limits.chat} messages à l’assistant par jour`,
                  `${limits.process} imports de cours par jour`,
                  `${limits.case} cas cliniques par jour`,
                ].map((benefit) => (
                  <View key={benefit} style={styles.benefit}>
                    <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                    <Text style={styles.benefitText}>{benefit}</Text>
                  </View>
                ))}
                {/* Un seul abonnement à la fois : changer d'offre passe par la boutique. */}
                {paid && subscription.plan === 'free' && subscription.demo && (
                  <Button title={`Essayer ${plan.name} (démo)`} onPress={() => confirmDemo(paid, plan.name)} disabled={!!busy} loading={busy === paid} />
                )}
                {paid && subscription.plan === 'free' && !subscription.demo && (
                  <Button
                    title={storeAvailable && packages[paid] ? `Choisir ${plan.name}` : 'Bientôt disponible'}
                    onPress={() => buy(paid)}
                    disabled={!packages[paid] || !!busy}
                    loading={busy === paid}
                  />
                )}
                {plan.id === 'university' && !current && (
                  <Button title="Demander un devis" variant="outline" onPress={openQuote} />
                )}
              </View>
            );
          })}

          <Text style={styles.tagline}>Dans toutes les offres : révisions, parcours, amis et défis.</Text>

          {subscription.plan !== 'free' && (
            <>
              {subscription.expires_at && (
                <Text style={styles.legal}>
                  Période en cours jusqu’au {new Date(subscription.expires_at).toLocaleDateString('fr-FR')}.
                </Text>
              )}
              {subscription.store === 'demo' ? (
                <Button title="Revenir à l’offre gratuite" variant="outline" onPress={() => runDemo('free')} disabled={!!busy} />
              ) : subscription.plan === 'university' ? null : (
                <Button title="Gérer mon abonnement" variant="outline" onPress={() => Linking.openURL(STORE_URL)} />
              )}
            </>
          )}
          {storeAvailable && (
            <Button
              title="Restaurer mes achats"
              variant="ghost"
              onPress={restore}
              disabled={!!busy}
              loading={busy === 'restore'}
            />
          )}

          <Text style={styles.legal}>
            Abonnement renouvelé automatiquement à chaque période, sauf annulation au moins 24 h avant son échéance
            depuis ton compte Google Play ou App Store. Supprimer ton compte MedFlow n’annule pas l’abonnement.
          </Text>
          <Text style={styles.link} accessibilityRole="link" onPress={() => navigation.navigate('Legal')}>
            Confidentialité et avertissement
          </Text>
          {Platform.OS === 'ios' && (
            <Text style={styles.link} accessibilityRole="link" onPress={() => Linking.openURL(APPLE_TERMS_URL)}>
              Conditions d’utilisation
            </Text>
          )}
        </>
      )}
    </ScrollView>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingHorizontal: 20, gap: 16 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    backButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: { flex: 1, fontSize: 22, fontWeight: '700', color: colors.textPrimary },
    card: {
      gap: 10,
      padding: 16,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    cardCurrent: { borderWidth: 2, borderColor: colors.primaryDark },
    cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    planName: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
    badge: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primaryText,
      backgroundColor: colors.tintPrimary,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      overflow: 'hidden',
    },
    demo: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.warningText,
      backgroundColor: colors.tintWarning,
      padding: 12,
      borderRadius: 12,
      textAlign: 'center',
    },
    badgeBest: { color: colors.onAction, backgroundColor: colors.action },
    priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
    price: { fontSize: 28, fontWeight: '700', color: colors.textPrimary },
    period: { fontSize: 14, color: colors.textSecondary },
    tagline: { fontSize: 14, color: colors.textSecondary },
    benefit: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    benefitText: { flex: 1, fontSize: 15, color: colors.textPrimary },
    legal: { fontSize: 12, lineHeight: 18, color: colors.textSecondary, textAlign: 'center' },
    link: { fontSize: 14, color: colors.primaryDark, textAlign: 'center', paddingVertical: 8 },
  });
}
