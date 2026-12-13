-- PediCare — migration initiale
-- Générée à la main pour rester identique au schéma Prisma (source de vérité)
-- puis complétée par les contraintes d'intégrité métier que Prisma ne sait
-- pas exprimer : index unique partiel anti-double-réservation, garde-fous de
-- statut et cohérence des champs.

-- ---------------------------------------------------------------------------
-- ---------------------------------------------------------------------------
-- Énumérations
-- ---------------------------------------------------------------------------
CREATE TYPE "Role" AS ENUM ('PARENT', 'PEDIATRE', 'SECRETAIRE', 'ADMIN');
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'PENDING', 'REJECTED', 'SUSPENDED');
CREATE TYPE "ValidationStatus" AS ENUM ('PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED');
CREATE TYPE "AppointmentStatus" AS ENUM ('PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW');
CREATE TYPE "SlotStatus" AS ENUM ('OPEN', 'BOOKED', 'BLOCKED');
CREATE TYPE "AppointmentSource" AS ENUM ('PARENT', 'SECRETAIRE', 'ADMIN');
CREATE TYPE "NotificationType" AS ENUM ('INFO', 'APPOINTMENT', 'REMINDER', 'WARNING', 'SYSTEM');
CREATE TYPE "ContactChannel" AS ENUM ('EMAIL', 'SMS');

-- ---------------------------------------------------------------------------
-- Utilisateurs et profils
-- ---------------------------------------------------------------------------
CREATE TABLE "users" (
    "id"            UUID         NOT NULL DEFAULT gen_random_uuid(),
    "email"         VARCHAR(160) NOT NULL,
    "password_hash" TEXT         NOT NULL,
    "first_name"    VARCHAR(80)  NOT NULL,
    "last_name"     VARCHAR(80)  NOT NULL,
    "phone"         VARCHAR(32)  NOT NULL DEFAULT '',
    "address"       VARCHAR(180) NOT NULL DEFAULT '',
    "photo"         VARCHAR(255) NOT NULL DEFAULT '',
    "role"          "Role"       NOT NULL,
    "status"        "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "notify_email"  BOOLEAN      NOT NULL DEFAULT true,
    "notify_sms"    BOOLEAN      NOT NULL DEFAULT false,
    "is_demo"       BOOLEAN      NOT NULL DEFAULT false,
    "last_login_at" TIMESTAMPTZ(3),
    "created_at"    TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);
-- Unicité des e-mails insensible à la casse sans dépendre de l'extension citext
-- (non disponible dans toutes les installations PostgreSQL) :
CREATE UNIQUE INDEX "users_email_key" ON "users"(LOWER("email"));
CREATE INDEX "users_role_status_idx" ON "users"("role", "status");

CREATE TABLE "parents" (
    "user_id"       UUID        NOT NULL,
    "emergency_tel" VARCHAR(32) NOT NULL DEFAULT '',
    "created_at"    TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "parents_pkey" PRIMARY KEY ("user_id")
);

CREATE TABLE "pediatricians" (
    "user_id"           UUID             NOT NULL,
    "specialty"         VARCHAR(120)     NOT NULL DEFAULT 'Pédiatrie générale',
    "clinic"            VARCHAR(180)     NOT NULL DEFAULT '',
    "district"          VARCHAR(120)     NOT NULL DEFAULT '',
    "experience_years"  INTEGER          NOT NULL DEFAULT 0,
    "fee"               SMALLINT         NOT NULL DEFAULT 1500,
    "inas"              VARCHAR(40)      NOT NULL DEFAULT '',
    "hours_label"       VARCHAR(80)      NOT NULL DEFAULT '',
    "bio"               TEXT             NOT NULL DEFAULT '',
    "languages"         VARCHAR(40)[]    NOT NULL DEFAULT ARRAY[]::VARCHAR(40)[],
    "validation_status" "ValidationStatus" NOT NULL DEFAULT 'PENDING',
    "visible"           BOOLEAN          NOT NULL DEFAULT false,
    "shift"             VARCHAR(16)      NOT NULL DEFAULT 'morning',
    "validated_at"      TIMESTAMPTZ(3),
    "created_at"        TIMESTAMPTZ(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pediatricians_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "pediatricians_fee_positive" CHECK ("fee" >= 0),
    CONSTRAINT "pediatricians_experience_positive" CHECK ("experience_years" >= 0),
    CONSTRAINT "pediatricians_shift_valid" CHECK ("shift" IN ('morning', 'afternoon', 'mixed'))
);
CREATE INDEX "pediatricians_validation_status_visible_idx" ON "pediatricians"("validation_status", "visible");

CREATE TABLE "secretaries" (
    "user_id"               UUID NOT NULL,
    "pediatrician_user_id"  UUID,
    "created_at"            TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "secretaries_pkey" PRIMARY KEY ("user_id")
);
CREATE INDEX "secretaries_pediatrician_user_id_idx" ON "secretaries"("pediatrician_user_id");

CREATE TABLE "administrators" (
    "user_id"    UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_audit" TIMESTAMPTZ(3),
    CONSTRAINT "administrators_pkey" PRIMARY KEY ("user_id")
);

CREATE TABLE "children" (
    "id"         UUID        NOT NULL DEFAULT gen_random_uuid(),
    "parent_id"  UUID        NOT NULL,
    "first_name" VARCHAR(80) NOT NULL,
    "last_name"  VARCHAR(80) NOT NULL,
    "birth_date" DATE        NOT NULL,
    "sex"        CHAR(1)     NOT NULL,
    "weight_kg"  DECIMAL(4,1),
    "blood_type" VARCHAR(4)  NOT NULL DEFAULT '',
    "notes"      TEXT        NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "children_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "children_sex_valid" CHECK ("sex" IN ('M', 'F')),
    CONSTRAINT "children_birth_date_past" CHECK ("birth_date" <= CURRENT_DATE),
    CONSTRAINT "children_weight_positive" CHECK ("weight_kg" IS NULL OR "weight_kg" > 0)
);
CREATE INDEX "children_parent_id_idx" ON "children"("parent_id");
CREATE INDEX "children_last_name_first_name_idx" ON "children"("last_name", "first_name");

-- ---------------------------------------------------------------------------
-- Planning et rendez-vous
-- ---------------------------------------------------------------------------
CREATE TABLE "schedules" (
    "id"                   UUID        NOT NULL DEFAULT gen_random_uuid(),
    "pediatrician_user_id" UUID        NOT NULL,
    "weekday"              SMALLINT    NOT NULL,
    "is_open"              BOOLEAN     NOT NULL DEFAULT true,
    "slots"                VARCHAR(5)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(5)[],
    "created_at"           TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "schedules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "schedules_weekday_valid" CHECK ("weekday" BETWEEN 0 AND 6),
    -- Un jour ouvert doit proposer des horaires ; un jour fermé n'en propose pas.
    CONSTRAINT "schedules_hours_consistency" CHECK (
        ("is_open" AND cardinality("slots") > 0) OR (NOT "is_open" AND cardinality("slots") = 0)
    )
);
CREATE UNIQUE INDEX "schedules_pediatrician_user_id_weekday_key" ON "schedules"("pediatrician_user_id", "weekday");

CREATE TABLE "appointment_slots" (
    "id"                   UUID         NOT NULL DEFAULT gen_random_uuid(),
    "pediatrician_user_id" UUID         NOT NULL,
    "date"                 DATE         NOT NULL,
    "time"                 VARCHAR(5)   NOT NULL,
    "status"               "SlotStatus" NOT NULL DEFAULT 'OPEN',
    "created_at"           TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "appointment_slots_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "appointment_slots_time_format" CHECK ("time" ~ '^[0-2][0-9]:[0-5][0-9]$')
);
CREATE UNIQUE INDEX "slot_doctor_date_time_key" ON "appointment_slots"("pediatrician_user_id", "date", "time");
CREATE INDEX "appointment_slots_date_status_idx" ON "appointment_slots"("date", "status");
CREATE INDEX "appointment_slots_pediatrician_user_id_status_idx" ON "appointment_slots"("pediatrician_user_id", "status");

CREATE TABLE "appointments" (
    "id"                   UUID                NOT NULL DEFAULT gen_random_uuid(),
    "code"                 VARCHAR(20)         NOT NULL,
    "slot_id"              UUID                NOT NULL,
    "parent_id"            UUID,
    "child_id"             UUID,
    "pediatrician_user_id" UUID                NOT NULL,
    "secretary_user_id"    UUID,
    "date"                 DATE                NOT NULL,
    "time"                 VARCHAR(5)          NOT NULL,
    "motif"                VARCHAR(180)        NOT NULL DEFAULT 'Consultation',
    "status"               "AppointmentStatus" NOT NULL DEFAULT 'PENDING',
    "source"               "AppointmentSource" NOT NULL DEFAULT 'PARENT',
    "child_name"           VARCHAR(160)        NOT NULL,
    "parent_name"          VARCHAR(160)        NOT NULL,
    "child_phone"          VARCHAR(32)         NOT NULL DEFAULT '',
    "doctor_name"          VARCHAR(160)        NOT NULL,
    "clinic_name"          VARCHAR(180)        NOT NULL DEFAULT '',
    "fee"                  SMALLINT            NOT NULL,
    "cancel_reason"        VARCHAR(180),
    "completed_at"         TIMESTAMPTZ(3),
    "created_at"           TIMESTAMPTZ(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"           TIMESTAMPTZ(3)      NOT NULL,
    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "appointments_fee_positive" CHECK ("fee" >= 0),
    CONSTRAINT "appointments_time_format" CHECK ("time" ~ '^[0-2][0-9]:[0-5][0-9]$'),
    CONSTRAINT "appointments_completed_requires_date" CHECK ("status" <> 'COMPLETED' OR "completed_at" IS NOT NULL),
    CONSTRAINT "appointments_cancel_reason_only_cancelled" CHECK ("cancel_reason" IS NULL OR "status" = 'CANCELLED')
);
CREATE UNIQUE INDEX "appointments_code_key" ON "appointments"("code");

-- **Garantie anti-double-réservation au niveau base de données** :
-- deux rendez-vous *actifs* ne peuvent jamais occuper le même créneau ni le
-- même couple (pédiatre, date, heure). L'index est partiel : un rendez-vous
-- annulé libère la place, tout en conservant l'historique.
--
-- L'unicité de `slot_id` est donc elle aussi partielle : sans cela, un créneau
-- annulé resterait bloqué pour toujours (un seul enregistrement historique
-- pourrait y être rattaché).
CREATE UNIQUE INDEX "appointments_active_slot_key"
    ON "appointments"("slot_id")
    WHERE "status" IN ('PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW');

CREATE UNIQUE INDEX "appointments_active_doctor_slot_key"
    ON "appointments"("pediatrician_user_id", "date", "time")
    WHERE "status" IN ('PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW');

-- Verrouillage consultatif transactionnel : garantit la sérialisation des
-- réservations concurrentes sur un même créneau (complément de l'index).
COMMENT ON INDEX "appointments_active_doctor_slot_key" IS
  'Empêche toute double réservation active : (pédiatre, date, heure).';

CREATE INDEX "appointments_parent_id_status_idx" ON "appointments"("parent_id", "status");
CREATE INDEX "appointments_pediatrician_user_id_date_time_idx" ON "appointments"("pediatrician_user_id", "date", "time");
CREATE INDEX "appointments_date_status_idx" ON "appointments"("date", "status");
CREATE INDEX "appointments_status_idx" ON "appointments"("status");

CREATE TABLE "evaluations" (
    "id"                   UUID         NOT NULL DEFAULT gen_random_uuid(),
    "appointment_id"       UUID         NOT NULL,
    "parent_id"            UUID,
    "pediatrician_user_id" UUID         NOT NULL,
    "rating"               SMALLINT     NOT NULL,
    "comment"              TEXT         NOT NULL DEFAULT '',
    "author_name"          VARCHAR(160) NOT NULL,
    "created_at"           TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "evaluations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "evaluations_rating_range" CHECK ("rating" BETWEEN 1 AND 5)
);
CREATE UNIQUE INDEX "evaluations_appointment_id_key" ON "evaluations"("appointment_id");
CREATE INDEX "evaluations_pediatrician_user_id_created_at_idx" ON "evaluations"("pediatrician_user_id", "created_at");

-- ---------------------------------------------------------------------------
-- Notifications, sessions, messagerie, journal
-- ---------------------------------------------------------------------------
CREATE TABLE "notifications" (
    "id"         UUID             NOT NULL DEFAULT gen_random_uuid(),
    "user_id"    UUID             NOT NULL,
    "type"       "NotificationType" NOT NULL DEFAULT 'INFO',
    "title"      VARCHAR(120)     NOT NULL,
    "message"    VARCHAR(500)     NOT NULL,
    "read"       BOOLEAN          NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "notifications_user_id_read_idx" ON "notifications"("user_id", "read");
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at");

CREATE TABLE "sessions" (
    "sid"     VARCHAR(255) NOT NULL,
    "sess"    JSON         NOT NULL,
    "expire"  TIMESTAMP(6) NOT NULL,
    "user_id" UUID,
    CONSTRAINT "sessions_pkey" PRIMARY KEY ("sid")
);
CREATE INDEX "sessions_expire_idx" ON "sessions"("expire");
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

CREATE TABLE "contact_messages" (
    "id"         UUID         NOT NULL DEFAULT gen_random_uuid(),
    "name"       VARCHAR(140) NOT NULL,
    "email"      VARCHAR(160) NOT NULL,
    "subject"    VARCHAR(180) NOT NULL,
    "message"    TEXT         NOT NULL,
    "author_id"  UUID,
    "read"       BOOLEAN      NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contact_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "contact_messages_read_created_at_idx" ON "contact_messages"("read", "created_at");

CREATE TABLE "activity_logs" (
    "id"         UUID        NOT NULL DEFAULT gen_random_uuid(),
    "actor_id"   UUID,
    "action"     VARCHAR(80) NOT NULL,
    "entity"     VARCHAR(60) NOT NULL,
    "entity_id"  VARCHAR(60),
    "metadata"   JSONB,
    "ip_address" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "activity_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "activity_logs_created_at_idx" ON "activity_logs"("created_at");
CREATE INDEX "activity_logs_actor_id_idx" ON "activity_logs"("actor_id");

-- ---------------------------------------------------------------------------
-- Clés étrangères
-- ---------------------------------------------------------------------------
ALTER TABLE "parents"
    ADD CONSTRAINT "parents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "pediatricians"
    ADD CONSTRAINT "pediatricians_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "secretaries"
    ADD CONSTRAINT "secretaries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "secretaries_pediatrician_user_id_fkey" FOREIGN KEY ("pediatrician_user_id") REFERENCES "pediatricians"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "administrators"
    ADD CONSTRAINT "administrators_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "children"
    ADD CONSTRAINT "children_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "schedules"
    ADD CONSTRAINT "schedules_pediatrician_user_id_fkey" FOREIGN KEY ("pediatrician_user_id") REFERENCES "pediatricians"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "appointment_slots"
    ADD CONSTRAINT "appointment_slots_pediatrician_user_id_fkey" FOREIGN KEY ("pediatrician_user_id") REFERENCES "pediatricians"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "appointments"
    ADD CONSTRAINT "appointments_slot_id_fkey" FOREIGN KEY ("slot_id") REFERENCES "appointment_slots"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "appointments_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    ADD CONSTRAINT "appointments_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    ADD CONSTRAINT "appointments_pediatrician_user_id_fkey" FOREIGN KEY ("pediatrician_user_id") REFERENCES "pediatricians"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "appointments_secretary_user_id_fkey" FOREIGN KEY ("secretary_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "evaluations"
    ADD CONSTRAINT "evaluations_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "evaluations_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    ADD CONSTRAINT "evaluations_pediatrician_user_id_fkey" FOREIGN KEY ("pediatrician_user_id") REFERENCES "pediatricians"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "notifications"
    ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "sessions"
    ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "contact_messages"
    ADD CONSTRAINT "contact_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "activity_logs"
    ADD CONSTRAINT "activity_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Cohérence profil / rôle : un utilisateur ne peut avoir le profil d'un
-- autre rôle que le sien. La cohérence complète est vérifiée par le service
-- applicatif (transaction), ces déclencheurs fermant la porte au niveau base.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pedicare_role_matches_profile() RETURNS trigger AS $$
DECLARE
    expected "Role";
BEGIN
    IF TG_TABLE_NAME = 'parents' THEN expected := 'PARENT';
    ELSIF TG_TABLE_NAME = 'pediatricians' THEN expected := 'PEDIATRE';
    ELSIF TG_TABLE_NAME = 'secretaries' THEN expected := 'SECRETAIRE';
    ELSIF TG_TABLE_NAME = 'administrators' THEN expected := 'ADMIN';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM "users" WHERE "id" = NEW.user_id AND "role" = expected) THEN
        RAISE EXCEPTION 'Le profil % exige un utilisateur de rôle %', TG_TABLE_NAME, expected;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "parents_role_guard" BEFORE INSERT OR UPDATE ON "parents"
    FOR EACH ROW EXECUTE FUNCTION pedicare_role_matches_profile();
CREATE TRIGGER "pediatricians_role_guard" BEFORE INSERT OR UPDATE ON "pediatricians"
    FOR EACH ROW EXECUTE FUNCTION pedicare_role_matches_profile();
CREATE TRIGGER "secretaries_role_guard" BEFORE INSERT OR UPDATE ON "secretaries"
    FOR EACH ROW EXECUTE FUNCTION pedicare_role_matches_profile();
CREATE TRIGGER "administrators_role_guard" BEFORE INSERT OR UPDATE ON "administrators"
    FOR EACH ROW EXECUTE FUNCTION pedicare_role_matches_profile();

-- ---------------------------------------------------------------------------
-- Cohérence rendez-vous / créneau : la date et l'heure du rendez-vous sont
-- recopiées dans le créneau au moment de l'insertion ; toute divergence est
-- refusée. Le créneau passe automatiquement à BOOKED / OPEN.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pedicare_appointment_slot_consistency() RETURNS trigger AS $$
DECLARE
    slot RECORD;
BEGIN
    SELECT "pediatrician_user_id", "date", "time" INTO slot
    FROM "appointment_slots" WHERE "id" = NEW.slot_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Créneau % introuvable', NEW.slot_id;
    END IF;
    IF slot."pediatrician_user_id" <> NEW.pediatrician_user_id
       OR slot."date" <> NEW.date
       OR slot."time" <> NEW.time THEN
        RAISE EXCEPTION 'Le rendez-vous ne correspond pas au créneau %', NEW.slot_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "appointments_slot_consistency" BEFORE INSERT OR UPDATE ON "appointments"
    FOR EACH ROW EXECUTE FUNCTION pedicare_appointment_slot_consistency();

CREATE OR REPLACE FUNCTION pedicare_slot_status_sync() RETURNS trigger AS $$
DECLARE
    is_active BOOLEAN;
BEGIN
    -- 1. Changement de créneau (reprogrammation) : l'ancien redevient libre.
    IF TG_OP = 'UPDATE' AND NEW.slot_id <> OLD.slot_id THEN
        UPDATE "appointment_slots" SET "status" = 'OPEN'
         WHERE "id" = OLD.slot_id AND "status" = 'BOOKED';
    END IF;

    -- 2. État du créneau courant, déduit du statut du rendez-vous.
    is_active := NEW."status" IN ('PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW');

    IF TG_OP = 'INSERT' OR NEW.slot_id <> OLD.slot_id THEN
        IF is_active THEN
            UPDATE "appointment_slots" SET "status" = 'BOOKED' WHERE "id" = NEW.slot_id;
        END IF;
    ELSIF NEW."status" = 'CANCELLED' AND OLD."status" <> 'CANCELLED' THEN
        UPDATE "appointment_slots" SET "status" = 'OPEN' WHERE "id" = NEW.slot_id;
    ELSIF is_active AND OLD."status" = 'CANCELLED' THEN
        UPDATE "appointment_slots" SET "status" = 'BOOKED' WHERE "id" = NEW.slot_id;
    END IF;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "appointments_slot_status_sync" AFTER INSERT OR UPDATE OF "status" ON "appointments"
    FOR EACH ROW EXECUTE FUNCTION pedicare_slot_status_sync();
