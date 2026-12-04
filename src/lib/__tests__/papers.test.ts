import { describe, expect, it } from "vitest";
import { fromCslJson, readRefs } from "../cite";
import { paperOf, pdfName, splitName } from "../papers";

const work = {
  id: "https://openalex.org/W1",
  doi: "https://doi.org/10.1111/raq.12427",
  title: "Climate change adaptation in <i>aquaculture</i>",
  publication_year: 2020,
  type: "article",
  authorships: [{ author: { display_name: "Eranga Kokila Galappaththi" } }, { author: { display_name: "Ludwig van Beethoven" } }],
  primary_location: { source: { display_name: "Reviews in Aquaculture" }, landing_page_url: "https://x.org/a" },
  open_access: { is_oa: true },
  best_oa_location: { pdf_url: "https://eprints.example.org/a.pdf", landing_page_url: "https://eprints.example.org/a" },
  cited_by_count: 206,
  biblio: { volume: "12", issue: "4", first_page: "2160", last_page: "2176" },
};

describe("Cerca d'articles (OpenAlex)", () => {
  it("un resultat es converteix en una font completa", () => {
    const p = paperOf(work)!;
    expect(p.title).toBe("Climate change adaptation in aquaculture");
    expect(p.doi).toBe("10.1111/raq.12427");
    expect(p.pdf).toBe("https://eprints.example.org/a.pdf");
    expect(p.cited).toBe(206);
    const r = readRefs([fromCslJson(p.csl, [])])[0];
    expect(r.id).toBe("galappaththi2020");
    expect(r.type).toBe("article-journal");
    expect(r.author[1]).toEqual({ family: "van Beethoven", given: "Ludwig" });
    expect([r.container, r.volume, r.issue, r.page, r.doi]).toEqual(["Reviews in Aquaculture", "12", "4", "2160-2176", "10.1111/raq.12427"]);
  });
  it("sense títol no és un resultat", () => {
    expect(paperOf({ ...work, title: null })).toBeNull();
  });
  it("noms i nom del PDF", () => {
    expect(splitName("Plató")).toEqual({ family: "Plató" });
    expect(splitName("Juan de la Cruz")).toEqual({ family: "de la Cruz", given: "Juan" });
    expect(pdfName(paperOf(work)!)).toBe("Galappaththi et al. (2020) - Climate change adaptation in aquaculture");
  });
});
