-- =====================================================================
-- Shipwreck Archive — PostgreSQL Schema & Seed Script (for pgAdmin)
-- Run this inside your newly created database (e.g. shipwreck_archive)
-- via pgAdmin Query Tool (F5).
-- =====================================================================

DROP TABLE IF EXISTS Expedition_Findings;
DROP TABLE IF EXISTS Condition_Surveys;
DROP TABLE IF EXISTS Artifact_Custody;
DROP TABLE IF EXISTS Artifacts;
DROP TABLE IF EXISTS Expedition_Divers;
DROP TABLE IF EXISTS Expeditions;
DROP TABLE IF EXISTS Permits;
DROP TABLE IF EXISTS Divers;
DROP TABLE IF EXISTS Vessels_History;
DROP TABLE IF EXISTS Wrecks;
DROP TABLE IF EXISTS Organizations;
DROP TABLE IF EXISTS Locations;

-- 1. LOCATIONS
CREATE TABLE Locations (
    location_id          INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sea_region           VARCHAR(100) NOT NULL,
    country_jurisdiction VARCHAR(100),
    latitude             DECIMAL(9,6),
    longitude            DECIMAL(9,6),
    depth_meters         DECIMAL(6,2),
    water_temp_avg_c     DECIMAL(4,1),
    visibility_rating    VARCHAR(20) CHECK (visibility_rating IN ('poor','moderate','good','excellent'))
);

-- 2. ORGANIZATIONS
CREATE TABLE Organizations (
    org_id           INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name             VARCHAR(150) NOT NULL,
    org_type         VARCHAR(50) CHECK (org_type IN ('museum','university','government','private','ngo')),
    country          VARCHAR(100),
    contact_email    VARCHAR(150),
    established_year INT
);

-- 3. WRECKS
CREATE TABLE Wrecks (
    wreck_id                INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name                    VARCHAR(150) NOT NULL,
    ship_type               VARCHAR(80),
    nationality             VARCHAR(80),
    sinking_date            DATE,
    cause_of_sinking        VARCHAR(150),
    discovery_date          DATE,
    location_id             INT,
    historical_significance TEXT,
    status                  VARCHAR(30) CHECK (status IN ('undiscovered','located','protected','partially_salvaged','fully_salvaged')),
    FOREIGN KEY (location_id) REFERENCES Locations(location_id)
);

-- 4. VESSELS_HISTORY
CREATE TABLE Vessels_History (
    vessel_id     INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    wreck_id      INT UNIQUE NOT NULL,
    builder       VARCHAR(150),
    launch_date   DATE,
    ship_class    VARCHAR(80),
    tonnage       DECIMAL(10,2),
    crew_capacity INT,
    flag_country  VARCHAR(80),
    purpose       VARCHAR(50) CHECK (purpose IN ('military','cargo','passenger','fishing','exploration')),
    FOREIGN KEY (wreck_id) REFERENCES Wrecks(wreck_id) ON DELETE CASCADE
);

-- 5. DIVERS
CREATE TABLE Divers (
    diver_id            INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name                VARCHAR(120) NOT NULL,
    certification_level VARCHAR(50),
    certifying_body     VARCHAR(100),
    org_id              INT,
    years_experience    INT,
    specialization      VARCHAR(80),
    FOREIGN KEY (org_id) REFERENCES Organizations(org_id)
);

-- 6. PERMITS
CREATE TABLE Permits (
    permit_id       INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    issuing_org_id  INT NOT NULL,
    wreck_id        INT NOT NULL,
    permit_type     VARCHAR(80),
    issue_date      DATE NOT NULL,
    expiry_date     DATE NOT NULL,
    restrictions    TEXT,
    approval_status VARCHAR(20) CHECK (approval_status IN ('pending','approved','rejected','expired')),
    FOREIGN KEY (issuing_org_id) REFERENCES Organizations(org_id),
    FOREIGN KEY (wreck_id) REFERENCES Wrecks(wreck_id),
    CHECK (expiry_date > issue_date)
);

-- 7. EXPEDITIONS
CREATE TABLE Expeditions (
    expedition_id      INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    wreck_id           INT NOT NULL,
    permit_id          INT,
    lead_diver_id      INT,
    start_date         DATE NOT NULL,
    end_date           DATE,
    objective          VARCHAR(200),
    budget             DECIMAL(12,2),
    weather_conditions VARCHAR(100),
    status             VARCHAR(20) CHECK (status IN ('planned','ongoing','completed','aborted')),
    FOREIGN KEY (wreck_id) REFERENCES Wrecks(wreck_id),
    FOREIGN KEY (permit_id) REFERENCES Permits(permit_id),
    FOREIGN KEY (lead_diver_id) REFERENCES Divers(diver_id),
    CHECK (end_date IS NULL OR end_date >= start_date)
);

-- 8. EXPEDITION_DIVERS (associative entity)
CREATE TABLE Expedition_Divers (
    expedition_id INT NOT NULL,
    diver_id      INT NOT NULL,
    role          VARCHAR(50) CHECK (role IN ('lead','support','photographer','safety','archaeologist')),
    hours_logged  DECIMAL(6,2) DEFAULT 0,
    PRIMARY KEY (expedition_id, diver_id),
    FOREIGN KEY (expedition_id) REFERENCES Expeditions(expedition_id) ON DELETE CASCADE,
    FOREIGN KEY (diver_id) REFERENCES Divers(diver_id)
);

-- 9. ARTIFACTS
CREATE TABLE Artifacts (
    artifact_id           INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    wreck_id              INT NOT NULL,
    expedition_id         INT,
    name                  VARCHAR(150) NOT NULL,
    category              VARCHAR(60),
    material              VARCHAR(60),
    condition_on_recovery VARCHAR(30) CHECK (condition_on_recovery IN ('excellent','good','fair','poor','fragmentary')),
    estimated_age_years   INT,
    recovery_date         DATE,
    FOREIGN KEY (wreck_id) REFERENCES Wrecks(wreck_id),
    FOREIGN KEY (expedition_id) REFERENCES Expeditions(expedition_id)
);

-- 10. ARTIFACT_CUSTODY
CREATE TABLE Artifact_Custody (
    custody_id       INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    artifact_id      INT NOT NULL,
    org_id           INT NOT NULL,
    transfer_date    DATE NOT NULL,
    storage_location VARCHAR(150),
    custody_type     VARCHAR(30) CHECK (custody_type IN ('permanent','on_loan','research','conservation')),
    condition_notes  TEXT,
    FOREIGN KEY (artifact_id) REFERENCES Artifacts(artifact_id) ON DELETE CASCADE,
    FOREIGN KEY (org_id) REFERENCES Organizations(org_id)
);

-- 11. CONDITION_SURVEYS
CREATE TABLE Condition_Surveys (
    survey_id                   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    wreck_id                    INT NOT NULL,
    surveyed_by                 INT,
    survey_date                 DATE NOT NULL,
    structural_integrity_rating INT CHECK (structural_integrity_rating BETWEEN 1 AND 10),
    marine_growth_level         VARCHAR(20) CHECK (marine_growth_level IN ('none','light','moderate','heavy')),
    degradation_notes           TEXT,
    threat_factors              VARCHAR(200),
    FOREIGN KEY (wreck_id) REFERENCES Wrecks(wreck_id),
    FOREIGN KEY (surveyed_by) REFERENCES Divers(diver_id)
);

-- 12. EXPEDITION_FINDINGS
CREATE TABLE Expedition_Findings (
    finding_id         INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    expedition_id      INT NOT NULL,
    finding_date       DATE NOT NULL,
    description        TEXT,
    gps_marker         VARCHAR(60),
    photo_reference    VARCHAR(150),
    significance_level VARCHAR(20) CHECK (significance_level IN ('minor','notable','major','historic')),
    FOREIGN KEY (expedition_id) REFERENCES Expeditions(expedition_id) ON DELETE CASCADE
);

-- =====================================================================
-- SAMPLE DATA INSERTS
-- =====================================================================

INSERT INTO Locations (sea_region, country_jurisdiction, latitude, longitude, depth_meters, water_temp_avg_c, visibility_rating) VALUES
('North Atlantic', 'International Waters (Canada/USA)', 41.732500, -49.946900, 3800.00, 2.1, 'poor'),
('Baltic Sea (Stockholm Harbor)', 'Sweden', 59.328000, 18.091400, 32.00, 7.5, 'moderate'),
('Aegean Sea (Antikythera)', 'Greece', 35.887200, 23.307500, 55.00, 18.4, 'excellent'),
('The Solent (English Channel)', 'United Kingdom', 50.766700, -1.100000, 14.00, 11.2, 'poor'),
('Weddell Sea', 'Antarctic Treaty Zone', -68.733300, -52.333300, 3008.00, -1.8, 'good'),
('Nantucket Shoals', 'United States', 40.483300, -69.850000, 73.00, 9.8, 'moderate');

INSERT INTO Organizations (name, org_type, country, contact_email, established_year) VALUES
('Maritime Heritage Museum', 'museum', 'United Kingdom', 'curatorial@maritimeheritage.org.uk', 1950),
('NOAA Ocean Exploration', 'government', 'United States', 'permits@oceanexplorer.noaa.gov', 2001),
('Woods Hole Oceanographic Institution', 'university', 'United States', 'archive@whoi.edu', 1930),
('Swedish National Maritime Museums', 'museum', 'Sweden', 'vasa@smtm.se', 1938),
('Ephorate of Underwater Antiquities', 'government', 'Greece', 'uwater@culture.gr', 1976),
('DeepSea Conservation & Survey Ltd.', 'private', 'Norway', 'ops@deepseaconserve.no', 2008);

INSERT INTO Wrecks (name, ship_type, nationality, sinking_date, cause_of_sinking, discovery_date, location_id, historical_significance, status) VALUES
('RMS Titanic', 'Ocean Liner', 'British', '1912-04-15', 'Iceberg collision', '1985-09-01', 1, 'Iconic Olympic-class passenger liner whose sinking reshaped international maritime safety laws (SOLAS).', 'protected'),
('Vasa', 'Warship (Galleon)', 'Swedish', '1628-08-10', 'Top-heavy design instability', '1956-08-25', 2, '17th-century royal warship preserved nearly intact in low-salinity Baltic waters.', 'fully_salvaged'),
('Antikythera Wreck', 'Roman Merchantman', 'Roman', '0065-01-01 BC', 'Severe Aegean storm', '1900-10-01', 3, 'Ancient cargo ship carrying bronze statues and the Antikythera mechanism astronomical calculator.', 'partially_salvaged'),
('Mary Rose', 'Tudor Carrack', 'English', '1545-07-19', 'Sudden gust & open gunports', '1971-05-01', 4, 'Flagship of King Henry VIII''s navy; extraordinary time capsule of Tudor naval warfare.', 'partially_salvaged'),
('HMS Endurance', 'Barquentine', 'British', '1915-11-21', 'Crushed by Weddell Sea pack ice', '2022-03-05', 5, 'Ernest Shackleton''s Imperial Trans-Antarctic Expedition vessel, remarkably intact at 3,008m.', 'protected'),
('SS Andrea Doria', 'Ocean Liner', 'Italian', '1956-07-26', 'Collision with MS Stockholm in fog', '1956-07-27', 6, 'Mid-century luxury liner renowned for technical wreck diving and post-war maritime design.', 'located');

INSERT INTO Vessels_History (wreck_id, builder, launch_date, ship_class, tonnage, crew_capacity, flag_country, purpose) VALUES
(1, 'Harland & Wolff, Belfast', '1911-05-31', 'Olympic-class', 46328.00, 885, 'United Kingdom', 'passenger'),
(2, 'Stockholm Navy Yard', '1627-01-01', 'Royal Regalskepp', 1210.00, 450, 'Sweden', 'military'),
(3, 'Unknown Eastern Mediterranean Yard', '0080-01-01 BC', 'Hellenistic Corbita', 300.00, 25, 'Roman Republic', 'cargo'),
(4, 'Portsmouth Dockyard', '1510-07-29', 'Four-masted Carrack', 700.00, 415, 'Kingdom of England', 'military'),
(5, 'Framnaes Mekaeniske Vaerksted', '1912-12-17', 'Polaris-class Barquentine', 350.00, 28, 'United Kingdom', 'exploration'),
(6, 'Ansaldo Shipyards, Genoa', '1951-06-16', 'Andrea Doria-class', 29083.00, 575, 'Italy', 'passenger');

INSERT INTO Divers (name, certification_level, certifying_body, org_id, years_experience, specialization) VALUES
('John Smith', 'Advanced Technical Trimix', 'PADI', 1, 14, 'archaeology'),
('Dr. Elena Vance', 'Scientific Saturation Diver', 'NOAA / AAUS', 2, 19, 'deep-sea photogrammetry'),
('Marcus Lindqvist', 'Commercial Mixed-Gas', 'HSE', 4, 16, 'hull conservation'),
('Sophia Papadopoulos', 'Archaeological Master Diver', 'CMAS', 5, 12, 'ancient ceramics & bronze'),
('Capt. Henrik Solberg', 'ROV & Submersible Pilot', 'IMCA', 6, 22, 'bathymetric sonar'),
('Claire Beaumont', 'Cave & Wreck Penetration', 'GUE', 3, 11, 'artifact documentation'),
('Liam O''Connor', 'Surface-Supplied Diver', 'ADCI', 1, 8, 'safety & rigging');

INSERT INTO Permits (issuing_org_id, wreck_id, permit_type, issue_date, expiry_date, restrictions, approval_status) VALUES
(2, 1, 'Non-Intrusive ROV & Photogrammetry Survey', '2025-01-01', '2026-12-31', 'No hull contact; strict UNESCO Annex compliance.', 'approved'),
(4, 2, 'Archival Monitoring & Wood Sampling', '2024-05-01', '2026-05-01', 'Museum conservation staff supervision required.', 'approved'),
(5, 3, 'Excavation & Selective Recovery', '2025-03-15', '2027-03-15', 'Sediment vacuum limited to Sector B.', 'approved'),
(1, 4, 'Solent Seabed Stabilization Survey', '2024-06-01', '2025-05-31', 'Tidal window restrictions apply.', 'expired'),
(2, 5, 'Antarctic Heritage Laser Scan', '2025-11-01', '2027-11-01', 'Zero-disturbance observation only.', 'approved'),
(2, 6, 'Deep Wreck Integrity Inspection', '2026-01-15', '2026-12-15', 'Pending Coast Guard safety clearance.', 'pending'),
(6, 1, 'Commercial Salvage Proposal', '2023-02-01', '2024-02-01', 'Denied under Titanic Memorial Act.', 'rejected');

INSERT INTO Expeditions (wreck_id, permit_id, lead_diver_id, start_date, end_date, objective, budget, weather_conditions, status) VALUES
(1, 1, 2, '2025-06-10', '2025-06-28', 'High-resolution 3D bow photogrammetry & rusticle sampling', 1450000.00, 'Moderate North Atlantic swell', 'completed'),
(1, 1, 5, '2026-05-15', NULL, 'Stern debris field acoustic mapping', 980000.00, 'Calm surface window', 'ongoing'),
(3, 3, 4, '2025-09-02', '2025-09-24', 'Excavate Sector B bronze fragments & amphorae', 420000.00, 'Clear, 18C Aegean current', 'completed'),
(4, 4, 1, '2024-08-12', '2024-08-22', 'Inspect exposed Tudor timber frames in Solent', 165000.00, 'Strong spring tides', 'completed'),
(5, 5, 5, '2026-02-01', '2026-02-26', 'LiDAR structural baseline of HMS Endurance stern', 2100000.00, 'Pack ice breakup, -2C', 'completed'),
(6, 6, 6, '2026-07-05', NULL, 'Measure superstructure collapse on starboard side', 310000.00, 'Forecast pending', 'planned'),
(2, 2, 3, '2025-04-01', '2025-04-04', 'Harbor sediment baseline inspection', 85000.00, 'Ice floe hazard', 'aborted');

INSERT INTO Expedition_Divers (expedition_id, diver_id, role, hours_logged) VALUES
(1, 2, 'lead', 68.50),
(1, 5, 'photographer', 54.00),
(1, 6, 'archaeologist', 61.00),
(2, 5, 'lead', 32.00),
(2, 2, 'archaeologist', 28.50),
(3, 4, 'lead', 74.00),
(3, 1, 'archaeologist', 69.50),
(3, 7, 'safety', 74.00),
(4, 1, 'lead', 41.00),
(4, 7, 'support', 39.50),
(5, 5, 'lead', 82.00),
(5, 2, 'photographer', 76.00),
(6, 6, 'lead', 0.00),
(7, 3, 'lead', 12.50);

INSERT INTO Artifacts (wreck_id, expedition_id, name, category, material, condition_on_recovery, estimated_age_years, recovery_date) VALUES
(1, 1, 'Engraved Brass Bridge Telegraph Dial', 'navigation', 'brass', 'fair', 114, '2025-06-18'),
(1, 1, 'White Star Line Porcelain Demitasse Cup', 'tableware', 'porcelain', 'excellent', 114, '2025-06-21'),
(2, NULL, 'Gilded Lion Figurehead Fragment', 'sculpture', 'oak & gold leaf', 'good', 398, '1961-04-24'),
(2, NULL, 'Bronze 24-Pounder Naval Cannon', 'ordnance', 'bronze', 'excellent', 398, '1961-05-02'),
(3, 3, 'Marble Head of Herakles', 'sculpture', 'marble', 'good', 2090, '2025-09-11'),
(3, 3, 'Rhodian Wine Amphora (Sealed)', 'vessel', 'terracotta', 'excellent', 2090, '2025-09-14'),
(3, 3, 'Bronze Gear Fragment (Mechanism Series)', 'instrument', 'bronze', 'fragmentary', 2090, '2025-09-19'),
(4, 4, 'Tudor Pocket Sundial & Compass', 'navigation', 'boxwood & brass', 'good', 481, '2024-08-16'),
(4, 4, 'Longbow Yew Stave', 'armament', 'yew wood', 'fair', 481, '2024-08-19'),
(5, 5, 'High-Res Photogrammetric Flare Housing', 'ship_fitting', 'iron & glass', 'good', 111, '2026-02-14'),
(6, NULL, 'Ship''s Bronze Bell (Recovered 1981)', 'ship_fitting', 'bronze', 'excellent', 70, '1981-07-12'),
(1, 2, 'Rivet Metallurgical Core Sample #14', 'structural', 'wrought iron', 'poor', 114, '2026-05-20');

INSERT INTO Artifact_Custody (artifact_id, org_id, transfer_date, storage_location, custody_type, condition_notes) VALUES
(1, 3, '2025-07-02', 'WHOI Conservation Wet Lab B', 'conservation', 'Desalination bath initiated; brass dial legible.'),
(1, 1, '2026-01-15', 'Maritime Heritage Museum Vault 3', 'on_loan', 'Stabilized for Centennial Exhibition.'),
(2, 1, '2025-07-05', 'Maritime Heritage Museum Gallery A', 'permanent', 'Intact glaze with maker''s stamp.'),
(3, 4, '1965-09-01', 'Vasa Museum Main Hall', 'permanent', 'PEG-treated oak; stable humidity 55%.'),
(4, 4, '1965-09-01', 'Vasa Museum Lower Deck Display', 'permanent', 'Original foundry marks preserved.'),
(5, 5, '2025-10-01', 'National Archaeological Museum Athens', 'conservation', 'Calcareous encrustation removal underway.'),
(6, 5, '2025-10-03', 'Ephorate Storage Facility Piraeus', 'research', 'CT scan confirms organic resin residue inside.'),
(7, 5, '2025-10-05', 'Athens Epigraphic & Bronze Lab', 'research', 'X-ray tomography reveals micro-gear teeth.'),
(8, 1, '2024-09-10', 'Maritime Heritage Museum Tudor Wing', 'permanent', 'Freeze-dried boxwood; zero warping.'),
(11, 2, '2010-04-20', 'NOAA Maritime Heritage Archive', 'on_loan', 'Cleaned and cataloged.'),
(12, 3, '2026-05-28', 'WHOI Metallurgy Lab', 'research', 'Slag inclusion analysis in progress.');

INSERT INTO Condition_Surveys (wreck_id, surveyed_by, survey_date, structural_integrity_rating, marine_growth_level, degradation_notes, threat_factors) VALUES
(1, 2, '2019-08-04', 5, 'moderate', 'Port side officer quarters roof showing accelerating collapse.', 'Iron-eating bacteria (Halomonas titanicae), deep currents'),
(1, 2, '2022-07-18', 4, 'heavy', 'Forward bow railing section detached (~4.5m).', 'Biological rusticle growth, submersible wakes'),
(1, 2, '2025-06-22', 3, 'heavy', 'Collapsed bow railing confirmed; Marconi suite ceiling thinning.', 'Accelerated microbial corrosion, pressure'),
(2, 3, '2024-06-12', 9, 'none', 'Controlled museum environment; hull bolts replaced with stainless steel.', 'Museum humidity variance'),
(3, 4, '2025-09-20', 6, 'moderate', 'Seabed sand shifting around Sector B timber traces.', 'Winter storm surge, recreational boat anchors'),
(4, 1, '2024-08-20', 7, 'light', 'Exposed seabed timbers stabilized with geotextile matting.', 'Shipworm (Teredo navalis) when uncovered'),
(5, 5, '2022-03-08', 9, 'none', 'Wood timbers remarkably preserved; helm intact.', 'Sub-freezing brine, negligible biological decay'),
(5, 5, '2026-02-18', 9, 'none', 'Zero measurable structural shift since 2022 discovery baseline.', 'None observed'),
(6, 6, '2021-07-10', 4, 'heavy', 'Upper promenade deck collapsed into debris apron.', 'Strong Nantucket currents, fishing trawler nets'),
(6, 6, '2024-09-03', 3, 'heavy', 'Hull plating buckling along amidships break.', 'Severe Atlantic corrosion & trawl entanglement');

INSERT INTO Expedition_Findings (expedition_id, finding_date, description, gps_marker, photo_reference, significance_level) VALUES
(1, '2025-06-14', 'Discovered detached 4.5-meter port bow railing lying intact on silt bed.', '41.732410, -49.946880', 'TIT-2025-BOW-042.raw', 'major'),
(1, '2025-06-20', 'Confirmed intact porcelain service stack inside debris field Sector 4.', '41.731100, -49.945200', 'TIT-2025-DEB-118.raw', 'notable'),
(2, '2026-05-19', 'Acoustic anomaly reveals previously unmapped boiler casing fragment.', '41.729850, -49.944110', 'TIT-2026-SON-009.raw', 'historic'),
(3, '2025-09-11', 'Marble head of Herakles uncovered beneath 40cm calcareous layer.', '35.887210, 23.307540', 'ANT-2025-SEC-B07.jpg', 'historic'),
(3, '2025-09-19', 'Corroded bronze plate with 30-tooth gear profile scanned in situ.', '35.887245, 23.307512', 'ANT-2025-MEC-019.jpg', 'historic'),
(4, '2024-08-16', 'Intact Tudor navigational pocket sundial wedged near lower deck beam.', '50.766720, -1.100040', 'MR-2024-SOL-011.jpg', 'major'),
(5, '2026-02-12', 'Clear readability of ''ENDURANCE'' stern lettering and Polaris star.', '-68.733310, -52.333290', 'END-2026-STR-001.tiff', 'historic'),
(5, '2026-02-20', 'Complete 3D point-cloud of rigging blocks on main deck.', '-68.733300, -52.333305', 'END-2026-LID-088.las', 'major'),
(1, '2025-06-25', 'Minor sediment ripple drift observed along starboard anchor chain.', '41.732550, -49.946910', 'TIT-2025-SED-203.jpg', 'minor'),
(7, '2025-04-02', 'Survey aborted due to drifting spring ice in Stockholm inner harbor.', '59.328010, 18.091420', 'VAS-2025-ICE-002.jpg', 'minor');
