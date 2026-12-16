-- Sources ouvertes initiales du moteur de veille (APIs publiques et gratuites).
-- Idempotent. Les conditions d'utilisation sont résumées dans terms_notes.
insert into public.sources (name, kind, api, url, query, language, reliability, check_interval_minutes, terms_notes) values
 ('Crossref — textile', 'api', 'crossref', 'https://api.crossref.org/works',
  'query.bibliographic=textile&filter=from-pub-date:2025-01-01,until-pub-date:{today}&sort=published&order=desc', 'en', 5, 1440,
  'API publique, métadonnées CC0. Pool « polite » : fournir un mailto dans les requêtes.'),
 ('OpenAlex — textile', 'api', 'openalex', 'https://api.openalex.org/works',
  'filter=title_and_abstract.search:textile,from_publication_date:2025-01-01,to_publication_date:{today}&sort=publication_date:desc', 'en', 5, 1440,
  'API gratuite, données CC0. Limite indicative 100 000 appels/jour ; fournir un mailto.'),
 ('DOAJ — textile', 'api', 'doaj', 'https://doaj.org/api/search/articles/textile', null, 'en', 4, 1440,
  'Articles en accès libre uniquement. Métadonnées CC0.'),
 ('Europe PMC — textile', 'api', 'europepmc', 'https://www.ebi.ac.uk/europepmc/webservices/rest/search',
  'query=(TITLE:textile OR ABSTRACT:textile) AND FIRST_PDATE:[2025-01-01 TO {today}]&format=json&sort=P_PDATE_D desc', 'en', 4, 1440,
  'API REST publique de l''EMBL-EBI, usage raisonnable.'),
 ('arXiv — textile', 'api', 'arxiv', 'http://export.arxiv.org/api/query',
  'search_query=all:textile&sortBy=submittedDate&sortOrder=descending', 'en', 3, 1440,
  'API publique ; respecter 1 requête toutes les 3 secondes. Prépublications non relues.')
on conflict (kind, url, query) do nothing;

-- Mise à jour des requêtes (borne {today} remplacée à l'exécution)
update public.sources set query = 'query.bibliographic=textile&filter=from-pub-date:2025-01-01,until-pub-date:{today}&sort=published&order=desc' where api = 'crossref' and name = 'Crossref — textile';
update public.sources set query = 'filter=title_and_abstract.search:textile,from_publication_date:2025-01-01,to_publication_date:{today}&sort=publication_date:desc' where api = 'openalex' and name = 'OpenAlex — textile';
update public.sources set query = 'query=(TITLE:textile OR ABSTRACT:textile) AND FIRST_PDATE:[2025-01-01 TO {today}]&format=json&sort=P_PDATE_D desc' where api = 'europepmc' and name = 'Europe PMC — textile';
