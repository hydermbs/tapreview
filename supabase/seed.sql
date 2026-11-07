-- Demo data matching data/seed.json. Phone numbers and place IDs are placeholders.
insert into merchants (id, name, category, branch_note, owner_display_name, whatsapp_e164, google_place_id, google_review_url, status, paused_at) values
  ('6f1c2b8e-0a4d-4c55-9a51-2f5e8d1b7c01', 'Al-Madina Sweets & Bakers', 'sweets', 'Main Bazaar, Dhoraji', 'Rahim M.', '923000000001', 'ChIJ_DEMO_PLACE_ID_ALMADINA', null, 'active', null),
  ('6f1c2b8e-0a4d-4c55-9a51-2f5e8d1b7c02', 'The Artisan Roast & Cafe', 'cafe', null, 'Sana K.', '923000000002', null, 'https://search.google.com/local/writereview?placeid=ChIJ_DEMO_PLACE_ID_ARTISAN', 'active', null),
  ('6f1c2b8e-0a4d-4c55-9a51-2f5e8d1b7c03', 'Royal Men''s Salon', 'salon', null, 'Imran A.', '923000000003', 'ChIJ_DEMO_PLACE_ID_ROYAL', null, 'paused', '2026-01-01T00:00:00Z');

insert into stands (id, status, location_note, merchant_id) values
  ('DHRJ-STAND-012', 'deployed', 'Register 01 • Counter', '6f1c2b8e-0a4d-4c55-9a51-2f5e8d1b7c01'),
  ('DHRJ-STAND-004', 'deployed', 'Front Counter', '6f1c2b8e-0a4d-4c55-9a51-2f5e8d1b7c02'),
  ('DHRJ-STAND-011', 'assigned', null, '6f1c2b8e-0a4d-4c55-9a51-2f5e8d1b7c03'),
  ('DHRJ-STAND-013', 'in_vault', null, null);
