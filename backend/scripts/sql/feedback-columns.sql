ALTER TABLE feedbacks
  MODIFY COLUMN user_id INT NULL,
  MODIFY COLUMN feedback_comment TEXT NOT NULL;
