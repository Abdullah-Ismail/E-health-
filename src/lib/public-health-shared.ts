// Labels and lists for public-health features, safe to import in browser components.
export const ORGANS = ["kidneys", "liver", "heart", "lungs", "pancreas", "corneas", "skin", "bone", "heart_valves"] as const;
export const ORGAN_LABELS: Record<(typeof ORGANS)[number], string> = {
  kidneys: "Kidneys", liver: "Liver", heart: "Heart", lungs: "Lungs", pancreas: "Pancreas",
  corneas: "Corneas", skin: "Skin", bone: "Bone", heart_valves: "Heart valves",
};
export const DONATION_KINDS = ["organ", "bone_marrow", "blood"] as const;
export type DonationKind = (typeof DONATION_KINDS)[number];
export const DONATION_LABELS: Record<DonationKind, string> = { organ: "Organ and tissue donor", bone_marrow: "Bone marrow (stem cell) donor", blood: "Blood donor" };

export const REPORT_REQUEST_TYPES = ["fitness", "driving_licence", "disability", "hajj"] as const;
export const REPORT_REQUEST_LABELS: Record<(typeof REPORT_REQUEST_TYPES)[number], string> = {
  fitness: "Fitness certificate (work, school, sport)", driving_licence: "Medical report for a driving licence",
  disability: "Disability report", hajj: "Hajj and Umrah fitness certificate",
};
export const CONDITION_LABELS: Record<string, string> = {
  stable: "Stable", improving: "Improving", serious: "Serious", critical: "Critical", discharged: "Discharged",
};

