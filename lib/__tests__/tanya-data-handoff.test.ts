// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { askTanyaData, takeTanyaDataQuestion } from "@/lib/tanya-data-handoff";

describe("Gaung AI to Tanya Data handoff", () => {
  beforeEach(() => sessionStorage.clear());

  it("keeps the question out of the URL and hands it over once", () => {
    const navigate = vi.fn();
    askTanyaData("produksi per sumur", navigate);
    expect(navigate).toHaveBeenCalledWith("/tanya-data");
    expect(takeTanyaDataQuestion()).toBe("produksi per sumur");
    expect(takeTanyaDataQuestion()).toBeNull();
  });
});
