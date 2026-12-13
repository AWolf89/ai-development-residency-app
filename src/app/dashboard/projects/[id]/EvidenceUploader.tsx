"use client";

import { useRouter } from "next/navigation";
import EvidenceDropzone from "./EvidenceDropzone";
import { uploadEvidenceFile } from "./upload-evidence-file";

/**
 * The project Evidence section's upload affordance (card 39): binds the signed-in
 * user and this project to the real per-file upload helper and refreshes the page when
 * a batch adds files. Thin wrapper so `EvidenceDropzone` stays free of Server-Action /
 * Supabase imports and is unit-testable with an injected upload function.
 */
export default function EvidenceUploader({
  userId,
  projectId,
}: {
  userId: string;
  projectId: string;
}) {
  const router = useRouter();
  return (
    <EvidenceDropzone
      projectId={projectId}
      uploadFile={(file, pid) => uploadEvidenceFile(userId, file, pid)}
      onUploaded={() => router.refresh()}
    />
  );
}
