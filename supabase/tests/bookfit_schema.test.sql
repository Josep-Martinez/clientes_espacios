-- Run after the local migration and seed reset; all fixture writes are rolled back.
BEGIN;

SELECT plan(50);

SELECT ok(to_regnamespace('bookfit') IS NOT NULL, 'BookFit schema exists');
SELECT ok(to_regclass('bookfit.actors') IS NOT NULL, 'actors table exists');
SELECT ok(to_regclass('bookfit.resource_allocations') IS NOT NULL, 'resource allocations table exists');
SELECT ok(to_regclass('bookfit.professional_credentials') IS NOT NULL, 'structured professional credentials table exists');
SELECT ok(to_regclass('bookfit.professional_legal_compliance') IS NOT NULL, 'private professional compliance table exists');
SELECT ok(to_regclass('bookfit.professional_private_documents') IS NOT NULL, 'private evidence documents table exists');
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'bookfit.resource_allocations'::regclass
      AND conname = 'resource_allocations_no_overlap'
      AND contype = 'x'
  ),
  'resource allocation overlap exclusion constraint exists'
);
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'bookfit.booking_occurrences'::regclass
      AND confrelid = 'bookfit.orders'::regclass
      AND contype = 'f'
  ),
  'booking occurrences reference orders with a foreign key'
);
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'bookfit.resource_allocations'::regclass
      AND confrelid = 'bookfit.locations'::regclass
      AND contype = 'f'
  ),
  'resource allocations reference locations with a foreign key'
);

SELECT ok((SELECT count(*) FROM bookfit.actors) >= 10, 'seed includes all demo actors');
SELECT ok((SELECT count(*) FROM bookfit.services) >= 9, 'seed includes demo services');
SELECT ok((SELECT count(*) FROM bookfit.class_sessions) >= 8, 'seed includes conflict-test classes');
SELECT is(
  (SELECT acceptance_deadline FROM bookfit.professional_qualification_rules
    WHERE territory_code='ES-VC' AND qualification_code='monitor_transition'
    LIMIT 1),
  DATE '2028-01-26',
  'monitor transition rule has the five-year legal deadline'
);
SELECT ok(
  EXISTS (
    SELECT 1
    FROM bookfit.actor_roles
    WHERE actor_id = '10000000-0000-4000-8000-000000000005'
      AND role = 'professional'
  )
  AND EXISTS (
    SELECT 1
    FROM bookfit.actor_roles
    WHERE actor_id = '10000000-0000-4000-8000-000000000005'
      AND role = 'space_manager'
  ),
  'seed includes an actor with both professional and space manager roles'
);

SELECT ok(has_database_privilege('bookfit_runtime', 'postgres', 'CONNECT'), 'runtime can connect to the application database');
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_roles
    WHERE rolname = 'bookfit_runtime'
      AND NOT rolsuper
      AND NOT rolcreatedb
      AND NOT rolcreaterole
      AND NOT rolreplication
  ),
  'runtime role has no administrative database privileges'
);
SELECT ok(has_schema_privilege('bookfit_runtime', 'bookfit', 'USAGE'), 'runtime can use the BookFit schema');
SELECT ok(NOT has_schema_privilege('anon', 'bookfit', 'USAGE'), 'anonymous API role cannot use the BookFit schema');
SELECT ok(NOT has_schema_privilege('authenticated', 'bookfit', 'USAGE'), 'authenticated API role cannot use the BookFit schema');
SELECT ok(NOT has_table_privilege('anon', 'bookfit.actors', 'SELECT'), 'anonymous API role cannot read BookFit actors');
SELECT ok(NOT has_table_privilege('authenticated', 'bookfit.actors', 'SELECT'), 'authenticated API role cannot read BookFit actors');
SELECT ok(has_table_privilege('bookfit_runtime', 'bookfit.actors', 'SELECT'), 'runtime can read actors');
SELECT ok(NOT has_table_privilege('bookfit_runtime', 'bookfit.actors', 'UPDATE'), 'runtime cannot edit actor records');
SELECT ok(has_table_privilege('bookfit_runtime', 'bookfit.orders', 'INSERT'), 'runtime can create orders');
SELECT ok(has_table_privilege('bookfit_runtime', 'bookfit.orders', 'UPDATE'), 'runtime can update order state');
SELECT ok(NOT has_table_privilege('bookfit_runtime', 'bookfit.orders', 'DELETE'), 'runtime cannot delete orders');
SELECT ok(
  has_table_privilege('bookfit_runtime', 'bookfit.professional_preferences', 'UPDATE'),
  'runtime can save professional preferences'
);
SELECT ok(has_table_privilege('bookfit_runtime', 'bookfit.professional_credentials', 'INSERT'), 'runtime can save private credentials');
SELECT ok(
  has_table_privilege('bookfit_runtime', 'bookfit.professional_legal_compliance', 'INSERT')
  AND has_table_privilege('bookfit_runtime', 'bookfit.professional_legal_compliance', 'UPDATE'),
  'runtime can save private legal compliance records'
);
SELECT ok(has_table_privilege('bookfit_runtime', 'bookfit.professional_private_documents', 'DELETE'), 'runtime can replace private evidence documents');
SELECT ok(NOT has_table_privilege('anon', 'bookfit.professional_private_documents', 'SELECT'), 'anonymous role cannot read private credential documents');
SELECT ok(NOT has_table_privilege('authenticated', 'bookfit.professional_private_documents', 'SELECT'), 'authenticated role cannot read private credential documents');
SELECT ok(
  bookfit.is_service_eligible('40000000-0000-4000-8000-000000000001'),
  'demo personal training is eligible with its sample review'
);

UPDATE bookfit.professional_credentials
SET status='pending', reviewed_at=NULL, reviewed_by=NULL
WHERE professional_id='30000000-0000-4000-8000-000000000001'
  AND credential_kind='enabling';

SELECT ok(
  NOT bookfit.is_service_eligible('40000000-0000-4000-8000-000000000001'),
  'a pending habilitating credential blocks the service'
);

UPDATE bookfit.professional_credentials
SET status='verified', reviewed_at=now(), reviewed_by='10000000-0000-4000-8000-000000000011'
WHERE professional_id='30000000-0000-4000-8000-000000000001'
  AND credential_kind='enabling';

UPDATE bookfit.professional_legal_compliance
SET declaration_status='pending',declaration_reviewed_at=NULL,declaration_reviewed_by=NULL
WHERE professional_id='30000000-0000-4000-8000-000000000001'
  AND territory_code='ES-VC' AND profession_code='physical_preparer';
SELECT ok(
  NOT bookfit.is_service_eligible('40000000-0000-4000-8000-000000000001'),
  'a pending responsible declaration blocks the service'
);
UPDATE bookfit.professional_legal_compliance
SET declaration_status='verified',declaration_reviewed_at=now(),
    declaration_reviewed_by='10000000-0000-4000-8000-000000000011'
WHERE professional_id='30000000-0000-4000-8000-000000000001'
  AND territory_code='ES-VC' AND profession_code='physical_preparer';

UPDATE bookfit.professional_legal_compliance
SET census_reference=NULL
WHERE professional_id='30000000-0000-4000-8000-000000000001'
  AND territory_code='ES-VC' AND profession_code='physical_preparer';
SELECT ok(
  NOT bookfit.is_service_eligible('40000000-0000-4000-8000-000000000001'),
  'missing census reference blocks the service even when the declaration was reviewed'
);
UPDATE bookfit.professional_legal_compliance
SET census_reference='DEMO-CENSO-001'
WHERE professional_id='30000000-0000-4000-8000-000000000001'
  AND territory_code='ES-VC' AND profession_code='physical_preparer';

UPDATE bookfit.professional_legal_compliance
SET insurance_valid_until=current_date - 1
WHERE professional_id='30000000-0000-4000-8000-000000000001'
  AND territory_code='ES-VC' AND profession_code='physical_preparer';
SELECT ok(
  NOT bookfit.is_service_eligible('40000000-0000-4000-8000-000000000001'),
  'expired professional insurance blocks the service'
);
UPDATE bookfit.professional_legal_compliance
SET insurance_coverage_kind='employer',insurance_valid_until=current_date + 365
WHERE professional_id='30000000-0000-4000-8000-000000000001'
  AND territory_code='ES-VC' AND profession_code='physical_preparer';
SELECT ok(
  bookfit.is_service_eligible('40000000-0000-4000-8000-000000000001'),
  'verified employer coverage is accepted for professional insurance'
);

UPDATE bookfit.services SET serves_minors=true
WHERE id='40000000-0000-4000-8000-000000000001';
SELECT ok(
  NOT bookfit.is_service_eligible('40000000-0000-4000-8000-000000000001'),
  'a service for minors is blocked until the conditional certificate check is reviewed'
);
UPDATE bookfit.professional_legal_compliance
SET works_with_minors=true,minor_certificate_status='verified',
    minor_certificate_checked_at=declaration_date,minor_reviewed_at=now(),
    minor_reviewed_by='10000000-0000-4000-8000-000000000011'
WHERE professional_id='30000000-0000-4000-8000-000000000001'
  AND territory_code='ES-VC' AND profession_code='physical_preparer';
SELECT ok(
  bookfit.is_service_eligible('40000000-0000-4000-8000-000000000001'),
  'the service is eligible after the applicable minors certificate is reviewed'
);
UPDATE bookfit.services SET serves_minors=false
WHERE id='40000000-0000-4000-8000-000000000001';
UPDATE bookfit.professional_legal_compliance
SET works_with_minors=false,minor_certificate_status='not_applicable',
    minor_certificate_checked_at=NULL,minor_reviewed_at=NULL,minor_reviewed_by=NULL
WHERE professional_id='30000000-0000-4000-8000-000000000001'
  AND territory_code='ES-VC' AND profession_code='physical_preparer';

DELETE FROM bookfit.professional_credentials
WHERE professional_id='30000000-0000-4000-8000-000000000001'
  AND credential_kind='enabling';
INSERT INTO bookfit.professional_credentials (
  professional_id, credential_kind, qualification_scope_code, territory_code,
  qualification_code, title, issuer, status, is_public, reviewed_at, reviewed_by
) VALUES (
  '30000000-0000-4000-8000-000000000001', 'complementary', NULL, 'ES-VC',
  NULL, 'Curso privado de entrenamiento personal', 'Centro privado', 'verified', true,
  now(), '10000000-0000-4000-8000-000000000011'
);

SELECT ok(
  NOT bookfit.is_service_eligible('40000000-0000-4000-8000-000000000001'),
  'a verified complementary course cannot replace a missing enabling credential'
);
SELECT ok(
  NOT bookfit.is_service_eligible('40000000-0000-4000-8000-000000000008'),
  'an unmapped service is blocked until its profession and qualification rules are configured'
);
SELECT throws_ok(
  $$INSERT INTO bookfit.professional_credentials (
      professional_id,credential_kind,territory_code,qualification_scope_code,
      qualification_code,title,issuer,transition_activity_start_date
    ) VALUES (
      '30000000-0000-4000-8000-000000000001','enabling','ES-VC',
      'basic_conditioning','monitor_transition','Régimen transitorio',
      'Centro de formación',DATE '2023-01-27'
    )$$,
  '23514', NULL,
  'transition credentials require evidence of practice by the law effective date'
);

UPDATE bookfit.professional_credentials
SET status='pending',reviewed_at=NULL,reviewed_by=NULL
WHERE professional_id='30000000-0000-4000-8000-000000000002'
  AND qualification_scope_code='basic_conditioning';
UPDATE bookfit.professional_legal_compliance
SET insurance_valid_until=DATE '2028-12-31'
WHERE professional_id='30000000-0000-4000-8000-000000000002'
  AND territory_code='ES-VC' AND profession_code='sports_monitor';
INSERT INTO bookfit.professional_credentials (
  professional_id,credential_kind,territory_code,qualification_scope_code,
  qualification_code,title,issuer,transition_activity_start_date,valid_until,
  status,is_public,reviewed_at,reviewed_by
) VALUES (
  '30000000-0000-4000-8000-000000000002','enabling','ES-VC','basic_conditioning',
  'monitor_transition','Régimen transitorio','Centro de formación',DATE '2023-01-26',
  DATE '2028-01-26','verified',true,now(),'10000000-0000-4000-8000-000000000011'
);
SELECT ok(
  bookfit.is_service_eligible('40000000-0000-4000-8000-000000000003',DATE '2028-01-26'),
  'transition eligibility includes its legal deadline date'
);
UPDATE bookfit.professional_credentials
SET valid_until=DATE '2028-01-27'
WHERE professional_id='30000000-0000-4000-8000-000000000002'
  AND qualification_code='monitor_transition';
SELECT ok(
  NOT bookfit.is_service_eligible('40000000-0000-4000-8000-000000000003',DATE '2028-01-26'),
  'a transition credential cannot extend eligibility past the legal deadline even while it remains unexpired'
);
UPDATE bookfit.professional_credentials
SET valid_until=DATE '2028-01-26'
WHERE professional_id='30000000-0000-4000-8000-000000000002'
  AND qualification_code='monitor_transition';
SELECT ok(
  NOT bookfit.is_service_eligible('40000000-0000-4000-8000-000000000003',DATE '2028-01-27'),
  'transition eligibility is unavailable once the verified credential expires'
);

SELECT throws_ok(
  $$INSERT INTO bookfit.actor_roles (actor_id, role)
    VALUES ('10000000-0000-4000-8000-000000000001', 'owner')$$,
  '23514', NULL,
  'actor role check rejects unsupported roles'
);
SELECT throws_ok(
  $$INSERT INTO bookfit.actor_roles (actor_id, role)
    VALUES ('91000000-0000-4000-8000-000000000099', 'client')$$,
  '23503', NULL,
  'actor role foreign key rejects missing actors'
);

INSERT INTO bookfit.orders (
  id, client_actor_id, professional_id, service_id, mode, seats, status
) VALUES (
  '91000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000001',
  'online', 1, 'pending'
);

SELECT throws_ok(
  $$INSERT INTO bookfit.seat_allocations (
      order_id, class_session_id, client_actor_id, seats, status
    ) VALUES (
      '91000000-0000-4000-8000-000000000001',
      '60000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000001',
      0,
      'held'
    )$$,
  '23514', NULL,
  'seat allocation check rejects zero seats'
);

INSERT INTO bookfit.resource_allocations (
  resource_kind, resource_id, location_id, service_date, starts_at, ends_at, order_id, status
) VALUES (
  'professional',
  '30000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000008',
  current_date + 30,
  ((current_date + 30) + time '10:00') AT TIME ZONE 'Europe/Madrid',
  ((current_date + 30) + time '11:00') AT TIME ZONE 'Europe/Madrid',
  '91000000-0000-4000-8000-000000000001',
  'confirmed'
);
SELECT throws_ok(
  $$INSERT INTO bookfit.resource_allocations (
      resource_kind, resource_id, location_id, service_date, starts_at, ends_at, order_id, status
    ) VALUES (
      'professional',
      '30000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000008',
      current_date + 30,
      ((current_date + 30) + time '10:00') AT TIME ZONE 'Europe/Madrid',
      ((current_date + 30) + time '11:00') AT TIME ZONE 'Europe/Madrid',
      '91000000-0000-4000-8000-000000000001',
      'confirmed'
    )$$,
  '23P01', NULL,
  'active allocation cannot overlap an existing professional allocation'
);
SELECT lives_ok(
  $$INSERT INTO bookfit.resource_allocations (
      resource_kind, resource_id, location_id, service_date, starts_at, ends_at, order_id, status
    ) VALUES (
      'professional',
      '30000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000008',
      current_date + 30,
      ((current_date + 30) + time '10:30') AT TIME ZONE 'Europe/Madrid',
      ((current_date + 30) + time '10:45') AT TIME ZONE 'Europe/Madrid',
      '91000000-0000-4000-8000-000000000001',
      'released'
    )$$,
  'released allocations do not block a resource time range'
);

SELECT * FROM finish();
ROLLBACK;
