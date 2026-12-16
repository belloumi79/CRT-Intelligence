-- =====================================================================
-- CRT Intelligence — Migration 0003 : moteur de veille (Phase 3)
-- Mots-clés de classification par domaine, extensions de planification.
-- Non destructive.
-- =====================================================================

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- Mots-clés (minuscules, sans accents) utilisés par la classification automatique.
alter table public.categories add column if not exists keywords text[] not null default '{}';

update public.categories c set keywords = k.kw from (values
 ('filature',             array['spinning','yarn','ring spinning','rotor spinning','filature','filament yarn']),
 ('tissage',              array['weaving','woven','loom','warp','weft','tissage','tisse','metier a tisser']),
 ('tricotage',            array['knitting','knitted','knit ','circular knitting','warp knitting','tricot','maille']),
 ('confection',           array['garment','apparel','sewing','clothing manufacturing','pattern making','confection','habillement','couture']),
 ('teinture',             array['dyeing','dye ','dyes','dyestuff','colorant','reactive dye','waterless dyeing','teinture','colorant']),
 ('impression-textile',   array['textile printing','digital printing','inkjet printing','screen printing','impression textile','sublimation']),
 ('ennoblissement',       array['finishing','coating','functional finish','flame retardant','water repellent','ennoblissement','apprets']),
 ('fibres-naturelles',    array['cotton','wool','linen','flax','hemp','silk','jute','natural fiber','natural fibre','coton','laine','lin ','chanvre','soie']),
 ('fibres-synthetiques',  array['polyester','polyamide','nylon','acrylic','elastane','spandex','polypropylene','synthetic fiber','synthetic fibre','fibre synthetique']),
 ('textiles-techniques',  array['technical textile','nonwoven','non-woven','geotextile','medical textile','composite','protective clothing','textile technique','non tisse']),
 ('textile-intelligent',  array['smart textile','e-textile','wearable','conductive','sensor','electronic textile','textile intelligent']),
 ('recyclage-textile',    array['recycling','recycled','textile waste','depolymerization','depolymerisation','fiber-to-fiber','upcycling','recyclage','dechets textiles']),
 ('economie-circulaire',  array['circular economy','circularity','life cycle assessment','lca','eco-design','ecodesign','economie circulaire','analyse du cycle de vie']),
 ('industrie-4-0',        array['industry 4.0','digital twin','iot','internet of things','automation','industrie 4.0','jumeau numerique']),
 ('ia-industrielle',      array['machine learning','deep learning','artificial intelligence','neural network','computer vision','defect detection','intelligence artificielle']),
 ('equipements-machines', array['machinery','textile machine','equipment','robot','sewing machine','loom design','equipement']),
 ('qualite-essais',       array['quality control','testing','test method','abrasion','tensile strength','colour fastness','color fastness','pilling','iso 105','controle qualite','essai']),
 ('environnement',        array['wastewater','effluent','microplastic','carbon footprint','environmental impact','water consumption','emissions','eaux usees','empreinte carbone','microplastique']),
 ('reglementation',       array['regulation','directive','reach','ecodesign regulation','extended producer responsibility','epr','due diligence','digital product passport','reglementation','norme']),
 ('marches-internationaux', array['export','market','trade','supply chain','sourcing','nearshoring','tariff','marche','chaine d''approvisionnement'])
) as k(slug, kw) where c.slug = k.slug and c.keywords = '{}';
