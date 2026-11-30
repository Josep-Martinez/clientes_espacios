import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertProfessionalDocumentQuota } from "../server/professional-credential-service.ts";

const megabyte = 1024 * 1024;

describe("professional private-document quota", () => {
  it("allows a replacement that keeps storage at exactly 50 MB", () => {
    assert.doesNotThrow(() =>
      assertProfessionalDocumentQuota(45 * megabyte, 5 * megabyte),
    );
  });

  it("rejects uploads that would exceed 50 MB", () => {
    assert.throws(
      () => assertProfessionalDocumentQuota(45 * megabyte + 1, 5 * megabyte),
      (error) => error.code === "professional_document_quota_exceeded",
    );
  });

  it("rejects invalid byte counts", () => {
    assert.throws(
      () => assertProfessionalDocumentQuota(Number.NaN, 1),
      (error) => error.code === "invalid_document_storage_usage",
    );
  });
});
