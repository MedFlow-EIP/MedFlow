import 'dart:io';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:ionicons/ionicons.dart';

import '../../theme/theme_controller.dart';
import 'auth_kit.dart';

/// « Continuer avec Apple » : iOS seulement (Android garde Google).
final bool appleSignInAvailable = Platform.isIOS;

/// Le nom et l'e-mail ne sont donnés par Apple qu'à la première connexion :
/// Firebase en fait le nom affiché du compte.
AppleAuthProvider appleProvider() => AppleAuthProvider()
  ..addScope('email')
  ..addScope('name');

/// Vrai si la personne a fermé la fenêtre Apple sans se connecter.
bool isAppleCancel(Object e) =>
    (e is FirebaseAuthException && (e.code == 'canceled' || e.code == 'web-context-canceled')) ||
    (e is PlatformException && e.code == 'canceled');

/// Message à afficher pour un échec de connexion Apple.
String appleErrorMessage(Object e) {
  if (e is FirebaseAuthException) {
    if (e.code == 'account-exists-with-different-credential') {
      return 'Un compte existe déjà avec cet email : connecte-toi avec ton mot de passe.';
    }
    if (e.code == 'network-request-failed' || e.code == 'too-many-requests' || e.code == 'operation-not-allowed') {
      return authErrorMessage(e.code);
    }
  }
  return 'Connexion avec Apple impossible. Vérifie que tu es connecté à iCloud dans les Réglages.';
}

/// Séparateur « ou » + « Continuer avec Apple ». Rien n'est affiché hors iOS.
class AppleSignInButton extends StatefulWidget {
  const AppleSignInButton({super.key});

  @override
  State<AppleSignInButton> createState() => _AppleSignInButtonState();
}

class _AppleSignInButtonState extends State<AppleSignInButton> {
  bool _loading = false;
  String? _error;

  Future<void> _signIn() async {
    setState(() {
      _error = null;
      _loading = true;
    });
    try {
      // La navigation bascule d'elle-même via authStateChanges.
      final cred = await FirebaseAuth.instance.signInWithProvider(appleProvider());
      // Le nom donné par Apple est enregistré juste après la connexion.
      await cred.user?.reload();
      if (mounted) setState(() => _loading = false);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = isAppleCancel(e) ? null : appleErrorMessage(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!appleSignInAvailable) return const SizedBox.shrink();
    final c = context.colors;
    // Bouton noir (blanc en mode sombre), comme le demandent les règles d'Apple.
    final bg = context.isDark ? Colors.white : Colors.black;
    final fg = context.isDark ? Colors.black : Colors.white;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(child: Container(height: 1, color: c.border)),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Text('ou', style: TextStyle(fontSize: 13, color: c.textSecondary)),
            ),
            Expanded(child: Container(height: 1, color: c.border)),
          ],
        ),
        const SizedBox(height: 16),
        SizedBox(
          height: 56,
          child: FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: bg,
              foregroundColor: fg,
              disabledBackgroundColor: bg.withValues(alpha: 0.6),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            ),
            onPressed: _loading ? null : _signIn,
            child: _loading
                ? SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: fg))
                : Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Ionicons.logoApple, size: 22, color: fg),
                      const SizedBox(width: 8),
                      Text('Continuer avec Apple',
                          style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: fg)),
                    ],
                  ),
          ),
        ),
        if (_error != null) ...[const SizedBox(height: 16), AuthError(message: _error)],
      ],
    );
  }
}
