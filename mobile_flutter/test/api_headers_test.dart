import 'package:flutter_test/flutter_test.dart';
import 'package:medflow/services/api.dart';

// dart:io refuse dans un en-tête HTTP tout caractère hors ASCII imprimable :
// un nom comme « Démo » faisait échouer toutes les requêtes de l'app.
bool _acceptedByDartIo(String v) => v.codeUnits.every((c) => (c > 31 && c < 128) || c == 9);

void main() {
  group('Api.headerSafe', () {
    test('garde un nom ASCII tel quel', () {
      expect(Api.headerSafe('Jean Dupont'), 'Jean Dupont');
      expect(Api.headerSafe('jean.dupont+test@example.com'), 'jean.dupont+test@example.com');
    });

    test('remplace accents, emoji et retours à la ligne', () {
      expect(Api.headerSafe('Démo Apple'), 'D?mo Apple');
      for (final name in ['Grégoire', 'Zoé 👩‍⚕️', 'Ça\nva', 'Ünïcödé']) {
        expect(_acceptedByDartIo(Api.headerSafe(name)), isTrue, reason: name);
      }
    });
  });
}
