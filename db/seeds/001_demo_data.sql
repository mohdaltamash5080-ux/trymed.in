-- DEMONSTRATION DATA ONLY. All pharmacies, prices, stock and licences below are fictional.
-- None of these are real or verified businesses. Do not load into production.

INSERT INTO medicine_categories (slug, name, sort_order) VALUES
 ('fever-pain-relief','Fever and Pain Relief',1),
 ('cold-cough','Cold and Cough',2),
 ('diabetes-care','Diabetes Care',3),
 ('heart-care','Heart Care',4),
 ('vitamins-supplements','Vitamins and Supplements',5),
 ('personal-care','Personal Care',6),
 ('skin-care','Skin Care',7),
 ('hair-care','Hair Care',8),
 ('baby-care','Baby Care',9),
 ('womens-health','Women''s Health',10),
 ('mens-health','Men''s Health',11),
 ('first-aid','First Aid',12),
 ('digestive-care','Digestive Care',13),
 ('healthcare-devices','Healthcare Devices',14),
 ('dental-care','Dental Care',15),
 ('prescription-medicines','Prescription Medicines',16)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO service_areas (pincode, locality) VALUES
 ('110025','Jamia Nagar / Okhla'),('110020','Okhla'),('110024','New Friends Colony'),
 ('110044','Jasola'),('110062','Shaheen Bagh')
ON CONFLICT (pincode) DO NOTHING;

-- Catalogue (generic-named demo products; manufacturer is a fictional label)
INSERT INTO medicines (category_id, name, brand, generic_name, manufacturer, composition, strength, pack_size, requires_prescription, storage, is_demo)
SELECT c.id, v.name, v.brand, v.generic, 'Demo Labs (fictional)', v.comp, v.strength, v.pack, v.rx, 'Store below 25°C, away from moisture', true
FROM (VALUES
 ('fever-pain-relief','Paracetamol Tablets','DemoCare','Paracetamol','Paracetamol','500 mg','Strip of 15 tablets',false),
 ('fever-pain-relief','Ibuprofen Tablets','DemoCare','Ibuprofen','Ibuprofen','200 mg','Strip of 10 tablets',false),
 ('cold-cough','Cough Syrup (Dry)','DemoCare','Dextromethorphan','Dextromethorphan','10 mg/5 ml','100 ml bottle',false),
 ('cold-cough','Cetirizine Tablets','DemoCare','Cetirizine','Cetirizine hydrochloride','10 mg','Strip of 10 tablets',false),
 ('vitamins-supplements','Vitamin C Chewable','DemoWell','Ascorbic acid','Ascorbic acid','500 mg','Strip of 15 tablets',false),
 ('vitamins-supplements','Vitamin D3 Sachet','DemoWell','Cholecalciferol','Cholecalciferol','60000 IU','Pack of 4 sachets',false),
 ('digestive-care','ORS Powder','DemoWell','Oral rehydration salts','ORS (WHO formula)','21.8 g','Sachet',false),
 ('digestive-care','Antacid Liquid','DemoCare','Aluminium/Magnesium hydroxide','Aluminium hydroxide, Magnesium hydroxide','-','170 ml bottle',false),
 ('first-aid','Antiseptic Solution','DemoCare','Povidone iodine','Povidone iodine','5% w/v','100 ml bottle',false),
 ('first-aid','Adhesive Bandages','DemoCare',NULL,NULL,'-','Pack of 20',false),
 ('healthcare-devices','Digital Thermometer','DemoCare',NULL,NULL,'-','1 unit',false),
 ('healthcare-devices','Blood Pressure Monitor','DemoCare',NULL,NULL,'-','1 unit',false),
 ('personal-care','Hand Sanitiser','DemoCare',NULL,'Isopropyl alcohol','-','200 ml',false),
 ('skin-care','Moisturising Lotion','DemoCare',NULL,NULL,'-','200 ml',false),
 ('baby-care','Baby Diaper Rash Cream','DemoCare',NULL,'Zinc oxide','-','50 g tube',false),
 ('dental-care','Fluoride Toothpaste','DemoCare',NULL,'Sodium fluoride','-','100 g',false),
 ('diabetes-care','Metformin Tablets','DemoRx','Metformin','Metformin hydrochloride','500 mg','Strip of 10 tablets',true),
 ('heart-care','Amlodipine Tablets','DemoRx','Amlodipine','Amlodipine besylate','5 mg','Strip of 10 tablets',true)
) AS v(cat, name, brand, generic, comp, strength, pack, rx)
JOIN medicine_categories c ON c.slug = v.cat;

-- Fictional pharmacies around South-East Delhi. location = ST_MakePoint(lon, lat)
INSERT INTO pharmacies (name, address_line, locality, pincode, location, delivery_radius_m, opens_at, closes_at, verification_status, is_demo, avg_prep_minutes) VALUES
 ('Demo Pharmacy - Jamia Nagar','Fictional address, Jamia Nagar','Jamia Nagar','110025',ST_SetSRID(ST_MakePoint(77.2900,28.5600),4326)::geography,3000,'08:00','23:00','approved',true,7),
 ('Demo Pharmacy - Okhla','Fictional address, Okhla Phase 1','Okhla','110020',ST_SetSRID(ST_MakePoint(77.2750,28.5560),4326)::geography,3500,'09:00','22:00','approved',true,8),
 ('Demo Pharmacy - Batla House','Fictional address, Batla House','Batla House','110025',ST_SetSRID(ST_MakePoint(77.2930,28.5610),4326)::geography,2500,'08:30','23:30','approved',true,6),
 ('Demo Pharmacy - Zakir Nagar','Fictional address, Zakir Nagar','Zakir Nagar','110025',ST_SetSRID(ST_MakePoint(77.2820,28.5650),4326)::geography,3000,'09:00','21:30','approved',true,9),
 ('Demo Pharmacy - Shaheen Bagh','Fictional address, Shaheen Bagh','Shaheen Bagh','110025',ST_SetSRID(ST_MakePoint(77.3000,28.5510),4326)::geography,3000,'09:00','22:00','approved',true,8),
 ('Demo Pharmacy - Jasola','Fictional address, Jasola','Jasola','110044',ST_SetSRID(ST_MakePoint(77.2850,28.5440),4326)::geography,4000,'08:00','22:30','approved',true,8),
 ('Demo Pharmacy - New Friends Colony','Fictional address, New Friends Colony','New Friends Colony','110025',ST_SetSRID(ST_MakePoint(77.2700,28.5670),4326)::geography,3000,'09:00','22:00','approved',true,7),
 ('Demo Pharmacy - Pending Application','Fictional address, Okhla','Okhla','110020',ST_SetSRID(ST_MakePoint(77.2780,28.5580),4326)::geography,3000,'09:00','21:00','under_verification',true,10);

INSERT INTO pharmacy_licences (pharmacy_id, licence_number, valid_until)
SELECT id, 'DEMO-' || substr(id::text,1,8), CURRENT_DATE + 365 FROM pharmacies WHERE is_demo;

-- Inventory: every approved demo pharmacy stocks most items (prices in paise, fictional)
INSERT INTO pharmacy_inventory (pharmacy_id, medicine_id, mrp_paise, selling_price_paise, quantity)
SELECT p.id, m.id, base.mrp, (base.mrp * (100 - base.disc) / 100), 20 + (abs(hashtext(p.id::text || m.id::text)) % 60)
FROM pharmacies p
JOIN medicines m ON m.is_demo
JOIN LATERAL (SELECT
    CASE m.name
      WHEN 'Paracetamol Tablets' THEN 3000 WHEN 'Ibuprofen Tablets' THEN 4200 WHEN 'Cough Syrup (Dry)' THEN 9500
      WHEN 'Cetirizine Tablets' THEN 3500 WHEN 'Vitamin C Chewable' THEN 6500 WHEN 'Vitamin D3 Sachet' THEN 12000
      WHEN 'ORS Powder' THEN 2100 WHEN 'Antacid Liquid' THEN 11000 WHEN 'Antiseptic Solution' THEN 8000
      WHEN 'Adhesive Bandages' THEN 5000 WHEN 'Digital Thermometer' THEN 20000 WHEN 'Blood Pressure Monitor' THEN 180000
      WHEN 'Hand Sanitiser' THEN 9000 WHEN 'Moisturising Lotion' THEN 25000 WHEN 'Baby Diaper Rash Cream' THEN 14000
      WHEN 'Fluoride Toothpaste' THEN 9500 WHEN 'Metformin Tablets' THEN 3800 ELSE 5200 END AS mrp,
    5 + (abs(hashtext(m.id::text)) % 10) AS disc) base ON true
WHERE p.is_demo AND p.verification_status = 'approved';

-- Catalogue price: the admin-set MRP is the price in every pharmacy
UPDATE medicines m SET mrp_paise = (SELECT max(mrp_paise) FROM pharmacy_inventory i WHERE i.medicine_id = m.id) WHERE m.is_demo AND m.mrp_paise IS NULL;
UPDATE pharmacy_inventory i SET mrp_paise = m.mrp_paise, selling_price_paise = m.mrp_paise FROM medicines m WHERE m.id = i.medicine_id AND m.is_demo AND m.mrp_paise IS NOT NULL;
