# ProdTrack : étude et plan d'intégration dans CRT Intelligence

Source : rapport de projet de fin d'études « ProdTrack : système intelligent de traçabilité et de suivi de production textile », EPI Digital School, réalisé au CETTEX / CRT Monastir (février à mai). PDF scanné de 75 pages, lu par OCR le 21/12/2026 ; les chiffres ci-dessous sont à reconfirmer sur l'original.

## 1. Ce que fait ProdTrack
- **Traçabilité des lots (« articles »)** : chaque lot a un QR code. Le technicien scanne le lot, puis le QR de chaque machine au démarrage et à l'arrêt. La durée par machine est enregistrée. États : En stock → En traitement (première machine démarrée) → Livré (toutes les machines terminées).
- **Espace client** : l'entreprise cliente suit l'avancement, l'étape, la machine et l'historique de son lot ; messagerie avec l'administrateur.
- **Machines et maintenance** : fiche machine, rappels de maintenance par e-mail (veille J-1, jour J, puis relance quotidienne tant que ce n'est pas réalisé).
- **Supervision IoT eau et énergie** : ESP32-S3 avec débitmètre à effet Hall (eau), PZEM-004T (tension, courant, puissance, énergie), capteur de gaz MQ-4. Envoi en MQTT vers un Raspberry Pi 5 (passerelle et serveur local). Configuration Wi-Fi par point d'accès « ProdTrack ».
- **Prédiction IA** des consommations journalières d'eau et d'énergie (démarche CRISP-DM). Régression linéaire, Random Forest et Gradient Boosting comparés. Gradient Boosting retenu, R² ≈ 0,99 pour l'eau comme pour l'énergie. Modèles en .pkl (joblib), servis par un service Python (FastAPI ou Flask).
- **Espace secrétaire** : services réalisés (FES, formation, assistance technique, diagnostic, plans d'action), comptabilité par service, heures-homme par jour et par employé, fiches entreprises partenaires avec statistiques d'activité.
- **Acteurs** : administrateur, technicien, client, secrétaire.
- **Pile technique** : Spring Boot (MVC, JWT), MongoDB, Ionic React (web et mobile), Python (FastAPI/Flask), Firebase et WebSocket pour le temps réel, Raspberry Pi, MQTT.

## 2. Recoupement avec CRT Intelligence
| ProdTrack | Déjà dans CRT Intelligence | À créer |
|---|---|---|
| Comptes, rôles, JWT | Supabase Auth, rôles, RLS | rôles `technicien` et `secretariat` (ou réutiliser `crm`) |
| Entreprises partenaires | `companies`, `company_members` | statistiques d'activité par entreprise |
| Services du CRT | `services`, `service_requests`, `crm_interactions` | prestations réalisées, heures-homme, comptabilité |
| Espace client | rôle `industriel` limité à son entreprise par la RLS | suivi de ses lots |
| Notifications | table `notifications`, SMTP Brevo | rappels de maintenance programmés |
| Temps réel | Supabase Realtime (gratuit) | remplace Firebase et WebSocket |
| Lots, machines, scans | — | tables `lots`, `machines`, `lot_steps` |
| Mesures IoT | — | ingestion et agrégation, tableaux eau et énergie |
| Prédiction IA | — | tâche planifiée gratuite (GitHub Actions), table des prévisions |

Environ 40 % du périmètre (comptes, entreprises, services, notifications, espace client) existe déjà ; le reste s'ajoute comme un module.

## 3. Recommandation : intégrer, pas recopier
Remettre en service ProdTrack tel quel demanderait d'héberger en continu Spring Boot, MongoDB, le service Python et Firebase. On ajouterait une deuxième base, un deuxième système de comptes et des coûts d'hébergement : c'est incompatible avec le budget 0 TND et la RLS commune. On garde donc les idées, le matériel et le modèle IA, et on réécrit le logiciel dans la plateforme.

Architecture cible :
1. **Atelier (inchangé)** : ESP32-S3 et capteurs → MQTT (Mosquitto) → Raspberry Pi. Le Pi garde un tampon local et ne perd rien en cas de coupure Internet.
2. **Pi → cloud** : un petit script envoie toutes les minutes un agrégat par machine (eau en litres, énergie en kWh, puissance moyenne et maximale, alerte gaz) à une Edge Function `iot-ingest`. Authentification par clé propre à chaque appareil, stockée hachée et révocable.
3. **Base** : tables `machines`, `devices`, `machine_readings` (1 ligne par minute et par machine, environ 0,5 Mo par machine et par mois), `daily_consumption` (vue agrégée), `consumption_forecasts`.
4. **Application web** (React actuelle) : module « Production et laboratoire » avec les lots, les machines, la maintenance, l'eau et l'énergie, et les prestations. Le scan QR se fait dans le navigateur du téléphone (PWA, caméra), sans application Ionic séparée.
5. **IA** : réentraînement hebdomadaire et prévision quotidienne avec un workflow GitHub Actions planifié (Python, scikit-learn, gratuit), qui écrit dans `consumption_forecasts`. Pas de serveur Python permanent.
6. **Maintenance** : pg_cron quotidien et e-mail Brevo (J-1, J, relances), sans doublon.
7. **QR codes** : jeton opaque aléatoire, jamais l'identifiant interne ; un QR peut être révoqué.

## 4. Points à vérifier dans le travail d'origine
- R² ≈ 0,99 : à revalider sur un découpage chronologique (entraînement sur le passé, test sur les semaines suivantes) et sans variable cumulée (total en litres ou en kWh) parmi les entrées, ce qui gonfle souvent le score. La durée et la volumétrie du jeu de données sont à confirmer.
- Les chiffres de l'introduction (60 % des entreprises sans système numérique, 25 à 30 % de pertes de productivité) n'ont pas de source lisible dans l'OCR : ne pas les reprendre publiquement sans source.
- La comptabilité des services touche à des données financières : il faut des droits restreints et un journal d'audit (déjà en place pour les tables sensibles).

## 5. Plan proposé (budget 0)
- **P1** : lots, machines, étapes, scan QR (PWA), espace client en lecture.
- **P2** : maintenance et rappels e-mail.
- **P3** : ingestion IoT depuis le Raspberry Pi, tableaux eau et énergie en temps réel, alertes de dépassement et de gaz.
- **P4** : prestations, heures-homme et statistiques par entreprise (extension du CRM du lot B). ✅ Livré le 22/12/2026 (v0.9.0, migration 0007, /admin/prestations).
- **P5** : prédiction IA (reprise du modèle et du jeu de données de ProdTrack, revalidation).

## 6. Prérequis à obtenir
- Code source de ProdTrack (dépôt Git ou archive) : schémas MongoDB, firmware ESP32, script du Raspberry Pi, notebook IA.
- Jeu de données de mesures (CSV ou export MongoDB) et modèles .pkl.
- Inventaire du matériel encore en place au CRT : machines équipées, ESP32, Raspberry Pi, réseau Wi-Fi de l'atelier.
- Accord du CRT pour l'accès des entreprises clientes au suivi de leurs lots.
