import catalogJson from "./catalog.json";

export interface CatalogItem {
  id: string;
  name: string;
  category: "rail" | "slider";
  description: string;
  stlPath: string;
  /** MakerWorld link; empty string until the model is published. */
  downloadUrl: string;
}

export const catalogItems: CatalogItem[] = catalogJson as CatalogItem[];
