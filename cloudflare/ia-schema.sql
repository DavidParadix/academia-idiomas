CREATE TABLE IF NOT EXISTS liya_ai_credentials (
  uid TEXT NOT NULL,
  provider TEXT NOT NULL CHECK(provider IN ('gemini','groq','openai')),
  model TEXT NOT NULL,
  iv TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(uid, provider)
);
