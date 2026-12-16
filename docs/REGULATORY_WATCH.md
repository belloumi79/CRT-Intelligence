# Veille réglementaire et institutionnelle

Cahier des charges reçu le 16/12/2026 (journal du projet). Ce document décrit l'audit réel des sources, l'architecture retenue et l'état de chaque connecteur.

## 1. Audit des cinq sources (16/12/2026, requêtes réelles)

| Source | Rubriques utiles constatées | Méthode de récupération | Formats | PDF | RSS / API | Difficultés | Mise à jour constatée | Fiabilité envisagée |
|---|---|---|---|---|---|---|---|---|
| IORT (JORT) | Dernier journal paru (sommaire complet), téléchargement du journal PDF, PDF par texte, recherche journal (5 dernières éditions), versions française et arabe | Navigation WebDev : formulaire POST (`WD_BUTTON_CLICK_`), contexte de session dans l'URL, pas de cookie | HTML (UTF-8 + Windows-1252 mélangés), PDF signé numériquement avec couche texte | Oui : édition complète (~1,1 Mo en français, ~1,5 Mo en arabe) et page de chaque texte | Non ; pas de robots.txt (404) | Site WebDev 2008 sans URL stable, encodage mixte, PDF par texte = page entière (peut contenir d'autres textes) ; ouvrir une seconde session pendant la première peut l'invalider | ~2 éditions par semaine (n° 119 le 15/12/2026, 118 le 11/12, 117 le 08/12) | **Bonne** (testée de bout en bout) |
| APII | Actualités (`allnews.asp`), Bulletin de conjoncture, Courrier de l'industrie, notes et monographies sectorielles, études, appels à projets, incitations | Pages ASP statiques ; détection par nouveaux liens `download/…pdf` ; `robots.txt` autorise tout | HTML Windows-1252/UTF-8, PDF | Oui (nombreux) | Non (sitemap annoncé mais 404) | Pas de dates dans les listes : date = première détection + `Last-Modified` du PDF ; contenus anciens nombreux | Irrégulière (Courrier de l'industrie n° 143 en octobre 2024, appels d'offres 2026) | Moyenne |
| FTTH | Catégories WordPress : Actualités, Opportunités, Formations, Salons et évènements, Subventions, Waste2Fashion, Études & Dossiers (vide), FTTH dans les médias | **API REST WordPress** (`/wp-json/wp/v2/posts`, `/media?mime_type=application/pdf`) + flux RSS `/feed/` | JSON, HTML, PDF | Oui (médiathèque) | **RSS et API** | Aucune majeure | Dernier article le 24/11/2026 (modifié le 09/12/2026) | **Très bonne** |
| Tunisia Textile | Actualités, Infothèque, Agenda, Appels d'offres, annuaires | Pages HTML (liens `/view/…/<id>`) ; `robots.txt` interdit seulement `/search/` | HTML | Non constaté dans les listes | Non | Site **peu actif** : dernière actualité le 05/12/2024, infothèque le 16/12/2024 ; agenda et appels d'offres vides | Inactif depuis décembre 2024 | Moyenne (faible intérêt actuel) |
| MFCPOLE | Actualités (catégorie unique), projets (GreenTex, Matrix…), communiqués PDF | **API REST WordPress** + RSS `/feed/` ; `robots.txt` autorise (sauf uploads WPForms) | JSON, HTML, PDF | Oui (communiqués, annexes) | **RSS et API** | Aucune majeure | Dernier article le 11/12/2026 | **Très bonne** |

## 2. Architecture retenue

- **Edge Function `regwatch`** (Deno, Supabase) appelée toutes les heures par pg_cron (`crt-regwatch-hourly`, minute 23). Chaque source décide si elle est due selon ses créneaux (`reg_sources.checks_per_day` ou `config.hours_utc`) : exécution si le dernier créneau n'a pas encore réussi, nouvel essai au plus toutes les 50 minutes. Une panne n'est jamais interprétée comme « pas de nouvelle publication ».
- IORT : créneau quotidien 17 h UTC (18 h à Tunis), le JORT étant signé en fin d'après-midi (signature du n° 119 : 15/12/2026 17:56).
- **Stockage** : bucket privé `regulatory/` (`iort/<année>/…`, `iort/<année>/textes/…`), accès équipe CRT uniquement ; le public est renvoyé au site officiel (droits de reproduction de l'IORT).
- **Extraction PDF** : `unpdf` (pdf.js) dans la fonction, normalisation NFKC (formes de présentation arabes) et suppression des marques bidi.
- **OCR** : les PDF du JORT ont une couche texte ; une page sans texte est marquée `ocr_requis`. L'OCR (Tesseract fra+ara) ne peut pas tourner dans une Edge Function : il passera par GitHub Actions (Python) quand le secret nécessaire sera ajouté au dépôt (action utilisatrice).
- **Analyse IA** : Cloudflare Workers AI (Gemma 4, quota gratuit), facultative : la collecte et la classification fonctionnent sans elle. Seuls des textes officiels publics sont envoyés. L'IA sert de second filtre : l'alerte suit son niveau quand elle répond.
- Garde-fous IA : extrait officiel vérifié dans le texte source, échéances conservées seulement si leur date figure dans le texte, champs séparés (texte officiel / résumé IA / impact potentiel / points à valider), statut `a_valider` jusqu'à validation par un expert, la direction ou un admin.

## 3. Connecteur IORT (opérationnel)

1. Session WebDev → version française (`M32`) → « Dernier journal paru » (`A5`) : numéro, date, sommaire complet (rubrique ministérielle + intitulé de chaque texte). Contrôle : nombre de textes lus = nombre annoncé, sinon erreur « structure modifiée ».
2. Édition déjà connue (`jort:<année>:<numéro>`) → arrêt (pas de second téléchargement), sauf textes restant à traiter.
3. PDF de l'édition (`A7`) : contrôle d'intégrité (`%PDF-`), SHA-256, archivage sans modification.
4. Enregistrement des 77 textes (`reg_articles`) : type, numéro, date, rubrique, classification sur l'objet du texte (l'autorité signataire est ignorée : « ministère de l'industrie » ne rend pas un texte industriel).
5. Pour chaque texte potentiellement pertinent : PDF de sa page (`A6`), texte extrait, **page exacte** lue dans le pied de page, reclassement avec le corps, analyse IA si pertinence élevée ou moyenne, alerte unique par texte, notification immédiate des experts/veille/direction/admin si pertinence élevée.
6. Intitulés arabes récupérés ensuite dans une seconde session et alignés par rang.
7. Journal d'exécution (`reg_scraping_logs`) et état de la source (dernière réussite, dernière erreur, échecs consécutifs).

### Classification
Dictionnaire du cahier des charges (français et arabe, préfixes arabes collés tolérés) + domaines transversaux. Nominations, concours et promotions sont écartés. Niveaux : élevée (terme textile et score ≥ 0,6), moyenne (≥ 0,35), faible (≥ 0,15). Dans le corps, un domaine transversal ne compte qu'avec un terme textile (la page contient d'autres textes).


## 3 bis. Connecteurs institutionnels (phase 5, 16/12/2026)
Code : `supabase/functions/regwatch/` — `wordpress.ts` (FTTH, MFCPOLE), `apii.ts`, `tunisiatextile.ts`, chaîne commune `pubs.ts`.

| Source | Méthode | Nouveauté détectée par | Créneaux UTC | 1re collecte (réelle) |
|---|---|---|---|---|
| FTTH | API REST WordPress, `modified_after` (requête conditionnelle) | identifiant d'article + empreinte du contenu | 7, 12, 17 | 57 publications, 1 PDF repéré |
| MFCPOLE | idem | idem | 9, 16 | 17 publications, 2 PDF archivés |
| APII | 8 rubriques ASP (actualités, conjoncture, Courrier de l'industrie, notes et monographies sectorielles, études, publications, incitations) | encadré (empreinte du titre) ou nouveau lien PDF ; liens de menu communs ignorés | 8, 13, 18 | 47 publications, 44 PDF repérés |
| Tunisia Textile | listes HTML (actualités, infothèque, agenda, appels d'offres) | identifiant de la page | 10, 15 | 12 publications (les plus récentes datent de 12/2024) |

Règles communes :
- **Première collecte** = historique : enregistré et classé, sans alerte ; seuls les PDF des publications datées de moins de 120 jours sont téléchargés (APII n'affiche pas de dates : son historique n'est pas téléchargé).
- **Modification** d'une publication connue (empreinte titre + contenu) : mise à jour, ancienne version gardée dans `metadata.history` (10 dernières).
- **PDF** : contrôle d'intégrité (%PDF), taille ≤ 8 Mo, doublon par SHA-256, extraction limitée à 20 pages (8 au-delà de 3 Mo) pour la limite mémoire de l'Edge Function ; texte vide → `ocr_requis`.
- **Pertinence** : sources sectorielles (FTTH, MFCPOLE, Tunisia Textile) +0,25 ; « élevée » seulement si l'intitulé porte une opportunité (appel à candidatures, appel d'offres, date limite…) ou un sujet réglementaire/financier. Niveau d'alerte = le plus prudent entre mots-clés et IA.
- **Budget de temps** : 115 s par invocation ; une source non traitée faute de temps est reportée au passage suivant.
- **Pannes** : une page inaccessible est journalisée comme erreur ; aucune page lisible ou structure introuvable = échec (`reg_scraping_logs.status = echec`, compteur d'échecs), jamais « aucune nouveauté ».

Tests réels (16/12/2026) :
- Détection d'une nouvelle publication simulée en retirant une fiche connue : MFCPOLE GreenTex (PDF archivé, analyse IA, alerte « moyenne »), APII appel d'offres 06-2026 (PDF archivé, pertinence faible, pas d'alerte), Tunisia Textile n° 313 (page de détail lue).
- Second passage : 0 création sur les quatre sources (FTTH 5 s, MFCPOLE 4 s, APII 30 s, Tunisia Textile 7 s).
- Panne simulée (URL FTTH erronée) : échec journalisé (HTTP 404), compteur à 1, puis remis à 0 au passage réussi suivant.
- Incident corrigé : APII a d'abord dépassé la mémoire de l'Edge Function (PDF de 5 Mo et plus) ; 4 PDF (~20 Mo) de cette tentative restent dans le bucket, à traiter avec la politique de rétention.

## 3 ter. Interface (v0.8.0, 16/12/2026)
Écran `/admin/reglementaire` (`apps/web/src/pages/admin/RegWatch.tsx`, outils purs `src/lib/regwatch.ts`), visible par toute l'équipe CRT (permission `regwatch.read`), en français, anglais et arabe.
- **Tableau de bord** : publications sur 7 jours, textes pertinents et alertes sur 30 jours, analyses à valider, sources en erreur ; dernières alertes ; état des sources.
- **Dernières publications** : filtres source, pertinence, domaine ou sous-secteur, recherche dans les intitulés.
- **Journal officiel** : éditions archivées, PDF de l'édition (lien signé de 10 min, bucket privé), sommaire complet groupé par ministère, intitulés FR et AR, page exacte.
- **Impact par domaine** : textes de pertinence élevée ou moyenne sur 90 jours, par domaine et sous-secteur, avec la liste des textes.
- **Analyses à valider** : quatre blocs séparés (texte officiel / résumé IA / analyse d'impact, hypothèse / points à valider). Valider, valider avec corrections ou rejeter ; note obligatoire pour corriger ou rejeter ; réservé à admin, expert, direction (déclencheur en base).
- **Administration des sources** : activation, heures de passage (saisies en heure de Tunis, stockées en UTC), état, dernière erreur, lancement manuel ou relance, journal des collectes. Modification réservée aux admins (RLS) ; lancement manuel pour admin et veille.
- La fonction `regwatch` accepte désormais, en plus du secret du cron, le jeton d'un utilisateur connecté ayant le rôle admin ou veille (une source à la fois), avec en-têtes CORS.
- Vérifié le 16/12/2026 : requêtes de l'interface exécutées sur la base réelle avec une session administrateur (RLS active, visiteur anonyme : 0 ligne), lien signé du PDF du JORT 119, lancement manuel de Tunisia Textile (11 s).

## 4. Résultats des tests réels (16/12/2026)

- JORT n° 119 du 15/12/2026 : détecté, PDF de l'édition archivé (1 142 205 octets, SHA-256 enregistré), 77 textes enregistrés avec leurs intitulés français **et** arabes, 5 textes potentiellement pertinents téléchargés, pages exactes 3018, 3029, 3056 retrouvées, 72 textes sans intérêt (nominations, concours…).
- Deuxième passage : « déjà connue », aucun téléchargement (dédoublonnage vérifié), 10 s.
- Cette édition ne contient **aucun texte textile** : aucune alerte. Lors d'un premier essai, l'IA a jugé « faible » et « aucune » les deux textes que les mots-clés plaçaient en « moyenne » (lignes électriques, formation d'inspecteurs), ce qui a conduit à faire suivre l'alerte au niveau de l'IA.
- Durée d'un traitement complet : ~2 min (limite Edge 150 s) → 8 textes maximum par passage, la suite au passage suivant.
- Tests unitaires sur pages réelles enregistrées (`regwatch/fixtures/`) : 20 tests ; RLS : 17/17 (`tests/rls/test_rls_regulatory.py`).

## 5. Limites et suite

- Rattrapage : si plusieurs éditions paraissent entre deux réussites, seule la dernière a un sommaire ; à faire : utiliser « Recherche journal » (5 dernières éditions avec PDF).
- OCR, connecteurs APII/FTTH/Tunisia Textile/MFCPOLE, interface, notifications par e-mail Brevo et résumé quotidien, comparaison avec les textes antérieurs : phases suivantes.
- Stockage : ~4 Mo par édition traitée, environ 0,5 Go par an pour un quota gratuit de 1 Go. Une politique de rétention (par exemple ne garder que les textes pertinents au-delà de 12 mois, l'original restant disponible sur le site de l'IORT) sera proposée et **soumise à validation** avant toute suppression.
