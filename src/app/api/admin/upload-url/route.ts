import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createAdminServiceClient,
  getStudyMaterialPublicUrl,
  requireAdminUser,
} from "@/lib/supabase/admin";

const UploadUrlSchema = z.object({
  folder: z.enum(["analysis-pdfs", "module-notes", "note-figures"]),
  fileName: z.string().min(1).max(255),
  fileSize: z.number().int().positive().max(26214400),
});

export async function POST(request: Request) {
  try {
    const auth = await requireAdminUser();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await request.json();
    const parsed = UploadUrlSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid file metadata. PDFs must be 25 MB or smaller." },
        { status: 400 }
      );
    }

    const safeName = parsed.data.fileName
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 120);
    const storagePath = `${parsed.data.folder}/${Date.now()}-${safeName}`;

    const adminClient = createAdminServiceClient();
    const { data, error } = await adminClient.storage
      .from("study-materials")
      .createSignedUploadUrl(storagePath);

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Failed to create upload URL." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      signedUrl: data.signedUrl,
      token: data.token,
      storagePath,
      publicUrl: getStudyMaterialPublicUrl(storagePath),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload setup failed." },
      { status: 500 }
    );
  }
}
