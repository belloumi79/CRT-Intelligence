# Assistant documentaire (RAG)

- **Indexation** : fonction `embed` (cron `crt-embed-15min`), modèle multilingue `@cf/baai/bge-m3` (Cloudflare Workers AI, gratuit), 1024 dimensions, table `document_embeddings` (index HNSW cosinus). Texte indexé : titre (FR puis original), résumé FR ou original, mots-clés. Recalcul quand l'empreinte du texte change. 478 documents indexés le 25/12/2026.
- **Recherche** : `match_documents` (security invoker). La RLS des documents s'applique : le public et les industriels ne trouvent que les documents publiés, l'équipe CRT tous les documents non rejetés.
- **Réponse** : fonction `ask` (connexion requise, 30 questions par 24 h et par utilisateur). Gemma 4 (Workers AI) rédige à partir des 6 extraits les plus proches (similarité ≥ 0,35), avec citations [n]. Les citations vers des numéros inexistants sont retirées ; sans citation valide, aucune réponse n'est affichée, seulement les sources.
- **Mode dégradé** : si l'IA est indisponible ou le quota épuisé, les passages pertinents restent affichés (recherche déterministe).
- **Journal** : `assistant_queries` (question, sources, réponse ou non), lisible par l'utilisateur et les administrateurs.
- **Interface** : `/assistant` (FR/EN/AR), citations cliquables vers les sources, mention « réponse générée automatiquement, à vérifier ».
