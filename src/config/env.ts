export const serverEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  geminiApiKey: process.env.GEMINI_API_KEY ?? "",
  geminiExtractionModel:
    process.env.GEMINI_EXTRACTION_MODEL || "gemini-3.8-flash",
  geminiChatModel: process.env.GEMINI_CHAT_MODEL || "gemini-3.1-flash-lite",
  geminiEmbeddingModel:
    process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-2",
  geminiEmbeddingDimensions: Number(
    process.env.GEMINI_EMBEDDING_DIMENSIONS || "768"
  ),
  groqApiKey: process.env.GROQ_API_KEY ?? "",
  groqBackupModel: process.env.GROQ_BACKUP_MODEL || "openai/gpt-oss-120b",
  adminEmails: (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  dailyPyqPaperLimit: Number(process.env.DAILY_PYQ_PAPER_LIMIT || "10"),
  dailyPyqAnalysisLimit: Number(process.env.DAILY_PYQ_ANALYSIS_LIMIT || "10"),
  dailyChatLimit: Number(process.env.DAILY_CHAT_LIMIT || "30"),
};

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}
