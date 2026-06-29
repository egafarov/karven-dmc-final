// Co-work inter-office settlement — PURE, no DB. Tested in segments.test.ts.
// The LEAD office invoices the partner for the whole tour and OWES each other office that
// office's segment selling price. The lead retains: partner total − Σ(other offices' segments).
// Each office's own costs/margins are private and NOT modelled here (this is only the price split).

export interface Segment {
  officeId: string;
  label: string;
  segmentSell: number;
  isLead: boolean;
}

export interface OfficeOwed { officeId: string; label: string; amount: number }
export interface Settlement {
  leadOfficeId: string | null;
  owes: OfficeOwed[];      // lead owes each non-lead office its segment price
  totalOwed: number;       // Σ owes
  segmentsTotal: number;   // Σ all segment sells (incl. lead)
  leadRetains: number;     // partnerTotal − totalOwed (lead's gross before its own costs)
  unbalanced: number;      // partnerTotal − segmentsTotal (≠0 = lead markup or a gap to review)
}

const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

/** Split the partner invoice across co-work offices. partnerTotal is the price billed to the
 *  partner (sale currency). Exactly one segment should be the lead; if none/many, leadOfficeId
 *  is null and owes covers every non-lead segment. */
export function settlement(segments: Segment[], partnerTotal: number): Settlement {
  const lead = segments.find((s) => s.isLead) ?? null;
  const owes = segments
    .filter((s) => !s.isLead)
    .map((s) => ({ officeId: s.officeId, label: s.label, amount: round2(s.segmentSell) }));
  const totalOwed = round2(owes.reduce((a, o) => a + o.amount, 0));
  const segmentsTotal = round2(segments.reduce((a, s) => a + s.segmentSell, 0));
  return {
    leadOfficeId: lead ? lead.officeId : null,
    owes,
    totalOwed,
    segmentsTotal,
    leadRetains: round2(partnerTotal - totalOwed),
    unbalanced: round2(partnerTotal - segmentsTotal),
  };
}
