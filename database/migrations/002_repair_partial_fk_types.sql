-- MyCollegio MariaDB 11.4.14 Partial-Import Foreign-Key Repair Migration
-- Safe & Idempotent: Only alters columns that already exist AND are not yet BIGINT UNSIGNED.
-- Preserves all existing data, indexes, defaults, and constraints. Never drops tables.

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP PROCEDURE IF EXISTS `repair_mycollegio_fk_column`;

DELIMITER //
CREATE PROCEDURE `repair_mycollegio_fk_column`(
    IN p_table VARCHAR(64),
    IN p_column VARCHAR(64),
    IN p_definition VARCHAR(255)
)
BEGIN
    DECLARE v_col_type VARCHAR(128) DEFAULT NULL;

    SELECT COLUMN_TYPE INTO v_col_type
    FROM information_schema.columns
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = p_table
      AND COLUMN_NAME = p_column
    LIMIT 1;

    IF v_col_type IS NOT NULL AND LOWER(v_col_type) NOT LIKE 'bigint%unsigned%' THEN
        SET @ddl = CONCAT('ALTER TABLE `', p_table, '` MODIFY COLUMN `', p_column, '` ', p_definition);
        PREPARE stmt FROM @ddl;
        EXECUTE stmt;
        DEALLOCATE PREPARE stmt;
    END IF;
END //
DELIMITER ;

-- Repair any of the 24 FK columns if their table was partially created with INT
CALL `repair_mycollegio_fk_column`('user_sessions', 'user_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('student_profiles', 'user_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('mentor_profiles', 'user_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('admin_profiles', 'user_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('email_verification_tokens', 'user_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('registration_otp_challenges', 'user_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('password_reset_tokens', 'user_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('two_factor_challenges', 'user_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('senior_availability', 'senior_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('senior_bookings', 'senior_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('zoom_meetings', 'booking_id', 'BIGINT UNSIGNED NULL');
CALL `repair_mycollegio_fk_column`('session_feedback', 'senior_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('mentor_reviews', 'senior_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('mentor_reviews', 'session_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('service_purchases', 'service_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('choice_filling_cases', 'purchase_id', 'BIGINT UNSIGNED NULL');
CALL `repair_mycollegio_fk_column`('choice_filling_recommendations', 'case_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('choice_filling_colleges', 'recommendation_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('counselling_messages', 'request_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('saved_hackathons', 'hackathon_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('chat_conversations', 'user_id', 'BIGINT UNSIGNED NULL');
CALL `repair_mycollegio_fk_column`('chat_messages', 'conversation_id', 'BIGINT UNSIGNED NOT NULL');
CALL `repair_mycollegio_fk_column`('college_fees', 'college_id', 'BIGINT UNSIGNED NULL');
CALL `repair_mycollegio_fk_column`('college_rankings', 'college_id', 'BIGINT UNSIGNED NULL');

DROP PROCEDURE IF EXISTS `repair_mycollegio_fk_column`;
SET FOREIGN_KEY_CHECKS = 1;
