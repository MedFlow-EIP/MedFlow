import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:medflow/navigation/nav.dart';
import 'package:medflow/theme/theme_controller.dart';
import 'package:medflow/utils/ai_consent.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

Widget _app() => ChangeNotifierProvider(
      create: (_) => ThemeController(),
      child: MaterialApp(navigatorKey: navigatorKey, home: const Scaffold()),
    );

void main() {
  var uid = 'alice';
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    uid = 'alice';
    AiConsent.currentUid = () => uid;
  });

  test('accord gardé par compte, et retirable', () async {
    expect(await AiConsent.isGranted(), isFalse);
    await AiConsent.setGranted(true);
    expect(await AiConsent.isGranted(), isTrue);

    uid = 'bob';
    expect(await AiConsent.isGranted(), isFalse, reason: 'un autre compte doit donner son propre accord');

    uid = 'alice';
    await AiConsent.setGranted(false);
    expect(await AiConsent.isGranted(), isFalse);
  });

  test('sans compte connecté, rien n’est autorisé', () async {
    uid = '';
    AiConsent.currentUid = () => null;
    await AiConsent.setGranted(true);
    expect(await AiConsent.isGranted(), isFalse);
  });

  testWidgets('la feuille dit quoi, à qui, et enregistre « Autoriser »', (tester) async {
    await tester.pumpWidget(_app());
    late bool result;
    AiConsent.ensure().then((v) => result = v);
    await tester.pumpAndSettle();

    expect(find.text('Partager tes données avec l’IA de Google ?'), findsOneWidget);
    expect(find.text('Ce qui est envoyé'), findsOneWidget);
    expect(find.textContaining('Vertex AI'), findsWidgets);

    await tester.ensureVisible(find.text('Autoriser'));
    await tester.tap(find.text('Autoriser'));
    await tester.pumpAndSettle();
    expect(result, isTrue);
    expect(await AiConsent.isGranted(), isTrue);

    // Déjà accordé : plus de feuille.
    late bool again;
    AiConsent.ensure().then((v) => again = v);
    await tester.pumpAndSettle();
    expect(again, isTrue);
    expect(find.text('Partager tes données avec l’IA de Google ?'), findsNothing);
  });

  testWidgets('« Refuser » bloque l’envoi et explique comment changer d’avis', (tester) async {
    await tester.pumpWidget(_app());
    late bool result;
    AiConsent.ensure().then((v) => result = v);
    await tester.pumpAndSettle();

    await tester.ensureVisible(find.text('Refuser'));
    await tester.tap(find.text('Refuser'));
    await tester.pumpAndSettle();
    expect(result, isFalse);
    expect(await AiConsent.isGranted(), isFalse);
    expect(find.text('Rien n’a été envoyé'), findsOneWidget);

    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
  });
}
