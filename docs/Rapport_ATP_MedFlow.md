# Rapport de recette ATP MedFlow — 30/12/2026

## Conditions
- Android (émulateur, Expo Go), backend local avec les changements non commités (tarifs compris). `main` local en retard sur GitHub.
- **iOS non testé** (l'app iOS est l'app Flutter).
- Vérification Firebase désactivée pour les tests fonctionnels ; activée sur une seconde instance locale pour la sécurité, avec une IA simulée. La production n'a pas été touchée.
- « API » = vérifié en appelant le serveur, sans passer par les écrans.

## Bilan sur 80 lignes
**OK** : 55 · **Partiel** : 10 · **KO partiel** : 0 · **KO** : 0 · **Absent** : 6 · **Non testé** : 7 · **Non évalué** : 2

## Corrections après la campagne (30/12/2026)

Bilan et lignes mis à jour ci-dessous. Tests : 615 serveur et 438 application passent. Changements de comportement : rejouer une leçon terminée ne donne plus d'XP ; un import à moitié généré échoue (et compte dans le quota gratuit). La faille « XP falsifiable » est corrigée (leçon verrouillée, inconnue ou d'un autre parcours : 403). Rien n'est commité ni déployé.

## Sécurité

### À corriger
| Gravité | Problème | Détail |
|---|---|---|
| Haute (corrigée) | XP falsifiable | `POST /api/lessons/<parcours>/<leçon>/complete` accepte une leçon verrouillée ou déjà finie. 50 appels : 45 → 1 545 XP. Fausse classement, ligues et défis. |
| Moyenne | Erreur 500 sous requêtes simultanées | `database is locked` dans `hit_rate_limit` (`backend/database.py`). 5 échecs sur 20 recherches en parallèle. |
| Moyenne | Dépendances mobiles | `npm audit` : 16 alertes hautes, 9 moyennes (dont react-navigation, react-native-svg, react-native-render-html). Exploitabilité non analysée. |
| Faible | Compte supprimé | Un jeton déjà émis reste accepté (jusqu'à 1 h) et recrée un profil. |
| Faible | Mot de passe | 6 caractères suffisent à l'inscription. |
| Faible | Imports échoués | Ils consomment le quota gratuit du jour. |

### Vérifié sans faille trouvée
- Aucune route privée accessible sans jeton (seul `/health` est public) ; `X-User-UID` ignoré ; jetons `alg=none` ou modifiés refusés.
- Un compte ne peut ni lire, ni modifier, ni supprimer les cours, conversations, cas et examens d'un autre (examen testé en suppression sur un identifiant inexistant seulement).
- Injections dans la recherche, chemins `../`, faux fichiers image et SVG en photo de profil : refusés.
- Routes de debug et documentation API fermées, CORS fermé.
- Achat de démo désactivé par défaut ; webhook et synchro d'achat refusés sans clé.
- Quotas IA tenus sous requêtes parallèles (chat et imports ; cas cliniques non concluant, requêtes refusées avant le quota).
- Pas de clé privée ni de `.env` suivi par git.

## Détail par ligne
| ID | Fonction | Priorité | Statut ATP | Résultat | Mode | Remarque |
|---|---|---|---|---|---|---|
| F1 | Register an account | P0 | Done | OK | É | Mineur : « Bonjour, Médecin » jusqu'à la relance de l'app. |
| F2 | Log in | P0 | Done | OK | É |  |
| F3 | Reset a forgotten password | P1 | Done | Non testé |  | L'email de réinitialisation ne peut pas être reçu avec l'adresse de test. |
| F4 | Navigate the mobile app | P0 | Done | OK | É |  |
| F5 | Upload a PDF course | P0 | Done | OK | É |  |
| F6 | Generate learning content from a PDF | P0 | Done | OK | É+API | Corrigé : un cours sans quiz ou sans flashcards n'est plus enregistré, l'erreur est affichée (test automatique, non rejoué avec l'IA réelle). Le message « serveur trop long » vu une fois n'a pas été reproduit. |
| F7 | Browse and search courses | P1 | Done | OK | É | Corrigé : la recherche ignore les accents (test automatique). |
| F8 | View course detail | P1 | Done | OK | É |  |
| F9 | Delete a course | P1 | Done | OK | É |  |
| F10 | View the gamified learning path | P0 | Done | OK | É | Corrigé, vérifié sur l'émulateur. |
| F11 | Open a lesson node | P0 | Done | OK | É |  |
| F12 | Start a lesson | P0 | Done | OK | É |  |
| F13 | Complete a lesson | P0 | Done | OK | É |  |
| F14 | Answer a flashcard step (swipe) | P1 | Done | OK | É |  |
| F15 | Answer a quick quiz step | P1 | Done | OK | É |  |
| F16 | Complete a speed-challenge step | P1 | Done | OK | É | Seul le cas « temps écoulé » a été joué. |
| F17 | Go through a visual-discovery step | P1 | Done | OK | É |  |
| F18 | Read an explanation step | P1 | Done | OK | É |  |
| F19 | Practice a spaced-repetition session | P0 | Done | OK | É+API |  |
| F20 | View revision forecast and due cards | P1 | Done | OK | É |  |
| F21 | View mastered cards | P1 | Done | OK | API | Porte sur les questions de quiz. |
| F22 | View leeches (difficult cards) | P1 | Done | OK | API+É |  |
| F23 | Track overall progression | P0 | Done | OK | É |  |
| F24 | Interact with the AI assistant | P0 | Done | OK | É | Corrigé, vérifié sur l'émulateur avec un schéma commenté. Délai des 10 s non chronométré. |
| F25 | View profile and account information | P0 | Done | OK | É |  |
| F26 | Update profile avatar | P1 | Done | Partiel | API | Envoi de la photo testé côté serveur, pas le sélecteur d'image. |
| F27 | View earned badges | P1 | Done | OK | É |  |
| F28 | View activity history | P1 | Done | OK | É |  |
| F29 | Reset learning progress | P1 | Done | Partiel | É | Progression remise à zéro, mais les quêtes terminées restent à récupérer. |
| F30 | Search and add a friend | P1 | Done | OK | É+API | Corrigé, vérifié sur l'émulateur. |
| F31 | View the leaderboard | P1 | Done | OK | É |  |
| F32 | Change app settings (incl. dark mode) | P1 | Done | OK | É |  |
| F33 | Follow the onboarding tutorial | P1 | Done | OK | É |  |
| F35 | Log out | P0 | Done | OK | É |  |
| F36 | Manage multiple AI chat conversations | P1 | Done | OK | É |  |
| F37 | Send an attachment in the AI chat | P1 | Done | OK | API | Envoi d'un PDF et refus des limites ; sélecteur de fichier non testé. |
| F38 | Change account password | P1 | Done | OK | É | Mineur : confirmation différente = bouton grisé sans explication ; règles différentes de l'inscription (6 caractères) et « - » non compté comme spécial. |
| F39 | Configure streak and revision reminders | P1 | Done | OK | É | Erreur de la première campagne : le choix heures/minutes existe, il apparaît après activation des rappels de révision. Le rappel de série reste fixe à 19 h. Arrivée de la notification non vérifiée. |
| F40 | Track weekly XP goal and progress | P1 | Done | Non testé |  | Objectif XP hebdomadaire non vérifié. |
| F41 | View league based on XP | P1 | Done | OK | É+API |  |
| F42 | View personal rank on the leaderboard | P1 | Done | OK | É |  |
| F72 | Stay logged in after restarting the app | P0 | Done | OK | É | Rafraîchissement du jeton après 1 h non testé. |
| F84 | Follow a lesson with its own content and a real score | P0 | Done | Partiel | É | Leçon 1 jouée, score exact. Leçons 2 et 4 non comparées. |
| F85 | Revision questions in random order | P1 | Done | OK | É |  |
| F86 | Paths announced but not available yet | P2 | Done | OK | É |  |
| F83 | Redesign the mobile app (corrected Figma mockup) | P0 | In progress | Non évalué |  | Comparaison avec la maquette Figma non faite. |
| F45 | Voice input for the AI chat | P1 | In progress | Non testé |  | Pas de micro exploitable sur l'émulateur. |
| F46 | Improved onboarding experience | P1 | In progress | Non évalué |  | Critère de compréhension : à faire avec de vrais utilisateurs. |
| F67 | Delete account permanently | P0 | Not started | Partiel | É | Données effacées. La suppression du compte Firebase n'est pas testable avec le serveur local. |
| F81 | Handle errors and edge cases | P0 | Not started | OK | É+API | Les deux cas en défaut (recherche d'amis, quiz manquant) sont corrigés. |
| F82 | Install the app from the stores | P0 | Not started | Non testé |  | Pas d'installation depuis les stores ici. |
| F48 | Subscribe to Premium (in-app purchase) | P1 | Not started | Partiel | É+API | Achat de démonstration seulement. Vrai paiement et restauration non testés. Absent sur iOS. |
| F47 | View plans in the app (paywall) | P1 | Not started | Partiel | É | Écran présent sur Android, prix écrits en dur, offre Université « sur demande » (l'ATP dit 19,99 €). Absent sur iOS. |
| F68 | Sign in with Google | P1 | Not started | Non testé |  | Connexion Google non testable sur cet émulateur. |
| F71 | Sign in with Apple | P1 | Not started | Absent | code |  |
| F75 | Import a PDF from another app ("Open with MedFlow") | P1 | Not started | Absent | code |  |
| F80 | Platform-native navigation | P1 | Not started | Partiel | É | Retour ferme bien une feuille ; confirmation en quittant une leçon non testée. |
| F74 | Revise offline | P1 | In progress | OK | É | Lecture hors ligne. Répondre hors ligne n'est pas encore fait (déjà noté dans l'ATP). |
| F78 | Sync AI conversations across devices | P1 | Not started | Non testé |  | Un seul appareil disponible. |
| F55 | Get detailed feedback on a wrong quiz answer | P1 | Not started | OK | É |  |
| F54 | Tag courses by medical topic | P1 | Not started | OK | É |  |
| F58 | Complete daily/weekly quests | P1 | Not started | OK | É |  |
| F64 | Manage an exam calendar with reminders | P1 | Not started | OK | É | Arrivée du rappel non vérifiée. |
| F60 | Accessibility settings (contrast, text size, screen reader) | P1 | Not started | Partiel | É | Contraste activable. Taille du texte et lecteur d'écran non testés ; des boutons restent annoncés « busy ». |
| F66 | Export personal data (GDPR) | P1 | Not started | OK | É | Android demande un dossier au lieu d'ouvrir le menu de partage. |
| F73 | Verify email address | P1 | Not started | Partiel | É | Bannière vue ; lien de vérification non cliqué. |
| F76 | Open the app from a link (deep links) | P1 | Not started | Non testé |  |  |
| F49 | Import a course from Word, PowerPoint or an image | P1 | Not started | OK | API | Word testé ; PowerPoint non. |
| F50 | OCR a scanned or photographed document | P1 | Not started | OK | API | Testé avec une capture d'écran, pas une vraie photo. |
| F77 | Rename or edit a course | P2 | Not started | OK | É |  |
| F51 | Export a revision sheet as PDF | P2 | Not started | OK | É | Mineur : nom du fichier illisible (identifiant aléatoire). |
| F53 | Set quiz difficulty level | P2 | Not started | Partiel | É | Sélecteur présent ; effet sur les questions non comparé. |
| F56 | Share a course via link | P2 | Not started | Absent | code |  |
| F57 | Challenge a friend on a quiz | P2 | Not started | OK | API | Écrans non testés. |
| F65 | Invite a friend via referral code | P2 | Not started | Absent | code |  |
| F52 | Detect duplicate courses | P2 | Not started | OK | É |  |
| F63 | Receive a weekly progress email | P2 | Not started | Absent | code |  |
| F69 | Track progress by medical specialty | P2 | Not started | OK | API | Écran non testé. |
| F79 | Home-screen widget | P2 | Not started | Absent | code |  |
| F43 | Interactive clinical cases | P3 | Postponed | OK | É | Une étape sur quatre jouée. |
