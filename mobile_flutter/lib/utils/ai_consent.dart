import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:ionicons/ionicons.dart';
import 'package:url_launcher/url_launcher.dart';

import '../navigation/nav.dart';
import '../services/storage.dart';
import '../theme/theme_controller.dart';
import '../widgets/sheet.dart';
import '../widgets/ui.dart';
import 'app_alert.dart';

const _privacyPolicyUrl = 'https://medflow-eip.github.io/MedFlow/confidentialite.html';

/// Accord explicite avant tout envoi de données à l'IA de Google (règles
/// 5.1.1(i) et 5.1.2(i) de l'App Store). Gardé par compte, sur le téléphone.
/// Le chat, la dictée, l'import de cours, les flashcards tirées d'une réponse
/// et les cas cliniques appellent [ensure] avant d'envoyer quoi que ce soit.
class AiConsent {
  AiConsent._();

  /// Compte connecté ; remplaçable dans les tests.
  @visibleForTesting
  static String? Function() currentUid = () => FirebaseAuth.instance.currentUser?.uid;

  static String? _key() {
    final uid = currentUid();
    return uid == null ? null : 'ai_consent_v1:$uid';
  }

  /// L'utilisateur connecté a-t-il accepté le partage (et ne l'a pas retiré) ?
  static Future<bool> isGranted() async {
    final key = _key();
    return key != null && await Storage.getString(key) == 'granted';
  }

  static Future<void> setGranted(bool granted) async {
    final key = _key();
    if (key == null) return;
    if (granted) {
      await Storage.setString(key, 'granted');
    } else {
      await Storage.remove(key);
    }
  }

  /// true si l'envoi peut partir : accord déjà donné, ou donné dans la
  /// feuille ouverte ici. Sur un refus, rien n'est envoyé.
  static Future<bool> ensure() async {
    if (await isGranted()) return true;
    final granted = await ask();
    if (!granted) {
      appAlert(
        'Rien n’a été envoyé',
        'Cette fonction utilise l’IA de Google et a besoin de ton accord. Tu peux le donner à tout moment, '
            'ici ou dans Réglages > Partage avec l’IA.',
      );
    }
    return granted;
  }

  /// Ouvre la feuille d'accord, enregistre le choix et le renvoie.
  static Future<bool> ask() async {
    final context = navigatorKey.currentContext;
    if (context == null) return false;
    final granted =
        await showAppSheet<bool>(context, showClose: false, builder: (_) => const _AiConsentBody()) ?? false;
    await setGranted(granted);
    return granted;
  }
}

class _AiConsentBody extends StatelessWidget {
  const _AiConsentBody();

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final body = TextStyle(fontSize: 14, height: 20 / 14, color: c.textSecondary);

    Widget section(IconData icon, String title, List<String> lines) => Padding(
          padding: const EdgeInsets.only(bottom: 16),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(color: c.tintPrimary, borderRadius: BorderRadius.circular(10)),
                child: Icon(icon, size: 18, color: c.primaryDark),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: c.textPrimary)),
                    for (final line in lines)
                      Padding(padding: const EdgeInsets.only(top: 4), child: Text('• $line', style: body)),
                  ],
                ),
              ),
            ],
          ),
        );

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: 18, bottom: 8),
          child: Semantics(
            header: true,
            child: Text('Partager tes données avec l’IA de Google ?',
                style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: c.textPrimary)),
          ),
        ),
        Text(
          'Le chat, la dictée, l’import de cours, les flashcards et les cas cliniques utilisent un service d’IA '
          'externe. Rien ne lui est envoyé sans ton accord.',
          style: body,
        ),
        const SizedBox(height: 18),
        section(Ionicons.documentTextOutline, 'Ce qui est envoyé', const [
          'tes questions, les derniers messages de la conversation et les sujets de cas cliniques',
          'les fichiers, photos et PDF que tu joins ou importes',
          'le contenu de tes cours, pour créer tes révisions et répondre à tes questions',
          'ta voix, quand tu utilises la dictée',
        ]),
        section(Ionicons.businessOutline, 'À qui', const [
          'Google, via son service Vertex AI (modèles Gemini), sur des serveurs aux États-Unis',
        ]),
        section(Ionicons.shieldCheckmarkOutline, 'Pour quoi faire', const [
          'uniquement pour générer les réponses et tes révisions',
          'ton nom et ton adresse e-mail ne sont jamais transmis',
          'Google ne s’en sert pas pour entraîner ses modèles',
        ]),
        Text('Tu peux retirer ton accord à tout moment dans Réglages > Partage avec l’IA.', style: body),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton(
            style: TextButton.styleFrom(padding: EdgeInsets.zero, foregroundColor: c.primaryText),
            onPressed: () => launchUrl(Uri.parse(_privacyPolicyUrl), mode: LaunchMode.externalApplication),
            child: const Text('Lire la politique de confidentialité',
                style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, decoration: TextDecoration.underline)),
          ),
        ),
        const SizedBox(height: 10),
        PrimaryButton(label: 'Autoriser', onPressed: () => Navigator.of(context).pop(true)),
        const SizedBox(height: 10),
        SecondaryButton(label: 'Refuser', onPressed: () => Navigator.of(context).pop(false)),
      ],
    );
  }
}
