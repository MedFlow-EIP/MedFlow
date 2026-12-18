import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:medflow/screens/auth/apple_sign_in_button.dart';

void main() {
  test('fermer la fenêtre Apple n’est pas une erreur', () {
    expect(isAppleCancel(FirebaseAuthException(code: 'canceled')), isTrue);
    expect(isAppleCancel(PlatformException(code: 'canceled')), isTrue);
    expect(isAppleCancel(FirebaseAuthException(code: 'network-request-failed')), isFalse);
  });

  test('messages d’erreur de la connexion Apple', () {
    expect(appleErrorMessage(FirebaseAuthException(code: 'account-exists-with-different-credential')),
        contains('mot de passe'));
    expect(appleErrorMessage(FirebaseAuthException(code: 'network-request-failed')), 'Pas de connexion internet.');
    expect(appleErrorMessage(Exception('x')), contains('iCloud'));
  });

  test('Apple demande le nom et l’e-mail', () {
    expect(appleProvider().scopes, containsAll(['email', 'name']));
  });
}
