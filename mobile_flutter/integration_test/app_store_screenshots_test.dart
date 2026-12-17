// Captures d'écran de la fiche App Store, prises sur un simulateur iPhone 6,9"
// par .github/workflows/ios-screenshots.yml (flutter drive), avec le compte de
// démo et son cours d'exemple : --dart-define=DEMO_EMAIL=… --dart-define=DEMO_PASSWORD=…
import 'dart:io';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:ionicons/ionicons.dart';
import 'package:medflow/main.dart' as app;
import 'package:medflow/navigation/nav.dart';
import 'package:medflow/utils/ai_consent.dart';
import 'package:medflow/utils/first_time.dart';

const _email = String.fromEnvironment('DEMO_EMAIL');
const _password = String.fromEnvironment('DEMO_PASSWORD');
const _demoCourse = 'exemple-cycle-cardiaque';
const _question = 'Explique-moi la différence entre systole et diastole, avec un tableau.';

/// Laisse l'app tourner en temps réel (réseau, animations) pendant [duration].
Future<void> _run(WidgetTester tester, Duration duration) async {
  final end = DateTime.now().add(duration);
  while (DateTime.now().isBefore(end)) {
    await Future<void>.delayed(const Duration(milliseconds: 200));
    await tester.pump();
  }
}

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  // flutter_test remplace le client HTTP par un faux qui répond 400 :
  // ici, l'app doit parler au vrai serveur.
  HttpOverrides.global = null;

  testWidgets('captures App Store', (tester) async {
    expect(_email, isNotEmpty, reason: 'DEMO_EMAIL manquant');
    await markTutorialCompleted();
    app.main();
    await _run(tester, const Duration(seconds: 5));
    // Le réseau du simulateur met parfois quelques secondes à répondre après son démarrage.
    for (var attempt = 1; FirebaseAuth.instance.currentUser == null; attempt++) {
      try {
        await FirebaseAuth.instance.signInWithEmailAndPassword(email: _email, password: _password);
      } on FirebaseAuthException catch (e) {
        if (e.code != 'network-request-failed' || attempt == 6) rethrow;
        await _run(tester, const Duration(seconds: 10));
      }
    }
    // Le compte de démo a déjà donné son accord pour l'IA (feuille d'accord hors capture).
    await AiConsent.setGranted(true);
    await _run(tester, const Duration(seconds: 10));

    // Clavier de l'écran de connexion : invisible sur les captures, mais il
    // réduirait la hauteur de l'app.
    Future<void> hideKeyboard() async {
      FocusManager.instance.primaryFocus?.unfocus();
      await SystemChannels.textInput.invokeMethod<void>('TextInput.hide');
    }

    Future<void> shot(String name, {int seconds = 6}) async {
      await hideKeyboard();
      await _run(tester, Duration(seconds: seconds));
      await binding.takeScreenshot(name);
    }

    await shot('01_accueil', seconds: 2);

    Nav.navigate('Dashboard');
    await shot('02_cours');

    Nav.navigate('CourseDetail', {'courseId': _demoCourse});
    await shot('03_resume');
    Nav.goBack();

    Nav.navigate('FlashcardReview', {'courseId': _demoCourse});
    await shot('04_flashcards');
    Nav.goBack();

    Nav.navigate('Revision', {'courseId': _demoCourse});
    await shot('05_quiz');
    Nav.goBack();

    Nav.navigate('AIChat');
    await _run(tester, const Duration(seconds: 4));
    final input = find.byWidgetPredicate((w) => w is TextField && w.decoration?.hintText == 'Écris ta question…');
    await tester.enterText(input, _question);
    await tester.pump();
    await tester.tap(find.byIcon(Ionicons.arrowForward));
    await shot('06_assistant', seconds: 40);
  });
}
