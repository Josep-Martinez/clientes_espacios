-- Structured professional credentials, jurisdiction-aware requirements,
-- private evidence and server-side eligibility checks.

ALTER TABLE bookfit.actor_roles
  DROP CONSTRAINT actor_roles_role_check;
ALTER TABLE bookfit.actor_roles
  ADD CONSTRAINT actor_roles_role_check
  CHECK (role IN ('client', 'professional', 'space_manager', 'credential_reviewer'));

ALTER TABLE bookfit.professionals
  ADD COLUMN years_experience integer CHECK (years_experience BETWEEN 0 AND 80),
  ADD COLUMN languages text[] NOT NULL DEFAULT ARRAY['es']
    CHECK (cardinality(languages) BETWEEN 1 AND 8);

ALTER TABLE bookfit.services
  ADD COLUMN qualification_scope_code text,
  ADD COLUMN qualification_required boolean NOT NULL DEFAULT true,
  ADD COLUMN territory_code text NOT NULL DEFAULT 'ES-VC'
    CHECK (territory_code ~ '^[A-Z]{2}(-[A-Z0-9]{2,8})?$'),
  ADD COLUMN serves_minors boolean NOT NULL DEFAULT false;

UPDATE bookfit.services
   SET qualification_scope_code = CASE slug
         WHEN 'entrenamiento-uno-a-uno' THEN 'physical_preparation'
         WHEN 'entrenamiento-gimnasio' THEN 'physical_preparation'
         WHEN 'pilates-grupo' THEN 'basic_conditioning'
         WHEN 'yoga-flujo' THEN 'formative_activity'
         WHEN 'movilidad-individual' THEN 'physical_preparation'
         WHEN 'fisioterapia' THEN 'physiotherapy'
         WHEN 'podologia' THEN 'podiatry'
         WHEN 'nutricion-online' THEN 'dietetic_care'
         ELSE NULL
       END,
       qualification_required = true
 WHERE slug IN (
   'entrenamiento-uno-a-uno','entrenamiento-gimnasio','pilates-grupo',
   'yoga-flujo','movilidad-individual','fisioterapia','podologia',
   'nutricion-online','masaje-deportivo'
 );

CREATE TABLE bookfit.professional_qualification_rules (
  territory_code text NOT NULL CHECK (territory_code ~ '^[A-Z]{2}(-[A-Z0-9]{2,8})?$'),
  profession_code text NOT NULL CHECK (length(profession_code) BETWEEN 2 AND 80),
  profession_name text NOT NULL CHECK (length(profession_name) BETWEEN 2 AND 140),
  qualification_scope_code text NOT NULL CHECK (length(qualification_scope_code) BETWEEN 2 AND 100),
  qualification_code text NOT NULL CHECK (length(qualification_code) BETWEEN 2 AND 100),
  qualification_name text NOT NULL CHECK (length(qualification_name) BETWEEN 2 AND 220),
  legal_reference text NOT NULL CHECK (length(legal_reference) BETWEEN 2 AND 240),
  legal_source_url text NOT NULL CHECK (legal_source_url ~ '^https://'),
  acceptance_deadline date,
  requires_responsible_declaration boolean NOT NULL DEFAULT false,
  requires_professional_insurance boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (territory_code, qualification_scope_code, qualification_code)
);
CREATE INDEX professional_qualification_rules_scope_idx
  ON bookfit.professional_qualification_rules(territory_code, qualification_scope_code)
  WHERE is_active;

CREATE TABLE bookfit.professional_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES bookfit.professionals(id) ON DELETE CASCADE,
  credential_kind text NOT NULL CHECK (credential_kind IN ('enabling', 'complementary')),
  territory_code text NOT NULL CHECK (territory_code ~ '^[A-Z]{2}(-[A-Z0-9]{2,8})?$'),
  qualification_scope_code text,
  qualification_code text,
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 300),
  issuer text NOT NULL CHECK (length(issuer) BETWEEN 2 AND 180),
  issued_on date,
  transition_activity_start_date date,
  valid_until date,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'verified', 'rejected', 'expired')),
  is_public boolean NOT NULL DEFAULT true,
  review_note text CHECK (review_note IS NULL OR length(review_note) <= 500),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES bookfit.actors(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_until IS NULL OR issued_on IS NULL OR valid_until >= issued_on),
  CHECK (
    (qualification_code = 'monitor_transition'
      AND transition_activity_start_date IS NOT NULL
      AND transition_activity_start_date <= DATE '2023-01-26')
    OR (qualification_code IS DISTINCT FROM 'monitor_transition'
      AND transition_activity_start_date IS NULL)
  ),
  CHECK (
    (credential_kind = 'enabling' AND qualification_scope_code IS NOT NULL AND qualification_code IS NOT NULL)
    OR (credential_kind = 'complementary' AND qualification_scope_code IS NULL AND qualification_code IS NULL)
  ),
  CHECK (credential_kind <> 'enabling' OR is_public),
  CHECK (
    (status = 'pending' AND reviewed_at IS NULL AND reviewed_by IS NULL)
    OR (status <> 'pending' AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL)
  ),
  FOREIGN KEY (territory_code, qualification_scope_code, qualification_code)
    REFERENCES bookfit.professional_qualification_rules(territory_code, qualification_scope_code, qualification_code)
    MATCH SIMPLE
);
CREATE INDEX professional_credentials_owner_idx
  ON bookfit.professional_credentials(professional_id, created_at DESC);
CREATE INDEX professional_credentials_review_idx
  ON bookfit.professional_credentials(status, updated_at DESC);

CREATE TABLE bookfit.professional_legal_compliance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES bookfit.professionals(id) ON DELETE CASCADE,
  territory_code text NOT NULL CHECK (territory_code ~ '^[A-Z]{2}(-[A-Z0-9]{2,8})?$'),
  profession_code text NOT NULL CHECK (length(profession_code) BETWEEN 2 AND 80),
  declaration_status text NOT NULL DEFAULT 'missing'
    CHECK (declaration_status IN ('missing', 'pending', 'verified', 'rejected')),
  declaration_date date,
  census_reference text CHECK (
    census_reference IS NULL OR length(btrim(census_reference)) BETWEEN 1 AND 120
  ),
  declaration_review_note text CHECK (declaration_review_note IS NULL OR length(declaration_review_note) <= 500),
  declaration_reviewed_at timestamptz,
  declaration_reviewed_by uuid REFERENCES bookfit.actors(id),
  insurance_status text NOT NULL DEFAULT 'missing'
    CHECK (insurance_status IN ('missing', 'pending', 'verified', 'rejected')),
  insurance_coverage_kind text CHECK (insurance_coverage_kind IN (
    'individual', 'employer', 'professional_association', 'public_administration', 'equivalent'
  )),
  insurance_valid_until date,
  insurance_review_note text CHECK (insurance_review_note IS NULL OR length(insurance_review_note) <= 500),
  insurance_reviewed_at timestamptz,
  insurance_reviewed_by uuid REFERENCES bookfit.actors(id),
  works_with_minors boolean NOT NULL DEFAULT false,
  minor_certificate_status text NOT NULL DEFAULT 'not_applicable'
    CHECK (minor_certificate_status IN ('not_applicable', 'pending', 'verified', 'rejected', 'expired')),
  minor_certificate_checked_at date,
  minor_review_note text CHECK (minor_review_note IS NULL OR length(minor_review_note) <= 500),
  minor_reviewed_at timestamptz,
  minor_reviewed_by uuid REFERENCES bookfit.actors(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (professional_id, territory_code, profession_code),
  CHECK (insurance_status IN ('missing', 'pending') OR insurance_coverage_kind IS NOT NULL),
  CHECK (NOT works_with_minors OR minor_certificate_status <> 'not_applicable'),
  CHECK (works_with_minors OR minor_certificate_status = 'not_applicable'),
  CHECK (
    (declaration_status IN ('missing', 'pending') AND declaration_reviewed_at IS NULL AND declaration_reviewed_by IS NULL)
    OR (declaration_status IN ('verified', 'rejected') AND declaration_reviewed_at IS NOT NULL AND declaration_reviewed_by IS NOT NULL)
  ),
  CHECK (
    (insurance_status IN ('missing', 'pending') AND insurance_reviewed_at IS NULL AND insurance_reviewed_by IS NULL)
    OR (insurance_status IN ('verified', 'rejected') AND insurance_reviewed_at IS NOT NULL AND insurance_reviewed_by IS NOT NULL)
  ),
  CHECK (
    (minor_certificate_status IN ('not_applicable', 'pending') AND minor_reviewed_at IS NULL AND minor_reviewed_by IS NULL)
    OR (minor_certificate_status IN ('verified', 'rejected', 'expired') AND minor_reviewed_at IS NOT NULL AND minor_reviewed_by IS NOT NULL)
  )
);
CREATE INDEX professional_legal_compliance_owner_idx
  ON bookfit.professional_legal_compliance(professional_id, territory_code, profession_code);
CREATE INDEX professional_legal_compliance_review_idx
  ON bookfit.professional_legal_compliance(declaration_status, insurance_status, minor_certificate_status);

CREATE TABLE bookfit.professional_private_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES bookfit.professionals(id) ON DELETE CASCADE,
  credential_id uuid REFERENCES bookfit.professional_credentials(id) ON DELETE CASCADE,
  compliance_id uuid REFERENCES bookfit.professional_legal_compliance(id) ON DELETE CASCADE,
  document_kind text NOT NULL CHECK (document_kind IN ('qualification', 'supplementary', 'declaration', 'insurance')),
  original_filename text NOT NULL CHECK (length(original_filename) BETWEEN 1 AND 180),
  content_type text NOT NULL CHECK (content_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  content bytea NOT NULL CHECK (octet_length(content) BETWEEN 8 AND 5242880),
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(credential_id, compliance_id) = 1)
);
CREATE INDEX professional_private_documents_credential_idx
  ON bookfit.professional_private_documents(credential_id, created_at DESC)
  WHERE credential_id IS NOT NULL;
CREATE INDEX professional_private_documents_compliance_idx
  ON bookfit.professional_private_documents(compliance_id, created_at DESC)
  WHERE compliance_id IS NOT NULL;

-- Preserve the previous free-text field as a private, unverified complementary
-- entry. It cannot satisfy service eligibility and is not shown publicly.
INSERT INTO bookfit.professional_credentials (
  professional_id, credential_kind, territory_code, title, issuer, status, is_public
)
SELECT professional_id, 'complementary', 'ES-VC', btrim(qualifications),
       'Importado del perfil anterior', 'pending', false
  FROM bookfit.professional_preferences
 WHERE length(btrim(qualifications)) BETWEEN 2 AND 300;

ALTER TABLE bookfit.professional_preferences DROP COLUMN qualifications;

INSERT INTO bookfit.professional_qualification_rules (
  territory_code, profession_code, profession_name, qualification_scope_code,
  qualification_code, qualification_name, legal_reference, legal_source_url,
  requires_responsible_declaration, requires_professional_insurance
) VALUES
  ('ES-VC','physical_preparer','Preparador/a físico/a','physical_preparation','cafyd_degree','Grado en Ciencias de la Actividad Física y del Deporte','Ley 2/2022, art. 15','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','physical_preparer','Preparador/a físico/a','physical_preparation','cafyd_licenciatura','Licenciatura equivalente en Ciencias de la Actividad Física y del Deporte','Ley 2/2022, art. 15','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','physical_preparer','Preparador/a físico/a','physical_preparation','cafyd_homologated','Titulación homologada o reconocida para ejercer como preparador/a físico/a','Ley 2/2022, arts. 12 y 21','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','basic_conditioning','tafad','Técnico/a Superior en Animación de Actividades Físicas y Deportivas','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','basic_conditioning','tseas','Técnico/a Superior en Enseñanza y Animación Sociodeportiva','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','basic_conditioning','ts_acondicionamiento_fisico','Técnico/a Superior en Acondicionamiento Físico','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','basic_conditioning','cafyd_degree','Grado en Ciencias de la Actividad Física y del Deporte','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','basic_conditioning','cafyd_licenciatura','Licenciatura equivalente en Ciencias de la Actividad Física y del Deporte','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','basic_conditioning','sports_homologated','Titulación homologada o reconocida para ejercer como monitor/a en acondicionamiento físico básico','Ley 2/2022, arts. 12 y 21','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','basic_conditioning','monitor_transition','Régimen transitorio para quien ya ejercía como monitor/a al entrar en vigor la ley (revisión interna; límite legal 26/01/2028)','Ley 2/2022, disposición transitoria primera','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_group_music','tafad','Técnico/a Superior en Animación de Actividades Físicas y Deportivas','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_group_music','tseas','Técnico/a Superior en Enseñanza y Animación Sociodeportiva','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_group_music','ts_acondicionamiento_fisico','Técnico/a Superior en Acondicionamiento Físico','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_group_music','cafyd_degree','Grado en Ciencias de la Actividad Física y del Deporte','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_group_music','cafyd_licenciatura','Licenciatura equivalente en Ciencias de la Actividad Física y del Deporte','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_group_music','afda0110','Certificado profesional AFDA0110: Acondicionamiento físico en grupo con soporte musical','Ley 2/2022, art. 13.6 y anexo','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_group_music','monitor_transition','Régimen transitorio para quien ya ejercía como monitor/a al entrar en vigor la ley (revisión interna; límite legal 26/01/2028)','Ley 2/2022, disposición transitoria primera','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_aquatic','tafad','Técnico/a Superior en Animación de Actividades Físicas y Deportivas','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_aquatic','tseas','Técnico/a Superior en Enseñanza y Animación Sociodeportiva','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_aquatic','ts_acondicionamiento_fisico','Técnico/a Superior en Acondicionamiento Físico','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_aquatic','cafyd_degree','Grado en Ciencias de la Actividad Física y del Deporte','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_aquatic','cafyd_licenciatura','Licenciatura equivalente en Ciencias de la Actividad Física y del Deporte','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_aquatic','afda0111','Certificado profesional AFDA0111: Fitness acuático e hidrocinesia','Ley 2/2022, art. 13.6 y anexo','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_aquatic','monitor_transition','Régimen transitorio para quien ya ejercía como monitor/a al entrar en vigor la ley (revisión interna; límite legal 26/01/2028)','Ley 2/2022, disposición transitoria primera','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_gym_floor','tafad','Técnico/a Superior en Animación de Actividades Físicas y Deportivas','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_gym_floor','tseas','Técnico/a Superior en Enseñanza y Animación Sociodeportiva','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_gym_floor','ts_acondicionamiento_fisico','Técnico/a Superior en Acondicionamiento Físico','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_gym_floor','cafyd_degree','Grado en Ciencias de la Actividad Física y del Deporte','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_gym_floor','cafyd_licenciatura','Licenciatura equivalente en Ciencias de la Actividad Física y del Deporte','Ley 2/2022, art. 13.1','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_gym_floor','afda0210','Certificado profesional AFDA0210: Acondicionamiento físico en sala de entrenamiento polivalente','Ley 2/2022, art. 13.6 y anexo','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','fitness_gym_floor','monitor_transition','Régimen transitorio para quien ya ejercía como monitor/a al entrar en vigor la ley (revisión interna; límite legal 26/01/2028)','Ley 2/2022, disposición transitoria primera','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','formative_activity','tafad','Técnico/a Superior en Animación de Actividades Físicas y Deportivas','Ley 2/2022, art. 13.3','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','formative_activity','tseas','Técnico/a Superior en Enseñanza y Animación Sociodeportiva','Ley 2/2022, art. 13.3','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','formative_activity','cafyd_degree','Grado en Ciencias de la Actividad Física y del Deporte','Ley 2/2022, art. 13.3','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','formative_activity','cafyd_licenciatura','Licenciatura equivalente en Ciencias de la Actividad Física y del Deporte','Ley 2/2022, art. 13.3','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','formative_activity','afda0311','Certificado profesional AFDA0311: Instrucción de yoga','Ley 2/2022, art. 13.6 y anexo','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','formative_activity','sports_homologated','Titulación deportiva oficial correspondiente a la modalidad y reconocida para la actividad formativa','Ley 2/2022, arts. 12 y 13.3','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','sports_monitor','Monitor/a deportivo/a','formative_activity','monitor_transition','Régimen transitorio para quien ya ejercía como monitor/a al entrar en vigor la ley (revisión interna; límite legal 26/01/2028)','Ley 2/2022, disposición transitoria primera','https://www.boe.es/buscar/act.php?id=BOE-A-2022-13726',true,true),
  ('ES-VC','physiotherapist','Fisioterapeuta','physiotherapy','physiotherapy_degree','Grado en Fisioterapia o titulación oficial equivalente/homologada','Ley 44/2003, arts. 2 y 7; Orden CIN/2135/2008','https://www.boe.es/eli/es/l/2003/11/21/44',false,false),
  ('ES-VC','podiatrist','Podólogo/a','podiatry','podiatry_degree','Grado en Podología o titulación oficial equivalente/homologada','Ley 44/2003, arts. 2 y 7','https://www.boe.es/eli/es/l/2003/11/21/44',false,false),
  ('ES-VC','dietitian_nutritionist','Dietista-nutricionista','dietetic_care','dietitian_nutritionist_degree','Grado en Nutrición Humana y Dietética o titulación oficial equivalente/homologada','Ley 44/2003, arts. 2 y 7; Orden CIN/730/2009','https://www.boe.es/eli/es/l/2003/11/21/44',false,false)
ON CONFLICT (territory_code, qualification_scope_code, qualification_code) DO UPDATE
  SET profession_code=EXCLUDED.profession_code,
      profession_name=EXCLUDED.profession_name,
      qualification_name=EXCLUDED.qualification_name,
      legal_reference=EXCLUDED.legal_reference,
      legal_source_url=EXCLUDED.legal_source_url,
      requires_responsible_declaration=EXCLUDED.requires_responsible_declaration,
      requires_professional_insurance=EXCLUDED.requires_professional_insurance,
      is_active=true;

UPDATE bookfit.professional_qualification_rules
   SET acceptance_deadline=DATE '2028-01-26'
 WHERE territory_code='ES-VC' AND qualification_code='monitor_transition';

CREATE OR REPLACE FUNCTION bookfit.is_service_eligible(
  p_service_id uuid,
  p_as_of date DEFAULT current_date
) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, bookfit
AS $$
  SELECT COALESCE((
    SELECT CASE
      WHEN NOT s.qualification_required THEN true
      WHEN s.qualification_scope_code IS NULL THEN false
      ELSE EXISTS (
        SELECT 1
        FROM bookfit.professional_qualification_rules r
        JOIN bookfit.professional_credentials c
          ON c.professional_id = s.professional_id
         AND c.credential_kind = 'enabling'
         AND c.territory_code = r.territory_code
         AND c.qualification_scope_code = r.qualification_scope_code
         AND c.qualification_code = r.qualification_code
         AND c.status = 'verified'
         AND c.is_public
         AND (c.valid_until IS NULL OR c.valid_until >= p_as_of)
         AND (c.qualification_code <> 'monitor_transition' OR (
           c.transition_activity_start_date IS NOT NULL
           AND c.transition_activity_start_date <= DATE '2023-01-26'
         ))
         AND (r.acceptance_deadline IS NULL OR (
           c.valid_until IS NOT NULL
           AND c.valid_until <= r.acceptance_deadline
         ))
        LEFT JOIN bookfit.professional_legal_compliance lc
          ON lc.professional_id = s.professional_id
         AND lc.territory_code = r.territory_code
         AND lc.profession_code = r.profession_code
        WHERE r.is_active
          AND r.territory_code = s.territory_code
          AND r.qualification_scope_code = s.qualification_scope_code
          AND (NOT r.requires_responsible_declaration OR (
            lc.declaration_status = 'verified'
            AND lc.declaration_date IS NOT NULL
            AND lc.census_reference IS NOT NULL
          ))
          AND (NOT r.requires_professional_insurance OR (
            lc.insurance_status = 'verified'
            AND lc.insurance_coverage_kind IS NOT NULL
            AND (
              lc.insurance_coverage_kind <> 'individual'
              OR lc.insurance_valid_until >= p_as_of
            )
            AND (lc.insurance_valid_until IS NULL OR lc.insurance_valid_until >= p_as_of)
          ))
          AND (NOT (s.serves_minors OR COALESCE(lc.works_with_minors, false)) OR (
            lc.works_with_minors
            AND lc.minor_certificate_status = 'verified'
            AND lc.minor_certificate_checked_at IS NOT NULL
            AND (
              NOT r.requires_responsible_declaration
              OR (
                lc.declaration_date IS NOT NULL
                AND lc.minor_certificate_checked_at <= lc.declaration_date
                AND EXTRACT(YEAR FROM lc.minor_certificate_checked_at) = EXTRACT(YEAR FROM lc.declaration_date)
              )
            )
          ))
      )
    END
    FROM bookfit.services s
    WHERE s.id = p_service_id
  ), false);
$$;

GRANT SELECT ON bookfit.professional_qualification_rules TO bookfit_runtime;
GRANT SELECT, INSERT, UPDATE ON
  bookfit.professional_credentials,
  bookfit.professional_legal_compliance
TO bookfit_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  bookfit.professional_private_documents
TO bookfit_runtime;
GRANT EXECUTE ON FUNCTION bookfit.is_service_eligible(uuid, date) TO bookfit_runtime;
