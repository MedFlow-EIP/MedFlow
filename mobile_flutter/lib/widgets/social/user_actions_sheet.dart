import 'package:flutter/material.dart';
import 'package:ionicons/ionicons.dart';

import '../../services/api.dart';
import '../../theme/theme_controller.dart';
import '../../utils/app_alert.dart';
import '../sheet.dart';
import '../ui.dart';
import 'avatar_bubble.dart';

// Signaler et bloquer un autre utilisateur (nom, photo, comportement) :
// exigé par l'App Store dès que des comptes se voient entre eux
// (recherche, amis, classement, défis).

/// Motifs acceptés par POST /api/users/<uid>/report.
const _reasons = <(String, String, IconData)>[
  ('name', 'Nom inapproprié', Ionicons.textOutline),
  ('photo', 'Photo inappropriée', Ionicons.imageOutline),
  ('harassment', 'Harcèlement ou insultes', Ionicons.chatbubbleEllipsesOutline),
  ('spam', 'Spam ou faux compte', Ionicons.megaphoneOutline),
  ('other', 'Autre chose', Ionicons.ellipsisHorizontal),
];

/// Bouton « … » d'une ligne : ouvre les actions sur cette personne.
class UserMoreButton extends StatelessWidget {
  final Map<String, dynamic> person;
  final VoidCallback? onRemoveFriend;
  final VoidCallback? onBlocked;
  const UserMoreButton({super.key, required this.person, this.onRemoveFriend, this.onBlocked});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Tappable(
      onTap: () => showUserActionsSheet(context, person: person, onRemoveFriend: onRemoveFriend, onBlocked: onBlocked),
      semanticLabel: 'Plus d’options pour ${person['displayName']}',
      child: SizedBox(width: 36, height: 40, child: Icon(Ionicons.ellipsisVertical, size: 18, color: c.textSecondary)),
    );
  }
}

/// Actions sur une personne : retirer des amis (si fourni), signaler, bloquer.
/// ``onBlocked`` est appelé une fois la personne bloquée (pour rafraîchir la liste).
Future<void> showUserActionsSheet(
  BuildContext context, {
  required Map<String, dynamic> person,
  VoidCallback? onRemoveFriend,
  VoidCallback? onBlocked,
}) {
  final name = '${person['displayName'] ?? 'Utilisateur'}';
  return showAppSheet<void>(
    context,
    showClose: false,
    builder: (sheetContext) {
      final c = sheetContext.colors;
      void close() => Navigator.of(sheetContext).pop();
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              AvatarBubble(uri: person['avatarUrl'] as String?, displayName: name, size: 44),
              const SizedBox(width: 12),
              Expanded(
                child: Semantics(
                  header: true,
                  child: Text(name,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: c.textPrimary)),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          if (onRemoveFriend != null)
            _ActionRow(
              icon: Ionicons.personRemoveOutline,
              text: 'Retirer de mes amis',
              onTap: () {
                close();
                onRemoveFriend();
              },
            ),
          _ActionRow(
            icon: Ionicons.flagOutline,
            text: 'Signaler',
            onTap: () {
              close();
              showReportUserSheet(context, person: person, onBlocked: onBlocked);
            },
          ),
          _ActionRow(
            icon: Ionicons.banOutline,
            text: 'Bloquer',
            danger: true,
            onTap: () {
              close();
              confirmBlockUser(person, onBlocked: onBlocked);
            },
          ),
        ],
      );
    },
  );
}

/// Demande confirmation, puis bloque la personne.
void confirmBlockUser(Map<String, dynamic> person, {VoidCallback? onBlocked}) {
  final name = '${person['displayName'] ?? 'Utilisateur'}';
  appAlert(
    'Bloquer $name ?',
    'Vous ne vous verrez plus dans la recherche ni dans le classement. Votre amitié, vos demandes et vos défis en '
        'cours seront supprimés. Tu pourras le débloquer dans Réglages.',
    [
      const AlertButton('Annuler', style: AlertStyle.cancel),
      AlertButton('Bloquer', style: AlertStyle.destructive, onPress: () async {
        try {
          await Api.postJson('/api/users/${Uri.encodeComponent('${person['uid']}')}/block', const {},
              fallback: 'Le blocage n’a pas pu être fait. Réessaie.');
          onBlocked?.call();
        } catch (err) {
          appAlert('Erreur', errorMessage(err, 'Le blocage n’a pas pu être fait. Réessaie.'));
        }
      }),
    ],
  );
}

/// Feuille « Signaler » : motif, précision facultative, option « bloquer aussi ».
Future<void> showReportUserSheet(BuildContext context, {required Map<String, dynamic> person, VoidCallback? onBlocked}) {
  return showAppSheet<void>(
    context,
    showClose: false,
    builder: (_) => _ReportUserBody(person: person, onBlocked: onBlocked),
  );
}

class _ActionRow extends StatelessWidget {
  final IconData icon;
  final String text;
  final VoidCallback onTap;
  final bool danger;
  const _ActionRow({required this.icon, required this.text, required this.onTap, this.danger = false});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final color = danger ? c.dangerText : c.textPrimary;
    return Tappable(
      onTap: onTap,
      semanticLabel: text,
      child: Container(
        constraints: const BoxConstraints(minHeight: 52),
        decoration: BoxDecoration(border: Border(top: BorderSide(color: c.border))),
        child: Row(
          children: [
            Icon(icon, size: 20, color: danger ? c.danger : c.textSecondary),
            const SizedBox(width: 14),
            Expanded(child: Text(text, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: color))),
          ],
        ),
      ),
    );
  }
}

class _ReportUserBody extends StatefulWidget {
  final Map<String, dynamic> person;
  final VoidCallback? onBlocked;
  const _ReportUserBody({required this.person, this.onBlocked});

  @override
  State<_ReportUserBody> createState() => _ReportUserBodyState();
}

class _ReportUserBodyState extends State<_ReportUserBody> {
  final _comment = TextEditingController();
  String? _reason;
  bool _block = true;
  bool _busy = false;
  bool _sent = false;
  String? _error;

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_busy || _reason == null) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    const fallback = 'Le signalement n’a pas pu être envoyé.';
    try {
      await Api.postJson(
        '/api/users/${Uri.encodeComponent('${widget.person['uid']}')}/report',
        {'reason': _reason, 'comment': _comment.text.trim(), 'block': _block},
        fallback: fallback,
      );
      if (!mounted) return;
      setState(() => _sent = true);
      if (_block) widget.onBlocked?.call();
    } catch (err) {
      if (mounted) setState(() => _error = errorMessage(err, fallback));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final name = '${widget.person['displayName'] ?? 'Utilisateur'}';

    Widget primary(String text, VoidCallback? onPressed) => SizedBox(
          height: 52,
          child: TextButton(
            style: TextButton.styleFrom(
              backgroundColor: onPressed == null ? c.surfaceAlt : c.action,
              shape: const StadiumBorder(),
            ),
            onPressed: onPressed,
            child: _busy
                ? SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: c.onAction))
                : Text(text,
                    style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                        color: onPressed == null ? c.textSecondary : c.onAction)),
          ),
        );

    if (_sent) {
      return Semantics(
        liveRegion: true,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Icon(Ionicons.checkmarkCircle, size: 40, color: c.successText),
            const SizedBox(height: 10),
            Text('Merci, c’est noté',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: c.textPrimary)),
            const SizedBox(height: 10),
            Text(
              'L’équipe MedFlow examine chaque signalement sous 24 h.'
              '${_block ? ' $name est bloqué : vous ne vous verrez plus dans l’app.' : ''}',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 14, height: 20 / 14, color: c.textSecondary),
            ),
            const SizedBox(height: 16),
            primary('Fermer', () => Navigator.of(context).pop()),
          ],
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text('Signaler $name',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: c.textPrimary)),
        ),
        const SizedBox(height: 4),
        Text('Pourquoi signales-tu ce compte ?', style: TextStyle(fontSize: 14, color: c.textSecondary)),
        const SizedBox(height: 12),
        for (final (code, label, icon) in _reasons)
          Semantics(
            selected: _reason == code,
            inMutuallyExclusiveGroup: true,
            child: Tappable(
              onTap: () => setState(() => _reason = code),
              semanticLabel: label,
              child: Container(
                margin: const EdgeInsets.only(bottom: 8),
                constraints: const BoxConstraints(minHeight: 48),
                padding: const EdgeInsets.symmetric(horizontal: 14),
                decoration: BoxDecoration(
                  color: _reason == code ? c.tintPrimary : c.background,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: _reason == code ? c.primary : c.border),
                ),
                child: Row(
                  children: [
                    Icon(icon, size: 18, color: _reason == code ? c.primaryText : c.textSecondary),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(label,
                          style: TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w600,
                              color: _reason == code ? c.primaryText : c.textPrimary)),
                    ),
                    if (_reason == code) Icon(Ionicons.checkmarkCircle, size: 20, color: c.primary),
                  ],
                ),
              ),
            ),
          ),
        const SizedBox(height: 4),
        TextField(
          controller: _comment,
          minLines: 2,
          maxLines: 5,
          maxLength: 1000,
          style: TextStyle(fontSize: 15, color: c.textPrimary),
          decoration: InputDecoration(
            hintText: 'Précise si tu veux (facultatif)',
            hintStyle: TextStyle(color: c.textSecondary),
            counterText: '',
            contentPadding: const EdgeInsets.all(12),
            enabledBorder:
                OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: c.border)),
            focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: c.primaryDark)),
          ),
        ),
        const SizedBox(height: 4),
        MergeSemantics(
          child: Row(
            children: [
              Expanded(
                child: Text('Bloquer aussi $name',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: c.textPrimary)),
              ),
              Switch.adaptive(value: _block, onChanged: (v) => setState(() => _block = v)),
            ],
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 8),
          Semantics(
            liveRegion: true,
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: c.tintDanger, borderRadius: BorderRadius.circular(12)),
              child: Row(
                children: [
                  Icon(Ionicons.alertCircle, size: 18, color: c.dangerText),
                  const SizedBox(width: 8),
                  Expanded(
                    child:
                        Text(_error!, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: c.dangerText)),
                  ),
                ],
              ),
            ),
          ),
        ],
        const SizedBox(height: 12),
        primary('Envoyer le signalement', _reason == null || _busy ? null : _send),
        SizedBox(
          height: 48,
          child: TextButton(
            onPressed: _busy ? null : () => Navigator.of(context).pop(),
            child: Text('Annuler', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: c.textSecondary)),
          ),
        ),
      ],
    );
  }
}

/// Liste des comptes bloqués, avec « Débloquer » (Réglages).
Future<void> showBlockedUsersSheet(BuildContext context) {
  return showAppSheet<void>(context, title: 'Utilisateurs bloqués', builder: (_) => const _BlockedUsersBody());
}

class _BlockedUsersBody extends StatefulWidget {
  const _BlockedUsersBody();

  @override
  State<_BlockedUsersBody> createState() => _BlockedUsersBodyState();
}

class _BlockedUsersBodyState extends State<_BlockedUsersBody> {
  List<Map<String, dynamic>>? _blocked;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final data = await Api.getJson('/api/users/blocked');
      final list = data is Map && data['blocked'] is List ? data['blocked'] as List : const [];
      if (mounted) setState(() => _blocked = [for (final e in list) if (e is Map) e.cast<String, dynamic>()]);
    } catch (err) {
      if (mounted) setState(() => _error = errorMessage(err, 'Chargement impossible. Réessaie.'));
    }
  }

  Future<void> _unblock(Map<String, dynamic> person) async {
    try {
      await Api.deleteJson('/api/users/${Uri.encodeComponent('${person['uid']}')}/block',
          fallback: 'Le déblocage n’a pas pu être fait. Réessaie.');
      if (mounted) setState(() => _blocked = [...?_blocked]..remove(person));
    } catch (err) {
      appAlert('Erreur', errorMessage(err, 'Le déblocage n’a pas pu être fait. Réessaie.'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final blocked = _blocked;
    if (_error != null) {
      return Text(_error!, style: TextStyle(fontSize: 14, color: c.dangerText));
    }
    if (blocked == null) {
      return Center(child: CircularProgressIndicator(color: c.primary, semanticsLabel: 'Chargement'));
    }
    if (blocked.isEmpty) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 12),
        child: Text('Tu n’as bloqué personne.',
            textAlign: TextAlign.center, style: TextStyle(fontSize: 14, color: c.textSecondary)),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final person in blocked)
          Container(
            constraints: const BoxConstraints(minHeight: 56),
            decoration: BoxDecoration(border: Border(bottom: BorderSide(color: c.border))),
            child: Row(
              children: [
                AvatarBubble(
                    uri: person['avatarUrl'] as String?, displayName: '${person['displayName']}', size: 34),
                const SizedBox(width: 10),
                Expanded(
                  child: Text('${person['displayName']}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: c.textPrimary)),
                ),
                TextButton(
                  onPressed: () => _unblock(person),
                  child: Text('Débloquer',
                      style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: c.primaryText)),
                ),
              ],
            ),
          ),
      ],
    );
  }
}
