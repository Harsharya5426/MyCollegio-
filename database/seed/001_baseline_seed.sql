-- MyCollegio Baseline Seed Data for MariaDB 11.4.14
-- Idempotent (safe to re-run without overwriting existing rows)

INSERT IGNORE INTO `roles` (`code`, `display_name`, `description`) VALUES
('student', 'Student', 'Registered student applicant'),
('senior', 'Senior Mentor', 'Verified campus senior mentor'),
('admin', 'Administrator', 'Platform administrator'),
('super_admin', 'Super Administrator', 'Super administrator with full governance access'),
('counselling_admin', 'Counselling Admin', 'Counselling operations administrator'),
('hackathon_admin', 'Hackathon Admin', 'Opportunities and hackathons moderator'),
('mentorship_admin', 'Mentorship Admin', 'Mentor verification and sessions administrator');

INSERT IGNORE INTO `provider_sync_state` (`provider_key`, `display_name`, `last_result`) VALUES
('brabble', 'Brabble.ai', 'never_run'),
('apish', 'API.sh', 'never_run'),
('unstop_public', 'Unstop Public Search', 'never_run');

INSERT IGNORE INTO `counselling_authorities` (`code`, `name`, `description`, `official_website`, `is_active`) VALUES
('JoSAA', 'Joint Seat Allocation Authority', 'National Engineering Counselling (JEE Main / JEE Advanced)', 'https://josaa.nic.in', 1),
('CSAB', 'Central Seat Allocation Board', 'National Special Round Counselling (JEE Main)', 'https://csab.nic.in', 1),
('UPTAC', 'Uttar Pradesh Technical Admission Counselling', 'State Engineering Counselling (JEE Main / CUET)', 'https://uptac.admissions.nic.in', 1),
('JAC_DELHI', 'Joint Admission Counselling Delhi', 'State Engineering Counselling (JEE Main)', 'https://jacdelhi.admissions.nic.in', 1),
('MCC', 'Medical Counselling Committee', 'National Medical Counselling (NEET UG)', 'https://mcc.nic.in', 1),
('DU_CSAS', 'Delhi University CSAS', 'Central University UG Admissions (CUET UG)', 'https://admission.uod.ac.in', 1);
