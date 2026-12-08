# PostgreSQL -> MariaDB Data Migration & Validation Plan

> **DO NOT EXECUTE WITHOUT EXPLICIT OWNER APPROVAL.** All 8 pre-existing MilesWeb databases must remain untouched.

## 1. Ordered Migration Procedure
1. **Provision Dedicated Database:** Create a new MariaDB database (e.g. `<cpanel_user>_mycollegio_db`) with `utf8mb4_unicode_ci`.
2. **Import Schema:** Execute `02-mariadb-schema.sql` (`86` InnoDB tables, `28` FKs, `61` indexes).
3. **Import Baseline Seed:** Execute `database/seed/001_baseline_seed.sql` (idempotent `INSERT IGNORE`).
4. **Export Live PostgreSQL Data (Read-Only):**
   - Export with `TIMESTAMPTZ` formatted in UTC (`AT TIME ZONE 'UTC'`), booleans mapped `0/1`, preserving exact `id` primary keys and `password_hash` values.
   - Never export or log secrets/sessions if not required; regenerate active sessions cleanly on cutover.
5. **Import Data in FK Order (`SET FOREIGN_KEY_CHECKS = 0` only during bulk load, then re-enable `= 1`):**
   - Parent tables first (`users`, `counselling_authorities`, `counselling_services`, `coupons`, `seniors`) -> child tables (`student_profiles`, `payments`, `coupon_reservations`, `senior_bookings`, etc.).
6. **Advance `AUTO_INCREMENT` Counters (Valid MariaDB Syntax — Do NOT Execute on Production Without Approval):**
   - MariaDB does **not** allow `ALTER TABLE tbl AUTO_INCREMENT = (MAX(id) + 1);` inline. Use a valid dynamic `PREPARE` procedure or explicit literal statements computed from each table's `MAX(id) + 1`:
```sql
-- Valid dynamic MariaDB AUTO_INCREMENT reset (run once after bulk import)
DELIMITER //
CREATE PROCEDURE `sync_all_auto_increment`()
BEGIN
    DECLARE v_done INT DEFAULT 0;
    DECLARE v_tbl VARCHAR(64);
    DECLARE v_col VARCHAR(64);
    DECLARE cur CURSOR FOR
        SELECT TABLE_NAME, COLUMN_NAME
        FROM information_schema.columns
        WHERE TABLE_SCHEMA = DATABASE() AND EXTRA LIKE '%auto_increment%';
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
    OPEN cur;
    read_loop: LOOP
        FETCH cur INTO v_tbl, v_col;
        IF v_done THEN LEAVE read_loop; END IF;
        SET @sql_max = CONCAT('SELECT COALESCE(MAX(`', v_col, '`), 0) + 1 INTO @next_ai FROM `', v_tbl, '`');
        PREPARE s1 FROM @sql_max; EXECUTE s1; DEALLOCATE PREPARE s1;
        SET @sql_ai = CONCAT('ALTER TABLE `', v_tbl, '` AUTO_INCREMENT = ', @next_ai);
        PREPARE s2 FROM @sql_ai; EXECUTE s2; DEALLOCATE PREPARE s2;
    END LOOP;
    CLOSE cur;
END //
DELIMITER ;
```

## 2. Post-Migration SQL Validation Queries
```sql
-- 1. Verify table & FK counts
SELECT COUNT(*) AS table_count FROM information_schema.tables WHERE table_schema = DATABASE(); -- Expected: 86
SELECT COUNT(*) AS fk_count FROM information_schema.table_constraints WHERE constraint_schema = DATABASE() AND constraint_type = 'FOREIGN KEY'; -- Expected: 28

-- 2. Detect orphaned payments / profiles
SELECT COUNT(*) AS orphan_profiles FROM student_profiles sp LEFT JOIN users u ON u.id = sp.user_id WHERE u.id IS NULL;
SELECT COUNT(*) AS orphan_bookings FROM senior_bookings sb LEFT JOIN seniors s ON s.id = sb.senior_id WHERE s.id IS NULL;

-- 3. Validate JSON columns
SELECT COUNT(*) AS invalid_json_sources FROM ai_interactions WHERE sources_json IS NOT NULL AND JSON_VALID(sources_json) = 0;

-- 4. Verify coupon counter consistency
SELECT c.code, c.used_count, COUNT(cr.id) AS redeemed_rows
FROM coupons c LEFT JOIN coupon_reservations cr ON cr.coupon_id = c.id AND cr.status = 'redeemed'
GROUP BY c.id;
```

## 3. Rollback
- Retain the Supabase PostgreSQL database read-only/intact during cutover.
- If validation fails, point DNS/routing back without dropping Supabase or touching the 8 pre-existing MilesWeb databases.
