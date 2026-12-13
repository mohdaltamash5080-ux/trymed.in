-- The imported catalogue put every medicine in "Prescription Medicines", so the shopping categories were empty.
-- This sorts medicines into the shopping categories by their active ingredient. It changes only the category,
-- never the prescription flag, and records every move so it can be reversed:
--   UPDATE medicines m SET category_id = c.from_category_id FROM catalogue_category_moves c WHERE c.medicine_id = m.id;
CREATE TABLE IF NOT EXISTS catalogue_category_moves (
  medicine_id uuid PRIMARY KEY REFERENCES medicines(id) ON DELETE CASCADE,
  from_category_id integer,
  to_category_id integer NOT NULL,
  moved_at timestamptz NOT NULL DEFAULT now()
);

WITH rules(prio, slug, pattern) AS (VALUES
  (1, 'cold-cough',          '\y(cetirizine|levocetirizine|chlorpheniramine|phenylephrine|dextromethorphan|diphenhydramine|ambroxol|bromhexine|guaifenesin|terbutaline|ammonium chloride|pseudoephedrine|montelukast)\y'),
  (2, 'fever-pain-relief',   '\y(paracetamol|ibuprofen|diclofenac|aceclofenac|mefenamic acid|nimesulide|naproxen|etoricoxib)\y'),
  (3, 'diabetes-care',       '\y(metformin|glimepiride|gliclazide|sitagliptin|vildagliptin|teneligliptin|voglibose|pioglitazone|dapagliflozin|empagliflozin|insulin)\y'),
  (4, 'heart-care',          '\y(amlodipine|atenolol|telmisartan|losartan|olmesartan|metoprolol|atorvastatin|rosuvastatin|clopidogrel|ramipril|bisoprolol|nebivolol|aspirin)\y'),
  (5, 'vitamins-supplements','\y(cholecalciferol|folic acid|cyanocobalamin|methylcobalamin|ferrous|ascorbic acid|zinc|calcium carbonate|calcium citrate|multivitamin|vitamin)\y'),
  (6, 'digestive-care',      '\y(pantoprazole|omeprazole|rabeprazole|esomeprazole|domperidone|ondansetron|loperamide|lactulose|ranitidine|famotidine|sucralfate|simethicone|dicyclomine|racecadotril)\y'),
  (7, 'first-aid',           '\y(povidone iodine|silver sulfadiazine|framycetin)\y')
), pick AS (
  SELECT DISTINCT ON (m.id) m.id, m.category_id AS from_cat, c.id AS to_cat
    FROM medicines m
    JOIN rules r ON m.composition ~* r.pattern
    JOIN medicine_categories c ON c.slug = r.slug
   WHERE NOT m.is_demo AND m.category_id = (SELECT id FROM medicine_categories WHERE slug = 'prescription-medicines')
   ORDER BY m.id, r.prio
), logged AS (
  INSERT INTO catalogue_category_moves (medicine_id, from_category_id, to_category_id)
  SELECT id, from_cat, to_cat FROM pick ON CONFLICT (medicine_id) DO NOTHING RETURNING medicine_id, to_category_id
)
UPDATE medicines m SET category_id = l.to_category_id FROM logged l WHERE l.medicine_id = m.id;
