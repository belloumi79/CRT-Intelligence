# Notifications par e-mail (Brevo)

## Principe
- **Consentement explicite** : rien n'est envoyé tant que l'utilisateur n'a pas coché l'accord dans Mon compte (`notification_preferences.email_enabled`, horodaté dans `consented_at`).
- **Alertes immédiates** : toutes les 10 minutes (cron `crt-notify-10min`), les notifications non lues d'un utilisateur sont regroupées dans un seul e-mail.
- **Résumé quotidien** : à 06:00 UTC, soit 07:00 à Tunis (cron `crt-notify-digest`). Il contient les documents de veille publiés sur le portail dans les domaines suivis, les textes réglementaires **validés par un expert** (jamais une analyse non vérifiée) et le nombre de notifications non lues. Aucun e-mail n'est envoyé si le résumé est vide.
- **Sans doublon** : les notifications sont réservées atomiquement (`claim_notifications_for_email`, colonne `notifications.emailed_at`). Chaque envoi a une clé unique dans `email_outbox` (`digest:<user>:<date Tunis>`). En cas d'échec, la notification est remise en file.
- **Quota** : plafond de 280 e-mails par 24 h (plan gratuit Brevo : 300 par jour).
- **Désinscription** : chaque e-mail porte un lien `/desinscription?t=<jeton>` (fonction `unsubscribe_email`, sans connexion).
- **Sécurité** : contenu échappé, liens limités aux pages internes ou au https, destinataires lus par une fonction réservée au `service_role`, journal lisible par les administrateurs seulement.

## Configuration
- Secret de fonction `BREVO_API_KEY` (clé API v3 Brevo, différente du mot de passe SMTP utilisé par Supabase Auth).
- Facultatif : `MAIL_FROM` (par défaut, l'expéditeur déjà validé dans Brevo pour Supabase Auth) et `MAIL_FROM_NAME`.
- Sans clé, la fonction répond `BREVO_API_KEY manquant` et n'envoie rien.

## Fichiers
- Migration `supabase/migrations/20261225000009_email_notifications.sql`.
- Fonction `supabase/functions/notify/` (`index.ts`, `lib.ts`, tests `lib.test.ts`).
- Interface : `components/NotificationSettings.tsx` (Mon compte), `pages/Unsubscribe.tsx`.
- Tests RLS : `tests/rls/test_rls_email.py` (17).

## Dépannage
- `?mode=check` : vérifie la clé et liste les expéditeurs, sans envoi.
- Erreur « unrecognised IP address » : Brevo bloque les IP non autorisées. Les fonctions Supabase sortent par des IP variables : désactiver le blocage dans Brevo (Sécurité > IP autorisées) ou y ajouter les plages de sortie.
- `?mode=test` : e-mail de test envoyé uniquement à l'adresse expéditrice.
- Blocage d'IP Brevo : désactivé pour les clés API le 25/12/2026 (les IP de sortie Supabase changent à chaque appel) ; laissé désactivé pour les clés SMTP (e-mails Supabase Auth).
- Premier envoi réel réussi le 25/12/2026 (plan gratuit, expéditeur salsa3abou@gmail.com actif).
