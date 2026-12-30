# Offres et abonnements (F47, F48)

| Offre | Prix | Messages / jour | Imports / jour | Cas cliniques / jour |
|---|---|---|---|---|
| Gratuit | 0 € | 15 | 3 | 3 |
| Premium | 3,99 € / mois (dans l'app) | 60 | 10 | 15 |
| Université | sur devis, par les gérants d'université | 60 | 10 | 15 |

Les plafonds se règlent dans `backend/.env` : `AI_FREE_*_PER_DAY` (gratuit) et `AI_*_PER_DAY` (payant).
Les limites par minute et par heure sont les mêmes pour tous.

## Fonctionnement

1. L'app achète via RevenueCat (StoreKit / Play Billing), avec l'uid Firebase comme identifiant.
2. Elle appelle `POST /api/subscription/sync` ; le serveur relit l'abonnement auprès de RevenueCat.
3. Renouvellements et expirations arrivent par `POST /api/webhooks/revenuecat`.

Sans clés, rien ne casse : les boutons d'achat affichent « Bientôt disponible ».

## À configurer avant le premier achat

1. **Play Console** : abonnement `medflow_premium` (mensuel, 3,99 €).
   **App Store Connect** : le même.
2. **RevenueCat** : ajouter les deux applications, créer les droits (*entitlements*) `premium` et `university` (ce dernier sans produit : attribué sur contrat),
   puis une offre courante avec le package *Monthly* (Premium).
3. **Webhook RevenueCat** : URL `https://<domaine>/api/webhooks/revenuecat`, en-tête Authorization au choix.
4. **`backend/.env` sur la VM** :
   ```
   REVENUECAT_SECRET_KEY=sk_...
   REVENUECAT_WEBHOOK_AUTH=Bearer <secret long et aléatoire>
   ```
5. **`mobile/.env`** (et le secret GitHub `MOBILE_ENV`) :
   ```
   EXPO_PUBLIC_REVENUECAT_ANDROID_KEY=goog_...
   EXPO_PUBLIC_REVENUECAT_IOS_KEY=appl_...
   ```
6. Refaire un build natif : le SDK n'est pas dans Expo Go.

## À vérifier avec un compte de test (sandbox)

- Achat, redémarrage de l'app, « Restaurer mes achats » sur un second appareil.
- Android : l'activité d'Expo est en `launchMode=singleTask`, RevenueCat recommande `singleTop`.
  Tester un paiement qui fait sortir de l'app (validation bancaire).

## Démonstration pour l'ATP (sans store)

Avec `DEMO_PURCHASES=true` (activé sur la VM par `docker-compose.yml` ; en local, dans `backend/.env`), l'écran des offres propose « Essayer … (démo) » :
aucun paiement, le serveur active l'offre pendant 7 jours et les limites changent réellement.

1. Compte > « Passe à Premium » > « Essayer Premium (démo) » > Confirmer.
2. Sur l'Accueil, la carte « Ton IA sur 24 h » passe de 15 / 3 / 3 à 60 / 10 / 15.
3. « Revenir à l'offre gratuite » en bas de l'écran des offres pour recommencer.

Ce mode ne teste **ni la feuille de paiement du store ni la restauration** (F48 reste à valider en sandbox).
N'importe quel compte peut l'utiliser tant qu'il est actif : le désactiver après l'évaluation.
