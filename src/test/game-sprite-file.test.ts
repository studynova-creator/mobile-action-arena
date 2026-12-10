import { describe, expect, it } from "vitest";

import { isPngFile } from "@/lib/game-sprite-file";

describe("local sprite image validation", () => {
  it("accepts PNG files and rejects other image formats", async () => {
    const pngHeader = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer;
    const gifHeader = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x00, 0x00]).buffer;

    expect(await isPngFile(new Blob([pngHeader]))).toBe(true);
    expect(await isPngFile(new Blob([gifHeader]))).toBe(false);
  });
});