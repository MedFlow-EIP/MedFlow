# MedFlow — app Flutter (iOS)

Portage Flutter de l'app Expo (`../mobile`), pour la version iOS. Même backend Flask.

## Lancer

```bash
cp env.example.json env.json   # renseigner les clés Firebase de l'app iOS
flutter pub get
flutter run --dart-define-from-file=env.json
```

`env.json` remplace `mobile/.env` : `API_URL`, clés Firebase (application **iOS** déclarée dans la console Firebase, bundle id `com.wavitooo.medflowlearning`).

## Publier sur TestFlight (sans Mac)

Le workflow « iOS TestFlight » (`.github/workflows/ios-testflight.yml`) compile l'app signée sur un Mac GitHub (Xcode 26, exigé par Apple) et l'envoie sur TestFlight. iOS 15 minimum. Mise en place, une fois :

1. **Firebase** : console Firebase → Paramètres du projet → ajouter une app **iOS** (bundle `com.wavitooo.medflowlearning`). Reporter dans `env.json` les valeurs de son `GoogleService-Info.plist` : `API_KEY` → `FIREBASE_API_KEY`, `GOOGLE_APP_ID` → `FIREBASE_APP_ID` (les autres champs sont communs au projet).
2. **Clé API App Store Connect** : appstoreconnect.apple.com → Users and Access → Integrations → App Store Connect API → Team Keys → « + », rôle **Admin**. Télécharger le `.p8` (une seule fois possible), noter le **Key ID** et l'**Issuer ID** (en haut de la page). Ce n'est pas la clé APNs.
3. **Certificat, profil et secrets GitHub**, depuis WSL :
   ```bash
   python3 mobile_flutter/scripts/ios_signing.py --key-id <KEY_ID> --issuer-id <ISSUER_ID> \
       --p8 /mnt/c/Users/<toi>/Downloads/AuthKey_<KEY_ID>.p8 \
       --env-json mobile_flutter/env.json --set-secrets
   ```
   Le script déclare l'identifiant de l'app (avec les push), crée le certificat « Apple Distribution » et le profil App Store, et remplit les secrets du workflow. La clé privée du certificat reste dans `~/.medflow-ios`. Le relancer quand le profil expire (1 an).
4. **App dans App Store Connect** : Apps → « + » → Nouvelle app → iOS, nom (unique sur l'App Store), langue français, identifiant de lot `com.wavitooo.medflowlearning`, SKU au choix. Relancer l'étape 3 ensuite enregistre son Apple ID (variable `IOS_APP_STORE_ID`, pour l'envoi de secours).

Puis, à chaque version à tester (la version vient de `pubspec.yaml`) : `git tag ios-v1.0.0-1 && git push origin ios-v1.0.0-1` (ou Actions → iOS TestFlight → Run workflow, une fois le workflow sur `main`). Le numéro de build est celui du lancement ; le build apparaît dans App Store Connect → TestFlight après 5 à 30 minutes de traitement par Apple.

**Testeurs** : les membres de l'équipe App Store Connect (*testeurs internes*, 100 au plus) installent tout de suite via l'app TestFlight. Pour d'autres personnes (*testeurs externes*, lien public possible), le premier build passe la *Beta App Review* d'Apple (environ 24 h) : remplir dans TestFlight → Informations de test une description, un email de retour et un **compte de démonstration** (email + mot de passe, email vérifié) pour que l'IA soit utilisable.

Le détail des équivalences RN → Flutter est dans [PORTING.md](PORTING.md).

## Notifications push (FCM)

Le backend envoie aux jetons FCM de l'app Flutter et garde l'envoi Expo pour l'app Android Expo (`backend/services/push.py`). À configurer une fois :

1. Console Apple Developer : créer une clé **APNs** (Certificates, IDs & Profiles → Keys). Les **Push Notifications** de l'identifiant `com.wavitooo.medflowlearning` sont activées par `scripts/ios_signing.py`.
2. Console Firebase → Paramètres du projet → Cloud Messaging → app iOS : téléverser la clé APNs (`.p8`, Key ID, Team ID).
3. Côté serveur, rien à ajouter : en production (`FIREBASE_VERIFY=true`), Firebase Admin est déjà initialisé avec le compte de service `FIREBASE_*`.

Sans clé APNs, l'app reste sur ses notifications locales (vérification à l'ouverture), comme l'app Expo sans FCM.

## Tester sur un simulateur iPhone sans Mac (Appetize)

Le workflow « iOS Simulator (Appetize) » compile l'app pour le simulateur iOS sur un Mac GitHub et l'envoie sur [Appetize.io](https://appetize.io), qui la fait tourner dans un vrai simulateur iPhone, dans le navigateur. Pas besoin de compte Apple : un build simulateur n'est pas signé.

1. Firebase : ajouter une app **iOS** (bundle `com.wavitooo.medflowlearning`) et reprendre les valeurs de son `GoogleService-Info.plist` dans `env.json` : `API_KEY` → `FIREBASE_API_KEY`, `GOOGLE_APP_ID` → `FIREBASE_APP_ID`, `GCM_SENDER_ID` → `FIREBASE_MESSAGING_SENDER_ID`, `PROJECT_ID`, `STORAGE_BUCKET`, et `<projet>.firebaseapp.com` pour `FIREBASE_AUTH_DOMAIN`.
2. Appetize : créer un compte (offre gratuite limitée en minutes par mois) et copier le jeton API.
3. GitHub → Settings → Secrets and variables → Actions : secrets `FLUTTER_ENV_JSON` (contenu de `env.json`) et `APPETIZE_API_TOKEN`.
4. Lancer un build : `git tag ios-preview-1 && git push origin ios-preview-1`.
5. Le lien s'affiche dans le résumé du job. Pour le garder aux builds suivants, créer la variable `APPETIZE_PUBLIC_KEY` avec la clé indiquée.

Limites du simulateur : pas de notifications push, pas d'appareil photo ni de micro ; pour essayer sans importer de fichier, utiliser « Essayer avec un cours d'exemple ».

## Tester sur l'émulateur Android (depuis WSL)

Le code Flutter est le même sur iOS et Android : ce qui marche sur l'émulateur Android marche sur iPhone, sauf les parties natives (notifications, partage, sélecteurs de fichiers, permissions) à revérifier sur iOS.

```bash
mobile_flutter/scripts/android.sh                # émulateur + app, au comportement iOS (défilement, retour par glissement)
mobile_flutter/scripts/android.sh --android-look # comportement Android natif
mobile_flutter/scripts/android.sh --local-api    # backend local au lieu de la prod
mobile_flutter/scripts/android.sh --build-only   # compile seulement l'APK de debug
mobile_flutter/scripts/android.sh --keep-emulator # laisse l'émulateur ouvert en quittant
```

Quitter : Ctrl+C (ou `q` puis Entrée). Le script ferme alors l'émulateur proprement, comme après un échec du build.

Le script démarre l'émulateur Windows (Android Studio), recopie le projet dans `%LOCALAPPDATA%\MedFlow\mobile_flutter` (Gradle gère mal les chemins `\\wsl`) et lance `flutter run` avec le Flutter Windows.

Firebase : déposer le `google-services.json` de l'app Android (`com.wavitooo.medflowlearning`, console Firebase → Paramètres du projet) dans `mobile_flutter/android/app/` ; le script en tire la configuration. Il n'est pas versionné.
