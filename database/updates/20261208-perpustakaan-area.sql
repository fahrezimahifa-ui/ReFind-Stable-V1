-- Usability test (8 Dec 2026): 5 of 12 finders looked for the library, so Perpustakaan becomes its own campus area,
-- listed right after Gedung B (the building it sits in). Reference data only, no schema change, safe to run twice.
-- database/seed-reference.sql holds the same rows for fresh provisioning; tools/area-perpustakaan.php applies and reverts this.

INSERT INTO campus_locations (location_code,location_name,location_kind,display_order,is_active,building_id)
SELECT 'perpustakaan','Perpustakaan','AREA',3,1,building_id FROM campus_locations
WHERE location_code='gedung-b' AND NOT EXISTS (SELECT 1 FROM campus_locations WHERE location_code='perpustakaan');

UPDATE campus_locations SET display_order=CASE location_code WHEN 'gedung-c' THEN 4 WHEN 'gedung-d' THEN 5 WHEN 'parkiran' THEN 6 WHEN 'lapangan' THEN 7 END
WHERE location_code IN ('gedung-c','gedung-d','parkiran','lapangan');
